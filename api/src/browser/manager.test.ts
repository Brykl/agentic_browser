import { describe, expect, it } from '@jest/globals';
import { BrowserManager } from './manager.ts';
import type {
    Box,
    BrowserDriver,
    BrowserEngine,
    CaptchaInfo,
    ClickOptions,
    DialogInfo,
    DialogPolicy,
    FillOptions,
    PageDriver,
    ScreenshotOptions,
    ScrollOptions,
    WaitOptions,
} from './types.ts';
import { FillBatchError } from './types.ts';
import { WaitTimeoutError } from './wait.ts';

function createMockPage(initial = { url: 'https://example.com', title: 'Home', snapshot: '[ref=e1] button "Go"\n[ref=e2] textbox "Name"\n[ref=e3] link "A"\n[ref=e4] link "B"' }) {
    const state = {
        ...initial,
        fullSnapshot: `- root:\n  ${initial.snapshot}`,
        failTitleOnce: false,
        clickNavigated: false,
        lastClickOpts: undefined as ClickOptions | undefined,
        lastFillOpts: undefined as FillOptions | undefined,
        lastScrollOpts: undefined as ScrollOptions | undefined,
        lastWaitOpts: undefined as WaitOptions | undefined,
        lastScreenshotOpts: undefined as ScreenshotOptions | undefined,
        lastClickedPoint: undefined as { x: number; y: number } | undefined,
        lastPressedKey: undefined as string | undefined,
        lastHoveredRef: undefined as string | undefined,
        failWaitTimeout: false,
        captcha: null as CaptchaInfo | null,
        boxes: new Map<string, Box>([['e1', { x: 20, y: 30, width: 100, height: 40 }]]),
        dialogPolicy: { action: 'dismiss' } as DialogPolicy,
        dialogs: [] as DialogInfo[],
        historyBack: true,
        historyForward: true,
        onClickExtra: undefined as (() => void) | undefined,
    };

    const page: PageDriver = {
        url: () => state.url,
        title: async () => {
            if (state.failTitleOnce) {
                state.failTitleOnce = false;
                throw new Error('Execution context was destroyed');
            }
            return state.title;
        },
        goto: async (url: string) => {
            state.url = url;
            state.title = `Title for ${url}`;
        },
        goBack: async () => {
            if (state.historyBack) {
                state.url = 'https://example.com/prev';
            }
            return state.historyBack;
        },
        goForward: async () => {
            if (state.historyForward) {
                state.url = 'https://example.com/next';
            }
            return state.historyForward;
        },
        reload: async () => {},
        close: async () => {},
        snapshot: async () => state.snapshot,
        fullSnapshot: async () => state.fullSnapshot,
        click: async (ref: string, options?: ClickOptions) => {
            state.lastClickOpts = options;
            state.onClickExtra?.();
            return { clicked: true as const, ref, x: 10, y: 20, navigated: state.clickNavigated };
        },
        fill: async (ref: string, value: string, options?: FillOptions) => {
            state.lastFillOpts = options;
            if (ref === 'missing') {
                throw new Error('Ref [missing] not found');
            }
            return { filled: true, ref, value };
        },
        press: async (key: string) => {
            state.lastPressedKey = key;
            return { pressed: true as const, key };
        },
        select: async (ref: string, values: string[]) => ({ selected: true as const, ref, values }),
        upload: async (ref: string, files: string[]) => ({ uploaded: true as const, ref, files }),
        hover: async (ref: string) => {
            state.lastHoveredRef = ref;
            return { hovered: true as const, ref, x: 70, y: 50 };
        },
        evaluate: async (expression: string) => ({ result: `eval:${expression}` }),
        wait: async (options: WaitOptions) => {
            state.lastWaitOpts = options;
            if (state.failWaitTimeout) {
                throw new WaitTimeoutError('Wait timed out after 1000ms');
            }
            if (options.url) {
                state.url = `https://example.com${options.url.startsWith('/') ? options.url : '/' + options.url}`;
                state.title = 'Dashboard';
            }
            return { waited: true as const, elapsedMs: 42 };
        },
        getScroll: async () => ({ x: 0, y: 0, maxX: 0, maxY: 1000 }),
        scrollBy: async (left: number, top: number, options?: ScrollOptions) => {
            state.lastScrollOpts = options;
            return { x: left, y: top };
        },
        setDialogPolicy: (policy: DialogPolicy) => {
            state.dialogPolicy = policy;
        },
        consumeDialogs: () => {
            const drained = state.dialogs;
            state.dialogs = [];
            return drained;
        },
        startScreencast: async () => {
            throw new Error('not implemented');
        },
        dispatchInput: async () => {},
        releaseInput: async () => {},
        setViewport: async (width: number, height: number) => ({ width, height }),
        screenshot: async (opts?: ScreenshotOptions) => {
            state.lastScreenshotOpts = opts;
            const clip = opts?.ref ? state.boxes.get(opts.ref) : opts?.clip;
            return { path: '/tmp/s.png', ...(clip ? { clip } : {}) };
        },
        elementBox: async (ref: string) => {
            const box = state.boxes.get(ref);
            if (!box) throw new Error(`Ref [${ref}] not found`);
            return box;
        },
        clickAt: async (x: number, y: number) => {
            state.lastClickedPoint = { x, y };
            return { x, y };
        },
        findCaptcha: async () => state.captcha,
        onAgentCursor: () => () => {},
        onNavigate: () => {},
        onClose: () => {},
    };

    return { page, state };
}

function createMockManager(page: PageDriver): { manager: BrowserManager; emitPopup: (popup: PageDriver) => void } {
    let pageCreatedCb: ((p: PageDriver) => void) | undefined;
    const driver: BrowserDriver = {
        newPage: async () => page,
        close: async () => {},
        isConnected: () => true,
        onDisconnected: () => {},
        onPageCreated: (cb) => {
            pageCreatedCb = cb;
        },
    };
    const engine: BrowserEngine = {
        name: 'mock',
        launch: async () => driver,
    };
    return {
        manager: new BrowserManager([engine], 'mock'),
        emitPopup: (popup: PageDriver) => pageCreatedCb?.(popup),
    };
}

describe('BrowserManager action metadata and snapshot diff', () => {
    it('returns url, title, navigated on click and retries transient title errors', async () => {
        const { page, state } = createMockPage();
        state.failTitleOnce = true;
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        const res = await manager.clickButton(browserId, pageId, 'e1');
        expect(res).toMatchObject({
            clicked: true,
            ref: 'e1',
            url: 'https://example.com',
            title: 'Home',
            navigated: false,
        });
        expect(res?.snapshot).toBeUndefined();
    });

    it('returns diff after previous snapshot and falls back to compact on navigation', async () => {
        const { page, state } = createMockPage();
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        // Seed cache via normal snapshotPage
        await manager.snapshotPage(browserId, pageId);

        // Small change on same URL -> diff
        state.snapshot = '[ref=e1] button "Go"\n[ref=e2] textbox "Name" value="Alice"\n[ref=e3] link "A"\n[ref=e4] link "B"';
        const fillRes = await manager.fillForm(browserId, pageId, 'e2', 'Alice', { snapshot: 'diff' });
        expect(fillRes?.snapshotMode).toBe('diff');
        expect(fillRes?.snapshot).toContain('+ [ref=e2] textbox "Name" value="Alice"');
        expect(fillRes?.navigated).toBe(false);

        // Navigation -> falls back to compact
        state.snapshot = '[ref=e1] heading "Next Page"';
        const navRes = await manager.updatePageUrl(browserId, pageId, 'https://example.com/next', { snapshot: 'diff' });
        expect(navRes?.navigated).toBe(true);
        expect(navRes?.snapshotMode).toBe('compact');
        expect(navRes?.snapshot).toBe('[ref=e1] heading "Next Page"');
    });

    it('fillFields returns metadata and throws FillBatchError with partial progress on failure', async () => {
        const { page } = createMockPage();
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        const ok = await manager.fillFields(
            browserId,
            pageId,
            [
                { ref: 'e2', value: 'Alice' },
                { ref: 'e3', value: 'Bob' },
            ],
            { snapshot: 'compact' },
        );
        expect(ok?.results).toHaveLength(2);
        expect(ok?.url).toBe('https://example.com');
        expect(ok?.snapshotMode).toBe('compact');

        await expect(
            manager.fillFields(browserId, pageId, [
                { ref: 'e2', value: 'Alice' },
                { ref: 'missing', value: 'x' },
            ]),
        ).rejects.toThrow(FillBatchError);
    });

    it('preserves driver-reported navigation on click even when URL is unchanged', async () => {
        const { page, state } = createMockPage();
        state.clickNavigated = true;
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        const res = await manager.clickButton(browserId, pageId, 'e1');
        expect(res?.navigated).toBe(true);
        expect(res?.url).toBe('https://example.com');
    });

    it('waitPage returns elapsedMs, metadata, optional snapshot, and propagates WaitTimeoutError', async () => {
        const { page, state } = createMockPage();
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        state.snapshot = '[ref=e1] heading "Dashboard"';
        const res = await manager.waitPage(
            browserId,
            pageId,
            { url: '/dashboard', load: 'domcontentloaded', timeout: 5000 },
            { snapshot: 'compact' },
        );
        expect(res).toMatchObject({
            waited: true,
            elapsedMs: 42,
            url: 'https://example.com/dashboard',
            title: 'Dashboard',
            navigated: true,
            snapshotMode: 'compact',
            snapshot: '[ref=e1] heading "Dashboard"',
        });
        expect(state.lastWaitOpts).toEqual({ url: '/dashboard', load: 'domcontentloaded', timeout: 5000 });

        state.failWaitTimeout = true;
        await expect(manager.waitPage(browserId, pageId, { text: 'Never' })).rejects.toThrow(WaitTimeoutError);
    });

    it('applies defaultHumanize when omitted and allows per-browser overrides', async () => {
        const { page } = createMockPage();
        const launchedConfigs: Array<{ humanize?: boolean }> = [];
        const driver: BrowserDriver = {
            newPage: async () => page,
            close: async () => {},
            isConnected: () => true,
            onDisconnected: () => {},
        };
        const engine: BrowserEngine = {
            name: 'mock',
            launch: async (config) => {
                launchedConfigs.push({ humanize: config.humanize });
                return driver;
            },
        };

        const manager = new BrowserManager([engine], 'mock', true);
        const bDefault = await manager.createBrowser('u1', {});
        const bFalse = await manager.createBrowser('u2', { humanize: false });
        const bTrue = await manager.createBrowser('u3', { humanize: true });

        expect(launchedConfigs).toEqual([
            { humanize: true },
            { humanize: false },
            { humanize: true },
        ]);

        const summaries = manager.listBrowsers();
        expect(summaries.find((b) => b.id === bDefault)?.humanize).toBe(true);
        expect(summaries.find((b) => b.id === bFalse)?.humanize).toBe(false);
        expect(summaries.find((b) => b.id === bTrue)?.humanize).toBe(true);
    });

    it('assigns sequential browser IDs (1, 2, 3, ...) and advances past custom numeric IDs', async () => {
        const { page } = createMockPage();
        const { manager } = createMockManager(page);

        const b1 = await manager.createBrowser('system', {}, '1');
        const b2 = await manager.createBrowser('u1', {});
        const b3 = await manager.createBrowser('u2', {});
        await manager.closeBrowser(b2);
        const b4 = await manager.createBrowser('u3', {});

        expect([b1, b2, b3, b4]).toEqual(['1', '2', '3', '4']);
    });

    it('generates short unique 6-character alphanumeric page IDs', async () => {
        const { page } = createMockPage();
        const { manager } = createMockManager(page);
        const b1 = await manager.createBrowser('u1', {});
        const b2 = await manager.createBrowser('u2', {});

        const ids = new Set<string>();
        for (let i = 0; i < 20; i++) {
            const pageId = await manager.createPage(i % 2 === 0 ? b1 : b2);
            expect(pageId).toMatch(/^[0-9a-z]{6}$/);
            ids.add(pageId);
        }
        expect(ids.size).toBe(20);
    });

    it('supports element screenshots, captcha detection, coordinate clicks, and human handoff', async () => {
        const { page, state } = createMockPage();
        state.captcha = {
            kind: 'recaptcha-challenge',
            box: { x: 100, y: 120, width: 400, height: 580 },
            src: 'https://www.google.com/recaptcha/api2/bframe',
            title: 'recaptcha challenge',
        };
        const { manager } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        const elShot = await manager.screenshotPage(browserId, pageId, { ref: 'e1', padding: 4 });
        expect(elShot).toEqual({
            path: '/tmp/s.png',
            clip: { x: 20, y: 30, width: 100, height: 40 },
        });
        expect(state.lastScreenshotOpts).toEqual({ ref: 'e1', padding: 4 });

        const capShot = await manager.captchaScreenshot(browserId, pageId, 8);
        expect(capShot).toMatchObject({
            detected: true,
            path: '/tmp/s.png',
            clip: { x: 100, y: 120, width: 400, height: 580 },
        });

        const ptClick = await manager.clickPoint(browserId, pageId, 220, 310, { snapshot: 'compact' });
        expect(ptClick).toMatchObject({
            clicked: true,
            x: 220,
            y: 310,
            url: 'https://example.com',
            snapshotMode: 'compact',
        });

        const handoffPromise = manager.requestHandoff(
            browserId,
            pageId,
            { reason: 'captcha', captcha: true },
            { snapshot: 'diff' },
        );
        // Yield once so requestHandoff reaches handoffs.request()
        await new Promise((r) => setTimeout(r, 10));
        expect(manager.listPages(browserId)[0]?.needsHuman).toBe(true);

        state.snapshot = '[ref=e1] button "Verified"\n[ref=e2] textbox "Name"\n[ref=e3] link "A"\n[ref=e4] link "B"';
        expect(manager.handoffs.resolve(browserId, pageId, 'resolved', 'Solved')).toBe(true);

        const handoffRes = await handoffPromise;
        expect(handoffRes).toMatchObject({
            outcome: 'resolved',
            note: 'Solved',
            screenshotPath: '/tmp/s.png',
            snapshotMode: 'diff',
        });
        expect(handoffRes?.snapshot).toContain('+ [ref=e1] button "Verified"');
        expect(manager.listPages(browserId)[0]?.needsHuman).toBe(false);
    });

    it('supports press, select, upload, hover, back, forward, eval, dialog policy, and popup tracking', async () => {
        const { page, state } = createMockPage();
        const { page: popupPage } = createMockPage({
            url: 'https://accounts.example.com/oauth',
            title: 'OAuth',
            snapshot: '[ref=e1] button "Allow"',
        });
        const { manager, emitPopup } = createMockManager(page);
        const browserId = await manager.createBrowser('u1', {});
        const pageId = await manager.createPage(browserId);

        state.onClickExtra = () => emitPopup(popupPage);
        const clickRes = await manager.clickButton(browserId, pageId, 'e3', { button: 'left', clickCount: 1 });
        expect(clickRes?.openedPageIds).toHaveLength(1);
        const popupId = clickRes!.openedPageIds![0]!;
        expect(manager.hasPage(browserId, popupId)).toBe(true);

        expect(manager.setDialogPolicy(browserId, pageId, { action: 'accept', promptText: 'ok' })).toBe(true);
        expect(state.dialogPolicy).toEqual({ action: 'accept', promptText: 'ok' });
        state.dialogs.push({
            type: 'confirm',
            message: 'Proceed?',
            action: 'accepted',
            timestamp: 1234,
        });

        const pressRes = await manager.pressKey(browserId, pageId, 'Enter', { snapshot: 'compact' });
        expect(pressRes).toMatchObject({ pressed: true, key: 'Enter', snapshotMode: 'compact' });
        expect(pressRes?.dialogs).toEqual([
            { type: 'confirm', message: 'Proceed?', action: 'accepted', timestamp: 1234 },
        ]);
        // Consumed on previous action
        const selectRes = await manager.selectOption(browserId, pageId, 'e2', ['opt1']);
        expect(selectRes).toMatchObject({ selected: true, ref: 'e2', values: ['opt1'] });
        expect(selectRes?.dialogs).toBeUndefined();

        const uploadRes = await manager.uploadFiles(browserId, pageId, 'e2', ['/tmp/a.txt']);
        expect(uploadRes).toMatchObject({ uploaded: true, ref: 'e2', files: ['/tmp/a.txt'] });

        const hoverRes = await manager.hoverElement(browserId, pageId, 'e1');
        expect(hoverRes).toMatchObject({ hovered: true, ref: 'e1', x: 70, y: 50 });

        const backRes = await manager.goBack(browserId, pageId);
        expect(backRes).toMatchObject({ wentBack: true, navigated: true, url: 'https://example.com/prev' });

        const fwdRes = await manager.goForward(browserId, pageId);
        expect(fwdRes).toMatchObject({ wentForward: true, navigated: true, url: 'https://example.com/next' });

        const evalRes = await manager.evaluatePage(browserId, pageId, '1 + 1');
        expect(evalRes).toEqual({ result: 'eval:1 + 1' });

        await manager.fillForm(browserId, pageId, 'e2', 'hello', { append: true, submit: true });
        expect(state.lastFillOpts).toEqual({ append: true, submit: true });

        await manager.scrollPage(browserId, pageId, 0, 200, { ref: 'e1' });
        expect(state.lastScrollOpts).toEqual({ ref: 'e1' });
    });
});
