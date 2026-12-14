import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { SnapshotMode } from '../../../../../../browser/types.ts'

interface PressPageBody {
    browserId: string
    key: string
    snapshot?: SnapshotMode
}

export function PressPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: PressPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId', 'key'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    key: { type: 'string', minLength: 1 },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, key, snapshot } = request.body

        try {
            const result = await browserManager.pressKey(browserId, pageId, key, { snapshot })
            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }
            return reply.send({ browserId, pageId, ...result })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Press failed'
            return reply.code(400).send({ error: message })
        }
    })
}
