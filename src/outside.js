import * as THREE from 'three';
import { rng, instanced, fbm } from './util.js';
import { U, ruinMaterial, wallMaterial, groundMaterial } from './materials.js';
import { concreteTexture, groundTexture, signTexture, smokeTexture, steelDoorTexture } from './textures.js';

const boxGeo = () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; };

/* ======================================================================
   THE WALL + GATE
   ====================================================================== */
export function buildWall(scene, R, H) {
  const conc = concreteTexture();
  const wallMat = wallMaterial(conc, { scale: 1 / 40 });
  const blockMat = wallMaterial(conc, { scale: 1 / 26 });
  const darkConc = wallMaterial(conc, { scale: 1 / 18, tint: [0.42, 0.41, 0.39], flood: false });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x45484c, roughness: 0.45, metalness: 0.85 });

  // Profile (radius, y) — inner vertical face, crenellated top walkway, upper batter, ledge, big sloped base
  const P = (a, b) => new THREE.Vector2(a, b);
  const prof = [
    P(R - 7, 0), P(R - 7, H + 4), P(R - 3, H + 4), P(R - 3, H + 1.5), P(R + 3, H + 1.5), P(R + 3, H + 5),
    P(R + 6, H + 5), P(R + 6, H - 2), P(R + 9, H * 0.58), P(R + 14, H * 0.58), P(R + 14, H * 0.52), P(R + 38, 0),
  ].reverse();
  const GAP = 19 / R; // half-angle of the gate passage
  let geo = new THREE.LatheGeometry(prof, 240, GAP, Math.PI * 2 - 2 * GAP);
  geo = geo.toNonIndexed(); geo.computeVertexNormals();
  { // make sure faces wind outward (check a vertex on the outer slope)
    const p = geo.attributes.position, n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const rr = Math.hypot(p.getX(i), p.getZ(i));
      if (rr > R + 25 && p.getY(i) > 3) {
        if (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) < 0) {
          const arr = p.array, uv = geo.attributes.uv.array;
          for (let t = 0; t < p.count; t += 3) {
            for (let c = 0; c < 3; c++) { const a = (t + 1) * 3 + c, b = (t + 2) * 3 + c; [arr[a], arr[b]] = [arr[b], arr[a]]; }
            for (let c = 0; c < 2; c++) { const a = (t + 1) * 2 + c, b = (t + 2) * 2 + c; [uv[a], uv[b]] = [uv[b], uv[a]]; }
          }
          geo.computeVertexNormals();
        }
        break;
      }
    }
  }
  const wall = new THREE.Mesh(geo, wallMat);
  wall.castShadow = wall.receiveShadow = true;
  scene.add(wall);
  { // end caps where the ring is cut for the gate passage
    const shape = new THREE.Shape(prof.map((v) => new THREE.Vector2(v.x, v.y)));
    const capMat = wallMaterial(conc, { scale: 1 / 40 }); capMat.side = THREE.DoubleSide;
    for (const phi of [GAP, -GAP]) {
      const cap = new THREE.Mesh(new THREE.ShapeGeometry(shape), capMat);
      cap.rotation.y = phi - Math.PI / 2; cap.castShadow = cap.receiveShadow = true;
      scene.add(cap);
    }
  }

  // Buttress ribs on the sloped base (gives the faceted, panelled look)
  const ribs = [];
  const r0 = R + 38, r1 = R + 14, y1 = H * 0.52;
  const len = Math.hypot(r0 - r1, y1), tilt = Math.atan2(r0 - r1, y1);
  const N = 120;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) < 0.11) continue; // gate gap (gate faces +z → th≈0)
    const rm = (r0 + r1) / 2 + Math.cos(tilt) * 1.6, ym = y1 / 2 + Math.sin(tilt) * 1.6;
    ribs.push({ x: Math.sin(th) * rm, y: ym, z: Math.cos(th) * rm, w: 3.4, h: len, d: 5, ry: th - Math.PI / 2, rz: tilt, color: [0.86, 0.84, 0.8] });
  }
  const ribGeo = new THREE.BoxGeometry(1, 1, 1);
  const ribMesh = new THREE.InstancedMesh(ribGeo, blockMat, ribs.length);
  const o = new THREE.Object3D();
  ribs.forEach((b, i) => { o.position.set(b.x, b.y, b.z); o.rotation.set(0, b.ry, b.rz, 'YZX'); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); ribMesh.setMatrixAt(i, o.matrix); });
  ribMesh.castShadow = ribMesh.receiveShadow = true;
  scene.add(ribMesh);

  // Guard turrets & pilasters on top
  const turrets = [];
  for (let i = 0; i < 48; i++) {
    const th = (i / 48) * Math.PI * 2 + 0.065;
    turrets.push({ x: Math.sin(th) * (R + 1), y: H + 4, z: Math.cos(th) * (R + 1), w: 12, h: 9 + (i % 3 === 0 ? 7 : 0), d: 10, ry: th });
  }
  const tm = instanced(boxGeo(), blockMat, turrets);
  scene.add(tm);

  // Lights along the parapet
  const lights = [];
  const lightPos = [];
  for (let i = 0; i < 720; i++) {
    const th = (i / 720) * Math.PI * 2;
    lights.push({ x: Math.sin(th) * (R + 6.3), y: H + 4.6, z: Math.cos(th) * (R + 6.3), w: 0.9, h: 0.7, d: 0.9 });
    if (i % 2 === 0) lightPos.push(Math.sin(th) * (R + 6.6), H + 5, Math.cos(th) * (R + 6.6));
  }
  const wallLightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  scene.add(instanced(boxGeo(), wallLightMat, lights, { shadow: false, receive: false }));
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(lightPos, 3));
  const wallGlowMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 }, uK: { value: 1 }, uColor: { value: new THREE.Color(0.75, 0.9, 1) } },
    vertexShader: `uniform float uScale; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(4.0*uScale / -mv.z, 1.5, 60.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uK; uniform vec3 uColor; void main(){ float d=length(gl_PointCoord-.5)*2.; float a = exp(-d*d*4.)*0.9 + exp(-d*12.)*1.5; gl_FragColor = vec4(uColor*a*uK,1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const wallGlow = new THREE.Points(glowGeo, wallGlowMat); wallGlow.frustumCulled = false; scene.add(wallGlow);

  // ---------------- GATE (faces +z) ----------------
  const gate = new THREE.Group(); scene.add(gate);
  const gz = R;
  const parts = [], dark = [], metal = [];
  const add = (L, x, y, z, w, h, d, c = [0.88, 0.86, 0.82], e = {}) => L.push({ x, y, z, w, h, d, color: c, ...e });
  for (const s of [-1, 1]) {
    const cx = s * 31;
    add(parts, cx, 0, gz + 18, 32, 18, 64);                                 // battered plinth
    add(parts, cx, 0, gz + 49, 32, 10, 7, [0.8, 0.78, 0.74], { rx: -0.4 }); // sloped glacis
    add(parts, cx, 18, gz + 16, 27, H + 12, 56);                            // main tower
    add(parts, cx, H + 30, gz + 14, 24, 12, 50);                            // upper block
    add(parts, cx + s * 3, H + 42, gz + 6, 14, 9, 20, [0.8, 0.78, 0.74]);   // control house
    add(parts, cx, H + 29, gz + 42.5, 29, 2.5, 4, [0.75, 0.73, 0.7]);      // cornice
    for (let k = 0; k < 4; k++) add(parts, cx, 26 + k * 14, gz + 44.2, 28.5, 1.2, 1.4, [0.72, 0.7, 0.67]); // horizontal ledges
    for (let k = 0; k < 4; k++) add(parts, cx + s * 13.9, 20 + k * 13, gz + 16, 1.8, 9, 52, [0.62, 0.6, 0.57]); // side ribs
    for (let k = 0; k < 4; k++) add(dark, cx - 9 + k * 6, 20, gz + 44.05, 1.6, H + 8, 0.3);       // recessed grooves
    for (let k = 0; k < 2; k++) add(metal, cx + (k ? 7 : -7), H + 18, gz + 44.3, 6, 4, 0.6);       // vent grilles
    for (let k = 0; k < 3; k++) add(metal, cx - s * 13.8, 18, gz + 30 + k * 3.2, 0.9, H + 10, 0.9); // pipes
    add(metal, cx + s * 13, H + 32, gz + 43, 0.6, 0.6, 3);                  // camera arm
    add(metal, cx + s * 13, H + 32.6, gz + 45.2, 1.2, 1.0, 2.2);            // camera
    for (let k = 0; k < 3; k++) add(parts, cx + s * 15.5, 0, gz + 2 + k * 18, 4, 22, 3, [0.82, 0.8, 0.76], { rz: -s * 0.25 }); // buttress fins
  }
  const lintelIdx = parts.length;
  add(parts, 0, H + 6, gz + 20, 36, 16, 34);                        // lintel bridge
  add(parts, 0, H + 22, gz + 20, 36, 4, 30, [0.7, 0.68, 0.65]);
  add(dark, 0, H + 8, gz + 37.1, 34, 3, 0.4);
  add(metal, 0, H + 26, gz + 36, 36, 0.4, 3);                       // catwalk
  for (let k = -17; k <= 17; k += 2.2) add(metal, k, H + 26.4, gz + 37.4, 0.15, 1.2, 0.15);
  add(metal, 0, H + 27.5, gz + 37.4, 36, 0.15, 0.15);
  for (const s of [-1, 1]) { add(metal, s * 18.2, 0, gz + 38, 1.6, H + 6, 2.4); add(metal, s * 18.2, 0, gz + 39.3, 2.8, H + 6, 0.5); } // portal frame
  add(metal, 0, H + 5, gz + 38, 38, 2, 2.4);
  for (const tx of [-5, 5]) add(metal, tx, 0, gz + 40, 3.2, 1.6, 1.2, [0.6, 0.15, 0.1]); // track buffers
  const partsMesh = instanced(boxGeo(), blockMat, parts); gate.add(partsMesh);
  const darkMesh = instanced(boxGeo(), darkConc, dark); gate.add(darkMesh);
  const metalMesh = instanced(boxGeo(), metalMat, metal); gate.add(metalMesh);

  const doorMat = new THREE.MeshStandardMaterial({ map: steelDoorTexture(), roughness: 0.55, metalness: 0.75 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(35, H + 5, 3), doorMat);
  door.position.set(0, (H + 5) / 2, gz + 36); door.castShadow = door.receiveShadow = true; gate.add(door);
  const slats = [];
  for (let i = 0; i < 9; i++) if (i !== 4) slats.push({ x: -14 + i * 3.5, y: 0, z: gz + 37.9, w: 1.2, h: H + 3, d: 1.1, color: [0.32, 0.33, 0.35] });
  for (let k = 0; k < 5; k++) slats.push({ x: 0, y: 8 + k * 12, z: gz + 38.2, w: 34, h: 0.9, d: 0.9, color: [0.28, 0.29, 0.31] });
  const slatsMesh = instanced(boxGeo(), metalMat, slats); gate.add(slatsMesh);
  // inner door closing the passage on the city side
  const innerDoor = new THREE.Mesh(new THREE.BoxGeometry(38, H + 6, 2.5), doorMat);
  innerDoor.position.set(0, (H + 6) / 2, gz - 6); innerDoor.castShadow = innerDoor.receiveShadow = true; gate.add(innerDoor);
  // passage side walls between inner and outer doors
  for (const s of [-1, 1]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(3, H + 6, 44), blockMat); sw.position.set(s * 19.5, (H + 6) / 2, gz + 15); sw.castShadow = sw.receiveShadow = true; gate.add(sw); }
  const seamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.9, 1.2) });
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.35, H + 3, 0.4), seamMat);
  seam.position.set(0, (H + 3) / 2, gz + 37.7); gate.add(seam);
  const redMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.3, 0.2) });
  const redLights = [];
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), redMat); m.position.set(s * 6, H + 3, gz + 39); gate.add(m); redLights.push(m); }
  const floodMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1) });
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 0.6), floodMat); m.position.set(s * (22 + k * 9), H + 28, gz + 44.8); gate.add(m); }
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(5, 0.35, 0.3), floodMat); m.position.set(s * 31, 30 + k * 14, gz + 44.9); gate.add(m); }
  }

  // warning signs
  const signTex = signTexture('CHECKPOINT · ZONE A', 'NO ENTRY BEYOND THIS LINE');
  for (const s of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.4), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 }));
    sign.position.set(s * 13, 4.5, gz + 120); gate.add(sign);
    for (const p of [-6, 6]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), metalMat); leg.position.set(s * 13 + p, 2, gz + 119.8); gate.add(leg); }
  }

  return { wallLightMat, wallGlowMat, seamMat, redMat, floodMat,
    gate: { group: gate, partsMesh, lintelIdx, metalMesh, slatsMesh, door, innerDoor, seam, redLights, doorMat } };
}

/* ======================================================================
   OUTSIDE: ruins, slums, rubble, rail line, broken highway, ground, mountains
   ====================================================================== */
export function buildOutside(scene, R, H) {
  const r = rng(1337);
  const corridor = (x, z) => (z > 0 && Math.abs(x) < 26) || (z > 0 && Math.abs(x - 85) < 16 && z < R + 470);

  // ---- ground ----
  const gt = groundTexture(); gt.repeat.set(70, 70);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000, 1, 1), groundMaterial(gt));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // ---- ruins: an old street grid where almost everything has collapsed ----
  const ruins = [], shacks = [], rubble = [], fires = [];
  const ang = 0.35, S = 24;
  const ruinColor = () => { const v = 0.2 + r() * 0.17; const w = r() * 0.025; return [v + w, v + w * 0.4, v - w * 0.3]; };
  // place a box in a building's local frame (lx,lz offsets rotated by rot)
  const put = (list, bx, bz, rot, lx, y, lz, w, h, d, col, extra = {}) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    list.push({ x: bx + lx * c + lz * s, y, z: bz - lx * s + lz * c, w, h, d, ry: rot + (extra.ry || 0), rx: extra.rx || 0, rz: extra.rz || 0, color: col, data: [r(), 0, 0, 0] });
  };
  const pile = (bx, bz, rot, w, d, n, col) => {
    const dc = col.map((v) => v * 0.6);
    for (let k = 0; k < n; k++) put(rubble, bx, bz, rot, (r() - 0.5) * w * 1.3, 0, (r() - 0.5) * d * 1.3, 2 + r() * 6, 0.8 + r() * 3.2, 2 + r() * 6, dc, { ry: r() * 6, rx: (r() - 0.5) * 0.6 });
  };
  const slab = (bx, bz, rot, lx, y, lz, w, d, col, tilt) =>
    put(ruins, bx, bz, rot, lx, y, lz, w, 0.45, d, col.map((v) => v * 0.9), { rx: tilt ? (r() - 0.5) * 0.7 : 0, rz: tilt ? (r() - 0.5) * 0.5 : 0 });

  /** Tall abandoned tower (≈ wall height or a bit above). Some intact-but-gutted, many partly collapsed. */
  function tallRuin(bx, bz, rot, w, d, H0) {
    const col = ruinColor();
    const t = r();
    if (t < 0.4) {
      // GUTTED BUT STANDING: full shaft, torn roof, a few missing corner chunks
      put(ruins, bx, bz, rot, 0, 0, 0, w, H0, d, col, { rx: (r() - 0.5) * 0.03, rz: (r() - 0.5) * 0.03 });
      put(ruins, bx, bz, rot, (r() - 0.5) * w * 0.3, H0 - 0.3, (r() - 0.5) * d * 0.3, w * 0.5, 2 + r() * 4, d * 0.5, col, { rx: (r() - 0.5) * 0.3, rz: (r() - 0.5) * 0.3 });
      if (r() < 0.6) put(ruins, bx, bz, rot, 0, H0, 0, 0.4, 6 + r() * 6, 0.4, [0.25, 0.22, 0.2], { rz: (r() - 0.5) * 0.6 }); // bent mast
      pile(bx, bz, rot, w, d, 6, col);
    } else if (t < 0.72) {
      // SHEARED: one side collapsed in steps, the other still full height, slabs dangling
      const n = 4, sw = w / n;
      for (let i = 0; i < n; i++) {
        const hh = H0 * (1 - i * (0.18 + r() * 0.1));
        put(ruins, bx, bz, rot, -w / 2 + sw * (i + 0.5), 0, 0, sw, Math.max(6, hh), d, col);
        if (i > 0) slab(bx, bz, rot, -w / 2 + sw * (i + 0.5) + sw * 0.4, Math.max(6, hh) - 1, 0, sw * 0.9, d * 0.8, col, true);
      }
      for (let k = 0; k < 3; k++) put(ruins, bx, bz, rot, w * 0.45, H0 * (0.25 + k * 0.2), 0, w * 0.4, 0.5, d * 0.7, col, { rz: -(0.5 + r() * 0.5) });
      pile(bx, bz, rot, w * 1.6, d * 1.6, 14, col);
    } else {
      // BROKEN-OFF TOP: solid lower part, exposed frame above, upper block fallen and lying beside it
      const lo = H0 * (0.55 + r() * 0.15);
      put(ruins, bx, bz, rot, 0, 0, 0, w, lo, d, col);
      const fh = H0 - lo;
      for (const cx of [-0.45, 0, 0.45]) for (const cz of [-0.45, 0.45]) {
        if (r() < 0.25) continue;
        put(ruins, bx, bz, rot, cx * w, lo, cz * d, 0.9, fh * (0.4 + r() * 0.6), 0.9, col);
      }
      for (let f = 1; f * 3.4 < fh; f += 2) if (r() < 0.5) slab(bx, bz, rot, (r() - 0.5) * w * 0.3, lo + f * 3.4, 0, w * (0.4 + r() * 0.4), d * 0.6, col, r() < 0.4);
      // the toppled top section lying on the ground
      put(ruins, bx, bz, rot, w * 0.5 + fh * 0.5 + 2, 0, (r() - 0.5) * 6, fh * 0.9, Math.min(w, d) * 0.8, d * 0.85, col, { ry: (r() - 0.5) * 0.4, rz: (r() - 0.5) * 0.15 });
      pile(bx, bz, rot, w * 2, d * 1.4, 12, col);
    }
  }

  function ruinBuilding(bx, bz, rot, w, d, H0) {
    const col = ruinColor();
    const t = r();
    if (t < 0.17) {
      // SHELL: facade broken into jagged slices of different heights, floor slabs poking out
      const n = 3 + Math.floor(r() * 3);
      const sw = w / n;
      let hh = H0 * (0.5 + r() * 0.5);
      for (let i = 0; i < n; i++) {
        hh = Math.max(2, Math.min(H0, hh + (r() - 0.55) * H0 * 0.6));
        const depth = r() < 0.35 ? 0.8 + r() * 1.2 : d * (0.4 + r() * 0.6); // sometimes only the outer wall stands
        put(ruins, bx, bz, rot, -w / 2 + sw * (i + 0.5), 0, -d / 2 + depth / 2, sw * (0.92 + r() * 0.08), hh, depth, col);
        if (r() < 0.55) put(ruins, bx, bz, rot, -w / 2 + sw * (i + 0.5) + (r() - 0.5) * sw * 0.4, hh - 0.4, -d / 2 + depth / 2, sw * (0.3 + r() * 0.5), 1 + r() * 3, Math.min(depth, 3), col, { rx: (r() - 0.5) * 0.9, rz: (r() - 0.5) * 0.9 });
        if (hh > 7 && r() < 0.6) slab(bx, bz, rot, -w / 2 + sw * (i + 0.5), Math.floor(hh / 3.2) * 3.2 - 3.2, -d / 2 + depth + 1.5, sw * 0.9, 3 + r() * 3, col, true);
      }
      pile(bx, bz, rot, w, d, 5 + Math.floor(r() * 4), col);
    } else if (t < 0.27) {
      // PANCAKE: floors pancaked into a low stack + rubble, one corner stub still standing
      const layers = 2 + Math.floor(r() * 3);
      for (let k = 0; k < layers; k++) slab(bx, bz, rot, (r() - 0.5) * 2, k * 0.9, (r() - 0.5) * 2, w * (0.9 - k * 0.08), d * (0.9 - k * 0.08), col, true);
      if (r() < 0.7) put(ruins, bx, bz, rot, w / 2 - 2, 0, d / 2 - 2, 3, 3 + r() * H0 * 0.5, 3, col);
      pile(bx, bz, rot, w, d, 8 + Math.floor(r() * 6), col);
    } else if (t < 0.37) {
      // SKELETON: exposed concrete frame, columns of uneven height, partial floor plates
      const nx = 2 + Math.floor(w / 7), nz = 2 + Math.floor(d / 7);
      const floors = Math.max(2, Math.floor(H0 / 3.4));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        if (r() < 0.2) continue;
        const ch = 3.4 * Math.max(1, Math.floor(floors * (0.3 + r() * 0.7)));
        put(ruins, bx, bz, rot, -w / 2 + (i / (nx - 1)) * w, 0, -d / 2 + (j / (nz - 1)) * d, 0.7, ch, 0.7, col, { rx: r() < 0.1 ? (r() - 0.5) * 0.3 : 0 });
      }
      for (let f = 1; f < floors; f++) {
        if (r() < 0.45) continue;
        const fw = w * (0.4 + r() * 0.6), fd = d * (0.4 + r() * 0.6);
        slab(bx, bz, rot, (r() - 0.5) * (w - fw), f * 3.4, (r() - 0.5) * (d - fd), fw, fd, col, r() < 0.25);
      }
      pile(bx, bz, rot, w, d, 4, col);
    } else if (t < 0.6) {
      // HALF-COLLAPSED: one half standing (broken top), other half's floors hanging and sliding off
      put(ruins, bx, bz, rot, -w / 4, 0, 0, w / 2, H0, d, col);
      put(ruins, bx, bz, rot, -w / 4 + (r() - 0.5) * 2, H0 - 0.3, 0, w * 0.3, 1.5 + r() * 3, d * 0.6, col, { rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5 });
      const k = 2 + Math.floor(r() * 3);
      for (let i = 0; i < k; i++) {
        const y = Math.max(0.5, H0 * (0.2 + i * 0.22));
        put(ruins, bx, bz, rot, w * 0.22, y * 0.7, 0, w * 0.55, 0.5, d * 0.85, col, { rz: -(0.35 + r() * 0.5) });
      }
      pile(bx, bz, rot, w, d, 7, col);
    } else {
      // DAMAGED APARTMENT BLOCK: standing slab with a bitten-off corner, jagged roofline,
      // rooftop structures, a few balcony slabs and a scorched top
      const cw = w * (0.3 + r() * 0.3), cd = d * (0.3 + r() * 0.4);
      const cut = H0 * (0.35 + r() * 0.5);               // height of the missing corner bite
      put(ruins, bx, bz, rot, -cw / 2, 0, 0, w - cw, H0, d, col);                       // main part
      put(ruins, bx, bz, rot, (w - cw) / 2, 0, -cd / 2, cw, H0, d - cd, col);            // side part, full height
      put(ruins, bx, bz, rot, (w - cw) / 2, 0, (d - cd) / 2, cw, cut, cd, col);           // collapsed corner stub
      // jagged roof: broken parapet blocks
      for (let k = 0; k < 3; k++) put(ruins, bx, bz, rot, (r() - 0.5) * w * 0.6, H0 - 0.2, (r() - 0.5) * d * 0.5, 1.5 + r() * 4, 1 + r() * 2.5, 1.5 + r() * 3, col, { rx: (r() - 0.5) * 0.3, rz: (r() - 0.5) * 0.3 });
      if (r() < 0.5) put(ruins, bx, bz, rot, -w * 0.2, H0, d * 0.15, 4, 3, 4, col);   // stair / lift housing
      // balconies on the long face
      const fl = Math.floor(H0 / 3.2);
      for (let f = 1; f < fl; f++) if (r() < 0.45) put(ruins, bx, bz, rot, -cw / 2 + (r() - 0.5) * (w - cw) * 0.5, f * 3.2 - 0.3, -d / 2 - 0.7, 2.5 + r() * 3, 0.3, 1.4, col, { rx: r() < 0.15 ? 0.4 : 0 });
      // debris spilling out of the bite
      pile(bx, bz, rot + 0, w * 0.6, d * 0.6, 6, col);
      put(rubble, bx, bz, rot, (w - cw) / 2 + 2, 0, d / 2 + 2, cw * 1.2, 2 + r() * 3, cd * 1.2, col.map((v) => v * 0.6), { rx: 0.15 });
    }
  }

  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let i = -105; i <= 105; i++) for (let j = -105; j <= 105; j++) {
    if (i % 5 === 0 || j % 6 === 0) continue; // old streets
    const u = i * S + (r() - 0.5) * 7, v = j * S + (r() - 0.5) * 7;
    const x = u * ca - v * sa, z = u * sa + v * ca;
    const d = Math.hypot(x, z);
    const buffer = 70 + 30 * Math.sin(Math.atan2(z, x) * 5);
    if (d < R + buffer || d > 2400) continue;
    if (corridor(x, z)) continue;
    const dens = d < 1600 ? 0.78 : 0.78 - (d - 1600) / 1000;
    if (r() > dens) continue;
    const rot = ang + (r() - 0.5) * 0.12;
    if (r() < 0.045) { // ~5%: abandoned high-rise reaching just above the wall
      tallRuin(x, z, rot, 15 + r() * 8, 15 + r() * 8, H * (1.0 + r() * 0.35));
      if (r() < 0.15) fires.push([x, 1.3, z + 10, 1.2]);
      continue;
    }
    const slabBlock = r() < 0.35; // long apartment slabs like old housing estates
    const w = slabBlock ? 18 + r() * 5 : 11 + r() * 9, dd = slabBlock ? 9 + r() * 3 : 11 + r() * 9;
    const H0 = Math.min(H * 0.8, 6 + Math.pow(r(), 2.1) * 42);
    if (r() < 0.1) { pile(x, z, rot, w, dd, 10, ruinColor()); } // completely flattened
    else ruinBuilding(x, z, rot, w, dd, H0);
    if (r() < 0.08) fires.push([x + (r() - 0.5) * w * 0.6, 1.3, z + (r() - 0.5) * dd * 0.6, 0.9 + r() * 0.8]);
  }
  // burnt-out vehicles along the old streets
  for (let k = 0; k < 900; k++) {
    const a = r() * Math.PI * 2, dist = R + 80 + r() * 1500;
    const x = Math.sin(a) * dist, z = Math.cos(a) * dist;
    if (corridor(x, z)) continue;
    const ry = ang + (r() < 0.5 ? 0 : Math.PI / 2) + (r() - 0.5) * 0.6, c = 0.08 + r() * 0.12;
    rubble.push({ x, y: 0, z, w: 4.2, h: 1.4, d: 1.9, ry, rz: r() < 0.1 ? Math.PI / 2 : 0, color: [c * 1.4, c, c * 0.8] });
  }
  // slums hugging the no-man's-land around the wall
  for (let k = 0; k < 5200; k++) {
    const a = r() * Math.PI * 2;
    const d = R + 62 + Math.pow(r(), 1.7) * 360;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (corridor(x, z)) continue;
    const w = 2.5 + r() * 4.5, h = 2 + r() * 3.2;
    const v = 0.07 + r() * 0.09, rust = r() < 0.45;
    const sc = rust ? [v * 1.3, v * 0.95, v * 0.7] : [v, v * 1.0, v * 1.02];
    const dd2 = 2.5 + r() * 4.5, ry = r() * 6;
    shacks.push({ x, y: 0, z, w, h, d: dd2, ry, rz: (r() - 0.5) * 0.08, color: sc });
    shacks.push({ x, y: h, z, w: w + 1, h: 0.2, d: dd2 + 1, ry, rx: (r() - 0.5) * 0.25, rz: (r() - 0.5) * 0.25, color: [sc[0] * 0.8, sc[1] * 0.8, sc[2] * 0.8] });
    if (r() < 0.07) fires.push([x + 3, 1.0, z + 2, 0.7 + r() * 0.6]);
  }
  // crowd of fires near the gate approach (people camping at the gate)
  for (let k = 0; k < 90; k++) {
    const x = (r() - 0.5) * 220, z = R + 140 + r() * 260;
    if (Math.abs(x) < 8) continue;
    fires.push([x, 1.0, z, 0.6 + r() * 0.7]);
  }
  // far scattered fires (tiny dots on the horizon)
  for (let k = 0; k < 500; k++) {
    const a = r() * Math.PI * 2, d = R + 500 + r() * 1500;
    fires.push([Math.sin(a) * d, 1.5, Math.cos(a) * d, 1.1 + r()]);
  }

  const rm = ruinMaterial(); rm.userData.envK = 0.4;
  scene.add(instanced(boxGeo(), rm, ruins, { chunk: 260 }));
  scene.add(instanced(boxGeo(), Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.2 }), { userData: { envK: 0.35 } }), shacks, { chunk: 260 }));
  const rubGeo = new THREE.IcosahedronGeometry(0.6, 0); rubGeo.translate(0, 0.25, 0);
  scene.add(instanced(rubGeo, Object.assign(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), { userData: { envK: 0.3 } }), rubble, { shadow: false, chunk: 260 }));

  // ---- rail line into the gate ----
  const rails = [];
  for (const tx of [-5, 5]) for (const s of [-0.75, 0.75]) rails.push({ x: tx + s, y: 0, z: R + 37 + 450, w: 0.18, h: 0.3, d: 900, color: [0.35, 0.3, 0.27] });
  for (let z = R + 38; z < R + 940; z += 1.4) for (const tx of [-5, 5]) if (r() > 0.05) rails.push({ x: tx + (r() - 0.5) * 0.2, y: 0, z, w: 2.6, h: 0.18, d: 0.45, ry: (r() - 0.5) * 0.1, color: [0.22, 0.18, 0.15] });
  scene.add(instanced(boxGeo(), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.6 }), rails, { shadow: false }));
  // gravel bed
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(26, 920), new THREE.MeshStandardMaterial({ color: 0x5e5850, roughness: 1 }));
  bed.rotation.x = -Math.PI / 2; bed.position.set(0, 0.05, R + 37 + 460); bed.receiveShadow = true; scene.add(bed);

  // ---- broken elevated highway leading to the wall ----
  const hw = [];
  const hx = 85, deckY = 16;
  for (let z = R + 44; z < R + 470; z += 34) {
    hw.push({ x: hx, y: 0, z, w: 3.5, h: deckY - 1, d: 3.5, color: [0.55, 0.53, 0.5] });
  }
  for (let z = R + 40; z < R + 330; z += 30) {
    hw.push({ x: hx, y: deckY - 1, z: z + 15, w: 20, h: 1.6, d: 30.2, color: [0.6, 0.58, 0.54], data: [r(), 0, 0, 0] });
    hw.push({ x: hx - 9.6, y: deckY + 0.6, z: z + 15, w: 0.8, h: 1.2, d: 30, color: [0.7, 0.68, 0.64] });
    hw.push({ x: hx + 9.6, y: deckY + 0.6, z: z + 15, w: 0.8, h: 1.2, d: 30, color: [0.7, 0.68, 0.64] });
  }
  // collapsed spans
  hw.push({ x: hx, y: 4, z: R + 360, w: 20, h: 1.6, d: 32, rx: 0.42, color: [0.5, 0.48, 0.45] });
  hw.push({ x: hx + 2, y: 0, z: R + 400, w: 20, h: 1.6, d: 30, rx: -0.18, rz: 0.1, color: [0.5, 0.48, 0.45] });
  hw.push({ x: hx, y: deckY - 1, z: R + 452, w: 20, h: 1.6, d: 30, color: [0.55, 0.53, 0.5] });
  scene.add(instanced(boxGeo(), rm, hw));

  // ---- mountains ring ----
  const mGeo = new THREE.BufferGeometry();
  const segA = 420, segR = 46, r0 = 2700, r1 = 6800;
  const pos = [], idx = [], col = [];
  for (let i = 0; i <= segR; i++) {
    const rr = r0 + (r1 - r0) * (i / segR);
    const env = Math.pow(Math.sin(Math.PI * (i / segR)), 0.7);
    for (let j = 0; j <= segA; j++) {
      const a = (j / segA) * Math.PI * 2;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const n = fbm(x / 1400 + 10, z / 1400 + 10, 6);
      const ridge = 1 - Math.abs(2 * fbm(x / 700, z / 700, 5) - 1);
      const hgt = env * (Math.pow(n, 1.6) * 1500 + ridge * ridge * 380) * (0.55 + 0.45 * Math.sin(a * 2 + 1.3) ** 2);
      pos.push(x, hgt - 20, z);
      const t = Math.min(1, hgt / 900);
      col.push(0.42 - t * 0.12, 0.38 - t * 0.1, 0.34 - t * 0.08);
    }
  }
  for (let i = 0; i < segR; i++) for (let j = 0; j < segA; j++) {
    const a = i * (segA + 1) + j, b = a + 1, c = a + segA + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  mGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  mGeo.setIndex(idx); mGeo.computeVertexNormals();
  const mountains = new THREE.Mesh(mGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mountains.receiveShadow = false;
  scene.add(mountains);

  // ---- fires, smoke ----
  const fx = buildFires(scene, fires, R);
  return { fires, ...fx };
}

/* ======================================================================
   FIRE + SMOKE particle systems
   ====================================================================== */
export function buildFires(scene, fires, R, { uFire = U.uFire, lights: withLights = true } = {}) {
  const r = rng(77);
  const pos = [], seed = [], size = [];
  for (const [x, y, z, s] of fires) {
    // 3 flame tongues per fire + 1 large ground halo
    for (let k = 0; k < 3; k++) { pos.push(x + (r() - 0.5) * 0.8, y + k * 0.5, z + (r() - 0.5) * 0.8); seed.push(r()); size.push(s * (1.6 - k * 0.35)); }
    pos.push(x, y + 0.6, z); seed.push(-1 - r()); size.push(s * 9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  const fireMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uFire, uScale: { value: 800 }, uFog: { value: 0.0003 } },
    vertexShader: /* glsl */ `attribute float aSeed; attribute float aSize; uniform float uTime, uScale, uFog;
      varying float vF; varying float vHalo; varying float vDim;
      void main(){
        float s = abs(aSeed);
        vHalo = step(aSeed, 0.0);
        float fl = 0.7 + 0.3 * sin(uTime * 9.0 + s * 40.0) * sin(uTime * 13.7 + s * 17.0);
        vec3 p = position; p.y += vHalo < .5 ? sin(uTime*6.+s*30.)*0.15 : 0.;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vF = fl;
        float dist = -mv.z;
        vDim = exp(-pow(dist * uFog * 0.8, 2.0));
        float px = aSize * fl * uScale / dist;
        gl_PointSize = vHalo > .5 ? min(px, 400.) : clamp(px, 2.0, 200.);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform float uFire; varying float vF; varying float vHalo; varying float vDim;
      void main(){
        vec2 q = gl_PointCoord - .5; float d = length(q) * 2.;
        if (vHalo > .5) { float a = exp(-d*d*3.5) * 0.11; gl_FragColor = vec4(vec3(1.0,0.4,0.1)*a*uFire*vF*(0.4+0.6*vDim),1.); return; }
        float core = exp(-d*d*7.); float halo = exp(-d*3.) * 0.4;
        vec3 col = mix(vec3(1.0,0.28,0.03), vec3(1.0,0.82,0.45), core);
        gl_FragColor = vec4(col*(core*2.6+halo)*uFire*vF*(0.5+0.5*vDim), 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const firePts = new THREE.Points(g, fireMat); firePts.frustumCulled = false; firePts.renderOrder = 2;
  scene.add(firePts);

  // smoke columns from the bigger fires
  const sPos = [], sMeta = [];
  const chosen = fires.filter((f, i) => i % 7 === 0).slice(0, 110);
  for (const [x, y, z] of chosen) {
    const n = 26, sp = 0.03 + r() * 0.03, drift = (r() - 0.3) * 0.8;
    for (let k = 0; k < n; k++) { sPos.push(x, y, z); sMeta.push(k / n + r() * 0.03, sp, drift, r()); }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  sg.setAttribute('aMeta', new THREE.Float32BufferAttribute(sMeta, 4));
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 800 }, uSmoke: { value: 0.5 }, uMap: { value: smokeTexture() },
      uCol: { value: new THREE.Color(0.4, 0.38, 0.36) }, uFire },
    vertexShader: /* glsl */ `attribute vec4 aMeta; uniform float uTime, uScale; varying float vT; varying float vR;
      void main(){ float t = fract(aMeta.x + uTime * aMeta.y); vT = t; vR = aMeta.w;
        vec3 p = position + vec3(aMeta.z * t * 60. + sin(t*6.+aMeta.w*6.)*3., t * 130., t * 25. + cos(t*5.+aMeta.w*4.)*3.);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        gl_PointSize = min((5.0 + t * 38.0) * uScale / -mv.z, 700.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform sampler2D uMap; uniform float uSmoke, uFire; uniform vec3 uCol; varying float vT; varying float vR;
      void main(){ vec2 uv = gl_PointCoord - .5; float c = cos(vR*6.28), s = sin(vR*6.28); uv = mat2(c,-s,s,c)*uv + .5;
        float a = texture2D(uMap, uv).a * smoothstep(0.0, 0.12, vT) * (1.0 - vT) * uSmoke;
        vec3 col = uCol + vec3(1.0,0.35,0.08) * uFire * 0.5 * (1.0 - smoothstep(0.0, 0.25, vT));
        gl_FragColor = vec4(col, a); }`,
    transparent: true, depthWrite: false,
  });
  const smoke = new THREE.Points(sg, smokeMat); smoke.frustumCulled = false; smoke.renderOrder = 3;
  scene.add(smoke);

  // a handful of real flickering lights near the gate camp for actual light on surfaces
  const lights = [];
  for (let i = 0; i < (withLights ? 6 : 0); i++) {
    const l = new THREE.PointLight(0xff7a2a, 0, 90, 1.8);
    l.position.set((i % 2 ? -1 : 1) * (20 + i * 12), 3, R + 150 + i * 35);
    scene.add(l); lights.push(l);
  }
  return { fireMat, smokeMat, fireLights: lights };
}
