export const TEACHER = { x: 28, groundY: 260 };
/**
 * 手电筒灯口（世界坐标）。
 * 2026-10-05 按 `teacher.png` 实测标定：镜片（蓝色高光）在贴图 x 90–98 / y 83–90，
 * 贴图 100×200 以 `origin(0.5,1)`、`displaySize 50×100` 放在 (28,260)，
 * 换算过来就是灯口 ≈ (50, 204)。旧值 `(TEACHER.x + 18, groundY - 30) = (46, 230)`
 * 落在她的腰上，光束像是从身侧凭空冒出来、而不是从手电筒出来（实机截图指出）。
 * 命中判定 `isInBeam()` 与光锥绘制共用这一个点，所以「看到=被照到」仍然成立。
 */
export const LIGHT_ORIGIN = { x: 50, y: 204 };
export const LIGHT_LENGTH = 4200;
export const LIGHT_HALF_ANGLE = .065;
export const DETECTION_MS = 950;
const MIN_ANGLE = -.18;
const MAX_ANGLE = 1.28;
const SWEEP_SPEED = .24; // 单程约 6 秒；解除追踪后从当前位置继续扫。

export type SearchlightState = { angle: number; direction: number; tracking: boolean; exposure: number };
export const initialSearchlight = (): SearchlightState => ({ angle: .1, direction: 1, tracking: false, exposure: 0 });

export function isInBeam(angle: number, x: number, y: number): boolean {
  const dx = x - LIGHT_ORIGIN.x, dy = y - LIGHT_ORIGIN.y;
  const forward = dx * Math.cos(angle) + dy * Math.sin(angle);
  const sideways = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
  return forward >= 0 && forward <= LIGHT_LENGTH && sideways <= forward * Math.tan(LIGHT_HALF_ANGLE);
}

export function updateLight(state: SearchlightState, input: {
  x: number; y: number; moving: boolean; covered: boolean; enabled: boolean; delta: number;
}): SearchlightState {
  const next = { ...state };
  const hit = isInBeam(state.angle, input.x, input.y);
  next.tracking = input.enabled && !input.covered && input.moving && (state.tracking || hit);
  if (next.tracking) {
    next.angle = Math.atan2(input.y - LIGHT_ORIGIN.y, input.x - LIGHT_ORIGIN.x);
    next.exposure = Math.min(DETECTION_MS, state.exposure + input.delta);
  } else {
    next.angle += next.direction * SWEEP_SPEED * input.delta / 1000;
    if (next.angle >= MAX_ANGLE) { next.angle = MAX_ANGLE; next.direction = -1; }
    if (next.angle <= MIN_ANGLE) { next.angle = MIN_ANGLE; next.direction = 1; }
    const recovery = input.covered ? 1.5 : !input.moving ? 2 : .15;
    next.exposure = input.enabled ? Math.max(0, state.exposure - input.delta * recovery) : 0;
  }
  return next;
}

export function belowStreet(x: number, feetY: number): boolean {
  // 左侧落空区，以及误入道路下方的角色，均在碰到世界底边前返回。
  const roadY = x < 1090 ? 820 : x < 1900 ? 865 : x < 2700 ? 910 : 950;
  return feetY > roadY + 70;
}

// Slow near the top of each swing so a grounded runner can pass under it.
export function streetSwingAngle(timeMs: number, phase: number) {
  return 1.57 * Math.tanh(2.1 * Math.sin(timeMs * .00185 + phase));
}

// A long jump can skip the narrow landing zone at either turn.
export function streetCheckpoint(current: number, x: number, bottom: number) {
  if (Math.abs(bottom - 910) < 4 && x > 1980) return 3;
  if (Math.abs(bottom - 820) < 4 || Math.abs(bottom - 865) < 4) return Math.max(current, 2);
  if (Math.abs(bottom - 610) < 4) return Math.max(current, 1);
  return current;
}
