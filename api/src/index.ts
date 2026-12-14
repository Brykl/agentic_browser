import Fastify from 'fastify';
import { ApiRouter } from './routes/router.ts';
import { registerUiStatic, resolveUiDistDir } from './static.ts';
import type { IncomingHttpHeaders } from 'node:http';

// Allow overriding bind address and port via environment variables for multi-instance or test runs
const engine = process.env.BROWSER_ENGINE?.trim().toLowerCase() || 'camoufox';
const chromeMode = engine === 'chrome';
const defaultPort = chromeMode ? 3778 : 3777;
const port = Number.parseInt(process.env.PORT ?? '', 10) || defaultPort;
const host = chromeMode ? '127.0.0.1' : process.env.HOST?.trim() || '127.0.0.1';

const fastify = Fastify({
  logger: true,
  pluginTimeout: 60_000,
});

const allowLocalRequest = (headers: IncomingHttpHeaders): boolean => {
  const address = headers.host?.toLowerCase();
  const localAddress = address === `127.0.0.1:${port}` || address === `localhost:${port}`;
  return localAddress && (headers.origin === undefined || headers.origin === `http://${address}`);
};

if (chromeMode) {
  fastify.addHook('onRequest', async (request, reply) => {
    if (!allowLocalRequest(request.headers)) return reply.code(403).send({ error: 'Local Chrome requests only' });
    reply.header('X-Frame-Options', 'DENY');
  });
}

// Mount all REST, WebSocket, and MCP endpoints under /api
fastify.register(ApiRouter, { prefix: '/api', engine, allowRequest: chromeMode ? allowLocalRequest : undefined });

// Serve the built React UI from the same origin so REST and WS calls work without CORS
const uiDistDir = resolveUiDistDir(import.meta.dirname);
if (uiDistDir) {
  registerUiStatic(fastify, uiDistDir);
} else {
  fastify.log.warn('Built UI directory (ui/dist) not found; serving API only');
}

// Close Fastify cleanly so the onClose hook shuts down all managed Puppeteer browsers
const shutdown = async () => {
  try {
    await fastify.close();
    process.exit(0);
  } catch (err) {
    fastify.log.error(err, 'Error during shutdown');
    process.exit(1);
  }
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

fastify.listen({ port, host }, function (err) {
  if (err) {
    fastify.log.error(err);
    process.exit(1);
  }
});
