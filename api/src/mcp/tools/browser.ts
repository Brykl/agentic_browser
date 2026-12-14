import * as z from 'zod/v4';
import { McpServer } from '@modelcontextprotocol/server';
import type { BrowserManager } from '../../browser/manager.ts';

export function ListBrowsersTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'list-browsers',
        {
            description: 'List active browser sessions and their open page IDs',
            inputSchema: z.object({}),
        },
        async () => {
            return {
                content: [{ type: 'text', text: JSON.stringify({ browsers: browserManager.listBrowsers() }) }],
            };
        },
    );
}

export function CreateBrowserTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'create-browser',
        {
            description: 'Create instance of browser',
            inputSchema: z.object({
                ownerId: z.string(),
                headless: z.boolean().optional(),
                engine: z.string().optional(),
                humanize: z.boolean().optional(),
                proxy: z.object({
                    server: z.string().min(1),
                    username: z.string().optional(),
                    password: z.string().optional(),
                }).optional(),
                viewport: z.object({
                    width: z.int().min(320).max(7680),
                    height: z.int().min(240).max(4320),
                }).optional(),
            })
        },
        async ({ ownerId, headless = true, engine, humanize, proxy, viewport }) => {
            try {
                const browserId = await browserManager.createBrowser(ownerId, { headless, engine, humanize, proxy, viewport })
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to create browser: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        }
    )
}

export function CloseBrowserTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'close-browser',
        {
            description: 'Close a browser session and all of its pages',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
            }),
        },
        async ({ browserId }) => {
            const deleted = await browserManager.closeBrowser(browserId);
            if (!deleted) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Browser with ID ${browserId} not found` }],
                };
            }
            return {
                content: [{ type: 'text', text: JSON.stringify({ browserId, deleted: true }) }],
            };
        },
    );
}