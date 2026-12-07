import * as THREE from 'three';
import { Crowd, humanGeometry, humanMaterial } from './humans.js';
import { FX, Tracers } from './fx.js';
import { createSupport } from './support.js';
import { buildFires } from './outside.js';
import { U } from './materials.js';

const G = 60;
const rnd = Math.random;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/**
 * Siege simulation at the main gate.
 *  scenario 'win'  — the defenders stop every bomb carrier; the horde breaks against the wall.
 *  scenario 'lose' — an armoured mutant plants a charge, the gate is blown, the horde and
 *                    mutant raiders pour into the city, shelling towers and infecting citizens.
 */
export function createBattle({ scene, camera, controls, R, H, wall, city, sound, setTime, apocalypse }) {
  let B = null;
  const api = { active: false, director: true, fx: null, start, update };
  const hud = {
    root: document.getElementById('hud'), phase: document.getElementById('hudPhase'), stats: document.getElementById('hudStats'),
    count: document.getElementById('hudCount'), banner: document.getElementById('hudBanner'),
  };
  controls.addEventListener('start', () => { if (api.active) { api.director = false; syncDirBtn(); } });
  const dirBtn = document.getElementById('bDirector');
  function syncDirBtn() { if (dirBtn) dirBtn.classList.toggle('on', api.director); }

  /* ---------------- terrain / wall height for physics & walking ---------------- */
  function groundAt(x, z) {
    const r = Math.hypot(x, z);
    const ax = Math.abs(x);
    if (z > 0 && ax < 46 && z > R - 12 && z < R + 46) { // gate complex
      if (ax < 17.5) return B && B.gateOpen ? 0 : (z > R + 37 || z < R - 7 ? 0 : H + 4);
      return z < R + 44 ? H + 42 : 0;
    }
    if (r < R - 7) return 0.15;
    if (r < R + 6) return H + 4;
    if (r < R + 9) return (H - 2) + ((r - R - 6) / 3) * (H * 0.58 - (H - 2));
    if (r < R + 14) return H * 0.55;
    if (r < R + 38) return H * 0.52 * (1 - (r - R - 14) / 24);
    return 0;
  }

  /* ---------------- start ---------------- */
  function start(scenario) {
    if (B) return;
    sound.init();
    setTime('night');
    api.active = true; api.director = true; syncDirBtn();
    const fx = new FX(scene, camera, groundAt);
    api.fx = fx;
    const Z = new Crowd(scene, 7000, humanGeometry(), humanMaterial());
    const S = new Crowd(scene, 96, humanGeometry({ rifle: true }), humanMaterial({ rough: 0.6 }), { shadow: true });
    const M = new Crowd(scene, 40, humanGeometry({ pack: true }), humanMaterial({ emissivePack: true }), { scale: 1.35, shadow: true });
    const RA = new Crowd(scene, 40, humanGeometry({ rifle: true }), humanMaterial(), { scale: 1.3, shadow: true });
    const C = new Crowd(scene, 2400, humanGeometry(), humanMaterial());
    B = {
      scenario, t: 0, phase: 'approach', fx, tracers: new Tracers(scene, 1400), Z, S, M, RA, C,
      zStage: new Uint8Array(7000), zOff: new Float32Array(7000), zChase: new Int32Array(7000).fill(-1),
      sCd: new Float32Array(96), sRt: new Float32Array(96), sBurst: new Uint8Array(96), sTk: new Int8Array(96).fill(-1), sTi: new Int32Array(96),
      mBomb: new Uint8Array(40), mLeader: -1, raCd: new Float32Array(40), raAim: new Float32Array(40),
      kills: 0, infected: 0, mutantsTotal: 8, gateOpen: false, spawning: true, events: [], rockets: [], bomb: null,
      detT: -1, frame: 0, endShown: false, falling: [], queue: [],
    };
    // soldiers on the parapet and the gate towers
    const sc = new THREE.Color(0.1, 0.12, 0.13);
    for (const side of [-1, 1]) for (let k = 0; k < 36; k++) {
      const th = side * (0.08 + k * 0.0075);
      const i = S.spawn(Math.sin(th) * (R + 4.6), H + 5, Math.cos(th) * (R + 4.6), 0, 2, sc);
      S.yaw[i] = th; B.sCd[i] = rnd() * 2;
    }
    for (const side of [-1, 1]) for (let k = 0; k < 10; k++) {
      const i = S.spawn(side * (22 + (k % 5) * 4.2), H + 42, R + 30 + Math.floor(k / 5) * 5, 0, 2, sc);
      S.yaw[i] = 0; B.sCd[i] = rnd() * 2;
    }
    // citizens going about their night inside the city
    for (let k = 0; k < 2200; k++) {
      const p = randomRoadPoint();
      const c = new THREE.Color().setHSL(rnd(), 0.35 + rnd() * 0.4, 0.35 + rnd() * 0.3);
      const i = C.spawn(p[0], 0.15, p[1], 1.2 + rnd() * 0.5, 0, c);
      pickWander(C, i);
    }
    // initial horde
    for (let k = 0; k < 1800; k++) spawnZombie(true);
    B.support = createSupport({
      scene, camera, R, H, fx, sound, groundAt, say,
      alive: (j) => B.Z.state[j] === 1,
      pos: (j, v) => v.set(B.Z.x[j], B.Z.y[j], B.Z.z[j]),
      blast: (x, y, z, s) => blast(x, y, z, s),
      // random live zombie within range of `from` (optionally beyond minD and in front of `fwd`)
      pickZombie: (from, range, minD = 10, fwd = null) => {
        for (let k = 0; k < 14; k++) {
          const j = Math.floor(rnd() * B.Z.hi);
          if (B.Z.state[j] !== 1) continue;
          const dx = B.Z.x[j] - from.x, dz = B.Z.z[j] - from.z, d = Math.hypot(dx, dz);
          if (d > range || d < minD) continue;
          if (fwd && (dx * fwd.x + dz * fwd.z) / (d * Math.hypot(fwd.x, fwd.z) || 1) < 0.35) continue;
          return j;
        }
        return -1;
      },
      hit: (j, p, chance, heavy) => {
        if (B.Z.state[j] !== 1) { fx.impact(p.x, groundAt(p.x, p.z) + 0.2, p.z, false); return; }
        if (rnd() < chance) {
          fx.impact(p.x, p.y, p.z, true);
          if (heavy && rnd() < 0.5) B.Z.ragdoll(j, (rnd() - 0.5) * 6, 3 + rnd() * 3, (rnd() - 0.5) * 6); else B.Z.die(j);
          B.kills++;
        } else { fx.impact(p.x, groundAt(p.x, p.z) + 0.2, p.z, false); if (heavy) fx.dust(p.x, groundAt(p.x, p.z), p.z, 0.8); }
      },
    });
    hud.root.style.display = 'block'; hud.banner.style.opacity = 0; hud.count.textContent = '';
    say(scenario === 'win' ? 'Đợt tấn công đầu tiên — giữ vững tường thành!' : 'Đợt tấn công đầu tiên — giữ vững tường thành!');
    at(6, () => { spawnMutants(); say('Phát hiện người đột biến mang bom đang lao về cổng chính!'); });
    sound.siren(false);
  }

  const at = (dt, fn) => B.events.push({ at: B.t + dt, fn });
  const say = (s) => { hud.phase.textContent = s; };

  function randomRoadPoint() {
    for (;;) {
      const k = Math.round((rnd() - 0.5) * 2 * 9) * G, t = (rnd() - 0.5) * 2 * (R - 60);
      const off = (rnd() - 0.5) * 9;
      const p = rnd() < 0.5 ? [k + off, t] : [t, k + off];
      if (Math.hypot(p[0], p[1]) < R - 60) return p;
    }
  }
  function pickWander(cr, i) {
    let kx, kz;
    do { kx = Math.round(cr.x[i] / G) + Math.round((rnd() - 0.5) * 6); kz = Math.round(cr.z[i] / G) + Math.round((rnd() - 0.5) * 6); } while (Math.hypot(kx * G, kz * G) > R - 80);
    cr.tx[i] = kx * G; cr.tz[i] = kz * G; cr.leg[i] = 0;
  }

  /* ---------------- spawning ---------------- */
  const zCols = [[0.3, 0.33, 0.27], [0.36, 0.33, 0.28], [0.26, 0.27, 0.25], [0.4, 0.38, 0.33], [0.22, 0.24, 0.2]].map((c) => new THREE.Color(...c));
  function spawnZombie(initial) {
    const th = (rnd() - 0.5) * 1.5;
    const d = initial ? R + 40 + rnd() * 600 : B.gateOpen ? R + 160 + rnd() * 350 : R + 500 + rnd() * 450;
    const runner = rnd() < 0.25;
    const i = B.Z.spawn(Math.sin(th) * d, 0, Math.cos(th) * d, runner ? 6.5 + rnd() * 2 : 2.4 + rnd() * 2.5, 1, zCols[Math.floor(rnd() * zCols.length)]);
    if (i < 0) return;
    B.zStage[i] = 0; B.zOff[i] = (rnd() - 0.5) * 26; B.zChase[i] = -1;
    if (rnd() < 0.35) { B.Z.tx[i] = (rnd() - 0.5) * 34; B.Z.tz[i] = R + 47 + rnd() * 12; }
    else { const tt = th * 0.55 + (rnd() - 0.5) * 0.25; const rr = R + 22 + rnd() * 18; B.Z.tx[i] = Math.sin(tt) * rr; B.Z.tz[i] = Math.cos(tt) * rr; }
  }
  function spawnMutants() {
    const mc = new THREE.Color(0.32, 0.1, 0.08);
    for (let k = 0; k < B.mutantsTotal; k++) {
      const x = (k - (B.mutantsTotal - 1) / 2) * 46 + (rnd() - 0.5) * 10;
      const i = B.M.spawn(k === 0 ? 0 : x, 0, R + 240 + k * 22 + rnd() * 20, k === 0 ? 6.2 : 5.4 + rnd() * 0.8, 4, mc);
      B.mBomb[i] = 1; B.M.hp[i] = 7;
      B.M.tx[i] = k === 0 ? 0 : (rnd() - 0.5) * 14; B.M.tz[i] = R + 41;
      if (k === 0) B.mLeader = i;
    }
    if (B.scenario === 'lose') B.M.setColor(B.mLeader, new THREE.Color(0.12, 0.12, 0.13)); // armoured carrier
  }
  function spawnRaider() {
    const i = B.RA.spawn((rnd() - 0.5) * 16, 0, R + 30, 4.5 + rnd(), 0, new THREE.Color(0.3, 0.08, 0.06));
    if (i < 0) return;
    B.RA.leg[i] = 9; // 9 = still in the gate passage
    B.RA.hp[i] = 8;
    B.raCd[i] = 1.5 + rnd() * 3;
  }

  /* ---------------- explosions & impulses ---------------- */
  function impulse(x, y, z, rad, str) {
    for (const cr of [B.Z, B.M, B.S, B.C, B.RA]) {
      for (let i = 0; i < cr.hi; i++) {
        const st = cr.state[i]; if (!st) continue;
        const dx = cr.x[i] - x, dy = cr.y[i] + 1 - y, dz = cr.z[i] - z;
        const d = Math.hypot(dx, dy, dz);
        if (d > rad || d < 0.01) continue;
        const k = 1 - d / rad;
        if (cr === B.M && i === B.mLeader && B.scenario === 'lose' && B.phase === 'approach') continue; // armoured leader shrugs it off
        if (st === 1 && cr === B.Z) B.kills++;
        if (cr === B.M && B.mBomb[i] && st !== 4) at(0.4 + rnd() * 0.5, () => mutantBlast(i)); // chain reaction
        cr.ragdoll(i, (dx / d) * str * k * (0.8 + rnd() * 0.6), str * k * (0.6 + rnd() * 0.6) + 4, (dz / d) * str * k * (0.8 + rnd() * 0.6));
        if (k > 0.5) B.fx.impact(cr.x[i], cr.y[i] + 1, cr.z[i], true);
      }
    }
  }
  function blast(x, y, z, s, opts = {}) {
    B.fx.explode(x, y, z, s, { onImpulse: impulse, ...opts });
    sound.boom(s, camera.position.distanceTo(V3(x, y, z)));
  }
  function mutantBlast(i) {
    if (!B.mBomb[i]) return;
    B.mBomb[i] = 0;
    blast(B.M.x[i], B.M.y[i] + 1, B.M.z[i], 2.6);
  }

  /* ---------------- gate destruction (lose scenario) ---------------- */
  function detonateGate() {
    const g = wall.gate, gz = R;
    B.detT = B.t; B.phase = 'breach';
    say('CỔNG THÀNH ĐÃ BỊ PHÁ HỦY!');
    hud.count.textContent = '';
    if (B.bomb) { scene.remove(B.bomb); B.bomb = null; }
    g.door.visible = false; g.innerDoor.visible = false; g.seam.visible = false; g.slatsMesh.visible = false; g.metalMesh.visible = false;
    for (const l of g.redLights) l.visible = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    g.partsMesh.setMatrixAt(g.lintelIdx, zero); g.partsMesh.setMatrixAt(g.lintelIdx + 1, zero); g.partsMesh.instanceMatrix.needsUpdate = true;
    B.gateOpen = true;
    blast(0, 3, gz + 39, 9, { debrisCount: 60 });
    // the blast door tears into steel plates hurled into the city and back across the field
    const steel = new THREE.Color(0.3, 0.31, 0.33), conc = new THREE.Color(0.75, 0.73, 0.69);
    for (let k = 0; k < 110; k++) {
      const x = (rnd() - 0.5) * 34, y = rnd() * (H + 4);
      const inward = rnd() < 0.75;
      const v = V3(x * (0.6 + rnd()), 6 + rnd() * 30, inward ? -(30 + rnd() * 70) : 15 + rnd() * 30);
      B.fx.debris.spawn(V3(x, y, inward ? gz - 6 : gz + 36), v, V3(1.5 + rnd() * 4, 1.5 + rnd() * 4, 0.35 + rnd() * 0.4), steel.clone().multiplyScalar(0.6 + rnd() * 0.6), { spin: 6, hot: rnd() < 0.4 ? 1 : 0 });
    }
    // the lintel bridge collapses in concrete blocks
    for (let k = 0; k < 170; k++) {
      const p = V3((rnd() - 0.5) * 36, H + 6 + rnd() * 20, gz + 3 + rnd() * 34);
      const v = V3((rnd() - 0.5) * 30, rnd() * 18, (rnd() - 0.5) * 50);
      const s = 0.6 + rnd() * rnd() * 4;
      B.fx.debris.spawn(p, v, V3(s * (0.7 + rnd()), s * (0.5 + rnd() * 0.6), s * (0.7 + rnd())), conc.clone().multiplyScalar(0.55 + rnd() * 0.5), { spin: 4, hot: rnd() < 0.2 ? 0.8 : 0 });
    }
    // secondary blasts in the towers, then a burning breach
    at(0.5, () => blast(-24, H * 0.6, gz + 44, 3.2));
    at(1.1, () => blast(26, 12, gz + 46, 2.6));
    at(1.8, () => blast(0, H + 14, gz + 20, 2.2));
    B.fx.addEmitter(0, 1, gz + 30, 14, 40, 260);
    B.fx.addEmitter(-28, H + 30, gz + 40, 4, 10, 200);
    B.fx.addEmitter(30, 20, gz + 44, 5, 10, 200);
    B.fx.addEmitter(0, 4, gz + 20, 18, 30, 300, { fire: false, wind: 3 });
    // scorch mark
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(0.6, 'rgba(10,8,6,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 256, 256);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sm.rotation.x = -Math.PI / 2; sm.position.set(0, 0.25, gz + 30); scene.add(sm);
    sound.siren(true);
    at(4, () => { say('Thành phố thất thủ — zombie và quân đột biến tràn vào trong thành!'); B.phase = 'invasion'; });
    at(15, () => { B.burnStart = B.t; B.nextBurst = B.t; say('Hỏa hoạn lan rộng — các tòa nhà lần lượt phát nổ!'); });
    at(25, () => { B.blackStart = B.t; say('Lưới điện sụp đổ — thành phố chìm vào bóng tối!'); });
    at(50, () => {
      B.collapseStart = B.t; B.nextCollapse = B.t; say('Các tòa tháp bắt đầu sụp đổ!');
      // fall order: from the breach inward, the HQ last
      const tall = city.buildings.filter((e) => e.top > 40 && !e.hq).sort((a, b) => Math.hypot(a.x, a.z - R) - Math.hypot(b.x, b.z - R));
      B.queue = tall;
      B.queue.push(city.buildings.find((e) => e.hq));
      // the sea of fire: thousands of fires in streets and on rooftops
      const pts = [];
      for (let k = 0; k < 1600; k++) { const p = randomRoadPoint(); pts.push([p[0], 0.8, p[1], 1 + rnd() * 1.8]); }
      for (const e of city.buildings) if (rnd() < 0.5) pts.push([e.x + (rnd() - 0.5) * e.foot * 0.5, e.top + 1, e.z + (rnd() - 0.5) * e.foot * 0.5, 2 + rnd() * 2]);
      B.cityFire = { value: 0 };
      const cf = buildFires(scene, pts, R, { uFire: B.cityFire, lights: false });
      B.cityFireMats = [cf.fireMat, cf.smokeMat];
      cf.smokeMat.uniforms.uSmoke.value = 0.5; cf.smokeMat.uniforms.uCol.value.setRGB(0.05, 0.035, 0.03);
    });
    for (let k = 0; k < 18; k++) at(3 + k * 1.4, spawnRaider);
    // the crowd massed in front of the gate surges through the breach
    for (let w = 0; w < 10; w++) at(2.5 + w * 1.5, () => {
      for (let k = 0; k < 90; k++) {
        const i = B.Z.spawn((rnd() - 0.5) * 160, 0, R + 60 + rnd() * 160, 6 + rnd() * 3, 1, zCols[Math.floor(rnd() * zCols.length)]);
        if (i >= 0) { B.zStage[i] = 1; B.zOff[i] = (rnd() - 0.5) * 26; B.zChase[i] = -1; }
      }
    });
  }

  /* ---------------- per-frame ---------------- */
  function update(dt, t) {
    if (!B) return;
    B.t += dt; B.frame++;
    const T = B.t;
    for (let i = B.events.length - 1; i >= 0; i--) if (B.events[i].at <= T) { const e = B.events[i]; B.events.splice(i, 1); e.fn(); }

    // keep the horde coming
    if (B.spawning) {
      let outside = 0;
      for (let i = 0; i < B.Z.hi; i++) if (B.Z.state[i] === 1 && B.zStage[i] < 2) outside++;
      const want = Math.round((B.phase === 'invasion' || B.phase === 'breach' ? 3600 : 3000) * (api.budget ?? 1));
      for (let k = 0; k < 30 && outside < want; k++, outside++) spawnZombie(false);
    }
    if (B.scenario === 'win' && T > 70 && B.spawning) { B.spawning = false; say('Đợt tấn công đang suy yếu — tiếp tục quét sạch!'); }

    const zGrid = new Map(), cGrid = new Map();
    const key = (x, z) => ((Math.floor(x / 20) + 500) * 1000 + Math.floor(z / 20) + 500);
    if (B.gateOpen) {
      for (let i = 0; i < B.C.hi; i++) if (B.C.state[i] === 1) { const k = key(B.C.x[i], B.C.z[i]); (cGrid.get(k) || cGrid.set(k, []).get(k)).push(i); }
      for (let i = 0; i < B.Z.hi; i++) if (B.Z.state[i] === 1 && B.zStage[i] === 3) { const k = key(B.Z.x[i], B.Z.z[i]); (zGrid.get(k) || zGrid.set(k, []).get(k)).push(i); }
    }
    const near = (grid, cr, x, z, rad) => {
      let best = -1, bd = rad * rad;
      const cx = Math.floor(x / 20), cz = Math.floor(z / 20), rc = Math.ceil(rad / 20);
      for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) {
        const L = grid.get((cx + a + 500) * 1000 + cz + b + 500); if (!L) continue;
        for (const j of L) { const dx = cr.x[j] - x, dz = cr.z[j] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = j; } }
      }
      return best;
    };

    updateZombies(dt, near, cGrid);
    updateMutants(dt);
    updateSoldiers(dt);
    updateRaiders(dt);
    updateRockets(dt);
    B.support.update(dt, T);
    updateCitizens(dt, near, zGrid);
    B.fx.update(dt);
    B.tracers.update(dt);
    for (const cr of [B.Z, B.S, B.M, B.RA, B.C]) cr.commit();

    if (B.gateOpen) updateFall(dt, T);
    // alarm lighting after the breach
    if (B.gateOpen) city.neonRingMat.color.setRGB(3, 0.1, 0.05).multiplyScalar(0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 4)));

    // bomb countdown
    if (B.bomb) {
      const left = Math.max(0, B.bombAt - T);
      hud.count.textContent = left.toFixed(1);
      B.bomb.children[1].visible = Math.sin(T * (8 + (7 - left) * 3)) > 0;
      if (Math.floor(left * 2) !== B.lastBeep) { B.lastBeep = Math.floor(left * 2); sound.beep(); }
      if (left <= 0) detonateGate();
    }

    // victory check
    if (B.scenario === 'win' && !B.endShown && !B.spawning) {
      let alive = 0; for (let i = 0; i < B.Z.hi; i++) if (B.Z.state[i] === 1) alive++;
      if (alive < 25 || T > 115) {
        B.endShown = true; B.phase = 'victory';
        say('Phòng thủ thành công — thành phố an toàn.');
        banner('THÀNH PHỐ ĐÃ ĐƯỢC BẢO VỆ', '#7fe0ff');
        for (let i = 0; i < B.Z.hi; i++) if (B.Z.state[i] === 1) B.Z.die(i);
        for (let k = 0; k < 8; k++) at(k * 0.7, () => flare());
      }
    }
    if (B.scenario === 'lose' && B.phase === 'invasion' && !B.endShown && T - B.detT > 30) { B.endShown = true; banner('THÀNH PHỐ ĐÃ THẤT THỦ', '#ff5a3c'); }

    let zAlive = 0; for (let i = 0; i < B.Z.hi; i++) if (B.Z.state[i] === 1) zAlive++;
    let mAlive = 0; for (let i = 0; i < B.M.hi; i++) if (B.M.state[i] === 1 && B.mBomb[i]) mAlive++;
    let sAlive = 0; for (let i = 0; i < B.S.hi; i++) if (B.S.state[i] === 1) sAlive++;
    hud.stats.innerHTML = `Zombie bị hạ: <b>${B.kills}</b> · Zombie còn lại: <b>${zAlive}</b><br>Người đột biến mang bom: <b>${mAlive}</b>/${B.mutantsTotal} · Lính còn chiến đấu: <b>${sAlive}</b>` +
      (B.gateOpen ? `<br>Dân thường bị lây nhiễm: <b style="color:#9dff6a">${B.infected}</b>` : '');
    sound.horde(Math.min(0.25, zAlive / 12000));
    if (api.director) direct(dt, T);
  }

  /* ---------------- the fall of the city: fires, blackout, collapse, sea of fire ---------------- */
  function updateFall(dt, T) {
    if (B.burnStart !== undefined) {
      U.uBurn.value = Math.min(1, (T - B.burnStart) / 80);
      if (T >= B.nextBurst) { // a random building erupts
        B.nextBurst = T + 1.2 + rnd() * 2;
        const alive = city.buildings.filter((e) => !e.collapsed && e.top > 30);
        const e = alive[Math.floor(rnd() * alive.length)];
        if (e) {
          const a = rnd() * 6.28, y = 6 + rnd() * (e.top - 10);
          const x = e.x + Math.cos(a) * e.foot * 0.5, z = e.z + Math.sin(a) * e.foot * 0.5;
          blast(x, y, z, 1.6 + rnd() * 1.2, { debrisCount: 14, debrisColor: new THREE.Color(0.45, 0.47, 0.5) });
          B.fx.addEmitter(x, y, z, 3 + rnd() * 3, 14, 240, { wind: 2 });
        }
      }
    }
    if (B.blackStart !== undefined) {
      const k = T - B.blackStart;
      U.uBlack.value = k * 24;                               // front sweeps ~1.3 km in a minute
      const pw = Math.max(0, 1 - k / 55);
      U.uPower.value = pw;
      U.uStreet.value = pw;
      city.pointMats[1].uniforms.uK.value = pw;              // traffic
      city.pointMats[2].uniforms.uK.value = pw * 0.9;        // street lights
    }
    if (B.collapseStart !== undefined) {
      const k = Math.min(1, (T - B.collapseStart) / 70);
      if (apocalypse) apocalypse(k);
      if (B.cityFire) B.cityFire.value = Math.min(1.3, (T - B.collapseStart) / 40);
      if (B.queue.length && T >= B.nextCollapse) startCollapse(B.queue.shift());
      if (B.finalWave && B.finalWave.length) {
        B.waveAcc = (B.waveAcc || 0) + dt * 4; // ~4 buildings per second
        while (B.waveAcc >= 1 && B.finalWave.length) { B.waveAcc--; quickCollapse(B.finalWave.pop()); }
      }
    }
    for (let i = B.falling.length - 1; i >= 0; i--) {
      const f = B.falling[i];
      f.t += dt;
      const k = Math.min(1, Math.pow(f.t / f.dur, 1.7));
      city.poseCollapse(f.e, k, f.dx, f.dz);
      if (f.e.hq) for (const h of city.hqExtras) {
        if (h.userData.y0 === undefined) h.userData.y0 = h.position.y;
        h.position.y = h.userData.y0 - f.e.top * 1.08 * k; h.rotation.z = f.dx * 0.25 * k;
        h.visible = h.position.y > 2; h.updateMatrix();
      }
      // pyroclastic dust rolling out from the base, chunks shedding from the falling top
      const rad = f.e.foot * 0.6 + 6;
      const n = (f.e.hq ? 70 : 40) * dt * (1 - k * 0.5);
      for (let j = 0; j < n; j++) {
        const a = rnd() * 6.28, sp = 6 + rnd() * 14 + k * 20;
        B.fx.smoke.emit(f.e.x + Math.cos(a) * rad, 2 + rnd() * 6, f.e.z + Math.sin(a) * rad, Math.cos(a) * sp, 2 + rnd() * 5, Math.sin(a) * sp, 7 + rnd() * 6, 10 + rnd() * 10, { drag: 0.6, grav: 1.5, grow: 3, heat: 0.15 });
      }
      if (rnd() < dt * 12) {
        const topY = f.e.top * (1 - k * 1.08);
        if (topY > 5) B.fx.debris.spawn(V3(f.e.x + (rnd() - 0.5) * f.e.foot, topY, f.e.z + (rnd() - 0.5) * f.e.foot), V3((rnd() - 0.5) * 12, rnd() * 4, (rnd() - 0.5) * 12), V3(1 + rnd() * 3, 0.6 + rnd() * 1.5, 1 + rnd() * 3), new THREE.Color(0.4, 0.42, 0.45).multiplyScalar(0.6 + rnd() * 0.5), { spin: 4, hot: rnd() < 0.3 ? 1 : 0 });
      }
      if (f.t >= f.dur) {
        B.falling.splice(i, 1);
        for (let j = 0; j < 40; j++) B.fx.debris.spawn(V3(f.e.x + (rnd() - 0.5) * rad * 1.6, 2 + rnd() * 10, f.e.z + (rnd() - 0.5) * rad * 1.6), V3((rnd() - 0.5) * 6, 0, (rnd() - 0.5) * 6), V3(2 + rnd() * 6, 1 + rnd() * 3, 2 + rnd() * 6), new THREE.Color(0.35, 0.36, 0.38).multiplyScalar(0.6 + rnd() * 0.5), { spin: 2 });
        B.fx.addEmitter(f.e.x, 2, f.e.z, rad * 0.6, 26, 400, { wind: 3 });
        if (f.e.hq) {
          // final wave: everything still standing gives way
          B.finalWave = city.buildings.filter((e) => !e.collapsed && e.top > 20).sort(() => rnd() - 0.5);
          at(6, () => { banner('THÀNH PHỐ ĐÃ SỤP ĐỔ', '#ff6a3c'); say('Thành phố cuối cùng đã chìm trong biển lửa.'); });
        }
      }
    }
  }
  // lighter-weight collapse for the final wave (no camera focus, smaller charges)
  function quickCollapse(e) {
    if (!e || e.collapsed) return;
    e.collapsed = true;
    const a = rnd() * 6.28;
    B.falling.push({ e, t: 0, dur: 4 + e.top / 40, dx: Math.cos(a), dz: Math.sin(a) });
    if (rnd() < 0.35) blast(e.x, e.top * 0.25, e.z, 1.4);
  }
  function startCollapse(e) {
    if (!e || e.collapsed) return;
    e.collapsed = true;
    const since = B.t - B.collapseStart;
    B.nextCollapse = B.t + (e.hq ? 0 : Math.max(0.35, (4.5 - since * 0.045)) * (0.7 + rnd() * 0.6));
    const a = rnd() * 6.28;
    const f = { e, t: 0, dur: e.hq ? 13 : 7 + e.top / 80, dx: Math.cos(a), dz: Math.sin(a) };
    B.falling.push(f); B.focus = f;
    // demolition-like charges blow out the lower floors, then the structure lets go
    blast(e.x + e.foot * 0.5 * f.dx, e.top * 0.18, e.z + e.foot * 0.5 * f.dz, e.hq ? 5 : 3);
    at(0.4, () => blast(e.x - e.foot * 0.5 * f.dx, e.top * 0.3, e.z - e.foot * 0.5 * f.dz, e.hq ? 4 : 2.2));
    if (e.hq) { at(1.2, () => blast(0, e.top * 0.6, 0, 4)); at(2, () => blast(0, e.top * 0.85, 0, 3.5)); say('Tòa tháp trung tâm đang sụp đổ!'); }
    sound.boom(e.hq ? 9 : 5, camera.position.distanceTo(V3(e.x, e.top * 0.3, e.z)));
  }

  function banner(text, color) { hud.banner.textContent = text; hud.banner.style.color = color; hud.banner.style.opacity = 1; }
  function flare() {
    const x = (rnd() - 0.5) * 300, z = R + 100 + rnd() * 300, y = 120 + rnd() * 80;
    for (let k = 0; k < 160; k++) { const th = rnd() * 6.28, ph = Math.acos(2 * rnd() - 1), sp = 18 + rnd() * 8; B.fx.sparks.emit(x, y, z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp, 1.6 + rnd(), 1.2, { drag: 1.2, grav: -4 }); }
    sound.boom(0.6, 400);
  }

  /* ---------------- zombies ---------------- */
  function moveTo(cr, i, tx, tz, sp, dt) {
    const dx = tx - cr.x[i], dz = tz - cr.z[i], d = Math.hypot(dx, dz);
    if (d < 0.6) return true;
    const st = Math.min(d, sp * dt);
    cr.x[i] += (dx / d) * st; cr.z[i] += (dz / d) * st;
    cr.yaw[i] = Math.atan2(dx, dz);
    return false;
  }
  function blockOutside(cr, i) {
    let x = cr.x[i], z = cr.z[i];
    const ax = Math.abs(x);
    if (z > 0 && ax < 46 && z > R - 12 && z < R + 46) {
      if (ax < 17.5) { if (!B.gateOpen && z < R + 39.5) z = R + 39.5; }
      else z = R + 46;
    } else {
      const r = Math.hypot(x, z);
      if (r < R + 20 && r > R - 10) { x *= (R + 20) / r; z *= (R + 20) / r; }
    }
    cr.x[i] = x; cr.z[i] = z;
  }
  function physicsStates(cr, i, dt) {
    const st = cr.state[i];
    if (st === 2) {
      cr.t[i] += dt; const k = Math.min(1, cr.t[i] / 0.45);
      cr.pitch[i] = -k * k * Math.PI / 2; cr.y[i] = groundAt(cr.x[i], cr.z[i]) + 0.12 * k;
      if (k >= 1) { cr.state[i] = 3; cr.t[i] = 0; }
      cr.writeMatrix(i);
    } else if (st === 3) {
      cr.t[i] += dt;
      if (cr.t[i] > 28 && cr === B.Z) cr.kill(i);
    } else if (st === 4) {
      cr.vy[i] -= 9.81 * dt;
      cr.x[i] += cr.vx[i] * dt; cr.y[i] += cr.vy[i] * dt; cr.z[i] += cr.vz[i] * dt;
      cr.pitch[i] += cr.spin[i * 3] * dt; cr.yaw[i] += cr.spin[i * 3 + 1] * dt; cr.roll[i] += cr.spin[i * 3 + 2] * dt;
      const gy = groundAt(cr.x[i], cr.z[i]);
      if (cr.y[i] <= gy && cr.vy[i] < 0) {
        cr.y[i] = gy + 0.15; cr.state[i] = 3; cr.t[i] = 0;
        cr.pitch[i] = rnd() < 0.5 ? -Math.PI / 2 : Math.PI / 2; cr.roll[i] = 0;
        if (Math.hypot(cr.vx[i], cr.vy[i], cr.vz[i]) > 8) B.fx.impact(cr.x[i], gy + 0.3, cr.z[i], true);
      }
      cr.writeMatrix(i);
    }
  }
  function updateZombies(dt, near, cGrid) {
    const Z = B.Z;
    for (let i = 0; i < Z.hi; i++) {
      const st = Z.state[i]; if (!st) continue;
      if (st !== 1) { physicsStates(Z, i, dt); continue; }
      let stage = B.zStage[i];
      if (stage === 0 && B.gateOpen && Math.abs(Math.atan2(Z.x[i], Z.z[i])) < 0.9 && rnd() < dt * 2) stage = B.zStage[i] = 1;
      const sp = Z.speed[i];
      if (stage === 0) {
        if (moveTo(Z, i, Z.tx[i], Z.tz[i], sp, dt) || Math.hypot(Z.x[i], Z.z[i]) < R + 21) {
          // pressing against the wall: shuffle around, pile up
          if (rnd() < dt * 0.6) { Z.tx[i] += (rnd() - 0.5) * 10; Z.tz[i] += (rnd() - 0.5) * 10; }
        }
        blockOutside(Z, i);
      } else if (stage === 1) {
        if (moveTo(Z, i, B.zOff[i] * 0.5, R + 47, sp * 1.7, dt)) B.zStage[i] = 2;
        blockOutside(Z, i);
      } else if (stage === 2) {
        if (moveTo(Z, i, B.zOff[i] * 0.45, R - 40, sp * 1.5, dt)) { B.zStage[i] = 3; pickWander(Z, i); Z.leg[i] = 0; }
      } else {
        // inside the city: hunt citizens, otherwise roam the street grid
        if ((i + B.frame) % 8 === 0) B.zChase[i] = near(cGrid, B.C, Z.x[i], Z.z[i], 28);
        const c = B.zChase[i];
        if (c >= 0 && B.C.state[c] === 1) {
          moveTo(Z, i, B.C.x[c], B.C.z[c], sp * 1.15, dt);
          if (Math.hypot(B.C.x[c] - Z.x[i], B.C.z[c] - Z.z[i]) < 1.3) infect(c);
        } else if (Z.leg[i] === 0) { if (moveTo(Z, i, Z.x[i], Z.tz[i], sp, dt)) Z.leg[i] = 1; }
        else if (moveTo(Z, i, Z.tx[i] + B.zOff[i] * 0.3, Z.tz[i], sp, dt)) pickWander(Z, i);
        const r = Math.hypot(Z.x[i], Z.z[i]); if (r > R - 14) { Z.x[i] *= (R - 14) / r; Z.z[i] *= (R - 14) / r; }
      }
      Z.y[i] = groundAt(Z.x[i], Z.z[i]);
      Z.writeMatrix(i);
    }
  }
  function infect(c) {
    const C = B.C, x = C.x[c], z = C.z[c];
    B.fx.impact(x, 1.2, z, true);
    C.kill(c);
    const i = B.Z.spawn(x, 0.15, z, 3.5 + rnd() * 2.5, 1, new THREE.Color(0.25, 0.42, 0.2));
    if (i >= 0) { B.zStage[i] = 3; B.zOff[i] = (rnd() - 0.5) * 20; B.zChase[i] = -1; pickWander(B.Z, i); }
    B.infected++;
  }

  /* ---------------- mutants (bomb carriers) ---------------- */
  function updateMutants(dt) {
    const M = B.M;
    for (let i = 0; i < M.hi; i++) {
      const st = M.state[i]; if (!st) continue;
      if (st !== 1) {
        physicsStates(M, i, dt);
        if (st === 2 && B.mBomb[i] && M.t[i] > 0.4) mutantBlast(i);
        continue;
      }
      const leader = i === B.mLeader && B.scenario === 'lose';
      if (leader && B.phase === 'plant') { M.t[i] += dt; if (M.t[i] > 2.6) plantBomb(i); }
      else if (leader && B.phase !== 'approach') { moveTo(M, i, 30, R + 400, 7, dt); }
      else if (moveTo(M, i, M.tx[i], M.tz[i], M.speed[i], dt)) {
        if (leader) { B.phase = 'plant'; M.t[i] = 0; M.setAnim(i, 0, 0, 3); say('Người đột biến đang gài bom vào cổng thành!'); }
        else if (B.mBomb[i]) { mutantBlast(i); M.die(i); }
      }
      // in the winning scenario nobody reaches the door: any carrier that gets close is guaranteed to be cut down
      if (B.scenario === 'win' && M.z[i] < R + 130 && M.state[i] === 1) { M.die(i); B.fx.impact(M.x[i], 1.5, M.z[i], true); }
      blockOutside(M, i);
      M.y[i] = groundAt(M.x[i], M.z[i]);
      M.writeMatrix(i);
    }
  }
  function plantBomb(i) {
    const M = B.M;
    B.mBomb[i] = 0; B.phase = 'countdown';
    M.setAnim(i, 0, 8, 0);
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 1.4), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.6, metalness: 0.4 }));
    box.position.y = 1.1; g.add(box);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.4, 0.2) }));
    led.position.set(0, 1.6, 0.75); g.add(led);
    for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 2, 8), new THREE.MeshStandardMaterial({ color: 0x6b5a3a })); c.rotation.z = Math.PI / 2; c.position.set(0, 0.3 + k * 0.32, 0.78); g.add(c); }
    g.position.set(0, 0, R + 39.2); scene.add(g);
    B.bomb = g; B.bombAt = B.t + 7; B.lastBeep = -1;
    say('BOM ĐÃ ĐƯỢC GÀI! Lính trên tường không thể với tới…');
  }

  /* ---------------- soldiers ---------------- */
  function pickTarget(i) {
    const S = B.S, sx = S.x[i], sz = S.z[i];
    // bomb carriers first
    if (rnd() < 0.65) {
      let best = -1, bd = 360;
      for (let j = 0; j < B.M.hi; j++) if (B.M.state[j] === 1) { const d = Math.hypot(B.M.x[j] - sx, B.M.z[j] - sz); if (d < bd) { bd = d; best = j; } }
      if (best >= 0) { B.sTk[i] = 1; B.sTi[i] = best; return; }
    }
    if (B.gateOpen && rnd() < 0.04) {
      for (let k = 0; k < 6; k++) { const j = Math.floor(rnd() * B.RA.hi); if (B.RA.state[j] === 1 && Math.hypot(B.RA.x[j] - sx, B.RA.z[j] - sz) < 300) { B.sTk[i] = 2; B.sTi[i] = j; return; } }
    }
    for (let k = 0; k < 10; k++) {
      const j = Math.floor(rnd() * B.Z.hi);
      if (B.Z.state[j] !== 1) continue;
      const d = Math.hypot(B.Z.x[j] - sx, B.Z.z[j] - sz);
      if (d < 420 && d > 12) { B.sTk[i] = 0; B.sTi[i] = j; return; }
    }
    B.sTk[i] = -1;
  }
  const _from = V3(), _to = V3();
  function updateSoldiers(dt) {
    const S = B.S;
    for (let i = 0; i < S.hi; i++) {
      const st = S.state[i]; if (!st) continue;
      if (st !== 1) { physicsStates(S, i, dt); continue; }
      B.sRt[i] -= dt; B.sCd[i] -= dt;
      const crowd = B.sTk[i] === 0 ? B.Z : B.sTk[i] === 1 ? B.M : B.sTk[i] === 2 ? B.RA : null;
      if (B.sRt[i] <= 0 || !crowd || crowd.state[B.sTi[i]] !== 1) { pickTarget(i); B.sRt[i] = 0.6 + rnd() * 0.9; }
      const cr = B.sTk[i] === 0 ? B.Z : B.sTk[i] === 1 ? B.M : B.sTk[i] === 2 ? B.RA : null;
      if (cr) {
        const j = B.sTi[i];
        S.yaw[i] = Math.atan2(cr.x[j] - S.x[i], cr.z[j] - S.z[i]);
        if (B.sCd[i] <= 0) {
          if (B.sBurst[i] === 0) B.sBurst[i] = 3 + Math.floor(rnd() * 4);
          B.sBurst[i]--;
          B.sCd[i] = B.sBurst[i] > 0 ? 0.085 : 0.35 + rnd() * 0.6;
          fireShot(i, cr, j);
        }
      }
      S.writeMatrix(i);
    }
  }
  function fireShot(i, cr, j) {
    const S = B.S, yw = S.yaw[i];
    _from.set(S.x[i] + Math.sin(yw) * 1.0, S.y[i] + 1.33, S.z[i] + Math.cos(yw) * 1.0);
    const d = Math.hypot(cr.x[j] - _from.x, cr.z[j] - _from.z);
    const spread = d * 0.006;
    _to.set(cr.x[j] + (rnd() - 0.5) * spread, cr.y[j] + 1.1 * cr.scale + (rnd() - 0.5) * spread, cr.z[j] + (rnd() - 0.5) * spread);
    B.fx.muzzle(_from.x, _from.y, _from.z);
    sound.shot(camera.position.distanceTo(_from));
    const kind = cr === B.Z ? 0 : cr === B.M ? 1 : 2;
    B.tracers.fire(_from, _to, 900, (p) => {
      if (cr.state[j] !== 1) { B.fx.impact(p.x, Math.max(p.y, groundAt(p.x, p.z) + 0.2), p.z, false); return; }
      if (kind === 1 && j === B.mLeader && B.scenario === 'lose') { B.fx.impact(p.x, p.y, p.z, false); return; } // armour
      const chance = kind === 0 ? (B.zStage[j] >= 2 ? 0.08 : 0.3) : kind === 1 ? 0.4 : 0.08;
      if (rnd() < chance) {
        cr.hp[j] -= 1;
        B.fx.impact(p.x, p.y, p.z, true);
        if (cr.hp[j] <= 0) { cr.die(j); if (kind === 0) B.kills++; }
      } else B.fx.impact(p.x, groundAt(p.x, p.z) + 0.2, p.z, false);
    });
  }

  /* ---------------- raiders: mutants with rocket launchers inside the city ---------------- */
  const towers = city.tops.filter((t) => t[1] > 45);
  function updateRaiders(dt) {
    const RA = B.RA;
    for (let i = 0; i < RA.hi; i++) {
      const st = RA.state[i]; if (!st) continue;
      if (st !== 1) { physicsStates(RA, i, dt); continue; }
      if (B.raAim[i] > 0) { // standing, aiming
        B.raAim[i] -= dt;
        if (B.raAim[i] <= 0) { fireRocket(i); RA.setAnim(i, rnd() * 6, 7, 0); }
      } else if (RA.leg[i] === 9) {
        if (moveTo(RA, i, RA.x[i], R - 40, RA.speed[i], dt)) { pickWander(RA, i); RA.leg[i] = 0; }
      } else if (RA.leg[i] === 0) { if (moveTo(RA, i, RA.x[i], RA.tz[i], RA.speed[i], dt)) RA.leg[i] = 1; }
      else if (moveTo(RA, i, RA.tx[i], RA.tz[i], RA.speed[i], dt)) pickWander(RA, i);
      B.raCd[i] -= dt;
      if (B.raCd[i] <= 0 && B.raAim[i] <= 0 && RA.leg[i] !== 9) {
        B.raCd[i] = 5 + rnd() * 5;
        const tg = pickTower(RA.x[i], RA.z[i]);
        if (tg) { B.raAim[i] = 1.2; RA.tgt = RA.tgt || []; RA.tgt[i] = tg; RA.yaw[i] = Math.atan2(tg.x - RA.x[i], tg.z - RA.z[i]); RA.setAnim(i, 0, 0, 2); }
      }
      RA.y[i] = groundAt(RA.x[i], RA.z[i]);
      RA.writeMatrix(i);
    }
  }
  function pickTower(x, z) {
    const cands = towers.filter((t) => Math.hypot(t[0] - x, t[2] - z) < 420);
    if (!cands.length) return null;
    const t = cands[Math.floor(rnd() * cands.length)];
    const dx = x - t[0], dz = z - t[2], d = Math.hypot(dx, dz) || 1;
    const half = t[0] === 0 && t[2] === 0 ? 26 : 13;
    return V3(t[0] + (dx / d) * half, t[1] * (0.25 + rnd() * 0.6), t[2] + (dz / d) * half);
  }
  function fireRocket(i) {
    const RA = B.RA, tg = RA.tgt[i];
    const p = V3(RA.x[i], RA.y[i] + 2.2, RA.z[i]);
    const v = tg.clone().sub(p).normalize().multiplyScalar(110);
    B.rockets.push({ p, v, tg: tg.clone(), from: V3(RA.x[i], 0, RA.z[i]) });
    B.fx.smoke.emit(p.x, p.y, p.z, -v.x * 0.05, 1, -v.z * 0.05, 2, 4, { drag: 2, grav: 1, grow: 2, heat: 0.5 });
    sound.boom(0.25, camera.position.distanceTo(p));
  }
  function updateRockets(dt) {
    for (let k = B.rockets.length - 1; k >= 0; k--) {
      const r = B.rockets[k];
      const step = r.v.length() * dt;
      const left = r.p.distanceTo(r.tg);
      r.p.addScaledVector(r.v, Math.min(1, left / step) * dt);
      B.fx.sparks.emit(r.p.x, r.p.y, r.p.z, 0, 0, 0, 0.08, 1.4, { drag: 0, grav: 0 });
      B.fx.smoke.emit(r.p.x, r.p.y, r.p.z, (rnd() - 0.5), (rnd() - 0.5), (rnd() - 0.5), 2.5 + rnd(), 1.6, { drag: 1, grav: 0.4, grow: 2.5, heat: 0.15 });
      if (left <= step) {
        B.rockets.splice(k, 1);
        blast(r.tg.x, r.tg.y, r.tg.z, 1.7, { debrisCount: 8, debrisColor: new THREE.Color(0.4, 0.42, 0.45) });
        B.fx.addEmitter(r.tg.x, r.tg.y, r.tg.z, 4, 16, 160, { wind: 2 });
        // shattered glass raining down from the facade
        const out = V3(r.from.x - r.tg.x, 0, r.from.z - r.tg.z).normalize();
        for (let s = 0; s < 40; s++) {
          const sz = 0.2 + rnd() * 0.9;
          B.fx.debris.spawn(V3(r.tg.x + (rnd() - 0.5) * 8, r.tg.y + (rnd() - 0.5) * 6, r.tg.z + (rnd() - 0.5) * 8),
            V3(out.x * (4 + rnd() * 10) + (rnd() - 0.5) * 4, rnd() * 4, out.z * (4 + rnd() * 10) + (rnd() - 0.5) * 4),
            V3(sz, 0.04, sz * (0.6 + rnd())), new THREE.Color(0.55, 0.75, 0.9).multiplyScalar(0.5 + rnd()), { spin: 10 });
        }
      }
    }
  }

  /* ---------------- citizens ---------------- */
  function updateCitizens(dt, near, zGrid) {
    const C = B.C;
    for (let i = 0; i < C.hi; i++) {
      const st = C.state[i]; if (!st) continue;
      if (st !== 1) { physicsStates(C, i, dt); continue; }
      let fleeing = false;
      if (B.gateOpen && (i + B.frame) % 6 === 0) C.hp[i] = near(zGrid, B.Z, C.x[i], C.z[i], 24) + 2; // cache nearest zombie (+2 so 0 = none)
      const zi = (C.hp[i] | 0) - 2;
      if (B.gateOpen && zi >= 0 && B.Z.state[zi] === 1) {
        const dx = C.x[i] - B.Z.x[zi], dz = C.z[i] - B.Z.z[zi], d = Math.hypot(dx, dz) || 1;
        C.x[i] += (dx / d) * 4.8 * dt; C.z[i] += (dz / d) * 4.8 * dt; C.yaw[i] = Math.atan2(dx, dz);
        fleeing = true;
      } else if (C.leg[i] === 0) { if (moveTo(C, i, C.x[i], C.tz[i], C.speed[i], dt)) C.leg[i] = 1; }
      else if (moveTo(C, i, C.tx[i], C.tz[i], C.speed[i], dt)) pickWander(C, i);
      if (fleeing !== (C.anim[i * 4 + 1] > 8)) C.setAnim(i, C.anim[i * 4], fleeing ? 11 : 6, 0);
      const r = Math.hypot(C.x[i], C.z[i]); if (r > R - 16) { C.x[i] *= (R - 16) / r; C.z[i] *= (R - 16) / r; }
      C.y[i] = 0.15;
      C.writeMatrix(i);
    }
  }

  /* ---------------- cinematic director ---------------- */
  const camP = V3(), camT = V3();
  function direct(dt, T) {
    let p, tg, k = 1.4;
    const det = B.detT >= 0 ? T - B.detT : -1;
    const wallPOV = () => { const a = 0.2 - T * 0.004; return [V3(Math.sin(a) * (R - 16), H + 19, Math.cos(a) * (R - 16)), V3(0, 0, R + 190)]; };
    const leaderAlive = B.mLeader >= 0 && B.M.state[B.mLeader] === 1;
    if (B.scenario === 'lose' && det >= 0) {
      if (det < 6) { p = V3(-150, H + 28, R + 170); tg = V3(0, 18, R + 38); k = 3; }
      else if (det < 13) { p = V3(190, 120, R + 320); tg = V3(0, 25, R + 10); }
      else if (det < 32) { p = V3(55, 30, R - 175); tg = V3(0, 14, R - 15); }
      else if (B.focus && B.focus.t < B.focus.dur + 4) {
        const e = B.focus.e, out = V3(e.x, 0, e.z - R * 0.25); if (out.lengthSq() < 1) out.set(0, 0, 1); out.normalize();
        const dist = e.top * 1.25 + 140;
        p = V3(e.x + out.x * dist + out.z * dist * 0.35, e.top * 0.45 + 50, e.z + out.z * dist - out.x * dist * 0.35); tg = V3(e.x, e.top * 0.35, e.z); k = 1.2;
      }
      else if (det < 50) { const a = (det - 32) * 0.035; p = V3(Math.sin(a) * 300, 150 + Math.sin(det * 0.05) * 40, 180 + Math.cos(a) * 300); tg = V3(0, 70, 200); k = 0.8; }
      else { const a = det * 0.025; p = V3(Math.sin(a) * 780, 330, Math.cos(a) * 780); tg = V3(0, 90, 0); k = 0.6; }
    } else if (B.phase === 'plant' || B.phase === 'countdown') {
      p = V3(-95, H - 10, R + 150); tg = V3(0, 8, R + 40);
    } else if (B.phase === 'victory') {
      const a = T * 0.04; p = V3(Math.sin(a) * 520, 260, R + 200 + Math.cos(a) * 420); tg = V3(0, 30, R + 40); k = 0.8;
    } else if (T < 13) { [p, tg] = wallPOV(); }
    else if (T < 24) { p = V3(150, 38, R + 340); tg = V3(0, 14, R + 80); }
    else {
      // follow the most advanced bomb carrier
      let f = -1, fz = 1e9;
      for (let j = 0; j < B.M.hi; j++) if (B.M.state[j] === 1 && B.M.z[j] < fz) { fz = B.M.z[j]; f = j; }
      if (B.scenario === 'lose' && leaderAlive) f = B.mLeader;
      if (f >= 0) { p = V3(B.M.x[f] + 22, 16, B.M.z[f] + 38); tg = V3(B.M.x[f], 3, B.M.z[f] - 6); }
      else { p = V3(260, 170, R + 480); tg = V3(0, 0, R + 150); k = 0.9; }
    }
    if (!camP.lengthSq()) { camP.copy(camera.position); camT.copy(controls.target); }
    const a = 1 - Math.exp(-dt * k);
    camP.lerp(p, a); camT.lerp(tg, a);
    camera.position.copy(camP); controls.target.copy(camT);
  }
  api.state = () => B;
  api.resetDirector = () => { camP.set(0, 0, 0); api.director = true; syncDirBtn(); };

  return api;
}
