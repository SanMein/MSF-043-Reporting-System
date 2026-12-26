import { STORAGE_PREFIX } from '../data/project.js';
import { sanitizeReportData } from './report-engine.js';

export class MemoryStorage {
  constructor() {
    this.values = new Map();
  }

  get length() {
    return this.values.size;
  }

  key(index) {
    return [...this.values.keys()][index] ?? null;
  }

  getItem(key) {
    return this.values.has(String(key)) ? this.values.get(String(key)) : null;
  }

  setItem(key, value) {
    this.values.set(String(key), String(value));
  }

  removeItem(key) {
    this.values.delete(String(key));
  }

  clear() {
    this.values.clear();
  }
}

export function getBrowserStorage() {
  try {
    const storage = window.localStorage;
    const testKey = `${STORAGE_PREFIX}.storage-test`;
    storage.setItem(testKey, '1');
    storage.removeItem(testKey);
    return { storage, persistent: true };
  } catch {
    return { storage: new MemoryStorage(), persistent: false };
  }
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function validDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : new Date().toISOString();
}

export class DraftStore {
  constructor(storage, { key = `${STORAGE_PREFIX}.drafts.v1`, limit = 50 } = {}) {
    this.storage = storage;
    this.key = key;
    this.limit = limit;
  }

  read() {
    try {
      const parsed = JSON.parse(this.storage.getItem(this.key) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((draft) => (
        draft && typeof draft === 'object'
        && typeof draft.id === 'string'
        && typeof draft.reportType === 'string'
        && draft.data && typeof draft.data === 'object' && !Array.isArray(draft.data)
      )) : [];
    } catch {
      return [];
    }
  }

  write(drafts) {
    try {
      this.storage.setItem(this.key, JSON.stringify(drafts));
    } catch {
      throw new Error('Не удалось сохранить черновик. Освободите место в хранилище браузера или выгрузите старые черновики.');
    }
  }

  list() {
    return this.read()
      .map((draft) => ({ ...draft, data: { ...draft.data } }))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  get(id) {
    const draft = this.read().find((item) => item.id === id);
    return draft ? { ...draft, data: { ...draft.data } } : null;
  }

  save(definition, input, { id = '', title = '', now = new Date() } = {}) {
    const drafts = this.read();
    const existingIndex = drafts.findIndex((draft) => draft.id === id);
    const existing = existingIndex >= 0 ? drafts[existingIndex] : null;
    const data = sanitizeReportData(definition, input);
    const person = data.applicantCallsign?.trim() || data.subjectCallsign?.trim() || 'без позывного';
    const timestamp = validDate(now.toISOString());
    const draft = {
      id: existing?.id ?? createId(),
      reportType: definition.id,
      title: String(title || existing?.title || `${definition.shortTitle} · ${person}`).slice(0, 120),
      data,
      createdAt: validDate(existing?.createdAt ?? timestamp),
      updatedAt: timestamp,
      schemaVersion: 1
    };

    if (existingIndex >= 0) drafts.splice(existingIndex, 1);
    drafts.unshift(draft);
    drafts.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    this.write(drafts.slice(0, this.limit));
    return { ...draft, data: { ...draft.data } };
  }

  remove(id) {
    const drafts = this.read();
    const remaining = drafts.filter((draft) => draft.id !== id);
    if (remaining.length === drafts.length) return false;
    this.write(remaining);
    return true;
  }
}

export class FavoriteStore {
  constructor(storage, { key = `${STORAGE_PREFIX}.favorites.v1`, limit = 50 } = {}) {
    this.storage = storage;
    this.key = key;
    this.limit = limit;
  }

  read() {
    try {
      const parsed = JSON.parse(this.storage.getItem(this.key) ?? '[]');
      return Array.isArray(parsed)
        ? [...new Set(parsed.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 100))].slice(0, this.limit)
        : [];
    } catch {
      return [];
    }
  }

  write(ids) {
    try {
      this.storage.setItem(this.key, JSON.stringify(ids));
    } catch {
      throw new Error('Не удалось сохранить избранное. Разрешите хранение данных сайта и повторите действие.');
    }
  }

  list() {
    return this.read();
  }

  has(id) {
    return this.read().includes(id);
  }

  toggle(id) {
    if (typeof id !== 'string' || !id || id.length > 100) throw new Error('Некорректный идентификатор избранной записи.');
    const ids = this.read();
    const exists = ids.includes(id);
    const next = exists ? ids.filter((item) => item !== id) : [...ids, id].slice(-this.limit);
    this.write(next);
    return !exists;
  }
}

export class SessionStore {
  constructor(storage, { key = `${STORAGE_PREFIX}.sessions.v1` } = {}) {
    this.storage = storage;
    this.key = key;
  }

  read() {
    try {
      const parsed = JSON.parse(this.storage.getItem(this.key) ?? '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  write(sessions) {
    try {
      this.storage.setItem(this.key, JSON.stringify(sessions));
    } catch {
      // Черновики остаются доступны даже если временное состояние не помещается в хранилище.
    }
  }

  get(definition) {
    const session = this.read()[definition.id];
    if (!session || typeof session !== 'object') return null;
    return {
      data: sanitizeReportData(definition, session.data),
      updatedAt: validDate(session.updatedAt)
    };
  }

  set(definition, input, now = new Date()) {
    const sessions = this.read();
    sessions[definition.id] = {
      data: sanitizeReportData(definition, input),
      updatedAt: validDate(now.toISOString())
    };
    const entries = Object.entries(sessions)
      .sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt))
      .slice(0, 5);
    this.write(Object.fromEntries(entries));
  }

  clear(definitionId) {
    const sessions = this.read();
    delete sessions[definitionId];
    this.write(sessions);
  }
}
