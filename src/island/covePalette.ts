import * as THREE from 'three';

// Shadow, midtone and sunlit paint for each landmark. Keep the original illustration
// underneath for wood grain, lettering, roof tiles and carved details.
const paints = [
  ['#773c53','#ff9995','#fff4d3'],
  ['#652e33','#c64f37','#efc688'],
  ['#143f52','#278e89','#ffe9be'],
  ['#483955','#b76a84','#f0c7b5'],
  ['#164766','#39babc','#fff4d6'],
  ['#262454','#5363bd','#ffe5ad'],
];

export const gardenNames = ['Pearl','Pepper','Ink','Sakura','Tide','Starlight'];

export function landmarkPaint(material: THREE.MeshStandardMaterial, id: number, gray: {value:number}, garden=false) {
  material.metalness = 0;
  material.roughness = 0.86;
  material.onBeforeCompile = shader => {
    shader.uniforms.uIslandGray = gray;
    const [dark,mid,light] = paints[id-1].map(hex => new THREE.Color(hex));
    shader.uniforms.uDark = {value:dark};
    shader.uniforms.uMid = {value:mid};
    shader.uniforms.uLight = {value:light};
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uIslandGray;
      uniform vec3 uDark, uMid, uLight;`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 ink = diffuseColor.rgb;
      float luma = dot(ink,vec3(.299,.587,.114));
      float lightness = sqrt(luma);
      vec3 pigment = mix(uDark,uMid,smoothstep(.06,.64,lightness));
      pigment = mix(pigment,uLight,smoothstep(.53,.95,lightness));
      float wood = smoothstep(.01,.24,ink.r-ink.b)*smoothstep(.01,.17,ink.g-ink.b);
      vec3 paint = mix(ink,pigment*(.36+.9*lightness),${garden?'0.0':'0.64 - wood*.47'});
      paint = mix(paint,vec3(dot(paint,vec3(.26,.62,.12))),.24);
      diffuseColor.rgb = mix(paint,vec3(luma)*vec3(.88,.97,1.04),uIslandGray);`);
  };
  material.customProgramCacheKey = () => garden ? 'cove-garden' : 'cove-house';
}

// Bake a small tile of uneven brush marks once. World coordinates avoid radial
// stretching at the centre of the island. Mipmaps merge the marks at a distance.
export function meadowFinish(meadow: THREE.Object3D,
  props: { x:number; z:number; radius:number }[],
  sites: { x:number; z:number; width:number; depth:number }[], stretch: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dddcd8';
  ctx.fillRect(0,0,512,512);
  let seed = 347;
  const random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < 6200; i++) {
    const x = random()*512, y = random()*512;
    const size = i < 650 ? 9+random()*24 : 1+random()*6;
    ctx.fillStyle = random() < .48 ? '#75685b' : '#fffff8';
    ctx.globalAlpha = i < 650 ? .055 : .11+random()*.15;
    for (const u of [x, x<256 ? x+512 : x-512]) for (const v of [y,y<256 ? y+512 : y-512]) {
      if (u < -size || v < -size || u > 512+size || v > 512+size) continue;
      ctx.beginPath();
      ctx.ellipse(u,v,size,size*.34,.36*Math.sin(x*.045+y*.027),0,2*Math.PI);
      ctx.fill();
    }
  }
  const tile = new THREE.CanvasTexture(canvas);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.anisotropy = 4;
  // Bake soft contact shade into the meadow once, using world-space prop positions.
  meadow.updateWorldMatrix(true,true);
  const point = new THREE.Vector3();
  const patches = [
    ...props.map(p => ({ x:p.x, z:p.z, rx:p.radius*1.53, rz:p.radius*1.3 })),
    ...sites.map(s => ({ x:s.x*stretch, z:s.z, rx:s.width*stretch*.82, rz:s.depth*.86 })),
  ];
  meadow.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const position = node.geometry.getAttribute('position');
    const colors = node.geometry.getAttribute('color');
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position,i).applyMatrix4(node.matrixWorld);
      let occlusion = 0;
      for (const patch of patches) {
        const dx = point.x - patch.x;
        if (Math.abs(dx) >= patch.rx) continue;
        const d = (dx/patch.rx)**2 + ((point.z-patch.z)/patch.rz)**2;
        if (d < 1) occlusion = Math.max(occlusion, (1-d)**2);
      }
      if (occlusion) colors.setXYZ(i,colors.getX(i)*(1-.53*occlusion),
        colors.getY(i)*(1-.44*occlusion),colors.getZ(i)*(1-.32*occlusion));
    }
    const mat: THREE.MeshStandardMaterial = node.material.clone();
    mat.map = tile;
    mat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = (modelMatrix * vec4(position,1.)).xz * .107;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        vec3 grain = texture2D(map, vMapUv).rgb;
        vec3 wash = texture2D(map, vMapUv.yx*.41).rgb;
        diffuseColor.rgb *= grain * wash * 1.29;`);
    };
    node.material = mat;
  });
}
