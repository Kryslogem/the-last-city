import * as THREE from 'three';
import { Tracers } from './fx.js';

const rnd = Math.random;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const G = 9.81;

/**
 * Fire support for the defenders:
 *  - heavy twin-barrel machine-gun turrets on the wall walk
 *  - artillery cannons lobbing ballistic shells into the horde
 *  - gunship aircraft making strafing runs with autocannons and rockets
 * helpers: { scene, camera, R, H, fx, sound, pickZombie(from, range), hit(j, point, chance), blast(x,y,z,scale) }
 */
export function createSupport(h) {
  const { scene, R, H, fx, sound } = h;
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.45, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2023, roughness: 0.5, metalness: 0.7 });
  const heavyTracers = new Tracers(scene, 500, { color: new THREE.Color(7, 1.6, 0.6), width: 0.22, length: 9 });
  const camDist = (p) => h.camera.position.distanceTo(p);

  /* ---------------- machine-gun turrets ---------------- */
  const turrets = [];
  for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
    const th = side * (0.1 + k * 0.055);
    const base = new THREE.Group();
    base.position.set(Math.sin(th) * (R + 0.5), H + 4, Math.cos(th) * (R + 0.5));
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 1.4, 16), dark); ped.position.y = 0.7; base.add(ped);
    const yaw = new THREE.Group(); yaw.position.y = 1.6; base.add(yaw);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 2.6), metal); yaw.add(head);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(3, 1.8, 0.25), dark); shield.position.set(0, 0.2, 1.35); yaw.add(shield);
    const pitch = new THREE.Group(); pitch.position.set(0, 0.1, 1.2); yaw.add(pitch);
    const barrels = [];
    for (const bx of [-0.35, 0.35]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.4, 10), dark);
      b.rotation.x = Math.PI / 2; b.position.set(bx, 0, 1.7); pitch.add(b); barrels.push(b);
    }
    for (const m of [ped, head, shield, ...barrels]) { m.castShadow = true; }
    scene.add(base);
    turrets.push({ base, yaw, pitch, barrels, cd: rnd(), tgt: -1, rt: 0, burst: 0, recoil: 0 });
  }

  /* ---------------- artillery ---------------- */
  const guns = [];
  for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
    const th = side * (0.42 + k * 0.08);
    const base = new THREE.Group();
    base.position.set(Math.sin(th) * (R + 0.5), H + 4, Math.cos(th) * (R + 0.5));
    base.rotation.y = th;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 2.2, 20), metal); turret.position.y = 1.1; base.add(turret);
    const house = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.4, 5), dark); house.position.y = 3.2; base.add(house);
    const pivot = new THREE.Group(); pivot.position.set(0, 3.4, 2.2); base.add(pivot);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 11, 14), dark); barrel.rotation.x = Math.PI / 2; barrel.position.z = 5.5; pivot.add(barrel);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12), metal); brake.rotation.x = Math.PI / 2; brake.position.z = 11; pivot.add(brake);
    pivot.rotation.x = -0.35;
    for (const m of [turret, house, barrel, brake]) m.castShadow = true;
    scene.add(base);
    guns.push({ base, pivot, barrel, cd: 3 + rnd() * 4, recoil: 0 });
  }
  const shells = [];

  /* ---------------- gunships ---------------- */
  const crafts = [];
  const hull = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.35, metalness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1820, roughness: 0.05, metalness: 0.9, emissive: 0x0a3040, emissiveIntensity: 0.6 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 4, 6) });
  const navR = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.2, 0.1) });
  const navG = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 6, 0.6) });
  function makeGunship() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 11, 6, 14).rotateX(Math.PI / 2), hull); g.add(body);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass); canopy.position.set(0, 0.7, 4.2); canopy.scale.set(0.9, 0.7, 1.6); g.add(canopy);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(15, 0.3, 3.2), hull); wing.position.set(0, -0.2, -0.5); g.add(wing);
    for (const s of [-1, 1]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 4.5, 14).rotateX(Math.PI / 2), hull); nac.position.set(s * 5.4, 0, -0.6); g.add(nac);
      const ex = new THREE.Mesh(new THREE.CircleGeometry(0.75, 14), glow); ex.position.set(s * 5.4, 0, -2.9); ex.rotation.y = Math.PI; g.add(ex);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 2.2), hull); fin.position.set(s * 1.5, 1.4, -6); fin.rotation.z = s * 0.3; g.add(fin);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 2.6), dark); pod.position.set(s * 3, -0.7, 0.4); g.add(pod);
      const nl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), s < 0 ? navR : navG); nl.position.set(s * 7.5, -0.2, -0.5); g.add(nl);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.22, 1.6), hull); tail.position.set(0, 0.4, -6.6); g.add(tail);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8).rotateX(Math.PI / 2), dark); gun.position.set(0, -1.4, 4.6); g.add(gun);
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 8) })); strobe.position.set(0, 1.6, -5); g.add(strobe);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.scale.setScalar(1.6);
    g.userData.strobe = strobe;
    scene.add(g);
    return g;
  }
  let craftsSpawned = false;
  function spawnCrafts() {
    craftsSpawned = true;
    for (let k = 0; k < 3; k++) {
      const g = makeGunship();
      crafts.push({ g, ph: k * 2.1, dir: k % 2 ? 1 : -1, cd: 0, burst: 0, rocketCd: 2 + k, prev: V3(), roll: 0, enter: 0 });
    }
    h.say && h.say('Phi đội yểm trợ đã tới — bắn phá đội hình zombie!');
  }

  const _a = V3(), _b = V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = V3(0, 1, 0);
  const rockets = [];

  function update(dt, T) {
    // turrets
    for (const t of turrets) {
      t.cd -= dt; t.rt -= dt; t.recoil = Math.max(0, t.recoil - dt * 8);
      t.base.getWorldPosition(_a); _a.y += 1.7;
      if (t.rt <= 0 || t.tgt < 0 || !h.alive(t.tgt)) { t.tgt = h.pickZombie(_a, 520); t.rt = 1.2 + rnd(); }
      if (t.tgt >= 0) {
        const p = h.pos(t.tgt, _b);
        const dx = p.x - _a.x, dz = p.z - _a.z, dy = p.y + 1 - _a.y, dh = Math.hypot(dx, dz);
        const wantYaw = Math.atan2(dx, dz), wantPitch = -Math.atan2(dy, dh);
        t.yaw.rotation.y += Math.atan2(Math.sin(wantYaw - t.yaw.rotation.y), Math.cos(wantYaw - t.yaw.rotation.y)) * Math.min(1, dt * 6);
        t.pitch.rotation.x += (wantPitch - t.pitch.rotation.x) * Math.min(1, dt * 6);
        if (t.cd <= 0) {
          if (t.burst <= 0) t.burst = 8 + Math.floor(rnd() * 10);
          t.burst--; t.cd = t.burst > 0 ? 0.07 : 0.6 + rnd() * 0.6;
          t.recoil = 1;
          const muzzle = V3(0, 0, 3.4).applyEuler(new THREE.Euler(t.pitch.rotation.x, t.yaw.rotation.y, 0, 'YXZ')).add(_a);
          fx.muzzle(muzzle.x, muzzle.y, muzzle.z); fx.muzzle(muzzle.x, muzzle.y, muzzle.z);
          if (rnd() < 0.3) fx.smoke.emit(muzzle.x, muzzle.y, muzzle.z, 0, 1, 0, 1.5, 1.2, { drag: 2, grav: 1, grow: 2, heat: 0 });
          const target = p.clone(); target.y += 1; const sp = dh * 0.004;
          target.x += (rnd() - 0.5) * sp; target.z += (rnd() - 0.5) * sp;
          const j = t.tgt;
          heavyTracers.fire(muzzle, target, 1000, (q) => { h.hit(j, q, 0.55, true); });
          sound.shot(camDist(muzzle) * 0.7);
        }
      }
      for (const b of t.barrels) b.position.z = 1.7 - t.recoil * 0.35;
    }

    // artillery
    for (const g of guns) {
      g.cd -= dt; g.recoil = Math.max(0, g.recoil - dt * 1.5);
      g.barrel.position.z = 5.5 - g.recoil * 1.4;
      if (g.cd <= 0) {
        g.base.getWorldPosition(_a);
        const tgt = h.pickZombie(_a, 900, 180);
        if (tgt < 0) { g.cd = 1; continue; }
        g.cd = 4.5 + rnd() * 3; g.recoil = 1;
        const p = h.pos(tgt, V3());
        p.x += (rnd() - 0.5) * 10; p.z += (rnd() - 0.5) * 10;
        const flight = 2.2 + p.distanceTo(_a) / 600;
        // muzzle in world space
        const muzzle = V3(0, 3.4, 2.2 + 11.5);
        g.base.localToWorld(muzzle);
        const v = p.clone().sub(muzzle).divideScalar(flight); v.y += 0.5 * G * flight;
        // aim barrel along launch direction (yaw of base fixed; tilt pivot to elevation)
        const yawWorld = Math.atan2(v.x, v.z);
        g.base.rotation.y = yawWorld;
        g.pivot.rotation.x = -Math.atan2(v.y, Math.hypot(v.x, v.z));
        shells.push({ p: muzzle.clone(), v, t: 0 });
        // muzzle blast: flash, smoke ring, shake
        for (let k = 0; k < 40; k++) fx.fire.emit(muzzle.x, muzzle.y, muzzle.z, v.x * 0.12 + (rnd() - 0.5) * 8, v.y * 0.12 + (rnd() - 0.5) * 8, v.z * 0.12 + (rnd() - 0.5) * 8, 0.25 + rnd() * 0.25, 2.5, { drag: 4, grav: 2, grow: 1 });
        for (let k = 0; k < 24; k++) fx.smoke.emit(muzzle.x, muzzle.y, muzzle.z, v.x * 0.05 + (rnd() - 0.5) * 6, (rnd() - 0.2) * 4, v.z * 0.05 + (rnd() - 0.5) * 6, 3 + rnd() * 3, 3.5, { drag: 1.5, grav: 0.8, grow: 2.5, heat: 0.2 });
        const d = camDist(muzzle);
        fx.shake = Math.max(fx.shake, Math.min(0.8, 30 / (d + 20)));
        sound.boom(0.7, d);
      }
    }
    for (let k = shells.length - 1; k >= 0; k--) {
      const s = shells[k];
      s.v.y -= G * dt; s.p.addScaledVector(s.v, dt); s.t += dt;
      fx.sparks.emit(s.p.x, s.p.y, s.p.z, 0, 0, 0, 0.06, 1.3, { drag: 0, grav: 0 });
      if (rnd() < 0.7) fx.smoke.emit(s.p.x, s.p.y, s.p.z, 0, 0.3, 0, 1.6, 0.9, { drag: 1, grav: 0.3, grow: 2, heat: 0 });
      if (s.p.y <= h.groundAt(s.p.x, s.p.z) + 0.3 || s.t > 12) { shells.splice(k, 1); h.blast(s.p.x, Math.max(0.5, s.p.y), s.p.z, 1.5); }
    }

    // gunships arrive after ~14 s and keep strafing
    if (!craftsSpawned && T > 14) spawnCrafts();
    for (const c of crafts) {
      c.enter = Math.min(1, c.enter + dt * 0.12);
      const a = T * 0.11 * c.dir + c.ph;
      const cx = 0, cz = R + 360;
      const rx = 430, rz = 250;
      // fly in from the city side, then settle onto the racetrack over the horde
      const tx = cx + Math.cos(a) * rx, tz = cz + Math.sin(a) * rz, ty = 85 + Math.sin(T * 0.4 + c.ph) * 18;
      _a.set(tx, ty, tz).lerp(V3(0, 220, 0), 1 - c.enter);
      c.prev.copy(c.g.position);
      c.g.position.copy(_a);
      const vel = _b.copy(c.g.position).sub(c.prev);
      if (vel.lengthSq() > 1e-6) {
        const yaw = Math.atan2(vel.x, vel.z);
        const turn = Math.atan2(Math.sin(yaw - (c.lastYaw ?? yaw)), Math.cos(yaw - (c.lastYaw ?? yaw))) / Math.max(dt, 1e-3);
        c.lastYaw = yaw;
        c.roll += (Math.max(-0.7, Math.min(0.7, -turn * 1.2)) - c.roll) * Math.min(1, dt * 2);
        c.g.rotation.set(-Math.atan2(vel.y, Math.hypot(vel.x, vel.z)) + 0.12, yaw, c.roll, 'YXZ');
      }
      c.g.userData.strobe.visible = Math.sin(T * 9 + c.ph) > 0.7;
      if (c.enter < 1) continue;
      // autocannon at zombies ahead and below
      c.cd -= dt; c.rocketCd -= dt;
      const fwd = V3(0, 0, 1).applyQuaternion(c.g.quaternion);
      if (c.cd <= 0) {
        const tg = h.pickZombie(c.g.position, 320, 0, fwd);
        if (tg >= 0) {
          if (c.burst <= 0) c.burst = 10 + Math.floor(rnd() * 10);
          c.burst--; c.cd = c.burst > 0 ? 0.06 : 0.8 + rnd();
          const muzzle = V3(0, -1.4 * 1.6, 6.5 * 1.6).applyQuaternion(c.g.quaternion).add(c.g.position);
          const p = h.pos(tg, V3()); p.y += 0.8;
          fx.muzzle(muzzle.x, muzzle.y, muzzle.z);
          heavyTracers.fire(muzzle, p, 1100, (q) => { h.hit(tg, q, 0.6, true); if (rnd() < 0.3) fx.dust(q.x, h.groundAt(q.x, q.z), q.z, 1.2); });
          sound.shot(camDist(muzzle) * 0.8);
        } else c.cd = 0.3;
      }
      if (c.rocketCd <= 0) {
        const tg = h.pickZombie(c.g.position, 500, 60, fwd);
        c.rocketCd = 2.5 + rnd() * 2.5;
        if (tg >= 0) {
          for (const s of [-1, 1]) {
            const start = V3(s * 3 * 1.6, -0.7 * 1.6, 1.5).applyQuaternion(c.g.quaternion).add(c.g.position);
            const p = h.pos(tg, V3()); p.x += (rnd() - 0.5) * 12; p.z += (rnd() - 0.5) * 12;
            rockets.push({ p: start, tg: p, v: p.clone().sub(start).normalize().multiplyScalar(160) });
          }
        }
      }
    }
    for (let k = rockets.length - 1; k >= 0; k--) {
      const r = rockets[k];
      const step = 160 * dt, left = r.p.distanceTo(r.tg);
      r.p.addScaledVector(r.v, Math.min(1, left / step) * dt);
      fx.sparks.emit(r.p.x, r.p.y, r.p.z, 0, 0, 0, 0.07, 1.5, { drag: 0, grav: 0 });
      fx.smoke.emit(r.p.x, r.p.y, r.p.z, (rnd() - 0.5), (rnd() - 0.5), (rnd() - 0.5), 2.2, 1.4, { drag: 1, grav: 0.3, grow: 2.5, heat: 0.1 });
      if (left <= step) { rockets.splice(k, 1); h.blast(r.tg.x, Math.max(0.6, r.tg.y), r.tg.z, 1.3); }
    }
    heavyTracers.update(dt);
  }
  return { update };
}
