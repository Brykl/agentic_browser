import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'
import type { Box } from '../../../../../../browser/types.ts'

interface ScreenshotPageBody {
    browserId: string
    /** Snapshot ref of a single element to capture instead of the whole viewport */
    ref?: string
    /** Explicit viewport region (CSS px) to capture instead of the whole viewport */
    clip?: Box
    /** Margin around the element or clip, CSS px */
    padding?: number
    /** Capture the full scrollable page */
    fullPage?: boolean
}

export function ScreenshotPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: ScreenshotPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    ref: { type: 'string', minLength: 1 },
                    clip: {
                        type: 'object',
                        required: ['x', 'y', 'width', 'height'],
                        properties: {
                            x: { type: 'number', minimum: 0 },
                            y: { type: 'number', minimum: 0 },
                            width: { type: 'number', exclusiveMinimum: 0 },
                            height: { type: 'number', exclusiveMinimum: 0 },
                        },
                    },
                    padding: { type: 'integer', minimum: 0, maximum: 500 },
                    fullPage: { type: 'boolean' },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, ref, clip, padding, fullPage } = request.body

        if (ref && clip) {
            return reply.code(400).send({ error: 'Provide either ref or clip, not both' })
        }
        if (fullPage && (ref || clip)) {
            return reply.code(400).send({ error: 'fullPage cannot be combined with ref or clip' })
        }

        try {
            const result = await browserManager.screenshotPage(browserId, pageId, { ref, clip, padding, fullPage })

            if (result === undefined) {
                return reply.code(404).send({ error: 'Page not found' })
            }

            return reply.send({
                browserId,
                pageId,
                ...(ref ? { ref } : {}),
                ...result,
            })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Screenshot failed'
            return reply.code(400).send({ error: message })
        }
    })
}
