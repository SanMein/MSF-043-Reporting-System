import { canAccessReport, getAccessLevel } from '../../data/project.js';
import { createEmptyReportData, getAllFields } from '../../data/reports.js';
import { ReportForm } from '../report-form.js';
import { debounce, element } from '../utils.js';
import { contentPanel, gameNotice, internalLink, pageHeader, paragraph } from './view-utils.js';

export class ReportsView {
  constructor({
    container,
    definitions,
    accessLevel,
    selectedType,
    draftId,
    draftStore,
    favoriteStore,
    sessionStore,
    onSelect,
    onAccessRequired,
    onNotify,
    onConfirm,
    onDraftSaved,
    onDraftConsumed
  }) {
    this.container = container;
    this.definitions = definitions;
    this.accessLevel = accessLevel;
    this.selectedType = selectedType;
    this.draftId = draftId;
    this.draftStore = draftStore;
    this.favoriteStore = favoriteStore;
    this.sessionStore = sessionStore;
    this.onSelect = onSelect;
    this.onAccessRequired = onAccessRequired;
    this.onNotify = onNotify;
    this.onConfirm = onConfirm;
    this.onDraftSaved = onDraftSaved;
    this.onDraftConsumed = onDraftConsumed;
    this.showFavoritesOnly = false;
    this.suppressRestoreNotice = false;
    this.form = null;
  }

  render() {
    this.container.replaceChildren();
    this.container.append(pageHeader(
      'Рабочая область',
      'Оформление игровых рапортов',
      'Выберите форму, заполните обязательные поля и выгрузите текст. По умолчанию данные обрабатываются в браузере; внешняя отправка происходит только после вашего подтверждения.'
    ));
    this.container.append(gameNotice());
    this.container.append(this.renderCatalog());

    const definition = this.definitions.find((report) => report.id === this.selectedType);
    if (!definition) {
      const empty = contentPanel('', 'empty-state');
      empty.append(
        element('h2', '', this.selectedType ? 'Форма не найдена' : 'Форма не выбрана'),
        paragraph(this.selectedType
          ? 'Проверьте адрес раздела и выберите документ из списка выше.'
          : 'Выберите один из пяти документов. После выбора здесь появятся поля и предварительный просмотр.'),
        internalLink('#/guide', 'Открыть руководство', 'secondary-button button-link')
      );
      this.container.append(empty);
      return;
    }

    if (!canAccessReport(this.accessLevel, definition.minAccess)) {
      const required = getAccessLevel(definition.minAccess);
      const locked = contentPanel('', 'empty-state');
      locked.append(
        element('h2', '', 'Уровень оформления не позволяет открыть форму'),
        paragraph(`Для документа «${definition.shortTitle}» требуется уровень «${required.name}». Измените уровень в боковой панели или выберите другую форму.`),
        element('p', 'muted-text', 'Уровень оформления используется только внутри игры и не является защитой данных.')
      );
      this.container.append(locked);
      return;
    }

    const editorRoot = element('div', 'report-editor');
    editorRoot.id = 'report-editor';
    this.container.append(editorRoot);
    this.mountForm(editorRoot, definition);
  }

  renderCatalog() {
    const panel = contentPanel('', 'report-catalog');
    const header = element('div', 'section-heading-row');
    const titleGroup = element('div', 'catalog-title-group');
    titleGroup.append(
      element('h2', '', 'Выберите тип документа'),
      paragraph('Все документы относятся к вымышленному игровому сценарию.', 'section-description')
    );
    const headerActions = element('div', 'catalog-actions');
    const favorites = this.favoriteStore.list().filter((id) => this.definitions.some((report) => report.id === id));
    const filter = element('button', 'secondary-button favorites-filter', `Избранное: ${favorites.length}`);
    filter.type = 'button';
    filter.id = 'favorites-filter';
    filter.dataset.favoritesFilter = 'true';
    filter.setAttribute('aria-pressed', String(this.showFavoritesOnly));
    filter.addEventListener('click', () => {
      this.showFavoritesOnly = !this.showFavoritesOnly;
      this.rerender('#favorites-filter');
    });
    const visibleReports = this.showFavoritesOnly
      ? this.definitions.filter((report) => favorites.includes(report.id))
      : this.definitions;
    const count = element('span', 'counter-badge', this.showFavoritesOnly
      ? `${visibleReports.length} из ${this.definitions.length}`
      : `${this.definitions.length} форм`);
    headerActions.append(filter, count);
    header.append(titleGroup, headerActions);

    const grid = element('div', 'report-type-grid');
    for (const report of visibleReports) grid.append(this.renderReportCard(report));
    panel.append(header);
    if (visibleReports.length) {
      panel.append(grid);
    } else {
      const empty = element('div', 'empty-state compact-empty');
      const reset = element('button', 'secondary-button', 'Показать все формы');
      reset.type = 'button';
      reset.addEventListener('click', () => {
        this.showFavoritesOnly = false;
        this.rerender('#favorites-filter');
      });
      empty.append(
        element('h3', '', 'Избранных форм пока нет'),
        paragraph('Нажмите «☆» на карточке, чтобы сохранить форму в этом списке.'),
        reset
      );
      panel.append(empty);
    }
    return panel;
  }

  renderReportCard(report) {
    const allowed = canAccessReport(this.accessLevel, report.minAccess);
    const selected = report.id === this.selectedType;
    const favorite = this.favoriteStore.has(report.id);
    const item = element('div', 'report-type-item');
    const button = element('button', `report-type-card${selected ? ' is-selected' : ''}${allowed ? '' : ' is-locked'}`);
    button.type = 'button';
    button.dataset.reportId = report.id;
    button.dataset.qa = 'report-type-card';
    button.setAttribute('aria-pressed', String(selected));
    if (!allowed) button.setAttribute('aria-disabled', 'true');

    const top = element('span', 'report-card-top');
    top.append(
      element('span', 'report-code', report.code),
      element('span', `report-state${allowed ? '' : ' is-locked'}`, allowed ? (selected ? 'Выбрано' : 'Доступно') : 'Ограничен')
    );
    const title = element('span', 'report-type-title', report.shortTitle);
    const description = element('span', 'report-type-description', report.description);
    const footer = element('span', 'report-card-footer');
    footer.append(
      element('span', '', `Уровень: ${getAccessLevel(report.minAccess).name}`),
      element('span', 'report-open-label', allowed ? 'Открыть форму' : 'Изменить уровень')
    );
    button.append(top, title, description, footer);
    button.addEventListener('click', () => {
      if (!allowed) {
        this.onAccessRequired(report.minAccess);
        return;
      }
      this.onSelect(report.id);
    });

    const favoriteButton = element('button', 'favorite-button secondary-button');
    favoriteButton.type = 'button';
    favoriteButton.dataset.favoriteId = report.id;
    this.updateFavoriteButton(favoriteButton, report, favorite);
    favoriteButton.addEventListener('click', () => {
      try {
        const active = this.favoriteStore.toggle(report.id);
        this.onNotify(`Форма «${report.shortTitle}» ${active ? 'добавлена в избранное' : 'удалена из избранного'}.`, 'success');
        if (this.showFavoritesOnly) {
          this.rerender('#favorites-filter');
        } else {
          this.updateFavoriteButton(favoriteButton, report, active);
          this.updateFavoriteSummary();
        }
      } catch (error) {
        this.onNotify(error.message, 'error');
      }
    });
    item.append(button, favoriteButton);
    return item;
  }

  updateFavoriteButton(button, report, active) {
    const label = `${active ? 'Убрать' : 'Добавить'} форму «${report.shortTitle}» ${active ? 'из избранного' : 'в избранное'}`;
    button.textContent = active ? '★' : '☆';
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  updateFavoriteSummary() {
    const favorites = this.favoriteStore.list().filter((id) => this.definitions.some((report) => report.id === id));
    const filter = this.container.querySelector('#favorites-filter');
    if (filter) filter.textContent = `Избранное: ${favorites.length}`;
  }

  rerender(focusSelector) {
    this.suppressRestoreNotice = true;
    this.destroy();
    this.render();
    this.suppressRestoreNotice = false;
    this.container.querySelector(focusSelector)?.focus();
  }

  mountForm(container, definition) {
    let initialData;
    let restorationMessage = '';

    if (this.draftId) {
      const draft = this.draftStore.get(this.draftId);
      if (draft?.reportType === definition.id) {
        initialData = draft.data;
        restorationMessage = `Загружен черновик «${draft.title}». Изменения сохранятся во временном состоянии до повторного нажатия «Сохранить черновик».`;
      } else {
        this.onNotify('Черновик не найден или относится к другой форме. Открыта новая форма.', 'error');
      }
      this.onDraftConsumed();
    }

    if (!initialData) {
      const session = this.sessionStore.get(definition);
      if (session) {
        initialData = session.data;
        restorationMessage = 'Восстановлено временное состояние формы на этом устройстве.';
      }
    }

    if (restorationMessage && !this.suppressRestoreNotice) {
      const notice = element('div', 'restore-notice');
      notice.setAttribute('role', 'status');
      notice.append(element('strong', '', 'Восстановление данных'), paragraph(restorationMessage));
      container.append(notice);
    }

    const formContainer = element('div');
    container.append(formContainer);
    this.activeDefinition = definition;
    this.persistSession = debounce((data) => this.persistNow(data), 250);
    this.form = new ReportForm({
      container: formContainer,
      definition,
      initialData,
      onChange: (data) => this.persistSession(data),
      onSave: (data) => this.saveDraft(data),
      onNotify: this.onNotify,
      onConfirm: this.onConfirm,
      onReset: () => this.sessionStore.clear(definition.id)
    });
  }

  persistNow(data) {
    if (!this.activeDefinition || !data) return;
    const empty = createEmptyReportData(this.activeDefinition);
    const hasData = getAllFields(this.activeDefinition).some((field) => (
      JSON.stringify(data[field.id]) !== JSON.stringify(empty[field.id])
    ));
    if (hasData) this.sessionStore.set(this.activeDefinition, data);
    else this.sessionStore.clear(this.activeDefinition.id);
  }

  saveDraft(data) {
    try {
      const draft = this.draftStore.save(this.activeDefinition, data);
      this.onDraftSaved(draft);
      this.onNotify(`Черновик «${draft.title}» сохранён в этом браузере.`, 'success');
    } catch (error) {
      this.onNotify(error.message, 'error');
    }
  }

  destroy() {
    if (this.persistSession) this.persistSession.cancel();
    if (this.form && this.activeDefinition) {
      this.persistNow(this.form.getData());
      this.form.destroy();
    }
    this.form = null;
    this.container.replaceChildren();
  }
}
