import { Stage } from "./render/stage.js";
import { AudioEngine, renderOffline } from "./audio/audio.js";
import { UI } from "./ui/ui.js";
import { setLang } from "./ui/i18n.js";
import { Input } from "./input.js";
import { Game } from "./game.js";
import { props, makeProp } from "./entities/props.js";
import { buildChunkDecor } from "./world/decor.js";

const canvas = document.getElementById("gl");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fail(message) {
  const el = document.createElement("div");
  el.className = "noscript";
  el.textContent = message;
  document.body.appendChild(el);
}

let stage;
try {
  stage = new Stage(canvas, { reducedMotion });
} catch (err) {
  console.error(err);
  fail("这个浏览器无法启动 WebGL，请换一个支持 WebGL 2 的浏览器再试。");
  throw err;
}

const audio = new AudioEngine();
const input = new Input();
let game;
const ui = new UI({
  onStart: () => game.start(),
  onResume: () => game.resume(),
  onHome: () => game.toTitle(),
  onPause: () => game.pause(),
  onSound: () => game.toggleMute(),
  onQuality: (q) => game.setQuality(q),
  onLang: (l) => setLang(l),
});
game = new Game({ stage, audio, ui, input });
stage.ready = true; // 从这里起，任何清空画布的操作都会在同一帧里立刻补画
input.attach();
input.onGesture = () => audio.unlock();
ui.setMuted(audio.muted);
// 画质偏好：记住上次的选择
let qualityPref = "auto";
try {
  const saved = localStorage.getItem("pelican.quality");
  if (saved === "auto" || saved === "high" || saved === "medium" || saved === "low") qualityPref = saved;
} catch {}
game.setQuality(qualityPref, false);

const resize = () => game.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 120));
resize();

// 切到后台自动暂停，并松开所有按键
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    input.release();
    game.pause();
  } else {
    stage.rearm(); // 刚回到前台的那一帧很长，别让它触发降画质
  }
});
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  input.release();
  game.pause();
  fail("显卡上下文丢失了，刷新页面即可继续。");
});

// 先在载入页背后把演示场景建好、把着色器编译掉，第一帧画出来之后再亮出标题
game.toTitle();
ui.show("loading");

// 预热：有些东西要到游戏中途才第一次出现（护盾泡泡、海豚、木板路、灯塔光束……），
// 它们的着色器如果等到那一刻再编译，画面就会卡一下。趁载入页还盖着，先全部编译掉。
const prewarm = () => {
  // 注意必须走一次真实的后处理渲染，而不是 renderer.compile()：
  // 后者在渲染目标之外调用，编译出来的是“直出屏幕”的那套着色器变体（带色调映射），
  // 而游戏里所有物体都是画进后处理缓冲的，用的是另一套。
  const restore = [];
  const temp = [];
  // 每种障碍、鱼、道具各放一个（开局它们大多还没进画面）
  for (const type of Object.keys(props())) {
    const m = makeProp(type);
    temp.push(m);
    stage.scene.add(m);
  }
  // 另外三个地带的装饰各取几块，连同灯塔、摩天轮这两个地标（开局场景里只有海滩的装饰）
  const decorGroups = [];
  for (const index of [27, 43, 45, 60, 61]) {
    const g = buildChunkDecor(index * 40, 40, index, 0x5eed).group;
    temp.push(g);
    decorGroups.push(g);
    stage.scene.add(g);
  }
  // 这一帧要让每一种材质都被真正画出来：藏着的先亮出来，画面外的也不剔除
  stage.scene.traverse((o) => {
    if (o.isMesh || o.isPoints) {
      restore.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    }
  });
  stage.render(0);
  for (const [o, visible, culled] of restore) {
    o.visible = visible;
    o.frustumCulled = culled;
  }
  for (const o of temp) stage.scene.remove(o);
  // 道具的几何体是共享的，留着；这几块装饰的几何体是它们独占的，用完即释放
  for (const g of decorGroups)
    g.traverse((m) => {
      if (m.isMesh) m.geometry.dispose();
    });
};

requestAnimationFrame(() => {
  prewarm();
  stage.render(0.016);
  requestAnimationFrame(() => {
    ui.show("title");
  });
});

// F3 诊断面板，每 250 ms 刷新一次
const diagEl = document.getElementById("diag");
const glCanvas = document.getElementById("gl");
let diagNext = 0;
const updateDiag = (now) => {
  if (diagEl.hidden || now < diagNext) return;
  diagNext = now + 250;
  const info = stage.renderer.info;
  diagEl.textContent = [
    `${(1000 / stage.frameMs).toFixed(0)} fps · ${stage.frameMs.toFixed(1)} ms`,
    `画质 ${stage.quality}${stage.autoQuality ? "（自动）" : ""} · 像素比 ${stage.renderer.getPixelRatio().toFixed(2)} · ${glCanvas.width}×${glCanvas.height}`,
    `绘制 ${info.render.calls} · 三角形 ${(info.render.triangles / 1000).toFixed(0)}k · 着色器程序 ${info.programs.length}`,
    `换档 ${stage.stats.tierChanges} · 画布清空 ${stage.stats.clears} · 同步补画 ${stage.stats.syncRedraws}`,
  ].join("\n");
};

let last = performance.now();
let errorCount = 0;
let errorWindow = 0;
const frame = (now) => {
  // raw 是真实的帧间隔，用来判断画质；dt 封顶后交给游戏逻辑，切后台回来不会一步跨太远
  const raw = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, raw);
  last = now;
  try {
    game.update(dt);
    stage.adapt(raw); // 先决定是否换档，再渲染：换档当帧就能画出新画面
    stage.render(dt);
    updateDiag(now);
    errorCount = 0;
  } catch (err) {
    // 单帧出错不该让整个循环停摆；但连续出错说明已经坏了，停下来并告知玩家
    console.error(err);
    if (now - errorWindow > 1000) {
      errorWindow = now;
      errorCount = 0;
    }
    if (++errorCount > 20) {
      fail("游戏出了点问题，刷新页面即可继续。");
      return;
    }
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// 调试与自动化测试入口
window.__pelican = { game, stage, audio, ui, input, renderOffline };
