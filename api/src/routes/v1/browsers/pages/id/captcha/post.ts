import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../../../browser/manager.ts'

interface CaptchaPageBody {
    browserId: string
    /** Margin around the captcha, CSS px */
    padding?: number
}

/** Detects a visible captcha widget and saves a screenshot of just that region. */
export function CaptchaPage(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{
        Params: { id: string }
        Body: CaptchaPageBody
    }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['browserId'],
                properties: {
                    browserId: { type: 'string', minLength: 1 },
                    padding: { type: 'integer', minimum: 0, maximum: 500 },
                },
            },
        },
    }, async (request, reply) => {
        const { id: pageId } = request.params
        const { browserId, padding } = request.body

        try {
            const result = await browserManager.captchaScreenshot(browserId, pageId, padding ?? 0)

            if (!result) {
                return reply.code(404).send({ error: 'Page not found' })
            }

            if (!result.detected || !result.captcha) {
                return reply.send({ browserId, pageId, detected: false })
            }

            const { kind, box, src, title } = result.captcha
            return reply.send({
                browserId,
                pageId,
                detected: true,
                kind,
                box,
                clip: result.clip,
                path: result.path,
                src,
                title,
            })
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Captcha detection failed'
            return reply.code(400).send({ error: message })
        }
    })
}
