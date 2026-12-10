/**
 * The sixteen people of the office, and who sits for which session.
 *
 * A session keeps its person while it lives (and across restarts: the
 * widget's `fetch` notes the choice in its data folder). A new one gets a
 * person from its id, or from its project when the user wants the same
 * project always to be the same person, among the people its kind of agent
 * may have, avoiding anyone already at work if it can.
 */
import type { Localized } from '@kiosko/sdk';
import { lookOf, type AgentSetting } from './agents.ts';
import { hashString } from './hash.ts';
import type { SessionView } from './types.ts';

/** In the order of assets/people.png's rows. */
export const PEOPLE = [
  'afro', 'hoodie', 'braid', 'beard', 'blazer', 'polo', 'hijab', 'flannel',
  'vest', 'locs', 'lilac', 'stripes', 'turtleneck', 'turban', 'dress', 'burgundy',
] as const;
export type PersonId = (typeof PEOPLE)[number];

/** How each is told apart in the editor: what they wear, their hair. */
export const PERSON_LABELS: Record<PersonId, Localized> = {
  afro: { en: 'Afro hair, yellow sweater', es: 'Pelo afro, jersey amarillo', de: 'Afro, gelber Pullover', 'zh-Hant': '爆炸頭、黃色毛衣', 'zh-Hans': '爆炸头、黄色毛衣' },
  hoodie: { en: 'Glasses, grey hoodie', es: 'Gafas, sudadera gris', de: 'Brille, grauer Hoodie', 'zh-Hant': '眼鏡、灰色帽 T', 'zh-Hans': '眼镜、灰色卫衣' },
  braid: { en: 'Long braid, teal blouse', es: 'Trenza larga, blusa verde azulado', de: 'Langer Zopf, petrolfarbene Bluse', 'zh-Hant': '長辮子、藍綠色上衣', 'zh-Hans': '长辫子、蓝绿色上衣' },
  beard: { en: 'Grey beard, brown cardigan', es: 'Barba gris, chaqueta de punto marrón', de: 'Grauer Bart, braune Strickjacke', 'zh-Hant': '灰鬍子、棕色開襟毛衣', 'zh-Hans': '灰胡子、棕色开衫' },
  blazer: { en: 'Curly ponytail, red blazer', es: 'Coleta rizada, americana roja', de: 'Lockiger Pferdeschwanz, roter Blazer', 'zh-Hant': '捲髮馬尾、紅色西裝外套', 'zh-Hans': '卷发马尾、红色西装外套' },
  polo: { en: 'Black beard, navy polo', es: 'Barba negra, polo azul marino', de: 'Schwarzer Bart, marineblaues Polo', 'zh-Hant': '黑鬍子、深藍色 Polo 衫', 'zh-Hans': '黑胡子、藏青色 Polo 衫' },
  hijab: { en: 'Pink hijab, olive cardigan', es: 'Hiyab rosa, chaqueta verde oliva', de: 'Rosa Hidschab, olivgrüne Strickjacke', 'zh-Hant': '粉紅頭巾、橄欖綠開襟衫', 'zh-Hans': '粉色头巾、橄榄绿开衫' },
  flannel: { en: 'Blond bun, green flannel shirt', es: 'Moño rubio, camisa de franela verde', de: 'Blonder Dutt, grünes Flanellhemd', 'zh-Hant': '金色髮髻、綠色法蘭絨襯衫', 'zh-Hans': '金色发髻、绿色法兰绒衬衫' },
  vest: { en: 'Bob haircut, black vest', es: 'Media melena, chaleco negro', de: 'Bob, schwarze Weste', 'zh-Hant': '鮑伯頭、黑色背心', 'zh-Hans': '波波头、黑色马甲' },
  locs: { en: 'Short locs, denim jacket', es: 'Rastas cortas, cazadora vaquera', de: 'Kurze Locs, Jeansjacke', 'zh-Hant': '短髒辮、牛仔外套', 'zh-Hans': '短脏辫、牛仔外套' },
  lilac: { en: 'White hair, lilac sweater', es: 'Pelo blanco, jersey lila', de: 'Weißes Haar, lila Pullover', 'zh-Hant': '白髮、淡紫色毛衣', 'zh-Hans': '白发、淡紫色毛衣' },
  stripes: { en: 'Red hair, striped T-shirt', es: 'Pelirrojo, camiseta de rayas', de: 'Rote Haare, gestreiftes T-Shirt', 'zh-Hant': '紅髮、條紋 T 恤', 'zh-Hans': '红发、条纹 T 恤' },
  turtleneck: { en: 'Long black hair, mustard turtleneck', es: 'Melena negra, cuello vuelto mostaza', de: 'Langes schwarzes Haar, senfgelber Rollkragen', 'zh-Hant': '黑長髮、芥末黃高領衫', 'zh-Hans': '黑长发、芥末黄高领衫' },
  turban: { en: 'Blue turban, light blue shirt', es: 'Turbante azul, camisa celeste', de: 'Blauer Turban, hellblaues Hemd', 'zh-Hant': '藍色頭巾、淺藍色襯衫', 'zh-Hans': '蓝色头巾、浅蓝色衬衫' },
  dress: { en: 'Blonde waves, green dress', es: 'Ondas rubias, vestido verde', de: 'Blonde Wellen, grünes Kleid', 'zh-Hant': '金色波浪髮、綠色洋裝', 'zh-Hans': '金色波浪发、绿色连衣裙' },
  burgundy: { en: 'Long braid, burgundy shirt', es: 'Trenza larga, camisa granate', de: 'Langer Zopf, weinrotes Hemd', 'zh-Hant': '長辮子、酒紅色襯衫', 'zh-Hans': '长辫子、酒红色衬衫' },
};

export type Staff = Record<string, number>;

/** Oldest first, so a newcomer never takes the person of someone already there. */
export function byArrival<S extends Pick<SessionView, 'session_id' | 'started' | 'since'>>(sessions: readonly S[]): S[] {
  return [...sessions].sort((a, b) => (a.started ?? a.since) - (b.started ?? b.since) || (a.session_id < b.session_id ? -1 : a.session_id > b.session_id ? 1 : 0));
}

/**
 * Who sits for each session (its index in `PEOPLE`). `kept` holds the
 * choices already made: they stay, as long as the person is still one its
 * kind of agent may have. The rest, oldest first: the person its project
 * already has (with `byProject`), else one from the hash of its id (or
 * project) among those allowed, the first free one from there on; when
 * all are at work, that one anyway (a kind with a single person always
 * gets that person).
 */
export function assignPeople(
  sessions: readonly Pick<SessionView, 'session_id' | 'started' | 'since' | 'project' | 'provider'>[],
  settings: readonly AgentSetting[],
  o: { byProject?: boolean; kept?: Staff; reserved?: number } = {},
): Staff {
  const out: Staff = {};
  const used = new Set<number>();
  const ofProject = new Map<string, number>();
  const ordered = byArrival(sessions);
  const allowedOf = (s: (typeof ordered)[number]) => {
    const want = lookOf(s.provider, settings).people.map((p) => PEOPLE.indexOf(p)).filter((i) => i >= 0);
    const list = want.length ? [...new Set(want)] : PEOPLE.map((_, i) => i);
    // Your person is yours, unless it is the only one this kind of agent may have.
    const free = list.filter((i) => i !== o.reserved);
    return free.length ? free : list;
  };
  // What was kept first, so newcomers probe around it.
  for (const s of ordered) {
    const k = o.kept?.[s.session_id];
    if (typeof k === 'number' && allowedOf(s).includes(k)) {
      out[s.session_id] = k;
      used.add(k);
      if (o.byProject && !ofProject.has(s.project)) ofProject.set(s.project, k);
    }
  }
  for (const s of ordered) {
    if (out[s.session_id] !== undefined) continue;
    const allowed = allowedOf(s);
    const mate = o.byProject ? ofProject.get(s.project) : undefined;
    if (mate !== undefined && allowed.includes(mate)) {
      out[s.session_id] = mate;
      continue;
    }
    const start = hashString(o.byProject ? `project:${s.project}` : s.session_id) % allowed.length;
    let pick = allowed[start]!;
    for (let k = 0; k < allowed.length; k++) {
      const c = allowed[(start + k) % allowed.length]!;
      if (!used.has(c)) {
        pick = c;
        break;
      }
    }
    out[s.session_id] = pick;
    used.add(pick);
    if (o.byProject) ofProject.set(s.project, pick);
  }
  return out;
}
