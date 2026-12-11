import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, validate, type AnimationFrame, type AnimationPlan } from '@kiosko/sdk';
import { registerPanelFonts, renderWidget, tapWidget, widgetState } from '@kiosko/sdk/testing';
import { ART, preloadArt, preloadDeco, STYLES, type Style } from './art.ts';
import { DEMO_BRANCHES, demoSessions } from './demo.ts';
import { layoutOffice } from './layout.ts';
import { flashAt, hitRects, transformFor } from './scene.ts';
import { office, walkPlan } from './index.ts';
import { skyOfCode } from './weather.ts';
import type { SessionView } from './types.ts';

before(async () => {
  await preloadArt({ loadImage }, [...STYLES]);
  await preloadDeco({ loadImage });
  registerPanelFonts();
});

const MIN = 60_000;
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
/** Wednesday 9 December 2026, late morning in Madrid: the loft. */
const NOW = Date.parse('2026-12-09T10:40:00Z');
const DEFAULTS = validate(office.options!, {}).value as Record<string, unknown>;

function sourcesAt(now: number, code = 2, sessions: SessionView[] = demoSessions(now, 'en')) {
  return {
    'agents/sessions': { sessions, zombieMs: 15 * MIN },
    'office/sky': { ...skyOfCode(code), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now - 5 * MIN },
    'office/types': { types: ['agy', 'claude'] },
  };
}

/** Paints a frame as Kiosko does (with `ctx.anim` when given) and returns its pixels. */
function paint(o: { now?: number; code?: number; sessions?: SessionView[]; options?: Record<string, unknown>; anim?: AnimationFrame; w?: number; h?: number } = {}): Uint8ClampedArray {
  const now = o.now ?? NOW, w = o.w ?? 1920, h = o.h ?? 462;
  const theme = themeById('midnight');
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  office.render(g, {
    ...createBaseContext({ now, locale: 'en' }),
    location: MADRID,
    options: { ...DEFAULTS, ...o.options } as never,
    data: { staff: {}, branches: DEMO_BRANCHES },
    sources: sourcesAt(now, o.code, o.sessions),
    working: true,
    box: { x: 0, y: 0, w, h },
    theme,
    fonts: theme.fonts,
    kit,
    canvas: { createCanvas, loadImage },
    preview: false,
    ...(o.anim ? { anim: o.anim } : {}),
  });
  return g.getImageData(0, 0, w, h).data;
}

const frame = (plan: AnimationPlan, i: number): AnimationFrame => ({ plan, i, t: i / (plan.frames - 1) });

function differing(a: Uint8ClampedArray, b: Uint8ClampedArray, w = 1920): { n: number; count(pred: (x: number, y: number) => boolean): number } {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return {
    n,
    count(pred) {
      let k = 0;
      for (let p = 0; p < a.length; p += 4) {
        if (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2]) continue;
        const x = (p / 4) % w, y = Math.floor(p / 4 / w);
        if (pred(x, y)) k++;
      }
      return k;
    },
  };
}

// ---------- Painting ----------

test('the sample office paints at the bar’s size and on small screens, inside its box', () => {
  for (const size of [{ w: 1920, h: 462 }, { w: 960, h: 231 }, { w: 320, h: 240 }, { w: 172, h: 320 }, { w: 160, h: 160 }]) {
    const r = renderWidget(office, { size, now: NOW });
    assert.equal(r.error, undefined, `${size.w}x${size.h}`);
    assert.equal(r.outside, 0, `${size.w}x${size.h}`);
  }
});

test('labels: the project and the agent, the name on your office; the branch or nothing when asked', () => {
  const r = renderWidget(office, { now: NOW });
  for (const t of ['infra', 'web-app', 'Gemini CLI', 'Codex', 'You']) assert.ok(r.texts.includes(t), t);
  const branch = renderWidget(office, { now: NOW, options: { labels: 'branch' } });
  assert.ok(branch.texts.includes('fix/rate-limit'));
  const none = renderWidget(office, { now: NOW, options: { labels: 'none', you: 'Ana' } });
  assert.ok(!none.texts.includes('infra'));
  assert.ok(none.texts.includes('Ana'));
});

test('a type the office does not know is drawn like any other, with its own name', () => {
  const sessions = [{ ...demoSessions(NOW)[2]!, provider: 'brand-new-agent', project: 'lab' }];
  const r = renderWidget(office, { now: NOW, sources: sourcesAt(NOW, 2, sessions) });
  assert.equal(r.error, undefined);
  assert.ok(r.texts.includes('brand-new-agent'));
  const named = renderWidget(office, { now: NOW, sources: sourcesAt(NOW, 2, sessions), options: { agents: [{ type: '*', hide: false, name: 'Robot', color: '', people: [], zone: 'mixed' }] } });
  assert.ok(named.texts.includes('Robot'));
});

test('small screens: the queue at your door as a list, longest waiting first', () => {
  const r = renderWidget(office, { now: NOW, size: { w: 320, h: 240 } });
  const infra = r.texts.findIndex((t) => t.includes('infra')), web = r.texts.findIndex((t) => t.includes('web-app'));
  assert.ok(infra >= 0 && web > infra, r.texts.join(' | '));
});

test('no sessions: an empty, quiet office', () => {
  const sources = sourcesAt(NOW, 2, []);
  for (const size of [{ w: 1920, h: 462 }, { w: 320, h: 240 }]) assert.equal(renderWidget(office, { now: NOW, size, sources }).error, undefined);
  assert.equal(widgetState(office, 'idle', { now: NOW, sources }), true);
  assert.equal(widgetState(office, 'urgent', { now: NOW, sources }), false);
  assert.equal(office.animation!({ trigger: 'idle', options: DEFAULTS, sources, data: undefined, now: NOW, rnd: () => 0.9 } as never), null);
});

test('urgent while a session asks for permission', () => {
  assert.equal(widgetState(office, 'urgent', { now: NOW }), true);
  const calm = demoSessions(NOW).filter((s) => s.state !== 'permission');
  assert.equal(widgetState(office, 'urgent', { now: NOW, sources: sourcesAt(NOW, 2, calm) }), false);
});

test('each day its office, or always the same', () => {
  const day = (d: string) => Date.parse(`${d}T10:00:00Z`);
  assert.notDeepEqual(paint({ now: day('2026-12-07') }).slice(0, 40_000), paint({ now: day('2026-12-08') }).slice(0, 40_000));
  const fixed = { office: 'retro' };
  assert.ok(Buffer.from(paint({ now: day('2026-12-07'), options: fixed }).buffer).equals(Buffer.from(paint({ now: day('2026-12-07') + 0, options: fixed }).buffer)));
});

// ---------- Weather in the windows only ----------

function skyBox(style: Style) {
  const tr = transformFor({ x: 0, y: 0, w: 1920, h: 462 });
  const s = ART.offices[style].sky;
  return (x: number, y: number) => x >= tr.ox + s.x * tr.s - 1 && x <= tr.ox + (s.x + s.w) * tr.s + 1 && y >= tr.oy + s.y * tr.s - 1 && y <= tr.oy + (s.y + s.h) * tr.s + 1;
}

test('rain, snow and fog only in the windows', () => {
  const at = Date.parse('2026-12-07T10:40:00Z'); // Monday: the modern office
  const clear = paint({ now: at, code: 0 });
  const inSky = skyBox('modern');
  for (const code of [61, 73, 45]) {
    const d = differing(clear, paint({ now: at, code }));
    assert.ok(d.n > 0, `code ${code} shows`);
    assert.equal(d.count((x, y) => !inSky(x, y)), 0, `code ${code} outside the windows`);
  }
});

test('the lightning: one flash per storm, inside the windows; none on the space station', () => {
  // A single frame with the room lit, the bright frames together: never three flashes in a second (WCAG 2.3.1).
  const frames = Array.from({ length: 12 }, (_, i) => flashAt(i));
  assert.equal(frames.filter((f) => f.room > 0).length, 1);
  const bright = frames.map((f, i) => (f.sky > 0 ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(bright, [2, 3, 4]);
  assert.ok(office.animationGap!.minMs >= 1000);

  const storm = (rnd: number, o: Record<string, unknown> = {}, now = NOW) => office.animation!({ trigger: 'idle', options: { ...DEFAULTS, ...o }, sources: sourcesAt(now, 95), data: undefined, now, rnd: () => rnd } as never);
  assert.equal((storm(0) as AnimationPlan).id, 'lightning');
  assert.notEqual((storm(0, { showLightning: false }) as AnimationPlan | null)?.id, 'lightning');
  assert.notEqual((storm(0, { showWeather: false }) as AnimationPlan | null)?.id, 'lightning');
  // Sunday: the space station, no weather outside.
  const sunday = Date.parse('2026-12-13T10:40:00Z');
  assert.notEqual((storm(0, {}, sunday) as AnimationPlan | null)?.id, 'lightning');

  const plan = storm(0) as AnimationPlan;
  // Nobody typing (they would bob): only the sky and the rack's lights change.
  const resting = demoSessions(NOW).map((s) => ({ ...s, state: 'ready' as const }));
  const still = paint({ code: 95, sessions: resting });
  const flash = paint({ code: 95, sessions: resting, anim: frame(plan, 3) });
  const inSky = skyBox('loft');
  const d = differing(still, flash);
  assert.ok(d.n > 0);
  // Frame 3: the bolt, no room light; the rack's lights blink at the server rack, and you type at your desk.
  assert.equal(d.count((x, y) => !inSky(x, y) && !(x > 1300 && x < 1380 && y > 195 && y < 275) && !(x > 1740 && y > 250)), 0);
});

// ---------- Animations ----------

test('first and last frames of every animation are the still picture', () => {
  const eq = (a: Uint8ClampedArray, b: Uint8ClampedArray, what: string) => assert.equal(differing(a, b).n, 0, what);
  const rain = paint({ code: 63 });
  const work = office.animation!({ trigger: 'idle', options: DEFAULTS, sources: sourcesAt(NOW, 63), data: undefined, now: NOW, rnd: () => 0.9 } as never) as AnimationPlan;
  assert.equal(work.id, 'work');
  eq(paint({ code: 63, anim: frame(work, 0) }), rain, 'work, first');
  eq(paint({ code: 63, anim: frame(work, work.frames - 1) }), rain, 'work, last');
  assert.ok(differing(paint({ code: 63, anim: frame(work, 5) }), rain).n > 0, 'work moves');

  const storm = { id: 'lightning', frames: 12, fps: 12, params: { kind: 'storm', seed: 3 } };
  const still = paint({ code: 95 });
  eq(paint({ code: 95, anim: frame(storm, 0) }), still, 'storm, first');
  eq(paint({ code: 95, anim: frame(storm, 11) }), still, 'storm, last');

  // A walk ends where everyone is now.
  const sessions = demoSessions(NOW);
  const moved = sessions.map((s) => (s.session_id === 'demo-api-8c07' ? { ...s, state: 'waiting' as const, since: NOW - MIN } : s));
  const plan = walkPlan(layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN }), layoutOffice(moved, { now: NOW, zombieMs: 15 * MIN }))!;
  eq(paint({ sessions: moved, anim: frame(plan, plan.frames - 1) }), paint({ sessions: moved }), 'walk, last');
});

test('a walk only when someone changed places: in through the door, out of it', () => {
  const o = { now: NOW, zombieMs: 15 * MIN };
  const sessions = demoSessions(NOW);
  const same = layoutOffice(sessions, o);
  assert.equal(walkPlan(same, layoutOffice(sessions, o)), null);
  // Only the clock moved: a session still typing is still at its desk.
  assert.equal(walkPlan(same, layoutOffice(sessions.map((s) => ({ ...s, updated: s.updated + 5000 })), o)), null);

  const toDoor = sessions.map((s) => (s.session_id === 'demo-api-8c07' ? { ...s, state: 'permission' as const, since: NOW } : s));
  const plan = walkPlan(same, layoutOffice(toDoor, o))!;
  assert.equal(plan.id, 'walk');
  assert.ok(plan.frames >= 15 && plan.frames <= 40 && plan.fps === 12);
  const p = plan.params as { from: Record<string, { x: number }>; gone: { id: string }[] };
  assert.ok(p.from['demo-api-8c07']);

  const gone = walkPlan(same, layoutOffice(sessions.slice(1), o))!;
  assert.deepEqual((gone.params as { gone: { id: string }[] }).gone.map((g) => g.id), ['demo-infra-41c2']);
  const fresh = walkPlan(layoutOffice(sessions.slice(1), o), same)!;
  assert.ok(!(fresh.params as { from: Record<string, unknown> }).from['demo-infra-41c2']);

  // Through the widget's hook: on new data, from the previous data.
  const hook = office.animation!({ trigger: 'data', options: DEFAULTS, sources: sourcesAt(NOW, 2, toDoor), data: undefined, now: NOW, prev: { sources: sourcesAt(NOW, 2, sessions), data: undefined }, rnd: () => 0.5 } as never) as AnimationPlan;
  assert.equal(hook.id, 'walk');
});

test('no little work loop when nobody types and nothing falls', () => {
  const quiet = demoSessions(NOW).map((s) => ({ ...s, state: 'ready' as const }));
  assert.equal(office.animation!({ trigger: 'idle', options: DEFAULTS, sources: sourcesAt(NOW, 0, quiet), data: undefined, now: NOW, rnd: () => 0.9 } as never), null);
});

// ---------- Taps ----------

test('a tap on someone shows their card; again, or elsewhere, hides it', async () => {
  const box = { x: 24, y: 24, w: 1920, h: 462 };
  const layout = layoutOffice(demoSessions(NOW), { now: NOW, zombieMs: 15 * MIN });
  const target = hitRects({ layout }, box).find((h) => h.id === 'demo-kiosko-1c9e')!;
  const at = { x: target.rect.x + target.rect.w / 2, y: target.rect.y + target.rect.h / 2 };
  const r = await tapWidget(office, at, { now: NOW });
  assert.deepEqual(r?.view, { id: 'demo-kiosko-1c9e' });
  const card = renderWidget(office, { now: NOW, view: r!.view, touch: true });
  assert.equal(card.error, undefined);
  assert.ok(card.texts.some((t) => t.includes('Edit: src/scene.ts')));
  assert.equal((await tapWidget(office, at, { now: NOW, view: r!.view }))?.view, null);
  // The ceiling: nobody there.
  assert.equal((await tapWidget(office, { fx: 0.5, fy: 0.03 }, { now: NOW, view: r!.view }))?.view, null);
  assert.equal((await tapWidget(office, { fx: 0.5, fy: 0.03 }, { now: NOW }))?.pass, true);
});

test('small screens: each tap shows the next one at your door, then the list again', async () => {
  const size = { w: 320, h: 240 };
  const one = await tapWidget(office, { fx: 0.5, fy: 0.5 }, { now: NOW, size });
  assert.deepEqual(one?.view, { id: 'demo-infra-41c2' });
  const two = await tapWidget(office, { fx: 0.5, fy: 0.5 }, { now: NOW, size, view: one!.view });
  assert.deepEqual(two?.view, { id: 'demo-web-7f3a' });
  assert.equal((await tapWidget(office, { fx: 0.5, fy: 0.5 }, { now: NOW, size, view: two!.view }))?.view, null);
  const shown = renderWidget(office, { now: NOW, size, view: two!.view, touch: true });
  assert.ok(shown.texts.some((t) => t.includes('npm publish')));
});

// ---------- Real sessions ----------

test('real sessions (recorded, anonymised) paint without trouble', () => {
  const rec = JSON.parse(readFileSync(new URL('./fixtures/sessions-2026-12-09.json', import.meta.url), 'utf8')) as { now: number; zombieMs: number; sessions: SessionView[] };
  const r = renderWidget(office, { now: rec.now, sources: { 'agents/sessions': { sessions: rec.sessions, zombieMs: rec.zombieMs } } });
  assert.equal(r.error, undefined);
  assert.equal(r.outside, 0);
  for (const s of rec.sessions) assert.ok(r.texts.includes(s.project), s.project);
});
