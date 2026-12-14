import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { SnapshotMode } from '../../../../../../browser/types.ts'
import {
    HandoffConflictError,
    MAX_HANDOFF_TIMEOUT_MS,
    MIN_HANDOFF_TIMEOUT_MS,
} from '../../../../../../browser/handoff.ts'

interface HandoffPageBody {
    browserId: string
    reason?: string
    message?: string
    ref?: string
    captcha?: boolean
    timeout?: number
    snapshot?: SnapshotMode
}

export function RequestPageHandoff(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: HandoffPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    reason: { type: 'string', minLength: 1, maxLength: 200 },
                    message: { type: 'string', maxLength: 2000 },
                    ref: { type: 'string', minLength: 1 },
                    captcha: { type: 'boolean' },
                    timeout: { type: 'integer', minimum: MIN_HANDOFF_TIMEOUT_MS, maximum: MAX_HANDOFF_TIMEOUT_MS },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, reason, message, ref, captcha, timeout, snapshot } = request.body

        if (ref && captcha) {
            return reply.code(400).send({ error: 'Provide either ref or captcha, not both' })
        }

        const ac = new AbortController()
        const onSocketClose = () => {
            if (!reply.sent) {
                ac.abort()
            }
        }
        request.raw.once('close', onSocketClose)

        try {
            const result = await browserManager.requestHandoff(
                browserId,
                pageId,
                {
                    reason: reason ?? (captcha ? 'captcha' : 'human-assistance'),
                    message,
                    ref,
                    captcha,
                    timeoutMs: timeout,
                },
                { snapshot },
                ac.signal,
            )

            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }

            return reply.send({
                browserId,
                pageId,
                resolved: result.outcome === 'resolved',
                ...result,
            })
        } catch (err) {
            if (err instanceof HandoffConflictError) {
                return reply.code(409).send({ error: err.message })
            }
            const msg = err instanceof Error ? err.message : 'Handoff failed'
            return reply.code(400).send({ error: msg })
        } finally {
            request.raw.off('close', onSocketClose)
        }
    })
}
