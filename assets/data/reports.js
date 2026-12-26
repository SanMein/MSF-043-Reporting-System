const MSF_CODE_PATTERN = '^MSF-D-[0-9]{6}-[0-9]$';

const GRADES = ['Ку', 'К1', 'К2', 'К3', 'К4', 'К5', 'К6'].map((value) => ({ value, label: value }));
const COMBAT_GRADES = ['К1', 'К2', 'К3', 'К4', 'К5', 'К6'].map((value) => ({ value, label: value }));
const CORPS = ['КУО', 'КРО', 'КМО', 'КТО', 'КВС'].map((value) => ({ value, label: value }));
const CORPS_WITH_NONE = [{ value: 'none', label: 'Отсутствует' }, ...CORPS];
const POSITIONS = ['Модератор', 'Инструктор', 'Аналитик', 'Логист', 'Командир отделения', 'Командир взвода', 'Начальник штаба', 'Заместитель командира'].map((value) => ({ value, label: value }));
const POSITIONS_WITH_NONE = [{ value: 'none', label: 'Отсутствует' }, ...POSITIONS];

const CORPS_GRADES = {
  КУО: ['КУО-1', 'КУО-2', 'КУО-3', 'КУО-4'],
  КРО: ['КРО-1', 'КРО-2', 'КРО-3', 'КРО-4'],
  КМО: ['КМО-1', 'КМО-2', 'КМО-3'],
  КТО: ['КТО-1', 'КТО-2', 'КТО-3', 'КТО-4'],
  КВС: ['КВС-1', 'КВС-2', 'КВС-3']
};

const CORPS_ROLES = {
  'КУО-1': 'Стажёр',
  'КУО-2': 'Штурмовик',
  'КУО-3': 'Пулемётчик',
  'КУО-4': 'Командир корпуса',
  'КРО-1': 'Разведчик',
  'КРО-2': 'Снайпер',
  'КРО-3': 'Марксман',
  'КРО-4': 'Командир корпуса',
  'КМО-1': 'Санитар',
  'КМО-2': 'Парамедик',
  'КМО-3': 'Командир корпуса',
  'КТО-1': 'Механик',
  'КТО-2': 'Инженер',
  'КТО-3': 'Пилот',
  'КТО-4': 'Командир корпуса',
  'КВС-1': 'Офицер по связям с общественностью',
  'КВС-2': 'Офицер по оперативным связям',
  'КВС-3': 'Дипломатический офицер'
};

const LEGACY_CORPS = { КУО: 'SSC', КРО: 'RSC', КМО: 'MSC', КТО: 'TSC', КВС: 'ERS' };
const LEGACY_SELECT_VALUES = { Ku: 'Ку', K1: 'К1', K2: 'К2', K3: 'К3', K4: 'К4', K5: 'К5', K6: 'К6' };
for (const [corps, legacyCorps] of Object.entries(LEGACY_CORPS)) {
  LEGACY_SELECT_VALUES[legacyCorps] = corps;
  for (const grade of CORPS_GRADES[corps]) {
    LEGACY_SELECT_VALUES[grade.replace(corps, legacyCorps)] = grade;
  }
}

export function normalizeSelectValue(value) {
  return LEGACY_SELECT_VALUES[value] ?? value;
}

const options = (values) => values.map((value) => ({ value, label: value }));
const corpsGradeOptions = (corps) => (CORPS_GRADES[corps] ?? []).map((value) => ({
  value,
  label: `${value} — ${CORPS_ROLES[value]}`
}));

function text(id, label, settings = {}) {
  return { id, label, type: 'text', ...settings };
}

function textarea(id, label, settings = {}) {
  return { id, label, type: 'textarea', rows: 3, ...settings };
}

function select(id, label, choices, settings = {}) {
  return { id, label, type: 'select', options: choices, ...settings };
}

function date(id, label, settings = {}) {
  return { id, label, type: 'date', ...settings };
}

function time(id, label, settings = {}) {
  return { id, label, type: 'time', ...settings };
}

function personFields(prefix, settings = {}) {
  const {
    includeGrade = true,
    includeCorps = true,
    includePosition = true,
    withNone = false,
    positionRequired = true
  } = settings;
  const fields = [
    text(`${prefix}Callsign`, 'Позывной', {
      required: true,
      minLength: 2,
      maxLength: 24,
      placeholder: 'Например, HAWK',
      autocomplete: 'off'
    }),
    text(`${prefix}Code`, 'Идентификатор MSF-D', {
      required: true,
      pattern: MSF_CODE_PATTERN,
      maxLength: 14,
      placeholder: 'MSF-D-123456-7',
      help: 'Игровой идентификатор в формате MSF-D-123456-7.',
      autocapitalize: 'characters'
    })
  ];

  if (includeGrade) {
    fields.push(select(`${prefix}Grade`, 'Основной грейд', GRADES, { required: true }));
  }
  if (includeCorps) {
    fields.push(select(`${prefix}Corps`, 'Корпус', withNone ? CORPS_WITH_NONE : CORPS, {
      required: true,
      defaultValue: withNone ? 'none' : ''
    }));
  }
  if (includePosition) {
    fields.push(select(`${prefix}Position`, 'Должность', withNone ? POSITIONS_WITH_NONE : POSITIONS, {
      required: positionRequired,
      defaultValue: withNone ? 'none' : ''
    }));
  }
  return fields;
}

function substitutionFields(prefix) {
  const visibleWhen = { field: 'substitutionNeed', equals: 'required' };
  return [
    select('substitutionNeed', 'Необходимость замещения', [
      { value: 'not-needed', label: 'Замещение не требуется' },
      { value: 'required', label: 'Требуется замещение' },
      { value: 'command', label: 'Оставляю на усмотрение командования' }
    ], { required: true, defaultValue: 'not-needed' }),
    text('substituteCallsign', 'Позывной замещающего', { required: true, maxLength: 24, visibleWhen }),
    text('substituteCode', 'Идентификатор замещающего', {
      required: true,
      pattern: MSF_CODE_PATTERN,
      maxLength: 14,
      placeholder: 'MSF-D-123456-7',
      visibleWhen
    }),
    text('substituteGrade', 'Грейд замещающего', {
      required: true,
      maxLength: 32,
      placeholder: 'Например, К3 / КУО-2',
      visibleWhen
    }),
    textarea('substituteTasks', 'Переданные задачи и обязанности', {
      required: true,
      maxLength: 512,
      visibleWhen
    })
  ];
}

const ATTACHMENT_OPTIONS = [
  { value: 'screenshots', label: 'Скриншоты или видео' },
  { value: 'logs', label: 'Журнал событий' },
  { value: 'witnesses', label: 'Свидетельские показания' },
  { value: 'mission', label: 'Выписка из журнала миссии' }
];

const promotion = {
  id: 'promotion',
  code: '05-REP-PROM',
  title: 'Рапорт о предоставлении к повышению',
  shortTitle: 'Повышение',
  description: 'Подготовить ходатайство о повышении грейда или уровня корпуса по результатам игрового мероприятия.',
  minAccess: 'gamma',
  formatter: 'promotion',
  sections: [
    { id: 'applicant', title: 'Данные заявителя', fields: personFields('applicant') },
    { id: 'subject', title: 'Данные представляемого оперативника', fields: personFields('subject', { includePosition: false, withNone: true }) },
    {
      id: 'circumstances',
      title: 'Обстоятельства',
      fields: [
        date('eventDate', 'Дата операции или мероприятия', { required: true, validatePast: true }),
        select('basis', 'Основание', [
          { value: 'operation', label: 'Операция' },
          { value: 'event', label: 'Мероприятие' }
        ], { required: true }),
        text('operationName', 'Наименование операции', {
          required: true, maxLength: 64, visibleWhen: { field: 'basis', equals: 'operation' }
        }),
        textarea('operationDescription', 'Краткое описание операции', {
          required: true, maxLength: 256, visibleWhen: { field: 'basis', equals: 'operation' }
        }),
        select('eventType', 'Тип мероприятия', options(['Тренировка', 'Рейд', 'Аттестация', 'Иное']), {
          required: true, visibleWhen: { field: 'basis', equals: 'event' }
        }),
        textarea('eventDescription', 'Краткое описание мероприятия', {
          required: true, maxLength: 256, visibleWhen: { field: 'basis', equals: 'event' }
        })
      ]
    },
    {
      id: 'assessment',
      title: 'Оценка действий',
      fields: [
        textarea('tactical', 'Тактическая грамотность', { required: true, maxLength: 256 }),
        textarea('teamwork', 'Взаимодействие с группой', { required: true, maxLength: 256 }),
        textarea('equipment', 'Владение оружием и снаряжением', { required: true, maxLength: 256 }),
        textarea('leadership', 'Инициатива и лидерские качества', { required: true, maxLength: 256 }),
        textarea('extra', 'Дополнительные наблюдения', { maxLength: 256, required: false })
      ]
    },
    {
      id: 'recommendation',
      title: 'Рекомендация',
      fields: [
        select('promotionType', 'Тип повышения', [
          { value: 'combat', label: 'Повышение основного боевого грейда' },
          { value: 'specialized', label: 'Повышение уровня корпуса' },
          { value: 'initial', label: 'Присвоение первичного уровня корпуса' }
        ], { required: true }),
        select('newGrade', 'Новый основной грейд', COMBAT_GRADES, {
          required: true, visibleWhen: { field: 'promotionType', equals: 'combat' }
        }),
        select('targetCorps', 'Корпус для повышения', CORPS, {
          required: true,
          visibleWhen: { field: 'promotionType', equals: ['specialized', 'initial'] }
        }),
        select('targetGrade', 'Новый уровень корпуса', [], {
          required: true,
          visibleWhen: { field: 'promotionType', equals: ['specialized', 'initial'] },
          optionsBy: { field: 'targetCorps', resolve: 'corpsGrades' }
        }),
        textarea('justification', 'Обоснование рекомендации', { required: true, minLength: 20, maxLength: 512 })
      ]
    }
  ],
  example: {
    applicantCallsign: 'HAWK', applicantCode: 'MSF-D-123456-7', applicantGrade: 'К4', applicantCorps: 'КУО', applicantPosition: 'Инструктор',
    subjectCallsign: 'WOLF', subjectCode: 'MSF-D-234567-8', subjectGrade: 'К2', subjectCorps: 'КРО',
    eventDate: '2026-12-20', basis: 'operation', operationName: 'Стальной кулак', operationDescription: 'Учебная операция игрового сообщества на карте Reserve.',
    tactical: 'Своевременно менял позицию и передавал информацию группе.',
    teamwork: 'Согласовывал действия с командой и прикрывал союзников.',
    equipment: 'Уверенно применял доступное снаряжение в игровом сценарии.',
    leadership: 'Предложил план эвакуации и организовал его выполнение.',
    extra: 'Нарушений игрового регламента не зафиксировано.',
    promotionType: 'combat', newGrade: 'К3', justification: 'Оперативник стабильно выполнил учебные задачи и показал готовность к следующему грейду.'
  }
};

const discipline = {
  id: 'discipline',
  code: '05-REP-DISC',
  title: 'Рапорт о дисциплинарном взыскании или понижении',
  shortTitle: 'Дисциплинарное взыскание',
  description: 'Оформить описание игрового нарушения и рекомендацию о дисциплинарной мере.',
  minAccess: 'gamma',
  formatter: 'discipline',
  sections: [
    { id: 'applicant', title: 'Данные заявителя', fields: personFields('applicant') },
    { id: 'subject', title: 'Данные оперативника, в отношении которого подаётся рапорт', fields: personFields('subject', { includePosition: false, withNone: true }) },
    {
      id: 'incident',
      title: 'Обстоятельства нарушения',
      fields: [
        date('incidentDate', 'Дата инцидента', { required: true, validatePast: true }),
        text('location', 'Место инцидента', { required: true, maxLength: 128, placeholder: 'Игровая карта или канал сообщества' }),
        select('violationType', 'Тип нарушения', [
          { value: 'reglament', label: 'Нарушение пункта регламента' },
          { value: 'regulation', label: 'Нарушение положения' },
          { value: 'order', label: 'Неисполнение приказа руководителя' },
          { value: 'desertion', label: 'Самовольное оставление игровой операции' },
          { value: 'reputation', label: 'Ущерб репутации игрового сообщества' },
          { value: 'other', label: 'Иное' }
        ], { required: true }),
        text('reglamentPoint', 'Пункт регламента', {
          required: true, maxLength: 16, visibleWhen: { field: 'violationType', equals: 'reglament' }, placeholder: 'Например, 3.2'
        }),
        text('regulationDoc', 'Название положения', {
          required: true, maxLength: 128, visibleWhen: { field: 'violationType', equals: 'regulation' }
        }),
        textarea('violationDetails', 'Описание нарушения', { required: true, minLength: 20, maxLength: 512 })
      ]
    },
    {
      id: 'description',
      title: 'Описание инцидента',
      fields: [
        textarea('essence', 'Суть нарушения', { required: true, minLength: 20, maxLength: 512 }),
        textarea('witnesses', 'Свидетели', { maxLength: 512, help: 'Укажите игровые позывные и идентификаторы, если они необходимы.' }),
        textarea('previousViolations', 'Предшествующие нарушения', { maxLength: 256 }),
        textarea('explanation', 'Объяснения оперативника', { maxLength: 256 })
      ]
    },
    {
      id: 'recommendation',
      title: 'Рекомендация',
      fields: [
        select('penaltyType', 'Вид взыскания', [
          { value: 'suspension', label: 'Временное отстранение от игровых операций' },
          { value: 'downgrade-combat', label: 'Понижение основного боевого грейда' },
          { value: 'downgrade-specialized', label: 'Понижение уровня корпуса' },
          { value: 'revoke-specialized', label: 'Лишение уровня корпуса' },
          { value: 'ku-status', label: 'Перевод в статус Ку с повторной аттестацией' },
          { value: 'expulsion', label: 'Исключение из игрового сообщества' }
        ], { required: true }),
        text('suspensionTerm', 'Срок отстранения', {
          required: true, maxLength: 64, visibleWhen: { field: 'penaltyType', equals: 'suspension' }, placeholder: 'Например, 7 игровых дней'
        }),
        select('newGrade', 'Новый основной грейд', GRADES, {
          required: true, visibleWhen: { field: 'penaltyType', equals: 'downgrade-combat' }
        }),
        select('newCorpsGrade', 'Новый уровень корпуса', [], {
          required: true,
          visibleWhen: { field: 'penaltyType', equals: 'downgrade-specialized' },
          optionsBy: { field: 'subjectCorps', resolve: 'corpsGrades' }
        }),
        textarea('justification', 'Обоснование рекомендуемой меры', { required: true, minLength: 20, maxLength: 512 })
      ]
    },
    {
      id: 'attachments',
      title: 'Приложения',
      fields: [
        { id: 'attachments', label: 'Материалов к рапорту', type: 'checkboxes', options: ATTACHMENT_OPTIONS, defaultValue: [] },
        textarea('attachmentOther', 'Другие приложения и ссылки', { maxLength: 512 })
      ]
    }
  ],
  example: {
    applicantCallsign: 'HAWK', applicantCode: 'MSF-D-123456-7', applicantGrade: 'К4', applicantCorps: 'КУО', applicantPosition: 'Модератор',
    subjectCallsign: 'WOLF', subjectCode: 'MSF-D-234567-8', subjectGrade: 'К3', subjectCorps: 'КРО',
    incidentDate: '2026-12-21', location: 'Голосовой канал игрового сообщества', violationType: 'reglament', reglamentPoint: '3.2',
    violationDetails: 'Оперативник неоднократно игнорировал указания руководителя учебной группы.',
    essence: 'Во время учебного сценария были нарушены согласованные правила взаимодействия.',
    witnesses: 'RAVEN | MSF-D-345678-9 | К2', previousViolations: 'Не зафиксированы', explanation: 'Оперативник подтвердил получение указания.',
    penaltyType: 'suspension', suspensionTerm: '3 игровых дня', justification: 'Мера соответствует характеру нарушения в рамках правил игрового сообщества.',
    attachments: ['logs'], attachmentOther: ''
  }
};

function timeOffSections(kind) {
  const isLeave = kind === 'leave';
  return [
    { id: 'applicant', title: 'Данные заявителя', fields: personFields('applicant', { withNone: true, positionRequired: false }) },
    {
      id: 'period',
      title: isLeave ? 'Период запрашиваемого отпуска' : 'Период отсутствия',
      fields: [
        date('startDate', 'Дата начала', { required: true }),
        time('startTime', 'Время начала', { required: true }),
        date('endDate', 'Дата окончания', { required: true }),
        time('endTime', 'Время окончания', { required: true }),
        text('duration', 'Ориентировочная продолжительность', {
          maxLength: 64,
          help: 'Необязательное поле. Если даты заполнены, продолжительность вычисляется автоматически.'
        })
      ]
    },
    {
      id: 'reason',
      title: isLeave ? 'Причина отпуска' : 'Причина отсутствия',
      fields: [
        select('reasonCategory', 'Основная категория', options([
          'Личные обстоятельства', 'Медицинская необходимость', 'Техническая невозможность',
          'Логистическая невозможность', 'Учебная или рабочая занятость', 'Иное'
        ]), { required: true }),
        text('reasonOther', 'Уточнение категории', {
          required: true, maxLength: 128, visibleWhen: { field: 'reasonCategory', equals: 'Иное' }
        }),
        textarea('reasonDetails', 'Детализация причины', {
          maxLength: 256,
          help: 'Личные подробности можно не указывать. Достаточно формулировки «По семейным обстоятельствам».'
        })
      ]
    },
    {
      id: 'duties',
      title: 'Обязанности на период отсутствия',
      fields: [
        select('availability', 'Уровень доступности', [
          { value: 'unavailable', label: 'Полное отсутствие' },
          { value: 'partial', label: 'Частичное присутствие без участия в операциях' },
          { value: 'remote', label: 'Дистанционное выполнение административных задач' }
        ], { required: true }),
        ...substitutionFields(kind)
      ]
    },
    {
      id: 'notes',
      title: 'Дополнительная информация',
      fields: [textarea('notes', 'Примечания', { maxLength: 256 })]
    }
  ];
}

const timeOffExample = {
  applicantCallsign: 'CLOAKER', applicantCode: 'MSF-D-456789-0', applicantGrade: 'К3', applicantCorps: 'КМО', applicantPosition: 'Аналитик',
  startDate: '2026-12-28', startTime: '10:00', endDate: '2026-12-30', endTime: '18:00', duration: '',
  reasonCategory: 'Личные обстоятельства', reasonDetails: 'По семейным обстоятельствам.', availability: 'unavailable',
  substitutionNeed: 'required', substituteCallsign: 'RAVEN', substituteCode: 'MSF-D-345678-9', substituteGrade: 'К2 / КМО-2',
  substituteTasks: 'Проверка игровых журналов.\nПодготовка сводки для руководителя.', notes: 'Пример заполнения содержит вымышленные данные.'
};

const absence = {
  id: 'absence',
  code: '05-REP-ABS',
  title: 'Рапорт об отсутствии',
  shortTitle: 'Отсутствие',
  description: 'Уведомить игровое командование о периоде отсутствия и порядке замещения обязанностей.',
  minAccess: 'delta',
  formatter: 'absence',
  sections: timeOffSections('absence'),
  example: { ...timeOffExample }
};

const leave = {
  id: 'leave',
  code: '05-REP-LVE',
  title: 'Рапорт об отпуске',
  shortTitle: 'Отпуск',
  description: 'Подать игровой запрос на отпуск с указанием периода, доступности и замещения.',
  minAccess: 'delta',
  formatter: 'leave',
  sections: timeOffSections('leave'),
  example: {
    ...timeOffExample,
    startDate: '2027-01-10', startTime: '09:00', endDate: '2027-01-17', endTime: '20:00',
    reasonCategory: 'Учебная или рабочая занятость', substitutionNeed: 'not-needed',
    substituteCallsign: '', substituteCode: '', substituteGrade: '', substituteTasks: ''
  }
};

const operation = {
  id: 'operation',
  code: '05-REP-OPR',
  title: 'Рапорт о результате операции',
  shortTitle: 'Результат операции',
  description: 'Составить игровой отчёт о задачах, участниках и результатах проведённой операции.',
  minAccess: 'gamma',
  formatter: 'operation',
  sections: [
    {
      id: 'applicant',
      title: 'Данные заявителя',
      fields: [
        ...personFields('applicant', { includeGrade: false, includeCorps: false, includePosition: false }),
        select('applicantPosition', 'Должность', options(['Командир отделения', 'Командир взвода', 'Начальник штаба', 'Заместитель командира']), { required: true })
      ]
    },
    {
      id: 'operation',
      title: 'Данные операции',
      fields: [
        text('operationName', 'Наименование операции', { required: true, maxLength: 64 }),
        text('operationCode', 'Код операции', { required: true, maxLength: 16, placeholder: 'OP-0431' }),
        date('operationDate', 'Дата проведения', { required: true, validatePast: true }),
        time('operationTime', 'Время проведения', { required: true }),
        text('location', 'Локация или карта', { required: true, maxLength: 128 })
      ]
    },
    {
      id: 'group',
      title: 'Состав группы',
      fields: [
        textarea('participants', 'Участники', {
          required: true,
          maxLength: 2048,
          rows: 5,
          help: 'По одному участнику на строку: позывной | идентификатор | грейд.'
        }),
        {
          id: 'totalCount', label: 'Общая численность группы', type: 'number', required: true,
          min: 1, max: 50, step: 1, placeholder: 'От 1 до 50'
        }
      ]
    },
    {
      id: 'results',
      title: 'Результаты операции',
      fields: [
        select('status', 'Статус выполнения', options([
          'Выполнена — все задачи завершены',
          'Выполнена частично — часть задач не завершена',
          'Не выполнена — задачи не завершены',
          'Прервана — операция остановлена по техническим причинам'
        ]), { required: true }),
        textarea('tasks', 'Задачи операции', { required: true, minLength: 10, maxLength: 1024 }),
        textarea('results', 'Достигнутые результаты', { required: true, minLength: 10, maxLength: 1024 })
      ]
    },
    {
      id: 'losses',
      title: 'Потери и трофеи в игровом сценарии',
      fields: [
        textarea('losses', 'Потери со стороны игровой группы', { maxLength: 512 }),
        text('enemyLosses', 'Потери противоположной стороны по оценке', { maxLength: 256 }),
        textarea('trophies', 'Захваченные трофеи', { maxLength: 512 })
      ]
    },
    {
      id: 'analysis',
      title: 'Анализ и рекомендации',
      fields: [
        textarea('problems', 'Проблемы и недостатки', { maxLength: 512 }),
        textarea('successes', 'Успешные действия', { maxLength: 512 }),
        textarea('recommendations', 'Рекомендации на будущее', { maxLength: 512 })
      ]
    },
    {
      id: 'attachments',
      title: 'Приложения',
      fields: [
        {
          id: 'attachments', label: 'Материалы к рапорту', type: 'checkboxes',
          options: [
            { value: 'screenshots', label: 'Скриншоты или видео' },
            { value: 'logs', label: 'Журнал боя' },
            { value: 'replay', label: 'Запись повтора' },
            { value: 'mission', label: 'Журнал миссии' }
          ],
          defaultValue: []
        },
        textarea('attachmentLinks', 'Ссылки на материалы', { maxLength: 1024 })
      ]
    }
  ],
  example: {
    applicantCallsign: 'HAWK', applicantCode: 'MSF-D-123456-7', applicantPosition: 'Командир отделения',
    operationName: 'Чистилище', operationCode: 'OP-0431', operationDate: '2026-12-22', operationTime: '19:30', location: 'Игровая карта Customs',
    participants: 'HAWK | MSF-D-123456-7 | К4/КУО\nWOLF | MSF-D-234567-8 | К3/КРО\nRAVEN | MSF-D-345678-9 | К2/КМО',
    totalCount: 3, status: 'Выполнена — все задачи завершены',
    tasks: '1. Провести разведку игрового объекта.\n2. Вернуться на точку эвакуации.',
    results: 'Объект обследован, группа вернулась без потерь.',
    losses: 'Отсутствуют', enemyLosses: 'Нет данных', trophies: 'Отсутствуют',
    problems: 'Задержка при передаче координат.', successes: 'Согласованные действия группы.',
    recommendations: 'Заранее проверять игровые каналы связи.', attachments: ['screenshots', 'mission'], attachmentLinks: ''
  }
};

// Опечатка в демонстрационных данных не должна попадать в интерфейс.
promotion.example.justification = 'Оперативник стабильно выполнил учебные задачи и показал готовность к следующему грейду.';

export const REPORT_DEFINITIONS = [promotion, discipline, absence, leave, operation];

export function getReportDefinition(id) {
  return REPORT_DEFINITIONS.find((report) => report.id === id);
}

export function getAllFields(definition) {
  return definition.sections.flatMap((section) => section.fields);
}

export function getFieldDefinition(definition, fieldId) {
  return getAllFields(definition).find((field) => field.id === fieldId);
}

export function resolveFieldOptions(field, data) {
  if (!field.optionsBy) return field.options ?? [];
  const sourceValue = data[field.optionsBy.field];
  if (field.optionsBy.resolve === 'corpsGrades') return corpsGradeOptions(sourceValue);
  return [];
}

export function createEmptyReportData(definition) {
  const data = {};
  for (const field of getAllFields(definition)) {
    if (field.type === 'checkboxes') data[field.id] = [...(field.defaultValue ?? [])];
    else data[field.id] = field.defaultValue ?? '';
  }
  return data;
}
