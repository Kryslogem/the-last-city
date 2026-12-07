import * as THREE from 'three';
import { smokeTexture } from './textures.js';

const TMP = new THREE.Vector3();

/* =====================================================================
   CPU particle pool rendered as one THREE.Points (custom shader)
   ===================================================================== */
class ParticlePool {
  constructor(scene, cap, { blending, kind, map }) {
    this.cap = cap; this.kind = kind;
    this.p = new Float32Array(cap * 3); this.v = new Float32Array(cap * 3);
    this.age = new Float32Array(cap); this.life = new Float32Array(cap); this.size = new Float32Array(cap);
    this.seed = new Float32Array(cap); this.drag = new Float32Array(cap); this.grav = new Float32Array(cap); this.grow = new Float32Array(cap);
    this.heat = new Float32Array(cap);
    this.n = 0; // active count kept packed at the front
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.aT = new THREE.BufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aT', this.aT);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 800 }, uMap: { value: map }, uK: { value: 1 } },
      vertexShader: /* glsl */ `attribute vec4 aT; uniform float uScale; varying vec4 vT;
        void main(){ vT = aT; vec4 mv = modelViewMatrix * vec4(position, 1.);
          gl_PointSize = clamp(aT.z * uScale / -mv.z, 1.0, 900.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: kind === 'fire' ? /* glsl */ `uniform sampler2D uMap; uniform float uK; varying vec4 vT;
        void main(){ float t = vT.x; vec2 uv = gl_PointCoord - .5; float c = cos(vT.y*6.28), s = sin(vT.y*6.28); uv = mat2(c,-s,s,c)*uv + .5;
          float a = texture2D(uMap, uv).a; float d = length(gl_PointCoord - .5) * 2.;
          a = max(a * 1.6, exp(-d*d*4.0) * 0.35);
          vec3 col = mix(vec3(1.0, 0.92, 0.75) * 2.6, vec3(1.0, 0.42, 0.08) * 1.5, smoothstep(0.0, 0.25, t));
          col = mix(col, vec3(0.5, 0.08, 0.02), smoothstep(0.35, 0.9, t));
          float fade = (1.0 - smoothstep(0.55, 1.0, t)) * vT.w;
          gl_FragColor = vec4(col * a * fade * uK * 0.16, 1.0); }`
        : kind === 'smoke' ? /* glsl */ `uniform sampler2D uMap; varying vec4 vT;
        void main(){ float t = vT.x; vec2 uv = gl_PointCoord - .5; float c = cos(vT.y*6.28), s = sin(vT.y*6.28); uv = mat2(c,-s,s,c)*uv + .5;
          float a = texture2D(uMap, uv).a * 2.4;
          float fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.6, 1.0, t));
          vec3 col = mix(vec3(0.35, 0.12, 0.04) * vT.w * 2.0, vec3(0.06, 0.055, 0.05), smoothstep(0.0, 0.3, t));
          gl_FragColor = vec4(col, a * fade * 0.85); }`
        : kind === 'blood' ? /* glsl */ `varying vec4 vT;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(vec3(0.22, 0.01, 0.0), (1.0 - vT.x) * 0.9); }`
        : /* spark */ `varying vec4 vT;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = exp(-d*d*6.);
          gl_FragColor = vec4(vec3(1.0, 0.7, 0.3) * 5.0 * a * (1.0 - vT.x), 1.0); }`,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    this.points.renderOrder = kind === 'smoke' ? 5 : 6;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, { drag = 0.5, grav = 0, grow = 1, heat = 1 } = {}) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.seed[i] = Math.random();
    this.drag[i] = drag; this.grav[i] = grav; this.grow[i] = grow; this.heat[i] = heat;
  }
  update(dt) {
    const T = this.aT.array;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { this.copy(this.n - 1, i); this.n--; i--; continue; }
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k; this.v[i * 3 + 1] = this.v[i * 3 + 1] * k + this.grav[i] * dt; this.v[i * 3 + 2] *= k;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.1 && this.kind !== 'smoke') { this.p[i * 3 + 1] = 0.1; this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.6; this.v[i * 3 + 2] *= 0.6; }
      const t = this.age[i] / this.life[i];
      T[i * 4] = t; T[i * 4 + 1] = this.seed[i];
      T[i * 4 + 2] = this.size[i] * (1 + this.grow[i] * Math.sqrt(t)); T[i * 4 + 3] = this.heat[i];
    }
    this.aPos.needsUpdate = true; this.aT.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.n);
  }
  copy(a, b) {
    for (let c = 0; c < 3; c++) { this.p[b * 3 + c] = this.p[a * 3 + c]; this.v[b * 3 + c] = this.v[a * 3 + c]; }
    this.age[b] = this.age[a]; this.life[b] = this.life[a]; this.size[b] = this.size[a]; this.seed[b] = this.seed[a];
    this.drag[b] = this.drag[a]; this.grav[b] = this.grav[a]; this.grow[b] = this.grow[a]; this.heat[b] = this.heat[a];
  }
}

/* =====================================================================
   Rigid debris with simple physics: gravity, drag, spin, bounce, friction, sleep
   ===================================================================== */
class Debris {
  constructor(scene, cap, groundAt) {
    this.cap = cap; this.groundAt = groundAt;
    const g = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.2 });
    this.mesh = new THREE.InstancedMesh(g, m, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) { this.mesh.setMatrixAt(i, zero); this.mesh.setColorAt(i, new THREE.Color(1, 1, 1)); }
    scene.add(this.mesh);
    this.b = [];
    this.next = 0;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3();
  }
  spawn(pos, vel, size, color, { spin = 6, hot = 0 } = {}) {
    const i = this.next; this.next = (this.next + 1) % this.cap;
    const body = this.b[i] || (this.b[i] = { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: new THREE.Vector3() });
    body.p.copy(pos); body.v.copy(vel); body.s.copy(size);
    body.q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    body.w.set((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
    body.sleep = false; body.hot = hot; body.alive = true;
    this.mesh.setColorAt(i, color); this.mesh.instanceColor.needsUpdate = true;
    return body;
  }
  update(dt, fx) {
    const dq = new THREE.Quaternion();
    for (let i = 0; i < this.b.length; i++) {
      const b = this.b[i];
      if (!b || !b.alive) continue;
      if (!b.sleep) {
        b.v.y -= 9.81 * dt;
        b.v.multiplyScalar(Math.exp(-0.05 * dt));
        b.p.addScaledVector(b.v, dt);
        // integrate rotation
        const wl = b.w.length();
        if (wl > 1e-4) { dq.setFromAxisAngle(TMP.copy(b.w).divideScalar(wl), wl * dt); b.q.premultiply(dq); }
        const half = Math.min(b.s.x, b.s.y, b.s.z) * 0.5;
        const gy = this.groundAt(b.p.x, b.p.z) + half;
        if (b.p.y < gy) {
          b.p.y = gy;
          if (b.v.y < -2.5 && fx && b.s.x > 1.5) fx.dust(b.p.x, gy, b.p.z, Math.min(3, b.s.x * 0.6));
          b.v.y = -b.v.y * 0.32;                 // restitution
          b.v.x *= 0.62; b.v.z *= 0.62;          // friction
          b.w.multiplyScalar(0.55);
          if (b.v.lengthSq() < 0.6 && Math.abs(b.v.y) < 0.8) { b.sleep = true; b.v.set(0, 0, 0); }
        }
        if (b.hot > 0 && fx && Math.random() < dt * 30 * b.hot) fx.smoke.emit(b.p.x, b.p.y, b.p.z, 0, 1.5, 0, 2.5, 3 * b.hot, { drag: 1, grav: 1.5, grow: 2, heat: 0.4 });
        if (b.hot > 0) b.hot = Math.max(0, b.hot - dt * 0.15);
        this._m.compose(b.p, b.q, b.s);
        this.mesh.setMatrixAt(i, this._m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* =====================================================================
   FX facade
   ===================================================================== */
export class FX {
  constructor(scene, camera, groundAt) {
    this.scene = scene; this.camera = camera; this.groundAt = groundAt;
    const tex = smokeTexture();
    this.fire = new ParticlePool(scene, 7000, { blending: THREE.AdditiveBlending, kind: 'fire', map: tex });
    this.smoke = new ParticlePool(scene, 9000, { blending: THREE.NormalBlending, kind: 'smoke', map: tex });
    this.sparks = new ParticlePool(scene, 6000, { blending: THREE.AdditiveBlending, kind: 'spark' });
    this.blood = new ParticlePool(scene, 4000, { blending: THREE.NormalBlending, kind: 'blood' });
    this.debris = new Debris(scene, 1800, groundAt);
    this.pools = [this.fire, this.smoke, this.sparks, this.blood];
    // flash lights
    this.lights = [];
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa050, 0, 0, 1.6); scene.add(l); this.lights.push({ l, t: 9, life: 1, peak: 0 }); }
    // shockwaves (ground ring + expanding shell)
    this.waves = [];
    this.waveMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 1 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uA; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(vec3(1.0, 0.8, 0.6) * f * uA * 2.0, 1.); }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    // persistent emitters (burning wreckage, building fires)
    this.emitters = [];
    this.shake = 0;
    this.flashEl = document.getElementById('flash');
    this.flash = 0;
  }

  setScale(s) { for (const p of this.pools) p.mat.uniforms.uScale.value = s; }

  dust(x, y, z, s) {
    for (let k = 0; k < 4; k++) this.smoke.emit(x + (Math.random() - 0.5) * s, y, z + (Math.random() - 0.5) * s, (Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3, 2 + Math.random() * 2, s * 2.5, { drag: 1.2, grav: 0.4, grow: 2, heat: 0 });
  }

  muzzle(x, y, z) {
    this.sparks.emit(x, y, z, 0, 0, 0, 0.05, 1.6, { drag: 0, grav: 0 });
  }

  impact(x, y, z, blood) {
    if (blood) for (let k = 0; k < 6; k++) this.blood.emit(x, y, z, (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.6 + Math.random() * 0.4, 0.35, { drag: 0.5, grav: -9.8 });
    else for (let k = 0; k < 3; k++) this.sparks.emit(x, y, z, (Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8, 0.25, 0.4, { drag: 1, grav: -9.8 });
  }

  /**
   * Physically-flavoured explosion. scale ~1 = grenade-ish, 3 = vehicle bomb, 8 = gate charge.
   * Returns nothing; pushes impulses through onImpulse(x,y,z,radius,strength).
   */
  explode(x, y, z, scale, { onImpulse, debrisColor = new THREE.Color(0.5, 0.48, 0.45), debrisCount, dir = null } = {}) {
    const s = scale;
    // 1. white-hot core + fireball billows rising with buoyancy
    const nFire = Math.min(900, 30 * s * s + 40);
    for (let k = 0; k < nFire; k++) {
      const u = Math.random(), th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1);
      const sp = (6 + 22 * Math.pow(u, 0.6)) * Math.sqrt(s);
      const vx = Math.sin(ph) * Math.cos(th) * sp, vy = Math.abs(Math.cos(ph)) * sp * 0.9 + 2 * s, vz = Math.sin(ph) * Math.sin(th) * sp;
      this.fire.emit(x, y + 1, z, vx, vy, vz, 0.9 + Math.random() * 1.6 * Math.sqrt(s), (3 + Math.random() * 4) * Math.sqrt(s), { drag: 2.4, grav: 6 + 4 * s, grow: 1.6 });
    }
    // 2. thick black smoke column that keeps rolling upward
    const nSmoke = Math.min(1600, 45 * s * s + 30);
    for (let k = 0; k < nSmoke; k++) {
      const th = Math.random() * 6.283, sp = (2 + Math.random() * 14) * Math.sqrt(s);
      this.smoke.emit(x + (Math.random() - 0.5) * 3 * s, y + 1 + Math.random() * 4 * s, z + (Math.random() - 0.5) * 3 * s,
        Math.cos(th) * sp, 4 + Math.random() * 10 * s, Math.sin(th) * sp,
        5 + Math.random() * 9 * Math.sqrt(s), (6 + Math.random() * 8) * Math.sqrt(s), { drag: 0.7, grav: 3 + s, grow: 3, heat: 1 });
    }
    // 3. ground dust ring rolling outward
    const ring = Math.floor(40 * s);
    for (let k = 0; k < ring; k++) {
      const th = (k / ring) * 6.283; const sp = 18 * Math.sqrt(s) * (0.8 + Math.random() * 0.4);
      this.smoke.emit(x, 1.5, z, Math.cos(th) * sp, 0.5 + Math.random(), Math.sin(th) * sp, 4 + Math.random() * 3, 5 * Math.sqrt(s), { drag: 0.9, grav: 0.3, grow: 2.5, heat: 0 });
    }
    // 4. sparks / burning fragments on ballistic arcs
    const nSp = Math.min(1500, 120 * s);
    for (let k = 0; k < nSp; k++) {
      const th = Math.random() * 6.283, sp = (15 + Math.random() * 45) * Math.sqrt(s);
      const el = Math.random() * 1.2;
      this.sparks.emit(x, y + 1, z, Math.cos(th) * Math.cos(el) * sp, Math.sin(el) * sp + 5, Math.sin(th) * Math.cos(el) * sp, 1 + Math.random() * 2.5, 0.5 + Math.random() * 0.6, { drag: 0.3, grav: -9.8 });
    }
    // 5. rigid debris
    const nDeb = debrisCount ?? Math.floor(20 * s);
    for (let k = 0; k < nDeb; k++) {
      const th = Math.random() * 6.283, sp = (8 + Math.random() * 30) * Math.sqrt(s);
      const v = new THREE.Vector3(Math.cos(th) * sp, 8 + Math.random() * 25 * Math.sqrt(s), Math.sin(th) * sp);
      if (dir) v.addScaledVector(dir, sp * 0.8);
      const sz = 0.3 + Math.random() * Math.random() * 1.4 * Math.sqrt(s);
      const c = debrisColor.clone().multiplyScalar(0.6 + Math.random() * 0.5);
      this.debris.spawn(new THREE.Vector3(x, y + 1 + Math.random() * 2, z), v, new THREE.Vector3(sz * (0.6 + Math.random()), sz * (0.3 + Math.random() * 0.5), sz * (0.6 + Math.random())), c, { spin: 14, hot: Math.random() < 0.3 ? 0.6 : 0 });
    }
    // 6. flash light
    const L = this.lights.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    L.l.position.set(x, y + 6 * Math.sqrt(s), z); L.t = 0; L.life = 0.35 + 0.25 * s; L.peak = 1.2e4 * s * s; L.l.distance = 0;
    // 7. shockwave shell + ground ring
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.waveMat.clone());
    shell.position.set(x, y, z); this.scene.add(shell);
    this.waves.push({ m: shell, t: 0, life: 0.5 + 0.08 * s, r: 30 * s });
    // 8. camera shake + screen flash scaled by distance
    const d = this.camera.position.distanceTo(TMP.set(x, y, z));
    this.shake = Math.max(this.shake, Math.min(2.5, (s * 60) / (d + 20)));
    this.flash = Math.max(this.flash, Math.min(0.9, (s * 25) / (d + 30)));
    // 9. lingering fire
    this.emitters.push({ x, y, z, r: 2 * s, rate: 12 * s, life: 12 + 4 * s, t: 0, fire: true });
    if (onImpulse) onImpulse(x, y, z, 14 * s, 26 * Math.sqrt(s));
  }

  addEmitter(x, y, z, r, rate, life, opts = {}) { this.emitters.push({ x, y, z, r, rate, life, t: 0, fire: true, ...opts }); }

  update(dt) {
    for (const p of this.pools) p.update(dt);
    this.debris.update(dt, this);
    for (const L of this.lights) {
      if (L.t > L.life) { L.l.intensity = 0; continue; }
      L.t += dt; const k = 1 - L.t / L.life; L.l.intensity = L.peak * k * k;
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]; w.t += dt; const k = w.t / w.life;
      w.m.scale.setScalar(1 + w.r * Math.pow(k, 0.5)); w.m.material.uniforms.uA.value = (1 - k);
      if (k >= 1) { this.scene.remove(w.m); w.m.geometry.dispose(); w.m.material.dispose(); this.waves.splice(i, 1); }
    }
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t += dt;
      if (e.t > e.life) { this.emitters.splice(i, 1); continue; }
      const k = 1 - e.t / e.life;
      const n = e.rate * dt * k;
      for (let j = 0; j < n || Math.random() < n - j; j++) {
        const ox = (Math.random() - 0.5) * e.r * 2, oz = (Math.random() - 0.5) * e.r * 2;
        if (e.fire) this.fire.emit(e.x + ox, e.y + Math.random(), e.z + oz, ox * 0.2, 4 + Math.random() * 5, oz * 0.2, 0.6 + Math.random() * 0.8, 1.5 + e.r * 0.4, { drag: 1.5, grav: 5, grow: 0.8 });
        if (Math.random() < 0.5) this.smoke.emit(e.x + ox, e.y + 2, e.z + oz, (e.wind || 1.5) + Math.random(), 5 + Math.random() * 4, Math.random() - 0.5, 6 + Math.random() * 6, 3 + e.r, { drag: 0.4, grav: 2, grow: 3, heat: 0.5 });
      }
    }
    this.shake *= Math.exp(-2.2 * dt);
    this.flash *= Math.exp(-5 * dt);
    if (this.flashEl) this.flashEl.style.opacity = this.flash.toFixed(3);
  }

  /** apply camera shake offset (call after controls.update) */
  applyShake(camera, t) {
    if (this.shake < 0.01) return;
    const a = this.shake;
    camera.position.x += Math.sin(t * 47) * a * 0.6 + (Math.random() - 0.5) * a * 0.4;
    camera.position.y += Math.sin(t * 53 + 1) * a * 0.6;
    camera.position.z += Math.sin(t * 41 + 2) * a * 0.6;
  }
}

/* =====================================================================
   Tracers: instanced glowing streaks travelling from muzzle to target
   ===================================================================== */
export class Tracers {
  constructor(scene, cap, { color = new THREE.Color(6, 3.2, 1.2), width = 0.12, length = 6 } = {}) {
    this.cap = cap;
    const g = new THREE.BoxGeometry(width, width, 1); g.translate(0, 0, -0.5);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color }), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false;
    this.list = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, length);
    this._z = new THREE.Vector3(0, 0, 1);
    scene.add(this.mesh);
  }
  fire(from, to, speed, onHit) {
    if (this.list.length >= this.cap) return;
    const dir = to.clone().sub(from); const dist = dir.length(); dir.divideScalar(dist);
    this.list.push({ p: from.clone(), dir, left: dist, speed, onHit, to: to.clone() });
  }
  update(dt) {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i];
      const step = t.speed * dt;
      t.p.addScaledVector(t.dir, Math.min(step, t.left)); t.left -= step;
      if (t.left <= 0) { if (t.onHit) t.onHit(t.to); this.list.splice(i, 1); continue; }
    }
    for (const t of this.list) {
      this._q.setFromUnitVectors(this._z, t.dir);
      this._m.compose(t.p, this._q, this._s);
      this.mesh.setMatrixAt(n++, this._m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
