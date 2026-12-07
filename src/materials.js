import * as THREE from 'three';
import { GLSL_NOISE } from './util.js';

/** Global uniforms shared (by reference) across every custom material */
export const U = {
  uTime: { value: 0 },
  uLit: { value: 0.6 },        // fraction of lit windows
  uWinGlow: { value: 2.5 },    // window emissive strength
  uNeon: { value: 1 },         // neon trims
  uFire: { value: 1 },         // fires outside the wall
  uFlood: { value: 1 },        // floodlights on the wall
  uFloodColor: { value: new THREE.Color(0.7, 0.85, 1.0) },
  uStreet: { value: 1 },       // street lights / road glow inside city
  uPower: { value: 1 },        // fraction of the city grid still powered (billboards, beams, work lights)
  uBlack: { value: -200 },     // radius of the blackout front, measured from the main gate
  uBurn: { value: 0 },         // how many windows are on fire
  uR: { value: 420 },
  uH: { value: 62 },
};

const VERT_HEAD = /* glsl */ `
attribute vec3 aSize; attribute vec4 aData;
varying vec3 vLocal; varying vec3 vObjN; varying vec4 vData; varying vec3 vSize; varying vec3 vWPt;`;
const VERT_BODY = /* glsl */ `
vLocal = position * aSize; vObjN = normal; vData = aData; vSize = aSize;`;
const WORLD_VERT = /* glsl */ `#include <worldpos_vertex>
  vWP = worldPosition.xyz;
  { vec3 wn = objectNormal;
    #ifdef USE_INSTANCING
      wn = mat3(instanceMatrix) * wn;
    #endif
    vWN = normalize(mat3(modelMatrix) * wn); }`;
const FRAG_HEAD = /* glsl */ `
varying vec3 vLocal; varying vec3 vObjN; varying vec4 vData; varying vec3 vSize; varying vec3 vWPt;
uniform float uTime, uLit, uWinGlow, uNeon, uFire, uBlack, uBurn, uR;
${GLSL_NOISE}`;

/**
 * Futuristic tower material: procedural curtain-wall windows, lit offices at night,
 * reflective glass by day, neon edge / crown trims.
 *  aData.x = seed, aData.y = neon type (0 none, .5-.8 blue, .8-.9 cyan, >.9 magenta)
 *  aData.z = window palette, aData.w = facade style (>0.5 = full glass curtain wall)
 */
export function towerMaterial(cyl = false) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.3 });
  if (cyl) m.defines = { CYL: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWPt = worldPosition.xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
      vec3 winEmit = vec3(0.);
      {
        vec3 n = normalize(vObjN);
        float side = 1.0 - step(0.6, abs(n.y));
        float seed = vData.x;
        int st = int(clamp(vData.w, 0.0, 0.999) * 4.0); // 0 punched concrete, 1 ribbon bands, 2 vertical fins, 3 glass curtain
        float hc;
        #ifdef CYL
          float ang = atan(vLocal.z, vLocal.x);
          hc = ang * 0.5 * vSize.x;
        #else
          hc = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
        #endif
        float cw = st == 0 ? 3.0 : (st == 1 ? 1.7 : (st == 2 ? 1.5 : 1.9));
        float chh = st == 0 ? 3.4 : 3.9;
        vec2 c = vec2(hc / cw + seed * 17.0 + n.x * 3.1 + n.z * 7.3, vLocal.y / chh);
        vec2 id = floor(c), f = fract(c);
        float mx = 0.2, lo = 0.25, hi = 0.85;
        if (st == 1) { mx = 0.025; lo = 0.4; hi = 0.96; }
        else if (st == 2) { mx = 0.14; lo = 0.05; hi = 0.97; }
        else if (st == 3) { mx = 0.03; lo = 0.04; hi = 0.975; }
        float win = step(mx, f.x) * step(f.x, 1.0 - mx) * step(lo, f.y) * step(f.y, hi);
        vec2 fw = fwidth(c);
        float aa = smoothstep(0.1, 0.5, max(fw.x, fw.y));
        win = mix(win, (1.0 - 2.0 * mx) * (hi - lo), aa);
        // mechanical / refuge floors: louvred bands every ~22 floors
        float mech = step(0.955, fract((vLocal.y + seed * 40.0) / (chh * 22.0))) * step(40.0, vSize.y);
        float lobbyH = 6.5;
        win *= side * step(lobbyH, vLocal.y) * step(vLocal.y, vSize.y - 2.2) * (1.0 - mech);
        // lighting pattern: zones of occupied offices
        float r = h21(id + seed * 31.7);
        float row = h21(vec2(id.y * 1.37, seed * 13.1));
        float zone = h21(vec2(floor(id.x / 6.0), floor(id.y / 3.0)) + seed * 7.7);
        float p = uLit * (0.15 + 1.3 * row * row) * (0.3 + 1.2 * zone) * (st == 3 ? 0.8 : 1.0);
        float on = step(1.0 - p, r);
        on = mix(on, clamp(p, 0., 1.), aa);
        vec3 wc = vData.z < 0.45 ? vec3(1.0, 0.72, 0.42) : (vData.z < 0.8 ? vec3(0.85, 0.92, 1.0) : vec3(0.5, 0.85, 1.0));
        float ceil = 0.7 + 0.45 * smoothstep(0.3, 1.0, f.y);
        float blind = h21(id * 2.3 + seed) > 0.72 ? 0.35 + 0.65 * smoothstep(0.55, 0.6, 1.0 - f.y) : 1.0;
        wc *= (0.35 + 0.85 * h21(id * 1.7 + seed)) * mix(1.0, ceil * blind, 1.0 - aa);
        float lobby = side * (1.0 - step(lobbyH, vLocal.y)) * step(0.4, vLocal.y) * step(0.12, fract(hc / 4.0));
        winEmit = wc * win * on * uWinGlow + vec3(1.0, 0.88, 0.7) * lobby * uWinGlow * 0.5;
        // glass: tinted from facade colour, panel-to-panel reflectance variation
        vec3 glass = diffuseColor.rgb * 0.3 + vec3(0.015, 0.022, 0.032);
        glass *= 0.75 + 0.5 * h21(id + 3.0);
        float gl = max(win, lobby * 0.9);
        vec3 frame = diffuseColor.rgb * (st == 2 ? 1.35 : 1.0);
        diffuseColor.rgb = mix(frame, glass, gl);
        roughnessFactor = mix(st == 0 ? 0.85 : 0.4, 0.04 + 0.08 * h21(id * 0.3 + seed), gl);
        metalnessFactor = mix(st == 0 ? 0.0 : 0.6, 0.95, gl);
        // louvres on mech floors
        diffuseColor.rgb *= mix(1.0, 0.45 + 0.35 * step(0.5, fract(vLocal.y * 1.6)), mech * side);
        // concrete weathering on punched facades
        if (st == 0) diffuseColor.rgb *= 0.85 + 0.3 * vnoise(vec2(hc, vLocal.y) * 0.15 + seed * 9.0);
        // neon trims
        if (vData.y > 0.45) {
          vec3 nc = vData.y > 0.93 ? vec3(1.0, 0.3, 0.7) : (vData.y > 0.75 ? vec3(0.15, 0.9, 1.0) : vec3(0.3, 0.55, 1.0));
          #ifdef CYL
            float edge = 0.0;
          #else
            float faceW = abs(n.x) > 0.5 ? vSize.z : vSize.x;
            float edge = 1.0 - smoothstep(0.06, 0.18, 0.5 * faceW - abs(hc));
          #endif
          float crown = 1.0 - smoothstep(0.2, 0.5, abs(vLocal.y - (vSize.y - 1.2)));
          float pulse = 0.85 + 0.15 * sin(uTime * 1.5 + seed * 20.0);
          winEmit += nc * max(edge, crown) * side * uNeon * 2.2 * pulse;
        }
        // blackout front spreading from the gate: lights flicker, then die
        float dG = length(vWPt.xz - vec2(0.0, uR));
        float powered = smoothstep(uBlack - 25.0, uBlack + 25.0, dG);
        float band = step(abs(dG - uBlack), 40.0);
        float fl = step(0.45, fract(sin(floor(uTime * 14.0) + seed * 91.7) * 43758.5));
        winEmit *= mix(powered, powered * fl, band);
        // floors on fire
        float burning = step(1.0 - uBurn * 0.45, h21(id * 3.7 + seed * 5.1)) * step(0.5, h21(vec2(id.y * 0.37, seed)));
        float flame = 0.55 + 0.45 * sin(uTime * 7.0 + id.x * 3.0 + id.y * 5.0) * sin(uTime * 11.0 + id.y);
        winEmit += vec3(1.0, 0.24, 0.03) * burning * win * flame * flame * 3.4 * side;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.25, burning * uBurn);
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += winEmit;');
  };
  return m;
}

/** Bombed-out concrete: empty window holes, grime, soot, rare fire-lit interiors */
export function ruinMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWPt = worldPosition.xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
      vec3 ruinEmit = vec3(0.);
      {
        vec3 n = normalize(vObjN);
        float side = 1.0 - step(0.6, abs(n.y));
        float hc = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
        vec2 c = vec2(hc / 3.4 + vData.x * 11.0 + n.z * 5.0, vLocal.y / 3.2);
        vec2 id = floor(c), f = fract(c);
        float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.8);
        vec2 fw = fwidth(c);
        float aa = smoothstep(0.1, 0.5, max(fw.x, fw.y));
        win = mix(win, 0.3, aa);
        // some windows blown into big holes
        float hole = step(0.93, h21(floor(c / vec2(3.0, 2.0)) + vData.x * 9.0)) * step(2.0, vLocal.y);
        win = max(win, hole * side);
        win *= side * step(2.0, vLocal.y) * step(vLocal.y, vSize.y - 0.9);
        vec2 gp = vec2(hc, vLocal.y);
        float gn = fbm2(gp * 0.12 + vData.x * 40.0);
        float grime = (0.5 + 0.6 * gn) * mix(0.55, 1.0, smoothstep(0.0, 7.0, vLocal.y));
        // soot streaks above windows
        float soot = smoothstep(0.0, 1.0, 1.0 - fract(c.y)) * step(0.7, h21(vec2(id.x, seed2(id))));
        grime *= 1.0 - 0.35 * soot * side;
        // charred top edge
        grime *= mix(0.45, 1.0, smoothstep(0.0, 3.0, vSize.y - vLocal.y));
        diffuseColor.rgb *= grime;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.01, 0.009), win * 0.95);
        float fl = step(0.982, h21(id * 1.31 + vData.x * 3.3));
        float flick = 0.55 + 0.45 * sin(uTime * 7.0 + id.x * 3.0 + id.y * 5.0) * sin(uTime * 11.3 + id.y);
        ruinEmit = vec3(1.0, 0.36, 0.07) * fl * win * uFire * flick * 2.2;
      }`)
      .replace('float h21(vec2 p)', 'float seed2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }\nfloat h21(vec2 p)')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += ruinEmit;');
  };
  return m;
}

/** Concrete with world-space triplanar mapping (no stretched UVs on huge blocks) + fake floodlight pools */
export function wallMaterial(map, { scale = 1 / 40, tint = [0.9, 0.88, 0.84], flood = true, rough = 0.88 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(...tint), roughness: rough, metalness: 0.02 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uTri: { value: scale } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', WORLD_VERT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uFlood, uR, uH, uTri; uniform vec3 uFloodColor;\n' + GLSL_NOISE)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 bw = pow(abs(normalize(vWN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tx = texture2D(map, vWP.zy * uTri).rgb, ty = texture2D(map, vWP.xz * uTri).rgb, tz = texture2D(map, vWP.xy * uTri).rgb;
        vec3 tri = tx * bw.x + ty * bw.y + tz * bw.z;
        // large-scale discoloration + dirt accumulating near the ground
        float big = fbm2(vWP.xz * 0.01 + vWP.y * 0.02);
        tri *= 0.82 + 0.3 * big;
        tri *= mix(0.62, 1.0, smoothstep(0.0, 14.0, vWP.y));
        diffuseColor.rgb *= tri;`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      ${flood ? `{
        float rr = length(vWP.xz);
        float outer = smoothstep(uR + 2.0, uR + 6.0, rr);
        float ang = atan(vWP.z, vWP.x);
        float spot = pow(0.5 + 0.5 * cos(ang * 120.0), 5.0);
        float vert = smoothstep(uH * 0.05, uH * 0.95, vWP.y);
        float topGlow = smoothstep(uH - 4.0, uH + 2.0, vWP.y) * (1.0 - smoothstep(uH + 6.0, uH + 20.0, vWP.y));
        totalEmissiveRadiance += uFloodColor * uFlood * (outer * spot * vert * 0.55 + topGlow * 0.1) * diffuseColor.rgb;
      }` : ''}`);
  };
  return m;
}

/** Ground outside: dusty texture + floodlight pools at the base of the wall */
export function groundMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(0.78, 0.74, 0.68), roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', WORLD_VERT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uFlood, uR, uFire; uniform vec3 uFloodColor;\n' + GLSL_NOISE)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        float big = fbm2(vWP.xz * 0.004);
        diffuseColor.rgb *= 0.65 + 0.6 * big;
        // ash / scorched patches
        diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.55, 0.75, fbm2(vWP.xz * 0.012 + 7.0));`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      {
        float rr = length(vWP.xz);
        float ang = atan(vWP.z, vWP.x);
        float spot = pow(0.5 + 0.5 * cos(ang * 120.0), 4.0);
        float band = smoothstep(uR + 20.0, uR + 34.0, rr) * (1.0 - smoothstep(uR + 40.0, uR + 110.0, rr));
        totalEmissiveRadiance += uFloodColor * uFlood * band * spot * 0.35 * diffuseColor.rgb;
      }`);
  };
  return m;
}

/** Inner-city ground: asphalt road grid (60 m blocks, 12 m roads), sidewalks, lane marks, light pools */
export function cityGroundMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', WORLD_VERT);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uStreet, uTime;\n' + GLSL_NOISE)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
      vec3 gEmit = vec3(0.);
      {
        vec2 p = vWP.xz;
        vec2 m60 = abs(mod(p + 30.0, 60.0) - 30.0);
        float dx = m60.x, dz = m60.y;
        float roadX = 1.0 - step(6.0, dx), roadZ = 1.0 - step(6.0, dz);
        float road = max(roadX, roadZ);
        float walk = (1.0 - road) * max(1.0 - step(9.5, dx), 1.0 - step(9.5, dz));
        float n = vnoise(p * 0.7) * 0.5 + vnoise(p * 3.1) * 0.5;
        vec3 asphalt = vec3(0.035, 0.038, 0.042) * (0.8 + 0.4 * n);
        vec3 pave = vec3(0.24, 0.235, 0.23) * (0.85 + 0.3 * n);
        // paving tiles
        vec2 tl = fract(p / 1.5); pave *= 0.85 + 0.15 * step(0.06, min(tl.x, tl.y));
        vec3 plaza = vec3(0.17, 0.17, 0.175) * (0.85 + 0.3 * n);
        vec3 col = mix(plaza, pave, walk);
        col = mix(col, asphalt, road);
        float laneX = roadX * (1.0 - step(0.15, abs(dx - 0.0))) * step(0.5, fract(p.y / 6.0));
        float laneZ = roadZ * (1.0 - roadX) * (1.0 - step(0.15, dz)) * step(0.5, fract(p.x / 6.0));
        // crosswalk stripes near intersections
        float zebraX = roadZ * (1.0 - roadX) * step(6.5, dx) * step(dx, 9.0) * step(0.5, fract(p.x / 1.2));
        float zebraZ = roadX * (1.0 - roadZ) * step(6.5, dz) * step(dz, 9.0) * step(0.5, fract(p.y / 1.2));
        float lane = max(laneX, laneZ);
        col = mix(col, vec3(0.7), max(lane, max(zebraX, zebraZ) * 0.8));
        diffuseColor.rgb = col;
        roughnessFactor = mix(0.75, 0.2, road);
        float poolX = roadX * exp(-pow(dx - 5.5, 2.0) * 0.1) * pow(0.5 + 0.5 * cos(p.y / 20.0 * 6.2831), 6.0);
        float poolZ = roadZ * exp(-pow(dz - 5.5, 2.0) * 0.1) * pow(0.5 + 0.5 * cos(p.x / 20.0 * 6.2831), 6.0);
        gEmit = vec3(1.0, 0.82, 0.6) * (poolX + poolZ) * uStreet * 0.18;
        gEmit += vec3(0.2, 0.8, 1.0) * lane * uStreet * 0.3;
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmit;');
  };
  return m;
}
