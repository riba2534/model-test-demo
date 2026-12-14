import * as THREE from "three";
import { softDotTexture, sparkleTexture } from "./textures.js";

// 粒子系统：一个固定容量的 Points，CPU 更新位置，GPU 按点精灵渲染。
// 尘土、水花、火星、羽毛、彩纸都走这里。
const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aRot;
attribute float aSpark;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vRot;
varying float vSpark;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vSpark = aSpark;
  vRot = vec2(cos(aRot), sin(aRot));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uDot;
uniform sampler2D uStar;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vRot;
varying float vSpark;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  p = mat2(vRot.x, -vRot.y, vRot.y, vRot.x) * p + 0.5;
  float a = mix(texture2D(uDot, p).a, texture2D(uStar, p).a, vSpark);
  if (a * vAlpha < 0.004) discard;
  gl_FragColor = vec4(vColor, a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const _c = new THREE.Color();

export class Particles {
  constructor(scene, max = 900) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.spark = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.shrink = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    this.aSpark = new THREE.BufferAttribute(this.spark, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.aPos);
    g.setAttribute("aColor", this.aCol);
    g.setAttribute("aSize", this.aSize);
    g.setAttribute("aAlpha", this.aAlpha);
    g.setAttribute("aRot", this.aRot);
    g.setAttribute("aSpark", this.aSpark);
    g.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 600 }, uDot: { value: softDotTexture() }, uStar: { value: sparkleTexture() } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this.geo = g;
  }

  setViewport(heightPx, fovDeg) {
    this.uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  // o: { x,y,z, vx,vy,vz, spread, count, color, color2, size, sizeVar, life, gravity, drag, spark, spin, shrink, dir, cone }
  emit(o) {
    const n = o.count ?? 1;
    for (let k = 0; k < n; k++) {
      const i = this.count;
      if (i >= this.max) return;
      this.count++;
      const spread = o.spread ?? 0;
      const cone = o.cone ?? 0;
      let vx = (Math.random() - 0.5) * 2 * spread + (o.vx || 0);
      let vy = (Math.random() - 0.5) * 2 * spread + (o.vy || 0);
      let vz = (Math.random() - 0.5) * 2 * spread + (o.vz || 0);
      if (cone && o.dir) {
        vx = o.dir[0] * cone * (0.4 + Math.random() * 0.6) + vx * 0.35;
        vy = o.dir[1] * cone * (0.4 + Math.random() * 0.6) + vy * 0.35;
        vz = o.dir[2] * cone * (0.4 + Math.random() * 0.6) + vz * 0.35;
      }
      this.pos[i * 3] = o.x;
      this.pos[i * 3 + 1] = o.y;
      this.pos[i * 3 + 2] = o.z;
      this.vel[i * 3] = vx;
      this.vel[i * 3 + 1] = vy;
      this.vel[i * 3 + 2] = vz;
      _c.set(o.color);
      if (o.color2 && Math.random() < 0.5) _c.set(o.color2);
      this.col[i * 3] = _c.r;
      this.col[i * 3 + 1] = _c.g;
      this.col[i * 3 + 2] = _c.b;
      const life = (o.life ?? 0.8) * (0.7 + Math.random() * 0.6);
      this.life[i] = life;
      this.maxLife[i] = life;
      const size = (o.size ?? 0.2) * (1 + (Math.random() - 0.5) * (o.sizeVar ?? 0.5));
      this.baseSize[i] = size;
      this.size[i] = size;
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 0.98;
      this.rot[i] = Math.random() * 6.28;
      this.spin[i] = (Math.random() - 0.5) * (o.spin ?? 0);
      this.spark[i] = o.spark ?? 0;
      this.shrink[i] = o.shrink ?? 0;
      this.alpha[i] = 1;
    }
  }

  update(dt) {
    const { pos, vel, life, maxLife, alpha, size, baseSize, grav, drag, rot, spin, shrink } = this;
    let w = 0;
    for (let i = 0; i < this.count; i++) {
      life[i] -= dt;
      if (life[i] <= 0) continue;
      const d = Math.pow(drag[i], dt * 60);
      vel[i * 3] *= d;
      vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt;
      vel[i * 3 + 2] *= d;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const t = life[i] / maxLife[i];
      alpha[i] = t < 0.25 ? t / 0.25 : 1;
      size[i] = baseSize[i] * (1 - shrink[i] * (1 - t));
      rot[i] += spin[i] * dt;
      // 把存活粒子压到数组前面
      if (w !== i) {
        for (let k = 0; k < 3; k++) {
          pos[w * 3 + k] = pos[i * 3 + k];
          vel[w * 3 + k] = vel[i * 3 + k];
          this.col[w * 3 + k] = this.col[i * 3 + k];
        }
        life[w] = life[i];
        maxLife[w] = maxLife[i];
        alpha[w] = alpha[i];
        size[w] = size[i];
        baseSize[w] = baseSize[i];
        grav[w] = grav[i];
        drag[w] = drag[i];
        rot[w] = rot[i];
        spin[w] = spin[i];
        this.spark[w] = this.spark[i];
        shrink[w] = shrink[i];
      }
      w++;
    }
    this.count = w;
    this.geo.setDrawRange(0, w);
    for (const a of [this.aPos, this.aCol, this.aSize, this.aAlpha, this.aRot, this.aSpark]) a.needsUpdate = true;
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }

  // ---- 常用预设 ----
  dust(x, y, z, n = 6, strength = 1) {
    this.emit({ x, y: y + 0.05, z, count: n, spread: 0.6, vy: 1.2 * strength, vz: 2.5, size: 0.32, sizeVar: 0.8, life: 0.55, gravity: -0.6, drag: 0.9, color: 0xe8dcc4, color2: 0xf6efe2, spin: 3 });
  }
  splash(x, y, z, n = 14, strength = 1) {
    this.emit({ x, y, z, count: n, spread: 1.4, vy: 4.5 * strength, size: 0.24, sizeVar: 0.7, life: 0.8, gravity: 11, color: 0xeaf7ff, color2: 0xbfe6f5 });
  }
  sparkle(x, y, z, n = 8, color = 0xfff2b0, color2 = 0xffffff) {
    this.emit({ x, y, z, count: n, spread: 2.4, size: 0.34, sizeVar: 0.8, life: 0.5, gravity: 1.5, drag: 0.9, spark: 1, spin: 6, shrink: 0.7, color, color2 });
  }
  feathers(x, y, z, n = 10) {
    this.emit({ x, y, z, count: n, spread: 3, vy: 2.5, vz: 1, size: 0.3, sizeVar: 0.6, life: 1.3, gravity: 2.2, drag: 0.94, spin: 7, color: 0xfbf7ef, color2: 0xe9e6df });
  }
  confetti(x, y, z, n = 26) {
    const cols = [0xe85d4a, 0xf5c518, 0x2bb3a6, 0x4a7fd0, 0xffffff, 0xf2789a];
    for (let i = 0; i < n; i++)
      this.emit({ x, y, z, count: 1, spread: 0.4, vy: 5 + Math.random() * 4, vx: (Math.random() - 0.5) * 7, vz: (Math.random() - 0.5) * 5, size: 0.2, sizeVar: 0.4, life: 1.5, gravity: 7, drag: 0.96, spin: 9, color: cols[i % cols.length] });
  }
  burst(x, y, z, color = 0xffc46b, n = 18) {
    this.emit({ x, y, z, count: n, spread: 6, size: 0.4, sizeVar: 0.9, life: 0.45, gravity: 2, drag: 0.88, spark: 1, spin: 5, shrink: 0.8, color, color2: 0xffffff });
  }
  trail(x, y, z, color = 0x9fe8ff) {
    this.emit({ x: x + (Math.random() - 0.5) * 0.3, y: y + Math.random() * 1.4, z, count: 1, spread: 0.4, vz: 5, size: 0.36, sizeVar: 0.6, life: 0.5, drag: 0.92, color, color2: 0xffffff, shrink: 0.9 });
  }
}
