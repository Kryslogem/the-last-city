import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { U } from './materials.js';
import { buildSky } from './sky.js';
import { buildCity } from './city.js';
import { buildWall, buildOutside } from './outside.js';
import { rng } from './util.js';
import { createBattle } from './battle.js';
import { buildWallInner } from './wallInner.js';
import { Sound } from './audio.js';

const R = 640, H = 70;
U.uR.value = R; U.uH.value = H;

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // shadows are cached and refreshed on demand (see perf below)
renderer.shadowMap.needsUpdate = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.0003);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 1, 14000);
camera.position.set(950, 420, 1350);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 90, 0);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 8; controls.maxDistance = 5000;

// ---------------- world ----------------
const { sky, uniforms: skyU, stars, starMat } = buildSky();
scene.add(sky, stars);
const city = buildCity(scene, R);
const wall = buildWall(scene, R, H);
const outside = buildOutside(scene, R, H);
const wallIn = buildWallInner(scene, R, H);

// ---------------- lights ----------------
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -1250, right: 1250, top: 1250, bottom: -1250, near: 100, far: 5000 });
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 1.2;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5);
scene.add(hemi);
// cool city up-glow lighting the underside of the haze / inner wall
const cityGlow = new THREE.PointLight(0x55c8ff, 0, 900, 1.2);
cityGlow.position.set(0, 60, 0); scene.add(cityGlow);

// ---------------- searchlight beams ----------------
const beamGeo = new THREE.CylinderGeometry(15, 0.7, 1, 32, 1, true); beamGeo.translate(0, 0.5, 0);
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uBeam: { value: 1 }, uColor: { value: new THREE.Color(0.75, 0.9, 1.0) } },
  vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: /* glsl */ `uniform float uBeam; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ float along = vUv.y; float fall = pow(1.0 - along, 2.2) * smoothstep(0.0, 0.02, along);
      float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
      gl_FragColor = vec4(uColor * fall * edge * uBeam * 0.075, 1.); }`,
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide,
});
const beams = [];
const br = rng(5);
const addBeam = (x, y, z, len, tilt, speed) => {
  const pivot = new THREE.Group(); pivot.position.set(x, y, z);
  const tiltG = new THREE.Group(); tiltG.rotation.z = tilt; pivot.add(tiltG);
  const m = new THREE.Mesh(beamGeo, beamMat); m.scale.set(1, len, 1); m.frustumCulled = false; tiltG.add(m);
  pivot.userData = { speed, phase: br() * 10, tiltG, base: tilt };
  scene.add(pivot); beams.push(pivot);
};
for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.6; addBeam(Math.sin(a) * (R + 1), H + 18, Math.cos(a) * (R + 1), 2400, 0.3 + br() * 0.2, 0.06 + br() * 0.05); }
{ const t = city.tops.reduce((a, b) => (b[3] > a[3] ? b : a)); addBeam(t[0], t[1] + 3, t[2], 3000, 0.08, 0.12); addBeam(t[0], t[1] + 3, t[2], 3000, 0.08, -0.12); }

// ---------------- patrol aircraft ----------------
const craft = [];
const craftMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.4, metalness: 0.8 });
const navMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4.5) });
const navRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.2, 0.1) });
for (let i = 0; i < 3; i++) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.6, 7, 4, 10), craftMat); body.rotation.z = Math.PI / 2; g.add(body);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 0.6), craftMat); tail.position.x = -6; g.add(tail);
  for (const s of [-1, 1]) { const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.8, 16), craftMat); pod.position.set(0, 0.6, s * 4.5); g.add(pod); }
  const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), navMat); l1.position.set(4.6, -0.6, 0); g.add(l1);
  const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), navRed); l2.position.set(-9, 0.3, 0); g.add(l2);
  const spotPivot = new THREE.Group(); spotPivot.position.set(4, -1.5, 0); spotPivot.rotation.z = Math.PI + 0.45; g.add(spotPivot);
  const bm = new THREE.Mesh(beamGeo, beamMat); bm.scale.set(0.25, 420, 0.25); bm.frustumCulled = false; spotPivot.add(bm);
  g.scale.setScalar(1.6);
  g.userData = { rad: 380 + i * 200, h: 150 + i * 35, sp: (0.05 + br() * 0.04) * (i % 2 ? 1 : -1), ph: br() * 6, blink: l2 };
  scene.add(g); craft.push(g);
}

// ---------------- post processing ----------------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(renderer.getPixelRatio());
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 1, 0.6, 0.8);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.35 }, uTint: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform float uTime, uVig; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec2 uv = vUv; vec2 c = uv - .5;
      // tiny chromatic aberration at the edges
      float ca = dot(c,c) * 0.004;
      vec3 col = vec3(texture2D(tDiffuse, uv + c*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c*ca).b);
      col *= uTint;
      col *= 1.0 - uVig * pow(length(c) * 1.35, 2.2);
      col += (h(uv * 1000. + uTime) - .5) * 0.035;
      gl_FragColor = vec4(col, 1.); }`,
});
composer.addPass(grade);

// ---------------- time-of-day presets ----------------
const C = (r, g, b) => new THREE.Color(r, g, b);
const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const PRESETS = {
  morning: {
    skyTop: C(0.24, 0.38, 0.6), skyHorizon: C(0.78, 0.77, 0.72), skyGround: C(0.5, 0.48, 0.44), skyGlow: C(0, 0, 0),
    sunDir: V(0.75, 0.32, 0.55), sunColor: C(1.0, 0.88, 0.7), sunDisc: 1, cloud: 0.38, cloudColor: C(0.86, 0.86, 0.86),
    lightColor: C(1.0, 0.92, 0.8), lightInt: 4.2, hemiSky: C(0.55, 0.63, 0.78), hemiGround: C(0.33, 0.28, 0.22), hemiInt: 0.75,
    fogColor: C(0.68, 0.7, 0.7), fogDensity: 0.00017, exposure: 0.85, bloomStr: 0.22, bloomRad: 0.4, bloomTh: 1.6,
    lit: 0.06, winGlow: 0.5, neon: 0.12, fire: 0.1, smoke: 0.5, smokeCol: C(0.48, 0.46, 0.44), beam: 0, flood: 0, street: 0.03,
    stars: 0, envInt: 1.0, wallLights: 0.4, wallLightCol: C(1, 0.95, 0.85), cityGlow: 0, billboard: 1.0, vig: 0.25, tint: C(1.0, 0.99, 0.97),
  },
  afternoon: {
    skyTop: C(0.06, 0.08, 0.14), skyHorizon: C(0.85, 0.42, 0.16), skyGround: C(0.22, 0.15, 0.1), skyGlow: C(0.05, 0.03, 0.02),
    sunDir: V(-0.18, 0.055, -1), sunColor: C(1.0, 0.6, 0.28), sunDisc: 1, cloud: 0.7, cloudColor: C(0.2, 0.18, 0.2),
    lightColor: C(1.0, 0.6, 0.32), lightInt: 2.8, hemiSky: C(0.42, 0.38, 0.45), hemiGround: C(0.2, 0.13, 0.08), hemiInt: 0.4,
    fogColor: C(0.3, 0.19, 0.12), fogDensity: 0.00018, exposure: 0.9, bloomStr: 0.55, bloomRad: 0.55, bloomTh: 1.0,
    lit: 0.32, winGlow: 1.7, neon: 0.55, fire: 0.6, smoke: 0.75, smokeCol: C(0.22, 0.17, 0.15), beam: 0.15, flood: 0.35, street: 0.5,
    stars: 0, envInt: 0.8, wallLights: 2.0, wallLightCol: C(1.0, 0.6, 0.25), cityGlow: 0.2, billboard: 1.4, vig: 0.38, tint: C(1.04, 0.98, 0.92),
  },
  night: {
    skyTop: C(0.003, 0.006, 0.014), skyHorizon: C(0.02, 0.04, 0.06), skyGround: C(0.008, 0.01, 0.012), skyGlow: C(0.015, 0.05, 0.07),
    sunDir: V(-0.45, 0.38, -0.8), sunColor: C(0.42, 0.5, 0.65), sunDisc: 0.25, cloud: 0.8, cloudColor: C(0.018, 0.025, 0.035),
    lightColor: C(0.5, 0.62, 0.9), lightInt: 0.35, hemiSky: C(0.12, 0.18, 0.3), hemiGround: C(0.03, 0.03, 0.04), hemiInt: 0.35,
    fogColor: C(0.012, 0.022, 0.03), fogDensity: 0.00024, exposure: 0.95, bloomStr: 0.5, bloomRad: 0.32, bloomTh: 1.25,
    lit: 0.38, winGlow: 1.25, neon: 1.0, fire: 1.0, smoke: 0.18, smokeCol: C(0.04, 0.04, 0.045), beam: 1.0, flood: 1.0, street: 1.0,
    stars: 1, envInt: 0.3, wallLights: 2.6, wallLightCol: C(0.75, 0.9, 1.0), cityGlow: 1, billboard: 1.3, vig: 0.45, tint: C(0.96, 1.0, 1.04),
  },
};
const cur = {};
for (const [k, v] of Object.entries(PRESETS.night)) cur[k] = v.clone ? v.clone() : v;
let from = null, to = PRESETS.night, tT = 1, envTimer = 0;

function lerpState(a, b, t) {
  for (const k of Object.keys(b)) {
    const A = a[k], B = b[k];
    if (typeof B === 'number') cur[k] = A + (B - A) * t;
    else if (B.isColor) cur[k].copy(A).lerp(B, t);
    else if (B.isVector3) cur[k].copy(A).lerp(B, t).normalize();
  }
}
function snapshot() { const s = {}; for (const [k, v] of Object.entries(cur)) s[k] = v.clone ? v.clone() : v; return s; }

function applyState() {
  const s = cur;
  skyU.uTop.value.copy(s.skyTop); skyU.uHorizon.value.copy(s.skyHorizon); skyU.uGround.value.copy(s.skyGround);
  skyU.uSunDir.value.copy(s.sunDir); skyU.uSunColor.value.copy(s.sunColor); skyU.uSunDisc.value = s.sunDisc;
  skyU.uCloud.value = s.cloud; skyU.uCloudColor.value.copy(s.cloudColor); skyU.uGlow.value.copy(s.skyGlow);
  starMat.uniforms.uStars.value = s.stars;
  sun.color.copy(s.lightColor); sun.intensity = s.lightInt;
  sun.position.copy(s.sunDir).multiplyScalar(2500);
  hemi.color.copy(s.hemiSky); hemi.groundColor.copy(s.hemiGround); hemi.intensity = s.hemiInt;
  scene.fog.color.copy(s.fogColor); scene.fog.density = s.fogDensity;
  renderer.toneMappingExposure = s.exposure;
  bloom.strength = s.bloomStr; bloom.radius = s.bloomRad; bloom.threshold = s.bloomTh;
  U.uLit.value = s.lit; U.uWinGlow.value = s.winGlow; U.uNeon.value = s.neon; U.uFire.value = s.fire;
  U.uFlood.value = s.flood; U.uStreet.value = s.street; U.uFloodColor.value.copy(s.wallLightCol).multiplyScalar(1.2);
  outside.smokeMat.uniforms.uSmoke.value = s.smoke; outside.smokeMat.uniforms.uCol.value.copy(s.smokeCol);
  outside.fireMat.uniforms.uFog.value = s.fogDensity;
  beamMat.uniforms.uBeam.value = s.beam;
  wall.wallLightMat.color.copy(s.wallLightCol).multiplyScalar(s.wallLights);
  wall.wallGlowMat.uniforms.uK.value = s.wallLights * 0.35; wall.wallGlowMat.uniforms.uColor.value.copy(s.wallLightCol);
  wall.floodMat.color.setScalar(0.5 + s.wallLights * 1.5);
  wall.seamMat.color.setRGB(0.4, 0.85, 1.2).multiplyScalar(0.2 + s.neon * 1.1);
  city.neonRingMat.color.setRGB(0.2, 0.85, 1.0).multiplyScalar(0.4 + s.neon * 3);
  for (const m of city.pointMats) m.uniforms.uK.value = Math.max(0.15, s.street);
  city.pointMats[0].uniforms.uK.value = 0.5 + s.neon;
  for (const b of city.billboards) b.material.color.setScalar(s.billboard);
  cityGlow.intensity = 0;
  grade.uniforms.uVig.value = s.vig; grade.uniforms.uTint.value.copy(s.tint);
  for (const m of scene.children) if (m.isInstancedMesh || m.isMesh) { if (m.material && m.material.envMapIntensity !== undefined) m.material.envMapIntensity = s.envInt; }
  scene.traverse((o) => { if (o.material && o.material.isMeshStandardMaterial) o.material.envMapIntensity = s.envInt * (o.material.userData.envK ?? 1); });
}

// environment map from the sky (reflections on glass towers)
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new THREE.Mesh(sky.geometry, sky.material); envScene.add(envSky);
let envRT = null;
function updateEnv() {
  const old = envRT;
  envRT = pmrem.fromScene(envScene, 0.02, 1, 20000);
  scene.environment = envRT.texture;
  if (old) old.dispose();
}

function setTime(name) {
  from = snapshot(); to = PRESETS[name]; tT = 0;
  document.querySelectorAll('#times button').forEach((b) => b.classList.toggle('on', b.dataset.t === name));
}

// ---------------- camera views ----------------
const VIEWS = {
  aerial: { p: [1250, 520, 1750], t: [0, 110, 0] },
  gate: { p: [-14, 5, R + 230], t: [0, 45, R] },
  street: { p: [1.5, 4, 330], t: [0, 50, -120] },
  skyline: { p: [-300, 110, 2300], t: [-20, 170, 0] },
  slums: { p: [560, 30, 1060], t: [120, 60, 520] },
};
let camAnim = null, touring = false, tourT = 0;
function goView(name) {
  touring = name === 'tour';
  document.querySelectorAll('#cams button').forEach((b) => b.classList.toggle('on', b.dataset.c === name));
  if (touring) { tourT = 0; return; }
  const v = VIEWS[name];
  camAnim = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...v.p), t1: new THREE.Vector3(...v.t), k: 0 };
}

// ---------------- UI ----------------
document.querySelectorAll('#times button').forEach((b) => b.addEventListener('click', () => setTime(b.dataset.t)));
document.querySelectorAll('#cams button').forEach((b) => b.addEventListener('click', () => goView(b.dataset.c)));
addEventListener('keydown', (e) => {
  if (e.key === '1') setTime('morning');
  if (e.key === '2') setTime('afternoon');
  if (e.key === '3') setTime('night');
  if (e.key.toLowerCase() === 'c') goView(touring ? 'aerial' : 'tour');
});
controls.addEventListener('start', () => { camAnim = null; if (touring) { touring = false; document.querySelectorAll('#cams button').forEach((b) => b.classList.remove('on')); } });

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth / 2, innerHeight / 2);
}
addEventListener('resize', resize);

const allPointMats = [...city.pointMats, outside.fireMat, outside.smokeMat, wall.wallGlowMat, ...wallIn.pointMats];
function updatePointScale() {
  const s = (renderer.domElement.height) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const m of allPointMats) m.uniforms.uScale.value = s;
}

// ---------------- siege simulation ----------------
const sound = new Sound();
// the burning sky once the city falls
const RED = { fog: new THREE.Color(0.17, 0.045, 0.015), glow: new THREE.Color(0.55, 0.13, 0.03), cloud: new THREE.Color(0.2, 0.06, 0.03), ground: new THREE.Color(0.7, 0.22, 0.05) };
function apocalypse(k) {
  scene.fog.color.copy(cur.fogColor).lerp(RED.fog, k); scene.fog.density = cur.fogDensity * (1 + 0.5 * k);
  skyU.uGlow.value.copy(cur.skyGlow).lerp(RED.glow, k); skyU.uCloudColor.value.copy(cur.cloudColor).lerp(RED.cloud, k);
  hemi.groundColor.copy(cur.hemiGround).lerp(RED.ground, k); hemi.intensity = cur.hemiInt * (1 + 1.2 * k);
  grade.uniforms.uTint.value.copy(cur.tint).lerp(new THREE.Color(1.08, 0.95, 0.85), k);
}
const battle = createBattle({ scene, camera, controls, R, H, wall, city, sound, setTime, apocalypse });
document.getElementById('bWin').addEventListener('click', () => { battle.start('win'); lockBattleUI(); });
document.getElementById('bLose').addEventListener('click', () => { battle.start('lose'); lockBattleUI(); });
document.getElementById('bDirector').addEventListener('click', () => battle.resetDirector && battle.resetDirector());
document.getElementById('bMute').addEventListener('click', (e) => { sound.setMuted(!sound.muted); e.currentTarget.textContent = sound.muted ? '🔇' : '🔊'; });
document.getElementById('bExit').addEventListener('click', () => location.reload());
function lockBattleUI() {
  document.getElementById('bWin').disabled = document.getElementById('bLose').disabled = true;
  document.getElementById('battleUI').classList.add('running');
  touring = false; camAnim = null;
}

// ---------------- performance ----------------
// a) the world is static: freeze local matrices so the scene graph is not recomputed every frame
scene.updateMatrixWorld(true);
scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh || o.isPoints) { o.matrixAutoUpdate = false; } });
for (const c of craft) c.traverse((o) => { o.matrixAutoUpdate = true; });
for (const b of beams) b.traverse((o) => { o.matrixAutoUpdate = true; });
// b) shadow cache: the shadow map only re-renders when something that casts shadows actually changes
const perf = { on: true, fps: 60, ema: 16, shadowEvery: 4, frame: 0, budget: 1, el: document.getElementById('perf') };
function requestShadow() { renderer.shadowMap.needsUpdate = true; }
// c) governor: watches frame time and trades *simulation* load (never resolution or detail) for frame rate
function governor(dt) {
  perf.ema = perf.ema * 0.95 + dt * 1000 * 0.05;
  perf.fps = 1000 / perf.ema;
  perf.frame++;
  if (perf.on) {
    const slow = perf.ema > 22, fast = perf.ema < 15;
    if (slow) perf.budget = Math.max(0.45, perf.budget - 0.004); else if (fast) perf.budget = Math.min(1, perf.budget + 0.002);
    perf.shadowEvery = slow ? 8 : 4;
  } else { perf.budget = 1; perf.shadowEvery = 1; }
  const dynamic = tT < 1 || battle.active;
  if (!perf.on || (dynamic && perf.frame % perf.shadowEvery === 0) || (!dynamic && perf.frame % 30 === 0)) requestShadow();
  if (perf.el && perf.frame % 15 === 0) perf.el.textContent = `${perf.fps.toFixed(0)} FPS · ${perf.on ? 'Tối ưu: BẬT' : 'Tối ưu: TẮT'}${perf.on && perf.budget < 0.99 ? ' · tải mô phỏng ' + Math.round(perf.budget * 100) + '%' : ''}`;
}
document.getElementById('perf').addEventListener('click', () => { perf.on = !perf.on; renderer.shadowMap.autoUpdate = !perf.on; });
window.__perf = perf;

// ---------------- loop ----------------
const clock = new THREE.Clock();
lerpState(PRESETS.night, PRESETS.night, 1); applyState(); updateEnv();
const ease = (t) => t * t * (3 - 2 * t);

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  governor(dt);
  const t = clock.elapsedTime;
  U.uTime.value = t; skyU.uTime.value = t; grade.uniforms.uTime.value = t;

  if (tT < 1) {
    tT = Math.min(1, tT + dt / 2.8);
    lerpState(from, to, ease(tT)); applyState();
    envTimer += dt;
    if (envTimer > 0.35 || tT === 1) { envTimer = 0; updateEnv(); }
  }

  if (battle.active) {
    battle.budget = perf.budget; battle.update(dt, t);
    beamMat.uniforms.uBeam.value = cur.beam * U.uPower.value;
    wallIn.doorMat.color.setRGB(2.2, 1.6, 1.0).multiplyScalar(U.uPower.value);
  }
  wallIn.update(t);

  // beams sweep
  for (const b of beams) {
    const u = b.userData;
    b.rotation.y = t * u.speed + u.phase;
    u.tiltG.rotation.z = u.base + Math.sin(t * u.speed * 2.3 + u.phase) * 0.12;
  }
  city.updateTrains(t, cur.neon);
  // aircraft
  for (const g of craft) {
    const u = g.userData, a = t * u.sp + u.ph;
    g.position.set(Math.cos(a) * u.rad, u.h + Math.sin(t * 0.5 + u.ph) * 8, Math.sin(a) * u.rad);
    g.rotation.y = -a + (u.sp > 0 ? -Math.PI / 2 : Math.PI / 2);
    u.blink.visible = Math.sin(t * 5 + u.ph) > 0.4;
  }
  // fire lights flicker
  outside.fireLights.forEach((l, i) => { l.intensity = cur.fire * 900 * (0.75 + 0.25 * Math.sin(t * 11 + i * 3) * Math.sin(t * 7.3 + i)); });
  // billboards slight flicker
  for (const b of city.billboards) { const f = Math.sin(t * 40 + b.userData.phase * 50) > 0.985 ? 0.5 : 1; b.material.color.setScalar(cur.billboard * f * U.uPower.value); }

  // camera
  if (battle.active && battle.director) {
    // camera is driven by the battle director
  } else if (camAnim) {
    camAnim.k = Math.min(1, camAnim.k + dt / 3.2);
    const k = ease(camAnim.k);
    const lift = Math.sin(k * Math.PI) * camAnim.p0.distanceTo(camAnim.p1) * 0.15;
    camera.position.lerpVectors(camAnim.p0, camAnim.p1, k); camera.position.y += lift;
    controls.target.lerpVectors(camAnim.t0, camAnim.t1, k);
    if (camAnim.k >= 1) camAnim = null;
  } else if (touring) {
    tourT += dt;
    const a = tourT * 0.045 + 0.6;
    const rad = 1500 + Math.sin(tourT * 0.07) * 550;
    const h = 160 + Math.sin(tourT * 0.11) * 140;
    camera.position.lerp(new THREE.Vector3(Math.sin(a) * rad, h, Math.cos(a) * rad), 0.02);
    controls.target.lerp(new THREE.Vector3(0, 110 + Math.sin(tourT * 0.09) * 40, 0), 0.02);
  }
  controls.update();
  updatePointScale();
  if (battle.active && battle.fx) {
    battle.fx.setScale(allPointMats[0].uniforms.uScale.value);
    const saved = camera.position.clone();
    battle.fx.applyShake(camera, t);
    composer.render();
    camera.position.copy(saved);
  } else composer.render();
}
// frame-rate limiter: render only when the frame budget for the chosen cap has elapsed
let fpsCap = 60, lastFrame = 0;
const capSel = document.getElementById('fpsCap');
if (capSel) capSel.addEventListener('change', () => { fpsCap = +capSel.value; lastFrame = 0; });
function loop(now) {
  requestAnimationFrame(loop);
  if (fpsCap > 0) {
    const budget = 1000 / fpsCap;
    if (now + 0.5 < lastFrame) return;            // next scheduled frame not due yet: skip this vsync
    lastFrame += budget;                          // fixed schedule -> average is exactly the cap
    if (lastFrame < now) lastFrame = now + budget; // fell behind (slow frame): resync, don't burst
  }
  frame();
}
requestAnimationFrame(loop);
// d) compile every shader before revealing the scene (no hitches the first time something comes on screen)
const ld = document.getElementById('loading');
renderer.compileAsync(scene, camera).catch(() => {}).finally(() => { ld.style.opacity = 0; setTimeout(() => ld.remove(), 1000); });
window.__dbg = { scene, renderer, composer, camera, bloom, sun };
window.__dbg.view = (n) => { const v = VIEWS[n]; camAnim = null; touring = false; camera.position.set(...v.p); controls.target.set(...v.t); controls.update(); };
window.__dbg.time = (n) => { lerpState(PRESETS[n], PRESETS[n], 1); applyState(); updateEnv(); tT = 1; };
window.__dbg.look = (p, t) => { camAnim = null; touring = false; camera.position.set(...p); controls.target.set(...t); controls.update(); };
window.__dbg.battle = battle;
window.__adv = (sec) => { for (let k = 0; k < sec / 0.05; k++) battle.update(0.05, performance.now() / 1000); };
