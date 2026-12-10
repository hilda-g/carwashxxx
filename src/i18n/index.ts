// UI language. Every player-facing string lives in STR; cars carry their own { ru, en } names and lines.
export type Lang = 'ru' | 'en';
/** a string the player reads, in both languages */
export type L = string | { ru: string; en: string };

const STR = {
  ru: {
    'app.title': 'АвтоМойка XXX+',
    'title.start': 'Начать',
    'hdr.restart': 'Начать сначала: заставка и комиксы',
    'hdr.garage': 'Гараж',
    'hdr.settings': 'Настройки',
    'lift.label': 'Подъёмник',
    'lift.title': 'Подъёмник: держите W/S (↑/↓) · A/D — объехать',
    'lift.up': 'Подъёмник вверх',
    'lift.down': 'Подъёмник вниз',
    'tool.sponge': 'Губка с пеной',
    'tool.hose': 'Шланг',
    'tool.cloth': 'Тряпочка',
    'done.title': 'Сияет!',
    'done.text': 'Отмыта и отполирована до блеска.',
    'btn.again': 'Помыть ещё раз',
    'btn.next': 'Следующая машина',
    'btn.continue': 'Продолжить',
    'btn.pick': 'Выбрать машину',
    'btn.restartAll': 'Начать сначала',
    'btn.close': 'Закрыть',
    'comic.alt': 'Комикс',
    'comic.skip': 'Дважды нажмите — показать всё',
    'pack.tag': 'Мойка завершена',
    'pack.shine': 'СИЯЕТ!',
    'pack.clean': 'Чистота',
    'pack.time': 'Время',
    'pack.like': 'Симпатия',
    'pack.happy': '{name} довольна и блестит как с конвейера.',
    'final.alt': 'Финал',
    'load.car': 'Загрузка машины…',
    'load.fail': 'Не удалось загрузить машину',
    'step.arrive': 'Приехала машина!',
    'step.foam': 'Возьмите губку и покройте всю машину пеной',
    'step.trans': 'Ого! Машина что-то задумала…',
    'step.rinse': 'Возьмите шланг и смойте пену',
    'step.polish': 'Она вся мокрая — протрите тряпочкой насухо, до блеска',
    'step.final': 'Блестит!',
    'step.done': 'Готово! Сияет как новенькая',
    'auto.foam': 'Отлично! Пена расходится по кузову…',
    'auto.polish': 'Отлично! Доводим до блеска…',
    'auto.rinse': 'Почти! Остатки пены стекают…',
    'reach.up': 'Не дотянуться — поднимите подъёмник (W) ▲',
    'reach.down': 'Слишком низко — опустите подъёмник (S) ▼',
    'reach.far': 'Далеко — подойдите ближе (колесо мыши)',
    'react.secret': 'Секрет найден {n}/{m}',
    'react.wish': 'Пожелание выполнено {n}/{m}',
    'press.label': 'Напор',
    'press.title': 'Напор шланга (Q/E)',
    'press.1': 'Мягко',
    'press.2': 'Средне',
    'press.3': 'Мощно',
    'wish.title': 'Её пожелания',
    'tut.step': 'Обучение · {n}/{m}',
    'tut.say.zoom': 'Эй, не стесняйся, красавчик.',
    'tut.c.sponge': 'Это губка с пеной. Зажмите <kbd>левую кнопку мыши</kbd> и водите по машине.',
    'tut.c.turn': 'Пена нужна везде. Поворачивайте камеру: <kbd>правая кнопка мыши</kbd>, <kbd>колесо</kbd> — ближе и дальше.',
    'tut.c.bar': 'Шкала наверху — сколько уже в пене. Покройте всю машину, и начнётся самое интересное.',
    'tut.say.pressure': 'Надеюсь, шланг у тебя мощный.',
    'tut.say.wish': 'Покажи, на что способен.',
    'tut.skip': 'Пропустить',
    'tut.next': 'Далее',
    'tut.ok': 'Понятно',
    'tut.zoom': 'Подойдите ближе: <kbd>колесо мыши</kbd> или щипок двумя пальцами.',
    'tut.turn': 'Осмотрите её со всех сторон: зажмите <kbd>правую кнопку мыши</kbd> и ведите, или обходите клавишами <kbd>A</kbd> <kbd>D</kbd>.',
    'tut.pressure': 'Напор шланга: <kbd>Q</kbd> <kbd>E</kbd> или кнопки на панели. Где-то она любит нежно, где-то — на полную.',
    'tut.lift': 'До верха снизу не дотянуться. Поднимайтесь на подъёмнике: <kbd>W</kbd> — вверх, <kbd>S</kbd> — вниз.',
    'tut.wish': 'Её пожелания: какой напор она хочет и где. Выполните их — получите сердечки. Зажмите <kbd>левую кнопку мыши</kbd> и смывайте пену.',
    'pack.wishes': 'Пожелания',
    'pack.secrets': 'Секреты',
    'garage.title': 'Гараж',
    'garage.sub': 'Помойте машину — и узнаете, кто внутри',
    'garage.new': 'Новая',
    'garage.locked': 'Откроется после мойки предыдущей',
    'garage.best': 'Лучшее время {time}',
    'garage.washed': 'Помыта × {n}',
    'garage.more': 'Ещё 8 машин',
    'garage.moreSub': 'в полной версии в Steam',
    'garage.secret': '???',
    'set.title': 'Настройки',
    'set.lang': 'Язык',
    'set.quality': 'Графика',
    'set.q.high': 'Высокая',
    'set.q.medium': 'Средняя',
    'set.q.low': 'Низкая',
    'set.music': 'Музыка',
    'set.sfx': 'Звуки',
    'set.voice': 'Голоса',
    'set.reset': 'Сбросить прогресс',
    'set.tutorial': 'Пройти обучение заново',
    'set.tutorialDone': 'Обучение начнётся при смыве пены',
    'set.resetSure': 'Точно? Нажмите ещё раз',
    'set.resetDone': 'Прогресс сброшен',
  },
  en: {
    'app.title': 'Robo Wash XXX+',
    'title.start': 'Start',
    'hdr.restart': 'Start over: intro and comics',
    'hdr.garage': 'Garage',
    'hdr.settings': 'Settings',
    'lift.label': 'Lift',
    'lift.title': 'Lift: hold W/S (↑/↓) · A/D to drive round',
    'lift.up': 'Lift up',
    'lift.down': 'Lift down',
    'tool.sponge': 'Foam sponge',
    'tool.hose': 'Hose',
    'tool.cloth': 'Cloth',
    'done.title': 'Shining!',
    'done.text': 'Washed and polished to a gleam.',
    'btn.again': 'Wash again',
    'btn.next': 'Next car',
    'btn.continue': 'Continue',
    'btn.pick': 'Choose a car',
    'btn.restartAll': 'Start over',
    'btn.close': 'Close',
    'comic.alt': 'Comic',
    'comic.skip': 'Double-tap to show everything',
    'pack.tag': 'Wash complete',
    'pack.shine': 'SHINING!',
    'pack.clean': 'Clean',
    'pack.time': 'Time',
    'pack.like': 'Affection',
    'pack.happy': '{name} is happy and gleams like she just left the factory.',
    'final.alt': 'Finale',
    'load.car': 'Loading the car…',
    'load.fail': 'Could not load the car',
    'step.arrive': 'A car has arrived!',
    'step.foam': 'Take the sponge and cover the whole car in foam',
    'step.trans': 'Whoa! The car is up to something…',
    'step.rinse': 'Take the hose and rinse off the foam',
    'step.polish': "She's dripping wet — wipe her dry with the cloth, to a shine",
    'step.final': 'Gleaming!',
    'step.done': 'Done! Shiny as new',
    'auto.foam': 'Great! The foam is spreading over the body…',
    'auto.polish': 'Great! Finishing the shine…',
    'auto.rinse': 'Almost! The last foam is running off…',
    'reach.up': "Can't reach — raise the lift (W) ▲",
    'reach.down': 'Too low — lower the lift (S) ▼',
    'reach.far': 'Too far — step closer (mouse wheel)',
    'react.secret': 'Secret found {n}/{m}',
    'react.wish': 'Wish granted {n}/{m}',
    'press.label': 'Pressure',
    'press.title': 'Hose pressure (Q/E)',
    'press.1': 'Soft',
    'press.2': 'Medium',
    'press.3': 'Strong',
    'wish.title': 'Her wishes',
    'tut.step': 'Tutorial · {n}/{m}',
    'tut.say.zoom': "Hey, don't be shy, handsome.",
    'tut.c.sponge': 'This is the foam sponge. Hold the <kbd>left mouse button</kbd> and move it over the car.',
    'tut.c.turn': 'Foam goes everywhere. Turn the camera with the <kbd>right mouse button</kbd>, <kbd>wheel</kbd> to zoom.',
    'tut.c.bar': 'The bar at the top shows how much is foamed. Cover the whole car, and the fun begins.',
    'tut.say.pressure': 'I hope your hose is a powerful one.',
    'tut.say.wish': "Show me what you've got.",
    'tut.skip': 'Skip',
    'tut.next': 'Next',
    'tut.ok': 'Got it',
    'tut.zoom': 'Get closer: <kbd>mouse wheel</kbd> or pinch with two fingers.',
    'tut.turn': 'Look at her from every side: hold the <kbd>right mouse button</kbd> and drag, or walk round with <kbd>A</kbd> <kbd>D</kbd>.',
    'tut.pressure': 'Hose pressure: <kbd>Q</kbd> <kbd>E</kbd> or the buttons on the panel. Some spots she likes gentle, some at full blast.',
    'tut.lift': "You can't reach the top from the floor. Ride the lift: <kbd>W</kbd> up, <kbd>S</kbd> down.",
    'tut.wish': 'Her wishes: which pressure she wants and where. Grant them to earn hearts. Hold the <kbd>left mouse button</kbd> and rinse the foam off.',
    'pack.wishes': 'Wishes',
    'pack.secrets': 'Secrets',
    'garage.title': 'Garage',
    'garage.sub': "Wash a car to find out who's inside",
    'garage.new': 'New',
    'garage.locked': 'Opens after you wash the previous one',
    'garage.best': 'Best time {time}',
    'garage.washed': 'Washed × {n}',
    'garage.more': '8 more cars',
    'garage.moreSub': 'in the full version on Steam',
    'garage.secret': '???',
    'set.title': 'Settings',
    'set.lang': 'Language',
    'set.quality': 'Graphics',
    'set.q.high': 'High',
    'set.q.medium': 'Medium',
    'set.q.low': 'Low',
    'set.music': 'Music',
    'set.sfx': 'Sounds',
    'set.voice': 'Voices',
    'set.reset': 'Reset progress',
    'set.tutorial': 'Replay the tutorial',
    'set.tutorialDone': 'The tutorial starts with the rinse',
    'set.resetSure': 'Sure? Click again',
    'set.resetDone': 'Progress reset',
  },
} as const;

export type Key = keyof typeof STR.ru;

let lang: Lang = 'ru';
const listeners: (() => void)[] = [];

export const getLang = () => lang;

export function setLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  document.title = t('app.title');
  applyDom();
  for (const f of listeners) f();
}

/** re-run when the language changes (texts that code writes, not the HTML) */
export function onLang(f: () => void) { listeners.push(f); }

/** UI string, with {var} substitutions */
export function t(key: Key, vars?: Record<string, string | number>) {
  let s: string = STR[lang][key] ?? STR.ru[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

/** a car's name or line in the current language */
export function tr(v: L | undefined): string {
  if (v == null) return '';
  return typeof v === 'string' ? v : v[lang] || v.ru;
}

/**
 * Static HTML: data-i18n → textContent, data-i18n-title → title, data-i18n-aria → aria-label,
 * data-i18n-alt → alt. Elements with child markup put their text in a <span data-i18n>.
 */
export function applyDom(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n as Key); });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle as Key); });
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria as Key)); });
  root.querySelectorAll<HTMLElement>('[data-i18n-alt]').forEach((el) => { el.setAttribute('alt', t(el.dataset.i18nAlt as Key)); });
}
