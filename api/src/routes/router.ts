import type { FastifyInstance } from 'fastify'
import { RouterV1 } from './v1/v1.ts'
import { WsRouteV1 } from './v1/ws.ts';
import { BrowserManager } from '../browser/manager.ts';
import { PuppeteerEngine } from '../browser/engines/puppeteer/engine.ts';
import { loadChromeProfile } from '../browser/engines/puppeteer/chrome-profile.ts';
import type { BrowserLaunchConfig } from '../browser/types.ts';
import type { IncomingHttpHeaders } from 'node:http';


export const DEFAULT_BROWSER_ID = "1";
export const DEFAULT_PAGE_ID = "default";

export async function ApiRouter(fastify: FastifyInstance, options: {
    engine: string;
    allowRequest?: (headers: IncomingHttpHeaders) => boolean;
}) {
    let ready: boolean = false
    const chromeMode = options.engine === 'chrome';

    const humanizeEnv = (process.env.AGENTIC_BROWSER_HUMANIZE ?? process.env.BROWSER_HUMANIZE)?.trim().toLowerCase();
    const defaultHumanize = humanizeEnv === 'true' || humanizeEnv === '1';

    const engines = chromeMode
        ? [new PuppeteerEngine(await loadChromeProfile())]
        : [new PuppeteerEngine(), new (await import('../browser/engines/camoufox/engine.ts')).CamoufoxEngine()];
    const browserManager = new BrowserManager(engines, options.engine, defaultHumanize);

    fastify.addHook('onReady', async () => {
        const headlessEnv = (process.env.AGENTIC_BROWSER_HEADLESS ?? process.env.BROWSER_HEADLESS)?.trim().toLowerCase();
        const headless = !chromeMode && headlessEnv !== 'false' && headlessEnv !== '0';
        const defaultUrl = process.env.AGENTIC_BROWSER_DEFAULT_URL?.trim() || "about:blank";

        try {
            const config: BrowserLaunchConfig = {
                headless,
                humanize: defaultHumanize,
            }
            const browserId = await browserManager.createBrowser("system", config, DEFAULT_BROWSER_ID)
            const pageId = await browserManager.createPage(
                browserId,
                defaultUrl ? { url: defaultUrl } : undefined,
                DEFAULT_PAGE_ID,
            );
            ready = true
            fastify.log.info(
                { browserId, pageId, headless: config.headless, humanize: config.humanize },
                'Default browser and page initialized',
            );
        } catch (err) {
            if (chromeMode) {
                await browserManager.closeAll();
                throw err;
            }
            fastify.log.error(err, 'Failed to initialize default browser and page');
        }
    })

    fastify.addHook('onClose', async () => {
        await browserManager.closeAll()
    })

    fastify.register(RouterV1, {
        prefix: '/v1',
        browserManager,
        isReady: () => ready && (!chromeMode || browserManager.listBrowsers().length > 0),
        engine: options.engine,
    });
    fastify.register(WsRouteV1, { prefix: '/v1', browserManager, allowRequest: options.allowRequest });
}
