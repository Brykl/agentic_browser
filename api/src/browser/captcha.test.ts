import { describe, expect, it } from '@jest/globals';
import {
    clampClip,
    classifyCaptchaFrame,
    isInViewport,
    pickCaptcha,
    type FrameCandidate,
} from './captcha.ts';

describe('captcha helpers', () => {
    it('classifies common captcha iframe URLs and titles', () => {
        expect(classifyCaptchaFrame('https://www.google.com/recaptcha/api2/anchor?k=123', 'reCAPTCHA')).toBe('recaptcha-checkbox');
        expect(classifyCaptchaFrame('https://www.google.com/recaptcha/enterprise/bframe?k=123', '')).toBe('recaptcha-challenge');
        expect(classifyCaptchaFrame('https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html#frame=checkbox', '')).toBe('hcaptcha-checkbox');
        expect(classifyCaptchaFrame('https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html#frame=challenge', '')).toBe('hcaptcha-challenge');
        expect(classifyCaptchaFrame('https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/f', '')).toBe('turnstile');
        expect(classifyCaptchaFrame('https://auth.example.com/widget', 'Security Captcha')).toBe('unknown');
        expect(classifyCaptchaFrame('https://www.youtube.com/embed/xyz', 'Video player')).toBeNull();
    });

    it('prioritizes visible image challenges over checkboxes and ignores hidden or tiny frames', () => {
        const candidates: FrameCandidate[] = [
            {
                src: 'https://www.google.com/recaptcha/api2/anchor?k=123',
                title: 'reCAPTCHA',
                x: 100,
                y: 200,
                width: 304,
                height: 78,
                visible: true,
            },
            {
                src: 'https://www.google.com/recaptcha/api2/bframe?k=123',
                title: 'recaptcha challenge expires in two minutes',
                x: 120,
                y: 80,
                width: 400,
                height: 580,
                visible: true,
            },
            {
                src: 'https://www.google.com/recaptcha/api2/bframe?k=hidden',
                title: 'hidden challenge',
                x: 0,
                y: 0,
                width: 500,
                height: 600,
                visible: false,
            },
            {
                src: 'https://www.google.com/recaptcha/api2/anchor?k=badge',
                title: 'tiny badge',
                x: 10,
                y: 10,
                width: 12,
                height: 12,
                visible: true,
            },
        ];

        const picked = pickCaptcha(candidates);
        expect(picked).toEqual({
            kind: 'recaptcha-challenge',
            index: 1,
            src: 'https://www.google.com/recaptcha/api2/bframe?k=123',
            title: 'recaptcha challenge expires in two minutes',
            box: { x: 120, y: 80, width: 400, height: 580 },
        });
    });

    it('clamps padded clips to viewport bounds and rejects out-of-viewport boxes', () => {
        const vp = { width: 1280, height: 720 };
        expect(isInViewport({ x: 10, y: 20, width: 300, height: 400 }, vp)).toBe(true);
        expect(isInViewport({ x: -5, y: 20, width: 300, height: 400 }, vp)).toBe(false);

        expect(clampClip({ x: 4.4, y: 5.8, width: 100.2, height: 50.1 }, 10, vp)).toEqual({
            x: 0,
            y: 0,
            width: 115,
            height: 66,
        });

        expect(() => clampClip({ x: 1400, y: 800, width: 100, height: 100 }, 0, vp)).toThrow(
            /outside of the viewport/,
        );
    });
});
