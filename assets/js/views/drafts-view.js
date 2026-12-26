import { PROJECT_VERSION } from '../../data/project.js';
import { createReportText, validateReport } from '../report-engine.js';
import { downloadText, element, formatStoredDate, getMoscowTimestamp, pluralize, safeFilename } from '../utils.js';
import { contentPanel, internalLink, pageHeader, paragraph } from './view-utils.js';

export class DraftsView {
  constructor({ container, definitions, draftStore, onOpen, onNotify, onConfirm, onChanged }) {
    this.container = container;
    this.definitions = definitions;
    this.draftStore = draftStore;
    this.onOpen = onOpen;
    this.onNotify = onNotify;
    this.onConfirm = onConfirm;
    this.onChanged = onChanged;
    this.query = '';
    this.type = 'all';
  }

  render() {
    this.container.replaceChildren();
    this.container.append(pageHeader(
      'Рабочая область',
      'Локальные черновики',
      'Сохранённые формы доступны только в этом браузере. Выгрузите необходимые документы перед очисткой данных сайта.'
    ));

    const panel = contentPanel('', 'drafts-panel');
    const toolbar = element('div', 'draft-toolbar');
    const searchGroup = element('div', 'form-group draft-search-group');
    const searchLabel = element('label', 'field-label', 'Поиск по черновикам');
    searchLabel.htmlFor = 'draft-filter';
    this.searchInput = element('input', 'form-input');
    this.searchInput.id = 'draft-filter';
    this.searchInput.type = 'search';
    this.searchInput.placeholder = 'Название, позывной или текст';
    this.searchInput.autocomplete = 'off';
    searchGroup.append(searchLabel, this.searchInput);

    const typeGroup = element('div', 'form-group draft-type-group');
    const typeLabel = element('label', 'field-label', 'Тип документа');
    typeLabel.htmlFor = 'draft-type-filter';
    this.typeSelect = element('select', 'form-select');
    this.typeSelect.id = 'draft-type-filter';
    const all = element('option', '', 'Все документы');
    all.value = 'all';
    this.typeSelect.append(all);
    for (const definition of this.definitions) {
      const option = element('option', '', definition.shortTitle);
      option.value = definition.id;
      this.typeSelect.append(option);
    }
    typeGroup.append(typeLabel, this.typeSelect);
    this.exportButton = element('button', 'secondary-button draft-export', 'Выгрузить JSON');
    this.exportButton.type = 'button';
    this.exportButton.title = 'Резервная копия локальных черновиков без шифрования';
    toolbar.append(searchGroup, typeGroup, this.exportButton);

    this.countNode = element('p', 'draft-count');
    this.countNode.setAttribute('aria-live', 'polite');
    this.listRoot = element('div', 'draft-list');
    panel.append(toolbar, this.countNode, this.listRoot);
    this.container.append(panel);

    const note = contentPanel('Резервное копирование');
    note.append(paragraph('JSON содержит незашифрованные данные всех черновиков. Храните выгруженный файл в доступном только вам месте. Markdown выгружается отдельно для каждого заполненного рапорта.'));
    this.container.append(note);

    this.searchInput.addEventListener('input', () => {
      this.query = this.searchInput.value.trim().toLocaleLowerCase('ru-RU');
      this.renderList();
    });
    this.typeSelect.addEventListener('change', () => {
      this.type = this.typeSelect.value;
      this.renderList();
    });
    this.exportButton.addEventListener('click', () => this.exportJson());
    this.listRoot.addEventListener('click', (event) => void this.handleClick(event));
    this.renderList();
  }

  filteredDrafts() {
    return this.draftStore.list().filter((draft) => {
      if (this.type !== 'all' && draft.reportType !== this.type) return false;
      if (!this.query) return true;
      const definition = this.definitions.find((report) => report.id === draft.reportType);
      const searchable = `${draft.title} ${definition?.code ?? ''} ${definition?.shortTitle ?? ''} ${JSON.stringify(draft.data)}`
        .toLocaleLowerCase('ru-RU');
      return searchable.includes(this.query);
    });
  }

  renderList() {
    const drafts = this.filteredDrafts();
    const total = this.draftStore.list().length;
    this.countNode.textContent = this.query || this.type !== 'all'
      ? `Найдено ${drafts.length} из ${total}`
      : `${total} ${pluralize(total, ['черновик', 'черновика', 'черновиков'])}`;
    this.exportButton.disabled = total === 0;
    this.listRoot.replaceChildren();

    if (!drafts.length) {
      const empty = element('div', 'empty-state compact-empty');
      const filtered = Boolean(this.query || this.type !== 'all');
      empty.append(
        element('h2', '', filtered ? 'Совпадений не найдено' : 'Черновиков пока нет'),
        paragraph(filtered
          ? 'Измените запрос или сбросьте фильтры, чтобы увидеть сохранённые формы.'
          : 'Откройте рапорт и нажмите «Сохранить черновик». Сохранение возможно до завершения формы.')
      );
      if (filtered) {
        const reset = element('button', 'secondary-button', 'Сбросить фильтры');
        reset.type = 'button';
        reset.dataset.draftAction = 'reset-filters';
        empty.append(reset);
      } else {
        empty.append(internalLink('#/reports', 'Создать рапорт', 'primary-button button-link'));
      }
      this.listRoot.append(empty);
      return;
    }

    for (const draft of drafts) this.listRoot.append(this.renderDraft(draft));
  }

  renderDraft(draft) {
    const definition = this.definitions.find((report) => report.id === draft.reportType);
    const article = element('article', 'draft-card');
    article.dataset.draftId = draft.id;
    const main = element('div', 'draft-card-main');
    const top = element('div', 'draft-card-top');
    top.append(
      element('span', 'report-code', definition?.code ?? 'Неизвестная форма'),
      element('span', 'draft-date', formatStoredDate(draft.updatedAt))
    );
    const title = element('h2', '', draft.title || definition?.shortTitle || 'Черновик');
    const type = element('p', 'draft-type', definition?.title ?? 'Справочник формы отсутствует');
    main.append(top, title, type);

    const actions = element('div', 'draft-actions');
    actions.append(
      this.actionButton('open', draft.id, 'Открыть', 'primary-button'),
      this.actionButton('download', draft.id, 'Скачать Markdown', 'secondary-button'),
      this.actionButton('delete', draft.id, 'Удалить', 'danger-button')
    );
    article.append(main, actions);
    return article;
  }

  actionButton(action, id, label, className) {
    const button = element('button', className, label);
    button.type = 'button';
    button.dataset.draftAction = action;
    button.dataset.draftId = id;
    return button;
  }

  async handleClick(event) {
    const button = event.target.closest('[data-draft-action]');
    if (!button) return;
    const { draftAction: action, draftId } = button.dataset;
    if (action === 'reset-filters') {
      this.query = '';
      this.type = 'all';
      this.searchInput.value = '';
      this.typeSelect.value = 'all';
      this.renderList();
      this.searchInput.focus();
      return;
    }
    if (action === 'open') {
      this.onOpen(draftId);
      return;
    }

    const draft = this.draftStore.get(draftId);
    const definition = this.definitions.find((report) => report.id === draft?.reportType);
    if (!draft || !definition) {
      this.onNotify('Черновик недоступен. Обновите список и проверьте локальное хранилище.', 'error');
      this.renderList();
      return;
    }

    if (action === 'download') {
      const errors = validateReport(definition, draft.data);
      if (errors.length) {
        this.onNotify('Черновик содержит незаполненные или неверные поля. Откройте его и исправьте ошибки перед выгрузкой.', 'error');
        return;
      }
      const text = createReportText(definition, draft.data);
      downloadText(`${definition.code.toLowerCase()}-${safeFilename(draft.data.applicantCallsign || 'raport')}.md`, text);
      this.onNotify('Файл Markdown подготовлен. Проверьте папку загрузок браузера.', 'success');
      return;
    }

    if (action === 'delete') {
      const confirmed = await this.onConfirm({
        title: 'Удалить черновик?',
        message: `Черновик «${draft.title}» будет удалён из этого браузера. Действие нельзя отменить.`,
        confirmLabel: 'Удалить черновик'
      });
      if (!confirmed) return;
      try {
        this.draftStore.remove(draftId);
        this.onChanged();
        this.renderList();
        this.onNotify('Черновик удалён из локального хранилища.', 'success');
      } catch (error) {
        this.onNotify(error.message, 'error');
      }
    }
  }

  exportJson() {
    const drafts = this.draftStore.list();
    if (!drafts.length) {
      this.onNotify('Нет черновиков для выгрузки. Сначала сохраните хотя бы одну форму.', 'warning');
      return;
    }
    const payload = {
      project: 'MSF-043 Reporting System',
      version: PROJECT_VERSION,
      exportedAt: new Date().toISOString(),
      drafts
    };
    const date = getMoscowTimestamp().inputDate;
    downloadText(`msf043-drafts-${date}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    this.onNotify('Резервная копия JSON подготовлена. Файл не зашифрован.', 'success');
  }

  destroy() {
    this.container.replaceChildren();
  }
}
