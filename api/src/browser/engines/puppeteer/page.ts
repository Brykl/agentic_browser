import { randomInt } from 'node:crypto';
import type { CDPSession, Frame, HTTPRequest, KeyInput, Page, PuppeteerLifeCycleEvent } from 'puppeteer-core';
import type { Protocol } from 'puppeteer-core';
import type {
    AgentCursorEvent,
    AgentCursorListener,
    Box,
    CaptchaInfo,
    ClickOptions,
    ClickResult,
    DialogInfo,
    DialogPolicy,
    EvalResult,
    FillOptions,
    FrameListener,
    FrameStream,
    GotoOptions,
    HoverResult,
    InputEvent,
    PageDriver,
    PressResult,
    ScreenshotOptions,
    ScreenshotResult,
    ScrollOptions,
    SelectResult,
    UploadResult,
    WaitOptions,
    WaitResult,
} from '../../types.ts';
import {
    clampClip,
    collectFrameCandidates,
    isInViewport,
    pickCaptcha,
    scrollFrameIntoView,
} from '../../captcha.ts';
import { humanPath, rand, sleep } from '../../human.ts';
import {
    IGNORED_KEYS,
    MOD_CTRL,
    MOD_META,
    MOUSE_BUTTONS,
    MOUSE_BUTTON_BITS,
    clampViewport,
    keyLocation,
    windowsKeyCode,
} from '../../input.ts';
import { compactAXTreeForLLM, optimizeAXTreeForLLM } from './ax-tree.ts';
import { nextScreenshotPath } from '../../screenshot.ts';
import { path } from "ghost-cursor";
import {
    DEFAULT_CLICK_NAV_DETECT_MS,
    DEFAULT_CLICK_NAV_TIMEOUT_MS,
    WaitTimeoutError,
    clampWaitTimeout,
    isTimeoutError,
    matchUrlPattern,
    remainingMs,
    waitSleep,
} from '../../wait.ts';

export class PuppeteerPageDriver implements PageDriver {
    private readonly page: Page;
    private readonly humanize: boolean;
    private refMap = new Map<string, number>();
    private readonly cursorListeners = new Set<AgentCursorListener>();
    /** Long-lived CDP session for UI input, created on first dispatchInput */
    private inputSession: Promise<CDPSession> | null = null;
    /** Mouse buttons currently held by the UI user (CDP `buttons` bitmask) */
    private heldButtons = 0;
    /** Last mouse position sent by the UI, used to release held buttons */
    private lastMouse = { x: 0, y: 0 };
    /** Last point the agent clicked via `clickAt`, start of the next humanized path */
    private lastAgentPoint: { x: number; y: number } | null = null;
    private dialogPolicy: DialogPolicy = { action: 'dismiss' };
    private recentDialogs: DialogInfo[] = [];

    constructor(page: Page, humanize = false) {
        this.page = page;
        this.humanize = humanize;
        this.page.on('framenavigated', (frame) => {
            if (frame === this.page.mainFrame()) {
                this.refMap.clear();
            }
        });
        this.page.on('dialog', (dialog) => {
            const policy = this.dialogPolicy;
            const defaultVal = dialog.defaultValue();
            const info: DialogInfo = {
                type: dialog.type(),
                message: dialog.message(),
                ...(defaultVal ? { defaultValue: defaultVal } : {}),
                action: policy.action === 'accept' ? 'accepted' : 'dismissed',
                timestamp: Date.now(),
            };
            this.recentDialogs.push(info);
            if (this.recentDialogs.length > 20) {
                this.recentDialogs.shift();
            }
            const op = policy.action === 'accept'
                ? dialog.accept(policy.promptText)
                : dialog.dismiss();
            void op.catch(() => { });
        });
    }

    url(): string {
        return this.page.url();
    }

    async title(): Promise<string> {
        return await this.page.title();
    }

    private mapWaitUntil(waitUntil?: GotoOptions['waitUntil']): PuppeteerLifeCycleEvent {
        if (waitUntil === 'networkidle') return 'networkidle2';
        if (waitUntil === 'load') return 'load';
        return 'domcontentloaded';
    }

    async goto(url: string, options?: GotoOptions): Promise<void> {
        await this.page.bringToFront().catch(() => { });
        await this.page.goto(url, {
            waitUntil: this.mapWaitUntil(options?.waitUntil),
            ...(options?.timeout !== undefined ? { timeout: options.timeout } : {}),
        });
    }

    async goBack(): Promise<boolean> {
        const res = await this.page.goBack({ waitUntil: 'domcontentloaded' });
        return res !== null;
    }

    async goForward(): Promise<boolean> {
        const res = await this.page.goForward({ waitUntil: 'domcontentloaded' });
        return res !== null;
    }

    async reload(): Promise<void> {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
    }

    async close(): Promise<void> {
        this.cursorListeners.clear();
        await this.detachInputSession();
        await this.page.close();
    }

    private async detachInputSession(): Promise<void> {
        const session = this.inputSession;
        this.inputSession = null;
        this.heldButtons = 0;
        if (session) {
            await session.then((s) => s.detach()).catch(() => { });
        }
    }

    private async fetchAXTree(): Promise<Protocol.Accessibility.AXNode[]> {
        const cdp = await this.page.createCDPSession();
        try {
            const { nodes } = await cdp.send('Accessibility.getFullAXTree');
            return nodes;
        } finally {
            await cdp.detach().catch(() => { });
        }
    }

    async snapshot(): Promise<string> {
        const nodes = await this.fetchAXTree();
        const { text, refMap } = compactAXTreeForLLM(nodes);
        this.refMap = refMap;
        return text;
    }

    async fullSnapshot(): Promise<string> {
        const nodes = await this.fetchAXTree();
        const { text, refMap } = optimizeAXTreeForLLM(nodes);
        this.refMap = refMap;
        return text;
    }

    async click(ref: string, options?: ClickOptions): Promise<ClickResult> {
        const backendNodeId = this.refMap.get(ref);
        if (!backendNodeId) {
            throw new Error(`Ref [${ref}] not found. Take a new snapshot.`);
        }

        const waitForNav = options?.waitForNavigation ?? true;
        const detectMs = options?.navigationDetectMs ?? DEFAULT_CLICK_NAV_DETECT_MS;
        const navTimeoutMs = options?.navigationTimeoutMs ?? DEFAULT_CLICK_NAV_TIMEOUT_MS;

        const cdp = await this.page.createCDPSession();
        let frameNavigated = false;
        let navRequest: HTTPRequest | null = null;
        let resolveNavStarted: (() => void) | undefined;
        let resolveNavFailed: (() => void) | undefined;
        const navStarted = new Promise<void>((resolve) => {
            resolveNavStarted = resolve;
        });
        const navFailed = new Promise<false>((resolve) => {
            resolveNavFailed = () => resolve(false);
        });
        const onFrameNavigated = (frame: Frame) => {
            if (frame === this.page.mainFrame()) {
                frameNavigated = true;
                resolveNavStarted?.();
            }
        };
        const onRequest = (req: HTTPRequest) => {
            if (req.isNavigationRequest() && req.frame() === this.page.mainFrame()) {
                navRequest = req;
                resolveNavStarted?.();
            }
        };
        const onRequestFailed = (req: HTTPRequest) => {
            if (req === navRequest) {
                resolveNavFailed?.();
            }
        };
        const onClose = () => {
            resolveNavStarted?.();
            resolveNavFailed?.();
        };

        try {
            await this.page.bringToFront().catch(() => { });
            await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId });
            const { quads } = await cdp.send('DOM.getContentQuads', { backendNodeId });
            const q = quads[0];
            if (!q) {
                throw new Error(`Element [${ref}] is hidden or has no layout box.`);
            }
            const x = (q[0] + q[2] + q[4] + q[6]) / 4;
            const y = (q[1] + q[3] + q[5] + q[7]) / 4;
            const cx = Math.round(x);
            const cy = Math.round(y);

            const urlBefore = this.page.url();
            let navPromise: Promise<boolean> | null = null;
            if (waitForNav) {
                this.page.on('framenavigated', onFrameNavigated);
                this.page.on('request', onRequest);
                this.page.on('requestfailed', onRequestFailed);
                this.page.on('close', onClose);
                navPromise = this.page
                    .waitForNavigation({ waitUntil: 'domcontentloaded', timeout: navTimeoutMs })
                    .then(() => true)
                    .catch(() => false);
            }

            const button = options?.button ?? 'left';
            const clickCount = options?.clickCount ?? 1;
            if (this.humanize) {
                const vp = await this.viewportMetrics();
                const from = this.lastAgentPoint ?? { x: rand(0, vp.width), y: rand(0, vp.height) };
                for (const p of humanPath(from, { x, y })) {
                    if (p.dt) await sleep(p.dt);
                    await this.page.mouse.move(p.x, p.y);
                    this.emitAgentCursor({ kind: 'move', x: p.x, y: p.y });
                }
                await sleep(rand(40, 160));
            } else {
                this.emitAgentCursor({ kind: 'move', x: cx, y: cy });
            }
            this.emitAgentCursor({ kind: 'down', x: cx, y: cy });
            try {
                await this.page.mouse.click(x, y, {
                    button,
                    count: clickCount,
                    ...(this.humanize ? { delay: rand(50, 130) } : {}),
                });
            } finally {
                this.emitAgentCursor({ kind: 'up', x: cx, y: cy });
            }
            this.lastAgentPoint = { x, y };

            if (!waitForNav || this.page.isClosed()) {
                return { clicked: true, ref, x, y, navigated: false };
            }

            if (!navRequest && !frameNavigated && this.page.url() === urlBefore && detectMs > 0) {
                await Promise.race([navStarted, waitSleep(detectMs)]);
            }

            const navDetected = Boolean(navRequest) || frameNavigated || (!this.page.isClosed() && this.page.url() !== urlBefore);
            let waitedNav = false;
            if (navDetected && navPromise && !this.page.isClosed()) {
                waitedNav = await Promise.race([navPromise, navFailed]);
            }

            const navigated = frameNavigated || waitedNav || (!this.page.isClosed() && this.page.url() !== urlBefore);
            return { clicked: true, ref, x, y, navigated };
        } finally {
            if (waitForNav) {
                this.page.off('framenavigated', onFrameNavigated);
                this.page.off('request', onRequest);
                this.page.off('requestfailed', onRequestFailed);
                this.page.off('close', onClose);
            }
            await cdp.detach().catch(() => { });
        }
    }

    /**
     * Insert text into a focused `contenteditable` element (e.g. Lexical in WhatsApp Web,
     * Draft.js, Slate) via a synthetic `paste` event, avoiding CDP `Input.insertText`
     * text duplication on rich-text editors.
     * Returns `true` if handled, or `false` if the active element is a normal input.
     */
    private async fillContentEditable(value: string): Promise<boolean> {
        return await this.page.evaluate((text: string) => {
            const el = document.activeElement;
            if (!(el instanceof HTMLElement) || !el.isContentEditable) {
                return false;
            }
            const before = el.textContent ?? '';
            const dt = new DataTransfer();
            dt.setData('text/plain', text);
            const pasteEvent = new ClipboardEvent('paste', {
                clipboardData: dt,
                bubbles: true,
                cancelable: true,
                composed: true,
            });
            const notCancelled = el.dispatchEvent(pasteEvent);
            if (!notCancelled || (el.textContent ?? '') !== before) {
                return true;
            }
            return document.execCommand('insertText', false, text);
        }, value);
    }

    async fill(ref: string, value: string, options?: FillOptions): Promise<{ filled: true; ref: string; value: string }> {
        await this.click(ref, { waitForNavigation: false });
        await this.page.bringToFront().catch(() => { });

        if (!options?.append) {
            const selectAllMod: KeyInput = process.platform === 'darwin' ? 'Meta' : 'Control';
            await this.page.keyboard.down(selectAllMod);
            await this.page.keyboard.press('KeyA');
            await this.page.keyboard.up(selectAllMod);
            await this.page.keyboard.press('Backspace');
        }

        if (value.length > 0) {
            if (await this.fillContentEditable(value)) {
                if (options?.submit) await this.page.keyboard.press('Enter');
                return { filled: true, ref, value };
            }

            if (this.humanize) {
                await this.page.keyboard.type(value, { delay: randomInt(15, 50) });
            } else {
                await this.page.keyboard.sendCharacter(value);
            }
        }

        if (options?.submit) {
            await this.page.keyboard.press('Enter');
        }

        return { filled: true, ref, value };
    }

    async press(key: string): Promise<PressResult> {
        await this.page.bringToFront().catch(() => { });
        const parts = key.split('+').map((p) => p.trim()).filter(Boolean);
        if (parts.length <= 1) {
            await this.page.keyboard.press((parts[0] ?? key) as KeyInput);
            return { pressed: true, key };
        }

        const normalizeMod = (part: string): KeyInput | null => {
            const lower = part.toLowerCase();
            if (lower === 'control' || lower === 'ctrl') return 'Control';
            if (lower === 'controlormeta') return process.platform === 'darwin' ? 'Meta' : 'Control';
            if (lower === 'shift') return 'Shift';
            if (lower === 'alt' || lower === 'option') return 'Alt';
            if (lower === 'meta' || lower === 'cmd' || lower === 'command') return 'Meta';
            return null;
        };

        const held: KeyInput[] = [];
        const finalKey = parts[parts.length - 1]!;
        try {
            for (const part of parts.slice(0, -1)) {
                const mod = normalizeMod(part) ?? (part as KeyInput);
                await this.page.keyboard.down(mod);
                held.push(mod);
            }
            await this.page.keyboard.press(finalKey as KeyInput);
        } finally {
            for (const mod of held.reverse()) {
                await this.page.keyboard.up(mod).catch(() => { });
            }
        }
        return { pressed: true, key };
    }

    async select(ref: string, values: string[]): Promise<SelectResult> {
        const backendNodeId = this.refMap.get(ref);
        if (!backendNodeId) {
            throw new Error(`Ref [${ref}] not found. Take a new snapshot.`);
        }
        const cdp = await this.page.createCDPSession();
        try {
            await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId });
            const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
            if (!object.objectId) {
                throw new Error(`Element [${ref}] could not be resolved in DOM.`);
            }
            const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
                objectId: object.objectId,
                arguments: [{ value: values }],
                returnByValue: true,
                functionDeclaration: `function(targetValues) {
                    if (!(this instanceof HTMLSelectElement)) {
                        throw new Error('Target element is not a <select>');
                    }
                    const wanted = new Set(targetValues);
                    const selected = [];
                    for (const opt of Array.from(this.options)) {
                        const label = (opt.textContent || '').trim();
                        const match = wanted.has(opt.value) || wanted.has(label);
                        opt.selected = match;
                        if (match) selected.push(opt.value);
                    }
                    this.dispatchEvent(new Event('input', { bubbles: true }));
                    this.dispatchEvent(new Event('change', { bubbles: true }));
                    return selected;
                }`,
            });
            if (exceptionDetails) {
                throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
            }
            return { selected: true, ref, values: Array.isArray(result.value) ? result.value as string[] : [] };
        } finally {
            await cdp.detach().catch(() => { });
        }
    }

    async upload(ref: string, files: string[]): Promise<UploadResult> {
        const backendNodeId = this.refMap.get(ref);
        if (!backendNodeId) {
            throw new Error(`Ref [${ref}] not found. Take a new snapshot.`);
        }
        const cdp = await this.page.createCDPSession();
        try {
            await cdp.send('DOM.setFileInputFiles', { backendNodeId, files });
            return { uploaded: true, ref, files };
        } finally {
            await cdp.detach().catch(() => { });
        }
    }

    async hover(ref: string): Promise<HoverResult> {
        await this.page.bringToFront().catch(() => { });
        const box = await this.elementBox(ref);
        const x = Math.round(box.x + box.width / 2);
        const y = Math.round(box.y + box.height / 2);
        this.emitAgentCursor({ kind: 'move', x, y });
        await this.page.mouse.move(x, y);
        return { hovered: true, ref, x, y };
    }

    async evaluate(expression: string): Promise<EvalResult> {
        const result = await this.page.evaluate((expr: string) => {
            try {
                return (0, eval)(`(${expr})`);
            } catch {
                return new Function(expr)();
            }
        }, expression);
        return { result };
    }

    setDialogPolicy(policy: DialogPolicy): void {
        this.dialogPolicy = policy;
    }

    consumeDialogs(): DialogInfo[] {
        const drained = this.recentDialogs;
        this.recentDialogs = [];
        return drained;
    }

    private async waitForUrlPattern(pattern: string, deadline: number, totalTimeoutMs: number): Promise<void> {
        if (matchUrlPattern(this.page.url(), pattern)) return;

        await new Promise<void>((resolve, reject) => {
            const left = deadline - Date.now();
            if (left <= 0) {
                reject(new WaitTimeoutError(`Wait timed out after ${totalTimeoutMs}ms waiting for url matching "${pattern}"`));
                return;
            }

            const check = () => {
                if (this.page.isClosed()) {
                    cleanup();
                    reject(new Error('Page closed while waiting for URL'));
                    return;
                }
                if (matchUrlPattern(this.page.url(), pattern)) {
                    cleanup();
                    resolve();
                }
            };

            const onNav = (frame: Frame) => {
                if (frame === this.page.mainFrame()) check();
            };

            const pollTimer = setInterval(check, 100);
            const timeoutTimer = setTimeout(() => {
                cleanup();
                reject(new WaitTimeoutError(`Wait timed out after ${totalTimeoutMs}ms waiting for url matching "${pattern}"`));
            }, left);

            const cleanup = () => {
                clearInterval(pollTimer);
                clearTimeout(timeoutTimer);
                this.page.off('framenavigated', onNav);
            };

            this.page.on('framenavigated', onNav);
            check();
        });
    }

    async wait(options: WaitOptions): Promise<WaitResult> {
        const startedAt = Date.now();
        const timeout = clampWaitTimeout(options.timeout);
        const deadline = startedAt + timeout;

        try {
            if (options.url) {
                await this.waitForUrlPattern(options.url, deadline, timeout);
            }

            if (options.load) {
                const left = remainingMs(deadline, `load state "${options.load}"`, timeout);
                if (options.load === 'networkidle') {
                    await this.page.waitForNetworkIdle({ timeout: left });
                } else if (options.load === 'load') {
                    await this.page.waitForFunction(() => document.readyState === 'complete', { timeout: left });
                } else {
                    await this.page.waitForFunction(
                        () => document.readyState === 'interactive' || document.readyState === 'complete',
                        { timeout: left },
                    );
                }
            }

            if (options.text) {
                const left = remainingMs(deadline, `text "${options.text}"`, timeout);
                await this.page.waitForFunction(
                    (needle: string) => Boolean(document.body?.innerText?.includes(needle)),
                    { timeout: left },
                    options.text,
                );
            }

            if (options.textGone) {
                const left = remainingMs(deadline, `text gone "${options.textGone}"`, timeout);
                await this.page.waitForFunction(
                    (needle: string) => !document.body?.innerText?.includes(needle),
                    { timeout: left },
                    options.textGone,
                );
            }
        } catch (err) {
            if (err instanceof WaitTimeoutError) throw err;
            if (isTimeoutError(err)) {
                throw new WaitTimeoutError(`Wait timed out after ${timeout}ms: ${err instanceof Error ? err.message : String(err)}`);
            }
            throw err;
        }

        return { waited: true, elapsedMs: Date.now() - startedAt };
    }

    async getScroll(): Promise<{ x: number; y: number; maxX: number; maxY: number }> {
        return await this.page.evaluate(() => ({
            x: window.scrollX,
            y: window.scrollY,
            maxX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
            maxY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        }));
    }

    async scrollBy(left: number, top: number, options?: ScrollOptions): Promise<{ x: number; y: number }> {
        if (options?.ref) {
            const box = await this.elementBox(options.ref);
            const cx = Math.round(box.x + box.width / 2);
            const cy = Math.round(box.y + box.height / 2);
            await this.page.mouse.move(cx, cy);
            await this.page.mouse.wheel({ deltaX: left, deltaY: top });
            return await this.getScroll();
        }
        return await this.page.evaluate((x, y) => {
            window.scrollBy(x, y);
            return { x: window.scrollX, y: window.scrollY };
        }, left, top);
    }

    async startScreencast(): Promise<FrameStream> {
        await this.page.bringToFront().catch(() => { });
        const cdp = await this.page.createCDPSession();

        let lastFrame: Buffer | null = null;
        let lastFrameAt = 0;
        let capturing = false;
        let stopped = false;
        const listeners = new Set<FrameListener>();

        const emitFrame = (buf: Buffer) => {
            lastFrame = buf;
            lastFrameAt = Date.now();
            for (const cb of listeners) {
                cb(buf);
            }
        };

        const captureFallback = async () => {
            if (stopped || capturing || this.page.isClosed()) return;
            capturing = true;
            try {
                await this.page.bringToFront().catch(() => { });
                const { data } = await cdp.send('Page.captureScreenshot', {
                    format: 'jpeg',
                    quality: 70,
                });
                if (data) {
                    emitFrame(Buffer.from(data, 'base64'));
                }
            } catch {
                // Ignore errors while page is navigating or closing
            } finally {
                capturing = false;
            }
        };

        cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
            emitFrame(Buffer.from(data, 'base64'));

            void cdp.send('Page.screencastFrameAck', {
                sessionId,
            }).catch(() => { });
        });

        await cdp.send('Page.startScreencast', {
            format: 'jpeg',
            quality: 70,
            everyNthFrame: 1,
        }).catch(() => { });

        if (!lastFrame) {
            await captureFallback();
        }

        const fallbackInterval = setInterval(() => {
            if (Date.now() - lastFrameAt > 500) {
                void captureFallback();
            }
        }, 500);

        return {
            getFrame: () => lastFrame,
            onFrame: (cb) => {
                if (stopped) return () => { };
                listeners.add(cb);
                return () => {
                    listeners.delete(cb);
                };
            },
            stop: async () => {
                stopped = true;
                listeners.clear();
                clearInterval(fallbackInterval);
                await cdp.detach().catch(() => { });
            },
        };
    }

    private async getInputSession(): Promise<CDPSession> {
        this.inputSession ??= this.page.createCDPSession().catch((err) => {
            this.inputSession = null;
            throw err;
        });
        return await this.inputSession;
    }

    async dispatchInput(msg: InputEvent): Promise<void> {
        if (this.page.isClosed()) return;
        const cdp = await this.getInputSession();

        switch (msg.t) {
            case 'mouse': {
                const button = MOUSE_BUTTONS[msg.button] ?? 'left';
                const bit = MOUSE_BUTTON_BITS[button];
                this.lastMouse = { x: msg.x, y: msg.y };

                if (msg.kind === 'move') {
                    // While a button is held CDP needs `button` + `buttons`, otherwise drag/selection breaks
                    const held = MOUSE_BUTTONS.find((b) => this.heldButtons & MOUSE_BUTTON_BITS[b]);
                    await cdp.send('Input.dispatchMouseEvent', {
                        type: 'mouseMoved',
                        x: msg.x,
                        y: msg.y,
                        modifiers: msg.mods,
                        button: held ?? 'none',
                        buttons: this.heldButtons,
                    });
                    break;
                }

                if (msg.kind === 'down') this.heldButtons |= bit;
                else this.heldButtons &= ~bit;

                await cdp.send('Input.dispatchMouseEvent', {
                    type: msg.kind === 'down' ? 'mousePressed' : 'mouseReleased',
                    x: msg.x,
                    y: msg.y,
                    modifiers: msg.mods,
                    button,
                    buttons: this.heldButtons,
                    clickCount: msg.clicks ?? 1,
                });
                break;
            }
            case 'wheel':
                await cdp.send('Input.dispatchMouseEvent', {
                    type: 'mouseWheel',
                    x: msg.x,
                    y: msg.y,
                    deltaX: msg.dx,
                    deltaY: msg.dy,
                    buttons: this.heldButtons,
                });
                break;
            case 'key': {
                if (IGNORED_KEYS.has(msg.key)) break;

                const keyCode = windowsKeyCode(msg.code);
                // Printable keys need `text` on keyDown, otherwise no character is inserted.
                // With Ctrl/Meta held it's a shortcut (Ctrl+A, Ctrl+C...), not text.
                const isShortcut = (msg.mods & (MOD_CTRL | MOD_META)) !== 0;
                let text: string | undefined;
                if (msg.kind === 'down' && !isShortcut) {
                    if (msg.key.length === 1) text = msg.key;
                    else if (msg.key === 'Enter') text = '\r';
                }

                await cdp.send('Input.dispatchKeyEvent', {
                    type: msg.kind === 'up' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown',
                    key: msg.key,
                    code: msg.code,
                    modifiers: msg.mods,
                    windowsVirtualKeyCode: keyCode,
                    nativeVirtualKeyCode: keyCode,
                    text,
                    unmodifiedText: text,
                    location: keyLocation(msg.key, msg.code),
                });
                break;
            }
            case 'text':
                if (msg.text) {
                    await cdp.send('Input.insertText', { text: msg.text });
                }
                break;
        }
    }

    async releaseInput(): Promise<void> {
        if (!this.heldButtons || !this.inputSession || this.page.isClosed()) {
            this.heldButtons = 0;
            return;
        }
        const cdp = await this.getInputSession();
        for (const button of MOUSE_BUTTONS) {
            const bit = MOUSE_BUTTON_BITS[button];
            if (!(this.heldButtons & bit)) continue;
            this.heldButtons &= ~bit;
            await cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                ...this.lastMouse,
                button,
                buttons: this.heldButtons,
                clickCount: 1,
            }).catch(() => { });
        }
        // Modifiers are sent per event in CDP, so there is no held keyboard state to reset
    }

    async setViewport(width: number, height: number): Promise<{ width: number; height: number }> {
        const next = clampViewport(width, height);
        const current = this.page.viewport();

        if (current?.width !== next.width || current?.height !== next.height) {
            // Keep other viewport settings (deviceScaleFactor, isMobile...) intact
            await this.page.setViewport({ ...current, ...next });
        }

        const size = this.page.viewport();
        return size ? { width: size.width, height: size.height } : next;
    }

    private async viewportMetrics() {
        return await this.page.evaluate(() => ({
            width: window.innerWidth,
            height: window.innerHeight,
            pageLeft: window.visualViewport?.pageLeft ?? window.scrollX,
            pageTop: window.visualViewport?.pageTop ?? window.scrollY,
            dpr: window.devicePixelRatio || 1,
        }));
    }

    async elementBox(ref: string): Promise<Box> {
        const backendNodeId = this.refMap.get(ref);
        if (!backendNodeId) {
            throw new Error(`Ref [${ref}] not found. Take a new snapshot.`);
        }
        const cdp = await this.page.createCDPSession();
        try {
            await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId });
            const { quads } = await cdp.send('DOM.getContentQuads', { backendNodeId });
            const q = quads[0];
            if (!q) {
                throw new Error(`Element [${ref}] is hidden or has no layout box.`);
            }
            const xs = [q[0]!, q[2]!, q[4]!, q[6]!];
            const ys = [q[1]!, q[3]!, q[5]!, q[7]!];
            const x = Math.min(...xs);
            const y = Math.min(...ys);
            return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
        } finally {
            await cdp.detach().catch(() => { });
        }
    }

    async screenshot(options?: ScreenshotOptions): Promise<ScreenshotResult> {
        const filePath = await nextScreenshotPath();
        const region = options?.ref ? await this.elementBox(options.ref) : options?.clip;
        if (!region) {
            await this.page.screenshot({
                path: filePath,
                type: 'png',
                ...(options?.fullPage ? { fullPage: true } : {}),
            });
            return { path: filePath };
        }

        const vp = await this.viewportMetrics();
        const clip = clampClip(region, options?.padding ?? 0, vp);
        // Puppeteer's `clip` is in document coordinates; scale keeps the PNG 1:1 with CSS px
        await this.page.screenshot({
            path: filePath,
            type: 'png',
            captureBeyondViewport: true,
            clip: {
                x: clip.x + vp.pageLeft,
                y: clip.y + vp.pageTop,
                width: clip.width,
                height: clip.height,
                scale: 1 / vp.dpr,
            },
        });
        return { path: filePath, clip };
    }

    async clickAt(x: number, y: number): Promise<{ x: number; y: number }> {
        await this.page.bringToFront().catch(() => { });
        const vp = await this.viewportMetrics();
        if (x < 0 || y < 0 || x >= vp.width || y >= vp.height) {
            throw new Error(`Point (${x}, ${y}) is outside of the ${vp.width}x${vp.height} viewport.`);
        }
        const cx = Math.round(x);
        const cy = Math.round(y);
        if (this.humanize) {
            const from = this.lastAgentPoint ?? { x: rand(0, vp.width), y: rand(0, vp.height) };
            for (const p of humanPath(from, { x, y })) {
                if (p.dt) await sleep(p.dt);
                await this.page.mouse.move(p.x, p.y);
                this.emitAgentCursor({ kind: 'move', x: p.x, y: p.y });
            }
            await sleep(rand(40, 160));
        } else {
            this.emitAgentCursor({ kind: 'move', x: cx, y: cy });
        }
        this.emitAgentCursor({ kind: 'down', x: cx, y: cy });
        try {
            await this.page.mouse.click(x, y, this.humanize ? { delay: rand(50, 130) } : undefined);
        } finally {
            this.emitAgentCursor({ kind: 'up', x: cx, y: cy });
        }
        this.lastAgentPoint = { x, y };
        return { x, y };
    }

    async findCaptcha(): Promise<CaptchaInfo | null> {
        let picked = pickCaptcha(await this.page.evaluate(collectFrameCandidates));
        if (!picked) return null;
        const vp = await this.viewportMetrics();
        if (!isInViewport(picked.box, vp)) {
            await this.page.evaluate(scrollFrameIntoView, picked.index);
            picked = pickCaptcha(await this.page.evaluate(collectFrameCandidates)) ?? picked;
        }
        const { index: _index, ...info } = picked;
        return info;
    }

    private emitAgentCursor(event: AgentCursorEvent): void {
        for (const cb of this.cursorListeners) {
            cb(event);
        }
    }

    onAgentCursor(cb: AgentCursorListener): () => void {
        this.cursorListeners.add(cb);
        return () => {
            this.cursorListeners.delete(cb);
        };
    }

    onNavigate(cb: () => void): void {
        this.page.on('framenavigated', (frame) => {
            if (frame === this.page.mainFrame()) {
                cb();
            }
        });
    }

    onClose(cb: () => void): void {
        this.page.on('close', () => {
            this.refMap.clear();
            this.cursorListeners.clear();
            this.inputSession = null;
            this.heldButtons = 0;
            cb();
        });
    }
}
