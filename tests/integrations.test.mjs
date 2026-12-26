import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import {
  ACCESS_CODE_DIGESTS,
  digestAccessCode,
  getAccessLevelForDigest,
  resolveAccessCode
} from '../assets/js/access-control.js';
import { parseDiscordWebhookUrl, sendDiscordWebhook, splitWebhookMessage } from '../assets/js/webhook.js';

const VALID_WEBHOOK = 'https://discord.com/api/webhooks/12345678901234567/abcdefghijklmnopqrstuvwxyz123456';

test('код доступа проверяется через SHA-256 без хранения plaintext', async () => {
  const digest = await digestAccessCode('тестовый-код', webcrypto.subtle);
  assert.equal(digest, createHash('sha256').update('тестовый-код', 'utf8').digest('hex'));
  assert.equal(getAccessLevelForDigest(ACCESS_CODE_DIGESTS.gamma), 'gamma');
  assert.equal(getAccessLevelForDigest('0'.repeat(64)), 'delta');

  const fakeSubtle = {
    digest: async () => Uint8Array.from(Buffer.from(ACCESS_CODE_DIGESTS.beta, 'hex')).buffer
  };
  assert.deepEqual(await resolveAccessCode('любой-тестовый-ввод', fakeSubtle), { levelId: 'beta', recognized: true });
  assert.deepEqual(await resolveAccessCode('неверный-код', webcrypto.subtle), { levelId: 'delta', recognized: false });
  await assert.rejects(digestAccessCode('', webcrypto.subtle), /Код доступа не введён/);
  await assert.rejects(digestAccessCode('код', null), /HTTPS или localhost/);
});

test('webhook принимает только корректные HTTPS-адреса Discord', () => {
  assert.equal(parseDiscordWebhookUrl(VALID_WEBHOOK).hostname, 'discord.com');
  assert.equal(parseDiscordWebhookUrl(`${VALID_WEBHOOK}/slack`).pathname.endsWith('/slack'), true);
  for (const value of [
    'not-a-url',
    VALID_WEBHOOK.replace('https:', 'http:'),
    VALID_WEBHOOK.replace('discord.com', 'example.com'),
    `${VALID_WEBHOOK}?wait=true`,
    'https://discord.com/api/webhooks/123/short'
  ]) {
    assert.throws(() => parseDiscordWebhookUrl(value), /адрес|Адрес|Путь|параметры/);
  }
});

test('длинный рапорт разбивается на сообщения без потери содержимого', () => {
  const text = Array.from({ length: 500 }, (_, index) => `строка ${index} с игровыми данными`).join('\n');
  const chunks = splitWebhookMessage(text, { limit: 200, maxChunks: 100 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 200));
  assert.equal(chunks.join('\n').replace(/\s+/g, ' ').trim(), text.replace(/\s+/g, ' ').trim());
  assert.throws(() => splitWebhookMessage(''), /Текст сообщения пуст/);
  assert.throws(() => splitWebhookMessage('x'.repeat(100), { limit: 10, maxChunks: 2 }), /слишком длинный/);
});

test('отправка webhook использует JSON и запрещает массовые упоминания', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, headers: new Headers() };
  };
  const result = await sendDiscordWebhook({ url: VALID_WEBHOOK, text: 'Игровой рапорт', fetchImpl });
  assert.deepEqual(result, { messages: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, VALID_WEBHOOK);
  assert.equal(calls[0].options.method, 'POST');
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.content, 'Игровой рапорт');
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
});

test('ограничение частоты повторяется, а ошибка HTTP содержит действие', async () => {
  let calls = 0;
  const delays = [];
  const fetchImpl = async () => {
    calls += 1;
    return calls === 1
      ? { ok: false, status: 429, headers: new Headers({ 'Retry-After': '1' }) }
      : { ok: true, status: 200, headers: new Headers() };
  };
  const result = await sendDiscordWebhook({
    url: VALID_WEBHOOK,
    text: 'Игровой рапорт',
    fetchImpl,
    wait: async (delay) => delays.push(delay)
  });
  assert.deepEqual(result, { messages: 1 });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [1000]);

  await assert.rejects(sendDiscordWebhook({
    url: VALID_WEBHOOK,
    text: 'Игровой рапорт',
    fetchImpl: async () => ({ ok: false, status: 403, headers: new Headers() })
  }), /HTTP 403.*Проверьте webhook/);
});
