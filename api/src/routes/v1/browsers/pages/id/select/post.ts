import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { SnapshotMode } from '../../../../../../browser/types.ts'

interface SelectPageBody {
    browserId: string
    ref: string
    values: string[]
    snapshot?: SnapshotMode
}

export function SelectPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: SelectPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId', 'ref', 'values'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    ref: { type: 'string', minLength: 1 },
                    values: {
                        type: 'array',
                        minItems: 1,
                        items: { type: 'string' },
                    },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, ref, values, snapshot } = request.body

        try {
            const result = await browserManager.selectOption(browserId, pageId, ref, values, { snapshot })
            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }
            return reply.send({ browserId, pageId, ...result })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Select failed'
            return reply.code(400).send({ error: message })
        }
    })
}
