import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';

/**
 * Low-poly humanoid (~1.8 m, facing +z) built from boxes. Each vertex carries aPart:
 * 0 torso/head, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 prop (rifle / pack).
 * Animation is done on the GPU from a per-instance aAnim = (phase, speed, mode, unused):
 *   mode 0 = walk (arms swing), 1 = zombie (arms reaching forward), 2 = soldier aiming,
 *   3 = static / dead, 4 = mutant carrying (arms hugging the bomb)
 */
export function humanGeometry({ rifle = false, pack = false } = {}) {
  const parts = [];
  const box = (w, h, d, x, y, z, part, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(n).fill(part), 1));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  box(0.46, 0.62, 0.26, 0, 1.22, 0, 0);       // torso
  box(0.4, 0.22, 0.24, 0, 0.86, 0, 0);        // hips
  box(0.24, 0.27, 0.26, 0, 1.68, 0.01, 0);    // head
  box(0.17, 0.86, 0.19, -0.12, 0.43, 0, 1);   // legs
  box(0.17, 0.86, 0.19, 0.12, 0.43, 0, 2);
  box(0.13, 0.66, 0.14, -0.31, 1.2, 0, 3);    // arms
  box(0.13, 0.66, 0.14, 0.31, 1.2, 0, 4);
  if (rifle) box(0.07, 0.1, 0.95, 0.05, 1.32, 0.45, 5);
  if (pack) box(0.5, 0.55, 0.34, 0, 1.22, -0.3, 5);
  return mergeGeometries(parts);
}

export function humanMaterial({ rough = 0.85, emissivePack = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0.05 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aPart; attribute vec4 aAnim; uniform float uTime; varying float vPart;
        vec3 rotX(vec3 p, float pivotY, float a){ float y = p.y - pivotY; float c = cos(a), s = sin(a); return vec3(p.x, pivotY + y*c - p.z*s, y*s + p.z*c); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPart = aPart;
        {
          float ph = aAnim.x, sp = aAnim.y, mode = aAnim.z;
          float sw = sin(uTime * sp + ph) * (mode > 2.5 && mode < 3.5 ? 0.0 : 1.0);
          float legA = sw * 0.65;
          if (aPart > 0.5 && aPart < 1.5) transformed = rotX(transformed, 0.86, legA);
          if (aPart > 1.5 && aPart < 2.5) transformed = rotX(transformed, 0.86, -legA);
          float armL = -sw * 0.55, armR = sw * 0.55;
          if (mode > 0.5 && mode < 1.5) { armL = -1.45 + sw * 0.25; armR = -1.35 - sw * 0.25; }   // zombie reach
          if (mode > 1.5 && mode < 2.5) { armL = -1.35; armR = -1.45; }                            // aiming
          if (mode > 3.5) { armL = -0.9; armR = -0.9; }                                            // hugging a load
          if (aPart > 2.5 && aPart < 3.5) transformed = rotX(transformed, 1.5, armL);
          if (aPart > 3.5 && aPart < 4.5) transformed = rotX(transformed, 1.5, armR);
          // zombie hunch
          if (mode > 0.5 && mode < 1.5 && aPart < 0.5) transformed = rotX(transformed, 0.9, 0.25);
          // running bob
          transformed.y += abs(sw) * 0.05 * step(0.01, sp);
        }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPart; uniform float uTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${emissivePack ? 'if (vPart > 4.5) { diffuseColor.rgb = vec3(0.15, 0.13, 0.12); totalEmissiveRadiance += vec3(4.0, 0.3, 0.1) * step(0.5, fract(uTime * 2.2)) * 0.9; }' : 'if (vPart > 4.5) diffuseColor.rgb = vec3(0.08);'}`);
  };
  return m;
}

/** A pool of humanoids drawn as one InstancedMesh with CPU-side transforms. */
export class Crowd {
  constructor(scene, capacity, geo, mat, { scale = 1, shadow = false } = {}) {
    this.n = capacity;
    this.hi = 0; // high-water mark: loops and GPU uploads only cover [0, hi)
    this.scale = scale;
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.anim = new Float32Array(capacity * 4);
    this.animAttr = new THREE.InstancedBufferAttribute(this.anim, 4); this.animAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', this.animAttr);
    this.mesh.castShadow = shadow; this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, c);
    scene.add(this.mesh);
    // per-agent state
    this.x = new Float32Array(capacity); this.y = new Float32Array(capacity); this.z = new Float32Array(capacity);
    this.vx = new Float32Array(capacity); this.vy = new Float32Array(capacity); this.vz = new Float32Array(capacity);
    this.yaw = new Float32Array(capacity); this.pitch = new Float32Array(capacity); this.roll = new Float32Array(capacity);
    this.spin = new Float32Array(capacity * 3);
    this.state = new Uint8Array(capacity);   // 0 inactive, 1 alive, 2 dying, 3 dead, 4 ragdoll
    this.t = new Float32Array(capacity);      // state timer
    this.speed = new Float32Array(capacity);
    this.tx = new Float32Array(capacity); this.tz = new Float32Array(capacity); // nav target
    this.leg = new Uint8Array(capacity);      // nav leg (0 = along z, 1 = along x)
    this.hp = new Float32Array(capacity);
    this.free = [];
    for (let i = capacity - 1; i >= 0; i--) this.free.push(i);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(scale, scale, scale);
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, this._zero);
  }
  spawn(x, y, z, speed, mode, color) {
    const i = this.free.pop();
    if (i === undefined) return -1;
    if (i + 1 > this.hi) this.hi = i + 1;
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = this.vy[i] = this.vz[i] = 0;
    this.pitch[i] = this.roll[i] = 0; this.state[i] = 1; this.t[i] = 0; this.speed[i] = speed; this.hp[i] = 1;
    this.setAnim(i, Math.random() * 6.28, mode === 2 || mode === 3 ? 0 : 4 + speed * 1.6, mode);
    if (color) this.setColor(i, color);
    return i;
  }
  kill(i) { this.state[i] = 0; this.mesh.setMatrixAt(i, this._zero); this.free.push(i); }
  setAnim(i, ph, sp, mode) { this.anim[i * 4] = ph; this.anim[i * 4 + 1] = sp; this.anim[i * 4 + 2] = mode; this.animDirty = true; }
  setColor(i, c) { this.mesh.setColorAt(i, c); this.mesh.instanceColor.needsUpdate = true; }
  /** knock the agent off its feet with an impulse; it tumbles until it lands */
  ragdoll(i, vx, vy, vz) {
    this.state[i] = 4; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.spin[i * 3] = (Math.random() - 0.5) * 14; this.spin[i * 3 + 1] = (Math.random() - 0.5) * 8; this.spin[i * 3 + 2] = (Math.random() - 0.5) * 14;
    this.setAnim(i, 0, 0, 3);
  }
  die(i) { if (this.state[i] === 1) { this.state[i] = 2; this.t[i] = 0; this.setAnim(i, 0, 0, 3); this.pitch[i] = 0; } }
  writeMatrix(i) {
    this._e.set(this.pitch[i], this.yaw[i], this.roll[i]);
    this._q.setFromEuler(this._e);
    this._p.set(this.x[i], this.y[i], this.z[i]);
    this._m.compose(this._p, this._q, this._s);
    this.mesh.setMatrixAt(i, this._m);
  }
  commit() {
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, Math.max(1, this.hi) * 16); // upload only the used slice
    im.needsUpdate = true;
    this.mesh.count = Math.max(1, this.hi);
    if (this.animDirty) { this.animAttr.needsUpdate = true; this.animDirty = false; }
  }
}
