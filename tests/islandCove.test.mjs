import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bridges, hilltops, islandSurface, terrainHeight, walkwayPaths } from '../src/island/terrain.ts';
import { surfaceHeight } from '../src/island/surfaceHeight.ts';

test('the island has a closed seam and upward winding on every ring', () => {
  const { vertices: v, indices } = islandSurface(144, 56);
  const edges = new Set();
  for (let i = 0; i < indices.length; i += 3) {
    const [a,b,c] = indices.slice(i,i+3).map(p => 3*p);
    assert.ok((v[b+2]-v[a+2])*(v[c]-v[a]) > (v[c+2]-v[a+2])*(v[b]-v[a]));
    for (const [u,w] of [[a,b],[b,c],[c,a]]) {
      if (!edges.delete(w+','+u)) edges.add(u+','+w);
    }
  }
  assert.equal(edges.size, 144, 'only the shoreline may have open edges');
});

test('the shipped Blender terrain matches the foundations, trails and bridge landings', async () => {
  const bytes = readFileSync(new URL('../public/island-models/memory-cove.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  const meadow = scene.getObjectByName('TidalMeadow');
  assert.ok(meadow && scene.getObjectByName('WeatheredLedges') && scene.getObjectByName('OuterReefs'));
  const y = surfaceHeight(meadow);
  for (const h of hilltops) for (const u of [-0.7,0,0.7]) for (const v of [-0.7,0,0.7]) {
    const height = y(h.x+h.padX*u,h.z+h.padZ*v);
    assert.ok(Math.abs(height-h.height) < 0.03, 'foundation at '+h.x+','+h.z+' height '+height);
  }
  for (const [x,z] of walkwayPaths.flat()) {
    assert.ok(Math.abs(y(x,z)-terrainHeight(x,z)) < 0.08, 'path at '+x+','+z);
  }
  for (const b of bridges) for (const t of [-2.8,2.8]) for (const s of [-1.2,0,1.2]) {
    const h = y(b.x+Math.sin(b.yaw)*t+Math.cos(b.yaw)*s,b.z+Math.cos(b.yaw)*t-Math.sin(b.yaw)*s);
    assert.ok(Math.abs(h-(t < 0 ? b.start : b.end)) < 0.06, 'bridge landing at '+b.x+','+b.z+' height '+h);
  }
});
