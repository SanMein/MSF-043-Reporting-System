import {
  ACCESS_LEVELS,
  PROJECT_NAME,
  PROJECT_VERSION,
  STORAGE_PREFIX,
  getAccessLevel
} from '../data/project.js';
import { REPORT_DEFINITIONS, getReportDefinition } from '../data/reports.js';
import { ROUTES, getRoute, routePath } from '../data/routes.js';
import { resolveAccessCode } from './access-control.js';
import { DraftStore, FavoriteStore, SessionStore, getBrowserStorage } from './report-store.js';
import { ThemeController } from './theme.js';
import { element, formatStoredDate } from './utils.js';
import { DraftsView } from './views/drafts-view.js';
import { ReportsView } from './views/reports-view.js';
import { renderNotFound, renderStaticPage } from './views/static-pages.js';

const ACCESS_KEY = `${STORAGE_PREFIX}.access-level.v1`;
const LAST_ROUTE_KEY = `${STORAGE_PREFIX}.last-route.v1`;
const REPOSITORY_URL = 'https://github.com/SanMein/MSF-043-Reporting-System';

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Основная работа формы не зависит от доступности местных настроек.
  }
}

class App {
  constructor() {
    const local = getBrowserStorage();
    this.storage = local.storage;
    this.hasPersistentStorage = local.persistent;
    this.draftStore = new DraftStore(this.storage);
    this.favoriteStore = new FavoriteStore(this.storage);
    this.sessionStore = new SessionStore(this.storage);
    this.accessLevel = ACCESS_LEVELS.some((level) => level.id === readStorage(ACCESS_KEY))
      ? readStorage(ACCESS_KEY)
      : 'delta';
    this.currentView = null;
    this.currentRouteId = '';
    this.searchItems = [];
    this.searchActiveIndex = -1;
    this.confirmResolver = null;
    this.toastTimers = new Map();
  }

  init() {
    this.root = document.getElementById('view-root');
    this.main = document.getElementById('main-content');
    this.sidebar = document.getElementById('sidebar');
    this.searchInput = document.getElementById('global-search-input');
    this.searchBox = document.getElementById('global-search');
    this.suggestions = document.getElementById('search-suggestions');
    this.confirmDialog = document.getElementById('confirm-dialog');
    this.toastRegion = document.getElementById('toast-region');

    this.theme = new ThemeController().init();
    this.renderNavigation();
    this.bindEvents();
    this.updateAccessControl();
    this.updateDraftCount();
    this.updateConnectionStatus();
    document.getElementById('footer-version').textContent = `Версия ${PROJECT_VERSION}`;
    document.getElementById('repository-link').href = REPOSITORY_URL;

    if (!this.hasPersistentStorage) {
      this.notify('Браузер блокирует локальное хранилище. Разрешите хранение данных сайта, чтобы сохранять черновики между перезагрузками.', 'warning');
    }

    const initialRoute = this.getInitialRoute();
    history.replaceState(null, '', initialRoute);
    this.renderRoute({ focus: false });
    this.registerServiceWorker();
  }

  getInitialRoute() {
    if (window.location.hash.startsWith('#/')) return window.location.hash;
    const stored = readStorage(LAST_ROUTE_KEY);
    return stored?.startsWith('#/') && getRoute(stored.slice(2).split('/')[0]) ? stored : '#/reports';
  }

  renderNavigation() {
    const groups = {
      'Рабочая область': document.getElementById('nav-working'),
      'Проект': document.getElementById('nav-project'),
      'Служебные страницы': document.getElementById('nav-legal')
    };
    for (const route of ROUTES) {
      const container = groups[route.group];
      if (!container) continue;
      const link = element('a', route.navigation ? 'nav-item' : 'footer-link');
      link.href = routePath(route.id);
      link.dataset.route = route.id;
      link.append(element('span', 'nav-label', route.shortTitle));
      if (route.count) {
        const count = element('span', 'nav-count');
        count.id = `nav-count-${route.count}`;
        link.append(count);
      }
      container.append(link);
    }
    const reportsCount = document.getElementById('nav-count-reports');
    if (reportsCount) reportsCount.textContent = String(REPORT_DEFINITIONS.length);
  }

  bindEvents() {
    window.addEventListener('hashchange', () => this.renderRoute({ focus: true }));
    window.addEventListener('online', () => this.updateConnectionStatus(true));
    window.addEventListener('offline', () => this.updateConnectionStatus(true));
    window.addEventListener('storage', (event) => {
      if (event.key === this.draftStore.key) {
        this.updateDraftCount();
        if (this.currentRouteId === 'drafts') this.renderRoute({ focus: false });
      }
      if (event.key === this.favoriteStore.key && this.currentRouteId === 'reports') {
        this.renderRoute({ focus: false });
      }
    });

    document.getElementById('sidebar-toggle').addEventListener('click', () => this.openSidebar());
    document.getElementById('sidebar-close').addEventListener('click', () => this.closeSidebar());
    document.getElementById('sidebar-scrim').addEventListener('click', () => this.closeSidebar());
    document.getElementById('access-code-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.applyAccessCode();
    });
    document.getElementById('access-code-reset').addEventListener('click', () => this.resetAccessCode());
    document.getElementById('access-code-input').addEventListener('input', () => this.setAccessCodeError(''));

    this.searchInput.addEventListener('input', () => this.updateSearch());
    this.searchInput.addEventListener('keydown', (event) => this.handleSearchKeydown(event));
    this.searchInput.addEventListener('focus', () => {
      if (this.searchInput.value.trim()) this.updateSearch();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!this.searchBox.contains(event.target)) this.closeSearch();
    });
    document.addEventListener('keydown', (event) => this.handleGlobalKeydown(event));

    document.getElementById('confirm-cancel').addEventListener('click', () => this.settleConfirm(false));
    document.getElementById('confirm-accept').addEventListener('click', () => this.settleConfirm(true));
    this.confirmDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.settleConfirm(false);
    });
  }

  parseLocation() {
    const raw = window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : '/reports';
    const [path, query = ''] = raw.split('?');
    const segments = path.split('/').filter(Boolean);
    return {
      routeId: segments[0] || 'reports',
      selectedType: segments[1] || '',
      params: new URLSearchParams(query)
    };
  }

  renderRoute({ focus = false } = {}) {
    const { routeId, selectedType, params } = this.parseLocation();
    const route = getRoute(routeId);
    if (this.currentView) this.currentView.destroy();
    this.currentView = null;
    this.root.replaceChildren();
    this.closeSearch();
    this.closeSidebar();
    this.currentRouteId = routeId;

    if (!route) {
      document.title = `Страница не найдена — ${PROJECT_NAME}`;
      renderNotFound(this.root);
      this.currentView = { destroy: () => this.root.replaceChildren() };
      this.updateNavigation();
      this.updateBreadcrumbs('Страница не найдена');
      return;
    }

    document.title = `${route.title} — ${PROJECT_NAME}`;
    writeStorage(LAST_ROUTE_KEY, routePath(route.id));
    this.updateNavigation();
    const selectedReport = routeId === 'reports' ? getReportDefinition(selectedType) : null;
    this.updateBreadcrumbs(route.title, selectedReport?.shortTitle);

    if (routeId === 'reports') {
      const view = new ReportsView({
        container: this.root,
        definitions: REPORT_DEFINITIONS,
        accessLevel: this.accessLevel,
        selectedType,
        draftId: params.get('draft') ?? '',
        draftStore: this.draftStore,
        favoriteStore: this.favoriteStore,
        sessionStore: this.sessionStore,
        onSelect: (type) => this.navigate(`#/reports/${type}`),
        onAccessRequired: (level) => this.requireAccess(level),
        onNotify: (message, type) => this.notify(message, type),
        onConfirm: (options) => this.confirm(options),
        onDraftSaved: () => this.updateDraftCount(),
        onDraftConsumed: () => {
          history.replaceState(null, '', `#/reports/${selectedType}`);
        }
      });
      view.render();
      this.currentView = view;
    } else if (routeId === 'drafts') {
      const view = new DraftsView({
        container: this.root,
        definitions: REPORT_DEFINITIONS,
        draftStore: this.draftStore,
        onOpen: (id) => this.openDraft(id),
        onNotify: (message, type) => this.notify(message, type),
        onConfirm: (options) => this.confirm(options),
        onChanged: () => this.updateDraftCount()
      });
      view.render();
      this.currentView = view;
    } else {
      renderStaticPage(routeId, this.root);
      this.currentView = { destroy: () => this.root.replaceChildren() };
    }

    if (focus) {
      this.main.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  updateNavigation() {
    document.querySelectorAll('[data-route]').forEach((link) => {
      if (link.dataset.route === this.currentRouteId) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  updateBreadcrumbs(current, reportTitle = '') {
    const list = document.getElementById('breadcrumbs-list');
    list.replaceChildren();
    const homeItem = element('li');
    const home = element('a', '', 'MSF-043');
    home.href = '#/reports';
    homeItem.append(home);
    const currentItem = element('li', '', current);
    if (reportTitle) currentItem.setAttribute('aria-current', 'location');
    else currentItem.setAttribute('aria-current', 'page');
    list.append(homeItem, currentItem);
    if (reportTitle) {
      const reportItem = element('li', '', reportTitle);
      reportItem.setAttribute('aria-current', 'page');
      list.append(reportItem);
    }
  }

  navigate(hash) {
    if (window.location.hash === hash) this.renderRoute({ focus: true });
    else window.location.hash = hash;
  }

  openDraft(id) {
    const draft = this.draftStore.get(id);
    if (!draft) {
      this.notify('Черновик не найден. Обновите список и проверьте локальное хранилище.', 'error');
      return;
    }
    this.navigate(`#/reports/${draft.reportType}?draft=${encodeURIComponent(id)}`);
  }

  updateDraftCount() {
    const count = document.getElementById('nav-count-drafts');
    if (count) count.textContent = String(this.draftStore.list().length);
  }

  updateAccessControl() {
    const level = getAccessLevel(this.accessLevel);
    document.getElementById('access-level-name').textContent = level.name;
    document.getElementById('access-description').textContent = level.description;
  }

  setAccessCodeError(message = '') {
    const input = document.getElementById('access-code-input');
    const error = document.getElementById('access-code-error');
    error.textContent = message;
    error.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  changeAccessLevel(levelId, { notify = true } = {}) {
    if (!ACCESS_LEVELS.some((level) => level.id === levelId)) {
      if (notify) this.notify('Выбран неизвестный уровень. Введите действительный игровой код доступа.', 'error');
      this.updateAccessControl();
      return;
    }
    this.accessLevel = levelId;
    writeStorage(ACCESS_KEY, levelId);
    this.updateAccessControl();
    const level = getAccessLevel(levelId);
    if (notify) this.notify(`Уровень оформления изменён на «${level.name}». Это игровая настройка, не подтверждение полномочий.`, 'info');
    if (this.currentRouteId === 'reports') this.renderRoute({ focus: false });
  }

  async applyAccessCode() {
    if (this.accessCodePending) return;
    this.accessCodePending = true;
    const input = document.getElementById('access-code-input');
    const submit = document.getElementById('access-code-submit');
    const reset = document.getElementById('access-code-reset');
    submit.disabled = true;
    reset.disabled = true;
    try {
      const { levelId, recognized } = await resolveAccessCode(input.value);
      if (!recognized) {
        this.changeAccessLevel('delta', { notify: false });
        const message = 'Код не распознан. Проверьте значение и регистр либо сбросьте уровень до Дельты.';
        this.setAccessCodeError(message);
        this.notify(message, 'error');
        return;
      }
      this.changeAccessLevel(levelId, { notify: false });
      input.value = '';
      this.setAccessCodeError('');
      const level = getAccessLevel(levelId);
      this.notify(`Игровой уровень «${level.name}» применён. Это не подтверждение реальных полномочий.`, 'success');
    } catch (error) {
      this.setAccessCodeError(error.message);
      this.notify(error.message, 'error');
    } finally {
      this.accessCodePending = false;
      submit.disabled = false;
      reset.disabled = false;
    }
  }

  resetAccessCode() {
    if (this.accessCodePending) return;
    const input = document.getElementById('access-code-input');
    input.value = '';
    this.setAccessCodeError('');
    this.changeAccessLevel('delta', { notify: false });
    this.notify('Уровень оформления сброшен до «Дельта». Введите другой игровой код для изменения уровня.', 'info');
    input.focus();
  }

  requireAccess(levelId) {
    const level = getAccessLevel(levelId);
    this.notify(`Для этой формы требуется уровень «${level.name}». Введите игровой код доступа в боковой панели.`, 'warning');
    this.openSidebar();
    document.getElementById('access-code-input').focus();
  }

  openSidebar() {
    document.body.classList.add('sidebar-open');
    document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'true');
    document.getElementById('sidebar-close').focus();
  }

  closeSidebar() {
    const wasOpen = document.body.classList.contains('sidebar-open');
    document.body.classList.remove('sidebar-open');
    document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'false');
    if (wasOpen && window.innerWidth <= 900) document.getElementById('sidebar-toggle').focus();
  }

  handleGlobalKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.closeSidebar();
      this.searchInput.focus();
      this.searchInput.select();
      return;
    }
    if (event.key === 'Escape') {
      if (this.confirmDialog.open) return;
      this.closeSearch();
      this.closeSidebar();
      return;
    }
    const target = event.target;
    const isTyping = target instanceof HTMLElement && (
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
    );
    if (event.key === '/' && !isTyping && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const draftFilter = document.getElementById('draft-filter');
      if (draftFilter) draftFilter.focus();
      else this.searchInput.focus();
    }
  }

  getSearchItems() {
    const query = this.searchInput.value.trim().toLocaleLowerCase('ru-RU');
    if (!query) return [];
    const matches = (text) => text.toLocaleLowerCase('ru-RU').includes(query);
    const items = [];

    for (const route of ROUTES) {
      if (matches(`${route.title} ${route.description}`)) {
        items.push({ kind: 'Раздел', title: route.title, subtitle: route.description, hash: routePath(route.id) });
      }
    }
    for (const report of REPORT_DEFINITIONS) {
      if (matches(`${report.title} ${report.code} ${report.description}`)) {
        items.push({
          kind: this.favoriteStore.has(report.id) ? 'Избранная форма' : 'Форма',
          title: report.title,
          subtitle: `${report.code} · ${getAccessLevel(report.minAccess).name}`,
          hash: `#/reports/${report.id}`
        });
      }
    }
    for (const draft of this.draftStore.list()) {
      if (matches(`${draft.title} ${JSON.stringify(draft.data)}`)) {
        const report = getReportDefinition(draft.reportType);
        items.push({
          kind: 'Черновик',
          title: draft.title,
          subtitle: `${report?.shortTitle ?? 'Форма'} · изменён ${formatStoredDate(draft.updatedAt)}`,
          hash: `#/reports/${draft.reportType}?draft=${encodeURIComponent(draft.id)}`
        });
      }
    }
    return items.slice(0, 9);
  }

  updateSearch() {
    this.searchItems = this.getSearchItems();
    this.searchActiveIndex = this.searchItems.length ? 0 : -1;
    this.suggestions.replaceChildren();
    const query = this.searchInput.value.trim();
    if (!query) {
      this.closeSearch();
      return;
    }

    if (!this.searchItems.length) {
      const empty = element('li', 'search-empty', 'Совпадений не найдено. Измените запрос или откройте руководство.');
      empty.setAttribute('role', 'status');
      this.suggestions.append(empty);
    } else {
      this.searchItems.forEach((item, index) => {
        const option = element('li', 'search-option');
        option.id = `search-option-${index}`;
        option.dataset.searchIndex = String(index);
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(index === this.searchActiveIndex));
        option.append(
          element('span', 'search-option-kind', item.kind),
          element('strong', '', item.title),
          element('span', 'search-option-subtitle', item.subtitle)
        );
        option.addEventListener('pointerdown', (event) => event.preventDefault());
        option.addEventListener('click', () => this.selectSearchItem(index));
        this.suggestions.append(option);
      });
    }
    this.suggestions.hidden = false;
    this.searchInput.setAttribute('aria-expanded', 'true');
    this.updateActiveSearchOption();
  }

  updateActiveSearchOption() {
    const options = this.suggestions.querySelectorAll('[role="option"]');
    options.forEach((option, index) => option.setAttribute('aria-selected', String(index === this.searchActiveIndex)));
    const active = options[this.searchActiveIndex];
    if (active) {
      this.searchInput.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else {
      this.searchInput.removeAttribute('aria-activedescendant');
    }
  }

  handleSearchKeydown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!this.searchItems.length) return;
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      this.searchActiveIndex = (this.searchActiveIndex + direction + this.searchItems.length) % this.searchItems.length;
      this.updateActiveSearchOption();
    } else if (event.key === 'Enter' && this.searchActiveIndex >= 0) {
      event.preventDefault();
      this.selectSearchItem(this.searchActiveIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeSearch();
    }
  }

  selectSearchItem(index) {
    const item = this.searchItems[index];
    if (!item) return;
    this.searchInput.value = '';
    this.closeSearch();
    this.navigate(item.hash);
  }

  closeSearch() {
    if (!this.suggestions) return;
    this.suggestions.hidden = true;
    this.searchInput.setAttribute('aria-expanded', 'false');
    this.searchInput.removeAttribute('aria-activedescendant');
    this.searchActiveIndex = -1;
  }

  confirm({ title, message, confirmLabel }) {
    if (this.confirmResolver) this.settleConfirm(false);
    const previouslyFocused = document.activeElement;
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-accept').textContent = confirmLabel;
    this.confirmDialog.showModal();
    document.body.classList.add('modal-open');
    document.getElementById('confirm-cancel').focus();
    return new Promise((resolve) => {
      this.confirmResolver = (result) => {
        resolve(result);
        if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
      };
    });
  }

  settleConfirm(result) {
    if (this.confirmDialog.open) this.confirmDialog.close();
    document.body.classList.remove('modal-open');
    const resolver = this.confirmResolver;
    this.confirmResolver = null;
    if (resolver) resolver(result);
  }

  notify(message, type = 'info') {
    const labels = { success: 'Готово', error: 'Ошибка', warning: 'Внимание', info: 'Сведения' };
    const toast = element('div', `toast toast-${type}`);
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const content = element('div', 'toast-content');
    content.append(element('strong', '', labels[type] ?? labels.info), element('p', '', message));
    const close = element('button', 'toast-close', 'Закрыть');
    close.type = 'button';
    close.setAttribute('aria-label', 'Закрыть уведомление');
    const remove = () => {
      window.clearTimeout(this.toastTimers.get(toast));
      this.toastTimers.delete(toast);
      toast.remove();
    };
    close.addEventListener('click', remove);
    toast.append(content, close);
    this.toastRegion.append(toast);
    const maximumToasts = window.innerWidth <= 640 ? 2 : 4;
    while (this.toastRegion.children.length > maximumToasts) this.toastRegion.firstElementChild.remove();
    const timer = window.setTimeout(remove, type === 'error' ? 8000 : 5500);
    this.toastTimers.set(toast, timer);
  }

  updateConnectionStatus(notify = false) {
    const online = navigator.onLine;
    const status = document.getElementById('connection-status');
    status.textContent = online ? 'Локальный режим' : 'Офлайн-режим';
    status.dataset.online = String(online);
    if (notify) {
      this.notify(online
        ? 'Сетевое соединение восстановлено. Приложение продолжает обрабатывать данные локально.'
        : 'Сетевое соединение недоступно. Открытые формы остаются доступны; офлайн-загрузка зависит от заполненного кэша.', 'info');
    }
  }

  async registerServiceWorker() {
    const status = document.getElementById('offline-status');
    if (!('serviceWorker' in navigator) || !window.isSecureContext) {
      status.textContent = 'Офлайн-кэш недоступен в этом контексте';
      return;
    }
    try {
      await navigator.serviceWorker.register('./service-worker.js', { scope: './' });
      await navigator.serviceWorker.ready;
      status.textContent = 'Офлайн-кэш готов';
      status.dataset.ready = 'true';
    } catch {
      status.textContent = 'Офлайн-кэш не зарегистрирован';
      this.notify('Не удалось зарегистрировать офлайн-кэш. Проверьте HTTPS или localhost и разрешите Service Worker в браузере.', 'warning');
    }
  }
}

try {
  const app = new App();
  app.init();
} catch (error) {
  console.error('Ошибка инициализации приложения:', error);
  const root = document.getElementById('view-root');
  if (root) {
    root.replaceChildren();
    const title = element('h1', '', 'Не удалось запустить приложение');
    const message = element('p', '', 'Проверьте, что страница открыта через локальный веб-сервер, и обновите страницу. Если ошибка повторяется, сообщите о ней в Issues репозитория.');
    root.append(title, message);
  }
}
