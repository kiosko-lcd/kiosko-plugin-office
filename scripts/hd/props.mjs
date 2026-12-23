/** The desk everybody works at: shared by the offices and by the people's pictures (where it hides what is behind it). */
import { M4 } from './mesh.mjs';
import { T } from './textures.mjs';

/** From the seat, metres: the desk goes from x = 0.37 to 1.04. */
export const DESK = { x0: 0.37, x1: 1.04, z0: -0.38, z1: 0.92, top: 0.76 };

/** `m`: { top, leg, dark, metal, screen }: material numbers. Origin: the seat, on the floor. */
export function addDesk(s, m, o = {}) {
  const D = DESK, cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
  const wood = m.body ?? m.top, dark = m.leg;
  s.rbox(cx, D.top - 0.028, cz, D.x1 - D.x0 + 0.03, 0.056, D.z1 - D.z0 + 0.03, 0.014, m.top, 3);
  // Two posts on the person's side; drawers on the other, near the viewer; a panel behind.
  for (const z of [D.z0 + 0.06, D.z1 - 0.06]) s.rbox(D.x0 + 0.05, (D.top - 0.05) / 2, z, 0.055, D.top - 0.05, 0.055, 0.008, wood);
  s.rbox(cx - 0.12, D.top - 0.1, D.z0 + 0.05, D.x1 - D.x0 - 0.3, 0.07, 0.03, 0.006, wood);
  const X0 = D.x0 + 0.3, X1 = D.x1 - 0.01, w = X1 - X0;
  s.rbox((X0 + X1) / 2, D.top / 2 - 0.01, D.z0 + 0.26, w, D.top - 0.09, 0.5, 0.01, wood);
  for (const [y, h] of [[0.17, 0.24], [0.4, 0.18], [0.59, 0.15]]) { s.rbox((X0 + X1) / 2, y, D.z0 + 0.004, w - 0.05, h, 0.022, 0.008, wood); s.rbox((X0 + X1) / 2, y + h * 0.12, D.z0 - 0.016, 0.1, 0.018, 0.02, 0.006, dark); }
  s.rbox(X1 - 0.03, (D.top - 0.05) / 2, D.z1 - 0.06, 0.055, D.top - 0.05, 0.055, 0.008, wood);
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
