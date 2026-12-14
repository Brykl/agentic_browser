import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../../browser/manager.ts'

interface ResolveHandoffBody {
    browserId: string
    outcome?: 'resolved' | 'cancelled'
    note?: string
}

export function ResolvePageHandoff(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: ResolveHandoffBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    outcome: { type: 'string', enum: ['resolved', 'cancelled'] },
                    note: { type: 'string', maxLength: 2000 },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, outcome = 'resolved', note } = request.body

        if (!browserManager.hasPage(browserId, pageId)) {
            return reply.code(404).send({ error: 'Page not found' })
        }

        const ok = browserManager.handoffs.resolve(browserId, pageId, outcome, note)
        if (!ok) {
            return reply.code(404).send({ error: 'No pending handoff on this page' })
        }

        return reply.send({
            browserId,
            pageId,
            resolved: outcome === 'resolved',
            outcome,
            ...(note ? { note } : {}),
        })
    })
}
