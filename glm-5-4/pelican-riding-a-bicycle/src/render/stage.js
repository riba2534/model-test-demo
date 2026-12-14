import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GLOBAL } from "./materials.js";
import { Sky } from "./sky.js";
import { Sea } from "./sea.js";
import { makePalette, samplePalette, dayPhase } from "../world/palette.js";
import { TUNE } from "../config.js";
import { clamp, lerp } from "../core/math.js";
import { QualityGovernor } from "../logic/adaptive.js";

// 雾按“到相机的直线距离”计算，而不是视深。否则画面左右两侧远处的海面不会被雾吞掉，和天际线接不上。
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = length( mvPosition.xyz );
#endif`;

// 三档画质。dpr 是像素比上限；pixels 是渲染分辨率的像素预算（超高分屏不会一上来就满分辨率）；
// samples 按实际像素比决定几重采样：高分屏本身点距就细，不需要再叠 4 重。
export const QUALITY = {
  high: { rank: 2, dpr: 2, pixels: 9.4e6, shadow: 2048, bloom: true, samples: (pr) => (pr >= 1.6 ? [2] : [4, 2]) },
  medium: { rank: 1, dpr: 1.5, pixels: 5.0e6, shadow: 1024, bloom: true, samples: (pr) => (pr >= 1.4 ? [0] : [2]) },
  low: { rank: 0, dpr: 1, pixels: 2.1e6, shadow: 512, bloom: false, samples: () => [0] },
};
const TIER_BY_RANK = ["low", "medium", "high"];

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uHit: { value: 0 },
    uVignette: { value: 0.42 },
    uAspect: { value: 1.777 },
    uSat: { value: 1.07 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSpeed;
    uniform float uHit;
    uniform float uVignette;
    uniform float uAspect;
    uniform float uSat;
    varying vec2 vUv;
    float hash21(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      c.x *= uAspect;
      float r = length(c);
      vec3 col;
      if (uHit > 0.002) {
        // 受击：红蓝通道沿径向错开，产生色差
        vec2 off = (uv - 0.5) * r * uHit * 0.035;
        col.r = texture2D(tDiffuse, uv + off).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - off).b;
      } else {
        col = texture2D(tDiffuse, uv).rgb;
      }
      // 最后一道净化：无论画面里哪个环节算出了 NaN 或无穷大，都不让它上屏成黑块
      col = clamp(col, vec3(0.0), vec3(40.0));
      if (any(notEqual(col, col))) col = vec3(0.0);
      if (uSpeed > 0.002) {
        // 冲刺：径向模糊 + 一圈圈闪动的速度线
        vec3 acc = col;
        float wsum = 1.0;
        vec2 dir = (uv - 0.5) * r * 0.26 * uSpeed;
        for (int i = 1; i < 6; i++) {
          float t = float(i) / 5.0;
          float w = 1.0 - t * 0.7;
          acc += texture2D(tDiffuse, uv - dir * t).rgb * w;
          wsum += w;
        }
        col = mix(col, acc / wsum, clamp(uSpeed * 1.2, 0.0, 1.0));
        float a = atan(c.y, c.x);
        float cell = floor((a / 6.2831853 + 0.5) * 56.0);
        float tick = floor(uTime * 26.0);
        float on = step(0.80, hash21(vec2(cell, tick)));
        float start = 0.3 + hash21(vec2(cell, tick + 7.0)) * 0.42;
        float f = fract((a / 6.2831853 + 0.5) * 56.0) - 0.5;
        float line = on * smoothstep(start, start + 0.06, r) * smoothstep(0.09, 0.0, abs(f)) * smoothstep(0.28, 0.6, r);
        col += vec3(1.0, 0.96, 0.88) * line * 0.5 * uSpeed;
      }
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col *= 1.0 - uVignette * smoothstep(0.42, 1.15, r);
      col = mix(col, vec3(1.0, 0.26, 0.2) * 1.6, uHit * 0.4 * smoothstep(0.25, 1.0, r));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class Stage {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xf2c497, TUNE.view.fogNear, TUNE.view.fogFar);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2600);
    this.camera.position.set(0, 2.6, 6.5);
    this.pal = makePalette();

    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
    }));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // r187 起 PCFSoft 已移除
    renderer.shadowMap.autoUpdate = true;

    // 光照：太阳/月亮（投影）+ 半球环境光 + 相机方向的补光
    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 3));
    sun.castShadow = true;
    sun.shadow.camera.left = -17;
    sun.shadow.camera.right = 17;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 190;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 2.5;
    sun.target.position.set(0, 0, -9);
    this.scene.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd6ff, 0xd9a878, 0.95);
    this.fill = new THREE.DirectionalLight(0xdfe8ff, 0.5);
    this.fill.position.set(-8, 9, 16);
    this.fill.target.position.set(0, 1, -2);
    this.scene.add(this.hemi, this.fill, this.fill.target);
    // 夜间的车灯：照亮前方的路面和骑手自己
    this.headlight = new THREE.SpotLight(0xfff0c0, 0, 34, 0.55, 0.6, 1.2);
    this.headlight.position.set(0, 0.85, -0.6);
    this.headlight.target.position.set(0, -0.6, -16);
    this.glowLight = new THREE.PointLight(0xffd890, 0, 8, 1.7);
    this.glowLight.position.set(0, 0.86, -0.72); // 就放在车灯位置

    this.sky = new Sky();
    this.scene.add(this.sky.mesh);
    this.sea = new Sea();
    this.scene.add(this.sea.mesh);

    // ---- 画质与后处理 ----
    this.composer = null;
    this.quality = null;
    this.autoQuality = true;
    this.ready = false; // 场景内容就绪后置真。此后任何清空画布的操作都要在同一帧里立刻补画
    this.canvasCleared = false;
    this.frameMs = 16.7;
    this.stats = { clears: 0, syncRedraws: 0, tierChanges: 0 };
    this.onTierChange = null;
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.bufferType = this._probeType();
    this.governor = new QualityGovernor({ rank: 0, warmup: 3 });
    this._setTier(this.initialTier());
    this.governor.setRank(QUALITY[this.quality].rank, 3);
  }

  initialTier() {
    const touch = navigator.maxTouchPoints > 1 && window.innerWidth < 1100;
    return touch ? "medium" : "high";
  }

  // ---- 能力探测：先按理想配置试，确认不行再退让 ----

  // 能否把场景画进半精度浮点缓冲（HDR 与泛光需要）；不行就退到 8 位
  _probeType() {
    for (const type of [THREE.HalfFloatType, THREE.UnsignedByteType])
      if (this._framebufferOk({ type, samples: 0 })) return type;
    return THREE.UnsignedByteType;
  }

  // 建一个 4×4 的目标并检查帧缓冲是否完整。samples > 0 时 three 会绑定多重采样帧缓冲
  _framebufferOk(opts) {
    const gl = this.renderer.getContext();
    const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, stencilBuffer: false, ...opts });
    this.renderer.setRenderTarget(rt);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    this.renderer.setRenderTarget(null);
    rt.dispose();
    return ok;
  }

  // 当前档位实际可用的采样数
  _samples(q) {
    const wanted = q.samples(this._pixelRatio(q));
    const key = wanted.join(",");
    this._sampleCache ??= new Map();
    if (!this._sampleCache.has(key)) {
      let ok = 0;
      for (const n of wanted)
        if (this._framebufferOk({ type: this.bufferType, samples: n })) {
          ok = n;
          break;
        }
      this._sampleCache.set(key, ok);
    }
    return this._sampleCache.get(key);
  }

  _pixelRatio(q) {
    const cap = Math.min(window.devicePixelRatio || 1, q.dpr);
    const budget = Math.sqrt(q.pixels / (this.width * this.height));
    return Math.max(0.5, Math.min(cap, budget));
  }

  // ---- 档位切换 ----

  _buildComposer(samples) {
    if (this.composer) this.composer.dispose();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: this.bufferType, samples });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.6, 0.95);
    this._sanitizeBloom(this.bloom);
    composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.rtSamples = samples;
  }

  // 泛光入口的“净水器”：一个 NaN 或无穷大的像素经过模糊会扩散成一大片黑块。
  // 这里在它进入泛光之前就地拦下——NaN 归零，过大的值钳到上限。
  _sanitizeBloom(bloom) {
    const mat = bloom.materialHighPassFilter;
    const anchor = "vec4 texel = texture2D( tDiffuse, vUv );";
    if (!mat.fragmentShader.includes(anchor)) {
      console.warn("[stage] 泛光着色器结构和预期不一致，未加装净化");
      return;
    }
    mat.fragmentShader = mat.fragmentShader.replace(
      anchor,
      anchor + "\n\t\t\ttexel.rgb = clamp(texel.rgb, vec3(0.0), vec3(40.0));\n\t\t\tif (any(notEqual(texel.rgb, texel.rgb))) texel.rgb = vec3(0.0);"
    );
    mat.needsUpdate = true;
  }

  _setTier(name) {
    const q = QUALITY[name];
    const prev = this.quality;
    this.quality = name;
    const sun = this.sun;
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }
    const samples = this._samples(q);
    if (!this.composer || samples !== this.rtSamples) this._buildComposer(samples);
    // 三档都走同一条后处理管线，低档只是关掉泛光。
    // 如果低档改成直出屏幕，材质会换成“带色调映射”的另一套着色器，来回切一次就要整套重新编译。
    this.bloom.enabled = q.bloom;
    this.grade.enabled = true;
    this._syncSize();
    if (prev && prev !== name) {
      this.stats.tierChanges++;
      this.onTierChange?.(name, prev);
    }
  }

  // 玩家在设置里选了固定档位
  setFixed(name) {
    if (!QUALITY[name]) return;
    this.autoQuality = false;
    this.governor.setRank(QUALITY[name].rank, 1);
    this._setTier(name);
  }

  // 交回自动：从初始档位重新量
  setAuto() {
    this.autoQuality = true;
    const name = this.initialTier();
    this.governor.setRank(QUALITY[name].rank, 3);
    this._setTier(name);
  }

  // 从暂停或后台回来：刚恢复的那几帧不代表真实负载
  rearm() {
    this.governor.rearm(1);
  }

  resize(w, h, dpr) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this._syncSize();
  }

  _syncSize() {
    const pr = this._pixelRatio(QUALITY[this.quality]);
    const canvas = this.renderer.domElement;
    const bw = Math.floor(this.width * pr);
    const bh = Math.floor(this.height * pr);
    const dimsChanged = canvas.width !== bw || canvas.height !== bh;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    // 竖屏时把视场拉宽一点，保证路面足够可见
    this.camera.fov = this.width / this.height < 1 ? 76 : this.width / this.height < 1.3 ? 68 : 62;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(this.width, this.height);
    }
    if (this.grade) this.grade.uniforms.uAspect.value = this.width / this.height;
    // setSize 会重置绘制缓冲。如果就这样交给合成器，上屏的是一帧全黑。
    // 所以在同一段同步代码里立刻补画一帧，合成器不可能插到中间。
    this.canvasCleared = true;
    this.stats.clears++;
    if (dimsChanged) this.stats.dimChanges = (this.stats.dimChanges || 0) + 1;
    if (this.ready) this.render(0);
  }

  // 根据实测帧时间自动降画质（只降不升）。在渲染之前调用，换档后当帧就能画出来
  adapt(dt) {
    this.frameMs += (Math.min(dt, 0.25) * 1000 - this.frameMs) * 0.08;
    if (!this.autoQuality) return;
    const rank = this.governor.frame(dt);
    if (rank !== null) this._setTier(TIER_BY_RANK[rank]);
  }
  // 根据实测帧时间自动升降画质
  // 把当前时段的调色应用到天空、海、雾、灯光
  applyPalette(dist, time) {
    const p = samplePalette(dayPhase(dist), this.pal);
    this.sky.update(p, this.camera);
    this.sea.update(p, dist);
    this.scene.fog.color.copy(p.fog);
    this.sun.color.copy(p.sun);
    this.sun.intensity = p.sunI;
    this.sun.position.copy(this.sun.target.position).addScaledVector(p.lightDir, 90);
    this.hemi.color.copy(p.hemiSky);
    this.hemi.groundColor.copy(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    this.fill.intensity = 0.28 + p.hemiI * 0.3;
    this.renderer.toneMappingExposure = p.exposure;
    GLOBAL.uGlow.value = p.lamp;
    GLOBAL.uRimColor.value.copy(p.rim);
    this.headlight.intensity = p.lamp * 42;
    this.glowLight.intensity = p.lamp * 1.5;
    if (this.bloom) this.bloom.strength = 0.38 + p.lamp * 0.22;
    this.night = p.lamp;
    this.lastPal = p;
  }

  setFx({ speed = 0, hit = 0 } = {}) {
    const k = this.reducedMotion ? 0.4 : 1;
    this.speedFx = lerp(this.speedFx || 0, speed, 0.12);
    this.hitFx = lerp(this.hitFx || 0, hit, 0.2);
    if (this.grade) {
      this.grade.uniforms.uSpeed.value = clamp(this.speedFx * k, 0, 1);
      this.grade.uniforms.uHit.value = clamp(this.hitFx * k, 0, 1);
      this.grade.uniforms.uTime.value = GLOBAL.uTime.value;
    }
  }

  render(dt) {
    // 手动清零统计：后处理有多个 pass，默认的自动清零只会留下最后一个 pass 的数字
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    this.composer.render(dt);
    if (this.canvasCleared) {
      this.canvasCleared = false;
      this.stats.syncRedraws++;
    }
  }
}
