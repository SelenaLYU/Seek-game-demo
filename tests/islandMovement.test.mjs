import assert from 'node:assert/strict';
import { test } from 'node:test';
import { islandMovement } from '../src/island/movement.ts';
import { MAP_SCALE_X, bridges } from '../src/island/terrain.ts';

test('a sprint cannot skip a bush, but can slide along it', () => {
  const { move, allowed } = islandMovement([], [{x: 9, z: 10, radius: .85}]);
  const player = { x: 6, z: 10 };
  move(player, 6, 0);
  assert.ok(player.x > 7.5 && player.x < 7.65);
  move(player, 1, 2);
  assert.ok(player.z > 11.9 && allowed(player.x, player.z));
});

test('the rotated treehouse blocks its walls and leaves its entry clear', () => {
  const site = {x:12, z:1, width:6.8, depth:6.1, yaw:-Math.PI/4};
  const { allowed } = islandMovement([site], []);
  const along = d => allowed((site.x + d*Math.sin(site.yaw))*MAP_SCALE_X, site.z + d*Math.cos(site.yaw));
  assert.equal(along(0), false);
  assert.equal(along(3.4), false);
  assert.equal(along(5.1), true);
});

test('bridge decks have open lanes, solid rails and no obstacle exemption', () => {
  for (const b of bridges) {
    const { allowed } = islandMovement([], []);
    const x = b.x*MAP_SCALE_X;
    assert.ok(allowed(x,b.z));
    assert.ok(!allowed(x + 1.22*MAP_SCALE_X*Math.cos(b.yaw), b.z - 1.22*Math.sin(b.yaw)));
    assert.ok(!islandMovement([], [{x,z:b.z,radius:1}]).allowed(x,b.z));
  }
});
