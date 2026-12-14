import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'

interface DialogPolicyBody {
    browserId: string
    action: 'accept' | 'dismiss'
    promptText?: string
}

export function DialogPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: DialogPolicyBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId', 'action'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    action: { type: 'string', enum: ['accept', 'dismiss'] },
                    promptText: { type: 'string' },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, action, promptText } = request.body

        const updated = browserManager.setDialogPolicy(browserId, pageId, {
            action,
            ...(promptText !== undefined ? { promptText } : {}),
        })
        if (!updated) {
            return reply.code(404).send({ error: 'Page not found' })
        }
        return reply.send({
            browserId,
            pageId,
            action,
            ...(promptText !== undefined ? { promptText } : {}),
        })
    })
}
