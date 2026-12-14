import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { SnapshotMode } from '../../../../../../browser/types.ts'

interface UploadPageBody {
    browserId: string
    ref: string
    files: string[]
    snapshot?: SnapshotMode
}

export function UploadPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: UploadPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId', 'ref', 'files'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    ref: { type: 'string', minLength: 1 },
                    files: {
                        type: 'array',
                        minItems: 1,
                        items: { type: 'string', minLength: 1 },
                    },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, ref, files, snapshot } = request.body

        try {
            const result = await browserManager.uploadFiles(browserId, pageId, ref, files, { snapshot })
            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }
            return reply.send({ browserId, pageId, ...result })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Upload failed'
            return reply.code(400).send({ error: message })
        }
    })
}
