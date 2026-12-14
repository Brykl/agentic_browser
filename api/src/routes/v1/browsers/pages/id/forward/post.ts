import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { SnapshotMode } from '../../../../../../browser/types.ts'

interface HistoryNavBody {
    browserId: string
    snapshot?: SnapshotMode
}

export function ForwardPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: HistoryNavBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, snapshot } = request.body

        try {
            const result = await browserManager.goForward(browserId, pageId, { snapshot })
            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }
            return reply.send({ browserId, pageId, ...result })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Forward navigation failed'
            return reply.code(400).send({ error: message })
        }
    })
}
