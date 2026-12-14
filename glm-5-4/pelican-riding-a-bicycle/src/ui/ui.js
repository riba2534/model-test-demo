import { t, applyLang, getLang, setLang } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const HEART = '<svg viewBox="0 0 32 32"><path d="M16 29S3 20 3 11a7 7 0 0 1 13-3 7 7 0 0 1 13 3c0 9-13 18-13 18Z"/></svg>';
const SCREENS = ["loading", "title", "hud", "pause", "over"];

export class UI {
  constructor(h) {
    this.h = h; // 回调：onStart onResume onRestart onHome onPause onSound onQuality onLang
    this.screens = {};
    for (const id of SCREENS) this.screens[id] = $("#" + id);
    this.el = {};
    for (const id of [
      "score", "dist", "mult", "combo-n", "pouch-fill", "combo", "hearts", "speed", "zone", "buffs", "popups", "announce",
      "countdown", "best-line", "over-title", "record-badge", "final-score", "st-dist", "st-fish", "st-combo", "st-mult",
      "st-trick", "st-near", "records-line", "btn-sound", "sel-quality", "sel-quality-2", "btn-lang", "chk-sound",
    ])
      this.el[id.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = $("#" + id);
    this.el.selQuality2 = $("#sel-quality-2"); // 连字符后接数字，上面的驼峰转换覆盖不到
    this.el.diag = $("#diag"); // F3 诊断面板
    this.last = {};
    this.buffSet = "";
    this.buffEls = new Map();

    this.el.hearts.innerHTML = HEART.repeat(3);
    // 每颗心包一层 div，方便单独做“失去”动画
    for (const svg of [...this.el.hearts.children]) {
      const d = document.createElement("div");
      this.el.hearts.insertBefore(d, svg);
      d.appendChild(svg);
    }
    this.heartEls = [...this.el.hearts.children];

    const on = (id, fn) => $(id).addEventListener("click", (e) => fn(e));
    on("#btn-start", () => h.onStart());
    on("#btn-again", () => h.onStart());
    on("#btn-resume", () => h.onResume());
    on("#btn-restart", () => h.onStart());
    on("#btn-to-title", () => h.onHome());
    on("#btn-home", () => h.onHome());
    on("#btn-pause", () => h.onPause());
    on("#btn-sound", () => h.onSound());
    on("#chk-sound", () => h.onSound());
    const quality = (e) => h.onQuality(e.target.value);
    this.el.selQuality.addEventListener("change", quality);
    this.el.selQuality2.addEventListener("change", quality);
    on("#btn-lang", () => h.onLang(getLang() === "zh" ? "en" : "zh"));
    window.addEventListener("langchange", () => this.syncLang());
    this.syncLang();
  }

  // 只显示给定的屏幕，其余全部隐藏
  show(...names) {
    for (const id of SCREENS) this.screens[id].classList.toggle("show", names.includes(id));
  }

  syncLang() {
    applyLang();
    this.el.btnLang.textContent = getLang() === "zh" ? "EN" : "中文";
    this.last = {};
    this.buffSet = "";
  }

  setMuted(muted) {
    document.querySelector("#ui").dataset.muted = muted ? "1" : "0";
    this.el.chkSound.checked = !muted;
  }

  setQuality(q) {
    this.el.selQuality.value = q;
    this.el.selQuality2.value = q;
  }

  setBest(best) {
    this.el.bestLine.textContent = t("best", { dist: Math.round(best.dist || 0), score: Math.round(best.score || 0) });
  }

  set(key, el, value, fmt = String) {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el.textContent = fmt(value);
  }

  // st: { score, dist, combo, mult, pouchFill, hearts, speed, zone, boostFrac, magnetFrac, shield }
  updateHud(st) {
    const e = this.el;
    this.set("score", e.score, Math.round(st.score));
    this.set("dist", e.dist, Math.floor(st.dist));
    this.set("mult", e.mult, st.mult, (v) => "×" + v);
    this.set("combo", e.comboN, st.combo);
    e.pouchFill.style.width = (Math.round(st.pouchFill * 100) / 1) + "%";
    this.set("speed", e.speed, Math.round(st.speed * 3.6));
    this.set("zone", e.zone, st.zone, (k) => (k === null ? "" : t("zone_" + k)));
    if (this.last.hearts !== st.hearts) {
      const lost = this.last.hearts !== undefined && st.hearts < this.last.hearts;
      this.heartEls.forEach((d, i) => {
        const empty = i >= st.hearts;
        if (empty && !d.classList.contains("lost") && lost) {
          d.classList.add("just");
          setTimeout(() => d.classList.remove("just"), 520);
        }
        d.classList.toggle("lost", empty);
      });
      this.last.hearts = st.hearts;
    }
    // 增益图标：集合变化时才重建
    const set = (st.shield ? "S" : "") + (st.magnetFrac > 0 ? "M" : "") + (st.boostFrac > 0 ? "B" : "");
    if (set !== this.buffSet) {
      this.buffSet = set;
      this.buffEls.clear();
      this.el.buffs.replaceChildren();
      const add = (kind, label) => {
        const d = document.createElement("div");
        d.className = "buff " + kind;
        d.innerHTML = `<span>${label}</span>`;
        if (kind !== "shield") {
          const bar = document.createElement("i");
          bar.innerHTML = "<b></b>";
          d.appendChild(bar);
          this.buffEls.set(kind, bar.firstChild);
        }
        this.el.buffs.appendChild(d);
      };
      if (st.shield) add("shield", t("shield"));
      if (st.magnetFrac > 0) add("magnet", t("magnet"));
      if (st.boostFrac > 0) add("boost", t("boost"));
    }
    const bar = (kind, frac) => {
      const b = this.buffEls.get(kind);
      if (b) b.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + "%";
    };
    bar("magnet", st.magnetFrac);
    bar("boost", st.boostFrac);
  }

  // 计分板跳动一下
  bumpCombo() {
    this.el.combo.classList.remove("bump");
    void this.el.combo.offsetWidth;
    this.el.combo.classList.add("bump");
    setTimeout(() => this.el.combo.classList.remove("bump"), 200);
  }
  tierUp() {
    this.el.combo.classList.remove("tier");
    void this.el.combo.offsetWidth;
    this.el.combo.classList.add("tier");
  }

  // 在屏幕坐标处飘一行字
  popup(x, y, text, cls = "") {
    if (this.el.popups.childElementCount > 14) this.el.popups.firstElementChild?.remove();
    const s = document.createElement("span");
    s.className = "pop " + cls;
    s.textContent = text;
    s.style.left = x + "px";
    s.style.top = y + "px";
    this.el.popups.appendChild(s);
    setTimeout(() => s.remove(), 1100);
  }

  announce(main, sub = "") {
    const a = this.el.announce;
    a.firstElementChild.textContent = main;
    a.lastElementChild.textContent = sub;
    a.classList.remove("on");
    void a.offsetWidth;
    a.classList.add("on");
  }

  countdown(text) {
    const c = this.el.countdown;
    if (text === null) {
      c.classList.remove("on");
      return;
    }
    c.textContent = text;
    c.classList.remove("on");
    void c.offsetWidth;
    c.classList.add("on");
  }

  showOver(stats, records, isRecord) {
    this.el.overTitle.textContent = t(stats.died ? "over_hit" : "over_title");
    this.el.recordBadge.classList.toggle("on", isRecord);
    const put = (el, v) => (el.textContent = v);
    put(this.el.stDist, Math.round(stats.dist));
    put(this.el.stFish, stats.fish);
    put(this.el.stCombo, stats.maxCombo);
    put(this.el.stMult, "×" + stats.maxMultiplier);
    put(this.el.stTrick, stats.tricks);
    put(this.el.stNear, stats.nearMisses);
    this.el.recordsLine.textContent = `${t("record_dist")} ${Math.round(records.dist)} m · ${t("record_score")} ${Math.round(records.score)}`;
    // 分数滚动上去
    const target = Math.round(stats.score);
    const start = performance.now();
    const dur = this.reducedMotion ? 1 : 900;
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      this.el.finalScore.textContent = Math.round(target * eased).toLocaleString();
      if (k < 1) requestAnimationFrame(step);
    };
    this.el.finalScore.textContent = "0";
    requestAnimationFrame(step);
  }

  // 诊断面板：帧率、画质档位、画布清空/补画计数
  toggleDiag() {
    this.el.diag.hidden = !this.el.diag.hidden;
  }

  blur() {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
}

export { setLang, applyLang, t };
