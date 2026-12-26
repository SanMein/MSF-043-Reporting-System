export const PROJECT_VERSION = '0.0.7';
export const PROJECT_VERSION_LABEL = `v${PROJECT_VERSION}`;
export const PROJECT_NAME = 'MSF-043 · Внутренняя система рапортов';
export const STORAGE_PREFIX = 'msf043';
export const INTERNAL_NOTICE = 'Внутренний инструмент ЧВК «MSF-043». Только для оперативников ЧВК.';

export const ACCESS_LEVELS = [
  {
    id: 'delta',
    name: 'Дельта',
    rank: 1,
    description: 'Рапорты об отсутствии и отпуске.'
  },
  {
    id: 'gamma',
    name: 'Гамма',
    rank: 2,
    description: 'Все пять форм, включая повышение, взыскание и результат операции.'
  },
  {
    id: 'beta',
    name: 'Бета',
    rank: 3,
    description: 'Все формы для оперативников ЧВК.'
  },
  {
    id: 'alpha',
    name: 'Альфа',
    rank: 4,
    description: 'Все формы для оперативников ЧВК.'
  }
];

export function getAccessLevel(id) {
  return ACCESS_LEVELS.find((level) => level.id === id) ?? ACCESS_LEVELS[0];
}

export function canAccessReport(levelId, requiredLevelId) {
  return getAccessLevel(levelId).rank >= getAccessLevel(requiredLevelId).rank;
}
