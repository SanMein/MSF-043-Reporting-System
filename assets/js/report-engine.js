import { createEmptyReportData, getAllFields, normalizeSelectValue, resolveFieldOptions } from '../data/reports.js';
import { formatReport } from './formatters.js';
import { getMoscowTimestamp, parseDateTime } from './utils.js';

const GRADE_RANK = { Ку: 0, К1: 1, К2: 2, К3: 3, К4: 4, К5: 5, К6: 6 };

export function isFieldVisible(field, data) {
  if (!field.visibleWhen) return true;
  const actual = data[field.visibleWhen.field];
  const expected = field.visibleWhen.equals;
  return Array.isArray(expected) ? expected.includes(actual) : actual === expected;
}

export function sanitizeReportData(definition, input = {}) {
  const data = createEmptyReportData(definition);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return data;

  for (const field of getAllFields(definition)) {
    const candidate = input[field.id];
    if (field.type === 'checkboxes') {
      const allowed = new Set((field.options ?? []).map((option) => option.value));
      data[field.id] = Array.isArray(candidate)
        ? [...new Set(candidate.filter((item) => typeof item === 'string' && allowed.has(item)))]
        : [...(field.defaultValue ?? [])];
      continue;
    }
    if (field.type === 'number') {
      if (candidate === '' || candidate === null || candidate === undefined) data[field.id] = '';
      else {
        const number = Number(candidate);
        data[field.id] = Number.isFinite(number) ? number : '';
      }
      continue;
    }
    if (typeof candidate !== 'string' && typeof candidate !== 'number') continue;
    let current = String(candidate);
    if (field.type !== 'textarea') current = current.replace(/[\r\n]+/g, ' ');
    if (field.maxLength) current = current.slice(0, field.maxLength);
    if (field.type === 'select') current = normalizeSelectValue(current);
    data[field.id] = current;
  }
  return data;
}

function isEmpty(field, current) {
  if (field.type === 'checkboxes') return !Array.isArray(current) || current.length === 0;
  if (field.type === 'number') return current === '' || current === null || current === undefined;
  return typeof current !== 'string' || current.trim() === '';
}

export function validateField(definition, field, data, { now = new Date() } = {}) {
  if (!isFieldVisible(field, data)) return '';
  const current = data[field.id];
  const label = field.label.toLowerCase();

  if (field.required && isEmpty(field, current)) {
    return `Поле «${field.label}» обязательно. Заполните его перед копированием или выгрузкой.`;
  }
  if (isEmpty(field, current)) return '';

  if (typeof current === 'string') {
    const normalized = current.trim();
    if (field.minLength && normalized.length < field.minLength) {
      return `Поле «${field.label}» содержит меньше ${field.minLength} символов. Добавьте недостающее пояснение.`;
    }
    if (field.maxLength && current.length > field.maxLength) {
      return `Поле «${field.label}» превышает лимит ${field.maxLength} символов. Сократите текст.`;
    }
    if (field.pattern && !(new RegExp(field.pattern).test(normalized))) {
      return `Поле «${field.label}» имеет неверный формат. Используйте формат MSF-D-123456-7.`;
    }
    if (field.type === 'date' && !parseDateTime(current, '00:00')) {
      return `Поле «${field.label}» содержит несуществующую дату. Выберите дату в календаре.`;
    }
    if (field.validatePast && typeof current === 'string') {
      const today = getMoscowTimestamp(now).inputDate;
      if (current > today) {
        return `Поле «${label}» содержит будущую дату. Укажите дату не позднее текущего дня по московскому времени.`;
      }
    }
  }

  if (field.type === 'number') {
    const number = Number(current);
    if (!Number.isFinite(number)) return `Поле «${field.label}» должно содержать число. Введите числовое значение.`;
    if (field.min !== undefined && number < field.min) return `Поле «${field.label}» меньше допустимого значения ${field.min}. Увеличьте значение.`;
    if (field.max !== undefined && number > field.max) return `Поле «${field.label}» больше допустимого значения ${field.max}. Уменьшите значение.`;
    if (field.step === 1 && !Number.isInteger(number)) return `Поле «${field.label}» должно быть целым числом. Уберите дробную часть.`;
  }

  if (field.type === 'select') {
    const allowed = resolveFieldOptions(field, data).map((option) => option.value);
    if (!allowed.includes(current)) {
      return `Поле «${field.label}» содержит недоступное значение. Выберите вариант из списка.`;
    }
  }
  return '';
}

export function validateReport(definition, input, options = {}) {
  const data = sanitizeReportData(definition, input);
  const errors = [];
  for (const field of getAllFields(definition)) {
    const message = validateField(definition, field, data, options);
    if (message) errors.push({ fieldId: field.id, message });
  }

  const addError = (fieldId, message) => {
    if (!errors.some((error) => error.fieldId === fieldId)) errors.push({ fieldId, message });
  };

  if (['absence', 'leave'].includes(definition.id)) {
    const start = parseDateTime(data.startDate, data.startTime);
    const end = parseDateTime(data.endDate, data.endTime);
    if (Number.isFinite(start) && Number.isFinite(end) && end < start) {
      addError('endDate', 'Окончание периода раньше начала. Измените дату или время окончания.');
    }
  }

  if (definition.id === 'promotion' && data.promotionType === 'combat') {
    const current = GRADE_RANK[data.subjectGrade];
    const next = GRADE_RANK[data.newGrade];
    if (current !== undefined && next !== undefined && next <= current) {
      addError('newGrade', 'Новый грейд не выше текущего. Выберите более высокий грейд или измените тип рекомендации.');
    }
  }

  if (definition.id === 'discipline' && data.penaltyType === 'downgrade-combat') {
    const current = GRADE_RANK[data.subjectGrade];
    const next = GRADE_RANK[data.newGrade];
    if (current !== undefined && next !== undefined && next >= current) {
      addError('newGrade', 'Новый грейд не ниже текущего. Выберите более низкий грейд или измените вид взыскания.');
    }
  }

  return errors;
}

export function getCompletion(definition, input) {
  const data = sanitizeReportData(definition, input);
  const required = getAllFields(definition).filter((field) => field.required && isFieldVisible(field, data));
  const completed = required.filter((field) => !isEmpty(field, data[field.id])).length;
  return {
    completed,
    total: required.length,
    percent: required.length ? Math.round((completed / required.length) * 100) : 100
  };
}

export function createReportText(definition, input, options = {}) {
  const data = sanitizeReportData(definition, input);
  return formatReport(definition, data, options);
}
