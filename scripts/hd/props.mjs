/** The desk everybody works at: shared by the offices and by the people's pictures (where it hides what is behind it). */
import { M4 } from './mesh.mjs';
import { T } from './textures.mjs';

/** From the seat, metres: the desk goes from x = 0.37 to 1.04. */
export const DESK = { x0: 0.37, x1: 1.04, z0: -0.38, z1: 0.92, top: 0.76 };

/** `m`: { top, leg, dark, metal, screen }: material numbers. Origin: the seat, on the floor. */
export function addDesk(s, m, o = {}) {
  const D = DESK, cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
  s.rbox(cx, D.top - 0.02, cz, D.x1 - D.x0, 0.04, D.z1 - D.z0, 0.012, m.top, 3);
  for (const z of [D.z0 + 0.07, D.z1 - 0.07]) {
    for (const x of [D.x0 + 0.05, D.x1 - 0.05]) s.rbox(x, (D.top - 0.04) / 2, z, 0.035, D.top - 0.04, 0.035, 0.006, m.leg);
    s.rbox(cx, D.top - 0.07, z, D.x1 - D.x0 - 0.12, 0.04, 0.025, 0.006, m.leg);
  }
  s.rbox(D.x1 - 0.03, 0.5, cz, 0.018, 0.34, D.z1 - D.z0 - 0.18, 0.005, m.leg);
  if (o.bare) return;
  // Keyboard, mouse.
  s.rbox(0.51, D.top + 0.011, 0.0, 0.13, 0.018, 0.4, 0.006, m.key ?? m.dark);
  s.rbox(0.5, D.top + 0.022, 0.0, 0.1, 0.008, 0.37, 0.003, m.cap ?? m.key ?? m.dark);
  s.ellipsoid(0.51, D.top + 0.014, 0.3, 0.035, 0.018, 0.022, m.key ?? m.dark, 12);
}

/** Where the screen is and how it is turned: towards the person, and half towards the viewer. */
export const SCREEN = { x: 0.84, y: 1.06, z: 0.42, yaw: 0.9, w: 0.62, h: 0.37 };
export const screenMatrix = () => [M4.move(SCREEN.x, SCREEN.y, SCREEN.z), M4.rotY(SCREEN.yaw), M4.rotX(-0.04)];
export { T };
