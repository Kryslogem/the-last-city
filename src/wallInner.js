import * as THREE from 'three';
import { rng, instanced } from './util.js';
import { U, towerMaterial, wallMaterial } from './materials.js';
import { concreteTexture } from './textures.js';

/**
 * The city-facing side of the wall: a lived-in megastructure that is still being built.
 *  - stacked habitat blocks clinging to the inner face (stepped / recessed volumes) with lit windows
 *  - galleries with yellow railings, glowing doorways, steel struts under cantilevered blocks
 *  - construction zones: scaffolding, exposed rebar on top of the wall, tower cranes with slewing jibs
 */
export function buildWallInner(scene, R, H) {
  const r = rng(808);
  const r0 = R - 7;                       // inner face radius
  const GATE = 0.085;                      // keep clear of the gate complex
  const hab = [], slabs = [], rails = [], doors = [], steel = [], scaff = [], rebar = [], planks = [];
  const lights = [];
  const cranes = [];
  const conc = [[0.42, 0.44, 0.46], [0.5, 0.5, 0.49], [0.36, 0.38, 0.4], [0.56, 0.55, 0.52]];

  // place a box in the wall's local frame: t = tangential offset, inward = distance in from the face
  const put = (L, th, t, inward, y, w, h, d, color, extra = {}) => {
    const rr = r0 - inward;
    const s = Math.sin(th), c = Math.cos(th);
    L.push({ x: s * rr + c * t, y, z: c * rr - s * t, w, h, d, ry: th, color, data: extra.data, rx: extra.rx || 0, rz: extra.rz || 0 });
  };

  let th = GATE + 0.01, segN = 0;
  const stairs = [], dark = [];
  while (th < Math.PI * 2 - GATE) {
    const segW = 16 + r() * 26;
    const dth = segW / r0;
    const mid = th + dth / 2;
    const kind = r();
    segN++;
    const CONC = [0.5, 0.5, 0.49], DARK = [0.3, 0.31, 0.32], YEL = [0.85, 0.62, 0.12], STEEL = [0.32, 0.33, 0.35];
    // every bay gets the wall's own structural relief: pilasters, ledges and recessed panels (no dwellings)
    const relief = () => {
      for (const sx of [-0.5, 0.5]) put(hab, mid, sx * segW, 1.2, 0, 2.6 + r() * 1.5, H + 4, 2.4 + r() * 1.2, CONC);         // pilasters
      for (let y = 14 + r() * 4; y < H; y += 16 + r() * 6) put(hab, mid, 0, 0.7, y, segW, 1.1, 1.4, CONC);                  // ledge bands
      const py = 4 + r() * 10, ph = 10 + r() * 20;
      put(dark, mid, (r() - 0.5) * segW * 0.3, -0.05, py, segW * (0.4 + r() * 0.35), ph, 0.3, DARK);                         // recessed panel
      if (r() < 0.5) put(dark, mid, (r() - 0.5) * segW * 0.4, -0.05, py + ph + 6, 2.4, 3.2, 0.3, [0.12, 0.12, 0.13]);       // service hatch
    };
    if (segN % 4 === 0 && kind < 0.8) {
      // ---- emergency escape stair: zig-zag flights from the wall top down to the ground
      relief();
      const run = 7, rise = 4.2, inw = 2.6, sw = 1.7;
      const flights = Math.ceil((H + 4) / rise);
      for (let f = 0; f < flights; f++) {
        const y0 = f * rise, dir = f % 2 ? 1 : -1;
        const len = Math.hypot(run, rise), ang = Math.atan2(rise, run) * dir;
        put(stairs, mid, 0, inw, y0 + rise / 2 - 0.15, len, 0.25, sw, STEEL, { rz: ang });                                 // flight
        put(rails, mid, 0, inw + sw / 2 + 0.05, y0 + rise / 2 + 0.85, len, 0.07, 0.07, YEL, { rz: ang });                  // handrail
        put(stairs, mid, dir * (run / 2 + 1.2), inw, y0 + rise - 0.25, 2.4, 0.25, sw + 1.4, STEEL);                        // landing
        put(rails, mid, dir * (run / 2 + 2.35), inw, y0 + rise + 0.3, 0.07, 1.1, sw + 1.4, YEL);                            // landing guard
        if (f % 3 === 0) lights.push([mid, dir * (run / 2 + 1.2), inw, y0 + rise + 2.2]);
      }
      for (const tx of [-(run / 2 + 2.4), run / 2 + 2.4]) for (const iz of [inw - sw / 2 - 0.7, inw + sw / 2 + 0.7]) put(stairs, mid, tx, iz, 0, 0.22, H + 5, 0.22, STEEL); // cage posts
      for (let y = 6; y < H; y += 12) put(stairs, mid, 0, inw + sw / 2 + 0.7, y, run + 4.8, 0.16, 0.16, STEEL);           // ties back to the wall
      put(stairs, mid, 0, inw * 0.5, H + 3.8, run + 6, 0.3, inw + 1, STEEL);                                                // exit platform at the top
      put(dark, mid, 0, -0.05, H + 0.5, 2.2, 3, 0.4, [0.08, 0.08, 0.09]);                                                   // doorway into the wall walk
    } else if (kind < 0.5) {
      // ---- plain structural bay with a service catwalk
      relief();
      if (r() < 0.6) {
        const y = 10 + Math.floor(r() * 4) * 12;
        put(slabs, mid, 0, 1.6, y, segW, 0.4, 2.4, [0.45, 0.46, 0.47]);
        put(rails, mid, 0, 2.75, y + 0.4, segW, 1.05, 0.07, YEL);
        for (let p2 = -segW / 2; p2 <= segW / 2; p2 += 3) put(rails, mid, p2, 2.75, y + 0.4, 0.07, 1.05, 0.07, YEL);
        for (const sx of [-0.45, 0.45]) put(steel, mid, sx * segW, 1.6, y - 2.2, 0.3, 0.3, 2.6, STEEL, { rx: -0.7 });  // brackets
      }
    } else if (kind < 0.62) {
      // ---- deep buttress: a heavy stepped concrete mass (lồi) between recesses (lõm)
      const d1 = 4 + r() * 4;
      put(hab, mid, 0, d1 / 2, 0, segW * 0.55, H * (0.45 + r() * 0.2), d1, CONC);
      put(hab, mid, 0, d1 / 4, 0, segW * 0.4, H + 4, d1 / 2, CONC);
      put(dark, mid, segW * 0.4, -0.05, 6, segW * 0.18, H - 12, 0.3, DARK);
    } else {
      // ---- construction zone: scaffolding up the face, planks, work lights, rebar on top
      relief();
      const w = segW;
      for (let t = -w / 2; t <= w / 2 + 0.01; t += 2.6) for (const inw of [1.2, 4.2]) put(scaff, mid, t, inw, 0, 0.14, H + 6, 0.14, [0.6, 0.6, 0.58]);
      for (let y = 2; y < H + 5; y += 2.2) for (const inw of [1.2, 4.2]) put(scaff, mid, 0, inw, y, w, 0.12, 0.12, [0.55, 0.55, 0.52]);
      for (let y = 0; y < H; y += 8.8) { put(scaff, mid, 0, 2.7, y + 4.4, Math.hypot(w, 8.8) * 0.98, 0.1, 0.1, [0.5, 0.5, 0.48], { rz: Math.atan2(8.8, w) }); }
      for (let y = 6.6; y < H; y += 13.2) { put(planks, mid, 0, 2.7, y, w, 0.12, 3.2, [0.45, 0.35, 0.22]); if (r() < 0.7) lights.push([mid, (r() - 0.5) * w, 2.7, y + 2.5]); }
      for (let t = -w / 2; t < w / 2; t += 1.4) for (const inw of [-2, 0, 2, 4]) put(rebar, mid, t, inw + 3, H + 4, 0.12, 3 + r() * 6, 0.12, [0.35, 0.22, 0.15]);
      put(hab, mid, 0, 3, H + 4, w * 0.5, 2.5, 9, [0.5, 0.48, 0.44]);                                                     // formwork
      if (cranes.length < 7 && r() < 0.55) cranes.push(mid);
    }
    th += dth;
  }

  const box = () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; };
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.7 });
  const wallConc = wallMaterial(concreteTexture(), { scale: 1 / 24, flood: false });
  scene.add(instanced(box(), wallConc, hab, { chunk: 220 }));
  scene.add(instanced(box(), wallMaterial(concreteTexture(), { scale: 1 / 16, flood: false, tint: [0.42, 0.42, 0.42] }), dark, { chunk: 220, shadow: false }));
  scene.add(instanced(box(), metal, stairs, { chunk: 220 }));
  scene.add(instanced(box(), wallMaterial(concreteTexture(), { scale: 1 / 20, flood: false }), slabs, { chunk: 220 }));
  scene.add(instanced(box(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.4 }), rails, { chunk: 220, shadow: false }));
  scene.add(instanced(box(), metal, steel, { chunk: 220 }));
  scene.add(instanced(box(), metal, scaff, { chunk: 220 }));
  scene.add(instanced(box(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), planks, { chunk: 220 }));
  scene.add(instanced(box(), metal, rebar, { chunk: 220, shadow: false }));
  const doorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 1.0) });
  scene.add(instanced(box(), doorMat, doors, { chunk: 220, shadow: false, receive: false }));

  // ---- tower cranes standing on top of the wall, jibs slowly slewing
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.55, metalness: 0.5 });
  const beacon = [];
  const craneObjs = [];
  for (const cth of cranes) {
    const g = new THREE.Group();
    const rr = R - 1;
    g.position.set(Math.sin(cth) * rr, H + 4, Math.cos(cth) * rr);
    const mastH = 45 + r() * 35;
    const parts = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) parts.push({ x: sx * 1.1, y: 0, z: sz * 1.1, w: 0.28, h: mastH, d: 0.28 });
    for (let y = 0; y < mastH; y += 3) {
      parts.push({ x: 0, y: y + 1.5, z: 1.1, w: Math.hypot(2.2, 3), h: 0.14, d: 0.14, rz: Math.atan2(3, 2.2) * (y % 6 ? 1 : -1) });
      parts.push({ x: 0, y: y + 1.5, z: -1.1, w: Math.hypot(2.2, 3), h: 0.14, d: 0.14, rz: Math.atan2(3, 2.2) * (y % 6 ? -1 : 1) });
      parts.push({ x: 1.1, y: y + 1.5, z: 0, w: 0.14, h: 0.14, d: Math.hypot(2.2, 3), rx: Math.atan2(3, 2.2) * (y % 6 ? 1 : -1) });
      parts.push({ x: -1.1, y: y + 1.5, z: 0, w: 0.14, h: 0.14, d: Math.hypot(2.2, 3), rx: Math.atan2(3, 2.2) * (y % 6 ? -1 : 1) });
    }
    g.add(instanced(box(), yellow, parts));
    const slew = new THREE.Group(); slew.position.y = mastH; g.add(slew);
    const jibL = 42 + r() * 18;
    const jp = [
      { x: 0, y: 0, z: jibL / 2 - 4, w: 1.8, h: 0.2, d: jibL, color: null },
      { x: 0, y: 2.2, z: jibL / 2 - 4, w: 0.25, h: 0.25, d: jibL },
      { x: 0, y: 0, z: -9, w: 3, h: 0.5, d: 12 },
      { x: 0, y: -1.5, z: -13, w: 3.2, h: 3, d: 3.5 },         // counterweight
      { x: 0, y: 0, z: 0, w: 1.4, h: 7, d: 1.4 },               // tower head
      { x: 1.4, y: -1.2, z: 1.2, w: 2.2, h: 2.2, d: 2.4 },      // cab
    ];
    for (let z = -2; z < jibL - 6; z += 3) jp.push({ x: 0, y: 1.1, z: z + 1.5, w: 0.12, h: Math.hypot(2.2, 3), d: 0.12, rx: Math.atan2(3, 2.2) * (Math.round(z / 3) % 2 ? 1 : -1) });
    slew.add(instanced(box(), yellow, jp));
    const hookAt = 12 + r() * (jibL - 18);
    const hookLen = 10 + r() * 30;
    const cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, hookLen, 0.06), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    cable.position.set(0, -hookLen / 2, hookAt); slew.add(cable);
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.9), yellow); hook.position.set(0, -hookLen - 0.6, hookAt); slew.add(hook);
    const load = new THREE.Mesh(new THREE.BoxGeometry(6, 0.8, 1.5), new THREE.MeshStandardMaterial({ color: 0x555a60, metalness: 0.6, roughness: 0.5 })); load.position.set(0, -hookLen - 2, hookAt); slew.add(load);
    slew.rotation.y = r() * 6;
    scene.add(g);
    craneObjs.push({ slew, speed: (r() - 0.5) * 0.06, ph: r() * 6 });
    const top = g.position.clone(); top.y += mastH + 7;
    beacon.push(top.x, top.y, top.z);
  }

  // ---- work lights (warm glow points) + crane beacons (red, blinking)
  const lp = [];
  for (const [th0, t, inw, y] of lights) { const rr = r0 - inw; lp.push(Math.sin(th0) * rr + Math.cos(th0) * t, y, Math.cos(th0) * rr - Math.sin(th0) * t); }
  const mkPts = (pos, col, size, blink) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 800 }, uTime: U.uTime, uPower: U.uPower, uCol: { value: col } },
      vertexShader: `uniform float uScale; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(${size.toFixed(1)}*uScale / -mv.z, 1.5, 70.); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uTime, uPower; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = exp(-d*d*4.)*0.9 + exp(-d*10.);
        ${blink ? 'a *= step(0.5, fract(uTime*0.7));' : 'a *= uPower;'} gl_FragColor = vec4(uCol*a, 1.); }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return m;
  };
  const workMat = mkPts(lp, new THREE.Color(1.6, 1.3, 0.9), 3, false);
  const beaconMat = mkPts(beacon, new THREE.Color(4, 0.2, 0.1), 2.5, true);

  return {
    pointMats: [workMat, beaconMat],
    doorMat,
    update(t) { for (const c of craneObjs) c.slew.rotation.y = c.ph + Math.sin(t * c.speed * 2 + c.ph) * 1.2; },
  };
}
