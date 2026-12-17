/**
 * 记忆之岛地形函数的单一真源。
 *
 * `MemoryIsland.ts` 里散布、碰撞、相机、地形着色都要算「某点的地形高度」。
 * 如果各自抄一份算式，探针和渲染迟早漂移——探针量的是脚本里的地形，
 * 不是玩家看到的地形，这类「审计通过但岛上一眼就看见穿模」最难查。
 * 所以全部抽到这里，场景与测试 import 同一份。
 *
 * 坐标是**岛本地坐标**：x 未经 `MAP_SCALE_X` 放大，z 与场景一致。
 * 世界坐标 worldX = x * MAP_SCALE_X；散布/碰撞的 x 是世界坐标。
 */
export const MAP_SCALE_X = 1.34;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
const ease = (value: number) => value * value * (3 - 2 * value);
export const SEA_LEVEL = -0.7;
// Clockwise from the inlet, in 15° intervals. Smooth the headlands across the seam too.
const headlands = [16, 23, 27, 23, 26, 21, 25, 23, 27, 32, 34, 31,
  24, 27, 24, 29, 27, 29, 23, 20, 26, 29, 28, 23];

export function coastlineRadius(angle: number) {
  const u = angle * headlands.length / (2 * Math.PI);
  const i = Math.floor(u), t = u - i;
  const r = (d: number) => headlands[((i + d) % headlands.length + headlands.length) % headlands.length];
  const a = r(-1), b = r(0), c = r(1), d = r(2);
  return b + 0.5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b-c) + d-a)))
    + 0.44 * Math.sin(15 * angle) + 0.24 * Math.cos(29 * angle);
}

export const streamPaths: [number, number][][] = [
  [[-20, 4], [-16, 5.1], [-12, 4.8], [-7, 6.5], [-4, 8.8], [-1, 10.5], [0.1, 13], [0, 17]],
  [[-6, -21], [-2, -15], [3.8, -11], [4.6, -7], [5.2, -4], [5.7, 0], [4.8, 3.8], [2.6, 8], [-1, 10.5]],
];

// The path centre lines also reserve clear space for the approaches to both bridges.
export const walkwayPaths: [number, number][][] = [
  [[-18.5,18.5],[-16,20],[-14,20.4],[-11,20.2],[-9,18.4],[-8.4,15],[-9,12],[-8.5,9.1],[-7,6.5],[-5.5,3.9],[-3,2.9],[0,3],[2.2,2.8],[4.8,3.8],[7.4,4.8],[8.9,4.25]],
  [[-5.5,3.9],[-8,2.1],[-11,1.6],[-14,0.1],[-15,-2],[-15,-7.1]],
  [[-3,2.9],[-2,1.5],[-2,-1.6]],
  [[13,-15.6],[10,-11],[9,-8],[8.3,-5],[7.45,-2],[7.3,1],[7.4,4.8],[7.5,7],[6,9],[5,12.5],[5,17],[6.4,19.6],[8,20.3],[10,19.5]],
];

export const hilltops = [
  { x: -14, z: 16, height: 0.86, padX: 4.4, padZ: 3.8 },
  { x: -15, z: -10, height: 4.6, padX: 4, padZ: 3.5 },
  { x: -2, z: -5, height: 3.35, padX: 4, padZ: 3.6 },
  { x: 12, z: 1, height: 3.25, padX: 4.7, padZ: 4.7 },
  { x: 10, z: 16, height: 1.35, padX: 4.4, padZ: 3.8 },
  { x: 13, z: -19, height: 7.6, padX: 5, padZ: 4.2 },
];

export function baseTerrainHeight(x: number, z: number) {
  const shore = coastlineRadius(Math.atan2(x, z)) - Math.hypot(x, z);
  const wave = Math.sin(x * 0.55 + z * 0.27) * Math.cos(0.38 * z - x * 0.13);
  const beach = ease(clamp01((z - 6) / 10));
  let y = 1.55 - z * 0.058 + wave * 0.36;
  const rim = Math.max(0.15, 1.18 - z * 0.047 + 0.58 * wave) * (1 - beach) - beach * 0.56;
  y = rim + (y - rim) * ease(clamp01(shore / 5));
  for (const h of hilltops) {
    const edge = Math.hypot(Math.max(0, Math.abs(x - h.x) - h.padX), Math.max(0, Math.abs(z - h.z) - h.padZ));
    const skirt = Math.min(h.height > 6 ? 8 : 5, Math.max(0.8, (shore + edge) * 0.92));
    y += (h.height - y) * ease(clamp01(1 - edge / skirt));
  }
  return y;
}
/** 到折线路径的最近距离（岛本地坐标），用于「离溪/离路」判定。 */
export function distanceToPath(x: number, z: number, points: [number, number][]) {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    nearest = Math.min(nearest, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return nearest;
}

export const bridges = [
  { x: -7, z: 6.5, yaw: -Math.atan2(1.5, 2.6), start: 1.55, end: 1.06 },
  { x: 4.8, z: 3.8, yaw: Math.atan2(2.6, 1), start: 1.8, end: 3.23 },
];

// Both tributaries share the same waterline at the fork. They fall towards the cove.
export function terrainHeight(x: number, z: number) {
  const ground = baseTerrainHeight(x, z);
  const distance = Math.min(distanceToPath(x, z, streamPaths[0]), distanceToPath(x, z, streamPaths[1]));
  const bed = 0.51 - z * 0.062 - 0.21 * ease(clamp01((z - 11) / 5));
  const channel = ease(clamp01((2.65 - distance) / 1.94));
  let y = ground + (bed - ground) * channel;
  // Level the abutments across the full deck width, with a soft transition into each bank.
  for (const bridge of bridges) {
    const dx = x - bridge.x, dz = z - bridge.z;
    const across = Math.abs(dx * Math.cos(bridge.yaw) - dz * Math.sin(bridge.yaw));
    const along = dx * Math.sin(bridge.yaw) + dz * Math.cos(bridge.yaw);
    const blend = ease(clamp01((2.25 - across) / 0.86)) * ease(clamp01((1.45 - Math.abs(Math.abs(along) - 2.8)) / 1.28));
    y += ((along < 0 ? bridge.start : bridge.end) - y) * blend;
  }
  return y;
}

// Blender and the lightweight loading mesh share the same welded radial topology.
export function islandSurface(segments: number, rings: number) {
  const vertices = [0, terrainHeight(0, 0), 0], indices: number[] = [];
  const radial = Array.from({ length: segments }, (_, i) => {
    const a = 2 * Math.PI * i / segments;
    return { x: Math.sin(a), z: Math.cos(a), radius: coastlineRadius(a) };
  });
  for (let row = 1; row <= rings; row++) {
    const t = row / rings;
    for (let s = 0; s < segments; s++) {
      const dir = radial[s];
      const r = t * (21 + (dir.radius - 21) * t);
      const x = dir.x * r, z = dir.z * r;
      vertices.push(x, terrainHeight(x, z), z);
      const a = 1 + (row - 1) * segments + s, b = s === segments - 1 ? a - s : a + 1;
      if (row === 1) indices.push(0, a, b);
      else indices.push(a - segments, a, b, a - segments, b, b - segments);
    }
  }
  return { vertices, indices };
}
