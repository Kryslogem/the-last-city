import * as THREE from 'three';
import { rng, instanced } from './util.js';
import { U, towerMaterial, cityGroundMaterial } from './materials.js';
import { billboardTextures } from './textures.js';

const G = 60, RW = 6; // 60 m blocks, 12 m wide roads on x = k*60 and z = k*60

// facade style codes (aData.w): punched concrete / ribbon bands / vertical fins / glass curtain
const ST = { punched: 0.1, ribbon: 0.35, fins: 0.6, curtain: 0.9 };
const GLASS = [[0.16, 0.22, 0.27], [0.22, 0.18, 0.13], [0.12, 0.13, 0.15], [0.3, 0.32, 0.35], [0.13, 0.2, 0.23], [0.2, 0.22, 0.26]];
const STONE = [[0.58, 0.55, 0.5], [0.42, 0.42, 0.44], [0.66, 0.63, 0.58], [0.5, 0.47, 0.44], [0.34, 0.35, 0.37]];

/** Inner futuristic city. */
export function buildCity(scene, R) {
  const r = rng(42);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const group = new THREE.Group();
  scene.add(group);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(R - 2, 160), cityGroundMaterial());
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0.15; ground.receiveShadow = true;
  group.add(ground);

  const RAIL_R = R - 46;
  const LM = [[-210, 90], [90, -90], [-150, 30], [30, 150], [-90, -150], [150, -210]];
  // central civic plaza (4 blocks around the origin) and parks (rectangles in world space, edges at sidewalks)
  const PLAZA = 54;
  const PARKS = [
    { x: 150, z: 120, w: 168, d: 108, pond: true },   // central park
    { x: -240, z: -210, w: 108, d: 48 },
    { x: 270, z: -150, w: 48, d: 108 },
    { x: -330, z: 150, w: 108, d: 48 },
    { x: 90, z: -330, w: 48, d: 48 },
    { x: -120, z: 330, w: 108, d: 48 },
    { x: 330, z: 270, w: 48, d: 48 },
    { x: -390, z: -90, w: 48, d: 108 },
  ];
  const inPark = (x, z, m = 0) => PARKS.some((p) => Math.abs(x - p.x) < p.w / 2 + m && Math.abs(z - p.z) < p.d / 2 + m);
  const inPlaza = (x, z, m = 0) => Math.abs(x) < PLAZA + m && Math.abs(z) < PLAZA + m;
  const blocked = (x, z) => inPlaza(x, z, 6) || inPark(x, z, 1);

  // part lists by geometry
  const P = { box: [], wedge: [], blade: [], oct: [], taper: [], round: [], roundT: [], roof: [], spire: [], pyr: [], twist: [] };
  const tops = [], beacons = [];
  const data = (style, neonP = 0.22) => [r(), r() < neonP ? 0.5 + r() * 0.5 : 0, r(), style];
  let TID = -1; // id of the building currently being generated
  const add = (k, x, y, z, w, h, d, color, dat, extra = {}) => { P[k].push({ x, y, z, w, h, d, color, data: dat, tid: TID, ...extra }); };

  const roofClutter = (x, y, z, w, d, n) => {
    for (let k = 0; k < n; k++) {
      const s = 2 + r() * Math.min(9, w * 0.25);
      add('roof', x + (r() - 0.5) * (w - s) * 0.8, y, z + (r() - 0.5) * (d - s) * 0.8, s, 1.5 + r() * 4, 2 + r() * Math.min(9, d * 0.25), [0.3, 0.3, 0.31], [r(), 0, 0, 0.1]);
    }
    if (r() < 0.5) add('roof', x + (r() - 0.5) * w * 0.4, y, z + (r() - 0.5) * d * 0.4, 0.4, 8 + r() * 14, 0.4, [0.5, 0.5, 0.5], [0, 0, 0, 0.1]); // mast
  };
  // crown: mechanical penthouse + optional spire / lit crown
  const crown = (x, y, z, w, d, color, dat, kind) => {
    if (kind < 0.3) { add('box', x, y, z, w * 0.82, 6, d * 0.82, color.map((c) => c * 0.7), [dat[0] + 0.5, dat[1] || 0.8, dat[2], ST.fins]); y += 6; add('box', x, y, z, w * 0.6, 5, d * 0.6, color, [dat[0] + 0.7, 0, dat[2], ST.fins]); y += 5; }
    else if (kind < 0.42) { add('spire', x, y, z, Math.min(w, d) * 0.12, 25 + r() * 45, Math.min(w, d) * 0.12, [0.7, 0.72, 0.75]); beacons.push([x, y + 60, z]); }
    else if (kind < 0.55) { // tall pointed glass pyramid
      const ph = Math.min(w, d) * (1.1 + r() * 0.9);
      add('pyr', x, y, z, w * 1.414, ph, d * 1.414, color.map((c) => c * 1.4), null, { ry: Math.PI / 4 }); y += ph * 0.5;
    }
    else if (kind < 0.7) { // sharp blade top: steep diagonal cut, glass continues up
      const bh = Math.max(w, d) * (0.9 + r() * 0.8);
      add('blade', x, y, z, w, bh, d, color, [dat[0] + 0.3, r() < 0.4 ? 0.85 : 0, dat[2], dat[3]], { ry: Math.floor(r() * 4) * Math.PI / 2 }); y += bh * 0.6;
    }
    else if (kind < 0.8) { // lit open crown frame
      const fh = 14 + r() * 10;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('box', x + sx * w * 0.42, y, z + sz * d * 0.42, w * 0.08, fh, d * 0.08, color, [r(), 0.85, 0.5, ST.fins]);
      add('box', x, y + fh, z, w * 0.92, 2, d * 0.92, color, [r(), 0.82, 0.5, ST.fins]);
      roofClutter(x, y, z, w * 0.6, d * 0.6, 3); y += fh;
    }
    else roofClutter(x, y, z, w, d, 3 + Math.floor(r() * 3));
    return y;
  };

  // shaft with recessed (notched) corners: two crossing boxes read as a richer silhouette
  const shaft = (x, y, z, w, h, d, color, dat, extra = {}) => {
    if (r() < 0.55 && Math.min(w, d) > 18) {
      const k = 0.78 + r() * 0.1;
      add('box', x, y, z, w, h, d * k, color, dat, extra);
      add('box', x, y, z, w * k, h, d, color, [dat[0] + 0.21, dat[1], dat[2], dat[3]]);
    } else add('box', x, y, z, w, h, d, color, dat, extra);
  };
  // sky garden / refuge floor: recessed, lit band with planting
  const skyGarden = (x, y, z, w, d) => {
    add('box', x, y, z, w * 0.82, 7, d * 0.82, [0.12, 0.14, 0.13], [r(), r() < 0.5 ? 0.85 : 0, 0.3, ST.curtain]);
    for (let k = 0; k < 5; k++) add('roof', x + (r() - 0.5) * w * 0.85, y, z + (r() - 0.5) * d * 0.85, 2 + r() * 2, 2 + r() * 3, 2 + r() * 2, [0.08, 0.16, 0.07], [0, 0, 0, 0.1]);
    return 7;
  };

  // ---------- typologies ----------
  function midrise(x, z, w, d, h) {
    TID++;
    const style = pick([ST.punched, ST.punched, ST.ribbon, ST.fins]);
    const color = style === ST.punched ? pick(STONE) : pick(GLASS);
    if (r() < 0.3 && w > 20 && d > 20) { // L-shaped block
      add('box', x - w * 0.25, 0, z, w * 0.5, h, d, color, data(style, 0.08));
      add('box', x + w * 0.25, 0, z + d * 0.25, w * 0.5, h * (0.6 + r() * 0.3), d * 0.5, color, data(style, 0.08));
      roofClutter(x - w * 0.25, h, z, w * 0.5, d, 3);
    } else {
      add('box', x, 0, z, w, h, d, color, data(style, 0.08), { bb: true });
      if (r() < 0.4) { add('box', x, h, z, w * 0.7, 4 + r() * 6, d * 0.7, color, data(style, 0)); roofClutter(x, h + 6, z, w * 0.7, d * 0.7, 2); }
      else roofClutter(x, h, z, w, d, 3);
    }
  }

  function tower(x, z, w, d, h) {
    TID++;
    // podium filling the lot
    const ph = 10 + Math.floor(r() * 3) * 4;
    const pc = pick(STONE);
    add('box', x, 0, z, w, ph, d, pc, data(pick([ST.ribbon, ST.punched]), 0.1), { bb: true });
    roofClutter(x + w * 0.35, ph, z + d * 0.35, w * 0.25, d * 0.25, 2);
    const color = pick(GLASS);
    const style = r() < 0.7 ? ST.curtain : ST.fins;
    const t = r();
    const tw = w * (0.62 + r() * 0.18), td = d * (0.62 + r() * 0.18);
    let y = ph, top;
    const th = h - ph;
    if (t < 0.3) {
      // setback tower (stepped like classic skyscrapers)
      const tiers = th > 150 ? 3 : 2;
      const sh = tiers === 3 ? [0.55, 0.28, 0.17] : [0.7, 0.3];
      let ww = tw, dd = td;
      for (let i = 0; i < tiers; i++) {
        shaft(x, y, z, ww, th * sh[i], dd, color, [r(), i === tiers - 1 && r() < 0.4 ? 0.8 : 0, r(), style], { bb: i === 0 });
        y += th * sh[i];
        if (i < tiers - 1 && r() < 0.5) y += skyGarden(x, y, z, ww * 0.8, dd * 0.8);
        ww *= 0.8; dd *= 0.8;
      }
      top = crown(x, y, z, ww / 0.8, dd / 0.8, color, [r(), 0, r(), style], r());
    } else if (t < 0.48) {
      // chamfered octagonal tower
      const s = Math.min(tw, td) * 1.08;
      add('oct', x, y, z, s, th, s, color, data(style, 0.2), { ry: Math.PI / 8 }); y += th;
      if (r() < 0.6) { add('oct', x, y, z, s * 0.78, 10, s * 0.78, color.map((c) => c * 0.8), data(ST.fins, 0.6), { ry: Math.PI / 8 }); y += 10; }
      top = crown(x, y, z, s * 0.5, s * 0.5, color, [r(), 0, r(), style], 0.35 + r() * 0.6);
    } else if (t < 0.62) {
      // tapering square tower, truncated
      add('taper', x, y, z, tw * 1.414, th, td * 1.414, color, data(style, 0.25), { ry: Math.PI / 4 }); y += th;
      top = crown(x, y, z, tw * 0.6, td * 0.6, color, [r(), 0, r(), style], 0.42 + r() * 0.28);
    } else if (t < 0.76) {
      // slanted roof tower
      const steep = r() < 0.5;
      if (steep) { const lower = th * 0.8; shaft(x, y, z, tw, lower, td, color, data(style, 0.2)); y += lower; add('blade', x, y, z, tw, th - lower + tw * 0.6, td, color, data(style, 0.3), { ry: Math.floor(r() * 4) * Math.PI / 2 }); top = y + th - lower; }
      else { add('wedge', x, y, z, tw, th, td, color, data(style, 0.3), { ry: Math.floor(r() * 4) * Math.PI / 2, bb: false }); top = y + th; }
    } else if (t < 0.88 && w > 40) {
      // twin towers + sky bridge
      const along = w >= d;
      const ow = along ? w * 0.34 : tw, od = along ? td : d * 0.34;
      const off = (along ? w : d) * 0.27;
      for (const s of [-1, 1]) {
        const hh = th * (s > 0 ? 1 : 0.86);
        shaft(x + (along ? s * off : 0), y, z + (along ? 0 : s * off), ow, hh, od, color, data(style, 0.25));
        crown(x + (along ? s * off : 0), y + hh, z + (along ? 0 : s * off), ow, od, color, [r(), 0, r(), style], 0.35 + r() * 0.65);
      }
      add('box', x, y + th * 0.55, z, along ? off * 2 : ow * 0.5, 7, along ? od * 0.5 : off * 2, [0.2, 0.22, 0.25], [r(), 0.85, 0.5, ST.curtain]);
      top = y + th;
    } else {
      // round / elliptical tower
      add(r() < 0.5 ? 'round' : 'roundT', x, y, z, tw * 1.05, th, td * 1.05, color, data(style, 0.3)); y += th;
      top = crown(x, y, z, tw * 0.5, td * 0.5, color, [r(), 0, r(), style], 0.35 + r() * 0.3);
    }
    tops.push([x, top, z, top]);
    if (top > 120) beacons.push([x, top + 2, z]);
  }

  // ---------- lots ----------
  const half = Math.ceil(R / G);
  for (let gx = -half; gx < half; gx++) for (let gz = -half; gz < half; gz++) {
    const cx = gx * G + G / 2, cz = gz * G + G / 2, bw = G - 2 * RW;
    if (LM.some(([a, b]) => a === cx && b === cz)) continue;
    const dist = Math.hypot(cx, cz);
    const core = Math.exp(-Math.pow(dist / 300, 2));
    let lots;
    if (core > 0.45 || (core > 0.2 && r() < 0.5)) lots = [[cx, cz, bw - 3, bw - 3]];
    else if (r() < 0.5) lots = [[cx - bw / 4, cz, bw / 2 - 3, bw - 3], [cx + bw / 4, cz, bw / 2 - 3, bw - 3]];
    else lots = [[cx - bw / 4, cz - bw / 4, bw / 2 - 3, bw / 2 - 3], [cx + bw / 4, cz - bw / 4, bw / 2 - 3, bw / 2 - 3], [cx - bw / 4, cz + bw / 4, bw / 2 - 3, bw / 2 - 3], [cx + bw / 4, cz + bw / 4, bw / 2 - 3, bw / 2 - 3]];
    for (const [x, z, w, d] of lots) {
      const far = Math.hypot(Math.abs(x) + w / 2, Math.abs(z) + d / 2);
      const nearD = Math.hypot(Math.max(0, Math.abs(x) - w / 2), Math.max(0, Math.abs(z) - d / 2));
      if (far > R - 18) continue;
      if (nearD < RAIL_R + 8 && far > RAIL_R - 8) continue; // keep the elevated ring line clear
      if (inPlaza(x, z, 6) || inPark(x, z, 4)) continue;
      const dd = Math.hypot(x, z), c = Math.exp(-Math.pow(dd / 330, 2));
      let h = 28 + r() * 40 + c * (120 + Math.pow(r(), 1.2) * 250);
      if (r() < 0.05 + c * 0.12) h += 70 + r() * 110 * c;
      if (w < 30) h = Math.min(h, 40 + r() * 50);
      h = Math.min(h, 380); // nothing may rival the central tower
      if (h < 70 || w < 30) midrise(x, z, w, d, h); else tower(x, z, w, d, h);
    }
  }

  // ---------- landmarks ----------
  TID++; {
    // 1. Supertall: wide podium, four diamond-set tiers, crown, needle
    const [x, z] = LM[0];
    add('box', x, 0, z, 50, 24, 50, [0.5, 0.48, 0.45], [0.2, 0, 0.6, ST.ribbon]);
    let y = 24;
    [[44, 150], [37, 80], [30, 60], [22, 40]].forEach(([s, h], i) => { add('oct', x, y, z, s, h, s, [0.14, 0.16, 0.2], [0.31 + i * 0.1, 0.82, 0.6, ST.curtain], { ry: Math.PI / 8 }); y += h; });
    add('oct', x, y, z, 14, 16, 14, [0.4, 0.42, 0.46], [0.9, 0.85, 0.6, ST.fins], { ry: Math.PI / 8 }); y += 16;
    add('spire', x, y, z, 5, 85, 5, [0.75, 0.77, 0.8]);
    beacons.push([x, y + 85, z]); tops.push([x, y, z, y]);
  }
  TID++; {
    // 2. Twisting tower
    const [x, z] = LM[1];
    add('box', x, 0, z, 48, 14, 48, [0.45, 0.45, 0.47], [0.4, 0, 0.6, ST.ribbon]);
    P.twist.push({ tid: TID, x, y: 14, z, w: 40, h: 270, d: 40, color: [0.13, 0.17, 0.21], data: [0.77, 0.86, 0.8, ST.curtain] });
    tops.push([x, 284, z, 284]); beacons.push([x, 287, z]);
  }
  TID++; {
    // 3. Sail tower (elliptic, tapered)
    const [x, z] = LM[2];
    add('box', x, 0, z, 48, 12, 48, [0.55, 0.52, 0.48], [0.5, 0, 0.6, ST.ribbon]);
    add('roundT', x, 12, z, 56, 235, 32, [0.12, 0.16, 0.2], [0.55, 0.95, 0.9, ST.curtain]);
    tops.push([x, 247, z, 247]); beacons.push([x, 249, z]);
  }
  TID++; {
    // 4. Stone crown tower with stepped top and pyramid
    const [x, z] = LM[3];
    add('box', x, 0, z, 48, 30, 48, [0.62, 0.59, 0.54], [0.12, 0, 0.2, ST.punched]);
    add('box', x, 30, z, 38, 150, 38, [0.6, 0.57, 0.52], [0.13, 0, 0.2, ST.punched]);
    add('box', x, 180, z, 32, 30, 32, [0.6, 0.57, 0.52], [0.14, 0.6, 0.2, ST.punched]);
    add('box', x, 210, z, 26, 18, 26, [0.6, 0.57, 0.52], [0.15, 0, 0.2, ST.fins]);
    add('pyr', x, 228, z, 26 * 1.414, 40, 26 * 1.414, [0.62, 0.6, 0.55], null, { ry: Math.PI / 4 });
    tops.push([x, 228, z, 228]); beacons.push([x, 268, z]);
  }
  TID++; {
    // 5. Slanted-roof blade tower
    const [x, z] = LM[4];
    add('box', x, 0, z, 48, 16, 48, [0.42, 0.42, 0.44], [0.6, 0, 0.6, ST.ribbon]);
    add('wedge', x, 16, z, 34, 250, 44, [0.1, 0.12, 0.15], [0.91, 0.82, 0.7, ST.fins]);
    tops.push([x, 266, z, 266]); beacons.push([x, 268, z]);
  }
  TID++; {
    // 6. Octagon tower with lit crown rings
    const [x, z] = LM[5];
    add('box', x, 0, z, 48, 18, 48, [0.5, 0.5, 0.52], [0.7, 0, 0.6, ST.ribbon]);
    add('oct', x, 18, z, 42, 190, 42, [0.18, 0.2, 0.24], [0.44, 0.88, 0.5, ST.fins], { ry: Math.PI / 8 });
    add('oct', x, 208, z, 34, 26, 34, [0.18, 0.2, 0.24], [0.45, 0.88, 0.5, ST.curtain], { ry: Math.PI / 8 });
    add('spire', x, 234, z, 4, 50, 4, [0.7, 0.7, 0.72]);
    tops.push([x, 234, z, 234]); beacons.push([x, 284, z]);
  }

  // ---------- CENTRAL HQ: the tallest tower, the brain of the city ----------
  TID++; const HQ_TID = TID;
  (() => {
    const glass = [0.1, 0.13, 0.17];
    add('round', 0, 0, 0, 80, 16, 80, [0.55, 0.56, 0.58], [0.05, 0.85, 0.85, ST.curtain]);   // glass drum podium
    let y = 16;
    const tiers = [[58, 150, ST.fins], [50, 140, ST.curtain], [42, 110, ST.curtain], [34, 70, ST.fins]];
    tiers.forEach(([s0, h, st], i) => {
      add('oct', 0, y, 0, s0, h, s0, glass, [0.6 + i * 0.07, 0.86, 0.85, st], { ry: Math.PI / 8 });
      for (let k = 0; k < 4; k++) { // structural fins hugging the shaft
        const a = k * Math.PI / 2 + Math.PI / 4, rr = s0 * 0.47;
        add('box', Math.cos(a) * rr, y, Math.sin(a) * rr, 2.2, h + 6, 2.2, [0.75, 0.77, 0.8], [0.2 + k, 0.86, 0.85, ST.fins], { ry: -a });
      }
      y += h;
      if (i < tiers.length - 1) { // recessed lit sky-lobby
        add('oct', 0, y, 0, s0 * 0.78, 9, s0 * 0.78, [0.1, 0.12, 0.12], [0.9 + i, 0.86, 0.9, ST.curtain], { ry: Math.PI / 8 });
        y += 9;
      }
    });
    add('oct', 0, y, 0, 26, 18, 26, [0.45, 0.48, 0.52], [0.77, 0.86, 0.85, ST.fins], { ry: Math.PI / 8 }); y += 18;
    add('spire', 0, y, 0, 7, 140, 7, [0.8, 0.82, 0.85]);
    beacons.push([0, y + 140, 0]);
    tops.push([0, y, 0, y + 1000]); // searchlights pick the HQ
  })();

  TID++; // nothing after this belongs to a building
  // ---------- plaza: paving, fountains, trees ----------
  const trees = [], trunks = [], paths = [], water = [], lampsP = [];
  const tree = (x, z, s = 1) => {
    const h = (5 + r() * 4) * s, cr = (3.4 + r() * 2.2) * s;
    trunks.push({ x, y: 0, z, w: 0.6 * s, h: h * 0.55, d: 0.6 * s, color: [0.25, 0.18, 0.12] });
    const g = 0.06 + r() * 0.1;
    trees.push({ x, y: h * 0.45, z, w: cr, h: cr * (1.0 + r() * 0.4), d: cr, ry: r() * 6, color: [g * 0.7, g + 0.05, g * 0.35] });
  };
  paths.push({ x: 0, y: 0.2, z: 0, w: PLAZA * 2, h: 0.3, d: PLAZA * 2, color: [0.6, 0.58, 0.55] });
  const FOUNT = [[-34, -34], [34, -34], [-34, 34], [34, 34]];
  for (const [fx, fz] of FOUNT) {
    paths.push({ x: fx, y: 0.2, z: fz, w: 18, h: 0.9, d: 18, color: [0.75, 0.74, 0.72] });
    water.push({ x: fx, y: 0.95, z: fz, w: 16, h: 0.2, d: 16 });
  }
  for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; tree(Math.cos(a) * 50, Math.sin(a) * 50, 1.1); }
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; lampsP.push(Math.cos(a) * 44, 5, Math.sin(a) * 44); }

  // ---------- parks ----------
  for (const pk of PARKS) {
    const hw = pk.w / 2, hd = pk.d / 2;
    const PATH = [0.55, 0.5, 0.42];
    paths.push({ x: pk.x, y: 0.15, z: pk.z, w: pk.w, h: 0.35, d: pk.d, color: [0.3, 0.42, 0.16] });
    paths.push({ x: pk.x, y: 0.2, z: pk.z - hd + 2.5, w: pk.w - 3, h: 0.4, d: 2.4, color: PATH });
    paths.push({ x: pk.x, y: 0.2, z: pk.z + hd - 2.5, w: pk.w - 3, h: 0.4, d: 2.4, color: PATH });
    paths.push({ x: pk.x - hw + 2.5, y: 0.2, z: pk.z, w: 2.4, h: 0.4, d: pk.d - 3, color: PATH });
    paths.push({ x: pk.x + hw - 2.5, y: 0.2, z: pk.z, w: 2.4, h: 0.4, d: pk.d - 3, color: PATH });
    const diag = Math.hypot(pk.w, pk.d) - 6, ang = Math.atan2(pk.d, pk.w);
    for (const sg of [1, -1]) paths.push({ x: pk.x, y: 0.21, z: pk.z, w: diag, h: 0.4, d: 2.4, ry: sg * ang, color: PATH });
    if (pk.pond) water.push({ x: pk.x + 30, y: 0.4, z: pk.z + 12, w: 64, h: 0.3, d: 40, round: true });
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const onPath = (x, z) => {
      const lx = x - pk.x, lz = z - pk.z;
      if (Math.abs(lx) > hw - 5 || Math.abs(lz) > hd - 5) return true;
      if (Math.abs(-lx * sa + lz * ca) < 3 || Math.abs(lx * sa + lz * ca) < 3) return true;
      if (pk.pond && ((lx - 30) / 36) ** 2 + ((lz - 12) / 23) ** 2 < 1) return true;
      return false;
    };
    const n = Math.floor(pk.w * pk.d / 60);
    for (let k = 0; k < n; k++) {
      const x = pk.x + (r() - 0.5) * pk.w, z = pk.z + (r() - 0.5) * pk.d;
      if (!onPath(x, z)) tree(x, z, 0.9 + r() * 0.6);
    }
    for (let t = -hw + 8; t < hw - 4; t += 16) lampsP.push(pk.x + t, 4.5, pk.z - hd + 4.5, pk.x + t, 4.5, pk.z + hd - 4.5);
  }
  // tree-lined boulevards along the two main avenues
  for (let t = -R + 40; t < R - 40; t += 11) for (const sd of [-1, 1]) {
    if (Math.abs(t) < R - 70 && !blocked(t, sd * 8.6)) tree(t, sd * 8.6, 0.8);
    if (Math.abs(t) < R - 70 && !blocked(sd * 8.6, t)) tree(sd * 8.6, t, 0.8);
  }

  // ---------- scale: high-rises (anything over 70 m) are built at half height ----------
  {
    // high-rises at 75% (tallest ~285 m); the HQ body scaled to ~300 m so it still crowns the skyline
    const SCALE = 0.8, HQ_SCALE = 0.65, LIMIT = 90;
    const topOf = new Map();
    for (const k of Object.keys(P)) for (const b of P[k]) if (b.tid >= 0) topOf.set(b.tid, Math.max(topOf.get(b.tid) || 0, b.y + b.h));
    for (const k of Object.keys(P)) for (const b of P[k]) if (b.tid >= 0 && topOf.get(b.tid) > LIMIT) { const f = b.tid === HQ_TID ? HQ_SCALE : SCALE; b.y *= f; b.h *= f; }
    for (const bc of beacons) if (bc[1] > LIMIT) bc[1] *= bc[0] === 0 && bc[2] === 0 ? HQ_SCALE : SCALE;
    for (const t of tops) if (t[1] > LIMIT) { if (t[3] >= 1000) t[1] *= HQ_SCALE; else { t[1] *= SCALE; t[3] = t[1]; } }
  }

  // ---------- geometry & meshes ----------
  const base = (g) => { g.translate(0, 0.5, 0); return g; };
  const flat = (g) => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
  const wedgeGeo = () => {
    const g = base(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.9 && p.getX(i) > 0) p.setY(i, 0.82);
    return flat(g);
  };
  const bladeGeo = () => {
    const g = base(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.9 && p.getX(i) > 0) p.setY(i, 0.18);
    return flat(g);
  };
  const twistGeo = () => {
    const g = base(new THREE.BoxGeometry(1, 1, 1, 1, 80, 1));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = y * 1.3, x = p.getX(i), z = p.getZ(i), s = 1 - y * 0.2;
      p.setXYZ(i, (x * Math.cos(a) - z * Math.sin(a)) * s, y, (x * Math.sin(a) + z * Math.cos(a)) * s);
    }
    g.computeVertexNormals();
    return g;
  };
  const matBox = towerMaterial(false), matCyl = towerMaterial(true);
  const mk = (geo, mat, list) => { if (list.length) group.add(instanced(geo, mat, list, { chunk: 180 })); };
  mk(base(new THREE.BoxGeometry(1, 1, 1)), matBox, P.box);
  mk(wedgeGeo(), matBox, P.wedge);
  mk(bladeGeo(), matBox, P.blade);
  mk(twistGeo(), matBox, P.twist);
  mk(flat(base(new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1))), matCyl, P.oct);
  mk(flat(base(new THREE.CylinderGeometry(0.33, 0.5, 1, 4, 1))), matCyl, P.taper);
  mk(base(new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 1)), matCyl, P.round);
  mk(base(new THREE.CylinderGeometry(0.34, 0.5, 1, 48, 1)), matCyl, P.roundT);
  mk(base(new THREE.BoxGeometry(1, 1, 1)), new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.3 }), P.roof);
  const spireMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.9 });
  mk(base(new THREE.ConeGeometry(0.5, 1, 8)), spireMat, P.spire);
  mk(base(new THREE.ConeGeometry(0.5, 1, 4)), spireMat, P.pyr);
  // park / plaza meshes
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  grassMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWP = worldPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float n = vn(vWP.xz * 0.15) * 0.6 + vn(vWP.xz * 0.9) * 0.4; diffuseColor.rgb *= 0.75 + 0.5 * n;
        diffuseColor.rgb *= 0.94 + 0.06 * step(0.5, fract((vWP.x + vWP.z) * 0.12)); }`);
  };
  mk(base(new THREE.BoxGeometry(1, 1, 1)), grassMat, paths);
  mk(new THREE.IcosahedronGeometry(0.5, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees);
  mk(base(new THREE.CylinderGeometry(0.4, 0.5, 1, 6)), new THREE.MeshStandardMaterial({ roughness: 1 }), trunks);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0b2630, roughness: 0.04, metalness: 0.65 });
  for (const wv of water) {
    const g = wv.round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 48) : new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.Mesh(g, waterMat); m.position.set(wv.x, wv.y + wv.h / 2, wv.z); m.scale.set(wv.w, wv.h, wv.d); m.receiveShadow = true; group.add(m);
  }
  const jetMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.55, roughness: 0.2, emissive: 0x6fd0ff, emissiveIntensity: 0.25, depthWrite: false });
  for (const [fx, fz] of FOUNT) { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.6, 8, 12, 1, true), jetMat); j.position.set(fx, 5, fz); group.add(j); }

  // ---------- elevated ring line with neon underglow ----------
  const ringY = 24;
  const deck = new THREE.Mesh(new THREE.TorusGeometry(RAIL_R, 3.2, 6, 360), new THREE.MeshStandardMaterial({ color: 0x34383d, roughness: 0.6, metalness: 0.5 }));
  deck.rotation.x = Math.PI / 2; deck.position.y = ringY; deck.scale.z = 0.35; deck.castShadow = deck.receiveShadow = true;
  group.add(deck);
  const neonRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.85, 1.0) });
  const neonRing = new THREE.Mesh(new THREE.TorusGeometry(RAIL_R, 0.3, 6, 360), neonRingMat);
  neonRing.rotation.x = Math.PI / 2; neonRing.position.y = ringY - 1.2; group.add(neonRing);
  const pillars = [];
  for (let i = 0; i < 100; i++) { const a = (i / 100) * Math.PI * 2; pillars.push({ x: Math.cos(a) * RAIL_R, y: 0, z: Math.sin(a) * RAIL_R, w: 2.6, h: ringY - 1, d: 2.6, color: [0.45, 0.45, 0.47] }); }
  group.add(instanced(base(new THREE.BoxGeometry(1, 1, 1)), new THREE.MeshStandardMaterial({ roughness: 0.7 }), pillars));

  // ---------- METRO: elevated high-speed lines radiating from the HQ hub station ----------
  const MY = 34, ST_R = 46, ML = R - 62;
  const metroParts = [];
  const concrete = [0.78, 0.79, 0.81];
  // hub station: ring platform + glass canopy around the HQ
  const stDeck = new THREE.Mesh(new THREE.TorusGeometry(ST_R, 8, 4, 96), new THREE.MeshStandardMaterial({ color: 0xc9cbce, roughness: 0.5, metalness: 0.3 }));
  stDeck.rotation.x = Math.PI / 2; stDeck.scale.z = 0.18; stDeck.position.y = MY; stDeck.castShadow = stDeck.receiveShadow = true; group.add(stDeck);
  const canopy = new THREE.Mesh(new THREE.TorusGeometry(ST_R, 8.5, 12, 96, Math.PI * 2), new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.75 }));
  canopy.rotation.x = Math.PI / 2; canopy.scale.z = 0.55; canopy.position.y = MY + 4; group.add(canopy);
  const stNeon = new THREE.Mesh(new THREE.TorusGeometry(ST_R, 0.35, 6, 128), neonRingMat);
  stNeon.rotation.x = Math.PI / 2; stNeon.position.y = MY - 1.6; group.add(stNeon);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + 0.26; metroParts.push({ x: Math.cos(a) * ST_R, y: 0, z: Math.sin(a) * ST_R, w: 3, h: MY - 1, d: 3, color: concrete }); }
  // HQ halo ring floating around the upper tower
  const halo = new THREE.Mesh(new THREE.TorusGeometry(40, 0.6, 8, 160), neonRingMat);
  halo.rotation.x = Math.PI / 2; halo.position.y = 186; group.add(halo);
  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(33, 0.45, 8, 160), neonRingMat);
  halo2.rotation.x = Math.PI / 2; halo2.position.y = 266; group.add(halo2);
  // four guideways along the main avenues
  const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of ARMS) {
    const len = ML - ST_R, mid = (ML + ST_R) / 2;
    const along = dx !== 0;
    metroParts.push({ x: dx * mid, y: MY - 1.4, z: dz * mid, w: along ? len : 11, h: 1.6, d: along ? 11 : len, color: concrete });
    for (const side of [-1, 1]) { // parapets
      metroParts.push({ x: dx * mid + (along ? 0 : side * 5.3), y: MY + 0.2, z: dz * mid + (along ? side * 5.3 : 0), w: along ? len : 0.4, h: 1.1, d: along ? 0.4 : len, color: concrete });
    }
    const nm = new THREE.Mesh(new THREE.BoxGeometry(along ? len : 0.3, 0.25, along ? 0.3 : len), neonRingMat);
    nm.position.set(dx * mid, MY - 1.6, dz * mid); group.add(nm);
    for (let t = ST_R + 30; t < ML; t += 32) { // T-shaped piers
      metroParts.push({ x: dx * t, y: 0, z: dz * t, w: 2.6, h: MY - 2.5, d: 2.6, color: concrete });
      metroParts.push({ x: dx * t, y: MY - 3.4, z: dz * t, w: along ? 3 : 10, h: 2, d: along ? 10 : 3, color: concrete });
    }
  }
  group.add(instanced(base(new THREE.BoxGeometry(1, 1, 1)), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.2 }), metroParts));

  // trains: sleek white capsules with glowing window bands
  const trainBody = new THREE.MeshStandardMaterial({ color: 0xe9edf1, roughness: 0.25, metalness: 0.6 });
  const trainWin = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.0, 2.3) });
  const carGeoM = new THREE.CapsuleGeometry(1.7, 16, 6, 14).rotateZ(Math.PI / 2);
  const winGeo = new THREE.BoxGeometry(15, 0.8, 3.5);
  const makeCar = () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(carGeoM, trainBody); b.castShadow = true; g.add(b);
    const w = new THREE.Mesh(winGeo, trainWin); w.position.y = 0.4; g.add(w);
    group.add(g); return g;
  };
  const CAR = 20.5, NCAR = 6;
  const trains = [];
  ARMS.forEach(([dx, dz], armIdx) => {
    for (const side of [-1, 1]) {
      const cars = Array.from({ length: NCAR }, makeCar);
      trains.push({ type: 'arm', dx, dz, side, cars, ph: armIdx * 1.3 + (side > 0 ? 0 : Math.PI), sp: 0.11 + armIdx * 0.01 });
    }
  });
  for (let k = 0; k < 2; k++) trains.push({ type: 'ring', cars: Array.from({ length: NCAR }, makeCar), ph: k * Math.PI, sp: (k ? -1 : 1) * 0.035 });

  function updateTrains(t, k) {
    trainWin.color.setRGB(1.6, 2.0, 2.3).multiplyScalar(0.35 + k);
    for (const tr of trains) {
      if (tr.type === 'arm') {
        const a = ST_R + 12 + CAR * NCAR / 2, b = ML - CAR * NCAR / 2 - 4;
        const u = 0.5 - 0.5 * Math.cos(t * tr.sp + tr.ph);           // shuttle with smooth braking
        const c = a + (b - a) * u;
        const ox = tr.dz !== 0 ? tr.side * 2.6 : 0, oz = tr.dx !== 0 ? tr.side * 2.6 : 0;
        tr.cars.forEach((car, i) => {
          const sAlong = c + (i - (NCAR - 1) / 2) * CAR;
          car.position.set(tr.dx * sAlong + ox, MY + 2.2, tr.dz * sAlong + oz);
          car.rotation.y = -Math.atan2(tr.dz, tr.dx);
        });
      } else {
        const th0 = t * tr.sp + tr.ph;
        tr.cars.forEach((car, i) => {
          const th = th0 - Math.sign(tr.sp) * i * CAR / RAIL_R;
          car.position.set(Math.cos(th) * RAIL_R, ringY + 2.6, Math.sin(th) * RAIL_R);
          car.rotation.y = -Math.atan2(Math.cos(th), -Math.sin(th));
        });
      }
    }
  }

  // ---------- billboards ----------
  const texs = billboardTextures();
  const billboards = [];
  const cands = P.box.filter((b) => b.bb && b.h > 12 && !b.ry);
  for (let i = 0; i < 400 && billboards.length < 34; i++) {
    const b = cands[Math.floor(r() * cands.length)];
    if (!b || b.used) continue; b.used = true;
    const dist = Math.hypot(b.x, b.z) || 1, ox = b.x / dist, oz = b.z / dist;
    let nx = 0, nz = 0, fw;
    if (Math.abs(ox) > Math.abs(oz)) { nx = Math.sign(ox); fw = b.d; } else { nz = Math.sign(oz) || 1; fw = b.w; }
    const vertical = b.h > 40 && r() < 0.4;
    const pw = vertical ? Math.min(fw * 0.3, 8) : Math.min(fw * 0.7, 30);
    const ph = vertical ? Math.min(pw * 3.2, b.h * 0.6) : pw * 0.5;
    if (!vertical && ph > b.h - 4) continue;
    const geo = vertical ? new THREE.PlaneGeometry(ph, pw).rotateZ(Math.PI / 2) : new THREE.PlaneGeometry(pw, ph);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: pick(texs) }));
    const y = b.y + (vertical ? Math.min(b.h - ph / 2 - 3, b.h * (0.5 + r() * 0.2)) : b.h - ph / 2 - 1.5);
    mesh.position.set(b.x + nx * (b.w / 2 + 0.4), y, b.z + nz * (b.d / 2 + 0.4));
    mesh.rotation.y = nx ? (nx > 0 ? Math.PI / 2 : -Math.PI / 2) : (nz > 0 ? 0 : Math.PI);
    mesh.userData.phase = r() * 10;
    group.add(mesh); billboards.push(mesh); b.billboard = mesh;
  }

  // ---------- beacons ----------
  const beaconGeo = new THREE.BufferGeometry();
  beaconGeo.setAttribute('position', new THREE.Float32BufferAttribute(beacons.flat(), 3));
  beaconGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(beacons.map(() => r()), 1));
  const beaconMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 800 }, uK: { value: 1 } },
    vertexShader: /* glsl */ `attribute float aSeed; uniform float uTime, uScale; varying float vOn;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vOn = step(0.55, fract(uTime*0.6 + aSeed));
      gl_PointSize = max(2.5, 3.0 * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying float vOn; uniform float uK;
      void main(){ float d = length(gl_PointCoord-.5)*2.; float a = exp(-d*d*5.);
      gl_FragColor = vec4(vec3(1.,0.12,0.08)*a*vOn*6.0*uK, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const beaconPts = new THREE.Points(beaconGeo, beaconMat); beaconPts.frustumCulled = false; group.add(beaconPts);

  // ---------- traffic + street lights ----------
  const carStart = [], carDir = [], carMeta = [], street = [];
  for (let k = -half; k <= half; k++) {
    const c = k * G;
    const ext = Math.sqrt(Math.max(0, (R - 30) ** 2 - c * c)) - 8;
    if (ext < 30) continue;
    for (const axis of [0, 1]) {
      const at = (t) => (axis ? [t, c] : [c, t]);
      const spans = []; let a0 = null; // road spans not covered by plaza / parks
      for (let t = -ext; t <= ext; t += 3) {
        const free = !blocked(...at(t));
        if (free && a0 === null) a0 = t;
        if ((!free || t + 3 > ext) && a0 !== null) { if (t - a0 > 20) spans.push([a0, t]); a0 = null; }
      }
      for (const [t0, t1] of spans) {
        const len = t1 - t0, n = Math.floor(len / 6);
        for (let i = 0; i < n; i++) for (const lane of [-1, 1]) {
          const off = lane * (1.8 + (r() < 0.5 ? 0 : 2.2));
          const st = lane > 0 ? t0 : t1;
          carStart.push(axis ? st : c + off, 0.9, axis ? c + off : st);
          carDir.push(...(axis ? [lane, 0, 0] : [0, 0, lane]));
          carMeta.push(len, 8 + r() * 10, r(), lane > 0 ? 1 : 0);
        }
        for (let t = t0; t < t1; t += 20) for (const sd of [-1, 1]) street.push(axis ? t : c + sd * 6.6, 8, axis ? c + sd * 6.6 : t);
      }
    }
  }
  const carGeo = new THREE.BufferGeometry();
  carGeo.setAttribute('position', new THREE.Float32BufferAttribute(carStart, 3));
  carGeo.setAttribute('aDir', new THREE.Float32BufferAttribute(carDir, 3));
  carGeo.setAttribute('aMeta', new THREE.Float32BufferAttribute(carMeta, 4));
  const carMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 800 }, uK: { value: 1 } },
    vertexShader: /* glsl */ `attribute vec3 aDir; attribute vec4 aMeta; uniform float uTime, uScale; varying vec3 vC;
      void main(){ float len = aMeta.x; float t = fract(aMeta.z + uTime * aMeta.y / len);
        vec3 p = position + aDir * t * len; vec4 mv = modelViewMatrix * vec4(p,1.);
        vC = aMeta.w > 0.5 ? vec3(1.0,0.92,0.8) : vec3(1.0,0.08,0.04);
        gl_PointSize = clamp(1.0 * uScale / -mv.z, 1.0, 14.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vC; uniform float uK;
      void main(){ float d = length(gl_PointCoord-.5)*2.; float a = exp(-d*d*4.); gl_FragColor = vec4(vC*a*uK*1.3,1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const cars = new THREE.Points(carGeo, carMat); cars.frustumCulled = false; group.add(cars);
  street.push(...lampsP);
  const stGeo = new THREE.BufferGeometry();
  stGeo.setAttribute('position', new THREE.Float32BufferAttribute(street, 3));
  const stMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 }, uK: { value: 1 } },
    vertexShader: /* glsl */ `uniform float uScale; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.);
      gl_PointSize = clamp(1.6 * uScale / -mv.z, 1.0, 24.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform float uK; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = exp(-d*d*5.);
      gl_FragColor = vec4(vec3(1.0,0.85,0.65)*a*uK*1.1,1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const stPts = new THREE.Points(stGeo, stMat); stPts.frustumCulled = false; group.add(stPts);

  // ---------- building registry for destruction ----------
  const byId = new Map();
  for (const k of Object.keys(P)) for (const b of P[k]) {
    if (b.tid === undefined || b.tid < 0 || !b._mesh) continue;
    let e = byId.get(b.tid);
    if (!e) byId.set(b.tid, e = { tid: b.tid, parts: [], x: 0, z: 0, top: 0, foot: 0, hq: b.tid === HQ_TID, collapsed: false });
    e.parts.push(b);
    e.top = Math.max(e.top, b.y + b.h);
    if (b.y < 1) { e.x = b.x; e.z = b.z; e.foot = Math.max(e.foot, Math.max(b.w, b.d)); }
  }
  const buildings = [...byId.values()];
  const _o = new THREE.Object3D();
  /** pose a building partway through its collapse: k 0..1, sinking into its own dust while leaning */
  function poseCollapse(e, k, dirX, dirZ) {
    const drop = e.top * 1.08 * k;
    const lean = 0.22 * k;
    const touched = new Set();
    for (const b of e.parts) {
      const yc = b.y + b.h * 0.5;
      _o.position.set(b.x + dirX * lean * yc, b.y - drop, b.z + dirZ * lean * yc);
      _o.rotation.set((b.rx || 0) + dirZ * lean, b.ry || 0, (b.rz || 0) - dirX * lean, 'YXZ');
      const crushed = Math.max(0.05, 1 - Math.max(0, k - 0.6) * 1.2); // lower floors pancake at the end
      _o.scale.set(b.w, b.y - drop < 0 ? b.h * crushed : b.h, b.d);
      if (b.y + b.h - drop < -1) _o.scale.set(0, 0, 0);
      _o.updateMatrix();
      b._mesh.setMatrixAt(b._i, _o.matrix);
      touched.add(b._mesh);
      if (b.billboard) b.billboard.visible = false;
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
  }
  return { billboards, neonRingMat, pointMats: [beaconMat, carMat, stMat], tops, ringY, RAIL_R, updateTrains, buildings, poseCollapse, trainGroup: trains, hqExtras: [halo, halo2] };
}
