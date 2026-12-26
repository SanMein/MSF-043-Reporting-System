export const ROUTES = [
  {
    id: 'reports',
    title: 'Создание рапорта',
    shortTitle: 'Рапорты',
    description: 'Заполнение формы и подготовка документа ЧВК.',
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
    description: 'Короткая справка для оперативника ЧВК.',
    group: 'Рабочая область',
    navigation: true
  }
];

export function getRoute(id) {
  return ROUTES.find((route) => route.id === id);
}

export function routePath(id) {
  return `#/${id}`;
}
