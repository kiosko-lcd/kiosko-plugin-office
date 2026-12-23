/** What each look costs: ms a frame, and what the process holds. node --conditions=source scripts/hd/cost.ts <pixel|hd> [WxH] */
import { paint } from '../../src/paint.testkit.ts';
import { paintedWhole } from '../../src/scene.ts';
const [w, h] = (process.argv[3] ?? '1920x462').split('x').map(Number) as [number, number];
const graphics = process.argv[2] ?? 'hd', rss = () => Math.round(process.memoryUsage().rss / 1e6);
// The memory is for comparing the two only: here every frame has a canvas of its own.
const start = rss(), ROUNDS = h > 1000 ? 1 : 4;
for (const [name, now, code] of [['noon', '2026-12-09T12:00:00', 1], ['night', '2026-12-09T22:00:00', 0], ['rain', '2026-12-09T12:00:00', 65]] as const) {
  const go = (i: number) => paint({ w, h, now: Date.parse(now), code, options: { graphics, office: 'loft', decorations: 'off' }, anim: { plan: { id: 'work', frames: 25, fps: 8, params: { kind: 'work', seed: 1 } }, i, t: i / 24 } });
  go(1);
  while (!paintedWhole()) { await new Promise((r) => setTimeout(r, 20)); go(1); }
  for (let i = 1; i < 24; i++) go(i);
  const t = performance.now(), c = process.cpuUsage();
  for (let k = 0; k < ROUNDS; k++) for (let i = 1; i < 24; i++) go(i);
  const u = process.cpuUsage(c);
  console.log(graphics, name, ((performance.now() - t) / (23 * ROUNDS)).toFixed(1), 'ms a frame, CPU', ((u.user + u.system) / (23_000 * ROUNDS)).toFixed(1), 'ms,', rss(), `MB (${start} before)`);
}
