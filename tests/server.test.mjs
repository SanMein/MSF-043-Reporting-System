import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../scripts/serve.mjs';

async function withServer(callback) {
  const { server, port } = await startServer({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}`;
  try {
    await callback(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('локальный сервер отдаёт приложение и заголовки безопасности', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/index.html`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const html = await response.text();
    assert.match(html, /id="view-root"/);
    assert.match(html, /Только для оперативников ЧВК/);
  });
});

test('сервер отдаёт модули, манифесты и значки с корректными MIME-типами', async () => {
  await withServer(async (base) => {
    const cases = [
      ['/assets/js/app.js', /text\/javascript/],
      '/manifest.webmanifest',
      '/assets/icons/icon-192.png'
    ];
    const js = await fetch(`${base}${cases[0][0]}`);
    assert.match(js.headers.get('content-type'), cases[0][1]);
    const manifest = await fetch(`${base}${cases[1]}`);
    assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
    const icon = await fetch(`${base}${cases[2]}`);
    assert.equal(icon.headers.get('content-type'), 'image/png');
    assert.equal((await icon.arrayBuffer()).byteLength > 1000, true);
  });
});

test('несуществующий маршрут получает локальную страницу 404', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/missing-page`);
    assert.equal(response.status, 404);
    assert.match(await response.text(), /Страница не найдена/);
  });
});

test('сервер отклоняет выход за корень, неподдерживаемые методы и корректно обрабатывает HEAD', async () => {
  await withServer(async (base) => {
    const traversal = await fetch(`${base}/..%2f..%2fetc/passwd`);
    assert.ok([403, 404].includes(traversal.status));
    const post = await fetch(`${base}/index.html`, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');
    const head = await fetch(`${base}/index.html`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.ok(Number(head.headers.get('content-length')) > 100);
  });
});
