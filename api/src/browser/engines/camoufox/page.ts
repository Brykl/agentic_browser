import { randomInt } from "node:crypto";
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
} from "../../types.ts";
import {
    clampClip,
    collectFrameCandidates,
    isInViewport,
    pickCaptcha,
    scrollFrameIntoView,
} from "../../captcha.ts";
import type { Frame, Page, Request } from "playwright-core";
import { compactAriaSnapshot } from "./aria-snapshot.ts";
import {
    IGNORED_KEYS,
    MOD_ALT,
    MOD_CTRL,
    MOD_META,
    MODIFIER_KEYS,
    MOUSE_BUTTONS,
    clampViewport,
    modifierBit,
} from "../../input.ts";
import { nextScreenshotPath } from "../../screenshot.ts";
import { humanPath, pointInside, rand, sleep, visiblePart } from "../../human.ts";
import {
    DEFAULT_CLICK_NAV_DETECT_MS,
    DEFAULT_CLICK_NAV_TIMEOUT_MS,
    WaitTimeoutError,
    clampWaitTimeout,
    isTimeoutError,
    matchUrlPattern,
    remainingMs,
    waitSleep,
} from "../../wait.ts";

/** Target frame budget while the page is actively changing (~25 FPS). */
const ACTIVE_FRAME_MS = 40;
/** Slower poll interval once the page has been static for several frames. */
const IDLE_FRAME_MS = 160;
const IDLE_THRESHOLD = 4;

export class CamoufoxPageDriver implements PageDriver {
    private readonly page: Page;
    private readonly humanize: boolean;
    private lastFrame: Buffer | null = null;
    private readonly frameListeners = new Set<FrameListener>();
    private readonly cursorListeners = new Set<AgentCursorListener>();
    private screencastSubscribers = 0;
    private screencastTimer: ReturnType<typeof setTimeout> | null = null;
    private screencastCapturing = false;
    private captureRequested = false;
    private unchangedFrames = 0;
    /** Modifier keys currently held down via dispatchInput (MOD_* bitmask) */
    private heldModifiers = 0;
    /** Mouse buttons currently held down via dispatchInput */
    private readonly heldButtons = new Set<(typeof MOUSE_BUTTONS)[number]>();
    /** Last mouse coordinates dispatched via Playwright, used to skip redundant moves */
    private lastMouse: { x: number; y: number } | null = null;
    private dialogPolicy: DialogPolicy = { action: 'dismiss' };
    private recentDialogs: DialogInfo[] = [];

    constructor(page: Page, humanize = false) {
        this.page = page;
        this.humanize = humanize;
        this.page.on('dialog', (dialog) => {
            const policy = this.dialogPolicy;
            const info: DialogInfo = {
                type: dialog.type(),
                message: dialog.message(),
                ...(dialog.defaultValue() ? { defaultValue: dialog.defaultValue() } : {}),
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
        return this.page.url()
    }
    async title(): Promise<string> {
        return this.page.title()
    }
    async goto(url: string, options?: GotoOptions): Promise<void> {
        await this.page.goto(url, {
            waitUntil: options?.waitUntil ?? 'domcontentloaded',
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
        this.stopCaptureLoop();
        this.cursorListeners.clear();
        await this.page.close()
        return
    }
    async snapshot(): Promise<string> {
        const raw = await this.page.ariaSnapshot({ mode: 'ai' });
        return compactAriaSnapshot(raw);
    }
    async fullSnapshot(): Promise<string> {
        return await this.page.ariaSnapshot({ mode: 'ai' });
    }
    async click(ref: string, options?: ClickOptions): Promise<ClickResult> {
        await this.page.bringToFront().catch(() => { });
        const locator = this.page.locator(`aria-ref=${ref}`);
        const waitForNav = options?.waitForNavigation ?? true;
        const detectMs = options?.navigationDetectMs ?? DEFAULT_CLICK_NAV_DETECT_MS;
        const navTimeoutMs = options?.navigationTimeoutMs ?? DEFAULT_CLICK_NAV_TIMEOUT_MS;

        const urlBefore = this.page.url();
        let frameNavigated = false;
        let navRequest: Request | null = null;
        let resolveNavStarted: (() => void) | undefined;
        let resolveNavCommitted: (() => void) | undefined;
        const navStarted = new Promise<void>((resolve) => {
            resolveNavStarted = resolve;
        });
        const navCommitted = new Promise<void>((resolve) => {
            resolveNavCommitted = resolve;
        });
        const onFrameNavigated = (frame: Frame) => {
            if (frame === this.page.mainFrame()) {
                frameNavigated = true;
                resolveNavStarted?.();
                resolveNavCommitted?.();
            }
        };
        const onRequest = (req: Request) => {
            if (req.isNavigationRequest() && req.frame() === this.page.mainFrame()) {
                navRequest = req;
                resolveNavStarted?.();
            }
        };
        const onRequestFailed = (req: Request) => {
            if (req === navRequest) {
                resolveNavCommitted?.();
            }
        };
        const onClose = () => {
            resolveNavStarted?.();
            resolveNavCommitted?.();
        };
        if (waitForNav) {
            this.page.on('framenavigated', onFrameNavigated);
            this.page.on('request', onRequest);
            this.page.on('requestfailed', onRequestFailed);
            this.page.on('close', onClose);
        }

        let x: number | undefined;
        let y: number | undefined;
        const button = options?.button ?? 'left';
        const clickCount = options?.clickCount ?? 1;
        try {
            if (!this.humanize) {
                await locator.scrollIntoViewIfNeeded();
                const box = await locator.boundingBox();
                x = box ? Math.round(box.x + box.width / 2) : undefined;
                y = box ? Math.round(box.y + box.height / 2) : undefined;
                if (x !== undefined && y !== undefined) {
                    this.emitAgentCursor({ kind: 'move', x, y });
                    this.emitAgentCursor({ kind: 'down', x, y });
                }
                try {
                    await locator.click({ button, clickCount });
                } finally {
                    if (x !== undefined && y !== undefined) {
                        this.emitAgentCursor({ kind: 'up', x, y });
                    }
                }
            } else {
                await locator.click({ trial: true });

                const box = await locator.boundingBox();
                if (!box) throw new Error(`Element [${ref}] is hidden or has no layout box.`);
                const vp = this.page.viewportSize() ?? { width: 1280, height: 720 };
                const target = pointInside(visiblePart(box, vp));

                const from = this.lastMouse ?? { x: rand(0, vp.width), y: rand(0, vp.height) };
                for (const p of humanPath(from, target)) {
                    if (p.dt) await sleep(p.dt);
                    await this.moveMouseIfNeeded(p.x, p.y);
                    this.emitAgentCursor({ kind: 'move', x: p.x, y: p.y });
                }

                const clickX = Math.round(target.x);
                const clickY = Math.round(target.y);
                await sleep(rand(40, 160));
                for (let c = 1; c <= clickCount; c++) {
                    this.emitAgentCursor({ kind: 'down', x: clickX, y: clickY });
                    try {
                        await this.page.mouse.down({ button, clickCount: c });
                        await sleep(rand(50, 130));
                        await this.page.mouse.up({ button, clickCount: c });
                    } finally {
                        this.emitAgentCursor({ kind: 'up', x: clickX, y: clickY });
                    }
                    if (c < clickCount) await sleep(rand(40, 90));
                }
                x = target.x;
                y = target.y;
            }

            if (!waitForNav || this.page.isClosed()) {
                return { clicked: true, ref, x, y, navigated: false };
            }

            if (!navRequest && !frameNavigated && this.page.url() === urlBefore && detectMs > 0) {
                await Promise.race([navStarted, waitSleep(detectMs)]);
            }

            const navDeadline = Date.now() + navTimeoutMs;
            if (navRequest && !frameNavigated && !this.page.isClosed()) {
                await Promise.race([navCommitted, waitSleep(navTimeoutMs)]);
            }

            const navigated = frameNavigated || (!this.page.isClosed() && this.page.url() !== urlBefore);
            if (navigated && !this.page.isClosed()) {
                const remaining = navDeadline - Date.now();
                if (remaining > 0) {
                    await this.page.waitForLoadState('domcontentloaded', { timeout: remaining }).catch(() => { });
                }
            }

            return { clicked: true, ref, x, y, navigated };
        } finally {
            if (waitForNav) {
                this.page.off('framenavigated', onFrameNavigated);
                this.page.off('request', onRequest);
                this.page.off('requestfailed', onRequestFailed);
                this.page.off('close', onClose);
            }
        }
    }

    /**
     * Insert text into a focused `contenteditable` element (e.g. Lexical in WhatsApp Web,
     * Draft.js, Slate) via a synthetic `paste` event, avoiding Firefox/Playwright
     * `keyboard.insertText` text duplication on rich-text editors.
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

    async fill(ref: string, value: string, options?: FillOptions): Promise<{ filled: boolean; ref: string; value: string }> {
        await this.click(ref, { waitForNavigation: false });

        if (!options?.append) {
            await this.page.keyboard.press('ControlOrMeta+a');
            await this.page.keyboard.press('Backspace');
        }

        if (value.length > 0) {
            if (await this.fillContentEditable(value)) {
                if (options?.submit) await this.page.keyboard.press('Enter');
                return { filled: true, ref, value };
            }

            if (this.humanize) {
                const chars = [...value];
                for (let i = 0; i < chars.length; i++) {
                    await this.page.keyboard.type(chars[i]!, { delay: randomInt(10, 25) });
                    if (i < chars.length - 1) {
                        await sleep(randomInt(15, 50));
                    }
                }
            } else {
                await this.page.keyboard.insertText(value);
            }
        }
        if (options?.submit) {
            await this.page.keyboard.press('Enter');
        }
        return { filled: true, ref, value };
    }

    async press(key: string): Promise<PressResult> {
        await this.page.bringToFront().catch(() => { });
        await this.page.keyboard.press(key);
        return { pressed: true, key };
    }

    async select(ref: string, values: string[]): Promise<SelectResult> {
        const locator = this.page.locator(`aria-ref=${ref}`);
        await locator.scrollIntoViewIfNeeded();
        const selected = await locator.selectOption(values);
        return { selected: true, ref, values: selected };
    }

    async upload(ref: string, files: string[]): Promise<UploadResult> {
        const locator = this.page.locator(`aria-ref=${ref}`);
        await locator.setInputFiles(files);
        return { uploaded: true, ref, files };
    }

    async hover(ref: string): Promise<HoverResult> {
        await this.page.bringToFront().catch(() => { });
        const locator = this.page.locator(`aria-ref=${ref}`);
        await locator.scrollIntoViewIfNeeded();
        const box = await locator.boundingBox();
        const x = box ? Math.round(box.x + box.width / 2) : undefined;
        const y = box ? Math.round(box.y + box.height / 2) : undefined;
        if (x !== undefined && y !== undefined) {
            this.emitAgentCursor({ kind: 'move', x, y });
        }
        await locator.hover();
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

    async wait(options: WaitOptions): Promise<WaitResult> {
        const startedAt = Date.now();
        const timeout = clampWaitTimeout(options.timeout);
        const deadline = startedAt + timeout;

        try {
            if (options.url) {
                const pattern = options.url;
                if (!matchUrlPattern(this.page.url(), pattern)) {
                    await this.page.waitForURL((u) => matchUrlPattern(u.href, pattern), {
                        timeout: remainingMs(deadline, `url matching "${pattern}"`, timeout),
                        waitUntil: 'commit',
                    });
                }
            }

            if (options.load) {
                await this.page.waitForLoadState(options.load, {
                    timeout: remainingMs(deadline, `load state "${options.load}"`, timeout),
                });
            }

            if (options.text) {
                await this.page.getByText(options.text).first().waitFor({
                    state: 'visible',
                    timeout: remainingMs(deadline, `text "${options.text}"`, timeout),
                });
            }

            if (options.textGone) {
                await this.page.getByText(options.textGone).first().waitFor({
                    state: 'hidden',
                    timeout: remainingMs(deadline, `text gone "${options.textGone}"`, timeout),
                });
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
            await this.moveMouseIfNeeded(cx, cy);
            await this.page.mouse.wheel(left, top);
            return await this.page.locator(`aria-ref=${options.ref}`)
                .evaluate((el) => ({ x: el.scrollLeft, y: el.scrollTop }))
                .catch(() => ({ x: left, y: top }));
        }
        return await this.page.evaluate(
            ({ x, y }) => {
                window.scrollBy(x, y);
                return { x: window.scrollX, y: window.scrollY };
            },
            { x: left, y: top },
        );
    }
    /**
     * Camoufox's native `page.screencast` captures from document `(0, 0)` without
     * applying scroll offsets (leaving normal content frozen while `position: fixed`
     * headers drift down by `scrollY`). Poll `page.screenshot()` instead, which
     * passes the scrolled viewport clip and renders accurately.
     */
    private async captureFrame(): Promise<void> {
        if (this.page.isClosed()) return;
        if (this.screencastCapturing) {
            this.captureRequested = true;
            return;
        }
        this.screencastCapturing = true;
        const startedAt = Date.now();
        try {
            const buf = await this.page.screenshot({
                type: 'jpeg',
                quality: 70,
                animations: 'allow',
            });
            const changed = !this.lastFrame || !buf.equals(this.lastFrame);
            if (changed) {
                this.lastFrame = buf;
                this.unchangedFrames = 0;
                for (const cb of this.frameListeners) {
                    cb(buf);
                }
            } else {
                this.unchangedFrames++;
            }
        } catch {
            // Ignore transient errors while page is navigating or closing
        } finally {
            this.screencastCapturing = false;
            const elapsed = Date.now() - startedAt;
            if (this.captureRequested && this.screencastSubscribers > 0 && !this.page.isClosed()) {
                this.captureRequested = false;
                this.scheduleNextFrame(ACTIVE_FRAME_MS);
            } else {
                this.scheduleNextFrame(elapsed);
            }
        }
    }

    private scheduleNextFrame(elapsedMs = 0): void {
        if (this.screencastSubscribers === 0 || this.page.isClosed() || this.screencastTimer) {
            return;
        }
        const targetMs = this.unchangedFrames >= IDLE_THRESHOLD ? IDLE_FRAME_MS : ACTIVE_FRAME_MS;
        const delay = Math.max(0, targetMs - elapsedMs);
        this.screencastTimer = setTimeout(() => {
            this.screencastTimer = null;
            void this.captureFrame();
        }, delay);
    }

    private triggerImmediateCapture(): void {
        if (this.screencastSubscribers === 0 || this.page.isClosed()) return;
        this.unchangedFrames = 0;
        if (this.screencastCapturing) {
            this.captureRequested = true;
            return;
        }
        this.stopCaptureLoop();
        void this.captureFrame();
    }

    private stopCaptureLoop(): void {
        if (this.screencastTimer) {
            clearTimeout(this.screencastTimer);
            this.screencastTimer = null;
        }
        this.captureRequested = false;
    }

    async startScreencast(): Promise<FrameStream> {
        await this.page.bringToFront().catch(() => { });

        const wasIdle = this.screencastSubscribers === 0;
        this.screencastSubscribers++;
        this.unchangedFrames = 0;

        if (wasIdle || !this.lastFrame) {
            await this.captureFrame();
        }

        let stopped = false;
        const streamListeners = new Set<FrameListener>();
        return {
            getFrame: () => this.lastFrame,
            onFrame: (cb) => {
                if (stopped) return () => { };
                streamListeners.add(cb);
                this.frameListeners.add(cb);
                return () => {
                    streamListeners.delete(cb);
                    this.frameListeners.delete(cb);
                };
            },
            stop: async () => {
                if (stopped) return;
                stopped = true;
                for (const cb of streamListeners) {
                    this.frameListeners.delete(cb);
                }
                streamListeners.clear();
                this.screencastSubscribers = Math.max(0, this.screencastSubscribers - 1);
                if (this.screencastSubscribers === 0) {
                    this.stopCaptureLoop();
                }
            },
        };
    }
    /**
     * Press/release Alt/Control/Meta/Shift so Playwright's keyboard state matches `mods`.
     * Playwright applies held keyboard modifiers to mouse events (Shift+click, Ctrl+click...).
     */
    private async syncModifiers(mods: number): Promise<void> {
        for (const [bit, name] of MODIFIER_KEYS) {
            const wanted = (mods & bit) !== 0;
            const held = (this.heldModifiers & bit) !== 0;
            if (wanted && !held) {
                await this.page.keyboard.down(name);
                this.heldModifiers |= bit;
            } else if (!wanted && held) {
                await this.page.keyboard.up(name);
                this.heldModifiers &= ~bit;
            }
        }
    }

    private async pressKey(kind: 'down' | 'up', key: string, code: string, mods: number): Promise<void> {
        const keyboard = this.page.keyboard;
        const send = (k: string) => (kind === 'down' ? keyboard.down(k) : keyboard.up(k));
        try {
            await send(key);
        } catch {
            // Playwright's keyboard.down/up only know US layout keys.
            // For printable non-US characters (e.g. Cyrillic) without shortcut modifiers,
            // insert the character directly instead of falling back to the US physical key code.
            const isShortcut = (mods & (MOD_ALT | MOD_CTRL | MOD_META)) !== 0;
            if (!isShortcut && key.length === 1) {
                if (kind === 'down') {
                    await keyboard.insertText(key).catch(() => { });
                }
                return;
            }
            if (code && code !== key) {
                await send(code).catch(() => { });
            }
        }
    }

    private async viewportSize(): Promise<{ width: number; height: number }> {
        return this.page.viewportSize()
            ?? await this.page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
    }

    async elementBox(ref: string): Promise<Box> {
        const locator = this.page.locator(`aria-ref=${ref}`);
        await locator.scrollIntoViewIfNeeded();
        const box = await locator.boundingBox();
        if (!box) throw new Error(`Element [${ref}] is hidden or has no layout box.`);
        return box;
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
        // Playwright's `clip` is in viewport coordinates
        const clip = clampClip(region, options?.padding ?? 0, await this.viewportSize());
        await this.page.screenshot({ path: filePath, type: 'png', clip, scale: 'css' });
        return { path: filePath, clip };
    }

    async clickAt(x: number, y: number): Promise<{ x: number; y: number }> {
        await this.page.bringToFront().catch(() => { });
        const vp = await this.viewportSize();
        if (x < 0 || y < 0 || x >= vp.width || y >= vp.height) {
            throw new Error(`Point (${x}, ${y}) is outside of the ${vp.width}x${vp.height} viewport.`);
        }
        const cx = Math.round(x);
        const cy = Math.round(y);
        if (this.humanize) {
            const from = this.lastMouse ?? { x: rand(0, vp.width), y: rand(0, vp.height) };
            for (const p of humanPath(from, { x, y })) {
                if (p.dt) await sleep(p.dt);
                await this.moveMouseIfNeeded(p.x, p.y);
                this.emitAgentCursor({ kind: 'move', x: p.x, y: p.y });
            }
            await sleep(rand(40, 160));
        } else {
            await this.moveMouseIfNeeded(cx, cy);
            this.emitAgentCursor({ kind: 'move', x: cx, y: cy });
        }
        this.emitAgentCursor({ kind: 'down', x: cx, y: cy });
        try {
            await this.page.mouse.down();
            if (this.humanize) await sleep(rand(50, 130));
            await this.page.mouse.up();
        } finally {
            this.emitAgentCursor({ kind: 'up', x: cx, y: cy });
        }
        return { x, y };
    }

    async findCaptcha(): Promise<CaptchaInfo | null> {
        let picked = pickCaptcha(await this.page.evaluate(collectFrameCandidates));
        if (!picked) return null;
        if (!isInViewport(picked.box, await this.viewportSize())) {
            await this.page.evaluate(scrollFrameIntoView, picked.index);
            picked = pickCaptcha(await this.page.evaluate(collectFrameCandidates)) ?? picked;
        }
        const { index: _index, ...info } = picked;
        return info;
    }

    private async moveMouseIfNeeded(x: number, y: number): Promise<void> {
        if (this.lastMouse?.x === x && this.lastMouse.y === y) return;
        await this.page.mouse.move(x, y);
        this.lastMouse = { x, y };
    }

    async dispatchInput(msg: InputEvent): Promise<void> {
        if (this.page.isClosed()) return;

        switch (msg.t) {
            case 'mouse': {
                const button = MOUSE_BUTTONS[msg.button] ?? 'left';
                const clickCount = msg.clicks ?? 1;

                await this.syncModifiers(msg.mods);
                await this.moveMouseIfNeeded(msg.x, msg.y);
                if (msg.kind === 'down') {
                    this.heldButtons.add(button);
                    await this.page.mouse.down({ button, clickCount });
                } else if (msg.kind === 'up') {
                    this.heldButtons.delete(button);
                    await this.page.mouse.up({ button, clickCount });
                }
                break;
            }
            case 'wheel':
                await this.moveMouseIfNeeded(msg.x, msg.y);
                await this.page.mouse.wheel(msg.dx, msg.dy);
                break;
            case 'key': {
                if (IGNORED_KEYS.has(msg.key)) break;

                const bit = modifierBit(msg.key);
                if (bit) {
                    // The modifier key itself: track its state instead of syncing from `mods`
                    const held = (this.heldModifiers & bit) !== 0;
                    if (msg.kind === 'down' && !held) {
                        await this.page.keyboard.down(msg.key);
                        this.heldModifiers |= bit;
                    } else if (msg.kind === 'up' && held) {
                        await this.page.keyboard.up(msg.key);
                        this.heldModifiers &= ~bit;
                    }
                    break;
                }

                await this.syncModifiers(msg.mods);
                await this.pressKey(msg.kind, msg.key, msg.code, msg.mods);
                break;
            }
            case 'text':
                if (msg.text) {
                    await this.page.keyboard.insertText(msg.text);
                }
                break;
        }

        this.triggerImmediateCapture();
    }

    async releaseInput(): Promise<void> {
        if (this.page.isClosed()) {
            this.heldButtons.clear();
            this.heldModifiers = 0;
            return;
        }
        for (const button of [...this.heldButtons]) {
            this.heldButtons.delete(button);
            await this.page.mouse.up({ button }).catch(() => { });
        }
        await this.syncModifiers(0).catch(() => { this.heldModifiers = 0; });
    }

    async setViewport(width: number, height: number): Promise<{ width: number; height: number }> {
        const next = clampViewport(width, height);
        const current = this.page.viewportSize();

        if (current?.width !== next.width || current?.height !== next.height) {
            await this.page.setViewportSize(next);
            this.triggerImmediateCapture();
        }

        const size = this.page.viewportSize();
        return size ? { width: size.width, height: size.height } : next;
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
        this.page.on('close', cb)
    }
}