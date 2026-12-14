import { Camoufox, type NewBrowserOptions } from "camoufox";
import type { BrowserDriver, BrowserEngine, BrowserLaunchConfig, PageDriver } from "../../types.ts";
import { CamoufoxPageDriver } from "./page.ts";
import type { Browser, Page } from "playwright-core";

class CamoufoxBrowserDriver implements BrowserDriver {
    private readonly browser: Browser;
    private readonly humanize: boolean;
    private readonly defaultViewport?: { width: number; height: number };
    private readonly knownPages = new WeakSet<Page>();
    private readonly pageCreatedListeners = new Set<(page: PageDriver) => void>();

    constructor(browser: Browser, humanize = false, defaultViewport?: { width: number; height: number }) {
        this.browser = browser;
        this.humanize = humanize;
        this.defaultViewport = defaultViewport;
    }

    private attachPopupListener(page: Page): void {
        page.on('popup', (popup) => {
            if (this.knownPages.has(popup)) return;
            this.knownPages.add(popup);
            this.attachPopupListener(popup);
            const driver = new CamoufoxPageDriver(popup, this.humanize);
            for (const cb of this.pageCreatedListeners) {
                cb(driver);
            }
        });
    }

    async newPage(viewport?: { width: number; height: number }): Promise<PageDriver> {
        const vp = viewport ?? this.defaultViewport ?? { width: 1920, height: 1080 };
        const page: Page = await this.browser.newPage({
            baseURL: 'https://google.com',
            viewport: vp,
        })
        this.knownPages.add(page);
        this.attachPopupListener(page);

        return new CamoufoxPageDriver(page, this.humanize)
    }

    async close(): Promise<void> {
        this.pageCreatedListeners.clear();
        return this.browser.close()
    }

    isConnected(): boolean {
        return this.browser.isConnected()
    }

    onDisconnected(cb: () => void): void {
        this.browser.on('disconnected', cb)
    }

    onPageCreated(cb: (page: PageDriver) => void): void {
        this.pageCreatedListeners.add(cb);
    }
}

export class CamoufoxEngine implements BrowserEngine {
    readonly name = 'camoufox'

    async launch(config: BrowserLaunchConfig): Promise<BrowserDriver> {
        const humanize = config.humanize ?? false;
        const options: NewBrowserOptions = {
            headless: config.headless ?? true,
            ...(config.proxy ? { proxy: config.proxy } : {}),
        }

        const browser: Browser = await Camoufox(options)

        return new CamoufoxBrowserDriver(browser, humanize, config.viewport)
    }
}