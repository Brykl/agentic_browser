import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { MouseButton, SnapshotMode } from '../../../../../../browser/types.ts'

interface ClickPageBody {
    browserId: string
    /** Snapshot ref to click */
    ref?: string
    /** Viewport CSS px coordinates to click instead of a ref (e.g. captcha tiles inside an iframe) */
    x?: number
    y?: number
    button?: MouseButton
    clickCount?: number
    snapshot?: SnapshotMode
}

export function ClickPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: ClickPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    ref: { type: 'string', minLength: 1 },
                    x: { type: 'number', minimum: 0 },
                    y: { type: 'number', minimum: 0 },
                    button: { type: 'string', enum: ['left', 'right', 'middle'] },
                    clickCount: { type: 'integer', minimum: 1, maximum: 3 },
                    snapshot: { type: 'string', enum: ['compact', 'full', 'diff'] },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, ref, x, y, button, clickCount, snapshot } = request.body

        const hasPoint = x !== undefined || y !== undefined
        if (hasPoint && (x === undefined || y === undefined)) {
            return reply.code(400).send({ error: 'Both x and y must be provided' })
        }
        if (Boolean(ref) === hasPoint) {
            return reply.code(400).send({ error: 'Provide either ref or x/y coordinates' })
        }

        try {
            const result = ref
                ? await browserManager.clickButton(browserId, pageId, ref, { button, clickCount, snapshot })
                : await browserManager.clickPoint(browserId, pageId, x!, y!, { snapshot })

            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }

            return reply.send({
                browserId,
                pageId,
                ...result,
            })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Click failed'
            return reply.code(400).send({ error: message })
        }
    })
}
