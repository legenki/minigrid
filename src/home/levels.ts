import { LevelDef } from './types';

export const LEVELS: LevelDef[] = [
  // =========================================================================
  // LEVEL 1 — Studio Apartment (Master Switch basics + 3 DIN slots)
  // =========================================================================
  {
    id: 1,
    title: 'Студия у метро',
    subtitle: 'Уровень 01 · Мастер-выключатель',
    brief:
      'Спроектируйте щиток на 3 слота. Когда хозяин щёлкает Мастер-выключатель (KM1) у двери, Wi-Fi и Холодильник должны остаться работать, а всё остальное — отключиться.',
    hint: 'Создайте 1 автомат 10A/16A на «Неотключаемой» шине (Wi-Fi + Холодильник = 5A) и 2 автомата на «Отключаемой» шине (разделите 21A на 2 группы, например 16A + 5A).',
    floors: 1,
    maxDinSlots: 3,
    mainBreakerAmps: 32,
    maxRiserLines: null,
    availableRails: ['ALWAYS_ON', 'MASTER_OFF'],
    availableModules: ['MCB_10', 'MCB_16'],
    panelPos: { x: 225, y: 245 },
    corridorY1: 245,
    rooms: [
      { id: 'hall', name: 'ПРИХОЖАЯ', floor: 1, x: 160, y: 70, w: 190, h: 350, doorX: 350, doorY: 245, doorDir: 'E' },
      { id: 'bath', name: 'САНУЗЕЛ', floor: 1, x: 350, y: 70, w: 230, h: 150, doorX: 460, doorY: 220, doorDir: 'S' },
      { id: 'kitchen', name: 'КУХНЯ-НИША', floor: 1, x: 580, y: 70, w: 360, h: 150, doorX: 700, doorY: 220, doorDir: 'S' },
      { id: 'living', name: 'ГОСТИНАЯ', floor: 1, x: 350, y: 270, w: 590, h: 150, doorX: 500, doorY: 270, doorDir: 'N' },
    ],
    appliances: [
      { id: 'wifi', name: 'Wi-Fi роутер', shortName: 'Wi-Fi', icon: '📶', roomId: 'hall', floor: 1, x: 255, y: 145, amps: 1, behavior: 'ALWAYS_ON' },
      { id: 'bath_light', name: 'Свет и вытяжка с/у', shortName: 'Свет с/у', icon: '💡', roomId: 'bath', floor: 1, x: 465, y: 145, amps: 2, behavior: 'MASTER_OFF' },
      { id: 'fridge', name: 'Холодильник', shortName: 'Холодильник', icon: '❄', roomId: 'kitchen', floor: 1, x: 675, y: 145, amps: 4, behavior: 'ALWAYS_ON' },
      { id: 'kettle', name: 'Розетки кухни (чайник)', shortName: 'Кухня', icon: '☕', roomId: 'kitchen', floor: 1, x: 845, y: 145, amps: 10, behavior: 'MASTER_OFF' },
      { id: 'living_sockets', name: 'Розетки гостиной (ТВ)', shortName: 'Розетки ТВ', icon: '📺', roomId: 'living', floor: 1, x: 510, y: 345, amps: 6, behavior: 'MASTER_OFF' },
      { id: 'living_light', name: 'Освещение студии', shortName: 'Свет', icon: '💡', roomId: 'living', floor: 1, x: 775, y: 345, amps: 3, behavior: 'MASTER_OFF' },
    ],
    scenarios: [
      { id: 'peak', title: 'Вечерний пик', description: 'Все приборы включены одновременно. Ни один автомат не должен выбить.', kind: 'PEAK_LOAD' },
      { id: 'master', title: 'Мастер-выкл OFF', description: 'KM1 отключён: работают только Wi-Fi и Холодильник.', kind: 'MASTER_OFF' },
    ],
  },

  // =========================================================================
  // LEVEL 2 — Euro-2br Apartment (Tight bin-packing into 4 DIN slots)
  // =========================================================================
  {
    id: 2,
    title: 'Евродвушка: Вечерний пик',
    subtitle: 'Уровень 02 · Баланс токов и лимит слотов',
    brief:
      'В щитке всего 4 слота! Оставьте работать Wi-Fi, Холодильник и Аквариум при Мастер-OFF. Остальные 5 линий (44 A суммарно) нужно упаковать в 3 автомата по 16 A без перегруза.',
    hint: 'Неотключаемая (1 слот): Wi-Fi (2A) + Холодильник (4A) + Аквариум (3A) = 9A. Отключаемые (3 слота по 16A): Духовка (14A) отдельно; Чайник (11A) + Свет (4A) = 15A; Кондиционер (9A) + ПК (6A) = 15A.',
    floors: 1,
    maxDinSlots: 4,
    mainBreakerAmps: 63,
    maxRiserLines: null,
    availableRails: ['ALWAYS_ON', 'MASTER_OFF'],
    availableModules: ['MCB_10', 'MCB_16'],
    panelPos: { x: 200, y: 250 },
    corridorY1: 250,
    rooms: [
      { id: 'hall', name: 'ПРИХОЖАЯ', floor: 1, x: 140, y: 65, w: 170, h: 370, doorX: 310, doorY: 250, doorDir: 'E' },
      { id: 'kitchen', name: 'КУХНЯ-ГОСТИНАЯ', floor: 1, x: 310, y: 65, w: 430, h: 160, doorX: 480, doorY: 225, doorDir: 'S' },
      { id: 'office', name: 'КАБИНЕТ', floor: 1, x: 740, y: 65, w: 240, h: 160, doorX: 830, doorY: 225, doorDir: 'S' },
      { id: 'bedroom', name: 'СПАЛЬНЯ', floor: 1, x: 310, y: 275, w: 340, h: 160, doorX: 470, doorY: 275, doorDir: 'N' },
      { id: 'lounge', name: 'ЗОНА ОТДЫХА', floor: 1, x: 650, y: 275, w: 330, h: 160, doorX: 780, doorY: 275, doorDir: 'N' },
    ],
    appliances: [
      { id: 'wifi', name: 'Wi-Fi + NAS', shortName: 'Wi-Fi/NAS', icon: '📶', roomId: 'hall', floor: 1, x: 225, y: 145, amps: 2, behavior: 'ALWAYS_ON' },
      { id: 'fridge', name: 'Холодильник', shortName: 'Холодильник', icon: '❄', roomId: 'kitchen', floor: 1, x: 390, y: 145, amps: 4, behavior: 'ALWAYS_ON' },
      { id: 'oven', name: 'Духовой шкаф', shortName: 'Духовка', icon: '🔥', roomId: 'kitchen', floor: 1, x: 525, y: 145, amps: 14, behavior: 'MASTER_OFF' },
      { id: 'kitchen_soc', name: 'Чайник + СВЧ', shortName: 'Чайник/СВЧ', icon: '☕', roomId: 'kitchen', floor: 1, x: 660, y: 145, amps: 11, behavior: 'MASTER_OFF' },
      { id: 'office_pc', name: 'Рабочая станция', shortName: 'Кабинет ПК', icon: '💻', roomId: 'office', floor: 1, x: 860, y: 145, amps: 6, behavior: 'MASTER_OFF' },
      { id: 'ac_bedroom', name: 'Кондиционер', shortName: 'Кондиц.', icon: '🌀', roomId: 'bedroom', floor: 1, x: 415, y: 355, amps: 9, behavior: 'MASTER_OFF' },
      { id: 'all_lights', name: 'Свет квартиры', shortName: 'Весь свет', icon: '💡', roomId: 'bedroom', floor: 1, x: 565, y: 355, amps: 4, behavior: 'MASTER_OFF' },
      { id: 'aquarium', name: 'Аквариум', shortName: 'Аквариум', icon: '🐠', roomId: 'lounge', floor: 1, x: 815, y: 355, amps: 3, behavior: 'ALWAYS_ON' },
    ],
    scenarios: [
      { id: 'peak', title: 'Вечерний пик', description: 'Ужин, духовка, кондиционер и ПК работают одновременно.', kind: 'PEAK_LOAD' },
      { id: 'master', title: 'Мастер-выкл OFF', description: 'Работают только Wi-Fi, Холодильник и Аквариум.', kind: 'MASTER_OFF' },
    ],
  },

  // =========================================================================
  // LEVEL 3 — Wet Zones & RCD (RCBO 2-slot + Leakage Isolation)
  // =========================================================================
  {
    id: 3,
    title: 'Мокрые зоны и УЗО',
    subtitle: 'Уровень 03 · Дифзащита (2 слота) и утечка тока',
    brief:
      'Приборы с каплей 💧 требуют дифавтомат УЗО 16A (занимает 2 слота). Во время теста в Стиральной машине произойдёт утечка — УЗО должно отключить её, не обесточив Wi-Fi и Холодильник!',
    hint: 'Поставьте УЗО 16A (2 слота) на «Отключаемой» шине для Стиралки (10A) + Посудомойки (5A) = 15A. Для Тёплого пола (5A 💧) поставьте отдельное УЗО 16A на «Неотключаемой» шине.',
    floors: 1,
    maxDinSlots: 6,
    mainBreakerAmps: 50,
    maxRiserLines: null,
    availableRails: ['ALWAYS_ON', 'MASTER_OFF'],
    availableModules: ['MCB_10', 'MCB_16', 'RCBO_16'],
    panelPos: { x: 205, y: 250 },
    corridorY1: 250,
    rooms: [
      { id: 'hall', name: 'ПРИХОЖАЯ', floor: 1, x: 140, y: 65, w: 170, h: 370, doorX: 310, doorY: 250, doorDir: 'E' },
      { id: 'bath', name: 'ВАННАЯ 💧', floor: 1, x: 310, y: 65, w: 300, h: 160, doorX: 460, doorY: 225, doorDir: 'S' },
      { id: 'kitchen', name: 'КУХНЯ', floor: 1, x: 610, y: 65, w: 370, h: 160, doorX: 760, doorY: 225, doorDir: 'S' },
      { id: 'living', name: 'ГОСТИНАЯ И СПАЛЬНЯ', floor: 1, x: 310, y: 275, w: 670, h: 160, doorX: 520, doorY: 275, doorDir: 'N' },
    ],
    appliances: [
      { id: 'wifi', name: 'Wi-Fi роутер', shortName: 'Wi-Fi', icon: '📶', roomId: 'hall', floor: 1, x: 225, y: 145, amps: 1, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'washer', name: 'Стиральная машина', shortName: 'Стиралка', icon: '🧺', roomId: 'bath', floor: 1, x: 390, y: 145, amps: 10, behavior: 'MASTER_OFF', requiresRcd: true, leakFaultSource: true },
      { id: 'bath_floor', name: 'Тёплый пол ванной', shortName: 'Тёпл. пол', icon: '♨', roomId: 'bath', floor: 1, x: 530, y: 145, amps: 5, behavior: 'ALWAYS_ON', requiresRcd: true },
      { id: 'fridge', name: 'Холодильник', shortName: 'Холодильник', icon: '❄', roomId: 'kitchen', floor: 1, x: 705, y: 145, amps: 4, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'dishwasher', name: 'Посудомойка', shortName: 'Посудом.', icon: '🍽', roomId: 'kitchen', floor: 1, x: 875, y: 145, amps: 5, behavior: 'MASTER_OFF', requiresRcd: true },
      { id: 'living_soc', name: 'Розетки гостиной', shortName: 'Розетки', icon: '📺', roomId: 'living', floor: 1, x: 485, y: 355, amps: 9, behavior: 'MASTER_OFF' },
      { id: 'all_lights', name: 'Освещение квартиры', shortName: 'Свет', icon: '💡', roomId: 'living', floor: 1, x: 790, y: 355, amps: 4, behavior: 'MASTER_OFF' },
    ],
    scenarios: [
      { id: 'peak', title: 'Вечерний пик', description: 'Все приборы работают; все мокрые зоны 💧 под защитой УЗО.', kind: 'PEAK_LOAD' },
      { id: 'master', title: 'Мастер-выкл OFF', description: 'Остаются Wi-Fi, Холодильник и Тёплый пол ванной.', kind: 'MASTER_OFF' },
      { id: 'leak', title: 'Утечка в стиралке', description: 'УЗО срабатывает на стиральной машине; Wi-Fi и Холодильник остаются запитаны.', kind: 'LEAKAGE_FAULT' },
    ],
  },

  // =========================================================================
  // LEVEL 4 — 2-Floor Townhouse (User's exact signature puzzle!)
  // =========================================================================
  {
    id: 4,
    title: 'Двухэтажный таунхаус',
    subtitle: 'Уровень 04 · 2 этажа, шахта (макс. 3 линии) и сила 25A',
    brief:
      'При отключении Мастер-выключателя должны остаться работать: Wi-Fi роутер, Холодильник на кухне и все 3 комнаты 2-го этажа! В межэтажную шахту помещается максимум 3 кабеля. Варочная панель (20A ⚡) требует автомат 25A.',
    hint: 'На 2-й этаж ведут 3 линии: (1) Спальня 7A + Детская 6A = 13A (Неоткл. 16A); (2) Кабинет 7A (Неоткл. 10/16A); (3) Полотенцесушитель 4A 💧 объедините с Стиральной машиной 10A 💧 на одном УЗО 16A (Откл.). Обычные комнаты нельзя вешать на 25A!',
    floors: 2,
    maxDinSlots: 7,
    mainBreakerAmps: 80,
    maxRiserLines: 3,
    availableRails: ['ALWAYS_ON', 'MASTER_OFF'],
    availableModules: ['MCB_10', 'MCB_16', 'MCB_25', 'RCBO_16'],
    panelPos: { x: 96, y: 255 },
    riser1Pos: { x: 492, y: 255 },
    riser2Pos: { x: 628, y: 255 },
    corridorY1: 255,
    corridorY2: 255,
    rooms: [
      // Floor 1 (left half: x 44..526)
      { id: 'hall1', name: 'ПРИХОЖАЯ 1Э', floor: 1, x: 44, y: 74, w: 126, h: 360, doorX: 170, doorY: 255, doorDir: 'E' },
      { id: 'kitchen1', name: 'КУХНЯ 1Э', floor: 1, x: 170, y: 74, w: 225, h: 150, doorX: 280, doorY: 224, doorDir: 'S' },
      { id: 'bath1', name: 'ВАННАЯ 1Э 💧', floor: 1, x: 395, y: 74, w: 131, h: 150, doorX: 440, doorY: 224, doorDir: 'S' },
      { id: 'living1', name: 'ГОСТИНАЯ 1Э', floor: 1, x: 170, y: 286, w: 356, h: 148, doorX: 300, doorY: 286, doorDir: 'N' },

      // Floor 2 (right half: x 594..1076)
      { id: 'hall2', name: 'ХОЛЛ 2Э', floor: 2, x: 594, y: 74, w: 112, h: 360, doorX: 706, doorY: 255, doorDir: 'E' },
      { id: 'bed2', name: 'СПАЛЬНЯ 2Э', floor: 2, x: 706, y: 74, w: 185, h: 150, doorX: 790, doorY: 224, doorDir: 'S' },
      { id: 'kids2', name: 'ДЕТСКАЯ 2Э', floor: 2, x: 891, y: 74, w: 185, h: 150, doorX: 980, doorY: 224, doorDir: 'S' },
      { id: 'study2', name: 'КАБИНЕТ 2Э', floor: 2, x: 706, y: 286, w: 215, h: 148, doorX: 810, doorY: 286, doorDir: 'N' },
      { id: 'bath2', name: 'С/У 2Э 💧', floor: 2, x: 921, y: 286, w: 155, h: 148, doorX: 990, doorY: 286, doorDir: 'N' },
    ],
    appliances: [
      // Floor 1
      { id: 'wifi', name: 'Wi-Fi роутер', shortName: 'Wi-Fi', icon: '📶', roomId: 'hall1', floor: 1, x: 107, y: 148, amps: 1, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'hall_light', name: 'Свет лестницы', shortName: 'Свет 1Э', icon: '💡', roomId: 'hall1', floor: 1, x: 107, y: 360, amps: 3, behavior: 'MASTER_OFF' },
      { id: 'fridge', name: 'Холодильник', shortName: 'Холод.', icon: '❄', roomId: 'kitchen1', floor: 1, x: 224, y: 148, amps: 4, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'kitchen_stove', name: 'Варочная панель', shortName: 'Плита', icon: '🔥', roomId: 'kitchen1', floor: 1, x: 334, y: 148, amps: 20, behavior: 'MASTER_OFF', isHeavy: true },
      { id: 'washer_1f', name: 'Стиральная машина', shortName: 'Стиралка', icon: '🧺', roomId: 'bath1', floor: 1, x: 460, y: 148, amps: 10, behavior: 'MASTER_OFF', requiresRcd: true, leakFaultSource: true },
      { id: 'living_1f', name: 'Гостиная (ТВ/свет)', shortName: 'Гостиная', icon: '📺', roomId: 'living1', floor: 1, x: 345, y: 360, amps: 8, behavior: 'MASTER_OFF' },

      // Floor 2
      { id: 'bed_2f', name: 'Спальня 2 эт.', shortName: 'Спальня 2Э', icon: '🛏', roomId: 'bed2', floor: 2, x: 798, y: 148, amps: 7, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'kids_2f', name: 'Детская 2 эт.', shortName: 'Детская 2Э', icon: '🧸', roomId: 'kids2', floor: 2, x: 983, y: 148, amps: 6, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'study_2f', name: 'Кабинет 2 эт.', shortName: 'Кабинет 2Э', icon: '💻', roomId: 'study2', floor: 2, x: 814, y: 360, amps: 7, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'bath_2f_heat', name: 'Полотенцесушитель', shortName: 'Сушитель', icon: '♨', roomId: 'bath2', floor: 2, x: 998, y: 360, amps: 4, behavior: 'MASTER_OFF', requiresRcd: true },
    ],
    scenarios: [
      { id: 'peak', title: 'Вечерний пик', description: 'Все 10 узлов дома работают, шахта ≤ 3 линий, DIN ≤ 7 слотов.', kind: 'PEAK_LOAD' },
      { id: 'master', title: 'Мастер-выкл OFF', description: 'Остаются Wi-Fi, Холодильник и все 3 комнаты 2-го этажа.', kind: 'MASTER_OFF' },
      { id: 'leak', title: 'Утечка в стиралке', description: 'УЗО отключает стиралку; 2-й этаж, Wi-Fi и Холодильник продолжают работать.', kind: 'LEAKAGE_FAULT' },
    ],
  },

  // =========================================================================
  // LEVEL 5 — Smart Cottage (3 Rails: Always ON + Vacation KM2 + Master KM1)
  // =========================================================================
  {
    id: 5,
    title: 'Умный коттедж: Уход + Отпуск',
    subtitle: 'Уровень 05 · Два мастер-выключателя (KM1 / KM2) и шахта 2 линии',
    brief:
      'В щитке 3 шины и всего 8 слотов (шахта на 2-й этаж: макс. 2 линии!). При «Уходе» (KM1=OFF) гаснет 1-й этаж, но работают 2-й этаж и бойлер ✈. В «Отпуске» (KM2=OFF) остаются ТОЛЬКО Wi-Fi/Камеры, Холодильник и Котёл 🔒!',
    hint: '8 слотов и 2 линии в шахту: (1) Неоткл. 16A: Wi-Fi 2A + Холод. 4A + Котёл 8A = 14A; (2) Отпуск УЗО 16A (2 сл., шахта #1): Бойлер 10A 💧 + Пол ванной 2Э 5A 💧 = 15A; (3) Отпуск 16A (шахта #2): Спальня 2Э 8A + Гостевая 2Э 7A = 15A; (4) Уход 25A: Индукция 22A; (5) Уход УЗО 16A (2 сл.): Посудомойка 9A 💧; (6) Уход 16A: Гостиная 9A + Свет 4A = 13A.',
    floors: 2,
    maxDinSlots: 8,
    mainBreakerAmps: 100,
    maxRiserLines: 2,
    availableRails: ['ALWAYS_ON', 'VACATION_OFF', 'MASTER_OFF'],
    availableModules: ['MCB_10', 'MCB_16', 'MCB_25', 'RCBO_16'],
    panelPos: { x: 96, y: 255 },
    riser1Pos: { x: 492, y: 255 },
    riser2Pos: { x: 628, y: 255 },
    corridorY1: 255,
    corridorY2: 255,
    rooms: [
      // Floor 1
      { id: 'hall1', name: 'ПРИХОЖАЯ / КОТЕЛЬНАЯ', floor: 1, x: 44, y: 74, w: 146, h: 360, doorX: 190, doorY: 255, doorDir: 'E' },
      { id: 'kitchen1', name: 'КУХНЯ 1Э', floor: 1, x: 190, y: 74, w: 336, h: 150, doorX: 320, doorY: 224, doorDir: 'S' },
      { id: 'living1', name: 'ГОСТИНАЯ 1Э', floor: 1, x: 190, y: 286, w: 336, h: 148, doorX: 320, doorY: 286, doorDir: 'N' },

      // Floor 2
      { id: 'hall2', name: 'ХОЛЛ 2Э', floor: 2, x: 594, y: 74, w: 112, h: 360, doorX: 706, doorY: 255, doorDir: 'E' },
      { id: 'master2', name: 'МАСТЕР-СПАЛЬНЯ 2Э', floor: 2, x: 706, y: 74, w: 185, h: 150, doorX: 790, doorY: 224, doorDir: 'S' },
      { id: 'guest2', name: 'ГОСТЕВАЯ 2Э', floor: 2, x: 891, y: 74, w: 185, h: 150, doorX: 980, doorY: 224, doorDir: 'S' },
      { id: 'bath2', name: 'ВАННАЯ 2Э 💧', floor: 2, x: 706, y: 286, w: 370, h: 148, doorX: 860, doorY: 286, doorDir: 'N' },
    ],
    appliances: [
      // Floor 1
      { id: 'wifi_cam', name: 'Wi-Fi + Камеры', shortName: 'Wi-Fi/Кам', icon: '📶', roomId: 'hall1', floor: 1, x: 117, y: 126, amps: 2, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'boiler_pump', name: 'Котёл (антизамерз.)', shortName: 'Котёл', icon: '🌡', roomId: 'hall1', floor: 1, x: 117, y: 190, amps: 8, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'water_heater', name: 'Бойлер ГВС', shortName: 'Бойлер', icon: '🚿', roomId: 'hall1', floor: 1, x: 117, y: 360, amps: 10, behavior: 'VACATION_OFF', requiresRcd: true },

      { id: 'fridge', name: 'Холодильник', shortName: 'Холод.', icon: '❄', roomId: 'kitchen1', floor: 1, x: 245, y: 148, amps: 4, behavior: 'ALWAYS_ON', mustSurviveLeak: true },
      { id: 'induction', name: 'Индукционная плита', shortName: 'Индукция', icon: '🔥', roomId: 'kitchen1', floor: 1, x: 356, y: 148, amps: 22, behavior: 'MASTER_OFF', isHeavy: true },
      { id: 'dishwasher', name: 'Посудомойка', shortName: 'Посудом.', icon: '🍽', roomId: 'kitchen1', floor: 1, x: 468, y: 148, amps: 9, behavior: 'MASTER_OFF', requiresRcd: true, leakFaultSource: true },

      { id: 'living_tv', name: 'Гостиная (ТВ/аудио)', shortName: 'Гостиная', icon: '📺', roomId: 'living1', floor: 1, x: 295, y: 360, amps: 9, behavior: 'MASTER_OFF' },
      { id: 'lights_1f', name: 'Освещение 1 этажа', shortName: 'Свет 1Э', icon: '💡', roomId: 'living1', floor: 1, x: 435, y: 360, amps: 4, behavior: 'MASTER_OFF' },

      // Floor 2
      { id: 'master_2f', name: 'Мастер-спальня 2Э', shortName: 'Спальня 2Э', icon: '🛏', roomId: 'master2', floor: 2, x: 798, y: 148, amps: 8, behavior: 'VACATION_OFF' },
      { id: 'guest_2f', name: 'Гостевая 2Э', shortName: 'Гостевая', icon: '🛋', roomId: 'guest2', floor: 2, x: 983, y: 148, amps: 7, behavior: 'VACATION_OFF' },
      { id: 'bath_2f_floor', name: 'Тёплый пол ванной 2Э', shortName: 'Пол 2Э', icon: '♨', roomId: 'bath2', floor: 2, x: 890, y: 360, amps: 5, behavior: 'VACATION_OFF', requiresRcd: true },
    ],
    scenarios: [
      { id: 'peak', title: 'Вечерний пик', description: 'Все 11 узлов дома работают, шахта ≤ 2 линий, DIN ≤ 8 слотов.', kind: 'PEAK_LOAD' },
      { id: 'master', title: 'Режим «Уход» (KM1 OFF)', description: '1-й этаж гаснет; работают 🔒 Неотключаемые + ✈ Отпускные (бойлер и 2-й этаж).', kind: 'MASTER_OFF' },
      { id: 'vacation', title: 'Режим «Отпуск» (KM2 OFF)', description: 'Гаснут бойлер и 2-й этаж; остаются ТОЛЬКО Wi-Fi/Камеры, Холодильник и Котёл.', kind: 'VACATION_OFF' },
      { id: 'leak', title: 'Утечка в посудомойке', description: 'УЗО отключает посудомойку; Wi-Fi, Холодильник и Котёл не обесточены.', kind: 'LEAKAGE_FAULT' },
    ],
  },
];
