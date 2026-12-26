import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCESS_LEVELS,
  INTERNAL_NOTICE,
  PROJECT_VERSION,
  PROJECT_VERSION_LABEL,
  getAccessLevel
} from '../assets/data/project.js';
import { DISCORD_WEBHOOK_URL } from '../assets/data/delivery.js';
import { REPORT_DEFINITIONS, createEmptyReportData, getAllFields } from '../assets/data/reports.js';
import { ROUTES } from '../assets/data/routes.js';
import { DEFAULT_THEME, THEME_PROFILES } from '../assets/data/themes.js';
import { createReportText, sanitizeReportData, validateReport } from '../assets/js/report-engine.js';
import { parseDiscordWebhookUrl } from '../assets/js/webhook.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let checks = 0;

function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

function read(relativePath) {
  return readFileSync(resolve(ROOT, relativePath), 'utf8');
}

function walk(directory, ignored = new Set(['.git', 'node_modules', 'test-results', 'coverage', '.cache'])) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path, ignored));
    else files.push(path);
  }
  return files;
}

function insideRoot(path) {
  return path === ROOT || path.startsWith(`${ROOT}${sep}`);
}

function checkInternalReference(sourceFile, reference) {
  if (!reference || /^(?:[a-z]+:|\/\/|#\/)/i.test(reference)) return;
  if (reference.startsWith('#')) {
    const id = reference.slice(1);
    const html = readFileSync(sourceFile, 'utf8');
    check(new RegExp(`\\bid=["']${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(html), `${relative(ROOT, sourceFile)}: якорь ${reference} не найден`);
    return;
  }
  const clean = reference.split('#')[0].split('?')[0];
  if (!clean) return;
  const target = resolve(dirname(sourceFile), clean);
  check(insideRoot(target), `${relative(ROOT, sourceFile)}: ссылка выходит за корень проекта: ${reference}`);
  if (insideRoot(target)) check(existsSync(target), `${relative(ROOT, sourceFile)}: отсутствует файл по ссылке ${reference}`);
}

console.log('MSF-043 · внутренняя проверка проекта\n');
const files = walk(ROOT);
const sourceFiles = files.filter((file) => ['.js', '.mjs'].includes(extname(file)));
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  check(result.status === 0, `${relative(ROOT, file)}: ошибка синтаксиса: ${result.stderr.trim()}`);
}

for (const file of files.filter((item) => ['.json', '.webmanifest'].includes(extname(item)))) {
  try {
    JSON.parse(readFileSync(file, 'utf8'));
    check(true, '');
  } catch (error) {
    check(false, `${relative(ROOT, file)}: некорректный JSON: ${error.message}`);
  }
}

for (const file of files.filter((item) => extname(item) === '.html')) {
  const html = readFileSync(file, 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  check(new Set(ids).size === ids.length, `${relative(ROOT, file)}: повторяющиеся ID в статической разметке`);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) checkInternalReference(file, match[1]);
  for (const match of html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)) {
    check(ids.includes(match[1]), `${relative(ROOT, file)}: label ссылается на отсутствующий элемент ${match[1]}`);
  }
}

const runtimeFiles = files.filter((file) => {
  const rel = relative(ROOT, file);
  return rel.startsWith(`assets${sep}`) || ['index.html', '404.html', 'service-worker.js'].includes(rel);
});
for (const file of runtimeFiles) {
  if (!['.js', '.mjs', '.html', '.css', '.svg'].includes(extname(file))) continue;
  const content = readFileSync(file, 'utf8');
  const rel = relative(ROOT, file);
  const isDeliveryConfig = rel === `assets${sep}data${sep}delivery.js`;
  check(isDeliveryConfig || !/discord\.com\/api\/webhooks/i.test(content), `${rel}: неожиданный встроенный webhook`);
  check(!/fonts\.googleapis|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/i.test(content), `${rel}: обнаружен секрет или запрещённый внешний ресурс`);
  check(!/вымышлен|игровой|игровая|игровые|игровых|игровом|игрового|не реальная|github\.com/i.test(content), `${rel}: остался запрещённый внешний текст`);
  if (rel.startsWith(`assets${sep}js`)) {
    check(!/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval)\b|new\s+Function\s*\(/.test(content), `${rel}: обнаружен небезопасный способ рендеринга или выполнения кода`);
  }
}

const packageJson = JSON.parse(read('package.json'));
const packageLock = JSON.parse(read('package-lock.json'));
const baseManifest = JSON.parse(read('manifest.webmanifest'));
const themeManifest = JSON.parse(read('theme-manifest.json'));
const serviceWorker = read('service-worker.js');
const indexHtml = read('index.html');
check(packageJson.version === PROJECT_VERSION, 'package.json: версия не совпадает с project.js');
check(packageLock.version === PROJECT_VERSION && packageLock.packages?.['']?.version === PROJECT_VERSION, 'package-lock.json: версия не совпадает с project.js');
check(packageJson.private === true && !('license' in packageJson), 'package.json: проект должен оставаться внутренним без публичной лицензии');
check(baseManifest.version === PROJECT_VERSION, 'manifest.webmanifest: версия не совпадает с project.js');
check(themeManifest.version === PROJECT_VERSION, 'theme-manifest.json: версия не совпадает с project.js');
check(serviceWorker.includes(`const CACHE_VERSION = 'v${PROJECT_VERSION}'`), 'service-worker.js: версия кэша не совпадает с project.js');
check(indexHtml.includes(`Версия ${PROJECT_VERSION_LABEL}`), 'index.html: версия v0.0.7 не указана');
check(read('404.html').includes(`Версия ${PROJECT_VERSION_LABEL}`), '404.html: версия v0.0.7 не указана');
check(read('CHANGELOG.md').includes(`## [${PROJECT_VERSION_LABEL}]`), 'CHANGELOG.md: отсутствует запись текущей версии');
let deliveryValid = true;
try {
  parseDiscordWebhookUrl(DISCORD_WEBHOOK_URL);
} catch {
  deliveryValid = false;
}
check(deliveryValid, 'delivery.js: встроенный webhook отсутствует или имеет недопустимый формат');
check(INTERNAL_NOTICE.includes('Только для оперативников'), 'project.js: не указано внутреннее назначение');
check(indexHtml.includes('Только для оперативников ЧВК'), 'index.html: не указана аудитория ЧВК');
check(baseManifest.description.includes('Внутренний') && baseManifest.description.includes('оперативников'), 'manifest.webmanifest: не указано внутреннее назначение');

check(REPORT_DEFINITIONS.length === 5, 'reports.js: ожидается ровно пять форм');
check(new Set(REPORT_DEFINITIONS.map((report) => report.id)).size === REPORT_DEFINITIONS.length, 'reports.js: повторяющиеся ID форм');
check(new Set(REPORT_DEFINITIONS.map((report) => report.code)).size === REPORT_DEFINITIONS.length, 'reports.js: повторяющиеся коды форм');
const exampleNow = new Date('2026-12-26T12:00:00Z');
for (const report of REPORT_DEFINITIONS) {
  check(ACCESS_LEVELS.some((level) => level.id === report.minAccess), `${report.id}: неизвестный минимальный уровень`);
  const fields = getAllFields(report);
  const fieldIds = fields.map((field) => field.id);
  check(new Set(fieldIds).size === fieldIds.length, `${report.id}: повторяющиеся ID полей`);
  check(new Set(report.sections.map((section) => section.id)).size === report.sections.length, `${report.id}: повторяющиеся ID секций`);
  for (const field of fields) {
    check(Boolean(field.label?.trim()), `${report.id}.${field.id}: отсутствует подпись`);
    check(['text', 'textarea', 'select', 'date', 'time', 'number', 'checkboxes'].includes(field.type), `${report.id}.${field.id}: неизвестный тип поля`);
    if (field.visibleWhen) {
      check(fieldIds.includes(field.visibleWhen.field), `${report.id}.${field.id}: условие ссылается на неизвестное поле`);
      check(field.visibleWhen.field !== field.id, `${report.id}.${field.id}: циклическое условие видимости`);
    }
    if (field.optionsBy) check(fieldIds.includes(field.optionsBy.field), `${report.id}.${field.id}: optionsBy ссылается на неизвестное поле`);
    if (field.options) {
      const values = field.options.map((option) => option.value);
      check(new Set(values).size === values.length, `${report.id}.${field.id}: повторяющиеся значения списка`);
      check(values.every(Boolean), `${report.id}.${field.id}: пустое значение в списке`);
    }
  }
  const errors = validateReport(report, report.example, { now: exampleNow });
  check(errors.length === 0, `${report.id}: пример не проходит валидацию: ${errors.map((error) => error.message).join(' ')}`);
  const output = createReportText(report, report.example, { now: exampleNow });
  check(output.includes(report.code), `${report.id}: код формы отсутствует в результате`);
  check(!/вымышлен|игровой|игровая|игровые|игровых|игровом|игрового/i.test(output), `${report.id}: в документе остался запрещённый текст`);
  check(!output.includes('Не заполнено'), `${report.id}: в примере остались незаполненные обязательные значения`);
  check(!/undefined|\[object Object\]/.test(output), `${report.id}: повреждённые значения в результате`);
  const sanitized = sanitizeReportData(report, { ...report.example, unknownField: '<img src=x>', __proto__: { polluted: true } });
  check(!('unknownField' in sanitized), `${report.id}: sanitizer сохранил неизвестное поле`);
  check({}.polluted === undefined, `${report.id}: обнаружено prototype pollution`);
  check(Object.keys(createEmptyReportData(report)).length === fields.length, `${report.id}: пустая модель не совпадает со схемой`);
}

check(JSON.stringify(ROUTES.map((route) => route.id)) === JSON.stringify(['reports', 'drafts', 'guide']), 'routes.js: оставлены только внутренние разделы');
check(new Set(ROUTES.map((route) => route.id)).size === ROUTES.length, 'routes.js: повторяющиеся маршруты');

check(THEME_PROFILES.length === 5, 'themes.js: ожидается пять семейств');
check(DEFAULT_THEME.family === 'wolframium' && DEFAULT_THEME.mode === 'dark', 'themes.js: неверный профиль по умолчанию');
let profileCount = 0;
for (const profile of THEME_PROFILES) {
  for (const mode of ['light', 'dark']) {
    profileCount += 1;
    const colors = profile.modes[mode];
    const label = `${profile.family}/${mode}`;
    const manifestPath = `theme-${profile.family}-${mode}.webmanifest`;
    check(existsSync(resolve(ROOT, manifestPath)), `${label}: отсутствует манифест`);
    if (existsSync(resolve(ROOT, manifestPath))) {
      const manifest = JSON.parse(read(manifestPath));
      check(manifest.version === PROJECT_VERSION, `${label}: версия манифеста не совпадает`);
      check(manifest.theme_color === colors.canvas && manifest.background_color === colors.canvas, `${label}: цвета манифеста не совпадают`);
      check(manifest.description.includes('Внутренний') && manifest.description.includes('оперативников'), `${label}: не указано внутреннее назначение`);
    }
    const manifestProfile = themeManifest.profiles.find((item) => item.family === profile.family);
    check(Boolean(manifestProfile), `${label}: профиль отсутствует в theme-manifest.json`);
    if (manifestProfile) check(JSON.stringify(manifestProfile.modes[mode].colors) === JSON.stringify(colors), `${label}: цвета разошлись с theme-manifest.json`);
  }
}
check(profileCount === 10, 'themes.js: ожидается десять профилей');

const precacheBlock = serviceWorker.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/)?.[1] ?? '';
const precache = [...precacheBlock.matchAll(/'(\.\/[^']+)'/g)].map((match) => match[1]);
check(precache.length > 20, 'service-worker.js: список предкэширования пуст или неполон');
const versionedApp = indexHtml.match(/\.\/assets\/js\/app\.js\?v=[^\"]+/)?.[0];
check(Boolean(versionedApp), 'index.html: entry-point должен иметь версионированный URL');
check(Boolean(versionedApp && precache.includes(versionedApp)), 'service-worker.js: версионированный entry-point отсутствует в офлайн-кэше');
const cacheRevision = versionedApp?.split('-').at(-1);
check(Boolean(cacheRevision && serviceWorker.includes(`const CACHE_REVISION = '${cacheRevision}'`)), 'service-worker.js: revision кэша не совпадает с entry-point');
for (const url of precache) {
  const clean = url.slice(2).split('#')[0].split('?')[0];
  const target = resolve(ROOT, clean || 'index.html');
  check(existsSync(target), `service-worker.js: файл предкэширования отсутствует: ${url}`);
}
for (const file of files.filter((item) => {
  const rel = relative(ROOT, item);
  return (rel.startsWith(`assets${sep}js`) || rel.startsWith(`assets${sep}css`) || rel.startsWith(`assets${sep}data`) || rel.startsWith(`assets${sep}icons`))
    && !rel.includes(`${sep}brand${sep}`);
})) {
  const url = `./${relative(ROOT, file).split(sep).join('/')}`;
  check(precache.includes(url), `service-worker.js: ресурс не добавлен в офлайн-кэш: ${url}`);
}
for (const profile of THEME_PROFILES) {
  for (const mode of ['light', 'dark']) {
    check(precache.includes(`./theme-${profile.family}-${mode}.webmanifest`), `service-worker.js: манифест ${profile.family}/${mode} не кэшируется`);
  }
}

for (const manifestFile of ['manifest.webmanifest', ...THEME_PROFILES.flatMap((profile) => ['light', 'dark'].map((mode) => `theme-${profile.family}-${mode}.webmanifest`))]) {
  const manifest = JSON.parse(read(manifestFile));
  for (const icon of manifest.icons ?? []) {
    const iconPath = resolve(ROOT, icon.src.replace(/^\.\//, ''));
    check(existsSync(iconPath), `${manifestFile}: отсутствует значок ${icon.src}`);
    if (existsSync(iconPath) && icon.sizes !== 'any' && extname(iconPath) === '.png') {
      const data = readFileSync(iconPath);
      check(data.toString('ascii', 1, 4) === 'PNG', `${manifestFile}: ${icon.src} не является PNG`);
      const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)];
      check(icon.sizes === `${width}x${height}`, `${manifestFile}: заявленный размер ${icon.sizes} не совпадает с ${width}x${height}`);
    }
  }
}

for (const requiredFile of ['README.md', 'CHANGELOG.md', '.gitignore', '404.html', '_headers', 'package.json', 'package-lock.json', 'manifest.webmanifest', 'service-worker.js']) {
  check(existsSync(resolve(ROOT, requiredFile)), `Отсутствует файл внутреннего проекта: ${requiredFile}`);
}
check(packageJson.scripts?.start && packageJson.scripts?.test && packageJson.scripts?.check && packageJson.scripts?.['qa:visual'], 'package.json: неполный набор внутренних команд');
check(!packageJson.dependencies && !packageJson.devDependencies, 'package.json: появились внешние зависимости');

if (failures.length) {
  console.error(`Обнаружено ошибок: ${failures.length} из ${checks} проверок\n`);
  failures.forEach((failure, index) => console.error(`${index + 1}. ${failure}`));
  process.exit(1);
}
console.log(`Внутренняя проверка пройдена: ${checks} проверок, 5 форм, версия ${PROJECT_VERSION_LABEL}.`);
