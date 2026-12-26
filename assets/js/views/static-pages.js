import { ACCESS_LEVELS, getAccessLevel } from '../../data/project.js';
import { REPORT_DEFINITIONS } from '../../data/reports.js';
import { element } from '../utils.js';
import { contentPanel, internalLink, list, pageHeader, paragraph, table } from './view-utils.js';

function renderGuide(container) {
  container.append(pageHeader(
    'Внутренняя справка',
    'Руководство оперативника',
    'Короткая справка по рапортам, доступу и отправке документов ЧВК «MSF-043».'
  ));

  const start = contentPanel('Порядок работы');
  start.append(list([
    'Введите код доступа в боковой панели, чтобы открыть доступные формы.',
    'Выберите рапорт и заполните обязательные поля.',
    'Нажмите «Проверить рапорт» и исправьте отмеченные ошибки.',
    'Скопируйте текст, скачайте Markdown или отправьте документ через webhook после подтверждения.'
  ], true, 'numbered-list'));
  start.append(paragraph('Кнопка «Заполнить примером» нужна только для быстрой проверки формы.', 'muted-text'));
  container.append(start);

  const access = contentPanel('Уровни доступа');
  access.append(paragraph('Введённый код не сохраняется. Выбранный уровень хранится в этом браузере.'));
  access.append(table('Доступные формы', ['Уровень', 'Назначение'], ACCESS_LEVELS.map((level) => [level.name, level.description])));
  container.append(access);

  const forms = contentPanel('Формы ЧВК');
  forms.append(table('Формы и минимальные уровни', ['Форма', 'Код', 'Минимальный уровень'], REPORT_DEFINITIONS.map((report) => [
    report.shortTitle,
    report.code,
    getAccessLevel(report.minAccess).name
  ])));
  container.append(forms);

  const keyboard = contentPanel('Клавиши');
  keyboard.append(table('Команды', ['Клавиши', 'Действие'], [
    ['Ctrl + K / Cmd + K', 'Открыть поиск'],
    ['/', 'Перейти к поиску или фильтру черновиков'],
    ['Esc', 'Закрыть поиск, панель или диалог'],
    ['Ctrl + Enter / Cmd + Enter', 'Проверить открытую форму']
  ]));
  container.append(keyboard);

  const storage = contentPanel('Локальные данные');
  storage.append(list([
    'Черновики и временное состояние форм хранятся в текущем браузере.',
    'Введённый код доступа в localStorage не записывается. Отправка использует webhook внутренней сборки только после подтверждения.',
    'Очистка данных сайта удаляет локальные черновики и настройки.'
  ]));
  container.append(storage);
}

export function renderStaticPage(routeId, container) {
  if (routeId !== 'guide') return false;
  renderGuide(container);
  return true;
}

export function renderNotFound(container) {
  container.append(pageHeader('Ошибка маршрута', 'Страница не найдена', 'Вернитесь к рапортам или откройте внутреннее руководство.'));
  const actions = element('div', 'button-row');
  actions.append(
    internalLink('#/reports', 'Перейти к рапортам', 'primary-button button-link'),
    internalLink('#/guide', 'Открыть руководство', 'secondary-button button-link')
  );
  container.append(actions);
}
