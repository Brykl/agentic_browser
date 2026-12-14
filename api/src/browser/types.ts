export interface BrowserLaunchConfig {
    headless?: boolean;
    proxy?: { server: string; username?: string; password?: string };
    viewport?: { width: number; height: number };
    engine?: string;
    humanize?: boolean;
}

export type FrameListener = (frame: Buffer) => void;

export type AgentCursorEvent =
    | { kind: 'move'; x: number; y: number }
    | { kind: 'down'; x: number; y: number }
    | { kind: 'up'; x: number; y: number }
    | { kind: 'hide' };

export type AgentCursorListener = (event: AgentCursorEvent) => void;

export interface FrameStream {
    getFrame(): Buffer | null;
    onFrame(cb: FrameListener): () => void;
    stop(): Promise<void>;
}

export interface GotoOptions {
    waitUntil?: PageLoadState;
    timeout?: number;
}

export interface ScrollOptions {
    ref?: string;
}

export interface FillOptions {
    append?: boolean;
    submit?: boolean;
}

export interface DialogInfo {
    type: string;
    message: string;
    defaultValue?: string;
    action: 'accepted' | 'dismissed';
    timestamp: number;
}

export interface DialogPolicy {
    action: 'accept' | 'dismiss';
    promptText?: string;
}

export interface PressResult {
    pressed: true;
    key: string;
}

export interface SelectResult {
    selected: true;
    ref: string;
    values: string[];
}

export interface UploadResult {
    uploaded: true;
    ref: string;
    files: string[];
}

export interface HoverResult {
    hovered: true;
    ref: string;
    x?: number;
    y?: number;
}

export interface EvalResult {
    result: unknown;
}

export interface PageDriver {
    url(): string;
    title(): Promise<string>;
    goto(url: string, options?: GotoOptions): Promise<void>;
    goBack(): Promise<boolean>;
    goForward(): Promise<boolean>;
    reload(): Promise<void>;
    close(): Promise<void>;

    snapshot(): Promise<string>;
    fullSnapshot(): Promise<string>;
    click(ref: string, options?: ClickOptions): Promise<ClickResult>;
    fill(ref: string, value: string, options?: FillOptions): Promise<{ filled: boolean; ref: string; value: string }>;
    press(key: string): Promise<PressResult>;
    select(ref: string, values: string[]): Promise<SelectResult>;
    upload(ref: string, files: string[]): Promise<UploadResult>;
    hover(ref: string): Promise<HoverResult>;
    evaluate(expression: string): Promise<EvalResult>;
    wait(options: WaitOptions): Promise<WaitResult>;
    getScroll(): Promise<{ x: number; y: number; maxX: number; maxY: number }>;
    scrollBy(left: number, top: number, options?: ScrollOptions): Promise<{ x: number; y: number }>;
    setDialogPolicy(policy: DialogPolicy): void;
    consumeDialogs(): DialogInfo[];
    startScreencast(): Promise<FrameStream>;
    dispatchInput(msg: InputEvent): Promise<void>;
    releaseInput(): Promise<void>;
    setViewport(width: number, height: number): Promise<{ width: number; height: number }>;
    screenshot(options?: ScreenshotOptions): Promise<ScreenshotResult>;
    /** Viewport box of the element behind a snapshot ref (scrolled into view first). */
    elementBox(ref: string): Promise<Box>;
    /** Click at viewport CSS px coordinates (works inside cross-origin iframes such as captchas). */
    clickAt(x: number, y: number): Promise<{ x: number; y: number }>;
    /** Locate a visible captcha widget (reCAPTCHA / hCaptcha / Turnstile iframe) on the page. */
    findCaptcha(): Promise<CaptchaInfo | null>;

    onAgentCursor(cb: AgentCursorListener): () => void;
    onNavigate(cb: () => void): void;
    onClose(cb: () => void): void;
}

export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ScreenshotOptions {
    /** Snapshot ref of the element to capture (e.g. `e42`) */
    ref?: string;
    /** Explicit viewport region to capture (CSS px) */
    clip?: Box;
    /** Extra margin around `ref`/`clip`, CSS px */
    padding?: number;
    /** Capture the full scrollable page instead of only the current viewport */
    fullPage?: boolean;
}

export interface ScreenshotResult {
    path: string;
    /**
     * Captured region in viewport CSS px. The PNG is 1:1 with CSS px, so pixel (ix, iy)
     * of the image maps to viewport point (clip.x + ix, clip.y + iy).
     */
    clip?: Box;
}

export type CaptchaKind =
    | 'recaptcha-challenge'
    | 'recaptcha-checkbox'
    | 'hcaptcha-challenge'
    | 'hcaptcha-checkbox'
    | 'turnstile'
    | 'unknown';

export interface CaptchaInfo {
    kind: CaptchaKind;
    box: Box;
    src: string;
    title: string;
}

export interface BrowserDriver {
    newPage(viewport?: { width: number; height: number }): Promise<PageDriver>;
    close(): Promise<void>;
    isConnected(): boolean;
    onDisconnected(cb: () => void): void;
    onPageCreated?(cb: (page: PageDriver) => void): void;
}

export interface BrowserEngine {
    readonly name: string;
    launch(config: BrowserLaunchConfig): Promise<BrowserDriver>;
}

export type InputEvent =
    | { t: "mouse"; kind: "move" | "down" | "up"; x: number; y: number; button: 0 | 1 | 2; mods: number; clicks?: number }
    | { t: "wheel"; x: number; y: number; dx: number; dy: number }
    | { t: "key"; kind: "down" | "up"; key: string; code: string; mods: number }
    | { t: "text"; text: string };


export interface FillFieldInput {
    ref: string;
    value: string;
    append?: boolean;
    submit?: boolean;
}

export interface FillFieldResult {
    filled: boolean;
    ref: string;
    value: string;
}

export class FillBatchError extends Error {
    readonly failedRef: string;
    readonly completed: FillFieldResult[];

    constructor(message: string, failedRef: string, completed: FillFieldResult[]) {
        super(message);
        this.name = 'FillBatchError';
        this.failedRef = failedRef;
        this.completed = completed;
    }
}

export type SnapshotMode = 'compact' | 'full' | 'diff';

export interface ActionOptions {
    snapshot?: SnapshotMode;
}

export interface PageActionMeta {
    url: string;
    title: string;
    navigated: boolean;
    snapshot?: string;
    snapshotMode?: SnapshotMode;
    openedPageIds?: string[];
    dialogs?: DialogInfo[];
}

export type MouseButton = 'left' | 'right' | 'middle';

export interface ClickOptions {
    waitForNavigation?: boolean;
    navigationDetectMs?: number;
    navigationTimeoutMs?: number;
    button?: MouseButton;
    clickCount?: number;
}

export interface ClickResult {
    clicked: true;
    ref: string;
    x?: number;
    y?: number;
    navigated?: boolean;
}

export type PageLoadState = 'domcontentloaded' | 'load' | 'networkidle';

export interface WaitOptions {
    url?: string;
    text?: string;
    textGone?: string;
    load?: PageLoadState;
    timeout?: number;
}

export interface WaitResult {
    waited: true;
    elapsedMs: number;
}