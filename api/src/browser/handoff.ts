import type { Box } from './types.ts';

/**
 * Human-in-the-loop handoff: the agent pauses on a page (e.g. a captcha) and waits
 * until a person finishes the step in the live UI and presses "Done".
 */

export type HandoffOutcome = 'resolved' | 'cancelled' | 'timeout' | 'closed' | 'aborted';

export interface HandoffInfo {
    browserId: string;
    pageId: string;
    reason: string;
    message?: string;
    /** Region to highlight in the live UI, viewport CSS px at request time */
    box?: Box;
    /** Screenshot of the region (or the page), if one was taken */
    screenshotPath?: string;
    createdAt: number;
    timeoutMs: number;
}

export interface HandoffResult {
    outcome: HandoffOutcome;
    elapsedMs: number;
    /** Optional free-text answer from the human (e.g. "done", "tiles 1,4,7") */
    note?: string;
}

export type HandoffListener = (handoff: HandoffInfo | null) => void;

export const DEFAULT_HANDOFF_TIMEOUT_MS = 5 * 60_000;
export const MAX_HANDOFF_TIMEOUT_MS = 30 * 60_000;
export const MIN_HANDOFF_TIMEOUT_MS = 1_000;

export class HandoffConflictError extends Error {
    constructor(pageId: string) {
        super(`Page ${pageId} already has a pending handoff`);
        this.name = 'HandoffConflictError';
    }
}

interface Pending {
    info: HandoffInfo;
    finish: (outcome: HandoffOutcome, note?: string) => void;
}

const key = (browserId: string, pageId: string) => `${browserId}\u0000${pageId}`;

export class HandoffRegistry {
    private readonly pending = new Map<string, Pending>();
    private readonly listeners = new Map<string, Set<HandoffListener>>();

    get(browserId: string, pageId: string): HandoffInfo | null {
        return this.pending.get(key(browserId, pageId))?.info ?? null;
    }

    has(browserId: string, pageId: string): boolean {
        return this.pending.has(key(browserId, pageId));
    }

    /**
     * Registers a handoff and resolves once a human finishes it, it times out,
     * the page closes, or `signal` aborts (the agent's HTTP request went away).
     */
    request(
        info: Omit<HandoffInfo, 'createdAt' | 'timeoutMs'> & { timeoutMs?: number },
        signal?: AbortSignal,
    ): Promise<HandoffResult> {
        const k = key(info.browserId, info.pageId);
        if (this.pending.has(k)) {
            return Promise.reject(new HandoffConflictError(info.pageId));
        }

        const timeoutMs = Math.min(
            MAX_HANDOFF_TIMEOUT_MS,
            Math.max(MIN_HANDOFF_TIMEOUT_MS, info.timeoutMs ?? DEFAULT_HANDOFF_TIMEOUT_MS),
        );
        const full: HandoffInfo = { ...info, createdAt: Date.now(), timeoutMs };

        return new Promise<HandoffResult>((resolve) => {
            let done = false;
            const finish = (outcome: HandoffOutcome, note?: string) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                signal?.removeEventListener('abort', onAbort);
                this.pending.delete(k);
                this.emit(k, null);
                resolve({ outcome, elapsedMs: Date.now() - full.createdAt, ...(note ? { note } : {}) });
            };
            const onAbort = () => finish('aborted');
            const timer = setTimeout(() => finish('timeout'), timeoutMs);

            this.pending.set(k, { info: full, finish });
            this.emit(k, full);

            if (signal?.aborted) {
                finish('aborted');
            } else {
                signal?.addEventListener('abort', onAbort, { once: true });
            }
        });
    }

    /** Called by the human (UI). Returns `false` if there was nothing pending. */
    resolve(browserId: string, pageId: string, outcome: 'resolved' | 'cancelled', note?: string): boolean {
        const p = this.pending.get(key(browserId, pageId));
        if (!p) return false;
        p.finish(outcome, note);
        return true;
    }

    /** Page or browser went away. */
    close(browserId: string, pageId: string): void {
        this.pending.get(key(browserId, pageId))?.finish('closed');
    }

    /** Subscribes to changes of the pending handoff for one page; fires immediately with the current state. */
    subscribe(browserId: string, pageId: string, cb: HandoffListener): () => void {
        const k = key(browserId, pageId);
        let set = this.listeners.get(k);
        if (!set) {
            set = new Set();
            this.listeners.set(k, set);
        }
        set.add(cb);
        cb(this.get(browserId, pageId));
        return () => {
            set.delete(cb);
            if (set.size === 0) this.listeners.delete(k);
        };
    }

    private emit(k: string, info: HandoffInfo | null): void {
        for (const cb of this.listeners.get(k) ?? []) {
            try {
                cb(info);
            } catch {
                // a broken listener must not break the handoff
            }
        }
    }
}
