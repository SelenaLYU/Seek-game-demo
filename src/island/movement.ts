import { bridges, coastlineRadius, MAP_SCALE_X } from './terrain.ts';

type Site = { x: number; z: number; width: number; depth: number; yaw: number };
type Prop = { x: number; z: number; radius: number };
type Point = { x: number; z: number };

// Leave room for the arm swing, even while turning or running diagonally.
const clearance = 0.51;

export function islandMovement(sites: Site[], props: Prop[]) {
  // The island stretches along X after local rotations. Props are already in world space.
  const walls = sites.map(site => ({
    ...site, sin: Math.sin(site.yaw), cos: Math.cos(site.yaw),
    halfWidth: site.width / 2 + clearance / MAP_SCALE_X,
    halfDepth: site.depth / 2 + clearance,
  }));
  const circles = props.map(({x,z,radius}) => ({ x, z, limit: (radius + clearance) ** 2 }));
  const rails = bridges.map(b => ({ ...b, sin: Math.sin(b.yaw), cos: Math.cos(b.yaw) }));

  function allowed(worldX: number, z: number) {
    const x = worldX / MAP_SCALE_X;
    if (Math.hypot(x, z) >= coastlineRadius(Math.atan2(x, z)) - 0.8) return false;
    for (const wall of walls) {
      const dx = x - wall.x, dz = z - wall.z;
      const across = Math.abs(dx * wall.cos - dz * wall.sin);
      const along = dx * wall.sin + dz * wall.cos;
      if (across < wall.halfWidth && Math.abs(along) < wall.halfDepth) return false;
      // Garden lanterns and flower beds flank the central door.
      if (across > 0.93 && across < 4.05 && Math.abs(along - wall.depth / 2) < 0.96) return false;
    }
    for (const circle of circles) {
      if ((worldX - circle.x) ** 2 + (z - circle.z) ** 2 < circle.limit) return false;
    }
    for (const rail of rails) {
      const dx = x - rail.x, dz = z - rail.z;
      const across = Math.abs(dx * rail.cos - dz * rail.sin);
      const along = dx * rail.sin + dz * rail.cos;
      if (Math.abs(across - 1.22) < 0.48 && Math.abs(along) < 2.91) return false;
    }
    return true;
  }

  // Subdivide long frames so sliding against a wall never skips a thin obstacle.
  function move(point: Point, dx: number, dz: number) {
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
    for (let i = 0; i < count; i++) {
      if (allowed(point.x + dx / count, point.z)) point.x += dx / count;
      if (allowed(point.x, point.z + dz / count)) point.z += dz / count;
    }
  }
  return { allowed, move };
}
