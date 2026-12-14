import * as THREE from "three";

// 程序化贴图：全部用 Canvas 现画，零外部资源。
const noiseRand = (seed) => {
  let x = seed >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
};

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function speckle(ctx, w, h, count, rnd, alpha, light, dark) {
  for (let i = 0; i < count; i++) {
    const r = 0.6 + rnd() * 1.8;
    ctx.fillStyle = rnd() < 0.5 ? light : dark;
    ctx.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    ctx.fillRect(rnd() * w, rnd() * h, r, r);
  }
  ctx.globalAlpha = 1;
}

function finish(c, { rx = 1, ry = 1, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// 柏油路：贴图覆盖 9m × 6m，中线一实一虚
export function asphaltTexture() {
  const w = 512, h = 512;
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const rnd = noiseRand(11);
  ctx.fillStyle = "#565b66";
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 9000, rnd, 0.16, "#9aa0aa", "#2c3038");
  // 车轮碾出的浅色轮迹
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(255,255,255,0)");
  grad.addColorStop(0.2, "rgba(200,205,215,0.07)");
  grad.addColorStop(0.32, "rgba(255,255,255,0)");
  grad.addColorStop(0.68, "rgba(255,255,255,0)");
  grad.addColorStop(0.8, "rgba(200,205,215,0.07)");
  grad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // 边线
  ctx.fillStyle = "#f2efe6";
  ctx.fillRect(w * (0.38 / 9), 0, 5, h);
  ctx.fillRect(w - w * (0.38 / 9) - 5, 0, 5, h);
  // 中线：3m 实线 + 3m 空档
  ctx.fillStyle = "#ffe9a8";
  ctx.fillRect(w / 2 - 3, h * 0.25, 6, h * 0.5);
  // 修补痕迹
  ctx.strokeStyle = "rgba(30,33,40,0.25)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    let x = rnd() * w, y = rnd() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (rnd() - 0.5) * 60;
      y += (rnd() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return finish(c);
}

// 木栈道：覆盖 9m × 4.8m，12 块横板
export function woodTexture() {
  const w = 512, h = 512;
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const rnd = noiseRand(23);
  const plank = h / 12;
  for (let i = 0; i < 12; i++) {
    const tone = 150 + rnd() * 40;
    ctx.fillStyle = `rgb(${tone + 30},${tone - 10},${tone - 60})`;
    ctx.fillRect(0, i * plank, w, plank);
    // 木纹
    for (let k = 0; k < 14; k++) {
      ctx.strokeStyle = `rgba(90,60,35,${0.06 + rnd() * 0.1})`;
      ctx.lineWidth = 1 + rnd();
      const y = i * plank + rnd() * plank;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 6, w * 0.6, y + (rnd() - 0.5) * 6, w, y);
      ctx.stroke();
    }
    // 板缝
    ctx.fillStyle = "rgba(50,32,20,0.75)";
    ctx.fillRect(0, i * plank, w, 3);
    // 钉子
    ctx.fillStyle = "rgba(60,55,50,0.8)";
    for (const fx of [0.08, 0.92]) ctx.fillRect(w * fx - 2, i * plank + plank * 0.5 - 2, 4, 4);
  }
  speckle(c.getContext("2d"), w, h, 2500, rnd, 0.1, "#fff2d0", "#5a3a20");
  return finish(c, { ry: 0.8 });
}

export function sandTexture() {
  const w = 256, h = 256;
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const rnd = noiseRand(37);
  ctx.fillStyle = "#efe0b8";
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 5200, rnd, 0.22, "#fff8e0", "#c9b080");
  ctx.strokeStyle = "rgba(190,165,115,0.18)";
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 18) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + y) * 4);
    ctx.stroke();
  }
  return finish(c);
}

export function concreteTexture() {
  const w = 256, h = 256;
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const rnd = noiseRand(53);
  ctx.fillStyle = "#d8d3c6";
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 3200, rnd, 0.14, "#ffffff", "#8f8a80");
  ctx.fillStyle = "rgba(120,115,105,0.55)";
  ctx.fillRect(0, 0, w, 3);
  return finish(c);
}

// 灰度噪点，作为草地的细节叠层（与顶点色相乘）
export function noiseTexture() {
  const w = 256, h = 256;
  const c = canvas(w, h);
  const ctx = c.getContext("2d");
  const rnd = noiseRand(71);
  ctx.fillStyle = "#e4e4e4";
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 7000, rnd, 0.3, "#ffffff", "#9a9a9a");
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(120,120,120,${0.05 + rnd() * 0.08})`;
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, 8 + rnd() * 22, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = finish(c, { aniso: 4 });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// 柔边圆点，给粒子系统用
export function softDotTexture(inner = "#ffffff", outer = "rgba(255,255,255,0)") {
  const c = canvas(64, 64);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 车轮高速旋转时的“辐条残影”圆盘
export function spokeBlurTexture() {
  const s = 128;
  const c = canvas(s, s);
  const ctx = c.getContext("2d");
  ctx.translate(s / 2, s / 2);
  for (let r = 16; r < 62; r += 1.2) {
    ctx.strokeStyle = `rgba(40,44,52,${0.05 + 0.12 * Math.abs(Math.sin(r * 0.9))})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 星星/闪光的四角形
export function sparkleTexture() {
  const s = 64;
  const c = canvas(s, s);
  const ctx = c.getContext("2d");
  ctx.translate(s / 2, s / 2);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.7)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(4.5, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(-4.5, 0);
    ctx.closePath();
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
