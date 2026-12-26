import { createEmptyReportData, getAllFields, resolveFieldOptions } from '../data/reports.js';
import {
  createReportText,
  getCompletion,
  isFieldVisible,
  sanitizeReportData,
  validateField,
  validateReport
} from './report-engine.js';
import { copyText, downloadText, element, pluralize, safeFilename } from './utils.js';
import { parseDiscordWebhookUrl, sendDiscordWebhook, splitWebhookMessage } from './webhook.js';

export class ReportForm {
  constructor({
    container,
    definition,
    initialData,
    now = () => new Date(),
    onChange = () => {},
    onSave = () => {},
    onNotify = () => {},
    onConfirm = async () => false,
    onReset = () => {}
  }) {
    this.container = container;
    this.definition = definition;
    this.data = sanitizeReportData(definition, initialData);
    this.now = now;
    this.onChange = onChange;
    this.onSave = onSave;
    this.onNotify = onNotify;
    this.onConfirm = onConfirm;
    this.onReset = onReset;
    this.controls = new Map();
    this.wrappers = new Map();
    this.errorNodes = new Map();
    this.errors = [];
    this.abortController = new AbortController();
    this.render();
  }

  render() {
    this.container.replaceChildren();
    const layout = element('div', 'editor-layout');
    const formPanel = element('section', 'panel form-panel');
    formPanel.setAttribute('aria-labelledby', 'form-panel-title');

    const toolbar = element('div', 'editor-toolbar');
    const titleGroup = element('div', 'editor-title-group');
    const title = element('h2', '', 'Параметры рапорта');
    title.id = 'form-panel-title';
    const code = element('span', 'form-code', this.definition.code);
    titleGroup.append(title, code);
    const toolbarActions = element('div', 'button-row');
    toolbarActions.append(
      this.actionButton('example', 'Заполнить примером', 'secondary-button'),
      this.actionButton('reset', 'Очистить форму', 'secondary-button')
    );
    toolbar.append(titleGroup, toolbarActions);

    this.progressLabel = element('p', 'progress-label');
    this.progress = element('progress', 'form-progress');
    this.progress.max = 100;
    this.progress.setAttribute('aria-label', 'Заполнение обязательных полей');
    const progressWrap = element('div', 'progress-wrap');
    progressWrap.append(this.progressLabel, this.progress);

    this.errorSummary = element('div', 'form-error-summary');
    this.errorSummary.hidden = true;
    this.errorSummary.tabIndex = -1;
    this.errorSummary.setAttribute('role', 'alert');

    this.form = element('form', 'report-form');
    this.form.id = 'report-form';
    this.form.noValidate = true;
    const requiredNote = element('p', 'required-note', '* Поля, обязательные для копирования, выгрузки и отправки');
    this.form.append(requiredNote);

    for (const section of this.definition.sections) {
      const fieldset = element('fieldset', 'form-section');
      const legend = element('legend', '', section.title);
      const fieldsWrap = element('div', 'form-section-fields');
      for (const field of section.fields) fieldsWrap.append(this.renderField(field));
      fieldset.append(legend, fieldsWrap);
      this.form.append(fieldset);
    }

    const formActions = element('div', 'form-actions');
    const validateButton = this.actionButton('validate', 'Проверить рапорт', 'secondary-button');
    validateButton.type = 'submit';
    const saveButton = this.actionButton('save', 'Сохранить черновик', 'primary-button');
    saveButton.type = 'button';
    formActions.append(validateButton, saveButton);
    this.form.append(formActions);
    formPanel.append(toolbar, progressWrap, this.errorSummary, this.form);

    const previewPanel = element('section', 'panel preview-panel');
    previewPanel.setAttribute('aria-labelledby', 'preview-title');
    const previewHeader = element('div', 'preview-header');
    const previewTitleGroup = element('div', 'editor-title-group');
    const previewTitle = element('h2', '', 'Предварительный просмотр');
    previewTitle.id = 'preview-title';
    const previewHint = element('span', 'form-code', 'Обновляется при вводе');
    previewTitleGroup.append(previewTitle, previewHint);
    previewHeader.append(previewTitleGroup);

    this.preview = element('pre', 'report-preview');
    this.preview.id = 'report-preview';
    this.preview.tabIndex = 0;
    this.preview.setAttribute('aria-label', 'Текст подготовленного рапорта');
    const previewNote = element('p', 'preview-note', 'Без явной отправки текст остаётся на этом устройстве. Перед публикацией проверьте содержимое и ограничения сервиса.');
    const previewActions = element('div', 'preview-actions');
    previewActions.append(
      this.actionButton('copy', 'Скопировать текст', 'primary-button'),
      this.actionButton('download', 'Скачать Markdown', 'secondary-button')
    );

    this.webhookForm = element('form', 'webhook-form');
    this.webhookForm.id = 'webhook-form';
    this.webhookForm.noValidate = true;
    const webhookTitle = element('h3', '', 'Отправка через webhook');
    const webhookLabel = element('label', 'field-label', 'HTTPS-адрес webhook Discord');
    webhookLabel.htmlFor = 'webhook-url';
    this.webhookInput = element('input', 'form-input');
    this.webhookInput.id = 'webhook-url';
    this.webhookInput.type = 'password';
    this.webhookInput.maxLength = 512;
    this.webhookInput.autocomplete = 'off';
    this.webhookInput.spellcheck = false;
    this.webhookInput.placeholder = 'Вставьте адрес из настроек канала';
    this.webhookInput.setAttribute('aria-describedby', 'webhook-help webhook-error');
    this.webhookSubmit = element('button', 'primary-button', 'Отправить в Discord');
    this.webhookSubmit.id = 'webhook-submit';
    this.webhookSubmit.type = 'submit';
    const webhookRow = element('div', 'webhook-form-row');
    webhookRow.append(this.webhookInput, this.webhookSubmit);
    const webhookHelp = element('p', 'field-help', 'Адрес не сохраняется. Отправка выполняется только после отдельного подтверждения.');
    webhookHelp.id = 'webhook-help';
    this.webhookError = element('p', 'field-error');
    this.webhookError.id = 'webhook-error';
    this.webhookError.setAttribute('role', 'alert');
    this.webhookError.hidden = true;
    this.webhookForm.append(webhookTitle, webhookLabel, webhookRow, webhookHelp, this.webhookError);

    previewPanel.append(previewHeader, this.preview, previewNote, previewActions, this.webhookForm);
    layout.append(formPanel, previewPanel);
    this.container.append(layout);

    this.bindEvents();
    this.updateDynamicOptions();
    this.syncControls();
    this.updateVisibility();
    this.updateOutput();
  }

  actionButton(action, label, className) {
    const button = element('button', className, label);
    button.type = 'button';
    button.dataset.action = action;
    return button;
  }

  renderField(field) {
    const wrapper = element('div', `form-group${['textarea', 'checkboxes'].includes(field.type) ? ' field-wide' : ''}`);
    wrapper.dataset.fieldWrapper = field.id;
    this.wrappers.set(field.id, wrapper);

    const inputId = `report-${this.definition.id}-${field.id}`;
    const helpId = `${inputId}-help`;
    const errorId = `${inputId}-error`;
    let labelNode;

    if (field.type === 'checkboxes') {
      labelNode = element('span', 'field-label', field.label);
      labelNode.id = `${inputId}-label`;
      wrapper.setAttribute('role', 'group');
      wrapper.setAttribute('aria-labelledby', labelNode.id);
    } else {
      labelNode = element('label', 'field-label');
      labelNode.htmlFor = inputId;
      labelNode.append(document.createTextNode(field.label));
    }
    if (field.required) {
      const required = element('span', 'required-mark', ' *');
      required.setAttribute('aria-hidden', 'true');
      labelNode.append(required);
      const accessible = element('span', 'visually-hidden', ' (обязательное поле)');
      labelNode.append(accessible);
    }
    wrapper.append(labelNode);

    const describedBy = [];
    if (field.help) describedBy.push(helpId);
    describedBy.push(errorId);

    if (field.type === 'checkboxes') {
      const group = element('div', 'checkbox-group');
      const controls = [];
      for (const option of field.options ?? []) {
        const label = element('label', 'checkbox-label');
        const input = element('input');
        input.type = 'checkbox';
        input.value = option.value;
        input.dataset.fieldInput = field.id;
        input.dataset.checkboxValue = option.value;
        input.checked = Array.isArray(this.data[field.id]) && this.data[field.id].includes(option.value);
        input.setAttribute('aria-describedby', describedBy.join(' '));
        label.append(input, document.createTextNode(option.label));
        group.append(label);
        controls.push(input);
      }
      this.controls.set(field.id, controls);
      wrapper.append(group);
    } else {
      let input;
      if (field.type === 'textarea') {
        input = element('textarea', 'form-textarea');
        input.rows = field.rows ?? 3;
      } else if (field.type === 'select') {
        input = element('select', 'form-select');
      } else {
        input = element('input', 'form-input');
        input.type = field.type;
      }
      input.id = inputId;
      input.name = field.id;
      input.dataset.fieldInput = field.id;
      input.required = Boolean(field.required);
      input.setAttribute('aria-describedby', describedBy.join(' '));
      input.autocomplete = field.autocomplete ?? 'off';
      if (field.autocapitalize) input.setAttribute('autocapitalize', field.autocapitalize);
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.maxLength) input.maxLength = field.maxLength;
      if (field.minLength) input.minLength = field.minLength;
      if (field.min !== undefined) input.min = String(field.min);
      if (field.max !== undefined) input.max = String(field.max);
      if (field.step !== undefined) input.step = String(field.step);
      if (field.type === 'select') this.fillSelect(input, field);
      else input.value = this.data[field.id] ?? '';
      this.controls.set(field.id, input);
      wrapper.append(input);
    }

    if (field.help) {
      const help = element('p', 'field-help', field.help);
      help.id = helpId;
      wrapper.append(help);
    }
    const error = element('p', 'field-error');
    error.id = errorId;
    error.hidden = true;
    this.errorNodes.set(field.id, error);
    wrapper.append(error);
    return wrapper;
  }

  fillSelect(select, field) {
    select.replaceChildren();
    const placeholder = element('option', '', field.required ? 'Выберите значение' : 'Не указано');
    placeholder.value = '';
    select.append(placeholder);
    for (const option of resolveFieldOptions(field, this.data)) {
      const node = element('option', '', option.label);
      node.value = option.value;
      select.append(node);
    }
    select.value = this.data[field.id] ?? '';
    if (select.value !== (this.data[field.id] ?? '')) {
      this.data[field.id] = '';
      select.value = '';
    }
  }

  bindEvents() {
    const { signal } = this.abortController;
    this.form.addEventListener('input', (event) => this.handleFieldEvent(event.target), { signal });
    this.form.addEventListener('change', (event) => this.handleFieldEvent(event.target), { signal });
    this.form.addEventListener('focusout', (event) => {
      const fieldId = event.target.dataset?.fieldInput;
      if (!fieldId || event.target.type === 'checkbox') return;
      const field = getAllFields(this.definition).find((item) => item.id === fieldId);
      if (!field) return;
      const message = validateField(this.definition, field, this.data, { now: this.now() });
      if (message || this.errors.some((error) => error.fieldId === fieldId)) {
        this.setFieldError(fieldId, message);
      }
    }, { signal });
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const errors = this.validate();
      if (errors.length) {
        this.focusErrorSummary();
        this.onNotify('Форма содержит ошибки. Исправьте выделенные поля перед продолжением.', 'error');
      } else {
        this.onNotify('Форма заполнена. Можно скопировать текст, скачать файл или настроить отправку webhook.', 'success');
      }
    }, { signal });
    this.form.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.form.requestSubmit();
      }
    }, { signal });
    this.container.addEventListener('click', (event) => this.handleClick(event), { signal });
    this.webhookForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.sendWebhook();
    }, { signal });
    this.webhookInput.addEventListener('input', () => this.setWebhookError(''), { signal });
  }

  handleFieldEvent(target) {
    const fieldId = target.dataset?.fieldInput;
    if (!fieldId) return;
    const field = getAllFields(this.definition).find((item) => item.id === fieldId);
    if (!field) return;

    if (field.type === 'checkboxes') {
      this.data[fieldId] = (this.controls.get(fieldId) ?? [])
        .filter((input) => input.checked)
        .map((input) => input.value);
    } else if (field.type === 'number') {
      this.data[fieldId] = target.value === '' ? '' : Number(target.value);
    } else {
      let nextValue = target.value;
      if (field.pattern && fieldId.toLowerCase().includes('code')) {
        nextValue = nextValue.toUpperCase();
        target.value = nextValue;
      }
      this.data[fieldId] = nextValue;
    }

    if (this.errors.some((error) => error.fieldId === fieldId)) {
      const message = validateField(this.definition, field, this.data, { now: this.now() });
      this.setFieldError(fieldId, message);
    }
    this.scheduleUpdate();
  }

  scheduleUpdate() {
    if (this.updateFrame) cancelAnimationFrame(this.updateFrame);
    this.updateFrame = requestAnimationFrame(() => {
      this.updateDynamicOptions();
      this.updateVisibility();
      if (!this.errorSummary.hidden) this.validate();
      this.updateOutput();
    });
  }

  updateDynamicOptions() {
    for (const field of getAllFields(this.definition)) {
      if (!field.optionsBy) continue;
      const select = this.controls.get(field.id);
      if (!(select instanceof HTMLSelectElement)) continue;
      const previous = this.data[field.id];
      this.fillSelect(select, field);
      if (previous !== this.data[field.id] && previous) {
        this.setFieldError(field.id, '');
      }
    }
  }

  updateVisibility() {
    for (const field of getAllFields(this.definition)) {
      const visible = isFieldVisible(field, this.data);
      const wrapper = this.wrappers.get(field.id);
      if (wrapper) wrapper.hidden = !visible;
      if (!visible) this.setFieldError(field.id, '');
    }
  }

  syncControls() {
    for (const field of getAllFields(this.definition)) {
      const control = this.controls.get(field.id);
      if (Array.isArray(control)) {
        for (const input of control) {
          input.checked = Array.isArray(this.data[field.id]) && this.data[field.id].includes(input.value);
        }
      } else if (control) {
        control.value = this.data[field.id] ?? '';
      }
    }
  }

  updateOutput() {
    this.preview.textContent = createReportText(this.definition, this.data, { now: this.now() });
    const completion = getCompletion(this.definition, this.data);
    this.progress.value = completion.percent;
    this.progressLabel.textContent = `Заполнено ${completion.completed} из ${completion.total} обязательных полей`;
    this.onChange(this.getData());
  }

  setFieldError(fieldId, message) {
    const errorNode = this.errorNodes.get(fieldId);
    if (errorNode) {
      errorNode.textContent = message;
      errorNode.hidden = !message;
    }
    const control = this.controls.get(fieldId);
    const controls = Array.isArray(control) ? control : [control];
    for (const input of controls) {
      if (!input) continue;
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    this.errors = this.errors.filter((error) => error.fieldId !== fieldId);
    if (message) this.errors.push({ fieldId, message });
  }

  renderErrorSummary() {
    this.errorSummary.replaceChildren();
    if (!this.errors.length) {
      this.errorSummary.hidden = true;
      return;
    }
    const title = element('h3', '', `Форма содержит ${this.errors.length} ${pluralize(this.errors.length, ['ошибку', 'ошибки', 'ошибок'])}`);
    const list = element('ul', 'error-list');
    for (const error of this.errors) {
      const item = element('li');
      const button = element('button', 'error-link', error.message);
      button.type = 'button';
      button.dataset.errorField = error.fieldId;
      item.append(button);
      list.append(item);
    }
    this.errorSummary.append(title, list);
    this.errorSummary.hidden = false;
  }

  validate() {
    this.errors = validateReport(this.definition, this.data, { now: this.now() });
    for (const field of getAllFields(this.definition)) {
      const error = this.errors.find((item) => item.fieldId === field.id);
      this.setFieldError(field.id, error?.message ?? '');
    }
    // setFieldError обновляет рабочий список; восстанавливаем полный результат проверки.
    this.errors = validateReport(this.definition, this.data, { now: this.now() });
    this.renderErrorSummary();
    return [...this.errors];
  }

  focusErrorSummary() {
    this.errorSummary.focus({ preventScroll: true });
    this.errorSummary.scrollIntoView({ block: 'nearest' });
  }

  focusField(fieldId) {
    const control = this.controls.get(fieldId);
    const input = Array.isArray(control) ? control[0] : control;
    if (!input) return;
    input.focus({ preventScroll: true });
    this.wrappers.get(fieldId)?.scrollIntoView({ block: 'center' });
  }

  getValidText() {
    const errors = this.validate();
    if (errors.length) {
      this.focusErrorSummary();
      this.onNotify('Нельзя продолжить с незаполненной формой. Исправьте ошибки по списку выше.', 'error');
      return null;
    }
    return createReportText(this.definition, this.data, { now: this.now() });
  }

  async handleClick(event) {
    const errorButton = event.target.closest('[data-error-field]');
    if (errorButton) {
      this.focusField(errorButton.dataset.errorField);
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button || !this.container.contains(button)) return;
    const action = button.dataset.action;

    if (action === 'example') {
      this.data = sanitizeReportData(this.definition, this.definition.example);
      this.errors = [];
      this.renderErrorSummary();
      for (const field of getAllFields(this.definition)) this.setFieldError(field.id, '');
      this.updateDynamicOptions();
      this.syncControls();
      this.updateVisibility();
      this.updateOutput();
      this.onNotify('Поля заполнены вымышленным примером. Проверьте текст перед использованием.', 'info');
      return;
    }

    if (action === 'reset') {
      const confirmed = await this.onConfirm({
        title: 'Очистить форму?',
        message: 'Введённые данные и временное сохранение этой формы будут удалены. Сохранённые черновики не изменятся.',
        confirmLabel: 'Очистить форму'
      });
      if (!confirmed) return;
      this.data = createEmptyReportData(this.definition);
      this.errors = [];
      this.renderErrorSummary();
      this.updateDynamicOptions();
      this.syncControls();
      this.updateVisibility();
      this.updateOutput();
      this.onReset();
      this.onNotify('Форма очищена. Сохранённые черновики не изменены.', 'success');
      return;
    }

    if (action === 'save') {
      this.onSave(this.getData());
      return;
    }

    if (action === 'copy' || action === 'download') {
      const text = this.getValidText();
      if (!text) return;
      if (action === 'copy') {
        try {
          await copyText(text);
          this.onNotify('Рапорт скопирован в буфер обмена.', 'success');
        } catch {
          this.onNotify('Не удалось скопировать текст. Разрешите доступ к буферу обмена или используйте выгрузку файла.', 'error');
        }
      } else {
        const filename = `${this.definition.code.toLowerCase()}-${safeFilename(this.data.applicantCallsign || 'raport')}.md`;
        downloadText(filename, text);
        this.onNotify('Файл Markdown подготовлен. Проверьте папку загрузок браузера.', 'success');
      }
    }
  }

  setWebhookError(message = '') {
    this.webhookError.textContent = message;
    this.webhookError.hidden = !message;
    if (message) this.webhookInput.setAttribute('aria-invalid', 'true');
    else this.webhookInput.removeAttribute('aria-invalid');
  }

  async sendWebhook() {
    if (this.webhookSubmit.disabled) return;
    const text = this.getValidText();
    if (!text) return;

    let endpoint;
    let chunks;
    try {
      endpoint = parseDiscordWebhookUrl(this.webhookInput.value);
      chunks = splitWebhookMessage(text);
    } catch (error) {
      this.setWebhookError(error.message);
      this.onNotify(error.message, 'error');
      this.webhookInput.focus();
      return;
    }

    const countLabel = `${chunks.length} ${pluralize(chunks.length, ['сообщение', 'сообщения', 'сообщений'])}`;
    const confirmed = await this.onConfirm({
      title: 'Отправить рапорт в Discord?',
      message: `Будет отправлено ${countLabel} на канал, связанный с webhook ${endpoint.hostname}. Текст покинет это устройство. Проверьте содержимое и продолжите только если адрес принадлежит вам.`,
      confirmLabel: 'Отправить'
    });
    if (!confirmed) return;

    this.webhookSubmit.disabled = true;
    this.webhookSubmit.textContent = 'Отправка…';
    this.setWebhookError('');
    this.onNotify(`Отправка: ${countLabel}. Дождитесь подтверждения Discord.`, 'info');
    try {
      const result = await sendDiscordWebhook({ url: endpoint.href, text });
      this.webhookInput.value = '';
      const sentLabel = `${result.messages} ${pluralize(result.messages, ['сообщение', 'сообщения', 'сообщений'])}`;
      this.onNotify(`Рапорт отправлен в Discord: ${sentLabel}. Проверьте канал.`, 'success');
    } catch (error) {
      this.setWebhookError(error.message);
      this.onNotify(error.message, 'error');
    } finally {
      this.webhookSubmit.disabled = false;
      this.webhookSubmit.textContent = 'Отправить в Discord';
    }
  }

  getData() {
    return sanitizeReportData(this.definition, this.data);
  }

  destroy() {
    this.abortController.abort();
    if (this.updateFrame) cancelAnimationFrame(this.updateFrame);
    if (this.webhookInput) this.webhookInput.value = '';
    this.container.replaceChildren();
  }
}
