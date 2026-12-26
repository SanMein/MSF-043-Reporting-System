export const ROUTES = [
  {
    id: 'reports',
    title: 'Создание рапорта',
    shortTitle: 'Рапорты',
    description: 'Заполнение формы и подготовка игрового документа.',
    group: 'Рабочая область',
    navigation: true,
    count: 'reports'
  },
  {
    id: 'drafts',
    title: 'Черновики',
    shortTitle: 'Черновики',
    description: 'Локально сохранённые формы на этом устройстве.',
    group: 'Рабочая область',
    navigation: true,
    count: 'drafts'
  },
  {
    id: 'guide',
    title: 'Руководство',
    shortTitle: 'Руководство',
    description: 'Порядок заполнения, уровни доступа и горячие клавиши.',
    group: 'Рабочая область',
    navigation: true
  },
  {
    id: 'about',
    title: 'О проекте',
    shortTitle: 'О проекте',
    description: 'Назначение, версия и технические ограничения приложения.',
    group: 'Проект',
    navigation: true
  },
  {
    id: 'sources',
    title: 'Источники данных',
    shortTitle: 'Источники',
    description: 'Состав локальных справочников и правила их изменения.',
    group: 'Проект',
    navigation: true
  },
  {
    id: 'privacy',
    title: 'Конфиденциальность',
    shortTitle: 'Конфиденциальность',
    description: 'Хранение и обработка данных в приложении.',
    group: 'Служебные страницы',
    navigation: false
  },
  {
    id: 'accessibility',
    title: 'Доступность',
    shortTitle: 'Доступность',
    description: 'Клавиатурное управление и настройки интерфейса.',
    group: 'Служебные страницы',
    navigation: false
  },
  {
    id: 'terms',
    title: 'Условия использования',
    shortTitle: 'Условия',
    description: 'Статус игрового проекта и ограничения ответственности.',
    group: 'Служебные страницы',
    navigation: false
  }
];

export function getRoute(id) {
  return ROUTES.find((route) => route.id === id);
}

export function routePath(id) {
  return `#/${id}`;
}
