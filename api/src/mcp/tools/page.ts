import * as z from 'zod/v4';
import { McpServer } from '@modelcontextprotocol/server';
import type { BrowserManager } from '../../browser/manager.ts';


export function ListPagesTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'list-pages',
        {
            description: 'List open pages/tabs in a browser session',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
            }),
        },
        async ({ browserId }) => {
            if (!browserManager.hasBrowser(browserId)) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Browser with ID ${browserId} not found` }],
                };
            }
            return {
                content: [{ type: 'text', text: JSON.stringify({ browserId, pages: browserManager.listPages(browserId) }) }],
            };
        },
    );
}

export function OpenPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'open-page',
        {
            description: 'Open a new tab/page in a browser session, optionally navigating to a URL',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                url: z.string().optional().describe('Initial URL to navigate to'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include accessibility snapshot'),
            }),
        },
        async ({ browserId, url, snapshot }) => {
            try {
                const pageId = await browserManager.createPage(browserId, url ? { url } : undefined);
                const meta = await browserManager.getPageActionMeta(browserId, pageId, { snapshot });
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...(meta ?? {}) }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to open page: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function ClosePageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'close-page',
        {
            description: 'Close a page/tab',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
            }),
        },
        async ({ browserId, pageId }) => {
            const deleted = await browserManager.deletePage(browserId, pageId);
            if (!deleted) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                };
            }
            return {
                content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, deleted: true }) }],
            };
        },
    );
}

export function NavigatePageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'navigate-page',
        {
            description: 'Navigate a page to a URL',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                url: z.string().min(1).describe('Target URL'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, url, snapshot }) => {
            try {
                const result = await browserManager.updatePageUrl(browserId, pageId, url, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify(result) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to navigate page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function ReloadPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'reload-page',
        {
            description: 'Reload a page',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, snapshot }) => {
            try {
                const result = await browserManager.reloadPage(browserId, pageId, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to reload page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function GoBackTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'go-back',
        {
            description: 'Navigate back in browser history',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, snapshot }) => {
            try {
                const result = await browserManager.goBack(browserId, pageId, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to go back on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function GoForwardTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'go-forward',
        {
            description: 'Navigate forward in browser history',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, snapshot }) => {
            try {
                const result = await browserManager.goForward(browserId, pageId, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to go forward on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function SnapshotPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'snapshot-page',
        {
            description: 'Capture the accessibility tree snapshot of a page with [ref=eN] element IDs',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                full: z.boolean().optional().describe('Return full uncompacted accessibility tree'),
            }),
        },
        async ({ browserId, pageId, full }) => {
            try {
                const snapshot = full
                    ? await browserManager.fullSnapshotPage(browserId, pageId)
                    : await browserManager.snapshotPage(browserId, pageId);
                if (snapshot === undefined) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: snapshot }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to snapshot page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function FillPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'fill-page',
        {
            description: 'Fill one or multiple form fields by snapshot ref',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).optional().describe('Snapshot ref ID for single-field fill'),
                value: z.string().optional().describe('Value for single-field fill'),
                append: z.boolean().optional().describe('Append instead of clearing existing text'),
                submit: z.boolean().optional().describe('Press Enter after filling'),
                fields: z.array(z.object({
                    ref: z.string().min(1),
                    value: z.string(),
                    append: z.boolean().optional(),
                    submit: z.boolean().optional(),
                })).min(1).max(50).optional().describe('Batch list of fields to fill'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, ref, value, append, submit, fields, snapshot }) => {
            try {
                if (fields && (ref !== undefined || value !== undefined)) {
                    throw new Error('Provide either ref/value or fields, not both');
                }
                if (!fields && (!ref || value === undefined)) {
                    throw new Error('Provide ref and value, or fields');
                }
                const result = fields
                    ? await browserManager.fillFields(browserId, pageId, fields, { snapshot })
                    : await browserManager.fillForm(browserId, pageId, ref!, value!, { snapshot, append, submit });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, filled: true, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to fill on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function PressKeyTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'press-key',
        {
            description: 'Press a keyboard key or shortcut combination (e.g. Enter, Escape, Tab, Control+Enter)',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                key: z.string().min(1).describe('Key or shortcut combo'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, key, snapshot }) => {
            try {
                const result = await browserManager.pressKey(browserId, pageId, key, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to press key on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function SelectOptionTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'select-option',
        {
            description: 'Select one or more options in a native <select> element by value or label',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).describe('Snapshot ref ID of the <select> element'),
                values: z.array(z.string()).min(1).describe('Option values or labels to select'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, ref, values, snapshot }) => {
            try {
                const result = await browserManager.selectOption(browserId, pageId, ref, values, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to select option on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function UploadFilesTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'upload-files',
        {
            description: 'Attach local files to a file input element by snapshot ref',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).describe('Snapshot ref ID of the file input'),
                files: z.array(z.string().min(1)).min(1).describe('Local file paths to upload'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, ref, files, snapshot }) => {
            try {
                const result = await browserManager.uploadFiles(browserId, pageId, ref, files, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to upload files on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function HoverElementTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'hover-element',
        {
            description: 'Move the cursor over an element by snapshot ref to reveal menus or tooltips',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).describe('Snapshot ref ID'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, ref, snapshot }) => {
            try {
                const result = await browserManager.hoverElement(browserId, pageId, ref, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to hover on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function WaitPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'wait-page',
        {
            description: 'Wait for a URL pattern, visible text, text disappearance, or page load state',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                url: z.string().min(1).optional().describe('URL substring, glob (*), or /regex/'),
                text: z.string().min(1).optional().describe('Visible text to wait for'),
                textGone: z.string().min(1).optional().describe('Text to wait until hidden/gone'),
                load: z.enum(['domcontentloaded', 'load', 'networkidle']).optional().describe('Load state'),
                timeout: z.int().min(100).max(120_000).optional().describe('Timeout in milliseconds'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, url, text, textGone, load, timeout, snapshot }) => {
            try {
                if (!url && !text && !textGone && !load) {
                    throw new Error('At least one of url, text, textGone, or load must be provided');
                }
                const result = await browserManager.waitPage(browserId, pageId, { url, text, textGone, load, timeout }, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Wait failed on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function EvalJsTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'eval-js',
        {
            description: 'Evaluate JavaScript in the page context and return the JSON result',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                expression: z.string().min(1).describe('JavaScript expression or function body to evaluate'),
            }),
        },
        async ({ browserId, pageId, expression }) => {
            try {
                const result = await browserManager.evaluatePage(browserId, pageId, expression);
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to evaluate JS on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function SetDialogPolicyTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'set-dialog-policy',
        {
            description: 'Configure how browser dialogs (alert, confirm, prompt, beforeunload) are handled automatically',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                action: z.enum(['accept', 'dismiss']).describe('Accept or dismiss future dialogs'),
                promptText: z.string().optional().describe('Optional text to enter for prompt() dialogs when accepting'),
            }),
        },
        async ({ browserId, pageId, action, promptText }) => {
            const ok = browserManager.setDialogPolicy(browserId, pageId, { action, promptText });
            if (!ok) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                };
            }
            return {
                content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, action, ...(promptText !== undefined ? { promptText } : {}) }) }],
            };
        },
    );
}

export function ScrollPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'scroll-page',
        {
            description: 'Scroll a page or a specific scrollable container ref up or down',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser ID returned by create-browser'),
                pageId: z.string().min(1).describe('Page ID returned by open-page'),
                direction: z.enum(['up', 'down']).describe('Scroll direction: up or down'),
                px: z.int().positive().describe('Distance to scroll in pixels; must be a positive integer'),
                ref: z.string().min(1).optional().describe('Optional container snapshot ref to scroll inside'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            })
        },
        async ({ browserId, pageId, direction, px, ref, snapshot }) => {
            try {
                if (!browserManager.hasBrowser(browserId)) {
                    throw new Error(`Browser with id ${browserId} not found`);
                }

                const result = await browserManager.scrollPage(
                    browserId,
                    pageId,
                    0,
                    direction === 'down' ? px : -px,
                    { ref, snapshot },
                );
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }]
                    };
                }

                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }]
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to scroll page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }]
                };
            }
        }
    )
}

export function ScreenshotPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'screenshot-page',
        {
            description: 'Save a PNG screenshot of the whole page, full scrollable page, a snapshot element ref, or a viewport clip box',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).optional().describe('Optional snapshot ref (e.g. e42) to capture just that element'),
                padding: z.int().min(0).max(500).optional().describe('Extra margin around the element in CSS px'),
                fullPage: z.boolean().optional().describe('Capture the entire scrollable page'),
            }),
        },
        async ({ browserId, pageId, ref, padding, fullPage }) => {
            try {
                const result = await browserManager.screenshotPage(browserId, pageId, { ref, padding, fullPage });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...(ref ? { ref } : {}), ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to screenshot page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function DetectCaptchaTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'detect-captcha',
        {
            description: 'Detect a visible captcha widget (reCAPTCHA, hCaptcha, Turnstile) on the page and screenshot only that region',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                padding: z.int().min(0).max(500).optional().describe('Extra margin around the captcha in CSS px'),
            }),
        },
        async ({ browserId, pageId, padding }) => {
            try {
                const result = await browserManager.captchaScreenshot(browserId, pageId, padding ?? 0);
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to detect captcha on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function ClickPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'click-page',
        {
            description: 'Click an element by snapshot ref or click directly at viewport CSS px coordinates (x, y)',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                ref: z.string().min(1).optional().describe('Snapshot ref ID (mutually exclusive with x/y)'),
                x: z.number().min(0).optional().describe('Viewport X coordinate in CSS px'),
                y: z.number().min(0).optional().describe('Viewport Y coordinate in CSS px'),
                button: z.enum(['left', 'right', 'middle']).optional().describe('Mouse button'),
                clickCount: z.int().min(1).max(3).optional().describe('Number of clicks (e.g. 2 for double-click)'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated accessibility snapshot'),
            }),
        },
        async ({ browserId, pageId, ref, x, y, button, clickCount, snapshot }) => {
            try {
                const hasPoint = x !== undefined || y !== undefined;
                if (hasPoint && (x === undefined || y === undefined)) {
                    throw new Error('Both x and y must be provided');
                }
                if (Boolean(ref) === hasPoint) {
                    throw new Error('Provide either ref or x/y coordinates');
                }
                const result = ref
                    ? await browserManager.clickButton(browserId, pageId, ref, { button, clickCount, snapshot })
                    : await browserManager.clickPoint(browserId, pageId, x!, y!, { snapshot });
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to click on page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}

export function HandoffPageTool(server: McpServer, browserManager: BrowserManager) {
    server.registerTool(
        'handoff-page',
        {
            description: 'Pause and ask a human to complete a step (such as solving a captcha) in the live browser UI',
            inputSchema: z.object({
                browserId: z.string().min(1).describe('Browser session ID'),
                pageId: z.string().min(1).describe('Page ID'),
                reason: z.string().min(1).optional().describe('Short reason shown to the human (e.g. captcha)'),
                message: z.string().optional().describe('Detailed instructions shown in the live UI banner'),
                ref: z.string().min(1).optional().describe('Optional snapshot ref to highlight and screenshot'),
                captcha: z.boolean().optional().describe('Automatically locate and highlight a visible captcha widget'),
                timeoutMs: z.int().min(1000).max(1_800_000).optional().describe('Maximum wait time in milliseconds'),
                snapshot: z.enum(['compact', 'full', 'diff']).optional().describe('Include updated snapshot after resolution'),
            }),
        },
        async ({ browserId, pageId, reason, message, ref, captcha, timeoutMs, snapshot }) => {
            try {
                if (ref && captcha) {
                    throw new Error('Provide either ref or captcha, not both');
                }
                const result = await browserManager.requestHandoff(
                    browserId,
                    pageId,
                    {
                        reason: reason ?? (captcha ? 'captcha' : 'human-assistance'),
                        message,
                        ref,
                        captcha,
                        timeoutMs,
                    },
                    { snapshot },
                );
                if (!result) {
                    return {
                        isError: true,
                        content: [{ type: 'text', text: `Page with ID ${pageId} not found` }],
                    };
                }
                return {
                    content: [{ type: 'text', text: JSON.stringify({ browserId, pageId, resolved: result.outcome === 'resolved', ...result }) }],
                };
            } catch (error) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Failed to handoff page ${pageId}: ${error instanceof Error ? error.message : String(error)}` }],
                };
            }
        },
    );
}
