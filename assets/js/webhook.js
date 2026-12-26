const ALLOWED_HOSTS = new Set(['discord.com', 'canary.discord.com', 'ptb.discord.com', 'discordapp.com']);

export function parseDiscordWebhookUrl(input) {
  let url;
  try {
    url = new URL(String(input ?? '').trim());
  } catch {
    throw new Error('Адрес webhook имеет неверный формат. Укажите полный HTTPS-адрес webhook Discord.');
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

export function createWebhookForm(chunk, FormDataImpl = globalThis.FormData) {
  if (typeof FormDataImpl !== 'function') {
    throw new Error('Браузер не поддерживает отправку форм. Обновите браузер или скопируйте текст вручную.');
  }
  const body = new FormDataImpl();
  body.append('payload_json', JSON.stringify({ content: chunk, allowed_mentions: { parse: [] } }));
  return body;
}

export async function sendDiscordWebhook({
  url,
  text,
  fetchImpl = globalThis.fetch,
  FormDataImpl = globalThis.FormData
}) {
  const endpoint = parseDiscordWebhookUrl(url);
  const chunks = splitWebhookMessage(text);
  if (typeof fetchImpl !== 'function') {
    throw new Error('Браузер не поддерживает сетевые запросы. Обновите браузер или скопируйте текст вручную.');
  }

  for (const chunk of chunks) {
    try {
      await fetchImpl(endpoint.href, {
        method: 'POST',
        mode: 'no-cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: createWebhookForm(chunk, FormDataImpl)
      });
    } catch {
      throw new Error('Не удалось выполнить сетевой запрос. Часть рапорта могла быть отправлена; проверьте канал перед повтором или скопируйте текст вручную.');
    }
  }

  return { messages: chunks.length, confirmed: false };
}
