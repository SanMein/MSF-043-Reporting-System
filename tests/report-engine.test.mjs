import test from 'node:test';
import assert from 'node:assert/strict';
import { REPORT_DEFINITIONS, createEmptyReportData, getAllFields, getReportDefinition, resolveFieldOptions } from '../assets/data/reports.js';
import { REPORT_DISCLAIMER } from '../assets/data/project.js';
import {
  createReportText,
  getCompletion,
  isFieldVisible,
  sanitizeReportData,
  validateReport
} from '../assets/js/report-engine.js';
import { calculateDuration, formatDate, getMoscowTimestamp, parseDateTime } from '../assets/js/utils.js';

const NOW = new Date('2026-12-26T12:00:00Z');
const options = { now: NOW };
const errorIds = (report, data) => validateReport(report, data, options).map((error) => error.fieldId);

test('все пять примеров проходят проверку и формируют игровой документ', () => {
  assert.equal(REPORT_DEFINITIONS.length, 5);
  for (const report of REPORT_DEFINITIONS) {
    assert.deepEqual(validateReport(report, report.example, options), [], report.id);
    const output = createReportText(report, report.example, options);
    assert.match(output, new RegExp(report.code));
    assert.ok(output.includes(REPORT_DISCLAIMER));
    assert.ok(!output.includes('Не заполнено'), report.id);
    assert.ok(!/undefined|\[object Object\]/.test(output), report.id);
  }
});

test('пустые формы безопасно формируют предпросмотр и сообщают об обязательных полях', () => {
  for (const report of REPORT_DEFINITIONS) {
    const empty = createEmptyReportData(report);
    const errors = validateReport(report, empty, options);
    assert.ok(errors.length > 0, report.id);
    assert.doesNotThrow(() => createReportText(report, empty, options), report.id);
    const completion = getCompletion(report, empty);
    assert.ok(completion.total > 0, report.id);
    assert.ok(completion.completed < completion.total, report.id);
    assert.equal(completion.percent, Math.round((completion.completed / completion.total) * 100), report.id);
  }
});

test('условные поля проверяются только в видимом состоянии', () => {
  const promotion = getReportDefinition('promotion');
  const operation = { ...createEmptyReportData(promotion), basis: 'operation' };
  const event = { ...createEmptyReportData(promotion), basis: 'event' };
  assert.equal(isFieldVisible(promotion.sections[2].fields[2], operation), true);
  assert.ok(errorIds(promotion, operation).includes('operationName'));
  assert.ok(!errorIds(promotion, operation).includes('eventType'));
  assert.ok(errorIds(promotion, event).includes('eventType'));
  assert.ok(!errorIds(promotion, event).includes('operationName'));

  const absence = getReportDefinition('absence');
  const required = { ...createEmptyReportData(absence), substitutionNeed: 'required' };
  const ids = errorIds(absence, required);
  for (const field of ['substituteCallsign', 'substituteCode', 'substituteGrade', 'substituteTasks']) {
    assert.ok(ids.includes(field), field);
  }
  const notRequired = { ...required, substitutionNeed: 'not-needed' };
  assert.ok(!errorIds(absence, notRequired).includes('substituteCallsign'));
});

test('sanitizer удаляет неизвестные поля, фильтрует списки и ограничивает данные', () => {
  const report = getReportDefinition('discipline');
  const result = sanitizeReportData(report, {
    applicantCallsign: 'HAWK\nADMIN',
    applicantCode: 123,
    essence: 'A'.repeat(1000),
    witnesses: 'Первая строка\nВторая строка',
    attachments: ['logs', 'logs', 'unknown', 42],
    totalCount: 'not-a-number',
    unknownField: 'value'
  });
  assert.equal(result.applicantCallsign, 'HAWK ADMIN');
  assert.equal(result.applicantCode, '123');
  assert.equal(result.essence.length, 512);
  assert.equal(result.witnesses, 'Первая строка\nВторая строка');
  assert.deepEqual(result.attachments, ['logs']);
  assert.equal(result.unknownField, undefined);
  assert.equal({}.polluted, undefined);

  const operation = getReportDefinition('operation');
  assert.equal(sanitizeReportData(operation, { totalCount: 'abc' }).totalCount, '');
  assert.equal(sanitizeReportData(operation, { totalCount: '3.5' }).totalCount, 3.5);
});

test('идентификатор MSF-D проверяется по игровому формату', () => {
  const report = getReportDefinition('absence');
  const data = { ...report.example, applicantCode: 'real-person-123' };
  const error = validateReport(report, data, options).find((item) => item.fieldId === 'applicantCode');
  assert.ok(error);
  assert.match(error.message, /MSF-D-123456-7/);
  assert.deepEqual(validateReport(report, report.example, options), []);
});

test('даты разбираются без сдвига часового пояса и проверяют существование', () => {
  assert.equal(formatDate('2026-01-02'), '02.01.2026');
  assert.equal(formatDate('2026-02-30'), 'Не указано');
  assert.equal(formatDate(''), 'Не указано');
  assert.ok(Number.isFinite(parseDateTime('2028-02-29', '23:59')));
  assert.ok(Number.isNaN(parseDateTime('2026-02-29', '12:00')));
  assert.ok(Number.isNaN(parseDateTime('2026-01-01', '24:00')));
});

test('московское время вычисляется явно через Europe/Moscow', () => {
  const timestamp = getMoscowTimestamp(new Date('2026-12-25T22:30:00Z'));
  assert.deepEqual(timestamp, { date: '26.12.2026', time: '01:30', inputDate: '2026-12-26' });
});

test('продолжительность вычисляется по датам и времени', () => {
  assert.equal(calculateDuration('2026-12-28', '10:00', '2026-12-30', '18:00'), '2 дн. 8 ч.');
  assert.equal(calculateDuration('2026-12-28', '10:00', '2026-12-28', '10:45'), '45 мин.');
  assert.equal(calculateDuration('2026-12-28', '10:00', '2026-12-28', '10:00'), '0 мин.');
  assert.equal(calculateDuration('2026-12-28', '10:00', '2026-12-27', '10:00'), '');
});

test('окончание отсутствия или отпуска не может быть раньше начала', () => {
  for (const id of ['absence', 'leave']) {
    const report = getReportDefinition(id);
    const data = { ...report.example, startDate: '2026-12-30', startTime: '12:00', endDate: '2026-12-29', endTime: '12:00' };
    assert.ok(errorIds(report, data).includes('endDate'), id);
  }
});

test('будущая дата запрещена только для завершённых событий', () => {
  const promotion = getReportDefinition('promotion');
  const future = { ...promotion.example, eventDate: '2026-12-27' };
  assert.ok(errorIds(promotion, future).includes('eventDate'));
  const absence = getReportDefinition('absence');
  const planned = { ...absence.example, startDate: '2027-01-01', endDate: '2027-01-02' };
  assert.ok(!errorIds(absence, planned).includes('startDate'));
});

test('повышение требует более высокий грейд', () => {
  const report = getReportDefinition('promotion');
  assert.ok(errorIds(report, { ...report.example, newGrade: 'К2' }).includes('newGrade'));
  assert.ok(errorIds(report, { ...report.example, newGrade: 'К1' }).includes('newGrade'));
  assert.deepEqual(validateReport(report, { ...report.example, newGrade: 'К4' }, options), []);
});

test('понижение требует более низкий грейд', () => {
  const report = getReportDefinition('discipline');
  const base = { ...report.example, penaltyType: 'downgrade-combat', newGrade: 'К3' };
  assert.ok(errorIds(report, base).includes('newGrade'));
  assert.ok(errorIds(report, { ...base, newGrade: 'К4' }).includes('newGrade'));
  assert.deepEqual(validateReport(report, { ...base, newGrade: 'К2' }, options), []);
});

test('уровень корпуса должен принадлежать выбранному корпусу', () => {
  const promotion = getReportDefinition('promotion');
  const specialized = {
    ...promotion.example,
    promotionType: 'specialized',
    targetCorps: 'КУО',
    targetGrade: 'КУО-3'
  };
  assert.deepEqual(validateReport(promotion, specialized, options), []);
  assert.ok(errorIds(promotion, { ...specialized, targetGrade: 'КРО-3' }).includes('targetGrade'));

  const discipline = getReportDefinition('discipline');
  const downgrade = { ...discipline.example, penaltyType: 'downgrade-specialized', newCorpsGrade: 'КРО-2' };
  assert.deepEqual(validateReport(discipline, downgrade, options), []);
  assert.ok(errorIds(discipline, { ...downgrade, newCorpsGrade: 'КУО-2' }).includes('newCorpsGrade'));
});

test('численность группы ограничена целыми значениями от 1 до 50', () => {
  const report = getReportDefinition('operation');
  for (const count of [0, 51, 2.5]) {
    assert.ok(errorIds(report, { ...report.example, totalCount: count }).includes('totalCount'), String(count));
  }
  assert.deepEqual(validateReport(report, { ...report.example, totalCount: 50 }, options), []);
});

test('кириллические справочники соответствуют регламенту и мигрируют старые черновики', () => {
  const promotion = getReportDefinition('promotion');
  const migrated = sanitizeReportData(promotion, {
    ...promotion.example,
    applicantGrade: 'K4',
    applicantCorps: 'SSC',
    subjectGrade: 'K2',
    subjectCorps: 'RSC'
  });
  assert.equal(migrated.applicantGrade, 'К4');
  assert.equal(migrated.applicantCorps, 'КУО');
  assert.equal(migrated.subjectGrade, 'К2');
  assert.equal(migrated.subjectCorps, 'КРО');

  const targetGrade = getAllFields(promotion).find((field) => field.id === 'targetGrade');
  const grades = resolveFieldOptions(targetGrade, { targetCorps: 'КУО' });
  assert.equal(grades[0].label, 'КУО-1 — Стажёр');
  assert.equal(grades.at(-1).label, 'КУО-4 — Командир корпуса');
});
