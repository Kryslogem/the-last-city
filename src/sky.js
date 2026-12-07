import * as THREE from 'three';
import { GLSL_NOISE, rng } from './util.js';

export function buildSky() {
  const uniforms = {
    uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, uSunDisc: { value: 1 },
    uCloud: { value: 0.5 }, uCloudColor: { value: new THREE.Color() }, uTime: { value: 0 }, uGlow: { value: new THREE.Color(0, 0, 0) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uGround, uSunDir, uSunColor, uCloudColor, uGlow; uniform float uSunDisc, uCloud, uTime;
      varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0., 1.), 0.5));
        col = mix(col, uGround, smoothstep(0.0, -0.08, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.);
        col += uSunColor * (pow(sd, 6.) * 0.35 + pow(sd, 48.) * 0.6) ;
        // light pollution dome over the city (city lies around world origin, low in the sky everywhere)
        col += uGlow * exp(-max(h, 0.) * 9.0);
        // clouds
        if (h > 0.0) {
          vec2 uv = d.xz / (h + 0.12) * 1.4;
          uv += vec2(uTime * 0.004, uTime * 0.0015);
          float c = fbm2(uv * 1.1) * 0.65 + fbm2(uv * 3.3 + 5.) * 0.35;
          float cov = smoothstep(0.42, 0.78, c) * uCloud * smoothstep(0.0, 0.18, h);
          float thick = smoothstep(0.5, 0.95, c);
          vec3 lit = uSunColor * 1.4 * pow(sd, 4.0) * (1.0 - thick * 0.7);
          vec3 cc = uCloudColor * (1.15 - thick * 0.6) + lit + uGlow * 0.6 * (1.0 - thick);
          col = mix(col, cc, cov);
          // god-ray rim on clouds near sun
          col += uSunColor * pow(sd, 22.) * (1.0 - cov) * 0.6;
        }
        // sun / moon disc (occluded a bit by clouds handled above via mix ordering)
        col += uSunColor * smoothstep(0.99955, 0.99975, sd) * 25.0 * uSunDisc * step(-0.02, h);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), mat);
  sky.frustumCulled = false; sky.renderOrder = -10;

  // stars
  const r = rng(11); const p = [], s = [];
  for (let i = 0; i < 5000; i++) {
    const u = r(), v = r() * 0.95 + 0.05;
    const th = u * Math.PI * 2, y = v;
    const rr = Math.sqrt(1 - y * y);
    p.push(Math.cos(th) * rr * 8500, y * 8500, Math.sin(th) * rr * 8500); s.push(r());
  }
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  sgeo.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uStars: { value: 1 }, uTime: uniforms.uTime },
    vertexShader: `attribute float aS; varying float vS; uniform float uTime; void main(){ vS = aS; vec4 mv = modelViewMatrix*vec4(position,1.);
      gl_PointSize = 1.0 + pow(aS, 6.) * 2.5; gl_Position = projectionMatrix*mv; gl_Position.z = gl_Position.w*0.99999; }`,
    fragmentShader: `uniform float uStars, uTime; varying float vS; void main(){ float d = length(gl_PointCoord-.5)*2.;
      float tw = 0.7 + 0.3*sin(uTime*3. + vS*100.);
      gl_FragColor = vec4(vec3(0.85,0.9,1.)*(1.-d)*uStars*(0.3+vS*1.2)*tw, 1.); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
  });
  const stars = new THREE.Points(sgeo, starMat); stars.frustumCulled = false; stars.renderOrder = -9;
  return { sky, uniforms, stars, starMat };
}
