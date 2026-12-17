// Node 22.18+, Blender 5.x. Install gltfpack with:
// npm install --no-save --prefix node_modules/.cache/island-tools gltfpack@1.0.0
// node tools/build-island.mjs [path to blender]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { islandSurface, coastlineRadius, streamPaths, walkwayPaths, distanceToPath, MAP_SCALE_X, SEA_LEVEL } from '../src/island/terrain.ts';

const cache = 'node_modules/.cache/island-tools';
mkdirSync('art/island', {recursive:true});
mkdirSync(cache, {recursive:true});
const segments = 448;
const {vertices, indices} = islandSurface(segments, 136);
const samples = [];
for (let i = 0; i < vertices.length; i += 3) {
  const [x, y, z] = vertices.slice(i, i+3);
  const shore = coastlineRadius(Math.atan2(x,z)) - Math.hypot(x,z);
  const creek = Math.min(...streamPaths.map(p => distanceToPath(x,z,p)));
  const trail = Math.min(...walkwayPaths.map(p => distanceToPath(x,z,p)));
  samples.push([x, y, z, shore, creek, trail]);
}
writeFileSync(cache + '/surface.json', JSON.stringify({segments, samples, indices, scale: MAP_SCALE_X, sea: SEA_LEVEL}));
execFileSync(process.argv[2] || 'blender', ['--background', '--factory-startup', '--python-exit-code', '1',
  '--python', 'tools/sculpt-island.py'], {stdio:'inherit'});
execFileSync(process.execPath, [cache + '/node_modules/gltfpack/cli.js', '-i', cache + '/coast.glb',
  '-o', 'public/island-models/memory-cove.glb', '-cc', '-kn', '-vp', '16', '-vc', '8'], {stdio:'inherit'});
