import * as THREE from 'three'
import { LAYER, material } from './shared.ts'

/** 雨夜云底：被城市灯光从下方照亮，闪电时从云里透光 */
export class Sky {
  readonly mesh: THREE.Mesh
  private readonly mat: THREE.ShaderMaterial
  private readonly bolt = { value: new THREE.Vector4(0, 0.3, 1, 0) }
  private next = 6
  private level = 0
  private strikes = 0
  onThunder: ((delay: number, strength: number) => void) | null = null

  constructor() {
    this.mat = material({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uBolt: this.bolt },
      vertex: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragment: /* glsl */ `
        varying vec3 vD; uniform vec4 uBolt;
        float cloud(vec2 p) { float a = texture2D(uNoise, p).r, b = texture2D(uNoise, p * 2.7 + a * .12).r, c = texture2D(uNoise, p * 7.3 - uTime * .002).a; return a * .55 + b * .3 + c * .15; }
        void main() {
          vec3 d = normalize(vD);
          float h = max(d.y, 0.0);
          vec2 p = d.xz / (h + .16) * .055 + uTime * vec2(.0011, .0007);
          float c = cloud(p), c2 = cloud(p + normalize(d.xz + 1e-4) * .012);
          float body = smoothstep(.36, .68, c), lit = sat((c2 - c) * 7.0 + .5);
          vec3 glow = mix(uSkyGlow, uFogLow * 1.4, sat(h * 1.7));
          vec3 col = mix(uFogHigh * .9, glow * (.7 + 2.3 * lit), body) * mix(1.7, .85, smoothstep(0.0, .8, h));
          // 远处城区的光穹
          float az = atan(d.z, d.x);
          float dome = pow(1.0 - h, 9.0);
          col += dome * (uNeonA * (.5 + .5 * sin(az * 2.0 + 1.0)) + uNeonB * (.5 + .5 * sin(az * 3.0 + 4.0)) + uNeonC * .35 * (.5 + .5 * sin(az * 5.0))) * .3;
          col += uFogLow * dome * 1.2;
          vec3 bd = normalize(vec3(uBolt.x, uBolt.y, uBolt.z));
          float near = pow(sat(dot(d, bd)), 14.0);
          col += uBolt.w * vec3(.62, .74, 1.0) * (near * 2.4 * (.25 + body) + .16 * body);
          // 闪电枝条：在方位角上抖动的一条亮线
          float a = az - atan(bd.z, bd.x); a = mod(a + PI, 2.0 * PI) - PI;
          float jag = (texture2D(uNoise, vec2(h * 1.3, uBolt.x)).r - .5) * .34 + (texture2D(uNoise, vec2(h * 6.0, uBolt.z)).r - .5) * .07;
          float line = smoothstep(.0045, .0, abs(a - jag)) * smoothstep(bd.y + .16, bd.y, h);
          col += uBolt.w * uBolt.w * line * vec3(5.0, 6.0, 9.0);
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 100
    this.mesh.layers.set(LAYER.solid)
  }

  /** 返回当前闪电亮度 */
  update(dt: number) {
    this.next -= dt
    if (this.next <= 0) {
      const a = Math.random() * Math.PI * 2
      if (this.strikes === 0) {
        this.bolt.value.set(Math.cos(a), 0.12 + Math.random() * 0.3, Math.sin(a), 0)
        this.strikes = 1 + Math.floor(Math.random() * 3)
        this.onThunder?.(0.6 + Math.random() * 2.2, 0.5 + Math.random() * 0.5)
      }
      this.level = 0.55 + Math.random() * 0.45
      this.strikes--
      this.next = this.strikes > 0 ? 0.07 + Math.random() * 0.12 : 9 + Math.random() * 16
    }
    this.level *= Math.exp(-dt * 7.5)
    this.bolt.value.w = this.level
    return this.level
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose() }
}
