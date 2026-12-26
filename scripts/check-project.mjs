import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCESS_LEVELS,
  GAME_DISCLAIMER,
  PROJECT_VERSION,
  REPORT_DISCLAIMER,
  getAccessLevel
} from '../assets/data/project.js';
import {
  REPORT_DEFINITIONS,
  createEmptyReportData,
  getAllFields
} from '../assets/data/reports.js';
import { ROUTES } from '../assets/data/routes.js';
import { DEFAULT_THEME, THEME_PROFILES } from '../assets/data/themes.js';
import { createReportText, sanitizeReportData, validateReport } from '../assets/js/report-engine.js';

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

function hexToRgb(hex) {
  const match = /^#([0-9A-Fa-f]{6})$/.exec(hex);
  if (!match) throw new Error(`Некорректный HEX: ${hex}`);
  return [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16));
}

function mix(a, b, weight) {
  const first = Array.isArray(a) ? a : hexToRgb(a);
  const second = Array.isArray(b) ? b : hexToRgb(b);
  return first.map((value, index) => value * weight + second[index] * (1 - weight));
}

function luminance(color) {
  const rgb = Array.isArray(color) ? color : hexToRgb(color);
  const linear = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(a, b) {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function checkContrast(actual, minimum, message) {
  check(actual + 1e-9 >= minimum, `${message}: ${actual.toFixed(2)}:1 вместо не менее ${minimum}:1`);
}

console.log('MSF-043 · статический аудит\n');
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
  check(!/discord\.com\/api\/webhooks|fonts\.googleapis|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/i.test(content), `${rel}: обнаружен секрет или запрещённый внешний ресурс`);
  if (rel.startsWith(`assets${sep}js`)) {
    check(!/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval)\b|new\s+Function\s*\(/.test(content), `${rel}: обнаружен небезопасный способ рендеринга или выполнения кода`);
  }
  check(!/\b(?:уникальный|инновационный|революционный|непревзойдённый|бесшовный|элегантный|молниеносный|новаторский)\b|SYSTEM READY|NEXT-GEN|POWERED BY|ZERO-DEPENDENCY/i.test(content), `${rel}: обнаружен запрещённый рекламный текст`);
}

const packageJson = JSON.parse(read('package.json'));
const baseManifest = JSON.parse(read('manifest.webmanifest'));
const themeManifest = JSON.parse(read('theme-manifest.json'));
const serviceWorker = read('service-worker.js');
const indexHtml = read('index.html');
check(packageJson.version === PROJECT_VERSION, 'package.json: версия не совпадает с project.js');
check(baseManifest.version === PROJECT_VERSION, 'manifest.webmanifest: версия не совпадает с project.js');
check(themeManifest.version === PROJECT_VERSION, 'theme-manifest.json: версия не совпадает с project.js');
check(serviceWorker.includes(`const CACHE_VERSION = 'v${PROJECT_VERSION}'`), 'service-worker.js: версия кэша не совпадает с project.js');
check(indexHtml.includes(`Версия ${PROJECT_VERSION}`), 'index.html: версия не указана в подвале');
check(read('404.html').includes(`Версия ${PROJECT_VERSION}`), '404.html: версия не указана');
check(read('CHANGELOG.md').includes(`## [${PROJECT_VERSION}]`), 'CHANGELOG.md: отсутствует запись текущей версии');
check(indexHtml.includes('не реальная ЧВК'), 'index.html: отсутствует явная пометка о игровом статусе ЧВК');
check(GAME_DISCLAIMER.includes('вымышленная') && GAME_DISCLAIMER.includes('не связан'), 'project.js: неполное обозначение игрового статуса');
check(baseManifest.description.includes('вымышленной') && baseManifest.description.includes('Не реальная'), 'manifest.webmanifest: отсутствует игровая пометка');

check(REPORT_DEFINITIONS.length === 5, 'reports.js: ожидается ровно пять форм');
check(new Set(REPORT_DEFINITIONS.map((report) => report.id)).size === REPORT_DEFINITIONS.length, 'reports.js: повторяющиеся ID форм');
check(new Set(REPORT_DEFINITIONS.map((report) => report.code)).size === REPORT_DEFINITIONS.length, 'reports.js: повторяющиеся коды форм');
const exampleNow = new Date('2026-12-26T12:00:00Z');
for (const report of REPORT_DEFINITIONS) {
  check(Boolean(getAccessLevel(report.minAccess)) && ACCESS_LEVELS.some((level) => level.id === report.minAccess), `${report.id}: неизвестный минимальный уровень`);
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
  check(output.includes(REPORT_DISCLAIMER), `${report.id}: игровая пометка отсутствует в результате`);
  check(!output.includes('Не заполнено'), `${report.id}: в примере остались незаполненные обязательные значения`);
  check(!/undefined|\[object Object\]/.test(output), `${report.id}: повреждённые значения в результате`);
  const sanitized = sanitizeReportData(report, { ...report.example, unknownField: '<img src=x>', __proto__: { polluted: true } });
  check(!('unknownField' in sanitized), `${report.id}: sanitizer сохранил неизвестное поле`);
  check({}.polluted === undefined, `${report.id}: обнаружено prototype pollution`);
  check(Object.keys(createEmptyReportData(report)).length === fields.length, `${report.id}: пустая модель не совпадает со схемой`);
}

check(new Set(ROUTES.map((route) => route.id)).size === ROUTES.length, 'routes.js: повторяющиеся маршруты');
for (const requiredRoute of ['reports', 'drafts', 'guide', 'about', 'sources', 'privacy', 'accessibility', 'terms']) {
  check(ROUTES.some((route) => route.id === requiredRoute), `routes.js: отсутствует маршрут ${requiredRoute}`);
}

check(THEME_PROFILES.length === 5, 'themes.js: ожидается пять семейств');
check(DEFAULT_THEME.family === 'wolframium' && DEFAULT_THEME.mode === 'dark', 'themes.js: неверный профиль по умолчанию');
const css = read('assets/css/theme.css');
const variableMap = {
  canvas: '--bg-canvas', surface: '--bg-surface', elevated: '--bg-elevated', hover: '--bg-hover', active: '--bg-active',
  borderSubtle: '--border-subtle', borderStrong: '--border-strong', specularTop: '--specular-top',
  textPrimary: '--text-primary', textSecondary: '--text-secondary', textDisabled: '--text-disabled',
  success: '--status-success', warning: '--status-warning', danger: '--status-danger'
};
const secondaryVariables = {
  wolframium: '--accent-alloy', uranium: '--accent-isotope', aurum: '--accent-bronze',
  argentum: '--accent-ice', cuprum: '--accent-patina'
};
let profileCount = 0;
for (const profile of THEME_PROFILES) {
  for (const mode of ['light', 'dark']) {
    profileCount += 1;
    const colors = profile.modes[mode];
    const label = `${profile.family}/${mode}`;
    const manifestPath = `theme-${profile.family}-${mode}.webmanifest`;
    check(existsSync(resolve(ROOT, manifestPath)), `${label}: отсутствует динамический манифест`);
    if (existsSync(resolve(ROOT, manifestPath))) {
      const manifest = JSON.parse(read(manifestPath));
      check(manifest.theme_color === colors.canvas, `${label}: theme_color не совпадает с профилем`);
      check(manifest.background_color === colors.canvas, `${label}: background_color не совпадает с профилем`);
    }
    const manifestProfile = themeManifest.profiles.find((item) => item.family === profile.family);
    check(Boolean(manifestProfile), `${label}: профиль отсутствует в theme-manifest.json`);
    if (manifestProfile) check(JSON.stringify(manifestProfile.modes[mode].colors) === JSON.stringify(colors), `${label}: цвета разошлись с theme-manifest.json`);

    const selector = `:root[data-theme-family="${profile.family}"][data-theme="${mode}"]`;
    const selectorIndex = css.indexOf(selector);
    check(selectorIndex >= 0, `${label}: отсутствует блок CSS`);
    if (selectorIndex >= 0) {
      const block = css.slice(css.indexOf('{', selectorIndex) + 1, css.indexOf('}', selectorIndex));
      for (const [key, variable] of Object.entries(variableMap)) {
        check(block.includes(`${variable}: ${colors[key]};`), `${label}: ${variable} не совпадает с themes.js`);
      }
      check(block.includes(`--accent-${profile.family}: ${colors.accent};`), `${label}: акцент не совпадает с themes.js`);
      check(block.includes(`--accent-${profile.family}-hover: ${colors.accentHover};`), `${label}: hover-акцент не совпадает с themes.js`);
      check(block.includes(`--accent-${profile.family}-active: ${colors.accentActive};`), `${label}: active-акцент не совпадает с themes.js`);
      check(block.includes(`${secondaryVariables[profile.family]}: ${colors.secondary};`), `${label}: вторичный акцент не совпадает с themes.js`);
    }

    checkContrast(contrast(colors.textPrimary, colors.surface), 7, `${label}: основной текст`);
    checkContrast(contrast(colors.textSecondary, colors.surface), 4.5, `${label}: вторичный текст`);
    for (const status of ['success', 'warning', 'danger']) {
      checkContrast(contrast(colors[status], colors.surface), 4.5, `${label}: статус ${status}`);
    }
    const accentText = mode === 'light' ? mix(colors.accent, colors.textPrimary, 0.88) : hexToRgb(colors.accent);
    checkContrast(contrast(accentText, colors.surface), 4.5, `${label}: акцентный текст`);

    let normal;
    let hover;
    let pressed;
    let onAccent;
    if (mode === 'light') {
      normal = mix(colors.accent, colors.textPrimary, 0.65);
      hover = mix(normal, colors.textPrimary, 0.84);
      pressed = mix(normal, colors.textPrimary, 0.72);
      onAccent = '#FFFFFF';
    } else if (profile.family === 'cuprum') {
      normal = hexToRgb(colors.accentHover);
      hover = mix(colors.accentHover, colors.textPrimary, 0.75);
      pressed = mix(colors.accentHover, colors.accent, 0.82);
      onAccent = colors.canvas;
    } else {
      normal = mix(colors.accent, colors.textPrimary, 0.92);
      hover = hexToRgb(colors.accent);
      pressed = mix(normal, colors.accent, 0.82);
      onAccent = colors.canvas;
    }
    checkContrast(contrast(normal, onAccent), 7, `${label}: основная кнопка`);
    checkContrast(contrast(hover, onAccent), 7, `${label}: кнопка при наведении`);
    checkContrast(contrast(pressed, onAccent), 7, `${label}: нажатая кнопка`);
  }
}
check(profileCount === 10, 'themes.js: ожидается десять профилей');

for (const match of css.matchAll(/border-radius:\s*(\d+(?:\.\d+)?)px/g)) {
  check(Number(match[1]) <= 8, `theme.css: радиус ${match[1]}px превышает 8px`);
}
check(!/9999px|backdrop-filter|linear-gradient|radial-gradient|drop-shadow|@import/i.test(css), 'theme.css: обнаружены запрещённые декоративные эффекты или внешний импорт');
check(!/background:\s*(?:#FFFFFF|#000000|white|black)\b/i.test(css), 'theme.css: чистый белый или чёрный используется как фон');
check(css.includes('font-variant-numeric: tabular-nums'), 'theme.css: отсутствуют табличные цифры');
check(css.includes('prefers-reduced-motion: reduce') && css.includes('scroll-behavior: auto !important'), 'theme.css: не реализовано уменьшение движения');

const precacheBlock = serviceWorker.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/)?.[1] ?? '';
const precache = [...precacheBlock.matchAll(/'(\.\/[^']+)'/g)].map((match) => match[1]);
check(precache.length > 20, 'service-worker.js: список предкэширования пуст или неполон');
for (const url of precache) {
  const clean = url.slice(2).split('#')[0];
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

for (const requiredFile of [
  'README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md', '.gitignore', '.editorconfig',
  'docs/architecture.md', 'docs/qa.md', 'docs/content-style.md', '404.html', 'robots.txt', '_headers'
]) {
  check(existsSync(resolve(ROOT, requiredFile)), `Отсутствует обязательный файл проекта: ${requiredFile}`);
}
check(packageJson.scripts?.start && packageJson.scripts?.test && packageJson.scripts?.check && packageJson.scripts?.['qa:visual'], 'package.json: неполный набор команд QA');
check(!packageJson.dependencies && !packageJson.devDependencies, 'package.json: проект должен оставаться zero-dependency');

if (failures.length) {
  console.error(`Обнаружено ошибок: ${failures.length} из ${checks} проверок\n`);
  failures.forEach((failure, index) => console.error(`${index + 1}. ${failure}`));
  process.exit(1);
}
console.log(`Статический аудит пройден: ${checks} проверок, 5 форм, 10 цветовых профилей, версия ${PROJECT_VERSION}.`);
