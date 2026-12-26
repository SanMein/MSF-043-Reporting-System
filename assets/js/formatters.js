import { REPORT_DISCLAIMER } from '../data/project.js';
import { getAllFields } from '../data/reports.js';
import { calculateDuration, formatDate, getMoscowTimestamp } from './utils.js';

const MISSING = 'Не заполнено';
const NOT_SPECIFIED = 'Не указано';

function value(data, key, fallback = MISSING) {
  const current = data[key];
  if (Array.isArray(current)) return current.length ? current.join(', ') : fallback;
  if (typeof current === 'number' && Number.isFinite(current)) return String(current);
  return typeof current === 'string' && current.trim() ? current.trim() : fallback;
}

function optionLabel(definition, fieldId, fieldValue, fallback = MISSING) {
  if (!fieldValue) return fallback;
  const field = getAllFields(definition).find((item) => item.id === fieldId);
  return field?.options?.find((option) => option.value === fieldValue)?.label ?? fieldValue;
}

function line(label, fieldValue) {
  return `**${label}:** ${fieldValue}\n`;
}

function block(label, fieldValue, fallback = NOT_SPECIFIED) {
  return `**${label}:**\n${fieldValue?.trim() ? fieldValue.trim() : fallback}\n`;
}

function heading(title) {
  return `\n## ${title}\n\n`;
}

function documentHeader(definition, now) {
  const timestamp = getMoscowTimestamp(now);
  return `# ${definition.title}\n\n`
    + line('Код формы', definition.code)
    + line('Дата заполнения', timestamp.date)
    + line('Время заполнения', `${timestamp.time} (МСК)`);
}

function personSection(title, data, prefix, settings = {}) {
  const { grade = true, corps = true, position = true } = settings;
  let result = heading(title);
  result += line('Позывной', value(data, `${prefix}Callsign`));
  result += line('Идентификатор MSF-D', value(data, `${prefix}Code`));
  if (grade) result += line('Основной грейд', value(data, `${prefix}Grade`));
  if (corps) {
    const corpsValue = data[`${prefix}Corps`] === 'none' ? 'Отсутствует' : value(data, `${prefix}Corps`);
    result += line('Корпус', corpsValue);
  }
  if (position) {
    const positionValue = data[`${prefix}Position`] === 'none' ? 'Отсутствует' : value(data, `${prefix}Position`);
    result += line('Должность', positionValue);
  }
  return result;
}

function signature(data, includePosition = true) {
  const position = data.applicantPosition === 'none' ? 'Отсутствует' : value(data, 'applicantPosition', '');
  const parts = includePosition && position ? [position] : [];
  parts.push(value(data, 'applicantCallsign'), value(data, 'applicantCode'));
  return heading('Подпись заявителя') + parts.join(' | ') + '\n';
}

function documentFooter() {
  return `\n---\n\n_*${REPORT_DISCLAIMER}_*\n`;
}

function formatPromotion(definition, data, now) {
  let output = documentHeader(definition, now);
  output += personSection('Данные заявителя', data, 'applicant');
  output += personSection('Данные представляемого оперативника', data, 'subject', { position: false });
  output += heading('Обстоятельства');
  output += line('Дата операции или мероприятия', formatDate(data.eventDate));
  if (data.basis === 'operation') {
    output += line('Основание', 'Операция');
    output += line('Наименование операции', `«${value(data, 'operationName')}»`);
    output += block('Краткое описание операции', data.operationDescription);
  } else if (data.basis === 'event') {
    output += line('Основание', 'Мероприятие');
    output += line('Тип мероприятия', value(data, 'eventType'));
    output += block('Краткое описание мероприятия', data.eventDescription);
  } else {
    output += line('Основание', MISSING);
  }

  output += heading('Оценка действий');
  output += `В ходе игрового мероприятия оперативник ${value(data, 'subjectCallsign')} проявил следующие качества:\n\n`;
  output += block('Тактическая грамотность', data.tactical, MISSING);
  output += block('Взаимодействие с группой', data.teamwork, MISSING);
  output += block('Владение оружием и снаряжением в игровом сценарии', data.equipment, MISSING);
  output += block('Инициатива и лидерские качества', data.leadership, MISSING);
  output += block('Дополнительные наблюдения', data.extra);

  output += heading('Рекомендация');
  if (data.promotionType === 'combat') {
    output += line('Ходатайство', `Повысить основной боевой грейд: ${value(data, 'subjectGrade')} → ${value(data, 'newGrade')}`);
  } else if (data.promotionType === 'specialized') {
    output += line('Ходатайство', `Повысить уровень корпуса: ${value(data, 'subjectCorps')} → ${value(data, 'targetGrade')}`);
  } else if (data.promotionType === 'initial') {
    output += line('Ходатайство', `Присвоить первичный уровень корпуса: ${value(data, 'targetGrade')}`);
  } else {
    output += line('Ходатайство', MISSING);
  }
  output += block('Обоснование рекомендации', data.justification, MISSING);
  output += signature(data);
  return output + documentFooter();
}

function formatDiscipline(definition, data, now) {
  let output = documentHeader(definition, now);
  output += personSection('Данные заявителя', data, 'applicant');
  output += personSection('Данные оперативника, в отношении которого подаётся рапорт', data, 'subject', { position: false });
  output += heading('Обстоятельства нарушения');
  output += line('Дата инцидента', formatDate(data.incidentDate));
  output += line('Место инцидента', value(data, 'location'));
  output += line('Тип нарушения', optionLabel(definition, 'violationType', data.violationType));
  if (data.violationType === 'reglament') output += line('Пункт регламента', value(data, 'reglamentPoint'));
  if (data.violationType === 'regulation') output += line('Положение', value(data, 'regulationDoc'));
  output += block('Описание нарушения', data.violationDetails, MISSING);

  output += heading('Описание инцидента');
  output += block('Суть нарушения', data.essence, MISSING);
  output += block('Свидетели', data.witnesses);
  output += block('Предшествующие нарушения', data.previousViolations);
  output += block('Объяснения оперативника', data.explanation);

  output += heading('Рекомендация');
  output += line('Вид взыскания', optionLabel(definition, 'penaltyType', data.penaltyType));
  if (data.penaltyType === 'suspension') output += line('Срок отстранения', value(data, 'suspensionTerm'));
  if (data.penaltyType === 'downgrade-combat') {
    output += line('Изменение грейда', `${value(data, 'subjectGrade')} → ${value(data, 'newGrade')}`);
  }
  if (data.penaltyType === 'downgrade-specialized') {
    output += line('Изменение уровня корпуса', `${value(data, 'subjectCorps')} → ${value(data, 'newCorpsGrade')}`);
  }
  if (data.penaltyType === 'revoke-specialized') output += line('Изменение уровня корпуса', `${value(data, 'subjectCorps')} → Отсутствует`);
  output += block('Обоснование рекомендуемой меры', data.justification, MISSING);

  output += heading('Приложения');
  const attachments = Array.isArray(data.attachments) ? data.attachments : [];
  const labels = attachments.map((item) => optionLabel(definition, 'attachments', item)).filter(Boolean);
  output += block('Выбранные материалы', labels.join('\n'));
  output += block('Другие приложения и ссылки', data.attachmentOther);
  output += signature(data);
  return output + documentFooter();
}

function formatTimeOff(definition, data, now, isLeave) {
  let output = documentHeader(definition, now);
  output += personSection('Данные заявителя', data, 'applicant');
  output += heading(isLeave ? 'Период запрашиваемого отпуска' : 'Период отсутствия');
  output += line('Начало', `${formatDate(data.startDate)} | ${value(data, 'startTime', 'ЧЧ:ММ')} (МСК)`);
  output += line('Окончание', `${formatDate(data.endDate)} | ${value(data, 'endTime', 'ЧЧ:ММ')} (МСК)`);
  const calculated = calculateDuration(data.startDate, data.startTime, data.endDate, data.endTime);
  output += line('Продолжительность', calculated || value(data, 'duration', NOT_SPECIFIED));

  output += heading(isLeave ? 'Причина отпуска' : 'Причина отсутствия');
  const category = data.reasonCategory === 'Иное' && data.reasonOther?.trim()
    ? `Иное: ${data.reasonOther.trim()}`
    : optionLabel(definition, 'reasonCategory', data.reasonCategory);
  output += line('Основная категория', category);
  output += block('Детализация причины', data.reasonDetails);

  output += heading('Обязанности на период отсутствия');
  output += line('Уровень доступности', optionLabel(definition, 'availability', data.availability));
  output += line('Необходимость замещения', optionLabel(definition, 'substitutionNeed', data.substitutionNeed));
  if (data.substitutionNeed === 'required') {
    output += heading('Данные замещающего');
    output += line('Позывной', value(data, 'substituteCallsign'));
    output += line('Идентификатор MSF-D', value(data, 'substituteCode'));
    output += line('Грейд', value(data, 'substituteGrade'));
    output += block('Переданные задачи и обязанности', data.substituteTasks, MISSING);
  }
  output += heading('Дополнительная информация');
  output += block('Примечания', data.notes);
  output += signature(data);
  return output + documentFooter();
}

function formatOperation(definition, data, now) {
  let output = documentHeader(definition, now);
  output += personSection('Данные заявителя', data, 'applicant', { grade: false, corps: false });
  output += heading('Данные игровой операции');
  output += line('Наименование операции', `«${value(data, 'operationName')}»`);
  output += line('Код операции', value(data, 'operationCode'));
  output += line('Дата и время', `${formatDate(data.operationDate)} | ${value(data, 'operationTime', 'ЧЧ:ММ')} (МСК)`);
  output += line('Локация или карта', value(data, 'location'));

  output += heading('Состав группы');
  output += block('Участники', data.participants, MISSING);
  output += line('Общая численность', `${value(data, 'totalCount', '?')} чел.`);

  output += heading('Результаты операции');
  output += line('Статус выполнения', optionLabel(definition, 'status', data.status));
  output += block('Задачи операции', data.tasks, MISSING);
  output += block('Достигнутые результаты', data.results, MISSING);

  output += heading('Потери и трофеи в игровом сценарии');
  output += block('Потери со стороны игровой группы', data.losses);
  output += line('Потери противоположной стороны по оценке', value(data, 'enemyLosses', NOT_SPECIFIED));
  output += block('Захваченные трофеи', data.trophies);

  output += heading('Анализ и рекомендации');
  output += block('Проблемы и недостатки', data.problems);
  output += block('Успешные действия', data.successes);
  output += block('Рекомендации на будущее', data.recommendations);

  output += heading('Приложения');
  const attachments = Array.isArray(data.attachments) ? data.attachments : [];
  const labels = attachments.map((item) => optionLabel(definition, 'attachments', item)).filter(Boolean);
  output += block('Выбранные материалы', labels.join('\n'));
  output += block('Ссылки на материалы', data.attachmentLinks);
  output += signature(data);
  return output + documentFooter();
}

export function formatReport(definition, data, { now = new Date() } = {}) {
  switch (definition.formatter) {
    case 'promotion': return formatPromotion(definition, data, now);
    case 'discipline': return formatDiscipline(definition, data, now);
    case 'absence': return formatTimeOff(definition, data, now, false);
    case 'leave': return formatTimeOff(definition, data, now, true);
    case 'operation': return formatOperation(definition, data, now);
    default: throw new Error(`Неизвестный форматёр «${definition.formatter}». Проверьте справочник форм.`);
  }
}
