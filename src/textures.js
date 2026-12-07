import * as THREE from 'three';
import { rng } from './util.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true, rep = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Weathered white concrete with panel seams and rain streaks */
export function concreteTexture() {
  const [c, g] = canvas(1024, 1024);
  const r = rng(7);
  g.fillStyle = '#d4d0c7'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 70; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 30 + r() * 140, a = r() * 0.09;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(110,100,88,${a})`); gr.addColorStop(1, 'rgba(110,100,88,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 26000; i++) {
    const v = r() < 0.5 ? 40 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${r() * 0.07})`;
    const s = r() * 2.5 + 0.5; g.fillRect(r() * 1024, r() * 1024, s, s);
  }
  // panel seams
  g.strokeStyle = 'rgba(45,42,38,0.55)'; g.lineWidth = 3;
  for (let y = 0; y <= 1024; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  g.lineWidth = 2;
  for (let x = 0; x <= 1024; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 1024); g.stroke(); }
  // rain streaks hanging from every seam
  for (let i = 0; i < 520; i++) {
    const x = r() * 1024, w = 1 + r() * 7, len = 30 + r() * 260;
    const y0 = Math.floor(r() * 8) * 128 + 2;
    const a = 0.05 + r() * 0.2;
    const gr = g.createLinearGradient(0, y0, 0, y0 + len);
    gr.addColorStop(0, `rgba(55,50,44,${a})`); gr.addColorStop(1, 'rgba(55,50,44,0)');
    g.fillStyle = gr; g.fillRect(x, y0, w, len);
  }
  // bolts
  g.fillStyle = 'rgba(40,38,34,0.5)';
  for (let x = 32; x < 1024; x += 64) for (let y = 12; y < 1024; y += 128) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
  return tex(c);
}

/** Desert-dust ground with cracks and debris */
export function groundTexture() {
  const [c, g] = canvas(1024, 1024);
  const r = rng(99);
  g.fillStyle = '#7d7265'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 160; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 40 + r() * 180;
    const dark = r() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, dark ? `rgba(40,35,30,${r() * 0.25})` : `rgba(170,155,135,${r() * 0.2})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 40000; i++) {
    const v = Math.floor(r() * 200);
    g.fillStyle = `rgba(${v},${v * 0.92},${v * 0.82},${r() * 0.25})`;
    const s = r() * 2.6 + 0.4; g.fillRect(r() * 1024, r() * 1024, s, s);
  }
  g.strokeStyle = 'rgba(30,26,22,0.35)';
  for (let i = 0; i < 90; i++) {
    let x = r() * 1024, y = r() * 1024; g.lineWidth = 0.5 + r() * 1.5;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 12; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  return tex(c);
}

export function softDot() {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return tex(c, false, false);
}

export function smokeTexture() {
  const [c, g] = canvas(128, 128);
  const r = rng(5);
  for (let i = 0; i < 26; i++) {
    const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 18 + r() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  return tex(c, false, false);
}

/** Invented brand billboards — glowing ads inside the rich city */
const ADS = [
  ['AURORA', 'LIVE BRIGHTER', ['#0b2a4a', '#1aa3ff'], '#bff3ff'],
  ['NEXA', 'THE FUTURE IS SAFE', ['#2a0636', '#ff3fb4'], '#ffd6f2'],
  ['HELIOS', 'CLEAN ENERGY · 24/7', ['#331a00', '#ffb02e'], '#fff1cc'],
  ['VITA+', 'HEALTH FOR CITIZENS', ['#002c22', '#22ffc0'], '#d2fff1'],
  ['ORBITAL', 'NEXT STOP: TOMORROW', ['#0d0b3a', '#6a5cff'], '#e0dcff'],
  ['KAIRO', 'SMART LIVING', ['#00262e', '#00e1ff'], '#d6fbff'],
  ['LUMEN', 'STAY INSIDE · STAY WELL', ['#2e0010', '#ff2d55'], '#ffd9e1'],
  ['SECTOR 7', 'RESIDENTS ONLY', ['#101820', '#7fd6ff'], '#ffffff'],
];
export function billboardTextures() {
  return ADS.map(([name, tag, [c0, c1], fg], i) => {
    const [c, g] = canvas(512, 256);
    const gr = g.createLinearGradient(0, 0, 512, 256);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    // geometric motif
    g.globalAlpha = 0.25; g.strokeStyle = fg; g.lineWidth = 2;
    for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(420, 128, 20 + k * 18, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 0; y < 256; y += 4) g.fillRect(0, y, 512, 1);
    g.fillStyle = fg; g.font = '800 82px "Segoe UI", Arial'; g.textBaseline = 'middle';
    g.shadowColor = fg; g.shadowBlur = 18;
    g.fillText(name, 34, 108);
    g.shadowBlur = 0; g.font = '600 26px "Segoe UI", Arial'; g.globalAlpha = 0.85;
    g.fillText(tag, 38, 182);
    g.globalAlpha = 1; g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, 500, 244);
    const t = tex(c, true, false);
    return t;
  });
}

export function signTexture(line1, line2) {
  const [c, g] = canvas(512, 160);
  g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#8c2a1e'; g.fillRect(0, 0, 512, 46); g.fillRect(0, 140, 512, 20);
  g.fillStyle = '#f3e9dc'; g.font = '700 28px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(line1, 256, 24);
  g.fillStyle = '#5a1810'; g.font = '700 26px Arial'; g.fillText(line2, 256, 92);
  const r = rng(3);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(60,40,30,${r() * 0.18})`; g.fillRect(r() * 512, r() * 160, 2, 2); }
  return tex(c, true, false);
}

/** Heavy steel blast-door plating: plates, rivets, rust runs, hazard stripes */
export function steelDoorTexture() {
  const [c, g] = canvas(1024, 1024);
  const r = rng(21);
  g.fillStyle = '#3b3d40'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 30000; i++) { const v = 30 + r() * 60; g.fillStyle = `rgba(${v},${v},${v + 4},${r() * 0.3})`; g.fillRect(r() * 1024, r() * 1024, 2, 2); }
  for (let y = 0; y < 1024; y += 128) for (let x = -128; x < 1024; x += 256) {
    const o = (y / 128) % 2 ? 128 : 0;
    g.fillStyle = `rgba(${50 + r() * 25},${52 + r() * 25},${56 + r() * 25},0.55)`; g.fillRect(x + o + 3, y + 3, 250, 122);
    g.strokeStyle = 'rgba(10,10,12,0.9)'; g.lineWidth = 4; g.strokeRect(x + o + 1, y + 1, 254, 126);
    g.fillStyle = 'rgba(160,160,165,0.6)';
    for (let k = 12; k < 250; k += 22) { g.beginPath(); g.arc(x + o + k, y + 10, 2.6, 0, 7); g.fill(); g.beginPath(); g.arc(x + o + k, y + 118, 2.6, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 160; i++) {
    const x = r() * 1024, y0 = Math.floor(r() * 8) * 128 + 6, len = 30 + r() * 200;
    const gr = g.createLinearGradient(0, y0, 0, y0 + len);
    gr.addColorStop(0, `rgba(120,60,25,${0.25 + r() * 0.35})`); gr.addColorStop(1, 'rgba(120,60,25,0)');
    g.fillStyle = gr; g.fillRect(x, y0, 2 + r() * 6, len);
  }
  g.save(); g.beginPath(); g.rect(0, 924, 1024, 100); g.clip();
  g.fillStyle = '#c9a018'; g.fillRect(0, 924, 1024, 100);
  g.fillStyle = '#151515';
  for (let x = -200; x < 1200; x += 80) { g.beginPath(); g.moveTo(x, 1024); g.lineTo(x + 40, 1024); g.lineTo(x + 140, 924); g.lineTo(x + 100, 924); g.fill(); }
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(40,30,20,${r() * 0.35})`; g.fillRect(r() * 1024, 924 + r() * 100, 3, 3); }
  g.restore();
  g.fillStyle = 'rgba(230,230,230,0.7)'; g.font = '700 64px Arial'; g.fillText('G-01', 60, 860);
  return tex(c);
}
