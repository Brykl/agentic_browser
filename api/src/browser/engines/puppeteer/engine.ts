import puppeteerCore from 'puppeteer-core';
import type { Browser, CreatePageOptions, LaunchOptions, Page } from 'puppeteer-core';
import type { BrowserDriver, BrowserEngine, BrowserLaunchConfig, PageDriver } from "../../types.ts";
import { PuppeteerPageDriver } from "./page.ts";
import type { ChromeProfile } from './chrome-profile.ts';

class PuppeteerBrowserDriver implements BrowserDriver {
    private readonly browser: Browser;
    private readonly humanize: boolean;

    private readonly chromeMode: boolean;
    private startupPage?: Page;

    constructor(browser: Browser, humanize = false, chromeMode = false, startupPage?: Page) {
        this.browser = browser;
        this.humanize = humanize;
        this.chromeMode = chromeMode;
        this.startupPage = startupPage;
    }

    async newPage(viewport: { width: number; height: number } = { width: 1920, height: 1080 }): Promise<PageDriver> {
        const options: CreatePageOptions = {
            type: 'tab'
        }
        const startupPage = this.startupPage;
        this.startupPage = undefined;
        const page = startupPage && !startupPage.isClosed() ? startupPage : await this.browser.newPage(options);

        await page.setViewport(viewport)

        if (!this.chromeMode) await page.goto("https://google.com")

        return new PuppeteerPageDriver(page, this.humanize)
    }

    async close(): Promise<void> {
        await this.browser.close()
    }

    isConnected(): boolean {
        return this.browser.connected
    }

    onDisconnected(cb: () => void): void {
        this.browser.on('disconnected', cb)
    }
}

export class PuppeteerEngine implements BrowserEngine {
    readonly name: 'chrome' | 'puppeteer';
    private readonly chromeProfile?: ChromeProfile;
    private profileInUse = false;

    constructor(chromeProfile?: ChromeProfile) {
        this.name = chromeProfile ? 'chrome' : 'puppeteer';
        this.chromeProfile = chromeProfile;
    }

    async launch(config: BrowserLaunchConfig): Promise<BrowserDriver> {
        const humanize = config.humanize ?? false;
        if (this.chromeProfile) {
            if (config.proxy) throw new Error('Proxy overrides are unavailable for the dedicated Chrome profile.');
            const browser = await this.launchChrome(this.chromeProfile);
            try {
                const startupPage = (await browser.pages()).find(page => page.url() === 'about:blank');
                return new PuppeteerBrowserDriver(browser, humanize, true, startupPage);
            } catch (error) {
                await browser.close();
                throw error;
            }
        }

        const args: string[] = [];
        if (config.proxy?.server) {
            args.push(`--proxy-server=${config.proxy.server}`);
        }
        const options: LaunchOptions = {
            headless: config.headless ?? true,
            ...(args.length > 0 ? { args } : {}),
        }
        const browser = await (await import('puppeteer')).default.launch(options);
        return new PuppeteerBrowserDriver(browser, humanize)
    }

    private async launchChrome(profile: ChromeProfile): Promise<Browser> {
        if (this.profileInUse) {
            throw new Error('The Agentic Browser Chrome profile already has a browser. Use its existing session.');
        }

        this.profileInUse = true;
        try {
            const browser = await puppeteerCore.launch({
                browser: 'chrome',
                ...profile,
                headless: false,
                pipe: true,
                timeout: 20_000,
                args: ['--profile-directory=Default'],
            });
            browser.once('disconnected', () => { this.profileInUse = false; });
            return browser;
        } catch (error) {
            this.profileInUse = false;
            throw new Error('Could not start Google Chrome. Close the Agentic Browser profile window if it is open.', { cause: error });
        }
    }
}
