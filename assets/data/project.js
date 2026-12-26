export const PROJECT_VERSION = '0.0.6';
export const PROJECT_NAME = 'MSF-043 · Система рапортов';
export const STORAGE_PREFIX = 'msf043';

export const GAME_DISCLAIMER = 'ЧВК «MSF-043» — вымышленная организация игрового сообщества. Проект не связан с реальными военными, охранными или частными военными компаниями.';
export const REPORT_DISCLAIMER = 'Игровой документ вымышленной ЧВК «MSF-043». Не является реальным военным, охранным или юридическим документом.';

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
    description: 'Все формы. Уровень используется только для игрового оформления.'
  },
  {
    id: 'alpha',
    name: 'Альфа',
    rank: 4,
    description: 'Все формы. Уровень используется только для игрового оформления.'
  }
];

export function getAccessLevel(id) {
  return ACCESS_LEVELS.find((level) => level.id === id) ?? ACCESS_LEVELS[0];
}

export function canAccessReport(levelId, requiredLevelId) {
  return getAccessLevel(levelId).rank >= getAccessLevel(requiredLevelId).rank;
}
