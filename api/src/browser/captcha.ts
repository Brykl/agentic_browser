import type { Box, CaptchaInfo, CaptchaKind } from './types.ts';

/** Raw iframe data collected in the page by {@link collectFrameCandidates}. */
export interface FrameCandidate {
    src: string;
    title: string;
    x: number;
    y: number;
    width: number;
    height: number;
    /** `true` when the iframe is rendered (not `display:none` / `visibility:hidden` / `opacity:0`) */
    visible: boolean;
}

/**
 * Runs inside the page (passed to `page.evaluate`), so it must stay self-contained.
 * Collects every top-level iframe with its viewport rect and visibility.
 */
export function collectFrameCandidates(): FrameCandidate[] {
    const out: FrameCandidate[] = [];
    for (const frame of Array.from(document.querySelectorAll('iframe'))) {
        const r = frame.getBoundingClientRect();
        let visible = r.width > 0 && r.height > 0;
        if (visible) {
            const el = frame as Element & { checkVisibility?: (o?: object) => boolean };
            if (typeof el.checkVisibility === 'function') {
                visible = el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
            } else {
                const style = getComputedStyle(frame);
                visible = style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
            }
        }
        out.push({
            src: frame.src || frame.getAttribute('src') || '',
            title: frame.title || frame.getAttribute('aria-label') || '',
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            visible,
        });
    }
    return out;
}

/** Runs inside the page: scrolls the n-th top-level iframe into the middle of the viewport. */
export function scrollFrameIntoView(index: number): void {
    document.querySelectorAll('iframe')[index]?.scrollIntoView({ block: 'center', inline: 'center' });
}

/** Classifies an iframe by its URL (and title as a fallback); `null` if it isn't a captcha. */
export function classifyCaptchaFrame(src: string, title: string): CaptchaKind | null {
    const s = src.toLowerCase();
    if (/\/recaptcha\/(api2|enterprise)\/bframe/.test(s)) return 'recaptcha-challenge';
    if (/\/recaptcha\/(api2|enterprise)\/anchor/.test(s)) return 'recaptcha-checkbox';
    if (s.includes('hcaptcha.com')) {
        return /[#&?]frame=checkbox/.test(s) ? 'hcaptcha-checkbox' : 'hcaptcha-challenge';
    }
    if (s.includes('challenges.cloudflare.com')) return 'turnstile';
    if (/captcha/i.test(title) || /captcha/.test(s)) return 'unknown';
    return null;
}

/** Image challenges take priority over checkboxes: that's what a human has to solve. */
const KIND_PRIORITY: Record<CaptchaKind, number> = {
    'recaptcha-challenge': 3,
    'hcaptcha-challenge': 3,
    'turnstile': 2,
    'recaptcha-checkbox': 1,
    'hcaptcha-checkbox': 1,
    'unknown': 0,
};

/** Minimum size: invisible reCAPTCHA / tracking frames are tiny. */
const MIN_SIDE_PX = 30;

export interface PickedCaptcha extends CaptchaInfo {
    /** Index of the iframe among `document.querySelectorAll('iframe')` */
    index: number;
}

/** Chooses the most relevant visible captcha iframe, or `null` if there is none. */
export function pickCaptcha(candidates: FrameCandidate[]): PickedCaptcha | null {
    let best: PickedCaptcha | null = null;
    candidates.forEach((c, index) => {
        if (!c.visible || c.width < MIN_SIDE_PX || c.height < MIN_SIDE_PX) return;
        const kind = classifyCaptchaFrame(c.src, c.title);
        if (!kind) return;
        const candidate: PickedCaptcha = {
            kind,
            index,
            src: c.src,
            title: c.title,
            box: { x: c.x, y: c.y, width: c.width, height: c.height },
        };
        if (!best) {
            best = candidate;
            return;
        }
        const dp = KIND_PRIORITY[kind] - KIND_PRIORITY[best.kind];
        if (dp > 0 || (dp === 0 && c.width * c.height > best.box.width * best.box.height)) {
            best = candidate;
        }
    });
    return best;
}

export function isInViewport(box: Box, viewport: { width: number; height: number }): boolean {
    return box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height;
}

/**
 * Grows `box` by `padding` and clamps it to the viewport, rounding to whole CSS px.
 * Throws if nothing of the box is visible.
 */
export function clampClip(box: Box, padding: number, viewport: { width: number; height: number }): Box {
    const pad = Math.max(0, padding);
    const x1 = Math.max(0, Math.floor(box.x - pad));
    const y1 = Math.max(0, Math.floor(box.y - pad));
    const x2 = Math.min(viewport.width, Math.ceil(box.x + box.width + pad));
    const y2 = Math.min(viewport.height, Math.ceil(box.y + box.height + pad));
    if (x2 - x1 < 1 || y2 - y1 < 1) {
        throw new Error('Screenshot region is outside of the viewport.');
    }
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}
