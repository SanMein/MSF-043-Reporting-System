import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { THEME_PROFILES } from '../assets/data/themes.js';
import { PROJECT_VERSION } from '../assets/data/project.js';
import { startServer } from './serve.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = resolve(ROOT, 'test-results');
const SKIP_OFFLINE = process.argv.includes('--skip-offline');

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener('message', (event) => {
      const parse = (raw) => {
        const message = JSON.parse(raw);
        if (message.id) {
          const pending = this.pending.get(message.id);
          if (!pending) return;
          this.pending.delete(message.id);
          windowClearTimeout(pending.timer);
          if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
          else pending.resolve(message.result);
          return;
        }
        for (const listener of this.listeners.get(message.method) ?? []) listener(message.params);
      };
      if (typeof event.data === 'string') parse(event.data);
      else event.data.text().then(parse);
    });
    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        windowClearTimeout(pending.timer);
        pending.reject(new Error('Соединение DevTools закрыто'));
      }
      this.pending.clear();
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolveOpen, reject) => {
      socket.addEventListener('open', resolveOpen, { once: true });
      socket.addEventListener('error', () => reject(new Error('Не удалось подключиться к DevTools')), { once: true });
    });
    return new CdpClient(socket);
  }

  send(method, params = {}, timeout = 20000) {
    const id = this.nextId++;
    return new Promise((resolveSend, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Превышено время ожидания ${method}`));
      }, timeout);
      this.pending.set(id, { resolve: resolveSend, reject, method, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? new Set();
    listeners.add(listener);
    this.listeners.set(method, listeners);
    return () => listeners.delete(listener);
  }

  once(method, timeout = 20000) {
    let timer;
    let unsubscribe = () => {};
    let resolvePromise;
    const promise = new Promise((resolveOnce, reject) => {
      resolvePromise = resolveOnce;
      timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(`Событие ${method} не получено`));
      }, timeout);
      unsubscribe = this.on(method, (params) => {
        clearTimeout(timer);
        unsubscribe();
        resolveOnce(params);
      });
    });
    promise.cancel = () => {
      clearTimeout(timer);
      unsubscribe();
      resolvePromise({ cancelled: true });
    };
    return promise;
  }

  close() {
    this.socket.close();
  }
}

function windowClearTimeout(timer) {
  clearTimeout(timer);
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME_BIN,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/opt/google/chrome/chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

async function launchBrowser(executable) {
  const profile = await mkdtemp(join(tmpdir(), 'msf043-chrome-'));
  const stderr = [];
  const child = spawn(executable, [
    '--headless',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-component-update',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', (chunk) => stderr.push(chunk.toString()));

  let debuggingPort;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Бrowser завершился при запуске: ${stderr.join('')}`);
    try {
      const content = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      const [port] = content.trim().split('\n');
      if (port) {
        debuggingPort = Number(port);
        break;
      }
    } catch {
      // Файл появляется после инициализации DevTools.
    }
    await delay(100);
  }
  if (!debuggingPort) {
    child.kill('SIGKILL');
    throw new Error(`DevTools не запустился: ${stderr.join('')}`);
  }

  const targets = await (await fetch(`http://127.0.0.1:${debuggingPort}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('В Chrome не найдена вкладка для проверки');
  const client = await CdpClient.connect(page.webSocketDebuggerUrl);
  return { child, client, profile, stderr };
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitForFunction(client, expression, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await evaluate(client, expression)) return;
    await delay(100);
  }
  throw new Error(`Условие не выполнено: ${expression}`);
}

async function navigate(client, url, readyExpression = 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 5') {
  const loaded = client.once('Page.loadEventFired');
  const withinDocument = client.once('Page.navigatedWithinDocument');
  const navigation = await client.send('Page.navigate', { url });
  if (navigation.loaderId) {
    withinDocument.cancel();
    await loaded;
  } else {
    loaded.cancel();
    await withinDocument;
  }
  await waitForFunction(client, readyExpression);
  await evaluate(client, 'document.fonts ? document.fonts.ready.then(() => true) : true');
}

async function reload(client) {
  const loaded = client.once('Page.loadEventFired');
  await client.send('Page.reload', { ignoreCache: false });
  await loaded;
  await waitForFunction(client, 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 5');
}

async function resetLocalState(client) {
  await evaluate(client, 'localStorage.clear(); true');
  await reload(client);
}

async function metrics(client) {
  return evaluate(client, `((() => ({
    viewport: window.innerWidth,
    htmlWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    cards: document.querySelectorAll('[data-qa="report-type-card"]').length,
    title: document.title,
    hash: location.hash,
    background: getComputedStyle(document.body).backgroundColor
  }))())`);
}

function assertNoOverflow(value, label) {
  if (value.htmlWidth > value.viewport + 1 || value.bodyWidth > value.viewport + 1) {
    throw new Error(`${label}: горизонтальное переполнение ${value.htmlWidth}/${value.bodyWidth} при ширине ${value.viewport}`);
  }
}

async function screenshot(client, name) {
  const result = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(join(OUTPUT, name), Buffer.from(result.data, 'base64'));
}

async function clickSelector(client, selector) {
  await evaluate(client, `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return false; node.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; })()`);
  await delay(150);
  const rectangle = await evaluate(client, `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return null; const r = node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!rectangle) throw new Error(`Элемент не найден: ${selector}`);
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...rectangle, button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rectangle, button: 'left', clickCount: 1 });
}

async function setInputValue(client, selector, value) {
  await evaluate(client, `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) return false;
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
}

async function ensureSidebarOpen(client) {
  if (await evaluate(client, 'window.innerWidth <= 900 && !document.body.classList.contains(\'sidebar-open\')')) {
    await clickSelector(client, '#sidebar-toggle');
    await delay(250);
  }
}

async function dismissToasts(client) {
  await evaluate(client, `(() => {
    document.querySelectorAll('#toast-region .toast-close').forEach((button) => button.click());
    return true;
  })()`);
}

async function openRouteWithNavigation(client, route) {
  if (await evaluate(client, 'window.innerWidth <= 900 && !document.body.classList.contains(\'sidebar-open\')')) {
    await clickSelector(client, '#sidebar-toggle');
    await delay(250);
  }
  await clickSelector(client, `a[data-route="${route}"]`);
  await waitForFunction(client, `location.hash === '#/${route}'`);
}

async function key(client, keyValue, code, virtualCode, modifiers = 0) {
  await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyValue, code, modifiers, windowsVirtualKeyCode: virtualCode });
  await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyValue, code, modifiers, windowsVirtualKeyCode: virtualCode });
}

async function exerciseAccessCode(client) {
  await ensureSidebarOpen(client);
  await setInputValue(client, '#access-code-input', 'НЕВЕРНЫЙ-КОД-ДЛЯ-QA');
  await evaluate(client, 'document.querySelector(\'#access-code-form\').requestSubmit(); true');
  await waitForFunction(client, 'document.querySelector(\'#access-code-error\').textContent.includes(\'Код не распознан\')');
  if (await evaluate(client, 'document.querySelector(\'#access-level-name\').textContent !== \'Дельта\'')) {
    throw new Error('Неверный код доступа изменил игровой уровень');
  }

  await ensureSidebarOpen(client);
  await clickSelector(client, '#access-code-reset');
  await waitForFunction(client, 'document.querySelector(\'#access-code-error\').hidden && document.querySelector(\'#access-code-input\').value === \'\'');

  if (process.env.MSF043_QA_ACCESS_CODE) {
    await ensureSidebarOpen(client);
    await setInputValue(client, '#access-code-input', process.env.MSF043_QA_ACCESS_CODE);
    await evaluate(client, 'document.querySelector(\'#access-code-form\').requestSubmit(); true');
    await waitForFunction(client, 'document.querySelector(\'#access-level-name\').textContent === \'Гамма\' && document.querySelector(\'#access-code-input\').value === \'\'');
    await ensureSidebarOpen(client);
    await clickSelector(client, '#access-code-reset');
    await waitForFunction(client, 'document.querySelector(\'#access-level-name\').textContent === \'Дельта\'');
  }

  if (await evaluate(client, 'document.body.classList.contains(\'sidebar-open\') && window.innerWidth <= 900')) {
    await clickSelector(client, '#sidebar-close');
  }
  await dismissToasts(client);
}

async function exerciseWebhook(client) {
  const url = 'https://discord.com/api/webhooks/12345678901234567/abcdefghijklmnopqrstuvwxyz123456';
  let paused = 0;
  let posts = 0;
  let fulfillmentError = null;
  const unsubscribe = client.on('Fetch.requestPaused', (event) => {
    paused += 1;
    if (event.request.method === 'POST') posts += 1;
    const preflight = event.request.method === 'OPTIONS';
    client.send('Fetch.fulfillRequest', {
      requestId: event.requestId,
      responseCode: preflight ? 204 : 200,
      responseHeaders: [
        { name: 'Access-Control-Allow-Origin', value: '*' },
        { name: 'Access-Control-Allow-Methods', value: 'POST, OPTIONS' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type' },
        { name: 'Content-Type', value: 'application/json' }
      ],
      body: preflight ? undefined : Buffer.from('{}').toString('base64')
    }).catch((error) => { fulfillmentError = error; });
  });

  await client.send('Fetch.enable', {
    patterns: [{ urlPattern: 'https://discord.com/*', requestStage: 'Request' }]
  });
  try {
    await setInputValue(client, '#webhook-url', url);
    await dismissToasts(client);
    await evaluate(client, 'document.querySelector(\'#webhook-form\').scrollIntoView({ block: \'center\', behavior: \'instant\' }); true');
    await delay(150);
    await screenshot(client, `webhook-${await evaluate(client, 'window.innerWidth')}.png`);
    await clickSelector(client, '#webhook-submit');
    await waitForFunction(client, 'document.querySelector(\'#confirm-dialog\').open');
    await clickSelector(client, '#confirm-cancel');
    await waitForFunction(client, '!document.querySelector(\'#confirm-dialog\').open');
    if (paused !== 0) throw new Error('Webhook отправлен без подтверждения');

    await clickSelector(client, '#webhook-submit');
    await waitForFunction(client, 'document.querySelector(\'#confirm-dialog\').open');
    await clickSelector(client, '#confirm-accept');
    await waitForFunction(client, 'document.querySelector(\'#toast-region\').textContent.includes(\'Рапорт отправлен в Discord\')');
    await waitForFunction(client, 'document.querySelector(\'#webhook-url\').value === \'\'');
    if (fulfillmentError) throw fulfillmentError;
    if (posts !== 1) throw new Error(`Ожидался один POST webhook, получено: ${posts}`);
  } finally {
    unsubscribe();
    await client.send('Fetch.disable');
  }
}

async function exerciseEditor(client) {
  await clickSelector(client, '[data-report-id="absence"]');
  await waitForFunction(client, 'Boolean(document.querySelector(\'#report-form\'))');
  await clickSelector(client, '[data-action="example"]');
  await waitForFunction(client, 'document.querySelector(\'#report-preview\').textContent.includes(\'CLOAKER\')');
  await screenshot(client, `editor-${await evaluate(client, 'window.innerWidth')}.png`);
  await clickSelector(client, '[data-action="validate"]');
  await waitForFunction(client, 'document.querySelector(\'.form-error-summary\').hidden === true');
  await waitForFunction(client, 'document.querySelector(\'#toast-region\').textContent.includes(\'Форма заполнена\')');
  const valid = await evaluate(client, `((() => ({
    progress: document.querySelector('.form-progress').value,
    disclaimer: document.querySelector('#report-preview').textContent.includes('Игровой документ'),
    errors: document.querySelectorAll('[aria-invalid="true"]').length
  }))())`);
  if (valid.progress !== 100 || !valid.disclaimer || valid.errors !== 0) throw new Error(`Ошибка сценария формы: ${JSON.stringify(valid)}`);

  await exerciseWebhook(client);
  await dismissToasts(client);

  try {
    await client.send('Browser.grantPermissions', {
      permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite']
    });
  } catch {
    // В старых версиях Chrome копирование проверяется через видимое уведомление.
  }
  await clickSelector(client, '[data-action="copy"]');
  await waitForFunction(client, `document.querySelector('#toast-region').textContent.includes('скопирован') || document.querySelector('#toast-region').textContent.includes('Не удалось скопировать')`);
  const copyFailed = await evaluate(client, `document.querySelector('#toast-region').textContent.includes('Не удалось скопировать')`);
  if (copyFailed) throw new Error('Браузер отклонил копирование из кнопки рапорта');

  await key(client, 'k', 'KeyK', 75, 2);
  await waitForFunction(client, 'document.activeElement.id === \'global-search-input\'');
  await client.send('Input.insertText', { text: 'отпуск' });
  await waitForFunction(client, 'document.querySelectorAll(\'.search-option\').length > 0');
  await key(client, 'Enter', 'Enter', 13);
  await waitForFunction(client, 'location.hash === \'#/reports/leave\'');
  await waitForFunction(client, 'Boolean(document.querySelector(\'#report-form\'))');

  await clickSelector(client, '[data-favorite-id="leave"]');
  await waitForFunction(client, 'document.querySelector(\'[data-favorite-id="leave"]\').getAttribute(\'aria-pressed\') === \'true\'');
  await waitForFunction(client, 'document.querySelector(\'#favorites-filter\').textContent === \'Избранное: 1\'');
  await reload(client);
  await waitForFunction(client, 'document.querySelector(\'[data-favorite-id="leave"]\').getAttribute(\'aria-pressed\') === \'true\' && document.querySelector(\'#favorites-filter\').textContent === \'Избранное: 1\'');
  await dismissToasts(client);
  await clickSelector(client, '#favorites-filter');
  try {
    await waitForFunction(client, 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 1 && document.querySelector(\'[data-qa="report-type-card"]\').dataset.reportId === \'leave\'', 4000);
  } catch (error) {
    const state = await evaluate(client, `((() => ({
      hash: location.hash,
      filter: document.querySelector('#favorites-filter')?.outerHTML,
      favorites: localStorage.getItem('msf043.favorites.v1'),
      cards: document.querySelectorAll('[data-qa="report-type-card"]').length,
      text: document.querySelector('.report-catalog')?.textContent.slice(0, 800)
    }))())`);
    await screenshot(client, 'favorites-failure.png');
    throw new Error(`${error.message}; ${JSON.stringify(state)}`);
  }
  await clickSelector(client, '#favorites-filter');
  await waitForFunction(client, 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 5');

  await clickSelector(client, '[data-action="example"]');
  await waitForFunction(client, 'document.querySelector(\'#report-preview\').textContent.includes(\'CLOAKER\')');
  await clickSelector(client, '[data-action="save"]');
  await waitForFunction(client, 'document.querySelector(\'#toast-region\').textContent.includes(\'сохранён в этом браузере\')');
  await reload(client);
  await waitForFunction(client, 'document.querySelector(\'#nav-count-drafts\').textContent === \'1\' && document.querySelector(\'#favorites-filter\').textContent === \'Избранное: 1\'');
  await openRouteWithNavigation(client, 'drafts');
  await waitForFunction(client, 'document.querySelectorAll(\'.draft-card\').length === 1');

  await evaluate(client, `(() => {
    const input = document.querySelector('#draft-filter');
    input.value = 'нет-такого-совпадения';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForFunction(client, 'document.querySelector(\'.compact-empty\')?.textContent.includes(\'Совпадений не найдено\')');
  await clickSelector(client, '[data-draft-action="reset-filters"]');
  await waitForFunction(client, 'document.querySelectorAll(\'.draft-card\').length === 1');
  await clickSelector(client, '[data-draft-action="open"]');
  await waitForFunction(client, 'location.hash === \'#/reports/leave\'');
  await waitForFunction(client, 'document.querySelector(\'.restore-notice\')?.textContent.includes(\'Загружен черновик\')');

  await openRouteWithNavigation(client, 'drafts');
  await waitForFunction(client, 'document.querySelectorAll(\'.draft-card\').length === 1');
  await clickSelector(client, '[data-draft-action="delete"]');
  await waitForFunction(client, 'document.querySelector(\'#confirm-dialog\').open');
  await clickSelector(client, '#confirm-cancel');
  await waitForFunction(client, '!document.querySelector(\'#confirm-dialog\').open && document.querySelectorAll(\'.draft-card\').length === 1');
  await clickSelector(client, '[data-draft-action="delete"]');
  await waitForFunction(client, 'document.querySelector(\'#confirm-dialog\').open');
  await clickSelector(client, '#confirm-accept');
  await waitForFunction(client, '!document.querySelector(\'#confirm-dialog\').open');
  await waitForFunction(client, 'document.querySelectorAll(\'.draft-card\').length === 0 && document.querySelector(\'.compact-empty\')?.textContent.includes(\'Черновиков пока нет\')');
  const draftCount = await evaluate(client, 'document.querySelector(\'#nav-count-drafts\').textContent');
  if (draftCount !== '0') throw new Error(`Счётчик черновиков после удаления: ${draftCount}`);

  await openRouteWithNavigation(client, 'reports');
  await waitForFunction(client, 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 5');
}

async function checkThemes(client, width, label) {
  for (const profile of THEME_PROFILES) {
    for (const mode of ['light', 'dark']) {
      await evaluate(client, `new Promise((resolve) => {
        document.documentElement.dataset.themeFamily = '${profile.family}';
        document.documentElement.dataset.theme = '${mode}';
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
      })`);
      const current = await metrics(client);
      assertNoOverflow(current, `${label}, ${profile.family}/${mode}`);
      const expected = profile.modes[mode].canvas;
      const rgb = [1, 3, 5].map((index) => Number.parseInt(expected.slice(index, index + 2), 16));
      const expectedCss = `rgb(${rgb.join(', ')})`;
      if (current.background !== expectedCss) {
        throw new Error(`${label}, ${profile.family}/${mode}: фон ${current.background}, ожидался ${expectedCss}`);
      }
    }
  }
  await evaluate(client, `document.documentElement.dataset.themeFamily = 'wolframium'; document.documentElement.dataset.theme = 'dark'; true`);
}

async function stopBrowser(browser) {
  if (!browser) return;
  try { browser.client.close(); } catch { /* Соединение могло уже закрыться. */ }
  if (browser.child.exitCode === null) {
    const exited = once(browser.child, 'exit');
    browser.child.kill('SIGTERM');
    await Promise.race([exited, delay(3000)]);
    if (browser.child.exitCode === null) browser.child.kill('SIGKILL');
  }
  await rm(browser.profile, { recursive: true, force: true });
}

async function main() {
  const executable = findBrowser();
  if (!executable) {
    throw new Error('Chrome или Chromium не найден. Установите браузер либо укажите путь в CHROME_PATH. Скрипт не скачивает зависимости.');
  }
  await mkdir(OUTPUT, { recursive: true });
  const { server, port } = await startServer({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${port}`;
  let browser;
  const runtimeErrors = [];
  try {
    browser = await launchBrowser(executable);
    const { client } = browser;
    client.on('Runtime.exceptionThrown', (event) => {
      runtimeErrors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text);
    });
    client.on('Runtime.consoleAPICalled', (event) => {
      if (event.type === 'error') runtimeErrors.push(event.args.map((arg) => arg.value ?? arg.description).join(' '));
    });
    client.on('Log.entryAdded', (event) => {
      if (event.entry.level === 'error') runtimeErrors.push(event.entry.text);
    });
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Network.enable');

    for (const viewport of [{ width: 1440, height: 1000, name: 'desktop-1440' }, { width: 390, height: 844, name: 'mobile-390' }]) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.width < 500
      });
      await navigate(client, `${base}/index.html?viewport=${viewport.name}#/reports`);
      await resetLocalState(client);
      await waitForFunction(client, 'document.querySelector(\'#offline-status\')?.dataset.ready === \'true\'');
      await waitForFunction(client, 'Boolean(navigator.serviceWorker.controller)');
      await evaluate(client, 'window.scrollTo({ top: 0, left: 0, behavior: \'instant\' }); true');
      const initial = await metrics(client);
      assertNoOverflow(initial, viewport.name);
      if (initial.cards !== 5) throw new Error(`${viewport.name}: найдено ${initial.cards} карточек вместо пяти`);
      await screenshot(client, `${viewport.name}.png`);
      await exerciseAccessCode(client);
      await exerciseEditor(client);
      await checkThemes(client, viewport.width, viewport.name);
      console.log(`✓ ${viewport.width}px: раскладка, код доступа, webhook, форма, копирование, поиск и 10 тем`);
    }

    if (runtimeErrors.length) throw new Error(`Ошибки консоли на рабочих сценариях:\n${runtimeErrors.join('\n')}`);

    if (!SKIP_OFFLINE) {
      runtimeErrors.length = 0;
      await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      await navigate(client, `${base}/index.html?viewport=offline#/reports`);
      await resetLocalState(client);
      await waitForFunction(client, 'Boolean(navigator.serviceWorker.controller)');
      await client.send('Network.emulateNetworkConditions', {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0
      });
      const loaded = client.once('Page.loadEventFired');
      await client.send('Page.reload', { ignoreCache: false });
      await loaded;
      try {
        await waitForFunction(client, 'document.querySelectorAll(\'[data-qa="report-type-card"]\').length === 5');
      } catch (error) {
        const state = await evaluate(client, `((() => ({
          href: location.href,
          title: document.title,
          text: document.body.innerText.slice(0, 1200),
          controller: Boolean(navigator.serviceWorker.controller),
          root: document.querySelector('#view-root')?.textContent.slice(0, 500)
        }))())`);
        await screenshot(client, 'offline-failure.png');
        throw new Error(`${error.message}; состояние: ${JSON.stringify(state)}; консоль: ${runtimeErrors.join(' | ')}`);
      }
      const offline = await metrics(client);
      assertNoOverflow(offline, 'offline');
      if (offline.cards !== 5) throw new Error('Офлайн-перезагрузка не восстановила формы');
      console.log('✓ Offline: перезагрузка и пять форм из Service Worker');
    }

    const relevantErrors = runtimeErrors.filter((message) => !/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/.test(message));
    if (relevantErrors.length) throw new Error(`Ошибки консоли:\n${relevantErrors.join('\n')}`);
    console.log(`✓ Визуальный QA версии ${PROJECT_VERSION} завершён. Снимки: test-results/`);
  } finally {
    await stopBrowser(browser);
    await new Promise((resolveClose) => server.close(resolveClose));
  }
}

main().catch((error) => {
  console.error(`Визуальный QA не пройден: ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
