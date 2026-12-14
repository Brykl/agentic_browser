import { randomInt } from "node:crypto";
import {
    type ActionOptions,
    type AgentCursorListener,
    type BrowserDriver,
    type BrowserEngine,
    type BrowserLaunchConfig,
    type CaptchaInfo,
    type ClickOptions,
    type DialogPolicy,
    type FillFieldInput,
    type FillFieldResult,
    type FillOptions,
    type FrameStream,
    type InputEvent,
    type PageActionMeta,
    type PageDriver,
    type ScreenshotOptions,
    type ScreenshotResult,
    type ScrollOptions,
    type WaitOptions,
    type WaitResult,
    FillBatchError,
} from "./types.ts";
import { computeSnapshotDiff } from "./snapshot-diff.ts";
import { HandoffRegistry, type HandoffListener, type HandoffResult } from "./handoff.ts";

const SETTLE_DELAY_MS = 120;
const TITLE_RETRY_ATTEMPTS = 3;
const TITLE_RETRY_DELAY_MS = 120;
const PAGE_ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const PAGE_ID_LENGTH = 6;

function generateShortPageId(): string {
    let id = "";
    for (let i = 0; i < PAGE_ID_LENGTH; i++) {
        id += PAGE_ID_ALPHABET[randomInt(PAGE_ID_ALPHABET.length)];
    }
    return id;
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

interface BrowserSession {
    browser: BrowserDriver;
    engine: string;
    pages: Map<string, PageDriver>;
    lastSnapshots: Map<string, string>;
    ownerId: string;
    lastUsed: number;
    humanize: boolean;
}

export interface CreatePageParams {
    url?: string;
    viewport?: { width: number; height: number };
}

export interface BrowserSummary {
    id: string;
    engine: string;
    humanize: boolean;
    ownerId: string;
    lastUsed: number;
    pageIds: string[];
}

export interface CaptchaScreenshot {
    detected: boolean;
    captcha?: CaptchaInfo;
    path?: string;
    clip?: ScreenshotResult['clip'];
}

export interface HandoffParams {
    reason: string;
    message?: string;
    /** Highlight and screenshot the element behind this snapshot ref */
    ref?: string;
    /** Locate the captcha automatically and highlight/screenshot it */
    captcha?: boolean;
    timeoutMs?: number;
}

export interface PageInfo {
    browserId: string;
    pageId: string;
    url: string;
    title: string;
}

export class BrowserManager {
    private readonly engines = new Map<string, BrowserEngine>();
    private readonly defaultEngine: string;
    private readonly defaultHumanize: boolean;
    private readonly browsers = new Map<string, BrowserSession>();
    private nextBrowserId = 1;
    private readonly usedPageIds = new Set<string>();
    readonly handoffs = new HandoffRegistry();

    constructor(engines: BrowserEngine[], defaultEngine?: string, defaultHumanize = false) {
        if (engines.length === 0) {
            throw new Error('At least one BrowserEngine is required');
        }
        for (const engine of engines) {
            this.engines.set(engine.name, engine);
        }
        this.defaultEngine = defaultEngine ?? engines[0]!.name;
        this.defaultHumanize = defaultHumanize;
        if (!this.engines.has(this.defaultEngine)) {
            throw new Error(`Unknown default engine: ${this.defaultEngine}`);
        }
    }

    private allocateBrowserId(customBrowserId?: string): string {
        if (customBrowserId !== undefined) {
            if (/^[1-9]\d*$/.test(customBrowserId)) {
                const numeric = Number.parseInt(customBrowserId, 10);
                if (Number.isSafeInteger(numeric) && numeric >= this.nextBrowserId) {
                    this.nextBrowserId = numeric + 1;
                }
            }
            return customBrowserId;
        }

        while (this.browsers.has(String(this.nextBrowserId))) {
            this.nextBrowserId += 1;
        }
        const id = String(this.nextBrowserId);
        this.nextBrowserId += 1;
        return id;
    }

    private allocatePageId(customPageId?: string): string {
        if (customPageId !== undefined) {
            this.usedPageIds.add(customPageId);
            return customPageId;
        }

        let id = generateShortPageId();
        while (this.usedPageIds.has(id)) {
            id = generateShortPageId();
        }
        this.usedPageIds.add(id);
        return id;
    }

    async createBrowser(
        ownerId: string,
        config: BrowserLaunchConfig,
        customBrowserId?: string,
    ): Promise<string> {
        const engineName = config.engine ?? this.defaultEngine;
        const engine = this.engines.get(engineName);
        if (!engine) {
            throw new Error(`Unknown browser engine: ${engineName}`);
        }

        const humanize = config.humanize ?? this.defaultHumanize;
        const browserId = this.allocateBrowserId(customBrowserId);
        const browser = await engine.launch({ ...config, humanize });

        const session: BrowserSession = {
            browser,
            engine: engineName,
            pages: new Map<string, PageDriver>(),
            lastSnapshots: new Map<string, string>(),
            ownerId,
            lastUsed: Date.now(),
            humanize,
        };
        this.browsers.set(browserId, session);

        browser.onPageCreated?.((page) => {
            this.registerPage(browserId, session, page);
        });

        browser.onDisconnected(() => {
            const current = this.browsers.get(browserId);
            this.browsers.delete(browserId);
            for (const pageId of current?.pages.keys() ?? []) {
                this.handoffs.close(browserId, pageId);
            }
        });

        return browserId;
    }

    listEngines(): string[] {
        return [...this.engines.keys()];
    }

    private registerPage(
        browserId: string,
        session: BrowserSession,
        page: PageDriver,
        customPageId?: string,
    ): string {
        const pageId = this.allocatePageId(customPageId);
        session.pages.set(pageId, page);
        session.lastUsed = Date.now();

        page.onClose(() => {
            this.handoffs.close(browserId, pageId);
            session.pages.delete(pageId);
            session.lastSnapshots.delete(pageId);
        });

        return pageId;
    }

    async createPage(
        browserId: string,
        params?: CreatePageParams,
        customPageId?: string,
    ): Promise<string> {
        const session = this.browsers.get(browserId);
        if (!session) throw new Error(`Browser ${browserId} not found`);

        const page = await session.browser.newPage(params?.viewport);
        const pageId = this.registerPage(browserId, session, page, customPageId);

        if (params?.url) {
            try {
                await page.goto(params.url);
            } catch (err) {
                console.error(`Failed to navigate to ${params.url}:`, err);
            }
        }

        return pageId;
    }

    async closeAll(): Promise<void> {
        await Promise.all([...this.browsers.values()].map((s) => s.browser.close()));
    }

    private getPageDriver(browserId: string, pageId: string): PageDriver | undefined {
        const session = this.browsers.get(browserId);
        if (!session) return undefined;
        session.lastUsed = Date.now();
        return session.pages.get(pageId);
    }

    hasBrowser(browserId: string): boolean {
        return this.browsers.has(browserId);
    }

    hasPage(browserId: string, pageId: string): boolean {
        return this.browsers.get(browserId)?.pages.has(pageId) ?? false;
    }

    listBrowsers(): BrowserSummary[] {
        return Array.from(this.browsers.entries(), ([id, session]) => ({
            id,
            engine: session.engine,
            humanize: session.humanize,
            ownerId: session.ownerId,
            lastUsed: session.lastUsed,
            pageIds: [...session.pages.keys()],
        }));
    }

    listPages(browserId: string): Array<{ pageId: string; url: string; needsHuman: boolean }> {
        const session = this.browsers.get(browserId);
        if (!session) return [];
        return Array.from(session.pages.entries(), ([pageId, page]) => ({
            pageId,
            url: page.url(),
            needsHuman: this.handoffs.has(browserId, pageId),
        }));
    }

    private async safeTitle(page: PageDriver): Promise<string> {
        for (let attempt = 0; attempt < TITLE_RETRY_ATTEMPTS; attempt++) {
            try {
                return await page.title();
            } catch {
                if (attempt < TITLE_RETRY_ATTEMPTS - 1) {
                    await delay(TITLE_RETRY_DELAY_MS);
                }
            }
        }
        return '';
    }

    private async collectActionMeta(
        session: BrowserSession,
        pageId: string,
        page: PageDriver,
        prevUrl: string,
        opts?: ActionOptions,
        settle = false,
        driverNavigated = false,
    ): Promise<PageActionMeta> {
        if (settle && opts?.snapshot) {
            await delay(SETTLE_DELAY_MS);
        }

        const url = page.url();
        const title = await this.safeTitle(page);
        const navigated = driverNavigated || prevUrl !== url;
        const dialogs = page.consumeDialogs();
        const baseMeta: PageActionMeta = {
            url,
            title,
            navigated,
            ...(dialogs.length > 0 ? { dialogs } : {}),
        };

        if (!opts?.snapshot) {
            return baseMeta;
        }

        if (opts.snapshot === 'full') {
            const snapshot = await page.fullSnapshot();
            return { ...baseMeta, snapshot, snapshotMode: 'full' };
        }

        if (opts.snapshot === 'compact') {
            const snapshot = await page.snapshot();
            session.lastSnapshots.set(pageId, snapshot);
            return { ...baseMeta, snapshot, snapshotMode: 'compact' };
        }

        // snapshot === 'diff'
        const current = await page.snapshot();
        const previous = session.lastSnapshots.get(pageId);
        session.lastSnapshots.set(pageId, current);

        if (navigated || previous === undefined) {
            return { ...baseMeta, snapshot: current, snapshotMode: 'compact' };
        }

        const diff = computeSnapshotDiff(previous, current);
        return { ...baseMeta, snapshot: diff.text, snapshotMode: diff.mode };
    }

    async getPageActionMeta(
        browserId: string,
        pageId: string,
        opts?: ActionOptions,
    ): Promise<PageActionMeta | undefined> {
        const session = this.browsers.get(browserId);
        if (!session) return undefined;
        session.lastUsed = Date.now();
        const page = session.pages.get(pageId);
        if (!page) return undefined;
        return await this.collectActionMeta(session, pageId, page, page.url(), opts, false);
    }

    async getPageInfo(browserId: string, pageId: string): Promise<PageInfo | undefined> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return {
            browserId,
            pageId,
            url: page.url(),
            title: await this.safeTitle(page),
        };
    }

    async updatePageUrl(
        browserId: string,
        pageId: string,
        url: string,
        opts?: ActionOptions,
    ): Promise<(PageInfo & PageActionMeta) | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        await page.goto(url);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, false);
        return {
            browserId,
            pageId,
            ...meta,
        };
    }

    async snapshotPage(browserId: string, pageId: string): Promise<string | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const snapshot = await page.snapshot();
        session.lastSnapshots.set(pageId, snapshot);
        return snapshot;
    }

    async fullSnapshotPage(browserId: string, pageId: string): Promise<string | undefined> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return await page.fullSnapshot();
    }

    async screenshotPage(
        browserId: string,
        pageId: string,
        opts?: ScreenshotOptions,
    ): Promise<ScreenshotResult | undefined> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return await page.screenshot(opts);
    }

    /** Finds a visible captcha and screenshots just that region. */
    async captchaScreenshot(
        browserId: string,
        pageId: string,
        padding = 0,
    ): Promise<CaptchaScreenshot | undefined> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        const captcha = await page.findCaptcha();
        if (!captcha) return { detected: false };
        const shot = await page.screenshot({ clip: captcha.box, padding });
        return { detected: true, captcha, path: shot.path, clip: shot.clip };
    }

    async clickPoint(
        browserId: string,
        pageId: string,
        x: number,
        y: number,
        opts?: ActionOptions,
    ) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const pageIdsBefore = new Set(session.pages.keys());
        const result = await page.clickAt(x, y);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        const openedPageIds = [...session.pages.keys()].filter((id) => !pageIdsBefore.has(id));
        return {
            clicked: true as const,
            ...result,
            ...meta,
            ...(openedPageIds.length > 0 ? { openedPageIds } : {}),
        };
    }

    /**
     * Pauses the agent until a human finishes a step in the live UI.
     * Resolves `undefined` if the page doesn't exist.
     */
    async requestHandoff(
        browserId: string,
        pageId: string,
        params: HandoffParams,
        actionOpts?: ActionOptions,
        signal?: AbortSignal,
    ): Promise<(HandoffResult & { screenshotPath?: string } & Partial<PageActionMeta>) | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();

        let box: CaptchaInfo['box'] | undefined;
        if (params.ref) {
            box = await page.elementBox(params.ref);
        } else if (params.captcha) {
            box = (await page.findCaptcha())?.box;
        }
        const shot = await page.screenshot(box ? { clip: box, padding: 8 } : undefined);

        const prevUrl = page.url();
        const result = await this.handoffs.request({
            browserId,
            pageId,
            reason: params.reason,
            ...(params.message ? { message: params.message } : {}),
            ...(box ? { box } : {}),
            screenshotPath: shot.path,
            ...(params.timeoutMs !== undefined ? { timeoutMs: params.timeoutMs } : {}),
        }, signal);

        const base = { ...result, screenshotPath: shot.path };
        if (result.outcome === 'closed' || result.outcome === 'aborted' || !session.pages.has(pageId)) {
            return base;
        }
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, actionOpts, false);
        return { ...base, ...meta };
    }

    onHandoff(browserId: string, pageId: string, cb: HandoffListener): () => void {
        return this.handoffs.subscribe(browserId, pageId, cb);
    }

    async clickButton(browserId: string, pageId: string, ref: string, opts?: ActionOptions & ClickOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const pageIdsBefore = new Set(session.pages.keys());
        const result = await page.click(ref, opts);
        const meta = await this.collectActionMeta(
            session,
            pageId,
            page,
            prevUrl,
            opts,
            false,
            Boolean(result.navigated),
        );
        const openedPageIds = [...session.pages.keys()].filter((id) => !pageIdsBefore.has(id));
        return {
            ...result,
            ...meta,
            ...(openedPageIds.length > 0 ? { openedPageIds } : {}),
        };
    }

    async waitPage(
        browserId: string,
        pageId: string,
        waitOpts: WaitOptions,
        actionOpts?: ActionOptions,
    ): Promise<(WaitResult & PageActionMeta) | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.wait(waitOpts);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, actionOpts, false);
        return { ...result, ...meta };
    }

    async fillForm(
        browserId: string,
        pageId: string,
        ref: string,
        value: string,
        opts?: ActionOptions & FillOptions,
    ) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.fill(ref, value, { append: opts?.append, submit: opts?.submit });
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async fillFields(
        browserId: string,
        pageId: string,
        fields: FillFieldInput[],
        opts?: ActionOptions,
    ): Promise<({ results: FillFieldResult[] } & PageActionMeta) | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();

        const completed: FillFieldResult[] = [];

        for (const { ref, value, append, submit } of fields) {
            try {
                const res = await page.fill(ref, value, { append, submit });
                completed.push(res);
            } catch (err) {
                const message = err instanceof Error ? err.message : 'Fill failed';
                throw new FillBatchError(message, ref, completed);
            }
        }

        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { results: completed, ...meta };
    }

    async pressKey(browserId: string, pageId: string, key: string, opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.press(key);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async selectOption(browserId: string, pageId: string, ref: string, values: string[], opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.select(ref, values);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async uploadFiles(browserId: string, pageId: string, ref: string, files: string[], opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.upload(ref, files);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async hoverElement(browserId: string, pageId: string, ref: string, opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.hover(ref);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async goBack(browserId: string, pageId: string, opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const wentBack = await page.goBack();
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, false, wentBack);
        return { wentBack, ...meta };
    }

    async goForward(browserId: string, pageId: string, opts?: ActionOptions) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const wentForward = await page.goForward();
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, false, wentForward);
        return { wentForward, ...meta };
    }

    async evaluatePage(browserId: string, pageId: string, expression: string) {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return await page.evaluate(expression);
    }

    setDialogPolicy(browserId: string, pageId: string, policy: DialogPolicy): boolean {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return false;
        page.setDialogPolicy(policy);
        return true;
    }

    async availableXYscroll(browserId: string, pageId: string) {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return await page.getScroll();
    }

    async scrollPage(
        browserId: string,
        pageId: string,
        left: number,
        top: number,
        opts?: ActionOptions & ScrollOptions,
    ) {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        const result = await page.scrollBy(left, top, opts?.ref ? { ref: opts.ref } : undefined);
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, true);
        return { ...result, ...meta };
    }

    async reloadPage(
        browserId: string,
        pageId: string,
        opts?: ActionOptions,
    ): Promise<({ reloaded: true } & PageActionMeta) | undefined> {
        const session = this.browsers.get(browserId);
        const page = session?.pages.get(pageId);
        if (!session || !page) return undefined;
        session.lastUsed = Date.now();
        const prevUrl = page.url();
        await page.reload();
        const meta = await this.collectActionMeta(session, pageId, page, prevUrl, opts, false);
        return { reloaded: true, ...meta };
    }

    async deletePage(browserId: string, pageId: string): Promise<boolean> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return false;
        await page.close();
        return true;
    }

    async dispatchInput(browserId: string, pageId: string, msg: InputEvent) {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return false;
        await page.dispatchInput(msg);
        return true;
    }
    async releaseInput(browserId: string, pageId: string): Promise<void> {
        await this.getPageDriver(browserId, pageId)?.releaseInput();
    }
    async setViewport(browserId: string, pageId: string, w: number, h: number) {
        return await this.getPageDriver(browserId, pageId)?.setViewport(w, h);
    }

    async closeBrowser(browserId: string): Promise<boolean> {
        const session = this.browsers.get(browserId);
        if (!session) return false;
        this.browsers.delete(browserId);
        for (const pageId of session.pages.keys()) {
            this.handoffs.close(browserId, pageId);
        }
        await session.browser.close();
        return true;
    }

    async startScreencast(browserId: string, pageId: string): Promise<FrameStream | undefined> {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return await page.startScreencast();
    }

    onAgentCursor(browserId: string, pageId: string, cb: AgentCursorListener): (() => void) | undefined {
        const page = this.getPageDriver(browserId, pageId);
        if (!page) return undefined;
        return page.onAgentCursor(cb);
    }
}