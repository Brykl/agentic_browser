import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'

interface EvalPageBody {
    browserId: string
    expression: string
}

export function EvalPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: EvalPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId', 'expression'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    expression: { type: 'string', minLength: 1 },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, expression } = request.body

        try {
            const result = await browserManager.evaluatePage(browserId, pageId, expression)
            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }
            return reply.send({ browserId, pageId, ...result })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Evaluation failed'
            return reply.code(400).send({ error: message })
        }
    })
}
