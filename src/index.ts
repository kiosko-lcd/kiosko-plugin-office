/**
 * The office: every AI agent session is an office worker in a pixel-art
 * office seen from the side. What a session does is what its person does
 * (typing, thinking, slumped over the desk, a coffee in the corner), and
 * what needs you comes to your office, the glass one on the right, and
 * queues at its door: the longer it has waited, the closer. A different
 * office each day of the week, lit by the sun at your place, with the real
 * weather in the windows (from the weather plugin).
 */
import { join } from 'node:path';
import { definePlugin, defineInterlude, defineSource, defineWidget, t, type AnimationFrame, type AnimationPlan, type Box, type Formatters, type Localized, type Location, type PluralForms, type Theme } from '@kiosko/sdk';
import * as kit from '@loksly/lcd-canvas-kit';
import type { Weather } from '@loksly/weather-astro';
import { KNOWN_AGENTS, typeOf, type AgentSetting } from './agents.ts';
import { artReady, decoReady, preloadArt, preloadDeco, STYLES, styleOfDay, useArtCanvas, type Needs, type Style } from './art.ts';
import { decorationsFor, picturesOf } from './deco.ts';
import { DEFAULT_JUNIOR, DEFAULT_SENIOR, patternsOf } from './rank.ts';
import { readBranches } from './branch.ts';
import { useCanvas } from './canvas.ts';
import { DEMO_BRANCHES, demoSessions, demoSky } from './demo.ts';
import { POSE, doorQueue, layoutOffice, shownSessions, type Layout, type Place, type Pose } from './layout.ts';
import { clockElevation, nightOf, sunElevation, warmthOf } from './light.ts';
import { PEOPLE, PERSON_LABELS, type Staff } from './people.ts';
import { hitRects, isWide, needsOf, paintedWhole, paintScene, type LabelMode, type Leaver, type Light, type Motion, type SceneInput } from './scene.ts';
import { keptOf, loadStaff, saveStaff } from './store.ts';
import { filterProjects, sessionsOf, zombieMsOf, type SessionView } from './types.ts';
import { VERSION } from './version.ts';
import { visitMotion, visitPlan, VISIT_FPS } from './visit.ts';
import { asSky, NO_WEATHER, skyOf, type Sky } from './weather.ts';

const MIN = 60_000;

// ---------- Sources ----------

/** What the windows show, derived from the weather plugin's reading. */
export const skySource = defineSource({
  id: 'sky',
  name: { en: 'Office windows', es: 'Ventanas de la oficina', de: 'Bürofenster', 'zh-Hant': '辦公室窗外', 'zh-Hans': '办公室窗外' },
  description: {
    en: 'The weather in the office’s windows (clouds, rain, snow, fog, storms), from the Weather plugin’s current reading: nothing is read twice.',
    es: 'El tiempo en las ventanas de la oficina (nubes, lluvia, nieve, niebla, tormentas), de la lectura actual del plugin Tiempo: no se lee nada dos veces.',
    de: 'Das Wetter in den Fenstern des Büros (Wolken, Regen, Schnee, Nebel, Gewitter), aus der aktuellen Messung des Wetter-Plugins: nichts wird doppelt gelesen.',
    'zh-Hant': '辦公室窗外的天氣（雲、雨、雪、霧、雷雨），取自「天氣」外掛的目前資料，不會重複讀取。',
    'zh-Hans': '办公室窗外的天气（云、雨、雪、雾、雷雨），取自“天气”插件的当前数据，不会重复读取。',
  },
  sources: ['weather/current'],
  intervalMs: 10 * MIN,
  async read({ sources }): Promise<Sky> {
    return skyOf(sources?.['weather/current'] as Weather | undefined);
  },
  demo: ({ now }) => demoSky(now),
});

/** The kinds of agent the office has seen, for the editor to offer. */
export const typesSource = defineSource({
  id: 'types',
  name: { en: 'Kinds of agent seen', es: 'Tipos de agente vistos', de: 'Gesehene Agentenarten', 'zh-Hant': '見過的代理類型', 'zh-Hans': '见过的智能体类型' },
  description: {
    en: 'The kinds of AI agent the office has seen in your sessions, besides the ones it knows, so their settings can be picked from a list.',
    es: 'Los tipos de agente IA que la oficina ha visto en tus sesiones, además de los que conoce, para elegir sus ajustes de una lista.',
    de: 'Die Arten von KI-Agenten, die das Büro in deinen Sitzungen gesehen hat, zusätzlich zu den bekannten, damit ihre Einstellungen aus einer Liste gewählt werden können.',
    'zh-Hant': '辦公室在你的工作階段中見過的 AI 代理類型（以及它已知的類型），讓你能從清單中挑選設定。',
    'zh-Hans': '办公室在你的会话中见过的 AI 智能体类型（以及它已知的类型），让你能从列表中挑选设置。',
  },
  sources: ['agents/sessions'],
  intervalMs: 5 * MIN,
  async read({ sources }): Promise<{ types: string[] }> {
    const seen = new Set(sessionsOf(sources ?? {}).map((s) => typeOf(s.provider)));
    return { types: [...seen].sort() };
  },
  choices: {
    types: (data) => {
      const known = KNOWN_AGENTS.map((k) => ({ value: k.id, label: `${k.name} (${k.id})` }));
      const seen = (data?.types ?? []).filter((x) => !KNOWN_AGENTS.some((k) => k.id === x)).map((x) => ({ value: x }));
      return [...known, ...seen, { value: '*', label: '*' }];
    },
  },
  demo: () => ({ types: ['agy', 'claude', 'codex'] }),
});

// ---------- Options ----------

const STYLE_LABELS: Record<'weekday' | Style, Localized> = {
  weekday: { en: 'A different one each day of the week', es: 'Una distinta cada día de la semana', de: 'Jeden Wochentag ein anderes', 'zh-Hant': '一週每天換一間', 'zh-Hans': '一周每天换一间' },
  modern: { en: 'Modern, at night (Monday)', es: 'Moderna, de noche (lunes)', de: 'Modern, bei Nacht (Montag)', 'zh-Hant': '現代風夜景（星期一）', 'zh-Hans': '现代风夜景（星期一）' },
  nordic: { en: 'Scandinavian (Tuesday)', es: 'Escandinava (martes)', de: 'Skandinavisch (Dienstag)', 'zh-Hant': '北歐風（星期二）', 'zh-Hans': '北欧风（星期二）' },
  loft: { en: 'Brick loft (Wednesday)', es: 'Loft de ladrillo (miércoles)', de: 'Backstein-Loft (Mittwoch)', 'zh-Hant': '紅磚閣樓（星期三）', 'zh-Hans': '红砖阁楼（星期三）' },
  retro: { en: 'Retro, the eighties (Thursday)', es: 'Retro, años 80 (jueves)', de: 'Retro, die Achtziger (Donnerstag)', 'zh-Hant': '八〇年代復古（星期四）', 'zh-Hans': '八十年代复古（星期四）' },
  tropical: { en: 'Tropical (Friday)', es: 'Tropical (viernes)', de: 'Tropisch (Freitag)', 'zh-Hant': '熱帶風（星期五）', 'zh-Hans': '热带风（星期五）' },
  cabin: { en: 'Snowy cabin (Saturday)', es: 'Cabaña nevada (sábado)', de: 'Verschneite Hütte (Samstag)', 'zh-Hant': '雪中小屋（星期六）', 'zh-Hans': '雪中小屋（星期六）' },
  space: { en: 'Space station (Sunday)', es: 'Estación espacial (domingo)', de: 'Raumstation (Sonntag)', 'zh-Hant': '太空站（星期日）', 'zh-Hans': '空间站（星期日）' },
};

const agentItem = t.object({
  type: t.string({
    choices: { source: 'office/types', list: 'types' },
    placeholder: 'claude',
    label: { en: 'Agent', es: 'Agente', de: 'Agent', 'zh-Hant': '代理', 'zh-Hans': '智能体' },
    help: {
      en: 'Its id as the agents plugin gives it: claude, agy (Antigravity), gemini, codex, qwen, kimi, opencode… or * for every other one.',
      es: 'Su identificador tal como lo da el plugin de agentes: claude, agy (Antigravity), gemini, codex, qwen, kimi, opencode… o * para todos los demás.',
      de: 'Seine ID, wie das Agenten-Plugin sie liefert: claude, agy (Antigravity), gemini, codex, qwen, kimi, opencode… oder * für alle anderen.',
      'zh-Hant': '代理外掛提供的 ID：claude、agy（Antigravity）、gemini、codex、qwen、kimi、opencode……或用 * 代表其他所有代理。',
      'zh-Hans': '智能体插件提供的 ID：claude、agy（Antigravity）、gemini、codex、qwen、kimi、opencode……或用 * 代表其他所有智能体。',
    },
  }),
  hide: t.boolean({ label: { en: 'Hide its sessions', es: 'Ocultar sus sesiones', de: 'Seine Sitzungen ausblenden', 'zh-Hant': '隱藏它的工作階段', 'zh-Hans': '隐藏它的会话' } }),
  name: t.string({
    label: { en: 'Name shown', es: 'Nombre visible', de: 'Angezeigter Name', 'zh-Hant': '顯示名稱', 'zh-Hans': '显示名称' },
    help: { en: 'Empty: its usual name (Claude Code, Antigravity, Codex…).', es: 'Vacío: su nombre de siempre (Claude Code, Antigravity, Codex…).', de: 'Leer: sein üblicher Name (Claude Code, Antigravity, Codex…).', 'zh-Hant': '留空：使用它的常用名稱（Claude Code、Antigravity、Codex……）。', 'zh-Hans': '留空：使用它的常用名称（Claude Code、Antigravity、Codex……）。' },
  }),
  color: t.color({
    default: '',
    label: { en: 'Badge colour', es: 'Color de la acreditación', de: 'Farbe des Ausweises', 'zh-Hant': '識別證顏色', 'zh-Hans': '工牌颜色' },
    help: { en: 'The little square on its labels. Empty: its usual colour.', es: 'El cuadradito de sus etiquetas. Vacío: su color de siempre.', de: 'Das kleine Quadrat auf seinen Etiketten. Leer: seine übliche Farbe.', 'zh-Hant': '標籤上的小方塊。留空：使用它的常用顏色。', 'zh-Hans': '标签上的小方块。留空：使用它的常用颜色。' },
  }),
  people: t.list(t.enum(PEOPLE, { labels: PERSON_LABELS }), {
    label: { en: 'Who sits for it', es: 'Quién le toca', de: 'Wer für ihn sitzt', 'zh-Hant': '由誰扮演', 'zh-Hans': '由谁扮演' },
    help: {
      en: 'Empty: anyone of the sixteen. Pick one to always have that person.',
      es: 'Vacío: cualquiera de las dieciséis personas. Elige una para que sea siempre esa.',
      de: 'Leer: irgendwer von den sechzehn. Wähle eine Person, damit es immer sie ist.',
      'zh-Hant': '留空：十六人中任何一位。只選一位則永遠是那個人。',
      'zh-Hans': '留空：十六人中任何一位。只选一位则永远是那个人。',
    },
  }),
  zone: t.enum(['mixed', 'island'] as const, {
    label: { en: 'Where it sits', es: 'Dónde se sienta', de: 'Wo er sitzt', 'zh-Hant': '座位', 'zh-Hans': '座位' },
    labels: {
      mixed: { en: 'With everyone', es: 'Con todos', de: 'Bei allen', 'zh-Hant': '與大家一起', 'zh-Hans': '和大家一起' },
      island: { en: 'An island of its own', es: 'Una isla propia', de: 'Eine eigene Insel', 'zh-Hant': '自成一區', 'zh-Hans': '自成一区' },
    },
  }),
});

const officeOptions = t.object({
  office: t.enum(['weekday', ...STYLES] as const, {
    label: { en: 'Office', es: 'Oficina', de: 'Büro', 'zh-Hant': '辦公室', 'zh-Hans': '办公室' },
    help: { en: 'Seven offices with the same layout, one for each day of the week, or always the same one.', es: 'Siete oficinas con la misma distribución, una por día de la semana, o siempre la misma.', de: 'Sieben Büros mit derselben Aufteilung, eines pro Wochentag, oder immer dasselbe.', 'zh-Hant': '七間格局相同的辦公室，一週每天一間，或固定同一間。', 'zh-Hans': '七间格局相同的办公室，一周每天一间，或固定同一间。' },
    labels: STYLE_LABELS,
  }),
  labels: t.enum(['agent', 'branch', 'state', 'none'] as const, {
    label: { en: 'Labels', es: 'Etiquetas', de: 'Etiketten', 'zh-Hant': '標籤', 'zh-Hans': '标签' },
    help: {
      en: 'The project over each head, and under it the agent, the branch or what it is doing. Whoever is at your door always says what they want and for how long.',
      es: 'El proyecto sobre cada cabeza y, debajo, el agente, la rama o lo que está haciendo. Quien está en tu puerta siempre dice qué quiere y desde hace cuánto.',
      de: 'Das Projekt über jedem Kopf und darunter der Agent, der Branch oder was er gerade tut. Wer an deiner Tür steht, sagt immer, was er will und seit wann.',
      'zh-Hant': '每個人頭上顯示專案，下方是代理、分支或正在做的事。站在你門口的人一定會顯示要什麼、等了多久。',
      'zh-Hans': '每个人头上显示项目，下方是智能体、分支或正在做的事。站在你门口的人一定会显示要什么、等了多久。',
    },
    labels: {
      agent: { en: 'Project and agent', es: 'Proyecto y agente', de: 'Projekt und Agent', 'zh-Hant': '專案與代理', 'zh-Hans': '项目与智能体' },
      branch: { en: 'Project and branch', es: 'Proyecto y rama', de: 'Projekt und Branch', 'zh-Hant': '專案與分支', 'zh-Hans': '项目与分支' },
      state: { en: 'Project and what it is doing', es: 'Proyecto y qué hace', de: 'Projekt und was er tut', 'zh-Hant': '專案與正在做的事', 'zh-Hans': '项目与正在做的事' },
      none: { en: 'None (privacy)', es: 'Ninguna (privacidad)', de: 'Keine (Privatsphäre)', 'zh-Hant': '不顯示（隱私）', 'zh-Hans': '不显示（隐私）' },
    },
  }),
  groupBy: t.enum(['type', 'project', 'none'] as const, {
    label: { en: 'Side by side at the desks', es: 'Juntos en las mesas', de: 'Nebeneinander an den Tischen', 'zh-Hant': '座位安排', 'zh-Hans': '座位安排' },
    labels: {
      type: { en: 'The same kind of agent', es: 'El mismo tipo de agente', de: 'Dieselbe Agentenart', 'zh-Hant': '同類型的代理坐一起', 'zh-Hans': '同类型的智能体坐一起' },
      project: { en: 'The same project', es: 'El mismo proyecto', de: 'Dasselbe Projekt', 'zh-Hant': '同專案坐一起', 'zh-Hans': '同项目坐一起' },
      none: { en: 'As they arrive', es: 'Según llegan', de: 'Wie sie kommen', 'zh-Hant': '依到達順序', 'zh-Hans': '按到达顺序' },
    },
  }),
  you: t.string({
    placeholder: 'You',
    maxLength: 24,
    label: { en: 'Name on your office', es: 'Nombre en tu despacho', de: 'Name an deinem Büro', 'zh-Hant': '你辦公室的名牌', 'zh-Hans': '你办公室的名牌' },
    help: { en: 'Empty: "You".', es: 'Vacío: «Tú».', de: 'Leer: „Du“.', 'zh-Hant': '留空：「你」。', 'zh-Hans': '留空：“你”。' },
  }),
  showDaylight: t.boolean({
    default: true,
    label: { en: 'Light by the sun', es: 'Luz según el sol', de: 'Licht nach der Sonne', 'zh-Hant': '光線跟著太陽', 'zh-Hans': '光线跟着太阳' },
    help: { en: 'Daylight, sunset and the lamps on at night, by the sun at your place (Settings). Off: always daytime.', es: 'Luz de día, atardecer y lámparas encendidas de noche, según el sol en tu ubicación (Ajustes). Apagado: siempre de día.', de: 'Tageslicht, Sonnenuntergang und nachts die Lampen an, nach der Sonne an deinem Ort (Einstellungen). Aus: immer Tag.', 'zh-Hant': '依你所在地（設定）的太陽：白天、黃昏、夜裡開燈。關閉：永遠是白天。', 'zh-Hans': '依你所在地（设置）的太阳：白天、黄昏、夜里开灯。关闭：永远是白天。' },
  }),
  showWeather: t.boolean({
    default: true,
    label: { en: 'Weather in the windows', es: 'El tiempo en las ventanas', de: 'Wetter in den Fenstern', 'zh-Hant': '窗外天氣', 'zh-Hans': '窗外天气' },
    help: { en: 'Clouds, rain, snow and fog as they are now, from the Weather plugin (if it is installed). None on the space station.', es: 'Nubes, lluvia, nieve y niebla como están ahora, del plugin Tiempo (si está instalado). En la estación espacial, ninguno.', de: 'Wolken, Regen, Schnee und Nebel wie gerade jetzt, vom Wetter-Plugin (falls installiert). Auf der Raumstation keins.', 'zh-Hant': '雲、雨、雪、霧都照現在的天氣，取自「天氣」外掛（若已安裝）。太空站沒有天氣。', 'zh-Hans': '云、雨、雪、雾都照现在的天气，取自“天气”插件（若已安装）。空间站没有天气。' },
  }),
  showLightning: t.boolean({
    default: true,
    label: { en: 'Lightning in storms', es: 'Relámpagos en las tormentas', de: 'Blitze bei Gewitter', 'zh-Hant': '雷雨時閃電', 'zh-Hans': '雷雨时闪电' },
    help: { en: 'Now and then a flash in the windows, one at a time, never more than once a second.', es: 'De vez en cuando un destello en las ventanas, de uno en uno, nunca más de uno por segundo.', de: 'Ab und zu ein Blitz in den Fenstern, einer nach dem anderen, nie mehr als einer pro Sekunde.', 'zh-Hant': '偶爾窗外閃一下，一次一道，每秒最多一次。', 'zh-Hans': '偶尔窗外闪一下，一次一道，每秒最多一次。' },
  }),
  showInterns: t.boolean({
    default: true,
    label: { en: 'Subagents as interns', es: 'Subagentes como becarios', de: 'Subagenten als Praktikanten', 'zh-Hant': '子代理當實習生', 'zh-Hans': '子智能体当实习生' },
    help: {
      en: 'Smaller people by the desk of a session while its subagents work (up to three, then "+N"); back to the desk and gone when they finish. Only if the sessions say how many subagents they have.',
      es: 'Personas más pequeñas junto a la mesa de una sesión mientras trabajan sus subagentes (hasta tres, luego «+N»); vuelven a la mesa y se van al terminar. Solo si las sesiones dicen cuántos subagentes tienen.',
      de: 'Kleinere Personen am Tisch einer Sitzung, solange ihre Subagenten arbeiten (bis zu drei, dann „+N“); wenn sie fertig sind, zurück zum Tisch und weg. Nur wenn die Sitzungen sagen, wie viele Subagenten sie haben.',
      'zh-Hant': '工作階段的子代理工作時，桌邊會出現較小的人（最多三位，其餘顯示「+N」）；完成後回到桌邊離開。僅在工作階段提供子代理數量時顯示。',
      'zh-Hans': '会话的子智能体工作时，桌边会出现较小的人（最多三位，其余显示“+N”）；完成后回到桌边离开。仅在会话提供子智能体数量时显示。',
    },
  }),
  showDeskStuff: t.boolean({
    default: true,
    label: { en: 'Papers and cups on the desks', es: 'Papeles y tazas en las mesas', de: 'Papiere und Tassen auf den Tischen', 'zh-Hant': '桌上的文件與杯子', 'zh-Hans': '桌上的文件与杯子' },
    help: {
      en: 'A stack of papers that grows with the tokens a session spent and empty cups for what it cost, in steps. Only if the sessions give tokens or cost (not every kind of agent does).',
      es: 'Una pila de papeles que crece con los tokens que ha gastado la sesión y tazas vacías según lo que ha costado, por escalones. Solo si las sesiones dan tokens o coste (no todos los tipos de agente lo hacen).',
      de: 'Ein Papierstapel, der mit den verbrauchten Tokens einer Sitzung wächst, und leere Tassen nach ihren Kosten, in Stufen. Nur wenn die Sitzungen Tokens oder Kosten angeben (nicht jede Agentenart tut das).',
      'zh-Hant': '文件堆隨工作階段用掉的 token 增高，空杯子代表花費，分段顯示。僅在工作階段提供 token 或花費時顯示（不是每種代理都有）。',
      'zh-Hans': '文件堆随会话用掉的 token 增高，空杯子代表花费，分段显示。仅在会话提供 token 或花费时显示（不是每种智能体都有）。',
    },
  }),
  showRanks: t.boolean({
    default: true,
    label: { en: 'Ranks by model', es: 'Rangos según el modelo', de: 'Ränge nach Modell', 'zh-Hant': '依模型分級', 'zh-Hans': '按模型分级' },
    help: {
      en: 'Sessions on a big model wear a gold halo (senior), those on a small or local one a trainee’s lanyard (junior); the rest, nothing. Only if the sessions say their model.',
      es: 'Las sesiones con un modelo grande llevan un halo dorado (sénior), las de uno pequeño o local una acreditación de prácticas (júnior); el resto, nada. Solo si las sesiones dicen su modelo.',
      de: 'Sitzungen mit einem großen Modell tragen einen goldenen Heiligenschein (Senior), die mit einem kleinen oder lokalen ein Praktikanten-Band (Junior); der Rest nichts. Nur wenn die Sitzungen ihr Modell angeben.',
      'zh-Hant': '使用大型模型的工作階段頭上有金色光環（資深），小型或本機模型戴實習識別證（初階），其他不加裝飾。僅在工作階段提供模型時顯示。',
      'zh-Hans': '使用大型模型的会话头上有金色光环（资深），小型或本地模型戴实习工牌（初级），其他不加装饰。仅在会话提供模型时显示。',
    },
  }),
  seniorModels: t.string({
    default: DEFAULT_SENIOR,
    maxLength: 300,
    advanced: true,
    label: { en: 'Senior models', es: 'Modelos sénior', de: 'Senior-Modelle', 'zh-Hant': '資深模型', 'zh-Hans': '资深模型' },
    help: {
      en: 'Comma-separated: a word of the model’s name (pro matches gemini-3-pro), or a pattern with * (llama*).',
      es: 'Separados por comas: una palabra del nombre del modelo (pro vale para gemini-3-pro) o un patrón con * (llama*).',
      de: 'Durch Kommas getrennt: ein Wort des Modellnamens (pro passt auf gemini-3-pro) oder ein Muster mit * (llama*).',
      'zh-Hant': '以逗號分隔：模型名稱中的一個詞（pro 可對應 gemini-3-pro），或含 * 的模式（llama*）。',
      'zh-Hans': '用逗号分隔：模型名称中的一个词（pro 可匹配 gemini-3-pro），或带 * 的模式（llama*）。',
    },
  }),
  juniorModels: t.string({
    default: DEFAULT_JUNIOR,
    maxLength: 300,
    advanced: true,
    label: { en: 'Junior models', es: 'Modelos júnior', de: 'Junior-Modelle', 'zh-Hant': '初階模型', 'zh-Hans': '初级模型' },
    help: {
      en: 'The same way. A model in neither list, or no model, is normal.',
      es: 'Del mismo modo. Un modelo que no está en ninguna lista, o ninguno, es normal.',
      de: 'Genauso. Ein Modell in keiner Liste, oder keins, ist normal.',
      'zh-Hant': '規則相同。兩份清單都沒有的模型，或沒有模型，視為一般。',
      'zh-Hans': '规则相同。两份列表都没有的模型，或没有模型，视为普通。',
    },
  }),
  decorations: t.enum(['auto', 'off', 'christmas', 'halloween', 'newyear'] as const, {
    label: { en: 'Decorations', es: 'Decoración', de: 'Dekoration', 'zh-Hant': '節日裝飾', 'zh-Hans': '节日装饰' },
    help: {
      en: 'By date: Christmas (1 December to 6 January), Halloween (25 October to 1 November), New Year’s Eve (31 December and 1 January). Or always one of them, or none.',
      es: 'Según la fecha: Navidad (1 de diciembre a 6 de enero), Halloween (25 de octubre a 1 de noviembre), Nochevieja (31 de diciembre y 1 de enero). O siempre una de ellas, o ninguna.',
      de: 'Nach Datum: Weihnachten (1. Dezember bis 6. Januar), Halloween (25. Oktober bis 1. November), Silvester (31. Dezember und 1. Januar). Oder immer eine davon, oder keine.',
      'zh-Hant': '依日期：聖誕節（12 月 1 日至 1 月 6 日）、萬聖節（10 月 25 日至 11 月 1 日）、跨年（12 月 31 日與 1 月 1 日）。或固定其中一種，或不裝飾。',
      'zh-Hans': '依日期：圣诞节（12 月 1 日至 1 月 6 日）、万圣节（10 月 25 日至 11 月 1 日）、跨年（12 月 31 日与 1 月 1 日）。或固定其中一种，或不装饰。',
    },
    labels: {
      auto: { en: 'By date', es: 'Según la fecha', de: 'Nach Datum', 'zh-Hant': '依日期', 'zh-Hans': '依日期' },
      off: { en: 'None', es: 'Ninguna', de: 'Keine', 'zh-Hant': '不裝飾', 'zh-Hans': '不装饰' },
      christmas: { en: 'Always Christmas', es: 'Siempre Navidad', de: 'Immer Weihnachten', 'zh-Hant': '永遠是聖誕節', 'zh-Hans': '永远是圣诞节' },
      halloween: { en: 'Always Halloween', es: 'Siempre Halloween', de: 'Immer Halloween', 'zh-Hant': '永遠是萬聖節', 'zh-Hans': '永远是万圣节' },
      newyear: { en: 'Always New Year’s Eve', es: 'Siempre Nochevieja', de: 'Immer Silvester', 'zh-Hant': '永遠是跨年', 'zh-Hans': '永远是跨年' },
    },
  }),
  personByProject: t.boolean({
    label: { en: 'The same person for the same project', es: 'La misma persona para el mismo proyecto', de: 'Dieselbe Person für dasselbe Projekt', 'zh-Hant': '同一專案由同一人扮演', 'zh-Hans': '同一项目由同一人扮演' },
    help: { en: 'Off: each session keeps the person it got while it lives.', es: 'Apagado: cada sesión conserva la persona que le tocó mientras viva.', de: 'Aus: Jede Sitzung behält ihre Person, solange sie lebt.', 'zh-Hant': '關閉：每個工作階段在存續期間都保留同一個人。', 'zh-Hans': '关闭：每个会话在存续期间都保留同一个人。' },
  }),
  projects: t.filter({
    label: { en: 'Projects', es: 'Proyectos', de: 'Projekte', 'zh-Hant': '專案', 'zh-Hans': '项目' },
    help: {
      en: 'Which sessions come to the office. Empty: all. Project, repository or folder names or patterns, comma-separated: * matches anything, a leading ! leaves out (web-app, acme-*, !scratch).',
      es: 'Qué sesiones vienen a la oficina. Vacío: todas. Nombres o patrones de proyecto, repositorio o carpeta, separados por comas: * vale por cualquier cosa y un ! delante excluye (web-app, acme-*, !pruebas).',
      de: 'Welche Sitzungen ins Büro kommen. Leer: alle. Namen oder Muster von Projekten, Repositorys oder Ordnern, durch Kommas getrennt: * passt auf alles, ein ! davor schließt aus (web-app, acme-*, !test).',
      'zh-Hant': '哪些工作階段會進辦公室。留空：全部。填入專案、儲存庫或資料夾的名稱或模式，以逗號分隔：* 代表任意字元，開頭加 ! 則排除（web-app, acme-*, !scratch）。',
      'zh-Hans': '哪些会话会进办公室。留空：全部。填写项目、仓库或文件夹的名称或模式，用逗号分隔：* 匹配任意内容，开头加 ! 表示排除（web-app, acme-*, !scratch）。',
    },
  }),
  agents: t.list(agentItem, {
    label: { en: 'By kind of agent', es: 'Por tipo de agente', de: 'Nach Agentenart', 'zh-Hant': '依代理類型', 'zh-Hans': '按智能体类型' },
    help: {
      en: 'Settings for Claude Code, Antigravity (agy), Codex, Gemini CLI, Qwen, Kimi, OpenCode… one line each, or * for the rest. Kinds not listed get their usual name and colour and anyone of the sixteen.',
      es: 'Ajustes para Claude Code, Antigravity (agy), Codex, Gemini CLI, Qwen, Kimi, OpenCode… una línea por tipo, o * para el resto. Los que no están en la lista tienen su nombre y su color de siempre y cualquiera de las dieciséis personas.',
      de: 'Einstellungen für Claude Code, Antigravity (agy), Codex, Gemini CLI, Qwen, Kimi, OpenCode… eine Zeile pro Art, oder * für den Rest. Nicht aufgeführte Arten bekommen ihren üblichen Namen, ihre Farbe und irgendwen von den sechzehn.',
      'zh-Hant': '為 Claude Code、Antigravity（agy）、Codex、Gemini CLI、Qwen、Kimi、OpenCode……各設一行，或用 * 代表其他。未列出的類型使用常用名稱、顏色，並可由十六人中任何一位扮演。',
      'zh-Hans': '为 Claude Code、Antigravity（agy）、Codex、Gemini CLI、Qwen、Kimi、OpenCode……各设一行，或用 * 代表其他。未列出的类型使用常用名称、颜色，并可由十六人中任何一位扮演。',
    },
  }),
});

export type OfficeOptions = (typeof officeOptions)['default'];

// ---------- From the context to the scene ----------

export interface OfficeData {
  /** Who sits for each session (kept across restarts). */
  staff: Staff;
  /** Branch by repository, when the labels show branches. */
  branches: Record<string, string>;
}

const SKY = 'office/sky';

export function styleFor(o: Pick<OfficeOptions, 'office'>, now: number): Style {
  return o.office === 'weekday' ? styleOfDay(now) : o.office;
}

/** The light at a moment: the sun at the user's place (or the weather's, or the clock's). */
export function lightAt(now: number, o: Pick<OfficeOptions, 'showDaylight' | 'showWeather'>, sky: Sky, location: Location | undefined): Light {
  if (!o.showDaylight) return { night: 0, warmth: 0, elevation: 35 };
  const lat = location?.latitude ?? sky.latitude, lon = location?.longitude ?? sky.longitude;
  const elevation = typeof lat === 'number' && typeof lon === 'number' && (lat !== 0 || lon !== 0) ? sunElevation(now, lat, lon) : clockElevation(now);
  let night = nightOf(elevation);
  // A dark storm by day: some lamps on.
  if (o.showWeather && (sky.storm || sky.rain >= 0.8)) night = Math.max(night, 0.3);
  return { night, warmth: warmthOf(elevation), elevation };
}

function agentsOf(o: OfficeOptions): AgentSetting[] {
  return (o.agents ?? []) as AgentSetting[];
}

/** The rank lists, or none when ranks are off. */
function ranksOf(o: OfficeOptions): { senior: string[]; junior: string[] } | null {
  return o.showRanks ? { senior: patternsOf(o.seniorModels), junior: patternsOf(o.juniorModels) } : null;
}

/** The sessions the office shows. */
function officeSessions(sources: Record<string, unknown>, o: OfficeOptions): SessionView[] {
  return filterProjects(sessionsOf(sources), o.projects);
}

function layoutFor(sources: Record<string, unknown>, o: OfficeOptions, now: number, staff: Staff | undefined): Layout {
  return layoutOffice(officeSessions(sources, o), { now, zombieMs: zombieMsOf(sources), agents: agentsOf(o), groupBy: o.groupBy, byProject: o.personByProject, staff: staff ?? {}, interns: o.showInterns, ranks: ranksOf(o) });
}

/** The animation being painted, as the scene takes it. */
export function motionOf(a: AnimationFrame | undefined): Motion | undefined {
  if (!a) return undefined;
  const p = (a.plan.params ?? {}) as { kind?: string; seed?: number; from?: Record<string, { x: number; pose: Pose; place: Place }>; gone?: Leaver[] };
  if (p.kind === 'walk') return { kind: 'walk', t: a.t, from: p.from ?? {}, gone: p.gone ?? [] };
  if (p.kind === 'storm') return { kind: 'storm', t: a.t, i: a.i, seed: p.seed ?? 1 };
  if (p.kind === 'work') return { kind: 'work', t: a.t, i: a.i };
  return undefined;
}

type RenderLike = Parameters<NonNullable<(typeof office)['render']>>[1];

/** What a frame of the office is painted from: a widget's render context, or an interlude's. */
interface FrameContext {
  options: OfficeOptions;
  sources: Record<string, unknown>;
  data: OfficeData | undefined;
  now: number;
  location?: Location | undefined;
  theme: Theme;
  kit: typeof kit;
  t: (text: Localized) => string;
  plural: (n: number, forms: Record<string, PluralForms>) => string;
  fmt: Formatters;
  motion?: Motion | undefined;
  view?: { id: string } | undefined;
}

/** The light and the weather a frame is painted with (also what pictures it needs). */
function lookOfFrame(o: OfficeOptions, sources: Record<string, unknown>, now: number, location: Location | undefined): { style: Style; sky: Sky; light: Light; paintSky: boolean } {
  const sky = o.showWeather ? asSky(sources[SKY]) : NO_WEATHER;
  return { style: styleFor(o, now), sky, light: lightAt(now, o, sky, location), paintSky: o.showWeather || o.showDaylight };
}

export function frameInput(c: FrameContext): SceneInput {
  const o = c.options;
  const sessions = officeSessions(c.sources, o);
  const zombieMs = zombieMsOf(c.sources);
  const layout = layoutOffice(sessions, { now: c.now, zombieMs, agents: agentsOf(o), groupBy: o.groupBy, byProject: o.personByProject, staff: c.data?.staff ?? {}, interns: o.showInterns, ranks: ranksOf(o) });
  const queue = doorQueue(sessions, { now: c.now, zombieMs, agents: agentsOf(o) });
  const look = lookOfFrame(o, c.sources, c.now, c.location);
  return {
    layout,
    queue,
    style: look.style,
    light: look.light,
    sky: look.sky,
    paintSky: look.paintSky,
    labels: o.labels as LabelMode,
    you: o.you,
    agents: agentsOf(o),
    branches: c.data?.branches ?? {},
    now: c.now,
    theme: c.theme,
    kit: c.kit,
    t: c.t,
    plural: c.plural,
    fmt: c.fmt,
    working: layout.actors.filter((a) => a.place === 'desk').length + layout.overflow.desk,
    deskStuff: o.showDeskStuff,
    seasons: decorationsFor(o.decorations, c.now),
    ...(c.motion ? { motion: c.motion } : {}),
    ...(c.view ? { view: c.view } : {}),
  };
}

function sceneInput(ctx: RenderLike): SceneInput {
  return frameInput({
    options: ctx.options as OfficeOptions,
    sources: ctx.sources,
    data: ctx.data as OfficeData | undefined,
    now: ctx.now,
    location: ctx.location,
    theme: ctx.theme,
    kit: ctx.kit,
    t: ctx.t,
    plural: ctx.plural,
    fmt: ctx.fmt,
    motion: motionOf(ctx.anim),
    view: isView(ctx.view) ? ctx.view : undefined,
  });
}

/** The pictures the office needs for a frame with these options, sources and data, at any size (the decorations' are apart). */
function needsFor(o: OfficeOptions, sources: Record<string, unknown>, data: OfficeData | undefined, now: number, location: Location | undefined): Needs {
  const look = lookOfFrame(o, sources, now, location);
  return needsOf({ ...look, layout: layoutFor(sources, o, now, data?.staff) });
}

const isView = (v: unknown): v is { id: string } => !!v && typeof (v as { id?: unknown }).id === 'string';

/** Frames per second of a walk and of the lightning; the little work loop goes slower. */
const WALK_FPS = 12;
const WORK_FPS = 8;

/**
 * A walk when people changed places: from where each was (`prev`) to where
 * it is, newcomers in through the door, those gone out of it. Null when
 * nobody moved.
 */
export function walkPlan(before: Layout, after: Layout): AnimationPlan | null {
  const was = new Map(before.actors.map((a) => [a.id, a]));
  const now = new Set(after.actors.map((a) => a.id));
  const from: Record<string, { x: number; pose: Pose; place: Place }> = {};
  let far = 0;
  let moved = false;
  for (const a of after.actors) {
    const b = was.get(a.id);
    if (b) {
      from[a.id] = { x: b.x, pose: b.pose, place: b.place };
      if (Math.abs(b.x - a.x) > 1) moved = true;
      far = Math.max(far, Math.abs(b.x - a.x));
    } else {
      moved = true;
      far = Math.max(far, Math.abs(a.x - 330));
    }
  }
  const gone: Leaver[] = before.actors.filter((b) => !now.has(b.id)).map((b) => ({ id: b.id, x: b.x, pose: b.pose, person: b.person }));
  for (const g of gone) far = Math.max(far, Math.abs(g.x - 330));
  // Interns: new ones out of their desk, those whose subagent finished back to it.
  const wasIntern = new Map(before.interns.map((i) => [i.id, i]));
  const isIntern = new Set(after.interns.map((i) => i.id));
  for (const i of after.interns) {
    const b = wasIntern.get(i.id);
    if (b) {
      from[i.id] = { x: b.x, pose: POSE.paper, place: 'desk' };
      if (Math.abs(b.x - i.x) > 1) moved = true;
      far = Math.max(far, Math.abs(b.x - i.x));
    } else {
      moved = true;
      far = Math.max(far, Math.abs(i.x - i.home));
    }
  }
  for (const b of before.interns) {
    if (isIntern.has(b.id)) continue;
    // Back to its desk where the desk still is; else where it was.
    const desk = after.actors.find((a) => a.id === b.owner && a.place === 'desk');
    gone.push({ id: b.id, x: b.x, pose: POSE.paper, person: b.person, intern: true, to: desk ? desk.x : b.home });
  }
  if (!moved && !gone.length) return null;
  const seconds = Math.max(1.2, Math.min(3.2, far / 520));
  return { id: 'walk', frames: Math.round(seconds * WALK_FPS) + 1, fps: WALK_FPS, params: { kind: 'walk', from, gone } };
}

// ---------- The widget ----------

export const office = defineWidget({
  id: 'office',
  name: { en: 'Office', es: 'Oficina', de: 'Büro', 'zh-Hant': '辦公室', 'zh-Hans': '办公室' },
  description: {
    en: 'Your AI agent sessions as office workers in pixel art: typing at their desks, thinking, on a coffee break, slumped when stuck; what needs you queues at your office door, the longest waiting closest. The sun and the weather of your place in the windows.',
    es: 'Tus sesiones de agentes IA como oficinistas en pixel art: tecleando en su mesa, pensando, de café, derrumbados si se atascan; lo que te reclama hace cola en la puerta de tu despacho, más cerca cuanto más espera. El sol y el tiempo de tu ciudad en las ventanas.',
    de: 'Deine KI-Agenten-Sitzungen als Büroangestellte in Pixel-Art: tippend am Schreibtisch, nachdenkend, in der Kaffeepause, zusammengesunken, wenn sie festhängen; was dich braucht, steht an deiner Bürotür Schlange, wer am längsten wartet, ganz vorn. Sonne und Wetter deines Ortes in den Fenstern.',
    'zh-Hant': '把 AI 代理工作階段變成像素風的上班族：在座位上打字、思考、喝咖啡休息、卡住時癱在椅子上；需要你的人會在你辦公室門口排隊，等越久站越前面。窗外是你所在地的太陽與天氣。',
    'zh-Hans': '把 AI 智能体会话变成像素风的上班族：在座位上打字、思考、喝咖啡休息、卡住时瘫在椅子上；需要你的人会在你办公室门口排队，等越久站越前面。窗外是你所在地的太阳与天气。',
  },
  icon: 'building-2',
  category: 'agents',
  tags: ['agents', 'claude', 'antigravity', 'codex', 'gemini', 'qwen', 'kimi', 'opencode', 'pixel-art', 'scene'],
  chrome: 'bare',
  size: { min: { w: 160, h: 160 }, preferred: { w: 1920, h: 462 } },
  options: officeOptions,
  sources: ['agents/sessions', SKY, 'office/types'],
  // Light changes slowly, waits are counted in minutes; while its pictures are being decoded, again soon.
  redraw: ({ options, now }: { options: unknown; now: number }) => {
    const o = options as OfficeOptions;
    // Not before a frame lacked something (render starts decoding what it lacks).
    const ready = paintedWhole() && decoReady(picturesOf(decorationsFor(o.decorations, now)));
    return ready ? 'minute' : { everyMs: 500 };
  },
  intervalMs: 30_000,
  async fetch({ options, sources, now, dataDir, signal, canvas, location }): Promise<OfficeData> {
    const o = options as OfficeOptions;
    const sessions = shownSessions(officeSessions(sources, o), agentsOf(o));
    const file = join(dataDir, 'staff.json');
    const stored = loadStaff(file);
    const staff = layoutFor(sources, o, now, keptOf(stored)).staff;
    // The editor's previews paint on this thread: the pictures they need ready for them (only those).
    await preloadArt(canvas, needsFor(o, sources, { staff, branches: {} }, now, location));
    await preloadDeco(canvas, picturesOf(decorationsFor(o.decorations, now)));
    try {
      saveStaff(file, stored, staff, now);
    } catch {
      /* a read-only data folder: the choices hold while Kiosko runs */
    }
    const branches = o.labels === 'branch' ? await readBranches(sessions.map((s) => s.repo ?? s.cwd ?? ''), now, signal) : {};
    return { staff, branches };
  },
  urgent: ({ sources, options }) => shownSessions(officeSessions(sources, options as OfficeOptions), agentsOf(options as OfficeOptions)).some((s) => s.state === 'permission'),
  idle: ({ sources, options }) => shownSessions(officeSessions(sources, options as OfficeOptions), agentsOf(options as OfficeOptions)).length === 0,
  animationGap: { minMs: 12_000, maxMs: 32_000 },
  animationCooldownMs: 4_000,
  animationSync: true,
  animation({ trigger, options, sources, data, now, prev, rnd }) {
    const o = options as OfficeOptions;
    const after = layoutFor(sources, o, now, (data as OfficeData | undefined)?.staff);
    if (trigger === 'data') {
      if (!prev) return null;
      const before = layoutFor(prev.sources, o, now, (prev.data as OfficeData | undefined)?.staff ?? (data as OfficeData | undefined)?.staff);
      return walkPlan(before, after);
    }
    const style = styleFor(o, now);
    const sky = o.showWeather ? asSky(sources[SKY]) : NO_WEATHER;
    const outside = style !== 'space' && (o.showWeather || o.showDaylight);
    if (outside && o.showLightning && sky.storm && rnd() < 0.45) {
      return { id: 'lightning', frames: 12, fps: WALK_FPS, params: { kind: 'storm', seed: Math.floor(rnd() * 2 ** 31) } };
    }
    const typing = after.actors.some((a) => a.pose === POSE.typing);
    const falling = outside && (sky.rain > 0 || sky.snow > 0);
    if (!typing && !falling) return null;
    return { id: 'work', frames: 3 * WORK_FPS + 1, fps: WORK_FPS, params: { kind: 'work' } };
  },
  viewMs: 20_000,
  tap({ event, box, view, options, sources, data, now }) {
    const o = options as OfficeOptions;
    const layout = layoutFor(sources, o, now, (data as OfficeData | undefined)?.staff);
    const current = isView(view) ? view.id : null;
    if (!isWide(box)) {
      // The small view: each tap shows the next one at your door, then none.
      const queue = doorQueue(officeSessions(sources, o), { now, zombieMs: zombieMsOf(sources), agents: agentsOf(o) }).map((q) => q.session.session_id);
      const ids = queue.length ? queue : layout.actors.map((a) => a.id);
      if (!ids.length) return current ? { view: null } : { pass: true };
      const next = current ? ids.indexOf(current) + 1 : 0;
      return next < ids.length ? { view: { id: ids[next]! } } : { view: null };
    }
    const pad = Math.max(4, box.w / 200);
    const hit = hitRects({ layout }, box as Box)
      .filter(({ rect: r }) => event.x >= r.x - pad && event.x <= r.x + r.w + pad && event.y >= r.y - pad && event.y <= r.y + r.h + pad)
      .sort((a, b) => Math.abs(a.rect.x + a.rect.w / 2 - event.x) - Math.abs(b.rect.x + b.rect.w / 2 - event.x))[0];
    if (hit) return { view: current === hit.id ? null : { id: hit.id } };
    return current ? { view: null } : { pass: true };
  },
  render(g, ctx) {
    useCanvas(ctx.canvas);
    useArtCanvas(ctx.canvas);
    const input = sceneInput(ctx);
    // Starts decoding what is missing (painted as soon as it is there: see `redraw`), and lets go of what isn't needed.
    artReady(needsOf(input));
    paintScene(g, ctx.box, input);
  },
  demo: ({ now, locale }) => ({
    sources: { 'agents/sessions': { sessions: demoSessions(now, locale), zombieMs: 15 * MIN }, [SKY]: demoSky(now), 'office/types': { types: ['agy', 'claude', 'codex'] } },
    data: { staff: {}, branches: DEMO_BRANCHES },
  }),
});

// ---------- The visit: the office full screen now and then ----------

const visitOptions = t.object({
  ...officeOptions.props,
  showEmpty: t.boolean({
    label: { en: 'Also when nobody is in', es: 'También si no hay nadie', de: 'Auch wenn niemand da ist', 'zh-Hant': '沒人時也顯示', 'zh-Hans': '没人时也显示' },
    help: {
      en: 'Off: with no session in the office (none, or all of them hidden or filtered out), the visit doesn’t interrupt the screen.',
      es: 'Apagado: sin ninguna sesión en la oficina (no hay, o todas están ocultas o filtradas), la visita no interrumpe la pantalla.',
      de: 'Aus: Ohne Sitzung im Büro (keine, oder alle ausgeblendet oder herausgefiltert) unterbricht der Besuch den Bildschirm nicht.',
      'zh-Hant': '關閉：辦公室裡沒有任何工作階段（沒有，或全部被隱藏或篩掉）時，不會打斷螢幕。',
      'zh-Hans': '关闭：办公室里没有任何会话（没有，或全部被隐藏或筛掉）时，不会打断屏幕。',
    },
  }),
});

type VisitOptions = OfficeOptions & { showEmpty: boolean };

/** Whether the office has anyone to show (the sessions it shows: filtered, not hidden). */
function anyoneIn(sources: Record<string, unknown>, o: OfficeOptions): boolean {
  return shownSessions(officeSessions(sources, o), agentsOf(o)).length > 0;
}

export const visit = defineInterlude({
  id: 'visit',
  name: { en: 'A visit to the office', es: 'Visita a la oficina', de: 'Besuch im Büro', 'zh-Hant': '到辦公室看看', 'zh-Hans': '到办公室看看' },
  description: {
    en: 'Now and then, the office full screen for a minute: your sessions at work at their desks, what needs you at your door, the weather in the windows. Set how often and for how long in the screen’s interludes (every 5 minutes for 1 minute, say).',
    es: 'De vez en cuando, la oficina a pantalla completa durante un minuto: tus sesiones trabajando en su mesa, lo que te reclama en tu puerta, el tiempo en las ventanas. Cada cuánto y cuánto dura se elige en los interludios de la pantalla (cada 5 minutos durante 1 minuto, por ejemplo).',
    de: 'Ab und zu das Büro im Vollbild für eine Minute: deine Sitzungen bei der Arbeit an ihren Tischen, was dich braucht, an deiner Tür, das Wetter in den Fenstern. Wie oft und wie lange, stellst du in den Zwischenspielen des Bildschirms ein (etwa alle 5 Minuten für 1 Minute).',
    'zh-Hant': '每隔一段時間，辦公室全螢幕顯示一分鐘：你的工作階段在座位上工作，需要你的人在你門口，窗外是天氣。多久一次、持續多久，在螢幕的插播設定中選擇（例如每 5 分鐘播 1 分鐘）。',
    'zh-Hans': '每隔一段时间，办公室全屏显示一分钟：你的会话在座位上工作，需要你的人在你门口，窗外是天气。多久一次、持续多久，在屏幕的插播设置中选择（例如每 5 分钟播 1 分钟）。',
  },
  icon: 'building-2',
  options: visitOptions,
  sources: ['agents/sessions', SKY],
  fps: VISIT_FPS,
  preview: { video: 'docs/visit.webm', poster: 'docs/visit.jpg' },
  async prepare(ctx) {
    const o = ctx.options as VisitOptions;
    if (!o.showEmpty && !anyoneIn(ctx.sources, o)) return null;
    useCanvas(ctx.canvas);
    useArtCanvas(ctx.canvas);
    // The same people as on the widget (its choices, read only); someone new, by its id as there.
    const staff = keptOf(loadStaff(join(ctx.dataDir, 'staff.json')));
    const shown = shownSessions(officeSessions(ctx.sources, o), agentsOf(o));
    const branches = o.labels === 'branch' ? await readBranches(shown.map((s) => s.repo ?? s.cwd ?? ''), ctx.now) : {};
    const input = frameInput({ options: o, sources: ctx.sources, data: { staff, branches }, now: ctx.now, location: ctx.location, theme: ctx.theme, kit, t: ctx.t, plural: ctx.plural, fmt: ctx.fmt });
    await preloadArt(ctx.canvas, needsOf(input));
    await preloadDeco(ctx.canvas, picturesOf(input.seasons));
    const outside = input.style !== 'space' && input.paintSky;
    const plan = visitPlan({ storm: outside && o.showLightning && input.sky.storm, seed: ctx.seed });
    const box = { x: 0, y: 0, w: ctx.width, h: ctx.height };
    return {
      frames: plan.frames,
      draw(g, i) {
        // Only the clock moves on: the time at your door counts up.
        paintScene(g, box, { ...input, now: input.now + Math.round((i * 1000) / VISIT_FPS), motion: visitMotion(plan, i) });
      },
    };
  },
  // Not with nobody in (unless asked). Someone at your door is no reason to stay away: the visit shows them there.
  skip: ({ sources, options }) => !(options as VisitOptions).showEmpty && !anyoneIn(sources, options as VisitOptions),
});

// ---------- The plugin ----------

export default definePlugin({
  id: 'office',
  name: { en: 'Office', es: 'Oficina', de: 'Büro', 'zh-Hant': '辦公室', 'zh-Hans': '办公室' },
  version: VERSION,
  languages: ['en', 'es', 'de', 'zh-Hant', 'zh-Hans'],
  sdk: '^0.2.0',
  description: {
    en: 'Your AI agent sessions as office workers in pixel art: what needs you queues at your door. Seven offices, the sun and the weather of your place in the windows.',
    es: 'Tus sesiones de agentes IA como oficinistas en pixel art: lo que te reclama hace cola en tu puerta. Siete oficinas, con el sol y el tiempo de tu ciudad en las ventanas.',
    de: 'Deine KI-Agenten-Sitzungen als Büroangestellte in Pixel-Art: Was dich braucht, steht an deiner Tür Schlange. Sieben Büros, Sonne und Wetter deines Ortes in den Fenstern.',
    'zh-Hant': '把 AI 代理工作階段變成像素風上班族：需要你的人在你門口排隊。七間辦公室，窗外是你所在地的太陽與天氣。',
    'zh-Hans': '把 AI 智能体会话变成像素风上班族：需要你的人在你门口排队。七间办公室，窗外是你所在地的太阳与天气。',
  },
  author: 'Kiosko',
  license: 'MIT',
  icon: 'building-2',
  permissions: { exec: ['git'], sources: ['agents/sessions', 'weather/current'] },
  // Measured: `kiosko plugins check --resources` 29.6 MB settled (peak 34.7); in a sandbox of Kiosko
  // 0.2.29, run isolated with real sessions on a 1920×462 bar and a 320×240, its process holds 172 MB
  // (peak 187) against 147 MB (peak 162) of a plugin that paints a line of text: some 25 MB more. With
  // the visit playing on both screens nonstop, 200 MB (peak 258: the frames Kiosko's process for the
  // plugin makes and sends, which V8 collects late; a plugin playing a blank interlude peaks at 199).
  // 0.1.0 held 188 MB (peak 198) with the widget only.
  // The widget paints once a minute (short animations every 12-32 s where it isn't isolated); the
  // visit, 6 frames a second while it plays.
  resources: {
    memoryMb: 30,
    cpu: 'medium',
    note: {
      en: 'Today’s office and the people in it, decoded (about 10 MB); the visit paints 6 frames a second while it plays.',
      es: 'La oficina de hoy y las personas que hay en ella, decodificadas (unos 10 MB); la visita pinta 6 fotogramas por segundo mientras dura.',
      de: 'Das heutige Büro und die Personen darin, dekodiert (etwa 10 MB); der Besuch malt 6 Bilder pro Sekunde, solange er läuft.',
      'zh-Hant': '今天的辦公室和裡面的人物圖片（約 10 MB）；插播播放時每秒繪製 6 格。',
      'zh-Hans': '今天的办公室和里面的人物图片（约 10 MB）；插播播放时每秒绘制 6 帧。',
    },
  },
  // Its sources read other sources (Kiosko 0.2.24 and later).
  requires: ['agents/sessions', 'source-deps'],
  optional: ['weather/current'],
  sources: [skySource, typesSource],
  widgets: [office],
  interludes: [visit],
  templates: [
    {
      id: 'office',
      name: { en: 'Office', es: 'Oficina', de: 'Büro', 'zh-Hant': '辦公室', 'zh-Hans': '办公室' },
      icon: 'building-2',
      wide: [{ x: 0, y: 0, w: 1, h: 1, widgets: ['office'], chrome: 'bare' }],
      square: [{ x: 0, y: 0, w: 1, h: 1, widgets: ['office'], chrome: 'bare' }],
    },
  ],
});

