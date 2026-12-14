import { McpServer } from '@modelcontextprotocol/server';
import { GreetTool } from './tools/greet.ts';
import {
    ClickPageTool,
    ClosePageTool,
    DetectCaptchaTool,
    EvalJsTool,
    FillPageTool,
    GoBackTool,
    GoForwardTool,
    HandoffPageTool,
    HoverElementTool,
    ListPagesTool,
    NavigatePageTool,
    OpenPageTool,
    PressKeyTool,
    ReloadPageTool,
    ScreenshotPageTool,
    ScrollPageTool,
    SelectOptionTool,
    SetDialogPolicyTool,
    SnapshotPageTool,
    UploadFilesTool,
    WaitPageTool,
} from './tools/page.ts';
import type { BrowserManager } from '../browser/manager.ts';
import { CloseBrowserTool, CreateBrowserTool, ListBrowsersTool } from './tools/browser.ts';


export function NewMcpServer(browserManager: BrowserManager): McpServer {
    const server = new McpServer({
        name: 'agentic-browser-server',
        version: '1.0.0'
    });

    GreetTool(server)
    ListBrowsersTool(server, browserManager)
    CreateBrowserTool(server, browserManager)
    CloseBrowserTool(server, browserManager)
    ListPagesTool(server, browserManager)
    OpenPageTool(server, browserManager)
    ClosePageTool(server, browserManager)
    NavigatePageTool(server, browserManager)
    ReloadPageTool(server, browserManager)
    GoBackTool(server, browserManager)
    GoForwardTool(server, browserManager)
    SnapshotPageTool(server, browserManager)
    ClickPageTool(server, browserManager)
    FillPageTool(server, browserManager)
    PressKeyTool(server, browserManager)
    SelectOptionTool(server, browserManager)
    UploadFilesTool(server, browserManager)
    HoverElementTool(server, browserManager)
    WaitPageTool(server, browserManager)
    EvalJsTool(server, browserManager)
    SetDialogPolicyTool(server, browserManager)
    ScrollPageTool(server, browserManager)
    ScreenshotPageTool(server, browserManager)
    DetectCaptchaTool(server, browserManager)
    HandoffPageTool(server, browserManager)

    return server
}
