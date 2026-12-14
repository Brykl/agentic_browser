import { describe, expect, it } from '@jest/globals';
import { HandoffConflictError, HandoffRegistry, type HandoffInfo } from './handoff.ts';

describe('HandoffRegistry', () => {
    it('notifies subscribers immediately and resolves with note when human finishes', async () => {
        const registry = new HandoffRegistry();
        const events: Array<HandoffInfo | null> = [];
        const unsubscribe = registry.subscribe('b1', 'p1', (info) => events.push(info));

        expect(events).toEqual([null]);

        const pending = registry.request({
            browserId: 'b1',
            pageId: 'p1',
            reason: 'captcha',
            message: 'Solve image grid',
            box: { x: 50, y: 60, width: 400, height: 580 },
        });

        expect(registry.has('b1', 'p1')).toBe(true);
        expect(events).toHaveLength(2);
        expect(events[1]).toMatchObject({
            browserId: 'b1',
            pageId: 'p1',
            reason: 'captcha',
            message: 'Solve image grid',
        });

        await expect(registry.request({ browserId: 'b1', pageId: 'p1', reason: 'dup' })).rejects.toThrow(
            HandoffConflictError,
        );

        expect(registry.resolve('b1', 'p1', 'resolved', 'Solved all rounds')).toBe(true);
        const res = await pending;
        expect(res.outcome).toBe('resolved');
        expect(res.note).toBe('Solved all rounds');
        expect(res.elapsedMs).toBeGreaterThanOrEqual(0);
        expect(registry.has('b1', 'p1')).toBe(false);
        expect(events.at(-1)).toBeNull();

        unsubscribe();
    });

    it('cleans up on abort signal and page close', async () => {
        const registry = new HandoffRegistry();

        const ac = new AbortController();
        const pAbort = registry.request({ browserId: 'b1', pageId: 'p1', reason: 'captcha' }, ac.signal);
        ac.abort();
        expect((await pAbort).outcome).toBe('aborted');
        expect(registry.has('b1', 'p1')).toBe(false);

        const pClose = registry.request({ browserId: 'b1', pageId: 'p2', reason: '2fa' });
        registry.close('b1', 'p2');
        expect((await pClose).outcome).toBe('closed');
        expect(registry.has('b1', 'p2')).toBe(false);
    });
});
