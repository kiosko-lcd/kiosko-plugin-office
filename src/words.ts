/** What the office writes, in its five languages. */
import type { Localized } from '@kiosko/sdk';
import type { Activity } from './layout.ts';

export const ACTIVITY: Record<Activity, Localized> = {
  typing: { en: 'working', es: 'trabajando', de: 'arbeitet', 'zh-Hant': '工作中', 'zh-Hans': '工作中' },
  thinking: { en: 'thinking', es: 'pensando', de: 'denkt nach', 'zh-Hant': '思考中', 'zh-Hans': '思考中' },
  stuck: { en: 'stuck', es: 'atascada', de: 'hängt fest', 'zh-Hant': '卡住了', 'zh-Hans': '卡住了' },
  permission: { en: 'needs permission', es: 'pide permiso', de: 'braucht Erlaubnis', 'zh-Hant': '等待授權', 'zh-Hans': '等待授权' },
  question: { en: 'has a question', es: 'te pregunta', de: 'hat eine Frage', 'zh-Hant': '有問題要問你', 'zh-Hans': '有问题要问你' },
  waiting: { en: 'waiting for you', es: 'te espera', de: 'wartet auf dich', 'zh-Hant': '等你回覆', 'zh-Hans': '等你回复' },
  done: { en: 'done, on a break', es: 'terminó, de descanso', de: 'fertig, macht Pause', 'zh-Hant': '完成了，休息中', 'zh-Hans': '完成了，休息中' },
  new: { en: 'just started', es: 'recién empezada', de: 'gerade gestartet', 'zh-Hant': '剛開始', 'zh-Hans': '刚开始' },
};

export const WORDS = {
  you: { en: 'You', es: 'Tú', de: 'Du', 'zh-Hant': '你', 'zh-Hans': '你' },
  more: { en: '+{n}', es: '+{n}', de: '+{n}', 'zh-Hant': '+{n}', 'zh-Hans': '+{n}' },
  agent: { en: 'Agent', es: 'Agente', de: 'Agent', 'zh-Hant': '代理', 'zh-Hans': '智能体' },
  branch: { en: 'Branch', es: 'Rama', de: 'Branch', 'zh-Hant': '分支', 'zh-Hans': '分支' },
  since: { en: 'For', es: 'Desde hace', de: 'Seit', 'zh-Hant': '已持續', 'zh-Hans': '已持续' },
  started: { en: 'Started', es: 'Empezó', de: 'Gestartet', 'zh-Hant': '開始於', 'zh-Hans': '开始于' },
  asks: { en: 'Asks', es: 'Pide', de: 'Fragt', 'zh-Hant': '請求', 'zh-Hans': '请求' },
  doing: { en: 'Doing', es: 'Hace', de: 'Macht', 'zh-Hant': '正在', 'zh-Hans': '正在' },
  nobody: { en: 'Nobody at your door', es: 'Nadie en tu puerta', de: 'Niemand an deiner Tür', 'zh-Hant': '沒有人在你門口', 'zh-Hans': '没有人在你门口' },
  emptyOffice: { en: 'The office is empty', es: 'La oficina está vacía', de: 'Das Büro ist leer', 'zh-Hant': '辦公室空無一人', 'zh-Hans': '办公室空无一人' },
  tapSomeone: { en: 'Tap someone', es: 'Toca a alguien', de: 'Tippe jemanden an', 'zh-Hant': '點一下某人', 'zh-Hans': '点一下某人' },
  model: { en: 'Model', es: 'Modelo', de: 'Modell', 'zh-Hant': '模型', 'zh-Hans': '模型' },
  senior: { en: 'senior', es: 'sénior', de: 'Senior', 'zh-Hant': '資深', 'zh-Hans': '资深' },
  junior: { en: 'trainee', es: 'en prácticas', de: 'Praktikant', 'zh-Hant': '實習', 'zh-Hans': '实习' },
  onCall: { en: 'on a call', es: 'en una llamada', de: 'im Gespräch', 'zh-Hant': '通話中', 'zh-Hans': '通话中' },
  onCallSign: { en: 'On a call', es: 'En llamada', de: 'Im Gespräch', 'zh-Hant': '通話中', 'zh-Hans': '通话中' },
  out: { en: 'out', es: 'fuera', de: 'unterwegs', 'zh-Hant': '外出', 'zh-Hans': '外出' },
  noCoffee: { en: 'No coffee', es: 'Sin café', de: 'Kein Kaffee', 'zh-Hant': '沒咖啡了', 'zh-Hans': '没咖啡了' },
  gone: { en: 'This session has ended', es: 'Esta sesión ha terminado', de: 'Diese Sitzung ist beendet', 'zh-Hant': '這個工作階段已結束', 'zh-Hans': '这个会话已结束' },
} satisfies Record<string, Localized>;

/** "3 at work", "1 at work". */
export const AT_WORK = {
  en: { one: '{n} at work', other: '{n} at work' },
  es: { one: '{n} trabajando', other: '{n} trabajando' },
  de: { one: '{n} bei der Arbeit', other: '{n} bei der Arbeit' },
  'zh-Hant': { other: '{n} 人工作中' },
  'zh-Hans': { other: '{n} 人工作中' },
};
