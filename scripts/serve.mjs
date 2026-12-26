import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://discord.com https://canary.discord.com https://ptb.discord.com https://discordapp.com; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin'
};

async function resolveFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { error: 400 };
  }
  const relative = decoded.replace(/^\/+/, '');
  let filePath = resolve(ROOT, relative || 'index.html');
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${sep}`)) return { error: 403 };
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = resolve(filePath, 'index.html');
      const indexInfo = await stat(filePath);
      if (!indexInfo.isFile()) return { error: 404 };
    }
    return { filePath };
  } catch {
    return { error: 404 };
  }
}

async function sendFile(request, response, filePath, status = 200) {
  const info = await stat(filePath);
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'public, max-age=0, must-revalidate',
    ...(filePath.endsWith('service-worker.js') ? { 'Service-Worker-Allowed': '/' } : {})
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
}

export function createAppServer() {
  return createServer(async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Метод не поддерживается. Используйте GET или HEAD.');
      return;
    }

    const url = new URL(request.url, 'http://localhost');
    const result = await resolveFile(url.pathname);
    if (result.error === 400 || result.error === 403) {
      response.writeHead(result.error, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Некорректный путь. Проверьте адрес ресурса.');
      return;
    }
    if (result.error === 404) {
      try {
        await sendFile(request, response, resolve(ROOT, '404.html'), 404);
      } catch {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Страница не найдена.');
      }
      return;
    }

    try {
      await sendFile(request, response, result.filePath);
    } catch {
      if (!response.headersSent) {
        response.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      }
      response.end('Не удалось прочитать файл. Проверьте права доступа и повторите запрос.');
    }
  });
}

export async function startServer({ port = 4173, host = '0.0.0.0' } = {}) {
  const server = createAppServer();
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolveListen();
    });
  });
  return { server, port: server.address().port, host };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '0.0.0.0';
  const { server } = await startServer({ port, host });
  console.log(`MSF-043 Reporting System: порт ${server.address().port}, привязка ${host}`);
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
