import * as THREE from 'three';
import { MAP_SCALE_X, terrainHeight } from './terrain.ts';

// Index the exported meadow once. A foot sample then tests only nearby triangles,
// including the small height differences introduced by mesh quantization.
export function surfaceHeight(root: THREE.Object3D) {
  const cells = new Map<number, number[]>();
  const key = (x: number, z: number) => Math.floor(z) * 256 + Math.floor(x);
  root.updateWorldMatrix(true, true);
  const point = new THREE.Vector3();
  root.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const xyz = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      point.x /= MAP_SCALE_X;
      point.toArray(xyz, i * 3);
    }
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const a = 3 * (index ? index.getX(i) : i);
      const b = 3 * (index ? index.getX(i+1) : i+1);
      const c = 3 * (index ? index.getX(i+2) : i+2);
      const x = xyz[a], y = xyz[a+1], z = xyz[a+2];
      const ux = xyz[b]-x, uz = xyz[b+2]-z, vx = xyz[c]-x, vz = xyz[c+2]-z;
      const det = ux*vz - uz*vx;
      if (det >= -1e-8) continue;
      const minX = Math.floor(Math.min(x, xyz[b], xyz[c])), maxX = Math.max(x, xyz[b], xyz[c]);
      const minZ = Math.floor(Math.min(z, xyz[b+2], xyz[c+2])), maxZ = Math.max(z, xyz[b+2], xyz[c+2]);
      for (let j = minZ; j <= maxZ; j++) for (let k = minX; k <= maxX; k++) {
        const id = key(k,j);
        let cell = cells.get(id);
        if (!cell) cells.set(id, cell = []);
        cell.push(x,y,z, vz/det, -vx/det, -uz/det, ux/det, xyz[b+1]-y, xyz[c+1]-y);
      }
    }
  });
  return (x: number, z: number) => {
    const cell = cells.get(key(x,z));
    if (cell) for (let i = 0; i < cell.length; i += 9) {
      const dx = x-cell[i], dz = z-cell[i+2];
      const u = dx*cell[i+3] + dz*cell[i+4], v = dx*cell[i+5] + dz*cell[i+6];
      if (u >= -1e-6 && v >= -1e-6 && u+v <= 1.000001) return cell[i+1] + u*cell[i+7] + v*cell[i+8];
    }
    return terrainHeight(x,z);
  };
}
