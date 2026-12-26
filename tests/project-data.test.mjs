import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_LEVELS, canAccessReport, getAccessLevel } from '../assets/data/project.js';
import { ROUTES } from '../assets/data/routes.js';
import { DEFAULT_THEME, THEME_PROFILES, getThemeProfile, normalizeTheme } from '../assets/data/themes.js';

test('настроение темы нормализуется до десяти допустимых профилей', () => {
  assert.deepEqual(normalizeTheme('aurum', 'light'), { family: 'aurum', mode: 'light' });
  assert.deepEqual(normalizeTheme('unknown', 'unknown'), DEFAULT_THEME);
  assert.deepEqual(normalizeTheme(null, null), DEFAULT_THEME);
  assert.equal(THEME_PROFILES.length, 5);
  assert.equal(THEME_PROFILES.flatMap((profile) => Object.keys(profile.modes)).length, 10);
  assert.equal(getThemeProfile('missing').family, 'wolframium');
});

test('уровни оформления сравниваются по рангу', () => {
  assert.equal(canAccessReport('delta', 'delta'), true);
  assert.equal(canAccessReport('delta', 'gamma'), false);
  assert.equal(canAccessReport('gamma', 'gamma'), true);
  assert.equal(canAccessReport('alpha', 'gamma'), true);
  assert.equal(canAccessReport('unknown', 'delta'), true);
  assert.equal(getAccessLevel('unknown').id, 'delta');
  assert.deepEqual(ACCESS_LEVELS.map((level) => level.rank), [1, 2, 3, 4]);
});

test('все обязательные служебные маршруты зарегистрированы', () => {
  const ids = new Set(ROUTES.map((route) => route.id));
  for (const id of ['reports', 'drafts', 'guide', 'about', 'sources', 'privacy', 'accessibility', 'terms']) {
    assert.ok(ids.has(id), id);
  }
  assert.equal(ids.size, ROUTES.length);
});
