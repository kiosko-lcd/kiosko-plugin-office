/**
 * The office's sources that read other plugins' (each only if that plugin
 * is installed: without it, its part is null and the office shows nothing
 * of it). They keep what the office needs and nothing more, so the widget
 * and the visit, perhaps in a process of their own, get a few hundred bytes
 * rather than a whole house or a runner's volumes.
 */
import { join } from 'node:path';
import { defineSource } from '@kiosko/sdk';
import { coffeeOf, demoCoffee, USAGE, type CoffeeData } from './coffee.ts';
import { CALLS, demoHome, HA, readHome, SWITCHBOT, type HomeData } from './home.ts';
import { demoParty, loadWeek, newPartyMemory, partyData, saveWeek, watchSessions, type PartyData, type PartyMemory } from './party.ts';
import { demoRack, gitlabOf, GITLAB, newMemory, RUNNERS, runnersOf, type RackData, type RackMemory } from './rack.ts';
import { SESSIONS } from './types.ts';

const MIN = 60_000;

export const homeSource = defineSource({
  id: 'home',
  name: { en: 'You at the office', es: 'Tú en la oficina', de: 'Du im Büro', 'zh-Hant': '你在辦公室', 'zh-Hans': '你在办公室' },
  description: {
    en: 'Whether you are on a call (the Calls plugin) and whether you are home (Home Assistant’s people and occupancy sensors, or SwitchBot’s motion and presence sensors), for you in your glass office. Each only if its plugin is installed; nothing is read twice.',
    es: 'Si estás en una llamada (plugin Llamadas) y si estás en casa (las personas y sensores de ocupación de Home Assistant, o los sensores de movimiento y presencia de SwitchBot), para ti en tu despacho de cristal. Cada cosa solo si su plugin está instalado; no se lee nada dos veces.',
    de: 'Ob du telefonierst (Anrufe-Plugin) und ob du zu Hause bist (Personen und Belegungssensoren von Home Assistant oder Bewegungs- und Anwesenheitssensoren von SwitchBot), für dich in deinem Glasbüro. Jedes nur, wenn sein Plugin installiert ist; nichts wird doppelt gelesen.',
    'zh-Hant': '你是否正在通話（「通話」外掛）以及是否在家（Home Assistant 的人員與佔用感測器，或 SwitchBot 的動作與在場感測器），用來顯示玻璃辦公室裡的你。各項只在對應外掛已安裝時才讀取，不會重複讀取。',
    'zh-Hans': '你是否正在通话（“通话”插件）以及是否在家（Home Assistant 的人员与占用传感器，或 SwitchBot 的运动与人在传感器），用来显示玻璃办公室里的你。各项只在对应插件已安装时才读取，不会重复读取。',
  },
  sources: [CALLS, HA, SWITCHBOT],
  // Read again as soon as any of them changes; this is only the fallback.
  intervalMs: 5 * MIN,
  async read({ sources }): Promise<HomeData> {
    return readHome(sources ?? {});
  },
  demo: ({ now }) => demoHome(now),
});

const rackMemory: RackMemory = newMemory();
/** A pipeline already red when first seen counts as a failure if its merge request changed this recently. */
const FIRST_SEEN_FAILED_MS = 30 * MIN;

export const rackSource = defineSource({
  id: 'rack',
  name: { en: 'The server rack', es: 'El rack de servidores', de: 'Das Server-Rack', 'zh-Hant': '伺服器機櫃', 'zh-Hans': '服务器机柜' },
  description: {
    en: 'Your pipelines for the rack’s lights: running and failed pipelines of your merge requests (GitLab plugin) and jobs on your runner (Runners plugin). Each only if its plugin is installed.',
    es: 'Tus pipelines para las luces del rack: los pipelines que corren y los que fallan de tus merge requests (plugin GitLab) y los trabajos de tu runner (plugin Runners). Cada cosa solo si su plugin está instalado.',
    de: 'Deine Pipelines für die Lichter des Racks: laufende und fehlgeschlagene Pipelines deiner Merge Requests (GitLab-Plugin) und Jobs auf deinem Runner (Runners-Plugin). Jedes nur, wenn sein Plugin installiert ist.',
    'zh-Hant': '機櫃燈號代表你的管線：你的 MR 正在執行或失敗的管線（GitLab 外掛），以及你的 Runner 上的作業（Runners 外掛）。各項只在對應外掛已安裝時才讀取。',
    'zh-Hans': '机柜灯代表你的流水线：你的 MR 正在运行或失败的流水线（GitLab 插件），以及你的 Runner 上的作业（Runners 插件）。各项只在对应插件已安装时才读取。',
  },
  sources: [GITLAB, RUNNERS],
  intervalMs: 5 * MIN,
  async read({ sources, now }): Promise<RackData> {
    const s = sources ?? {};
    return { gitlab: gitlabOf(s[GITLAB], rackMemory, now, FIRST_SEEN_FAILED_MS), runners: runnersOf(s[RUNNERS], now, rackMemory) };
  },
  demo: ({ now }) => demoRack(now),
});

export const coffeeSource = defineSource({
  id: 'coffee',
  name: { en: 'The coffee pot', es: 'La cafetera', de: 'Die Kaffeekanne', 'zh-Hant': '咖啡壺', 'zh-Hans': '咖啡壶' },
  description: {
    en: 'How much of your Claude allowance is left, for the coffee pot: the tightest of the Usage plugin’s limit windows or spending caps. Only if the Usage plugin is installed (it runs ccusage on its own schedule).',
    es: 'Cuánto te queda de tu cupo de Claude, para la cafetera: la más justa de las ventanas de límite o topes de gasto del plugin Uso. Solo si el plugin Uso está instalado (ejecuta ccusage a su ritmo).',
    de: 'Wie viel von deinem Claude-Kontingent übrig ist, für die Kaffeekanne: das knappste der Limitfenster oder Ausgabengrenzen des Nutzungs-Plugins. Nur wenn das Nutzungs-Plugin installiert ist (es führt ccusage in seinem eigenen Takt aus).',
    'zh-Hant': '咖啡壺代表你剩下多少 Claude 額度：「用量」外掛中最緊的限額時段或花費上限。僅在「用量」外掛已安裝時讀取（它依自己的節奏執行 ccusage）。',
    'zh-Hans': '咖啡壶代表你还剩多少 Claude 额度：“用量”插件中最紧的限额时段或花费上限。仅在“用量”插件已安装时读取（它按自己的节奏运行 ccusage）。',
  },
  sources: [USAGE],
  intervalMs: 10 * MIN,
  async read({ sources }): Promise<CoffeeData | null> {
    return coffeeOf(sources?.[USAGE]);
  },
  demo: ({ now }) => demoCoffee(now),
});

const parties = new Map<string, PartyMemory>();

export const partySource = defineSource({
  id: 'party',
  name: { en: 'Celebrations', es: 'Celebraciones', de: 'Feiern', 'zh-Hant': '慶祝', 'zh-Hans': '庆祝' },
  description: {
    en: 'Sessions that just finished their work or opened a pull request, for a cheer and some confetti, and how many sessions finished this week, for Friday’s pizza (kept in its data folder).',
    es: 'Las sesiones que acaban de terminar su trabajo o de abrir una pull request, para celebrarlo con confeti, y cuántas sesiones han terminado esta semana, para la pizza del viernes (se guarda en su carpeta de datos).',
    de: 'Sitzungen, die gerade ihre Arbeit beendet oder einen Pull Request geöffnet haben, für Jubel und Konfetti, und wie viele Sitzungen diese Woche fertig wurden, für die Pizza am Freitag (in seinem Datenordner gespeichert).',
    'zh-Hant': '剛完成工作或開了 PR 的工作階段，用歡呼和彩帶慶祝；以及本週完成了多少工作階段，作為週五披薩的依據（存在它的資料夾）。',
    'zh-Hans': '刚完成工作或开了 PR 的会话，用欢呼和彩纸庆祝；以及本周完成了多少会话，作为周五披萨的依据（存在它的数据文件夹）。',
  },
  sources: [SESSIONS],
  intervalMs: 5 * MIN,
  async read({ sources, now, dataDir }): Promise<PartyData> {
    const file = join(dataDir, 'week.json');
    let mem = parties.get(dataDir);
    if (!mem) parties.set(dataDir, (mem = newPartyMemory(loadWeek(file))));
    const d = sources?.[SESSIONS] as { sessions?: unknown[] } | undefined;
    if (watchSessions(mem, Array.isArray(d?.sessions) ? d.sessions : [], now)) {
      try {
        saveWeek(file, mem.week);
      } catch {
        /* a read-only data folder: the count holds while Kiosko runs */
      }
    }
    return partyData(mem);
  },
  demo: ({ now }) => demoParty(now),
});
