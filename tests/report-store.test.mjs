import test from 'node:test';
import assert from 'node:assert/strict';
import { getReportDefinition } from '../assets/data/reports.js';
import { DraftStore, FavoriteStore, MemoryStorage, SessionStore } from '../assets/js/report-store.js';

function createDraftStore(limit = 50) {
  const storage = new MemoryStorage();
  return { storage, store: new DraftStore(storage, { limit }) };
}

test('черновик создаётся, читается, обновляется и удаляется', () => {
  const { store } = createDraftStore();
  const report = getReportDefinition('absence');
  const createdAt = new Date('2026-12-26T10:00:00Z');
  const saved = store.save(report, report.example, { now: createdAt, title: 'Тестовый черновик' });
  assert.ok(saved.id);
  assert.equal(saved.title, 'Тестовый черновик');
  assert.equal(store.list().length, 1);
  assert.equal(store.get(saved.id).reportType, 'absence');

  const updated = store.save(report, { ...report.example, notes: 'Обновлено' }, {
    id: saved.id,
    now: new Date('2026-12-26T11:00:00Z')
  });
  assert.equal(updated.id, saved.id);
  assert.equal(updated.createdAt, createdAt.toISOString());
  assert.equal(updated.data.notes, 'Обновлено');
  assert.equal(store.list().length, 1);
  assert.equal(store.remove(saved.id), true);
  assert.equal(store.remove(saved.id), false);
  assert.equal(store.list().length, 0);
});

test('лимит черновиков удаляет наиболее старые записи', () => {
  const { store } = createDraftStore(2);
  const reports = ['absence', 'leave', 'operation'].map(getReportDefinition);
  reports.forEach((report, index) => store.save(report, report.example, {
    title: `Черновик ${index}`,
    now: new Date(`2026-12-26T1${index}:00:00Z`)
  }));
  const list = store.list();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((draft) => draft.title), ['Черновик 2', 'Черновик 1']);
});

test('повреждённый JSON не останавливает приложение', () => {
  const { storage, store } = createDraftStore();
  storage.setItem(store.key, '{broken json');
  assert.deepEqual(store.list(), []);
  const sessionStorage = new MemoryStorage();
  sessionStorage.setItem('broken-session', '{broken');
  const sessions = new SessionStore(sessionStorage, { key: 'broken-session' });
  assert.deepEqual(sessions.read(), {});
});

test('ошибка квоты хранилища превращается в понятное сообщение', () => {
  const storage = new MemoryStorage();
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const store = new DraftStore(storage);
  const report = getReportDefinition('leave');
  assert.throws(() => store.save(report, report.example), /Освободите место в хранилище браузера/);
});

test('сохранённые данные проходят sanitizer схемы', () => {
  const { store } = createDraftStore();
  const report = getReportDefinition('operation');
  const draft = store.save(report, { ...report.example, unexpected: '<img src=x>', totalCount: 3 });
  assert.equal(draft.data.unexpected, undefined);
  assert.equal(draft.data.totalCount, 3);
});

test('избранные записи сохраняются, фильтруются и переключаются', () => {
  const storage = new MemoryStorage();
  const favorites = new FavoriteStore(storage, { limit: 2 });
  assert.deepEqual(favorites.list(), []);
  assert.equal(favorites.toggle('absence'), true);
  assert.equal(favorites.toggle('leave'), true);
  assert.equal(favorites.has('absence'), true);
  assert.equal(favorites.toggle('absence'), false);
  assert.deepEqual(favorites.list(), ['leave']);
  favorites.toggle('operation');
  favorites.toggle('promotion');
  assert.deepEqual(favorites.list(), ['operation', 'promotion']);
  storage.setItem(favorites.key, '{"broken":true}');
  assert.deepEqual(favorites.list(), []);
  storage.setItem(favorites.key, '["absence","absence",42,"leave"]');
  assert.deepEqual(favorites.list(), ['absence', 'leave']);
});

test('временные сессии восстанавливаются и очищаются по форме', () => {
  const storage = new MemoryStorage();
  const sessions = new SessionStore(storage);
  const absence = getReportDefinition('absence');
  const leave = getReportDefinition('leave');
  sessions.set(absence, absence.example, new Date('2026-12-26T10:00:00Z'));
  sessions.set(leave, leave.example, new Date('2026-12-26T11:00:00Z'));
  assert.equal(sessions.get(absence).data.applicantCallsign, 'CLOAKER');
  assert.equal(sessions.get(leave).data.applicantCallsign, 'CLOAKER');
  sessions.clear(absence.id);
  assert.equal(sessions.get(absence), null);
  assert.ok(sessions.get(leave));
});

test('хранятся только пять последних временных сессий', () => {
  const sessions = new SessionStore(new MemoryStorage());
  for (let index = 0; index < 7; index += 1) {
    const definition = { id: `form-${index}`, sections: [] };
    sessions.set(definition, {}, new Date(2026, 11, 26, index));
  }
  const stored = sessions.read();
  assert.equal(Object.keys(stored).length, 5);
  assert.equal(stored['form-0'], undefined);
  assert.equal(stored['form-1'], undefined);
  assert.ok(stored['form-6']);
});
