import { ACCESS_LEVELS, GAME_DISCLAIMER, PROJECT_VERSION } from '../../data/project.js';
import { REPORT_DEFINITIONS } from '../../data/reports.js';
import { getAccessLevel } from '../../data/project.js';
import { element, formatStoredDate } from '../utils.js';
import {
  contentPanel,
  externalLink,
  gameNotice,
  internalLink,
  list,
  pageHeader,
  paragraph,
  table
} from './view-utils.js';

function renderGuide(container) {
  container.append(pageHeader(
    'Справочник',
    'Руководство по оформлению',
    'Порядок работы с формами, правила локального хранения и клавиатурные команды.'
  ));
  container.append(gameNotice());

  const start = contentPanel('Порядок работы');
  start.append(list([
    'Введите игровой код доступа в боковой панели. Он определяет доступные формы и не является аутентификацией.',
    'Откройте нужный рапорт и заполните обязательные поля. Поля с условиями появляются после выбора связанного значения.',
    'Нажмите «Проверить рапорт». Исправьте ошибки по списку над формой.',
    'Скопируйте текст, скачайте Markdown или отправьте рапорт через собственный webhook после отдельного подтверждения.'
  ], true, 'numbered-list'));
  start.append(paragraph('Демонстрационная кнопка «Заполнить примером» использует только вымышленные позывные и идентификаторы.', 'muted-text'));
  container.append(start);

  const access = contentPanel('Уровни оформления');
  access.append(paragraph('Уровень сохраняется в этом браузере, а введённый код — нет: проверка использует SHA-256-хэши. Настройка не защищает данные и не подтверждает полномочия пользователя.'));
  access.append(table('Доступные формы по уровням', ['Уровень', 'Назначение'], ACCESS_LEVELS.map((level) => [level.name, level.description])));
  container.append(access);

  const forms = contentPanel('Реестр форм');
  forms.append(table('Игровые формы и минимальные уровни', ['Форма', 'Код', 'Минимальный уровень'], REPORT_DEFINITIONS.map((report) => [
    report.shortTitle,
    report.code,
    getAccessLevel(report.minAccess).name
  ])));
  container.append(forms);

  const keyboard = contentPanel('Клавиатурное управление');
  keyboard.append(table('Горячие клавиши', ['Команда', 'Действие'], [
    ['Ctrl + K / Cmd + K', 'Перейти к глобальному поиску'],
    ['/', 'Перейти к поиску; на странице черновиков — к фильтру списка'],
    ['Esc', 'Закрыть поиск, боковую панель или диалог подтверждения'],
    ['Ctrl + Enter / Cmd + Enter', 'Проверить открытую форму'],
    ['Tab / Shift + Tab', 'Перейти к следующему или предыдущему элементу']
  ]));
  container.append(keyboard);

  const storage = contentPanel('Сохранение данных');
  storage.append(list([
    'Временное состояние пяти открытых форм хранится отдельно и восстанавливается после перезагрузки.',
    'Именованные черновики создаются только по кнопке «Сохранить черновик». Доступно до 50 записей.',
    'Клавиша «☆» на карточке добавляет форму в избранное. Фильтр «Избранное» показывает только сохранённые записи.',
    'Очистка данных сайта в браузере удаляет черновики, избранное, настройки темы и временные формы без возможности восстановления.'
  ]));
  container.append(storage);
}

function renderAbout(container) {
  container.append(pageHeader(
    'Проект',
    'О системе рапортов MSF-043',
    `Версия ${PROJECT_VERSION}. Статическая веб-система для подготовки документов игрового сообщества.`
  ));
  container.append(gameNotice());

  const purpose = contentPanel('Назначение и текущий статус');
  purpose.append(paragraph('Приложение унифицирует пять игровых рапортов, проверяет обязательные поля и формирует текст в формате Markdown.'));
  purpose.append(paragraph('Текущая стадия: ранняя альфа-версия. Состав полей и игровые правила должны сверяться с регламентом конкретного сообщества.'));
  container.append(purpose);

  const technical = contentPanel('Техническая основа');
  technical.append(list([
    'HTML5, CSS3 и модули ES2022 без внешних UI-библиотек и сетевых шрифтов.',
    'Локальные справочники форм и десять цветовых профилей оформления.',
    'Service Worker и веб-манифест для установки и работы после первого кэширования.',
    'Отсутствие аккаунтов, аналитики, рекламы и обязательной серверной отправки рапортов.'
  ]));
  container.append(technical);

  const limits = contentPanel('Ограничения версии');
  limits.append(list([
    'Черновики не синхронизируются между устройствами и браузерами.',
    'Уровень оформления не заменяет серверную авторизацию.',
    'Отправка в Discord возможна только через введённый пользователем webhook и после отдельного подтверждения. Без этого действия текст остаётся локальным.',
    'Проверка формы контролирует полноту и форматы данных, но не подлинность игровых событий.'
  ]));
  container.append(limits);

  const repository = contentPanel('Исходный код');
  repository.append(paragraph('Код проекта распространяется по лицензии MIT. История изменений находится в файле CHANGELOG.md.'));
  repository.append(externalLink('https://github.com/SanMein/MSF-043-Reporting-System', 'Открыть репозиторий на GitHub'));
  container.append(repository);
}

function renderSources(container) {
  container.append(pageHeader(
    'Проект',
    'Источники данных',
    'Справочники форм хранятся локально. Discord используется только для явной отправки через webhook пользователя.'
  ));
  const sources = contentPanel('Локальные реестры');
  sources.append(table('Файл и назначение', ['Ресурс', 'Содержимое'], [
    ['assets/data/reports.js', 'Поля, списки значений, условия видимости и вымышленные примеры пяти форм'],
    ['assets/data/project.js', 'Версия, уровни оформления и обозначение игрового статуса'],
    ['assets/data/themes.js', 'Десять цветовых профилей и значения для проверки контраста'],
    ['assets/data/routes.js', 'Маршруты интерфейса и служебных страниц']
  ]));
  sources.append(paragraph('Для формирования рапортов внешние API и удалённые базы данных не нужны. Discord API вызывается только после ввода webhook и подтверждения отправки; сетевые шрифты и сторонние справочники не используются.'));
  container.append(sources);

  const userData = contentPanel('Пользовательские данные');
  userData.append(paragraph('Позывные, идентификаторы, даты и описания поступают только из форм. При рендеринге они присваиваются через текстовые свойства DOM, а не интерпретируются как HTML.'));
  userData.append(paragraph('Не вносите в поля рапорта реальные персональные данные, пароли и токены. Webhook вводите только в отдельное поле отправки и только для собственного канала.'));
  container.append(userData);

  const changes = contentPanel('Изменение справочников');
  changes.append(paragraph('После изменения схем запустите статический аудит и модульные тесты. Команды описаны в README.md и docs/qa.md.'));
  container.append(changes);
}

function renderPrivacy(container) {
  container.append(pageHeader(
    'Служебная страница',
    'Конфиденциальность',
    'По умолчанию рапорты обрабатываются локально. Внешняя отправка возможна только по явной команде пользователя.'
  ));
  const local = contentPanel('Локальное хранение');
  local.append(paragraph('Приложение сохраняет настройки темы, уровень оформления, избранные формы, временное состояние форм и явно созданные черновики в localStorage текущего браузера.'));
  local.append(table('Категории локальных данных', ['Данные', 'Удаление'], [
    ['Черновики', 'Кнопка удаления в списке или очистка данных сайта'],
    ['Избранные формы', 'Повторное нажатие «★» или очистка данных сайта'],
    ['Временные формы', 'Кнопка «Очистить форму» или очистка данных сайта'],
    ['Тема и уровень оформления', 'Изменение настройки или очистка данных сайта'],
    ['Офлайн-кэш', 'Очистка кэша сайта в настройках браузера']
  ]));
  container.append(local);

  const network = contentPanel('Сетевые запросы');
  network.append(paragraph('При обычной работе интерфейс не передаёт введённый текст на сервер. Service Worker запрашивает только собственные статические файлы проекта для офлайн-работы и обновления кэша.'));
  network.append(paragraph('Если пользователь ввёл webhook и подтвердил отправку, текст рапорта передаётся непосредственно из браузера в Discord. Адрес webhook и введённый код доступа не сохраняются в localStorage. Массовые упоминания в сообщениях запрещены.'));
  network.append(paragraph('Внешняя ссылка на GitHub открывается только после отдельного нажатия пользователя. Буфер обмена и загрузка файлов используются по явной команде.'));
  container.append(network);

  const recommendation = contentPanel('Рекомендация по данным');
  recommendation.append(paragraph('Используйте игровые вымышленные идентификаторы. Не публикуйте реальные персональные данные. Пользователь отвечает за содержимое выгруженных файлов и сообщений.'));
  container.append(recommendation);
}

function renderAccessibility(container) {
  container.append(pageHeader(
    'Служебная страница',
    'Доступность',
    'Интерфейс поддерживает клавиатурное управление, видимый фокус и системную настройку уменьшения движения.'
  ));
  const features = contentPanel('Поддерживаемые возможности');
  features.append(list([
    'Семантические ориентиры, заголовки, подписи полей и ссылка быстрого перехода к содержимому.',
    'Видимый контур фокуса и сообщения об ошибках, связанные с полями через ARIA.',
    'Глобальный поиск по Ctrl + K или Cmd + K и закрытие overlays по Esc.',
    'Десять цветовых профилей; статический аудит проверяет контраст основных текстовых и статусных токенов.',
    'Отключение переходов и плавной прокрутки при prefers-reduced-motion: reduce.'
  ]));
  container.append(features);

  const limits = contentPanel('Ограничения проверки');
  limits.append(paragraph('Автоматические проверки не заменяют тестирование с экранными дикторами и ручной навигацией. Обнаруженные барьеры можно описать в разделе Issues репозитория.'));
  container.append(limits);
  container.append(internalLink('#/guide', 'Открыть клавиатурные команды'));
}

function renderTerms(container) {
  container.append(pageHeader(
    'Служебная страница',
    'Условия использования',
    'Правила применения программы и обозначение её игрового статуса.'
  ));
  container.append(gameNotice());
  const status = contentPanel('Статус документов');
  status.append(paragraph(GAME_DISCLAIMER));
  status.append(paragraph('Сформированные рапорты предназначены только для игрового сообщества. Их нельзя использовать как реальные служебные, военные, охранные, медицинские или юридические документы.'));
  container.append(status);

  const license = contentPanel('Код и материалы');
  license.append(paragraph('Исходный код распространяется на условиях лицензии MIT. Товарные знаки и отдельные графические материалы принадлежат их правообладателям.'));
  license.append(paragraph('Программа предоставляется без гарантий. Перед публикацией пользователь проверяет сформированный текст и соблюдает правила выбранной площадки.'));
  container.append(license);
}

export function renderStaticPage(routeId, container) {
  const renderers = {
    guide: renderGuide,
    about: renderAbout,
    sources: renderSources,
    privacy: renderPrivacy,
    accessibility: renderAccessibility,
    terms: renderTerms
  };
  const renderer = renderers[routeId];
  if (!renderer) return false;
  renderer(container);
  return true;
}

export function renderNotFound(container) {
  container.append(pageHeader('Ошибка маршрута', 'Страница не найдена', 'Запрошенный раздел отсутствует. Вернитесь к списку форм или откройте руководство.'));
  const actions = element('div', 'button-row');
  actions.append(
    internalLink('#/reports', 'Перейти к рапортам', 'primary-button button-link'),
    internalLink('#/guide', 'Открыть руководство', 'secondary-button button-link')
  );
  container.append(actions);
}
