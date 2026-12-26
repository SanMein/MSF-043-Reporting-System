const ALLOWED_HOSTS = new Set(['discord.com', 'canary.discord.com', 'ptb.discord.com', 'discordapp.com']);
const DEFAULT_WAIT = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function parseDiscordWebhookUrl(input) {
  let url;
  try {
    url = new URL(String(input ?? '').trim());
  } catch {
    throw new Error('Адрес webhook имеет неверный формат. Вставьте полный HTTPS-адрес webhook Discord.');
  }

  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname) || url.username || url.password) {
    throw new Error('Разрешён только HTTPS-адрес webhook на домене Discord. Проверьте адрес и удалите лишние данные.');
  }
  if (url.search || url.hash) {
    throw new Error('Адрес webhook содержит параметры или якорь. Удалите их и повторите отправку.');
  }
  if (!/^\/api\/webhooks\/\d{17,20}\/[A-Za-z0-9_-]{16,}(?:\/slack)?\/?$/.test(url.pathname)) {
    throw new Error('Путь не похож на webhook Discord. Используйте адрес из настроек канала: Интеграции → Webhooks.');
  }
  return url;
}

export function splitWebhookMessage(input, { limit = 1800, maxChunks = 6 } = {}) {
  let remaining = String(input ?? '').trim();
  if (!remaining) throw new Error('Текст сообщения пуст. Заполните рапорт перед отправкой.');

  const chunks = [];
  while (remaining.length > limit) {
    if (chunks.length >= maxChunks) {
      throw new Error('Рапорт слишком длинный для одной отправки. Сократите текст или разделите его на несколько отправок.');
    }
    let cut = remaining.lastIndexOf('\n', limit);
    if (cut < Math.floor(limit / 2)) cut = remaining.lastIndexOf(' ', limit);
    if (cut < Math.floor(limit / 2)) cut = limit;
    chunks.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function retryDelay(response, attempt) {
  const header = Number(response.headers?.get?.('Retry-After'));
  if (Number.isFinite(header) && header >= 0) return Math.min(header * 1000, 5000);
  return Math.min(500 * (attempt + 1), 5000);
}

export async function sendDiscordWebhook({
  url,
  text,
  fetchImpl = globalThis.fetch,
  wait = DEFAULT_WAIT
}) {
  const endpoint = parseDiscordWebhookUrl(url);
  const chunks = splitWebhookMessage(text);
  if (typeof fetchImpl !== 'function') {
    throw new Error('Браузер не поддерживает сетевые запросы. Обновите браузер или скопируйте текст вручную.');
  }

  for (const chunk of chunks) {
    let delivered = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let response;
      try {
        response = await fetchImpl(endpoint.href, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: chunk, allowed_mentions: { parse: [] } })
        });
      } catch {
        throw new Error('Discord недоступен или браузер блокирует запрос. Проверьте сеть и CORS либо скопируйте текст вручную.');
      }

      if (response.status === 429 && attempt < 2) {
        await wait(retryDelay(response, attempt));
        continue;
      }
      if (!response.ok) {
        const action = response.status === 429
          ? 'Повторите отправку позже.'
          : 'Проверьте webhook и права канала либо скопируйте текст вручную.';
        throw new Error(`Discord отклонил сообщение с кодом HTTP ${response.status}. ${action}`);
      }
      delivered = true;
      break;
    }
    if (!delivered) throw new Error('Discord не подтвердил доставку. Проверьте канал перед повторной отправкой.');
  }

  return { messages: chunks.length };
}
