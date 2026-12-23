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
import { artHeld, artReady, decoReady, preloadArt, preloadDeco, STYLES, styleOfDay, useArtCanvas, type Needs, type Style } from './art.ts';
import type { Box as Tile } from './building.ts';
import { decorationsFor } from './deco.ts';
import { DEFAULT_JUNIOR, DEFAULT_SENIOR, patternsOf } from './rank.ts';
import { readBranches } from './branch.ts';
import { useCanvas } from './canvas.ts';
import { DEMO_BRANCHES, demoSessions, demoSky } from './demo.ts';
import { POSE, doorQueue, layoutOffice, shownSessions, type Layout, type Place, type Pose } from './layout.ts';
import { clockElevation, nightOf, sunElevation, warmthOf } from './light.ts';
import { PEOPLE, PERSON_LABELS, type Staff } from './people.ts';
import { extraPictures, floorsFor, hitRects, mergeNeeds, needsOf, paintedWhole, paintScene, smallView, type From, type LabelMode, type Leaver, type Light, type Motion, type SceneInput } from './scene.ts';
import { buildOf } from './hd.ts';
import { builtOf, keptOf, loadBuilds, loadStaff, saveBuilds, saveStaff } from './store.ts';
import { filterProjects, sessionsOf, zombieMsOf, type SessionView } from './types.ts';
import { VERSION } from './version.ts';
import { visitMotion, visitPlan, VISIT_FPS } from './visit.ts';
import { asSky, NO_WEATHER, skyOf, type Sky } from './weather.ts';
import { coffeePot, type CoffeeData } from './coffee.ts';
import { coffeeSource, homeSource, partySource, rackSource } from './connect.ts';
import { CALLS, HA, SWITCHBOT, youOf, type HomeData, type PresenceFrom } from './home.ts';
import { cheering, pizzaTime, type PartyData } from './party.ts';
import { GITLAB, rackStateOf, RUNNERS, type RackData, type RackFrom } from './rack.ts';
import { USAGE } from './coffee.ts';
import { demoExtras } from './demo.ts';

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
  graphics: t.enum(['pixel', 'hd'] as const, {
    label: { en: 'Graphics', es: 'Gráficos', de: 'Grafik', 'zh-Hant': '畫面風格', 'zh-Hans': '画面风格' },
    help: {
      en: 'Pixel art costs the least to paint. High definition: seven offices in 3D, lit lamp by lamp, with people who walk, get bored after ten minutes (a game, bricks, a nap…) and an office cat; it takes about twice the CPU per frame, more little animations and some 55 MB more memory.',
      es: 'El pixel art es lo que menos cuesta pintar. Alta definición: siete oficinas en 3D, iluminadas lámpara a lámpara, con gente que camina, se aburre a los diez minutos (consola, bloques, una siesta…) y un gato de oficina; gasta el doble de CPU por fotograma, se anima más a menudo y ocupa unos 55 MB más de memoria.',
      de: 'Pixel-Art kostet beim Malen am wenigsten. High Definition: sieben Büros in 3D, Lampe für Lampe beleuchtet, mit Leuten, die gehen, sich nach zehn Minuten langweilen (Spielkonsole, Bausteine, ein Nickerchen…), und einer Bürokatze; braucht etwa doppelt so viel CPU pro Bild, bewegt sich öfter und belegt rund 55 MB mehr Speicher.',
      'zh-Hant': '像素風繪製成本最低。高畫質：七間 3D 辦公室，每盞燈分別打光，人物會走路，等十分鐘就會無聊（打電動、堆積木、小睡……），還有一隻辦公室貓；每格 CPU 用量約兩倍，動畫較頻繁，記憶體約多 55 MB。',
      'zh-Hans': '像素风绘制成本最低。高清：七间 3D 办公室，每盏灯分别打光，人物会走路，等十分钟就会无聊（打游戏、搭积木、小睡……），还有一只办公室猫；每帧 CPU 用量约两倍，动画更频繁，内存约多 55 MB。',
    },
    labels: {
      pixel: { en: 'Pixel art (low CPU)', es: 'Pixel art (poca CPU)', de: 'Pixel-Art (wenig CPU)', 'zh-Hant': '像素風（低 CPU）', 'zh-Hans': '像素风（低 CPU）' },
      hd: { en: 'High definition (more CPU)', es: 'Alta definición (más CPU)', de: 'High Definition (mehr CPU)', 'zh-Hant': '高畫質（較多 CPU）', 'zh-Hans': '高清（较多 CPU）' },
    },
  }),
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
  showYou: t.boolean({
    default: true,
    label: { en: 'You in your office', es: 'Tú en tu despacho', de: 'Du in deinem Büro', 'zh-Hant': '你在辦公室裡', 'zh-Hans': '你在办公室里' },
    help: {
      en: 'You at the desk of your glass office; on the phone with the door shut during a call (the Calls plugin), and out, the room dark, when you are not home (Home Assistant or SwitchBot). Off: an empty office, as before.',
      es: 'Tú en la mesa de tu despacho de cristal; al teléfono y con la puerta cerrada durante una llamada (plugin Llamadas), y fuera, con la luz apagada, cuando no estás en casa (Home Assistant o SwitchBot). Apagado: el despacho vacío, como antes.',
      de: 'Du am Schreibtisch deines Glasbüros; am Telefon bei geschlossener Tür während eines Anrufs (Anrufe-Plugin), und weg, das Licht aus, wenn du nicht zu Hause bist (Home Assistant oder SwitchBot). Aus: ein leeres Büro wie bisher.',
      'zh-Hant': '你坐在玻璃辦公室的桌前；通話時（「通話」外掛）拿著電話、關上門；不在家時（Home Assistant 或 SwitchBot）辦公室熄燈、空無一人。關閉：辦公室和以前一樣空著。',
      'zh-Hans': '你坐在玻璃办公室的桌前；通话时（“通话”插件）拿着电话、关上门；不在家时（Home Assistant 或 SwitchBot）办公室熄灯、空无一人。关闭：办公室和以前一样空着。',
    },
  }),
  me: t.enum(PEOPLE, {
    default: 'hoodie',
    labels: PERSON_LABELS,
    label: { en: 'Who you are', es: 'Quién eres tú', de: 'Wer du bist', 'zh-Hant': '你是誰', 'zh-Hans': '你是谁' },
    help: { en: 'One of the sixteen people. No session gets that person while you are shown.', es: 'Una de las dieciséis personas. Mientras se te muestre, ninguna sesión tendrá esa persona.', de: 'Eine der sechzehn Personen. Solange du gezeigt wirst, bekommt keine Sitzung diese Person.', 'zh-Hant': '十六人中的一位。顯示你時，不會有工作階段使用這個人。', 'zh-Hans': '十六人中的一位。显示你时，不会有会话使用这个人。' },
  }),
  showCall: t.boolean({
    default: true,
    label: { en: 'On the phone during calls', es: 'Al teléfono durante las llamadas', de: 'Am Telefon während Anrufen', 'zh-Hant': '通話時講電話', 'zh-Hans': '通话时打电话' },
    help: {
      en: 'While an app holds your microphone (the Calls plugin), you are on the phone with a sign on the door, and those at your door wait patiently, no hands up.',
      es: 'Mientras una aplicación tenga tu micrófono (plugin Llamadas), estás al teléfono con un cartel en la puerta, y los que esperan en tu puerta lo hacen con paciencia, sin levantar la mano.',
      de: 'Solange eine App dein Mikrofon nutzt (Anrufe-Plugin), telefonierst du mit einem Schild an der Tür, und wer an deiner Tür wartet, wartet geduldig, ohne Hand oben.',
      'zh-Hant': '有應用程式在用你的麥克風時（「通話」外掛），你在講電話、門上掛牌子，門口排隊的人會耐心等，不舉手。',
      'zh-Hans': '有应用在用你的麦克风时（“通话”插件），你在打电话、门上挂牌子，门口排队的人会耐心等，不举手。',
    },
  }),
  presence: t.enum(['auto', 'homeassistant', 'switchbot', 'off'] as const, {
    default: 'auto',
    label: { en: 'Whether you are home, from', es: 'Si estás en casa, según', de: 'Ob du zu Hause bist, laut', 'zh-Hant': '是否在家，依據', 'zh-Hans': '是否在家，依据' },
    help: {
      en: 'Out: your office empty and dark, and those waiting for you sit down. Automatic: Home Assistant if it says, else SwitchBot’s sensors. Neither installed: always in.',
      es: 'Fuera: tu despacho vacío y a oscuras, y los que te esperan se sientan. Automático: Home Assistant si lo dice, si no los sensores de SwitchBot. Sin ninguno instalado: siempre dentro.',
      de: 'Weg: dein Büro leer und dunkel, und wer auf dich wartet, setzt sich. Automatisch: Home Assistant, wenn es etwas sagt, sonst die SwitchBot-Sensoren. Keins installiert: immer da.',
      'zh-Hant': '外出時：辦公室空著、熄燈，等你的人會坐下來等。自動：優先用 Home Assistant，否則用 SwitchBot 感測器。兩者都沒裝：永遠在。',
      'zh-Hans': '外出时：办公室空着、熄灯，等你的人会坐下来等。自动：优先用 Home Assistant，否则用 SwitchBot 传感器。两者都没装：永远在。',
    },
    labels: {
      auto: { en: 'Automatic', es: 'Automático', de: 'Automatisch', 'zh-Hant': '自動', 'zh-Hans': '自动' },
      homeassistant: { en: 'Home Assistant', es: 'Home Assistant', de: 'Home Assistant', 'zh-Hant': 'Home Assistant', 'zh-Hans': 'Home Assistant' },
      switchbot: { en: 'SwitchBot sensors', es: 'Sensores SwitchBot', de: 'SwitchBot-Sensoren', 'zh-Hant': 'SwitchBot 感測器', 'zh-Hans': 'SwitchBot 传感器' },
      off: { en: 'Nothing: always in', es: 'Nada: siempre dentro', de: 'Nichts: immer da', 'zh-Hant': '不偵測：永遠在', 'zh-Hans': '不检测：永远在' },
    },
  }),
  presenceFilter: t.filter({
    advanced: true,
    label: { en: 'Your presence sensors', es: 'Tus sensores de presencia', de: 'Deine Anwesenheitssensoren', 'zh-Hant': '你的在場感測器', 'zh-Hans': '你的人在传感器' },
    help: {
      en: 'Names or ids, comma-separated, with * and !: person.alex, binary_sensor.study_occupancy, Study. Empty: every person in Home Assistant (home if any is), every SwitchBot motion or presence sensor.',
      es: 'Nombres o ids, separados por comas, con * y !: person.alex, binary_sensor.despacho_ocupacion, Despacho. Vacío: todas las personas de Home Assistant (en casa si alguna lo está), todos los sensores de movimiento o presencia SwitchBot.',
      de: 'Namen oder IDs, durch Kommas getrennt, mit * und !: person.alex, binary_sensor.arbeitszimmer_belegung, Arbeitszimmer. Leer: alle Personen in Home Assistant (zu Hause, wenn eine es ist), alle Bewegungs- oder Anwesenheitssensoren von SwitchBot.',
      'zh-Hant': '名稱或 id，以逗號分隔，可用 * 和 !：person.alex、binary_sensor.study_occupancy、Study。留空：Home Assistant 的所有人員（有人在家即算在家）、所有 SwitchBot 動作或在場感測器。',
      'zh-Hans': '名称或 id，用逗号分隔，支持 * 和 !：person.alex、binary_sensor.study_occupancy、Study。留空：Home Assistant 的所有人员（有人在家即算在家）、所有 SwitchBot 运动或人在传感器。',
    },
  }),
  awayAfterMs: t.duration({
    default: 30 * MIN,
    min: 5 * MIN,
    max: 8 * 60 * MIN,
    advanced: true,
    label: { en: 'Out after no motion for', es: 'Fuera tras no ver a nadie durante', de: 'Weg nach keiner Bewegung seit', 'zh-Hant': '多久沒偵測到動作就算外出', 'zh-Hans': '多久没检测到动作就算外出' },
    help: { en: 'SwitchBot’s sensors only: how long they see no one before you count as out.', es: 'Solo con los sensores SwitchBot: cuánto tiempo sin ver a nadie antes de contarte como fuera.', de: 'Nur bei SwitchBot-Sensoren: wie lange sie niemanden sehen, bis du als weg giltst.', 'zh-Hant': '僅適用 SwitchBot 感測器：多久沒看到人才算你外出。', 'zh-Hans': '仅适用 SwitchBot 传感器：多久没看到人才算你外出。' },
  }),
  rack: t.enum(['auto', 'gitlab', 'runners', 'off'] as const, {
    default: 'auto',
    label: { en: 'The server rack shows', es: 'El rack de servidores muestra', de: 'Das Server-Rack zeigt', 'zh-Hant': '伺服器機櫃顯示', 'zh-Hans': '服务器机柜显示' },
    help: {
      en: 'Its lights blink green while your pipelines run, stay red a while when one fails and are off when nothing runs. Automatic: GitLab and your runners, whichever is installed. Off, or neither installed: some lights blinking now and then.',
      es: 'Sus luces parpadean en verde mientras corren tus pipelines, se quedan en rojo un rato cuando falla uno y se apagan cuando no corre nada. Automático: GitLab y tus runners, lo que esté instalado. Apagado, o sin ninguno: algunas luces parpadean de vez en cuando.',
      de: 'Seine Lichter blinken grün, solange deine Pipelines laufen, bleiben eine Weile rot, wenn eine fehlschlägt, und sind aus, wenn nichts läuft. Automatisch: GitLab und deine Runner, was installiert ist. Aus, oder keins installiert: ab und zu blinken ein paar Lichter.',
      'zh-Hant': '管線執行時燈號閃綠燈，有管線失敗時亮紅燈一段時間，沒有東西執行時熄燈。自動：GitLab 和你的 Runner，裝了哪個用哪個。關閉或都沒裝：偶爾閃幾個燈。',
      'zh-Hans': '流水线运行时灯闪绿色，有流水线失败时亮红灯一段时间，没有东西运行时熄灯。自动：GitLab 和你的 Runner，装了哪个用哪个。关闭或都没装：偶尔闪几个灯。',
    },
    labels: {
      auto: { en: 'Your pipelines (automatic)', es: 'Tus pipelines (automático)', de: 'Deine Pipelines (automatisch)', 'zh-Hant': '你的管線（自動）', 'zh-Hans': '你的流水线（自动）' },
      gitlab: { en: 'GitLab’s pipelines', es: 'Los pipelines de GitLab', de: 'Die Pipelines von GitLab', 'zh-Hant': 'GitLab 管線', 'zh-Hans': 'GitLab 流水线' },
      runners: { en: 'Your runners’ jobs', es: 'Los trabajos de tus runners', de: 'Die Jobs deiner Runner', 'zh-Hant': '你的 Runner 作業', 'zh-Hans': '你的 Runner 作业' },
      off: { en: 'Nothing (decoration)', es: 'Nada (decoración)', de: 'Nichts (Dekoration)', 'zh-Hant': '不顯示（裝飾）', 'zh-Hans': '不显示（装饰）' },
    },
  }),
  rackRedMs: t.duration({
    default: 15 * MIN,
    min: MIN,
    max: 4 * 60 * MIN,
    advanced: true,
    label: { en: 'Red after a failure for', es: 'En rojo tras un fallo durante', de: 'Rot nach einem Fehler für', 'zh-Hant': '失敗後亮紅燈多久', 'zh-Hans': '失败后亮红灯多久' },
  }),
  showCoffee: t.boolean({
    default: true,
    label: { en: 'The coffee pot is your AI allowance', es: 'La cafetera es tu cupo de IA', de: 'Die Kaffeekanne ist dein KI-Kontingent', 'zh-Hant': '咖啡壺代表你的 AI 額度', 'zh-Hans': '咖啡壶代表你的 AI 额度' },
    help: {
      en: 'The pot empties as your Claude limit (the Usage plugin) runs out; near it, someone at the coffee corner looks at it sadly; past it, a “No coffee” sign. It fills again when the limit renews.',
      es: 'La cafetera se vacía a medida que se gasta tu límite de Claude (plugin Uso); cerca del límite, alguien en el rincón del café la mira con pena; pasado, un cartel de «Sin café». Se vuelve a llenar cuando se renueva.',
      de: 'Die Kanne leert sich, während dein Claude-Limit (Nutzungs-Plugin) aufgebraucht wird; kurz davor schaut jemand in der Kaffeeecke traurig hin; danach ein Schild „Kein Kaffee“. Sie füllt sich wieder, wenn das Limit erneuert wird.',
      'zh-Hant': '咖啡壺隨你的 Claude 限額（「用量」外掛）用掉而變空；快用完時，咖啡角的人會難過地看著它；超過後掛上「沒咖啡了」的牌子。限額重置後會再裝滿。',
      'zh-Hans': '咖啡壶随你的 Claude 限额（“用量”插件）用掉而变空；快用完时，咖啡角的人会难过地看着它；超过后挂上“没咖啡了”的牌子。限额重置后会再装满。',
    },
  }),
  coffeeLowAt: t.integer({
    default: 85,
    min: 50,
    max: 99,
    unit: '%',
    advanced: true,
    label: { en: 'Nearly out of coffee at', es: 'Casi sin café al', de: 'Fast kein Kaffee mehr bei', 'zh-Hant': '快沒咖啡的門檻', 'zh-Hans': '快没咖啡的门槛' },
  }),
  showParty: t.boolean({
    default: true,
    label: { en: 'Celebrations', es: 'Celebraciones', de: 'Feiern', 'zh-Hant': '慶祝', 'zh-Hans': '庆祝' },
    help: {
      en: 'A session that finishes its work (ready after working a while) or opens a pull request cheers under some confetti for two minutes: small pieces drifting down, no flashes.',
      es: 'Una sesión que termina su trabajo (lista tras trabajar un rato) o abre una pull request lo celebra con confeti durante dos minutos: trocitos que caen despacio, sin destellos.',
      de: 'Eine Sitzung, die ihre Arbeit beendet (bereit, nachdem sie eine Weile gearbeitet hat) oder einen Pull Request öffnet, jubelt zwei Minuten lang unter Konfetti: kleine Schnipsel, die langsam fallen, kein Blitzen.',
      'zh-Hant': '工作階段完成工作（工作一陣子後變成就緒）或開了 PR 時，會在彩帶中歡呼兩分鐘：小紙片慢慢飄落，不會閃爍。',
      'zh-Hans': '会话完成工作（工作一阵子后变为就绪）或开了 PR 时，会在彩纸中欢呼两分钟：小纸片慢慢飘落，不会闪烁。',
    },
  }),
  pizzaAfter: t.integer({
    default: 15,
    min: 0,
    max: 500,
    label: { en: 'Friday pizza after this many sessions', es: 'Pizza el viernes tras tantas sesiones', de: 'Freitagspizza ab so vielen Sitzungen', 'zh-Hant': '週五披薩所需的工作階段數', 'zh-Hans': '周五披萨所需的会话数' },
    help: {
      en: 'On Friday from 3 pm, a box of pizza on the meeting table if this many sessions finished their work this week. 0: never.',
      es: 'El viernes desde las 15:00, una caja de pizza en la mesa de reuniones si esta semana han terminado su trabajo tantas sesiones. 0: nunca.',
      de: 'Freitags ab 15 Uhr eine Pizzaschachtel auf dem Besprechungstisch, wenn diese Woche so viele Sitzungen ihre Arbeit beendet haben. 0: nie.',
      'zh-Hant': '週五下午 3 點起，若本週有這麼多個工作階段完成工作，會議桌上會出現一盒披薩。0：永不。',
      'zh-Hans': '周五下午 3 点起，若本周有这么多会话完成工作，会议桌上会出现一盒披萨。0：从不。',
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
  /** The set of bricks each session finished while it waited, for its desk (high definition). */
  builds?: Record<string, string>;
}

const SKY = 'office/sky';
const HOME = 'office/home';
const RACK_SOURCE = 'office/rack';
const COFFEE = 'office/coffee';
const PARTY = 'office/party';
/** What the widget and the visit read. */
const SOURCES = ['agents/sessions', SKY, HOME, RACK_SOURCE, COFFEE, PARTY];

/** What 0.2 adds to a frame: you, the rack, the coffee pot, celebrations and the pizza, from the sources and the options. */
export function extrasOf(o: OfficeOptions, sources: Record<string, unknown>, now: number) {
  const you = youOf(sources[HOME] as Partial<HomeData> | undefined, { showYou: o.showYou, showCall: o.showCall, presence: o.presence as PresenceFrom, presenceFilter: o.presenceFilter, awayAfterMs: o.awayAfterMs }, now);
  const party = o.showParty ? (sources[PARTY] as Partial<PartyData> | undefined) : undefined;
  return {
    you: you ? { ...you, person: Math.max(0, PEOPLE.indexOf(o.me as (typeof PEOPLE)[number])) } : null,
    rack: rackStateOf(sources[RACK_SOURCE] as Partial<RackData> | undefined, o.rack as RackFrom, o.rackRedMs, now),
    coffee: coffeePot(sources[COFFEE] as Partial<CoffeeData> | null | undefined, o.showCoffee, o.coffeeLowAt),
    cheer: party ? cheering(party, now) : [],
    pizza: o.showParty && pizzaTime(sources[PARTY] as Partial<PartyData> | undefined, o.pizzaAfter, now),
  };
}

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

function layoutFor(sources: Record<string, unknown>, o: OfficeOptions, now: number, staff: Staff | undefined, box?: Tile): Layout {
  const x = extrasOf(o, sources, now);
  return layoutOffice(officeSessions(sources, o), { now, zombieMs: zombieMsOf(sources), agents: agentsOf(o), groupBy: o.groupBy, byProject: o.personByProject, staff: staff ?? {}, interns: o.showInterns, ranks: ranksOf(o), you: x.you?.state ?? null, reserved: x.you ? x.you.person : null, cheer: x.cheer, hd: o.graphics === 'hd', floors: box ? floorsFor(box, o.graphics) : undefined });
}

/** The animation being painted, as the scene takes it. */
export function motionOf(a: AnimationFrame | undefined): Motion | undefined {
  if (!a) return undefined;
  const p = (a.plan.params ?? {}) as { kind?: string; seed?: number; from?: Record<string, From>; gone?: Leaver[] };
  if (p.kind === 'walk') return { kind: 'walk', t: a.t, from: p.from ?? {}, gone: p.gone ?? [] };
  if (p.kind === 'storm') return { kind: 'storm', t: a.t, i: a.i, seed: p.seed ?? 1 };
  if (p.kind === 'work') return { kind: 'work', t: a.t, i: Math.round((a.i * 3 * WORK_FPS) / Math.max(1, a.plan.frames - 1)), ...(p.seed !== undefined ? { seed: p.seed } : {}) };
  if (p.kind === 'party') return { kind: 'party', t: a.t, i: a.i };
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
  /** Where it is painted: its shape says how many floors there are. */
  box?: Tile | undefined;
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
  const layout = layoutFor(c.sources, o, c.now, c.data?.staff, c.box);
  const x = extrasOf(o, c.sources, c.now);
  const queue = doorQueue(sessions, { now: c.now, zombieMs, agents: agentsOf(o) });
  const look = lookOfFrame(o, c.sources, c.now, c.location);
  return {
    layout,
    queue,
    graphics: o.graphics,
    mixed: o.office === 'weekday',
    style: look.style,
    light: look.light,
    sky: look.sky,
    paintSky: look.paintSky,
    labels: o.labels as LabelMode,
    youName: o.you,
    you: x.you,
    rack: x.rack,
    coffee: x.coffee,
    cheer: x.cheer,
    pizza: x.pizza,
    agents: agentsOf(o),
    branches: c.data?.branches ?? {},
    builds: c.data?.builds ?? {},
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
    box: ctx.box,
    view: isView(ctx.view) ? ctx.view : undefined,
  });
}

/** The shapes the widget was painted at lately: what each needs is kept decoded for all. */
const shapes = new Map<string, { box: Tile; at: number }>();
const SHAPE_IDLE_MS = 5 * MIN;

function noteShape(box: Tile): void {
  shapes.set(`${Math.round(box.w)}x${Math.round(box.h)}`, { box: { x: 0, y: 0, w: box.w, h: box.h }, at: Date.now() });
  for (const [k, v] of shapes) if (Date.now() - v.at > SHAPE_IDLE_MS) shapes.delete(k);
}

/** The pictures the office needs for a frame with these options, sources and data, at the sizes it is seen (the decorations' are apart). */
function needsFor(o: OfficeOptions, sources: Record<string, unknown>, data: OfficeData | undefined, now: number, location: Location | undefined): Needs {
  const look = lookOfFrame(o, sources, now, location), you = extrasOf(o, sources, now).you;
  const boxes: (Tile | undefined)[] = shapes.size ? [...shapes.values()].map((x) => x.box) : [undefined];
  return mergeNeeds(boxes.map((box) => needsOf({ ...look, graphics: o.graphics, mixed: o.office === 'weekday', now, layout: layoutFor(sources, o, now, data?.staff, box), you }, box)), o.graphics === 'hd');
}

const isView = (v: unknown): v is { id: string } => !!v && typeof (v as { id?: unknown }).id === 'string';

/** Frames per second of a walk and of the lightning; the little work loop goes slower. */
const WALK_FPS = 12;
const WORK_FPS = 8;
/** From this many pixels (between 1440p and 4K), high definition moves at half the pace: a frame takes longer to paint. */
const HUGE = 5e6;

/**
 * A walk when people changed places: from where each was (`prev`) to where
 * it is, newcomers in through the door, those gone out of it. Null when
 * nobody moved.
 */
export function walkPlan(before: Layout, after: Layout): AnimationPlan | null {
  const was = new Map(before.actors.map((a) => [a.id, a]));
  const now = new Set(after.actors.map((a) => a.id));
  const from: Record<string, From> = {};
  let far = 0;
  let moved = false;
  for (const a of after.actors) {
    const b = was.get(a.id);
    if (b) {
      from[a.id] = { x: b.x, pose: b.pose, place: b.place, floor: b.floor };
      if (b.floor !== a.floor) (moved = true), (far = Math.max(far, Math.abs(b.x - 330), Math.abs(a.x - 330)));
      if (Math.abs(b.x - a.x) > 1) moved = true;
      far = Math.max(far, Math.abs(b.x - a.x));
    } else {
      moved = true;
      far = Math.max(far, Math.abs(a.x - 330));
    }
  }
  const gone: Leaver[] = before.actors.filter((b) => !now.has(b.id)).map((b) => ({ id: b.id, x: b.x, pose: b.pose, person: b.person, floor: b.floor }));
  for (const g of gone) far = Math.max(far, Math.abs(g.x - 330));
  // Interns: new ones out of their desk, those whose subagent finished back to it.
  const wasIntern = new Map(before.interns.map((i) => [i.id, i]));
  const isIntern = new Set(after.interns.map((i) => i.id));
  for (const i of after.interns) {
    const b = wasIntern.get(i.id);
    if (b) {
      from[i.id] = { x: b.x, pose: POSE.paper, place: 'desk', floor: b.floor };
      if (b.floor !== i.floor) moved = true;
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
    gone.push({ id: b.id, x: b.x, pose: POSE.paper, person: b.person, floor: b.floor, intern: true, to: desk ? desk.x : b.home });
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
    en: 'Your AI agent sessions as office workers, in pixel art or in high definition: typing at their desks, thinking, on a coffee break, slumped when stuck; what needs you queues at your office door, the longest waiting closest. The sun and the weather of your place in the windows.',
    es: 'Tus sesiones de agentes IA como oficinistas, en pixel art o en alta definición: tecleando en su mesa, pensando, de café, derrumbados si se atascan; lo que te reclama hace cola en la puerta de tu despacho, más cerca cuanto más espera. El sol y el tiempo de tu ciudad en las ventanas.',
    de: 'Deine KI-Agenten-Sitzungen als Büroangestellte, in Pixel-Art oder in High Definition: tippend am Schreibtisch, nachdenkend, in der Kaffeepause, zusammengesunken, wenn sie festhängen; was dich braucht, steht an deiner Bürotür Schlange, wer am längsten wartet, ganz vorn. Sonne und Wetter deines Ortes in den Fenstern.',
    'zh-Hant': '把 AI 代理工作階段變成上班族（像素風或高畫質）：在座位上打字、思考、喝咖啡休息、卡住時癱在椅子上；需要你的人會在你辦公室門口排隊，等越久站越前面。窗外是你所在地的太陽與天氣。',
    'zh-Hans': '把 AI 智能体会话变成上班族（像素风或高清）：在座位上打字、思考、喝咖啡休息、卡住时瘫在椅子上；需要你的人会在你办公室门口排队，等越久站越前面。窗外是你所在地的太阳与天气。',
  },
  icon: 'building-2',
  category: 'agents',
  tags: ['agents', 'claude', 'antigravity', 'codex', 'gemini', 'qwen', 'kimi', 'opencode', 'pixel-art', 'scene'],
  chrome: 'bare',
  size: { min: { w: 160, h: 160 }, preferred: { w: 1920, h: 462 } },
  options: officeOptions,
  sources: [...SOURCES, 'office/types'],
  // Light changes slowly, waits are counted in minutes; while its pictures are being decoded, again soon.
  redraw: ({ options, sources, data, now, location }: { options: unknown; sources: Record<string, unknown>; data?: unknown; now: number; location?: Location }) => {
    const o = options as OfficeOptions;
    // Kiosko asks before it paints: on the first frame nothing was lacking yet, so what it is about to need is looked at too.
    const ready = paintedWhole() && artHeld(needsFor(o, sources, data as OfficeData | undefined, now, location)) && decoReady(extraPictures({ seasons: decorationsFor(o.decorations, now), graphics: o.graphics }));
    // Nothing else here: the confetti and the rack's lights move only in animations (none when isolated), never by redrawing.
    return ready ? 'minute' : { everyMs: 500 };
  },
  intervalMs: 30_000,
  async fetch({ options, sources, now, dataDir, signal, canvas, location }): Promise<OfficeData> {
    const o = options as OfficeOptions;
    const sessions = shownSessions(officeSessions(sources, o), agentsOf(o));
    const file = join(dataDir, 'staff.json');
    const stored = loadStaff(file);
    const layout = layoutFor(sources, o, now, keptOf(stored)), staff = layout.staff;
    // The editor's previews paint on this thread: the pictures they need ready for them (only those).
    await preloadArt(canvas, needsFor(o, sources, { staff, branches: {} }, now, location));
    await preloadDeco(canvas, extraPictures({ seasons: decorationsFor(o.decorations, now), pizza: extrasOf(o, sources, now).pizza, graphics: o.graphics }));
    try {
      saveStaff(file, stored, staff, now);
    } catch {
      /* a read-only data folder: the choices hold while Kiosko runs */
    }
    const built = join(dataDir, 'builds.json');
    let builds = loadBuilds(built);
    if (o.graphics === 'hd') {
      const done = Object.fromEntries(layout.actors.flatMap((a) => { const b = buildOf(a, now); return b?.step === 7 ? [[a.id, b.set]] : []; }));
      try {
        builds = saveBuilds(built, builds, done, sessions.map((s) => s.session_id), now);
      } catch {
        /* the same */
      }
    }
    const branches = o.labels === 'branch' ? await readBranches(sessions.map((s) => s.repo ?? s.cwd ?? ''), now, signal) : {};
    return { staff, branches, builds: builtOf(builds) };
  },
  urgent: ({ sources, options }) => shownSessions(officeSessions(sources, options as OfficeOptions), agentsOf(options as OfficeOptions)).some((s) => s.state === 'permission'),
  idle: ({ sources, options }) => shownSessions(officeSessions(sources, options as OfficeOptions), agentsOf(options as OfficeOptions)).length === 0,
  animationGap: { minMs: 12_000, maxMs: 32_000 },
  animationCooldownMs: 4_000,
  animationSync: true,
  animation({ trigger, options, sources, data, now, prev, rnd, box }) {
    const o = options as OfficeOptions;
    const after = layoutFor(sources, o, now, (data as OfficeData | undefined)?.staff, box);
    const x = extrasOf(o, sources, now);
    if (trigger === 'data') {
      if (!prev) return null;
      const before = layoutFor(prev.sources, o, now, (prev.data as OfficeData | undefined)?.staff ?? (data as OfficeData | undefined)?.staff, box);
      const walk = walkPlan(before, after);
      // Someone new cheering: the confetti falls (along with the walk to the coffee corner, if there is one).
      const had = new Set(extrasOf(o, prev.sources, now).cheer);
      if (walk || !x.cheer.some((id) => !had.has(id))) return walk;
      return { id: 'party', frames: Math.round(2.5 * WALK_FPS) + 1, fps: WALK_FPS, params: { kind: 'party' } };
    }
    const style = styleFor(o, now);
    const sky = o.showWeather ? asSky(sources[SKY]) : NO_WEATHER;
    const outside = style !== 'space' && (o.showWeather || o.showDaylight);
    if (outside && o.showLightning && sky.storm && rnd() < 0.45) {
      return { id: 'lightning', frames: 12, fps: WALK_FPS, params: { kind: 'storm', seed: Math.floor(rnd() * 2 ** 31) } };
    }
    const typing = after.actors.some((a) => a.pose === POSE.typing);
    const falling = outside && (sky.rain > 0 || sky.snow > 0);
    // The rack blinking for running pipelines, confetti still falling: the same little loop.
    // In high definition everyone moves a little (and the cat).
    if (o.graphics === 'hd') {
      const fps = box && box.w * box.h > HUGE ? WORK_FPS / 2 : WORK_FPS;
      return { id: 'work', frames: 3 * fps + 1, fps, params: { kind: 'work', seed: Math.floor(rnd() * 2 ** 31) } };
    }
    if (!typing && !falling && x.rack !== 'running' && !x.cheer.length) return null;
    return { id: 'work', frames: 3 * WORK_FPS + 1, fps: WORK_FPS, params: { kind: 'work' } };
  },
  viewMs: 20_000,
  tap({ event, box, view, options, sources, data, now }) {
    const o = options as OfficeOptions;
    const layout = layoutFor(sources, o, now, (data as OfficeData | undefined)?.staff, box);
    const current = isView(view) ? view.id : null;
    if (smallView(box)) {
      // The small view: each tap shows the next one at your door, then none.
      const queue = doorQueue(officeSessions(sources, o), { now, zombieMs: zombieMsOf(sources), agents: agentsOf(o) }).map((q) => q.session.session_id);
      const ids = queue.length ? queue : layout.actors.map((a) => a.id);
      if (!ids.length) return current ? { view: null } : { pass: true };
      const next = current ? ids.indexOf(current) + 1 : 0;
      return next < ids.length ? { view: { id: ids[next]! } } : { view: null };
    }
    const pad = Math.max(4, box.w / 200);
    const hit = hitRects({ layout, graphics: o.graphics, now }, box as Box)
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
    noteShape(ctx.box);
    const all = needsFor(ctx.options as OfficeOptions, ctx.sources, ctx.data as OfficeData | undefined, ctx.now, ctx.location);
    artReady(mergeNeeds([needsOf(input, ctx.box), all], input.graphics === 'hd'));
    paintScene(g, ctx.box, input);
  },
  demo: ({ now, locale }) => ({
    sources: { 'agents/sessions': { sessions: demoSessions(now, locale), zombieMs: 15 * MIN }, [SKY]: demoSky(now), 'office/types': { types: ['agy', 'claude', 'codex'] }, ...demoExtras(now) },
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
  sources: SOURCES,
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
    const input = frameInput({ options: o, sources: ctx.sources, data: { staff, branches, builds: builtOf(loadBuilds(join(ctx.dataDir, 'builds.json'))) }, now: ctx.now, location: ctx.location, theme: ctx.theme, kit, t: ctx.t, plural: ctx.plural, fmt: ctx.fmt, box: { x: 0, y: 0, w: ctx.width, h: ctx.height } });
    await preloadArt(ctx.canvas, needsOf(input, { x: 0, y: 0, w: ctx.width, h: ctx.height }));
    await preloadDeco(ctx.canvas, extraPictures(input));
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
    en: 'Your AI agent sessions as office workers, in pixel art or in high definition: what needs you queues at your door. Seven offices, the sun and the weather of your place in the windows.',
    es: 'Tus sesiones de agentes IA como oficinistas, en pixel art o en alta definición: lo que te reclama hace cola en tu puerta. Siete oficinas, con el sol y el tiempo de tu ciudad en las ventanas.',
    de: 'Deine KI-Agenten-Sitzungen als Büroangestellte, in Pixel-Art oder in High Definition: Was dich braucht, steht an deiner Tür Schlange. Sieben Büros, Sonne und Wetter deines Ortes in den Fenstern.',
    'zh-Hant': '把 AI 代理工作階段變成上班族（像素風或高畫質）：需要你的人在你門口排隊。七間辦公室，窗外是你所在地的太陽與天氣。',
    'zh-Hans': '把 AI 智能体会话变成上班族（像素风或高清）：需要你的人在你门口排队。七间办公室，窗外是你所在地的太阳与天气。',
  },
  author: 'Kiosko',
  license: 'MIT',
  icon: 'building-2',
  // A scene too, besides its widget's own category: the store lists it under both.
  category: 'scene',
  permissions: { exec: ['git'], sources: ['agents/sessions', 'weather/current', CALLS, HA, SWITCHBOT, GITLAB, RUNNERS, USAGE] },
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
      en: 'Today’s office and the people in it, decoded (about 10 MB; some 80 MB more in high definition); the visit paints 6 frames a second while it plays.',
      es: 'La oficina de hoy y las personas que hay en ella, decodificadas (unos 10 MB; unos 80 MB más en alta definición); la visita pinta 6 fotogramas por segundo mientras dura.',
      de: 'Das heutige Büro und die Personen darin, dekodiert (etwa 10 MB; in High Definition rund 80 MB mehr); der Besuch malt 6 Bilder pro Sekunde, solange er läuft.',
      'zh-Hant': '今天的辦公室和裡面的人物圖片（約 10 MB；高畫質約再多 80 MB）；插播播放時每秒繪製 6 格。',
      'zh-Hans': '今天的办公室和里面的人物图片（约 10 MB；高清约再多 80 MB）；插播播放时每秒绘制 6 帧。',
    },
  },
  // Its sources read other sources (Kiosko 0.2.24 and later).
  requires: ['agents/sessions', 'source-deps'],
  optional: ['weather/current', CALLS, HA, SWITCHBOT, GITLAB, RUNNERS, USAGE],
  sources: [skySource, typesSource, homeSource, rackSource, coffeeSource, partySource],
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

