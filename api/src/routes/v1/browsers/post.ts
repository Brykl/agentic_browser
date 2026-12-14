import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../browser/manager.ts'
import type { BrowserLaunchConfig } from '../../../browser/types.ts'

interface CreateBrowserBody {
    ownerId: string
    headless?: boolean
    engine?: string
    humanize?: boolean
    proxy?: BrowserLaunchConfig['proxy']
    viewport?: BrowserLaunchConfig['viewport']
}

export function CreateBrowser(path: string, fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    fastify.post<{ Body: CreateBrowserBody }>(path, {
        schema: {
            body: {
                type: 'object',
                required: ['ownerId'],
                properties: {
                    ownerId: { type: 'string', minLength: 1 },
                    headless: { type: 'boolean' },
                    engine: { type: 'string', enum: browserManager.listEngines() },
                    humanize: { type: 'boolean' },
                    proxy: {
                        type: 'object',
                        required: ['server'],
                        additionalProperties: false,
                        properties: {
                            server: { type: 'string', minLength: 1 },
                            username: { type: 'string' },
                            password: { type: 'string' },
                        },
                    },
                    viewport: {
                        type: 'object',
                        required: ['width', 'height'],
                        additionalProperties: false,
                        properties: {
                            width: { type: 'integer', minimum: 320, maximum: 7680 },
                            height: { type: 'integer', minimum: 240, maximum: 4320 },
                        },
                    },
                },
            },
        },
    }, async (request, reply) => {
        const { ownerId, headless = true, engine, humanize, proxy, viewport } = request.body

        const browserId = await browserManager.createBrowser(ownerId, { headless, engine, humanize, proxy, viewport })

        return reply.code(201).send({ browserId })
    })
}
