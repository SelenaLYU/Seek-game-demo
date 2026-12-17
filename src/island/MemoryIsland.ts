import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { chapterState, completedChapters } from './Progress';
import { bilingual, installIslandEnglishStyle } from '../ui/IslandEnglish';
import { characterGroundHeight } from './grounding';
import { checkScatter, planScatter, type ScatterContext } from './scatter';
import type { Placement } from './clipping';
import { MAP_SCALE_X, SEA_LEVEL, bridges, coastlineRadius, islandSurface, streamPaths, terrainHeight, walkwayPaths } from './terrain';
import { surfaceHeight } from './surfaceHeight';
import { gardenNames, landmarkPaint, meadowFinish } from './covePalette';
import { islandMovement } from './movement';

type Options = { justCompleted?: number; completionSaved?: boolean; onHome: () => void; onChapter: (chapter: number) => void };
type Building = { id: number; door: THREE.Vector3; box: THREE.Box3; materials: THREE.MeshStandardMaterial[]; colors: THREE.Color[] };

/** Self-contained Three.js view. The returned cleanup also releases all GPU resources. */
export function mountMemoryIsland(options: Options): () => void {
  const islandAsset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
  const root = document.createElement('section');
  root.className = 'memory-island';
  root.innerHTML = `<style>
    .memory-island{position:fixed;inset:0;z-index:1100;background:#080d2d;color:#eef2ff;font-family:system-ui,"Microsoft YaHei",sans-serif;overflow:hidden}
    .memory-island canvas{display:block;width:100%;height:100%;touch-action:none}
    .memory-island.is-art-preview{background:#87b9c5}
    .memory-island.is-art-preview .hud{display:none}
    .memory-island .hud{position:absolute;inset:0;pointer-events:none;padding:28px;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box}
    .memory-island header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
    .memory-island h1{font-family:serif;font-size:30px;font-weight:500;margin:4px 0 8px;letter-spacing:5px}
    .memory-island h1{color:#fff3d7;text-shadow:0 1px 4px #315575,0 1px 16px #4776a688}
    .memory-island .eyebrow{font-size:11px;letter-spacing:3px;color:#f2f8ff;text-shadow:0 1px 5px #265783,0 1px 13px #26578399}
    .memory-island .subtitle{font-size:13px;margin:0;line-height:1.8;color:#fff;text-shadow:0 1px 4px #24557d,0 0 12px #315f89}
    .memory-island button{pointer-events:auto;cursor:pointer;border:1px solid #56746c55;background:#f7f7efdd;color:#29463f;padding:12px 20px;border-radius:24px;font:inherit;font-size:14px;backdrop-filter:blur(10px)}
    .memory-island button:hover{background:#fff}.memory-island button:focus-visible{outline:3px solid #be8c49;outline-offset:3px}
    .memory-island button.primary{background:#2e574e;color:#fff;border-color:#2e574e}
    .memory-island footer{display:flex;align-items:end;justify-content:space-between;gap:20px}
    .memory-island .panel{background:#f7f8f0df;border:1px solid #ffffff99;border-radius:16px;padding:17px 22px;backdrop-filter:blur(10px);max-width:420px;box-shadow:0 5px 25px #294a3b0a}
    .memory-island .instructions{font-size:13px;line-height:1.9;margin:6px 0 0;color:#587068}
    .memory-island .actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    .memory-island .chapter-picker{position:absolute;right:28px;top:112px;width:286px;pointer-events:auto}
    /* 原来是 position:absolute + top:157px —— 那个值是按「标题区固定两行」量出来的。
   加上英文行之后标题区变高，绝对定位就压到副标题上了，所以改成跟在副标题后面自然排版。 */
.memory-island .asset-status{display:block;margin-top:7px;color:#c7d6ff;font-size:11px;letter-spacing:.03em;text-shadow:0 1px 10px #081037}
    .memory-island .chapter-picker strong{color:#31493f}
    .memory-island .chapter-entry{background:#f7f5eadd;border-color:#c7b998aa;box-shadow:0 4px 14px #163b3d18}
    .memory-island .chapter-entry:not(:disabled):hover{transform:translateY(-1px);box-shadow:0 7px 18px #163b3d26}
    .memory-island .chapter-entry:disabled{opacity:.62}
    .memory-island.is-art-preview .asset-status{display:none}
    .memory-island.is-art-preview .chapter-picker,.memory-island.is-art-preview footer{display:none}
    .memory-island .chapter-picker strong{display:block;margin-bottom:10px;font-size:14px;letter-spacing:.08em}
    .memory-island .chapter-list{display:grid;gap:8px}
    .memory-island .chapter-entry{display:grid;grid-template-columns:34px 1fr;align-items:center;gap:10px;width:100%;padding:10px 13px;border-radius:13px;text-align:left}
    .memory-island .chapter-entry span:first-child{font:18px/1 Georgia,serif;color:#906f45}
    .memory-island .chapter-entry b{display:block;font-size:13px;font-weight:650}
    .memory-island .chapter-entry small{display:block;margin-top:3px;color:#60766f;font-size:11px}
    .memory-island .chapter-entry:disabled{cursor:default;opacity:.52;background:#dfe4ded8}
    .memory-island .nearby{position:absolute;left:50%;bottom:125px;transform:translateX(-50%);text-align:center;min-width:240px;pointer-events:auto}
    .memory-island .nearby p{margin:0 0 8px;font-size:14px;font-weight:650;color:#31493f}
    .memory-island .nearby small{display:block;margin:0 0 12px;color:#667970;font-size:12px}
    .memory-island [hidden]{display:none!important}
    .memory-island .toast{position:absolute;left:50%;top:120px;transform:translateX(-50%);background:#264d43ed;color:#fff;padding:14px 24px;border-radius:28px;text-align:center;max-width:80%;font-size:14px}
    @media(max-width:650px){.memory-island .hud{padding:15px}.memory-island h1{font-size:24px}.memory-island footer{align-items:stretch;flex-direction:column;gap:10px}.memory-island .panel{padding:12px 16px}.memory-island .nearby{bottom:205px}.memory-island button{padding:10px 14px}.memory-island .subtitle{max-width:210px}.memory-island .chapter-picker{right:15px;top:118px;width:245px}}
  </style><div class="hud"><header><div><div class="eyebrow">SEEK / MEMORY ISLAND</div><h1>记忆之岛<span class="island-en">Memory Island</span></h1><p class="subtitle">六段人生，慢慢找回。<span class="island-en">Six lives, recovered one by one.</span><span data-progress></span></p><span class="asset-status" data-assets aria-live="polite"></span></div><button data-home>Back</button></header>
  <aside class="chapter-picker panel" data-chapter-picker><strong>记忆入口<span class="island-en">Memory Entrances</span></strong><div class="chapter-list" data-chapter-list></div></aside>
  <div class="toast" role="status" hidden></div><div class="nearby panel" hidden><p></p><button class="primary" data-interact></button></div>
  <footer><div class="panel"><strong data-mode>岛屿总览</strong><p class="instructions"></p></div><div class="actions"><button class="primary" data-switch>进入岛屿</button></div></footer></div>`;
  document.body.append(root);
  installIslandEnglishStyle();
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const switchButton = get<HTMLButtonElement>('[data-switch]');
  const assetStatus = get<HTMLElement>('[data-assets]');
  // Art-review mode reveals the source materials without changing chapter progress.
  const forceColorPreview = new URLSearchParams(window.location.search).get('artPreview') === 'color';
  const polishedPreview = new URLSearchParams(window.location.search).get('islandPreview') === '1';
  const terrainReview = new URLSearchParams(window.location.search).get('terrainReview') === '1';
  root.classList.toggle('is-art-preview', forceColorPreview || polishedPreview || terrainReview);
  let assetsSettled = 0;
  let assetsFailed = 0;
  const nearbyPanel = get<HTMLElement>('.nearby');
  const interactButton = get<HTMLButtonElement>('[data-interact]');
  const chapterPicker = get<HTMLElement>('[data-chapter-picker]');
  const chapterList = get<HTMLElement>('[data-chapter-list]');
  const instruction = get<HTMLElement>('.instructions');
  const toast = get<HTMLElement>('.toast');
  const abort = new AbortController();
  const signal = abort.signal;
  const scene = new THREE.Scene();
  // The supplied plan is a wide, horizontal island. Keep coordinates used by
  // terrain/path generation compact, and widen the assembled island uniformly.
  const mapScaleX = MAP_SCALE_X;
  const islandRoot = new THREE.Group();
  islandRoot.scale.x = mapScaleX;
  scene.add(islandRoot);
  scene.background = new THREE.Color('#91c8f4');
  scene.fog = null;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
  catch (error) { root.remove(); throw error; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  // The moving player has a separate contact shadow. Refresh static shadows only
  // after geometry arrives, coalescing callbacks that finish in the same frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral (Khronos PBR neutral) keeps the pastel palette while rolling off
  // highlights; ACES desaturated the greens and went muddy at this exposure.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.19;
  root.prepend(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 1000);
  camera.position.set(0, 69, 94);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 3, -2);
  const overviewDirection = camera.position.clone().sub(controls.target).normalize();
  const overviewDistance = camera.position.distanceTo(controls.target);
  let overviewZoomScale = 1;
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 27;
  controls.maxDistance = 180;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = Math.PI / 2.45;
  controls.update();
  scene.add(camera);
  // Keep a high key light even with the low evening sun in the reflection map.
  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  scene.add(new THREE.HemisphereLight('#fff9ee', '#b3ced8', 1.35));
  const sun = new THREE.DirectionalLight('#ffe4bc', 2.55);
  sun.position.set(-30, 52, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 130 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.shadow.intensity = 0.65;
  sun.shadow.radius = 2.4;
  scene.add(sun);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environmentTarget: THREE.WebGLRenderTarget | undefined;
  new HDRLoader().load(islandAsset('/env/sky-sunny.hdr'), texture => {
    if (signal.aborted) { texture.dispose(); pmrem.dispose(); return; }
    texture.mapping = THREE.EquirectangularReflectionMapping;
    environmentTarget = pmrem.fromEquirectangular(texture);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.32;
    texture.dispose();
    pmrem.dispose();
  }, undefined, error => { pmrem.dispose(); console.error('[MemoryIsland] Could not load the HDR environment', error); });
  const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  function mesh(geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], parent: THREE.Object3D = islandRoot): THREE.Mesh {
    const item = new THREE.Mesh(geometry, material);
    item.castShadow = true; item.receiveShadow = true; parent.add(item); return item;
  }
  const atmosphereUniforms = { uTime: { value: 0 } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(800, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: atmosphereUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      vertexShader: `varying vec3 vDirection; void main(){ vDirection=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec3 vDirection;
        float hash31(vec3 p){
          p=fract(p*0.1031); p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }
        float noise31(vec3 p){
          vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(hash31(i),hash31(i+vec3(1.0,0.0,0.0)),f.x),
                         mix(hash31(i+vec3(0.0,1.0,0.0)),hash31(i+vec3(1.0,1.0,0.0)),f.x),f.y),
                     mix(mix(hash31(i+vec3(0.0,0.0,1.0)),hash31(i+vec3(1.0,0.0,1.0)),f.x),
                         mix(hash31(i+vec3(0.0,1.0,1.0)),hash31(i+vec3(1.0,1.0,1.0)),f.x),f.y),f.z);
        }
        float cloudNoise(vec3 p){
          float sum=0.0, amplitude=0.5;
          for(int octave=0;octave<4;octave++){
            sum+=noise31(p)*amplitude;
            p=p*2.03+vec3(17.1,9.2,13.7);
            amplitude*=0.5;
          }
          return sum;
        }
        void main(){
          vec3 dir=normalize(vDirection);
          float altitude=dir.y;
          vec3 drift=vec3(uTime*0.004,0.0,-uTime*0.003);
          float broad=cloudNoise(dir*vec3(5.6,3.7,5.6)+drift);
          float detail=cloudNoise(dir*vec3(13.0,8.5,13.0)-drift*1.3);
          float cloudField=broad*0.88+detail*0.12;
          float cloudThreshold=mix(0.58,0.75,smoothstep(-0.1,0.85,altitude));
          float cloud=smoothstep(cloudThreshold-0.12,cloudThreshold+0.16,cloudField);

          vec3 skyBlue=mix(vec3(0.48,0.79,0.97),vec3(0.22,0.53,0.88),smoothstep(0.0,0.95,altitude));
          float horizonGlow=exp(-pow((altitude-0.035)/0.34,2.0));
          vec3 cloudWhite=mix(vec3(0.94,0.98,1.0),vec3(1.0,0.80,0.86),horizonGlow*0.44);
          cloudWhite=mix(cloudWhite,vec3(0.80,0.86,1.0),smoothstep(0.46,0.95,altitude)*0.24);
          float cloudLight=smoothstep(cloudThreshold+0.02,cloudThreshold+0.24,cloudField);
          cloudWhite=mix(cloudWhite,vec3(1.0,0.98,0.94),cloudLight*0.28);
          vec3 color=mix(skyBlue,cloudWhite,cloud);

          // Pearlescent cloud-sea bands carry the reference image's gentle
          // cyan and lavender flow without isolated stars or a space backdrop.
          float lowCloud=1.0-smoothstep(0.02,0.36,altitude);
          float current=sin((dir.x*3.2+dir.z*5.1+detail*2.8+uTime*0.006)*5.0);
          float shimmer=smoothstep(0.74,0.94,current+cloudField*0.32)*lowCloud;
          color=mix(color,vec3(0.56,0.88,0.98),shimmer*0.20);
          color+=horizonGlow*vec3(0.055,0.075,0.12);
          float sunGlow=1.0-smoothstep(0.0,0.95,length(dir-normalize(vec3(-0.38,0.62,0.72))));
          color+=sunGlow*vec3(0.14,0.13,0.12);
          gl_FragColor=vec4(color,1.0);
        }
      `,
    }),
  );
  sky.frustumCulled = false;
  sky.castShadow = sky.receiveShadow = false;
  scene.add(sky);
  // Store radius in a periodic lookup so foam follows the same coves as the ground.
  const coast = Uint8Array.from({ length: 1024 }, (_, i) =>
    Math.round(coastlineRadius((i + 0.5) * Math.PI / 512) * 6));
  const shoreline = new THREE.DataTexture(coast, coast.length, 1, THREE.RedFormat);
  shoreline.wrapS = THREE.RepeatWrapping;
  shoreline.magFilter = shoreline.minFilter = THREE.LinearFilter;
  shoreline.needsUpdate = true;
  const oceanUniforms = { uTime: { value: 0 }, shoreline: { value: shoreline }, stretch: { value: mapScaleX } };
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      depthWrite: true,
      toneMapped: false,
      vertexShader: `varying vec3 vWorldPosition; void main(){ vec4 world=modelMatrix*vec4(position,1.0); vWorldPosition=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec3 vWorldPosition;
        uniform sampler2D shoreline;
        uniform float stretch;
        float hash(vec2 p) {
          vec3 h=fract(p.xyx*vec3(.1031,.11369,.13787));
          h+=dot(h,h.yzx+19.19);
          return fract((h.x+h.y)*h.z);
        }
        float wash(vec2 p){
          vec2 i=floor(p), f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                     mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x), f.y);
        }
        void main(){
          vec2 p=vWorldPosition.xz/vec2(stretch,1.);
          float t=uTime*.34;
          float edge=texture2D(shoreline,vec2(atan(p.x,p.y)/6.2831853,.5)).r*42.5;
          float d=length(p)-edge;
          float swell=wash(p*.32+vec2(.15*t,0.));
          float fleck=wash(p*vec2(1.1,2.6)+vec2(.48*t,.2*t));
          float ink=wash(p*vec2(2.1,9.)+vec2(.35*t,-t));
          float depth=smoothstep(1.,18.,d+swell*5.-3.);
          vec3 color=mix(vec3(.39,.71,.70),vec3(.22,.45,.57),depth);
          color+=vec3(.05,.065,.07)*(swell+fleck-1.);
          float haze=smoothstep(25.,85.,d+6.*swell);
          color=mix(color,vec3(.72,.82,.85),haze*.75);
          color=mix(color,vec3(.68,.91,.81),.68*(1.-smoothstep(.5,3.8,d+fleck-.5)));
          float surf=d+fleck*.48+swell*.55+ink*.2+.24*sin(t*2.7+p.y*.6);
          float foam=1.-smoothstep(.14,.34,abs(surf-1.84));
          foam+=.82*(1.-smoothstep(.06,.19,abs(surf-3.1-.34*sin(t*1.8+p.x))))*smoothstep(.28,.68,fleck);
          float sparkle=smoothstep(.85,1.03,ink*.84+fleck*.28);
          color=mix(color,vec3(.91,.96,.92),clamp(foam*.91+sparkle*.39,0.,1.)*(1.-smoothstep(26.,64.,d)));
          gl_FragColor=vec4(color,1.);
        }
      `,
    }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = SEA_LEVEL;
  ocean.castShadow = ocean.receiveShadow = false;
  ocean.frustumCulled = false;
  scene.add(ocean);
  // Keep the island playable even before the Blender asset arrives or on a failed request.
  const preview = islandSurface(144, 56);
  const previewGeometry = new THREE.BufferGeometry();
  previewGeometry.setAttribute('position', new THREE.Float32BufferAttribute(preview.vertices, 3));
  previewGeometry.setIndex(preview.indices);
  previewGeometry.computeVertexNormals();
  const fallback = mesh(previewGeometry, mat('#9abc76'));
  fallback.castShadow = false;
  let groundAt = terrainHeight;
  const buildings: Building[] = [];
  const collisionMeshes: THREE.Object3D[] = [];
  const obstacles: THREE.Box3[] = [];
  const modelGrayUniforms: { id: number; uniform: { value: number } }[] = [];
  const gltfLoader = new GLTFLoader();
  // 岛上的 glb 经 tools/optimize-island-models.mjs 用 meshopt 压过（46.7MB → 4.0MB）。
  // 不挂这个解码器，所有模型都会静默加载失败，岛上只剩灰盒方块。
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  gltfLoader.load(islandAsset('/island-models/memory-cove.glb'), gltf => {
    if (signal.aborted) { disposeGltf(gltf.scene); return; }
    const meadow = gltf.scene.getObjectByName('TidalMeadow');
    if (!meadow) { disposeGltf(gltf.scene); console.error('Missing TidalMeadow'); return; }
    groundAt = surfaceHeight(meadow);
    meadowFinish(meadow, propSpots, sites, mapScaleX);
    gltf.scene.traverse(node => {
      if (node instanceof THREE.Mesh) {
        node.receiveShadow = true;
        node.castShadow = node.parent?.name === 'WeatheredLedges' || node.parent?.name === 'OuterReefs';
      }
    });
    fallback.removeFromParent();
    disposeGltf(fallback);
    scene.add(gltf.scene);
    renderer.shadowMap.needsUpdate = true;
  }, undefined, error => console.error('[MemoryIsland] Using fallback terrain', error));
  const modelPaths = [
    islandAsset('/island-models/cove/shell.glb'),
    islandAsset('/island-models/cove/snack.glb'),
    islandAsset('/island-models/ch03-dog-studio.glb'),
    islandAsset('/island-models/ch04-purple-treehouse.glb'),
    islandAsset('/island-models/ch05-beach-tent.glb'),
    islandAsset('/island-models/ch06-album-house.glb'),
  ];
  const chapterFiveCandidate = new URLSearchParams(window.location.search).get('ch05Candidate') === '1';
  const modelCount = modelPaths.length + (chapterFiveCandidate ? 1 : 0);
  if (chapterFiveCandidate) modelPaths.push(islandAsset('/island-models-candidates/ch05-tent/ch05-tent-p2-clean.glb'));
  const chapterNames = ['贝壳屋', '辣条包装屋', '江南画室', '粉紫树屋', '海边帐篷', '相册书屋'];
  const chapterThemes = ['童年的贝壳记忆', '学生时代的辣条记忆', '成年后的画室记忆', '树屋里的成长记忆', '海边露营的记忆', '写进相册的人生记忆'];
  // 建筑挂牌（3D 精灵贴图）和「走近建筑」面板共用这两条英文，保持同一处真源。
  const chapterNamesEn = ['Shell House', 'Spicy Strip House', 'Jiangnan Art Studio', 'Blossom Treehouse', 'Seaside Tent', 'Album House'];
  const chapterThemesEn = [
    'A childhood memory of shells', 'A school-days memory of spicy strips', 'A grown-up memory of the art studio',
    'A memory of growing up in the treehouse', 'A memory of camping by the sea', 'A life written into the album',
  ];
  // Per-asset fitting is intentionally explicit: generated objects have very
  // different authored proportions, but must not dominate or spill from the
  // reviewed landmark footprints.
  //
  // yaw: all six Tripo GLBs were generated from the same three-view sheet layout
  // and came out with their entrance facing the model's local +X. The group's
  // local +Z is the reviewed door/interaction direction, so every model needs
  // -π/2 to turn +X onto +Z (R_y(-π/2) maps +X to +Z). Measured, not guessed:
  // `node tools/orient-probe.mjs public/island-models/ch0N-*.glb` renders the
  // eight 45° compass cells, and all six buildings show their entrance dead-on
  // in the 270° cell. The earlier Math.PI value left the door on the -X side,
  // i.e. perpendicular to the interaction point.
  const buildingPresentation = [
    { scale: 0.92, width: 7.8, depth: 6.2, height: 5.5, yaw: -Math.PI / 2 },
    { scale: 0.96, width: 7, depth: 5.6, height: 6.8, yaw: -Math.PI / 2 },
    { scale: 0.94, width: 7.2, depth: 6.1, height: 6, yaw: -Math.PI / 2 },
    { scale: 0.92, width: 6.8, depth: 6.1, height: 8, yaw: -Math.PI / 2 },
    { scale: 0.94, width: 7.6, depth: 6.4, height: 5.2, yaw: -Math.PI / 2 },
    { scale: 0.92, width: 8.8, depth: 7, height: 8.8, yaw: -Math.PI / 2 },
  ];
  const updateAssetStatus = () => {
    const zhTail = `${forceColorPreview ? ' · 彩色美术预览' : ''}${assetsFailed ? ` · ${assetsFailed} 个失败` : ''}`;
    const enTail = `${forceColorPreview ? ' · colour art preview' : ''}${assetsFailed ? ` · ${assetsFailed} failed` : ''}`;
    assetStatus.innerHTML = bilingual(`3D 模型 ${assetsSettled}/${modelCount + 5} 已载入${zhTail}`, `${assetsSettled}/${modelCount + 5} 3D models loaded${enTail}`);
  };
  const districtMaterials: { id: number; material: THREE.MeshStandardMaterial; color: THREE.Color; gray: THREE.Color }[] = [];
  function districtMaterial(id: number, color: string, gray = '#a4adaa') {
    const material = mat(id === 1 || (chapterState(id) === 'completed' && options.justCompleted !== id) ? color : gray);
    districtMaterials.push({ id, material, color: new THREE.Color(color), gray: new THREE.Color(gray) });
    return material;
  }
  type Crossing = { x: number; z: number; yaw: number; surfaceAt: (z: number) => number };
  const bridgeLevels: Crossing[] = [];
  function walkableHeight(x: number, z: number) {
    let height = groundAt(x, z);
    for (const bridge of bridgeLevels) {
      const dx = x - bridge.x, dz = z - bridge.z;
      const localX = dx * Math.cos(bridge.yaw) - dz * Math.sin(bridge.yaw);
      const localZ = dx * Math.sin(bridge.yaw) + dz * Math.cos(bridge.yaw);
      if (Math.abs(localX) <= 1.325 && Math.abs(localZ) <= 2.8)
        height = Math.max(height, bridge.surfaceAt(localZ));
    }
    const dx = x - dockX, dz = z - dockZ;
    const pierZ = dx * Math.sin(dock.rotation.y) + dz * Math.cos(dock.rotation.y);
    if (Math.abs(dx * Math.cos(dock.rotation.y) - dz * Math.sin(dock.rotation.y)) <= 2.25
        && pierZ >= -1.8 && pierZ <= 6.4) height = Math.max(height, dock.position.y + 0.098);
    return height;
  }

  function footbridge(x: number, z: number, yaw: number) {
    const halfLength = 2.8;
    const sampleAt = (t: number) => terrainHeight(x + Math.sin(yaw) * t, z + Math.cos(yaw) * t);
    const nearY = sampleAt(-halfLength) + 0.07, farY = sampleAt(halfLength) + 0.07;
    const surfaceAt = (t: number) => {
      const u = (t / halfLength + 1) / 2;
      return THREE.MathUtils.lerp(nearY, farY, u) + 0.39 * 4 * u * (1 - u);
    };
    const group = new THREE.Group();
    group.name = 'CreekBridge';
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    islandRoot.add(group);
    bridgeLevels.push({ x, z, yaw, surfaceAt });
    const wood = mat('#805846'), plankLight = mat('#c69f7a'), plankWarm = mat('#b58c68'), rope = mat('#755240');
    const segments = 14;
    for (let i = 0; i < segments; i++) {
      const z0 = -halfLength + (i * halfLength * 2 / segments);
      const z1 = z0 + halfLength * 2 / segments;
      const y0 = surfaceAt(z0), y1 = surfaceAt(z1);
      const midZ = (z0 + z1) / 2;
      const midY = (y0 + y1) / 2 - 0.105;
      const span = Math.hypot(z1 - z0, y1 - y0);
      const segment = mesh(new THREE.BoxGeometry(2.65, 0.12, span), wood, group);
      segment.position.set(0, midY, midZ);
      // 让每段绕 x 轴倾斜，贴合两岸高差（桥面沿 z 走，旋转轴是组本地 x）
      segment.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
      const plank = mesh(new THREE.BoxGeometry(2.56, 0.055, span * 0.91), i % 2 ? plankLight : plankWarm, group);
      plank.position.set(0, midY + 0.08, midZ);
      plank.rotation.x = segment.rotation.x;
      plank.castShadow = plank.receiveShadow = false;
    }
    for (const side of [-1, 1]) {
      for (const end of [-1, 0, 1]) {
        const post = mesh(new THREE.CylinderGeometry(0.085, 0.113, 1.16, 8), rope, group);
        post.position.set(side * 1.22, surfaceAt(end * 2.55) + 0.4, end * 2.55);
        const cap = mesh(new THREE.SphereGeometry(0.135, 8, 5), plankLight, group);
        cap.position.copy(post.position);
        cap.position.y += 0.58;
        const support = mesh(new THREE.CylinderGeometry(0.12, 0.16, 3, 8), wood, group);
        support.position.set(side * 1.1, surfaceAt(end * 2.25) - 1.6, end * 2.25);
      }
      const railPath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.22, surfaceAt(-2.55) + 0.83, -2.55), new THREE.Vector3(side * 1.22, surfaceAt(-1.25) + 0.60, -1.25),
        new THREE.Vector3(side * 1.22, surfaceAt(0) + 0.56, 0), new THREE.Vector3(side * 1.22, surfaceAt(1.25) + 0.60, 1.25), new THREE.Vector3(side * 1.22, surfaceAt(2.55) + 0.83, 2.55),
      ]);
      const rail = mesh(new THREE.TubeGeometry(railPath, 24, 0.055, 6, false), rope, group);
      rail.castShadow = rail.receiveShadow = false;
    }
  }
  // Coordinates follow the supplied island plan from the overview camera:
  // shell at the near left, snack bag upper left, studio in the back center,
  // album at the far end, treehouse to the right, and tent at the near right.
  const sites = [
    { x: -14, z: 16, yaw: 0, width: 7.8, depth: 6.2, height: 5.5 },
    { x: -15, z: -10, yaw: 0, width: 7, depth: 5.6, height: 6.8 },
    { x: -2, z: -5, yaw: 0, width: 7.2, depth: 6.1, height: 6 },
    { x: 12, z: 1, yaw: -Math.PI / 4, width: 6.8, depth: 6.1, height: 8 },
    { x: 10, z: 16, yaw: 0, width: 7.6, depth: 6.4, height: 5.2 },
    { x: 13, z: -19, yaw: 0, width: 8.8, depth: 7, height: 8.8 },
  ];
  for (const bridge of bridges) footbridge(bridge.x, bridge.z, bridge.yaw);
  // A short pier and landing mark the island entrance in the foreground left.
  const dockX = -18.5, dockZ = 18.5;
  const dock = new THREE.Group(); dock.position.set(dockX, terrainHeight(dockX, dockZ), dockZ); dock.rotation.y = -0.48; islandRoot.add(dock);
  const dockDeck = mesh(new THREE.BoxGeometry(4.5, 0.08, 8.2), mat('#9a7353'), dock); dockDeck.position.set(0, 0.04, 2.3);
  for (let i = 0; i < 16; i++) {
    const plank = mesh(new THREE.BoxGeometry(4.46, 0.04, 0.48), mat(i % 2 ? '#b78e73' : '#cba989'), dock);
    plank.position.set(0, 0.09, -1.54 + i * 0.512);
  }
  const pierPostTop = 0.55, pierPostBottom = SEA_LEVEL - 0.4 - dock.position.y;
  const pierPostHeight = pierPostTop - pierPostBottom;
  for (const x of [-1.93, 1.93]) for (const z of [-0.8, 2.2, 5.2]) {
    const post = mesh(new THREE.CylinderGeometry(0.13, 0.17, pierPostHeight, 7), mat('#80664d'), dock);
    post.position.set(x, (pierPostTop + pierPostBottom) / 2, z);
  }
  function roofOn(parent: THREE.Group, width: number, depth: number, height: number, material: THREE.Material) {
    const roof = mesh(new THREE.CylinderGeometry(0, 1, 1, 4, 1), material, parent);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set((width + 1) / Math.SQRT2, 1.5, (depth + 1.3) / Math.SQRT2);
    roof.position.y = height + 0.72;
    const eave = mesh(new THREE.BoxGeometry(width + 0.7, 0.16, depth + 0.8), material, parent);
    eave.position.y = height;
    return roof;
  }
  const palette = ['#dcb995', '#91afb0', '#acb999', '#d4afa4', '#b5aac6', '#c5be96'];
  const labels: THREE.Sprite[] = [];
  const deferredBuildingLoads: (() => void)[] = [];
  for (let i = 0; i < modelPaths.length; i++) {
    const isCandidate = i >= 6;
    const buildingIndex = isCandidate ? 4 : i;
    const id = buildingIndex + 1;
    const site = sites[buildingIndex];
    const center = new THREE.Vector3(site.x, terrainHeight(site.x, site.z), site.z);
    const group = new THREE.Group(); group.position.copy(center); islandRoot.add(group);
    const grayUniform = { value: id === 1 || forceColorPreview || (chapterState(id) === 'completed' && options.justCompleted !== id) ? 0 : 1 };
    modelGrayUniforms.push({ id, uniform: grayUniform });
    if (!isCandidate) gltfLoader.load(islandAsset(`/island-models/cove/${gardenNames[i]}.glb`), garden => {
      if (signal.aborted) { disposeGltf(garden.scene); return; }
      garden.scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.castShadow = node.receiveShadow = true;
        landmarkPaint(node.material, id, grayUniform, true);
      });
      group.add(garden.scene);
      renderer.shadowMap.needsUpdate = true;
    });
    const height = site.height;
    const completed = chapterState(id) === 'completed';
    const materials = [districtMaterial(id, palette[i]), districtMaterial(id, '#586d68', '#81908d')];
    const walls = mesh(new THREE.BoxGeometry(site.width, height, site.depth), materials[0], group);
    walls.position.y = height / 2;
    const roof = roofOn(group, site.width, site.depth, height, materials[1]);
    const toCenter = new THREE.Vector3(Math.sin(site.yaw), 0, Math.cos(site.yaw));
    group.rotation.y = site.yaw;
    const door = mesh(new THREE.BoxGeometry(1.25, 2.25, 0.12), districtMaterial(id, '#765b47', '#667775'), group);
    door.position.set(0, 1.125, site.depth / 2 + 0.05);
    for (const x of [-1.6, 1.6]) {
      const window = mesh(new THREE.BoxGeometry(0.8, 1.2, 0.13), districtMaterial(id, '#efd5a0', '#c0c9c7'), group);
      window.position.set(x, height * 0.61, site.depth / 2 + 0.05);
    }
    // Keep the simple windows as ambient details around GLB assets, but hide the
    // blockout building once its generated replacement has loaded.
    for (const child of [...group.children]) if (child instanceof THREE.Mesh && child !== walls && child !== roof && child !== door) {
      child.userData.isBlockout = true;
    }
    walls.userData.isBlockout = true;
    roof.userData.isBlockout = true;
    door.userData.isBlockout = true;
    const loadBuilding = () => gltfLoader.load(modelPaths[i], gltf => {
      if (signal.aborted) { disposeGltf(gltf.scene); return; }
      const model = gltf.scene;
      const rawBounds = new THREE.Box3().setFromObject(model);
      const rawSize = rawBounds.getSize(new THREE.Vector3());
      const presentation = buildingPresentation[buildingIndex];
      const targetHeight = presentation.height * 1.1 * presentation.scale;
      const scale = targetHeight / Math.max(rawSize.y, 0.001);
      model.scale.setScalar(scale);
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      model.position.x -= (bounds.min.x + bounds.max.x) / 2;
      model.position.y -= bounds.min.y;
      model.position.z -= (bounds.min.z + bounds.max.z) / 2;
      model.rotation.y = presentation.yaw;
      model.updateMatrixWorld(true);
      const centeredBounds = new THREE.Box3().setFromObject(model);
      const actualSize = centeredBounds.getSize(new THREE.Vector3());
      const fitXZ = Math.min(presentation.width / Math.max(actualSize.x, 0.001), presentation.depth / Math.max(actualSize.z, 0.001), 1);
      const fittedHeight = targetHeight * fitXZ;
      model.scale.multiplyScalar(fitXZ);
      model.updateMatrixWorld(true);
      const fittedSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const normal = object.geometry.getAttribute('normal');
        let repairNormals = !normal || normal.count !== object.geometry.getAttribute('position').count;
        if (normal && !repairNormals) {
          for (let vertex = 0; vertex < normal.count; vertex++) {
            const nx = normal.getX(vertex), ny = normal.getY(vertex), nz = normal.getZ(vertex);
            if (!Number.isFinite(nx + ny + nz) || nx * nx + ny * ny + nz * nz < 1e-8) { repairNormals = true; break; }
          }
        }
        if (repairNormals) object.geometry.computeVertexNormals();
        const originals = Array.isArray(object.material) ? object.material : [object.material];
        const cloned = originals.map(original => {
          const material = original.clone();
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
          if (material instanceof THREE.MeshStandardMaterial) {
            landmarkPaint(material, id, grayUniform);
          }
          return material;
        });
        object.material = Array.isArray(object.material) ? cloned : cloned[0];
      });
      // presentation.yaw turns the authored entrance (+X) onto the group-local
      // +Z where the door blockout and its interaction point live.
      if (isCandidate) {
        model.traverse(object => { object.userData.ch05Candidate = true; });
        const tint = new THREE.Color('#e4d3b5');
        model.traverse(object => {
          if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) {
            object.material.color.copy(tint);
            object.material.roughness = 0.96;
            object.material.metalness = 0;
          }
        });
      }
      group.add(model);
      if (isCandidate) {
        const currentBounds = new THREE.Box3().setFromObject(model);
        const currentCenter = currentBounds.getCenter(new THREE.Vector3());
        const targetCenter = group.position.clone().add(new THREE.Vector3(0, 0, -4.2));
        model.position.x += targetCenter.x - currentCenter.x;
        model.position.z += targetCenter.z - currentCenter.z;
        model.position.y += targetCenter.y - currentBounds.min.y;
        model.updateMatrixWorld(true);
      }
      walls.visible = roof.visible = door.visible = false;
      group.children.filter(child => child.userData.isBlockout).forEach(child => { child.visible = false; });
      if (!isCandidate) collisionMeshes.push(model);
      scene.updateMatrixWorld(true);
      // Seat each landmark on its level terrace after applying the final model transform.
      const seatedBounds = new THREE.Box3().setFromObject(model);
      // 坐落在 footprint 下**最低**的那块地形上，不是最高的那块。
      // 取最高点时，下坡侧整个悬在空中：实测九点采样跨度 ch03 0.688 / ch04 0.608 /
      // ch05 0.614 世界单位（ch01 0.077、ch02 0.138 基本是平地，看不出来）。
      // 底座埋进坡里读作「房子坐在地上」，底座悬空读作 bug，所以取下限。
      // 采样点也放到真正的四角（原先乘 0.9，最小值取的其实是内缩后的最小），
      // 否则四角比采样点更低时还是会悬一点点。
      const halfSampleX = fittedSize.x / 2, halfSampleZ = fittedSize.z / 2;
      const footprintGround: number[] = [];
      for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
        footprintGround.push(terrainHeight(site.x + sx * halfSampleX / mapScaleX, site.z + sz * halfSampleZ));
      }
      const baseGround = Math.min(...footprintGround);
      model.position.y += baseGround - seatedBounds.min.y;
      model.updateMatrixWorld(true);
      const worldBounds = new THREE.Box3().setFromObject(model);
      renderer.shadowMap.needsUpdate = true;
      const materialSummary: string[] = [];
      model.traverse(object => {
        const mesh = object as unknown as { isMesh?: boolean; material?: THREE.Material | THREE.Material[] };
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const entry of list) materialSummary.push(`${entry.type}${(entry as THREE.MeshStandardMaterial).map ? '+map' : ''}`);
      });
      console.info(`[MemoryIsland] Loaded chapter ${id}${isCandidate ? ' candidate' : ''} Tripo model`, {
        rawSize: size.toArray(), fittedSize: fittedSize.toArray(), targetHeight: fittedHeight, scale, fitXZ,
        siteGround: Number(center.y.toFixed(3)),
        baseGround: Number(baseGround.toFixed(3)),
        worldMinY: Number(worldBounds.min.y.toFixed(3)),
        worldMaxY: Number(worldBounds.max.y.toFixed(3)),
        materialSummary,
        footprintGround: footprintGround.map(value => Number(value.toFixed(2))),
      });
      assetsSettled++; updateAssetStatus();
    }, undefined, error => { assetsSettled++; assetsFailed++; updateAssetStatus(); console.error(`[MemoryIsland] Could not load chapter ${id} model`, error); });
    if (i < 2) loadBuilding();
    else deferredBuildingLoads.push(loadBuilding);
    if (isCandidate) {
      group.visible = false;
      const candidateToggle = document.createElement('button');
      candidateToggle.type = 'button';
      candidateToggle.innerHTML = bilingual('CH05 候选', 'CH05 candidate');
      candidateToggle.style.cssText = 'position:fixed;left:28px;top:205px;z-index:2;pointer-events:auto;display:none';
      if (chapterFiveCandidate) {
        get('.hud').append(candidateToggle);
        candidateToggle.addEventListener('click', () => { group.visible = !group.visible; candidateToggle.innerHTML = group.visible ? bilingual('隐藏候选', 'Hide candidate') : bilingual('显示候选', 'Show candidate'); }, { signal });
        const previewCandidate = new URLSearchParams(window.location.search).get('ch05Show') === '1';
        group.visible = previewCandidate;
        candidateToggle.innerHTML = previewCandidate ? bilingual('隐藏候选', 'Hide candidate') : bilingual('显示候选', 'Show candidate');
        candidateToggle.style.display = 'block';
      }
    }
    const doorLocal = center.clone().addScaledVector(toCenter, site.depth / 2 + (site.yaw ? 2.05 : 1.5));
    const doorPosition = new THREE.Vector3(doorLocal.x * mapScaleX, walkableHeight(doorLocal.x, doorLocal.z), doorLocal.z);
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(walls).expandByScalar(0.42);
    obstacles.push(box);
    buildings.push({ id, door: doorPosition, box, materials, colors: [new THREE.Color(palette[i]), new THREE.Color('#677f75')] });
    collisionMeshes.push(walls, roof);
    // 挂牌做成双语：中文名 + 英文名 + 中文状态 + 英文状态，四行。
    // 画布从 640×160 加高到 640×240 —— **只加高、不加宽**，因为文字在 3D 里的
    // 实际高度 = 字号 × (精灵宽 / 画布宽)，只跟画布宽有关；宽度不变，四行字的
    // 大小就和原来两行完全一致，不需要重新调字号。
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f4f6edde'; ctx.beginPath(); ctx.roundRect(0, 0, 640, 240, 35); ctx.fill();
    ctx.textAlign = 'center'; ctx.fillStyle = '#2f4b43'; ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`${String(id).padStart(2, '0')}  ${chapterNames[i]}`, 320, 58);
    ctx.font = '26px Georgia, serif';
    ctx.fillText(chapterNamesEn[i], 320, 96);
    ctx.font = '27px sans-serif';
    ctx.fillText(completed ? '记忆已点亮' : chapterState(id) === 'available' ? chapterThemes[i] : '等待前一段记忆', 320, 154);
    ctx.font = '22px Georgia, serif';
    ctx.fillText(completed ? 'Memory restored' : chapterState(id) === 'available' ? chapterThemesEn[i] : 'Waiting for the previous memory', 320, 196);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    if (!isCandidate) {
      // 精灵高宽比必须跟着画布走（640:240），否则四行字会被压扁。
      label.position.copy(center).add(new THREE.Vector3(0, height + 2.8, 0)); label.scale.set(6.4 / mapScaleX, 2.4, 1); islandRoot.add(label); labels.push(label);
    }
  }
  // Keep the first view responsive: shell house, snack shop and the player
  // start downloading first. The remaining landmarks begin after the browser
  // has had a short window to establish the initial scene.
  window.setTimeout(() => {
    deferredBuildingLoads.forEach((load, index) => window.setTimeout(load, index * 180));
  }, 900);
  // Scenery is now placed by the clipping-aware planner instead of hand-tuned
  // loops. Every candidate point goes through `canPlace`; a rejected point is
  // dropped (never nudged), which is what keeps the "no clipping" rule true by
  // construction rather than by eyeballing screenshots.
  // `walkwayPaths` holds island-local coordinates, but the planner compares in
  // world space (worldX = x * mapScaleX), so convert once here.
  const walkwaysInWorld = [...walkwayPaths, ...streamPaths].map(path => path.map(([x, z]) => [x * mapScaleX, z] as [number, number]));
  const scatterFootprints = obstacles.map(box => ({
    minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z,
  }));
  const scatterKeepClear = buildings.map(building => ({
    x: building.door.x, z: building.door.z, radius: 1.8, label: `${chapterNames[building.id - 1]}门前`,
  }));
  scatterKeepClear.push({ x: dockX * mapScaleX, z: dockZ, radius: 3.7, label: '码头' });
  scatterKeepClear.push({ x: 0, z: 6, radius: 2.25, label: '登岛镜头' });
  const scatterContext: ScatterContext = {
    footprints: scatterFootprints,
    keepClear: scatterKeepClear,
    walkwayPaths: walkwaysInWorld,
  };
  /** ScatterItem → clipping 的 Placement，两处判定共用同一个形状。 */
  const toPlacements = (items: { id: string; x: number; z: number; radius: number; groundY: number }[]) =>
    items.map(item => ({ id: item.id, x: item.x, z: item.z, radius: item.radius, baseY: item.groundY, groundY: item.groundY }));

  const placedPlacements: Placement[] = [
    ...obstacles.map((box, index) => ({
      id: `obstacle#${index}`,
      x: (box.min.x + box.max.x) / 2,
      z: (box.min.z + box.max.z) / 2,
      // 建筑占地盒当大半径的占位圆：盒的半对角 ≥ 半宽，所以更保守
      radius: Math.max((box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2),
      baseY: 0,
      groundY: 0,
    })),
  ];
  const player = new THREE.Group(); scene.add(player);
  player.position.set(0, characterGroundHeight(0, 3, walkableHeight), 3);
  // 接触影子（blob shadow）。为什么需要这张贴图：
  //  · 主光仰角只有 16.5°（HDR 烤进去的太阳就贴地平线），2.05 高的角色投影落点在
  //    2.05/tan(16.5°) ≈ 6.9 个世界单位之外，实测落点 (6.50, 5.35)，任何第三人称取景都框不到；
  //  · 更硬的一条：实测把太阳抬到 60° 后，角色可见/隐藏两帧的地面像素完全一致——角色
  //    根本没有被写进阴影贴图（castShadow=true 已设、材质非透明、无 customDepthMaterial、
  //    SkinnedMesh 正常；根因未定，且软件渲染下的结论不能直接外推到真机）。
  // 所以「脚下没有接触感」不能靠解析光解决。blob 与光源、GPU、蒙皮深度都无关。
  // 调试用：可以按名字在场景里找到它（探针靠这个定位）。
  // 用着色器算径向衰减，不用 CanvasTexture：早先用 2D canvas 径向渐变做贴图时，
  // 同位置同尺寸的不透明版本能正常画出（洋红实验），带 alpha 的贴图版本却整片看不到，
  // 与其排贴图/alpha 的链路，不如算在片元里，结果确定。
  const blobShadow = new THREE.Mesh(
    // 几何体自己先铺到 XZ 面，这样后面用 quaternion 贴坡就只需对齐一个法线
    new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uOpacity: { value: 0.5 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision mediump float;
        varying vec2 vUv;
        uniform float uOpacity;
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          // 必须写 1.0 - smoothstep(小, 大, d)：GLSL 的 smoothstep 在 edge0 > edge1 时是
          // 未定义行为，早先写成 smoothstep(1.0, 0.1, d) 在真机上整片透明（洋红实验里
          // 不透明版本画得出来、带 alpha 的版本看不见，就是这个）。
          float a = (1.0 - smoothstep(0.15, 1.0, d)) * uOpacity;
          gl_FragColor = vec4(0.10, 0.13, 0.11, a);
        }`,
    }),
  );
  blobShadow.renderOrder = 2;
  blobShadow.name = 'contactShadow';
  blobShadow.visible = false;
  scene.add(blobShadow);
  const blockoutPlayer = new THREE.Group(); player.add(blockoutPlayer);
  const body = mesh(new THREE.CapsuleGeometry(0.29, 0.6, 5, 10), mat('#385b60'), blockoutPlayer); body.position.y = 1;
  const head = mesh(new THREE.SphereGeometry(0.23, 16, 12), mat('#e6ceb0'), blockoutPlayer); head.position.y = 1.73;
  const hair = mesh(new THREE.SphereGeometry(0.235, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.53), mat('#434c48'), blockoutPlayer); hair.position.y = 1.79;
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const leg = mesh(new THREE.CapsuleGeometry(0.11, 0.44, 4, 8), mat('#4e5754'), blockoutPlayer);
    leg.position.set(side * 0.16, 0.35, 0); legs.push(leg);
    const arm = mesh(new THREE.CapsuleGeometry(0.09, 0.46, 4, 8), mat('#75958b'), blockoutPlayer);
    arm.position.set(side * 0.4, 1.04, 0);
  }
  // Use the authored trees and flowers throughout, with one instanced draw per primitive.
  const propAssets = [
    { file: 'blossom', targetHeight: 3.6, radius: 1.65, count: 8 },
    { file: 'palm', targetHeight: 3.7, radius: 1.55, count: 7 },
    { file: 'broadleaf', targetHeight: 4.1, radius: 1.65, count: 33 },
    { file: 'rock-outcrop', targetHeight: 1.9, radius: 1.25, count: 8 },
    { file: 'rock', targetHeight: 1.15, radius: 1.1, count: 8 },
    { file: 'bush', targetHeight: 1.15, radius: 0.85, count: 48 },
    { file: 'flower-clump', targetHeight: 0.82, radius: 0.63, count: 68 },
  ];
  const propSpots = propAssets.flatMap((asset, index) => {
    const spots = planScatter({
      kind: 'prop', idPrefix: asset.file, seed: 20261008 + index * 7, count: asset.count,
      radius: asset.radius, targetHeight: asset.targetHeight, modelHeight: 1,
      context: scatterContext, placed: placedPlacements,
      rules: { shoreMargin: 2.6, maxRadius: 30, pathMargin: Math.max(1.8, 1.32 + asset.radius) },
    });
    placedPlacements.push(...toPlacements(spots));
    return spots;
  });
  const issues = checkScatter(propSpots, scatterContext);
  if (issues.length) console.error('[MemoryIsland] 散布穿模审计未通过', issues);
  for (const asset of propAssets) {
    const spots = propSpots.filter(spot => spot.id.startsWith(asset.file + '#'));
    if (!spots.length) continue;
    const folder = ['blossom','broadleaf','bush'].includes(asset.file) ? 'cove' : 'props';
    gltfLoader.load(islandAsset(`/island-models/${folder}/${asset.file}.glb`), gltf => {
      if (signal.aborted) { disposeGltf(gltf.scene); return; }
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const height = Math.max(bounds.max.y - bounds.min.y, 0.001);
      const origin = new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z);
      gltf.scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const copies = new THREE.InstancedMesh(node.geometry, node.material, spots.length);
        copies.name = asset.file;
        copies.castShadow = copies.receiveShadow = true;
        const pose = new THREE.Object3D();
        spots.forEach((spot, i) => {
          pose.position.set(spot.x, spot.groundY - 0.055, spot.z);
          pose.rotation.y = spot.yaw;
          pose.scale.setScalar(spot.scale * (0.88 + 0.12 * Math.sin(i * 2.4)) / height);
          pose.updateMatrix();
          copies.setMatrixAt(i, pose.matrix.multiply(origin).multiply(node.matrixWorld));
        });
        scene.add(copies);
        renderer.shadowMap.needsUpdate = true;
      });
    }, undefined, error => console.error('[MemoryIsland] Could not load', asset.file, error));
  }

  const characterAnimationPaths = {
    idle: islandAsset('/island-models/character-han-meimei-reviewed-idle.glb'),
    walk: islandAsset('/island-models/character-han-meimei-reviewed-walk.glb'),
    run: islandAsset('/island-models/character-han-meimei-reviewed-run.glb'),
    jump: islandAsset('/island-models/character-han-meimei-reviewed-jump.glb'),
  } as const;
  type CharacterMotion = keyof typeof characterAnimationPaths;
  const characterActions = new Map<CharacterMotion, THREE.AnimationAction>();
  const pendingCharacterClips = new Map<CharacterMotion, THREE.AnimationClip>();
  let characterMixer: THREE.AnimationMixer | undefined;
  const soleAnchors: THREE.Object3D[] = [];
  const soleVertices: { mesh: THREE.SkinnedMesh; indices: number[] }[] = [];
  const solePosition = new THREE.Vector3();
  let activeCharacterAction: THREE.AnimationAction | undefined;
  let characterMotion: CharacterMotion = 'idle';
  let jumpPlaying = false;
  let jumpUntil = 0;
  function setCharacterMotion(next: CharacterMotion) {
    characterMotion = next;
    if (jumpPlaying) return;
    const action = characterActions.get(next);
    if (!action || action === activeCharacterAction) return;
    action.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.18).play();
    activeCharacterAction?.fadeOut(0.18);
    activeCharacterAction = action;
  }
  function registerCharacterClip(name: CharacterMotion, clip: THREE.AnimationClip) {
    if (!characterMixer) { pendingCharacterClips.set(name, clip); return; }
    const action = characterMixer.clipAction(clip);
    characterActions.set(name, action);
    if (name === characterMotion) setCharacterMotion(characterMotion);
  }
  gltfLoader.load(islandAsset('/island-models/character-han-meimei-reviewed.glb'), gltf => {
    if (signal.aborted) { disposeGltf(gltf.scene); return; }
    const model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    // Scale by authored height only: using width/depth as competing denominators
    // shrinks unusually slender poses and made the feet look detached from terrain.
    model.scale.setScalar(2.05 / Math.max(size.y, size.x * 0.9, size.z * 0.9, 0.001));
    model.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(model);
    // Align the model's actual lowest vertex to the player's ground anchor. The
    // source GLB may have a non-zero origin and the animated rig can bob above it.
    model.position.set(-(scaledBounds.min.x + scaledBounds.max.x) / 2, -scaledBounds.min.y, -(scaledBounds.min.z + scaledBounds.max.z) / 2);
    model.rotation.y = 0;
    // Reviewed Blender export faces +Z, matching the player movement axis.
    // Preserve this bind-pose offset. Animation clips may animate root nodes, so
    // per-frame corrections must be measured against the original ground anchor.
    model.updateMatrixWorld(true);
    const groundedBounds = new THREE.Box3().setFromObject(model);
    const modelGroundOffset = -groundedBounds.min.y;
    model.position.y += modelGroundOffset;
    model.userData.groundOffset = model.position.y;
    model.updateMatrixWorld(true);
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = false;
        object.receiveShadow = true;
      }
    });
    model.userData.isHanMeimeiModel = true;
    player.add(model);
    model.updateWorldMatrix(true, true);
    const soleY = new THREE.Box3().setFromObject(model).min.y;
    model.traverse(object => {
      if (!(object instanceof THREE.SkinnedMesh)) return;
      object.skeleton.update();
      // Sample the actual sole surface, including the toe/heel edges, rather
      // than assuming that a point beneath a bone matches the skinned foot.
      const cells = new Map<string, { index: number; y: number }>();
      const position = object.geometry.getAttribute('position');
      for (let index = 0; index < position.count; index++) {
        object.getVertexPosition(index, solePosition).applyMatrix4(object.matrixWorld);
        if (solePosition.y > soleY + 0.14) continue;
        const key = `${Math.floor(solePosition.x / 0.025)},${Math.floor(solePosition.z / 0.025)}`;
        const old = cells.get(key);
        if (!old || solePosition.y < old.y) cells.set(key, { index, y: solePosition.y });
      }
      soleVertices.push({ mesh: object, indices: [...cells.values()].map(cell => cell.index) });
    });
    model.traverse(object => {
      if (!(object instanceof THREE.Bone) || !/^(foot|toe)[._]?[LR]$/.test(object.name)) return;
      const point = object.getWorldPosition(new THREE.Vector3());
      point.y = soleY;
      const anchor = new THREE.Object3D();
      anchor.position.copy(object.worldToLocal(point));
      object.add(anchor);
      soleAnchors.push(anchor);
    });
    characterMixer = new THREE.AnimationMixer(model);
    pendingCharacterClips.forEach((clip, name) => registerCharacterClip(name, clip));
    setCharacterMotion(characterMotion);
    blockoutPlayer.visible = false;
    renderer.shadowMap.needsUpdate = true;
    console.info('[MemoryIsland] Loaded reviewed Han Meimei rig', { size: size.toArray(), soleAnchors: soleAnchors.length });
    assetsSettled++; updateAssetStatus();
  }, undefined, error => { assetsSettled++; assetsFailed++; updateAssetStatus(); console.error('[MemoryIsland] Could not load Han Meimei character model', error); });
  for (const name of ['idle', 'walk', 'run', 'jump'] as const) {
    gltfLoader.load(characterAnimationPaths[name], gltf => {
      if (signal.aborted) { disposeGltf(gltf.scene); return; }
      const clip = gltf.animations.find(animation => animation.name.toLowerCase() === name) ?? gltf.animations[0];
      if (clip) registerCharacterClip(name, clip);
      else { assetsFailed++; console.error(`[MemoryIsland] Missing ${name} animation clip`); }
      disposeGltf(gltf.scene);
      assetsSettled++; updateAssetStatus();
    }, undefined, error => { assetsSettled++; assetsFailed++; updateAssetStatus(); console.error(`[MemoryIsland] Could not load ${name} animation`, error); });
  }
  let mode: 'overview' | 'explore' = 'overview';
  // Temporary review hook: ?focusChapter=N frames one landmark so each Tripo
  // asset can be inspected up close instead of judged from the whole-island view.
  const focusChapter = Number(new URLSearchParams(window.location.search).get('focusChapter'));
  // ?focusFrom=door makes the landmark review shot look like a player walking up to the
  // door: camera sits on the site's outward door direction, at eye height above the
  // terrain there, looking back at the facade. ?focusDist=N sets that distance.
  const focusFromDoor = new URLSearchParams(window.location.search).get('focusFrom') === 'door';
  const focusDistance = Number(new URLSearchParams(window.location.search).get('focusDist')) || 6.5;
  let yaw = 0, pitch = 0.24;
  let cameraDistance = 5.6;
  let nearby: Building | undefined;
  let toastUntil = 0;
  let elapsed = 0;
  const overviewPosition = camera.position.clone();
  const overviewTarget = controls.target.clone();
  let overviewFramed = false;
  const keys = new Set<string>();
  const ray = new THREE.Raycaster();
  const focus = new THREE.Vector3();
  const followFocus = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const direction = new THREE.Vector3();
  // message 是双语 HTML（调用方一律传 bilingual(...)），所以这里用 innerHTML。
  function notify(message: string) { toast.innerHTML = message; toast.hidden = false; toastUntil = elapsed + 4; }
  for (const chapter of [1, 2, 3]) {
    const state = chapterState(chapter);
    const button = document.createElement('button');
    button.className = 'chapter-entry';
    button.disabled = state === 'locked';
    const title = chapter === 1 ? '童年冒险' : chapter === 2 ? '学生时代 · 骑楼街逃课' : '第三关 · 办公室逃逸（灰盒）';
    const titleEn = chapter === 1 ? 'Childhood Adventure' : chapter === 2 ? 'School Days · Skipping Class on Qilou Street' : 'Chapter Three · Office Escape (Greybox)';
    const stateCopy = state === 'locked'
      ? '完成上一段记忆后解锁'
      : state === 'completed'
        ? '记忆已点亮 · 可以再次进入'
        : chapter === 2
          ? '第二关已解锁 · 点击进入'
          : chapter === 3
            ? '第三关灰盒已开放 · 点击试玩'
            : '第一关已解锁 · 点击进入';
    const stateCopyEn = state === 'locked'
      ? 'Unlocks after the previous memory'
      : state === 'completed'
        ? 'Memory restored · you can enter again'
        : chapter === 2
          ? 'Chapter Two unlocked · click to enter'
          : chapter === 3
            ? 'Chapter Three greybox · click to play'
            : 'Chapter One unlocked · click to enter';
    button.innerHTML = `<span>${String(chapter).padStart(2, '0')}</span><span><b>${title}${bilingual('', titleEn)}</b><small>${stateCopy}${bilingual('', stateCopyEn)}</small></span>`;
    button.addEventListener('click', () => {
      options.onChapter(chapter);
    }, { signal });
    chapterList.append(button);
  }
  function setMode(next: typeof mode) {    keys.clear();
    (document.activeElement as HTMLElement | null)?.blur();
    if (next === 'explore') {
      overviewPosition.copy(camera.position); overviewTarget.copy(controls.target);
      controls.enabled = false;
    } else {
      camera.position.copy(overviewPosition); controls.target.copy(overviewTarget); controls.enabled = true; controls.update();
    }
    mode = next; nearby = undefined; nearbyPanel.hidden = true;
    chapterPicker.hidden = mode !== 'overview';
    get('[data-mode]').innerHTML = mode === 'overview' ? bilingual('岛屿总览', 'Island Overview') : bilingual('第三人称探索', 'Third-Person Explore');
    instruction.innerHTML = mode === 'overview'
      ? bilingual('拖动画面旋转 · 滚轮缩放。进入岛屿后，在建筑之间走走。', 'Drag to rotate · scroll to zoom. Once inside, walk between the buildings.')
      : bilingual('W A S D 移动 · 空格跳跃 · 按住鼠标拖动转视角 · Shift 奔跑 · E 进入建筑', 'W A S D to move · Space to jump · hold and drag to look around · Shift to run · E to enter');
    switchButton.innerHTML = mode === 'overview' ? bilingual('进入岛屿', 'Enter the Island') : bilingual('查看岛屿', 'View the Island');
    for (const label of labels) label.visible = mode === 'overview';
    if (mode === 'explore') updateCamera(1);
  }
  function interact() {
    if (mode !== 'explore' || !nearby) return;
    if (chapterState(nearby.id) === 'locked') { notify(bilingual('先找回前一段记忆，再来这里。', 'Find the previous memory first, then come back here.')); return; }
    if (nearby.id <= 3) options.onChapter(nearby.id);
    else notify(bilingual(`第 ${nearby.id} 关入口已预留，冒险与房间内容尚未制作。`, `The entrance to Chapter ${nearby.id} is reserved; its adventure and rooms are not built yet.`));
  }
  get('[data-home]').addEventListener('click', options.onHome, { signal });
  switchButton.addEventListener('click', () => setMode(mode === 'overview' ? 'explore' : 'overview'), { signal });
  interactButton.addEventListener('click', interact, { signal });
  window.addEventListener('keydown', event => {
    if (mode !== 'explore' || (event.target instanceof HTMLElement && event.target.closest('button,input,textarea'))) return;
    if (['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','KeyE','Space'].includes(event.code)) { event.preventDefault(); keys.add(event.code); }
    if (event.code === 'Space' && !event.repeat) {
      const jump = characterActions.get('jump');
      if (jump && characterMixer && !jumpPlaying) {
        jumpPlaying = true;
        jumpUntil = elapsed + jump.getClip().duration;
        activeCharacterAction?.fadeOut(0.12);
        jump.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.12).play();
        jump.clampWhenFinished = true;
        activeCharacterAction = jump;
      }
    }
    if (event.code === 'KeyE' && !event.repeat) interact();
  }, { signal });
  window.addEventListener('keyup', event => keys.delete(event.code), { signal });
  window.addEventListener('blur', () => keys.clear(), { signal });
  let dragging: number | undefined;
  let lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('pointerdown', event => {
    if (mode !== 'explore' || event.button !== 0) return;
    dragging = event.pointerId; lastX = event.clientX; lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { signal });
  renderer.domElement.addEventListener('pointermove', event => {
    if (mode !== 'explore' || dragging !== event.pointerId) return;
    const deltaX = event.clientX - lastX, deltaY = event.clientY - lastY;
    yaw -= deltaX * 0.005;
    pitch = THREE.MathUtils.clamp(pitch + deltaY * 0.004, -0.08, 0.8);
    lastX = event.clientX; lastY = event.clientY;
  }, { signal });
  renderer.domElement.addEventListener('lostpointercapture', () => { dragging = undefined; }, { signal });
  renderer.domElement.addEventListener('pointerup', () => { dragging = undefined; }, { signal });
  const { allowed, move } = islandMovement(sites, propSpots);
  function updateCamera(blend: number) {
    focus.copy(player.position).add(new THREE.Vector3(0, 1.55, 0));
    desired.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(cameraDistance).add(focus);
    direction.copy(desired).sub(focus).normalize(); ray.set(focus, direction); ray.far = cameraDistance;
    const hit = ray.intersectObjects(collisionMeshes, true)[0];
    if (hit) desired.copy(focus).addScaledVector(direction, Math.max(0.45, hit.distance - 0.55));
    desired.y = Math.max(desired.y, 0.35);
    camera.position.lerp(desired, blend);
    followFocus.lerp(focus, blend);
    camera.lookAt(followFocus);
  }
  renderer.domElement.addEventListener('wheel', event => {
    if (mode !== 'overview') return;
    event.preventDefault();
    overviewZoomScale = THREE.MathUtils.clamp(overviewZoomScale * Math.exp(event.deltaY * 0.001), 0.65, 2.4);
    const portraitScale = camera.aspect < 1.15 ? 1 + 1.36 * (1 - camera.aspect) : 1;
    camera.position.copy(controls.target).addScaledVector(overviewDirection, overviewDistance * portraitScale * overviewZoomScale);
    controls.update();
    overviewPosition.copy(camera.position); overviewTarget.copy(controls.target);
  }, { signal, passive: false });
  get('[data-progress]').innerHTML = bilingual(
    `${completedChapters().length} / 6 段记忆已点亮 · 灰色建筑等待找回`,
    `${completedChapters().length} / 6 memories restored · grey buildings still waiting`,
  );
  setMode('overview');
  if (options.justCompleted) {
    if (options.completionSaved === false) {
      notify(bilingual(
        `第 ${options.justCompleted} 段记忆已点亮，但浏览器无法保存；刷新后可能需要重新完成。`,
        `Memory ${options.justCompleted} is restored, but this browser could not save it; you may need to do it again after a refresh.`,
      ));
    } else {
      notify(options.justCompleted === 1
        ? bilingual('第一段记忆回来了。童年的街区正在恢复颜色。', 'The first memory is back. The childhood district is regaining its colour.')
        : bilingual(`第 ${options.justCompleted} 段记忆回来了。新的街区正在恢复颜色。`, `Memory ${options.justCompleted} is back. A new district is regaining its colour.`));
    }
  }
  const resize = () => {
    const { width, height } = root.getBoundingClientRect();
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix(); renderer.setSize(width, height);
    if (!overviewFramed) {
      const portraitScale = camera.aspect < 1.15 ? 1 + 1.36 * (1 - camera.aspect) : 1;
      controls.target.set(0, 3, -2);
      camera.position.copy(controls.target).addScaledVector(overviewDirection, overviewDistance * portraitScale * overviewZoomScale);
      if (Number.isInteger(focusChapter) && focusChapter >= 1 && focusChapter <= 6) {
        const site = sites[focusChapter - 1];
        controls.target.set(site.x * mapScaleX, site.height * 0.45, site.z);
        if (focusFromDoor) {
          const outwardX = Math.sin(site.yaw), outwardZ = Math.cos(site.yaw);
          const away = site.depth / 2 + 1.5 + focusDistance;
          const doorX = site.x + outwardX * away, doorZ = site.z + outwardZ * away;
          camera.position.set(
            doorX * mapScaleX,
            terrainHeight(doorX, doorZ) + site.height * 0.42,
            doorZ,
          );
        } else {
          camera.position.copy(controls.target).add(new THREE.Vector3(9, 7.5, 11));
        }
        controls.update();
      }
      controls.update();
      overviewPosition.copy(camera.position); overviewTarget.copy(controls.target);
      overviewFramed = true;
    }
  };
  // Review hook: ?debugView=1 exposes the scene/camera so probes can place a custom
  // camera (e.g. a low angle along the shoreline) without the UI fighting it.
  // Off by default so nothing else in the shipped scene depends on it.
  if (new URLSearchParams(window.location.search).get('debugView') === '1') {
    (window as unknown as { __islandView?: unknown }).__islandView = {
      scene, camera, renderer, controls, allowed, walkableHeight, buildings, player, bridgeLevels, propSpots,
    };
  }
  window.addEventListener('resize', resize, { signal }); resize();
  let frame = 0, last = performance.now(), disposed = false;
  function tick(now: number) {
    if (disposed) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now; elapsed += dt;
    characterMixer?.update(dt);
    if (jumpPlaying && elapsed >= jumpUntil) {
      jumpPlaying = false;
      setCharacterMotion(characterMotion);
    }
    atmosphereUniforms.uTime.value = elapsed;
    oceanUniforms.uTime.value = elapsed;
    if (mode === 'overview') controls.update();
    else {
      let x = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
      let z = Number(keys.has('KeyS')) - Number(keys.has('KeyW'));
      const length = Math.hypot(x, z);
      const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
      setCharacterMotion(length ? running ? 'run' : 'walk' : 'idle');
      if (length) {
        x /= length; z /= length;
        const dx = x * Math.cos(yaw) + z * Math.sin(yaw), dz = -x * Math.sin(yaw) + z * Math.cos(yaw);
        const step = dt * (running ? 5.5 : 3.2);
        move(player.position, dx * step, dz * step);
        player.position.y = characterGroundHeight(player.position.x / mapScaleX, player.position.z, walkableHeight);
        player.rotation.y = Math.atan2(dx / mapScaleX, dz);
      }
      legs.forEach((leg, index) => { leg.rotation.x = length ? Math.sin(elapsed * 11 + index * Math.PI) * 0.5 : 0; });
      // Dampen both camera position and aim so the third-person view trails the player smoothly.
      cameraDistance = Math.min(9.5, cameraDistance + dt * 0.65);
      updateCamera(1 - Math.exp(-5 * dt));
      nearby = buildings.find(b => b.door.distanceTo(player.position) < 2.8);
      nearbyPanel.hidden = !nearby;
      if (nearby) {
        const state = chapterState(nearby.id);
        const name = chapterNames[nearby.id - 1];
        nearbyPanel.querySelector('p')!.innerHTML = bilingual(
          `${name} · ${state === 'completed' ? '记忆已点亮' : state === 'available' ? '新的记忆在等你' : '尚未解锁'}`,
          `${chapterNamesEn[nearby.id - 1]} · ${state === 'completed' ? 'Memory restored' : state === 'available' ? 'A new memory is waiting' : 'Not unlocked yet'}`,
        );
        const oldDetail = nearbyPanel.querySelector('small');
        if (oldDetail) oldDetail.remove();
        const detail = document.createElement('small');
        detail.innerHTML = bilingual(chapterThemes[nearby.id - 1], chapterThemesEn[nearby.id - 1]);
        nearbyPanel.querySelector('p')!.after(detail);
        interactButton.innerHTML = state === 'locked'
          ? bilingual('查看解锁条件', 'See unlock requirements')
          : nearby.id === 1
            ? bilingual('E · 进入童年冒险', 'E · Enter the childhood adventure')
            : nearby.id === 2
              ? bilingual('E · 进入学生时代冒险', 'E · Enter the school-days adventure')
              : nearby.id === 3
                ? bilingual('E · 进入办公室灰盒', 'E · Enter the office greybox')
                : bilingual('E · 查看下一段旅程', 'E · See the next journey');
      }
    }
    if (characterMixer) {
      // Imported clips can animate the rig root vertically. Restore its bind-pose
      // ground offset after each mixer tick so feet remain planted on the terrain.
      const model = player.children.find(child => child.userData.isHanMeimeiModel);
      if (model) {
        player.updateMatrixWorld(true);
        model.position.y = Number(model.userData.groundOffset ?? 0);
        model.updateMatrixWorld(true);
        const terrainY = characterGroundHeight(player.position.x / mapScaleX, player.position.z, walkableHeight);
        let correction = -Infinity;
        for (const anchor of soleAnchors) {
          anchor.getWorldPosition(solePosition);
          const x = solePosition.x / mapScaleX;
          const floor = walkableHeight(x, solePosition.z);
          correction = Math.max(correction, floor + 0.012 - solePosition.y);
        }
        for (const sample of soleVertices) {
          sample.mesh.skeleton.update();
          for (const index of sample.indices) {
            sample.mesh.getVertexPosition(index, solePosition).applyMatrix4(sample.mesh.matrixWorld);
            const x = solePosition.x / mapScaleX;
            const floor = walkableHeight(x, solePosition.z);
            correction = Math.max(correction, floor + 0.025 - solePosition.y);
          }
        }
        if (Number.isFinite(correction)) model.position.y += correction;
        // 接触影子跟着脚走，并按脚下坡度贴住地面：采样前后左右各 0.6 个单位算法线，
        // 否则平铺的贴图在上坡侧会扎进地形、下坡侧悬空。
        const slopeX = THREE.MathUtils.clamp((walkableHeight((player.position.x + 0.6) / mapScaleX, player.position.z)
          - walkableHeight((player.position.x - 0.6) / mapScaleX, player.position.z)) / 1.2, -0.35, 0.35);
        const slopeZ = THREE.MathUtils.clamp((walkableHeight(player.position.x / mapScaleX, player.position.z + 0.6)
          - walkableHeight(player.position.x / mapScaleX, player.position.z - 0.6)) / 1.2, -0.35, 0.35);
        blobShadow.quaternion.setFromUnitVectors(UP_AXIS, new THREE.Vector3(-slopeX, 1, -slopeZ).normalize());
        blobShadow.position.set(player.position.x, terrainY + 0.04, player.position.z);
        blobShadow.visible = mode !== 'overview';
      }
    }
    if (elapsed < 4) districtMaterials.filter(entry => entry.id === options.justCompleted).forEach(entry => entry.material.color.lerpColors(entry.gray, entry.color, Math.min(elapsed / 2.5, 1)));
    modelGrayUniforms.forEach(({ id, uniform }) => {
      const target = id === 1 || forceColorPreview || chapterState(id) === 'completed' ? 0 : 1;
      uniform.value = id === options.justCompleted && elapsed < 4 ? 1 - Math.min(elapsed / 2.5, 1) : target;
    });
    if (elapsed > toastUntil) toast.hidden = true;
    renderer.render(scene, camera); frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => {
    disposed = true; cancelAnimationFrame(frame); abort.abort(); controls.dispose(); keys.clear(); characterMixer?.stopAllAction();
    environmentTarget?.dispose();
    shoreline.dispose();
    scene.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    scene.traverse(object => {
      if (object instanceof THREE.Mesh) { geometries.add(object.geometry); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => materials.add(m)); }
      if (object instanceof THREE.Sprite) materials.add(object.material);
    });
    geometries.forEach(g => g.dispose());
    materials.forEach(m => { if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose(); m.dispose(); });
    renderer.dispose(); renderer.forceContextLoss(); root.remove();
  };
}

function disposeGltf(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}
