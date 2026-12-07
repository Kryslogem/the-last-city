import * as THREE from 'three';

export function rng(seed = 1) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, oct = 5) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * noise2(x * f, y * f); f *= 2.03; amp *= 0.5; }
  return s;
}

/** GLSL helpers shared by many shaders */
export const GLSL_NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
float fbm2(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
`;

/** Build an InstancedMesh from a list of {x,y,z,w,h,d,ry,rx,rz,color,data:[4]} entries */
export function instanced(geo, mat, list, { shadow = true, receive = true, chunk = 0 } = {}) {
  if (chunk > 0 && list.length > 64) {
    const cells = new Map();
    for (const b of list) {
      const k = Math.floor(b.x / chunk) * 100000 + Math.floor(b.z / chunk);
      (cells.get(k) || cells.set(k, []).get(k)).push(b);
    }
    const group = new THREE.Group();
    for (const part of cells.values()) group.add(instanced(geo.clone(), mat, part, { shadow, receive }));
    geo.dispose();
    return group;
  }
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const size = new Float32Array(list.length * 3);
  const data = new Float32Array(list.length * 4);
  const o = new THREE.Object3D();
  const col = new THREE.Color();
  list.forEach((b, i) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(b.rx || 0, b.ry || 0, b.rz || 0);
    o.scale.set(b.w, b.h, b.d);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    size.set([b.w, b.h, b.d], i * 3);
    data.set(b.data || [0, 0, 0, 0], i * 4);
    if (b.color) mesh.setColorAt(i, col.setRGB(b.color[0], b.color[1], b.color[2]));
    b._mesh = mesh; b._i = i;
  });
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
  mesh.castShadow = shadow;
  mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  return mesh;
}
