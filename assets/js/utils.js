export function byId(id, root = document) {
  return root.getElementById(id);
}

export function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

export function formatDate(value, placeholder = 'Не указано') {
  if (!value) return placeholder;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return placeholder;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
  ) return placeholder;
  return `${day}.${month}.${year}`;
}

export function parseDateTime(dateValue, timeValue = '00:00') {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue ?? '');
  const timeMatch = /^(\d{2}):(\d{2})/.exec(timeValue ?? '');
  if (!dateMatch || !timeMatch) return Number.NaN;
  const [, year, month, day] = dateMatch;
  const [, hours, minutes] = timeMatch;
  if (Number(hours) > 23 || Number(minutes) > 59) return Number.NaN;
  const timestamp = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
  const date = new Date(timestamp);
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
  ) return Number.NaN;
  return timestamp;
}

export function calculateDuration(startDate, startTime, endDate, endTime) {
  const start = parseDateTime(startDate, startTime);
  const end = parseDateTime(endDate, endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '';
  const totalMinutes = Math.round((end - start) / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days) parts.push(`${days} дн.`);
  if (hours) parts.push(`${hours} ч.`);
  if (minutes || parts.length === 0) parts.push(`${minutes} мин.`);
  return parts.join(' ');
}

export function getMoscowTimestamp(now = new Date()) {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.day}.${values.month}.${values.year}`,
    time: `${values.hour}:${values.minute}`,
    inputDate: `${values.year}-${values.month}-${values.day}`
  };
}

export function formatStoredDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Дата не указана';
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

export function pluralize(number, forms) {
  const absolute = Math.abs(number) % 100;
  const last = absolute % 10;
  if (absolute > 10 && absolute < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

export function debounce(callback, delay = 200) {
  let timer;
  const debounced = (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), delay);
  };
  debounced.cancel = () => window.clearTimeout(timer);
  return debounced;
}

export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = element('textarea', 'clipboard-helper');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('Браузер отклонил копирование');
}

export function downloadText(filename, text, type = 'text/markdown;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFilename(value) {
  return value
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9а-яА-Я0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'raport';
}
