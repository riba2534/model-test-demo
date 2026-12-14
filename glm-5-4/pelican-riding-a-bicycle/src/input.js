// 输入：键盘、触屏按钮、手柄，汇成一组统一的状态。
// steer 为 -1..1；jumpPressed / bellPressed / pausePressed / confirmPressed 是“这一帧刚按下”的边沿信号，
// 每帧末尾由 endFrame() 清掉。
const KEYS = {
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  Space: "jump", ArrowUp: "jump", KeyW: "jump",
  KeyE: "bell", KeyB: "bell",
  Escape: "pause", KeyP: "pause",
  F3: "diag",
  Enter: "confirm", NumpadEnter: "confirm",
};

export class Input {
  constructor() {
    this.left = false;
    this.right = false;
    this.keyJump = false; // 键盘 / 触屏按钮
    this.canvasJump = false; // 手机上直接点画布
    this.padJump = false; // 手柄
    this.jumpPressed = false;
    this.bellPressed = false;
    this.pausePressed = false;
    this.confirmPressed = false;
    this.mutePressed = false;
    this.diagPressed = false;
    this.padSteer = 0;
    this.padPrev = [];
    this.enabled = true;
    this.onGesture = null;
    this._gestureFired = false;
  }

  attach() {
    const gesture = () => {
      if (this._gestureFired) return;
      this._gestureFired = true;
      this.onGesture?.();
    };
    window.addEventListener("keydown", (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === "SELECT" || tag === "INPUT") return;
      const k = KEYS[e.code];
      if (k || e.code === "KeyM") e.preventDefault();
      gesture();
      if (e.repeat) return;
      if (k) this._press(k, true);
      else if (e.code === "KeyM") this.mutePressed = true;
    });
    window.addEventListener("keyup", (e) => {
      const k = KEYS[e.code];
      if (k) this._press(k, false);
    });
    window.addEventListener("blur", () => this.release());

    // 触屏按钮：按 pointerId 跟踪，支持多指同时按
    const state = new Map();
    document.querySelectorAll("#touch button").forEach((btn) => {
      const key = btn.dataset.key;
      const down = (e) => {
        e.preventDefault();
        gesture();
        btn.setPointerCapture?.(e.pointerId);
        if (!state.has(key)) state.set(key, new Set());
        state.get(key).add(e.pointerId);
        btn.classList.add("down");
        this._press(key, true);
      };
      const up = (e) => {
        const set = state.get(key);
        if (!set) return;
        set.delete(e.pointerId);
        if (set.size === 0) {
          btn.classList.remove("down");
          this._press(key, false);
        }
      };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("lostpointercapture", up);
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
    });
    // 画布上轻点也能起跳（手机上顺手）
    document.querySelector("#gl").addEventListener("pointerdown", (e) => {
      gesture();
      if (e.pointerType === "touch" && this.enabled) {
        this.canvasJump = true;
        this.jumpPressed = true;
      }
    });
    const endCanvasJump = () => (this.canvasJump = false);
    document.querySelector("#gl").addEventListener("pointerup", endCanvasJump);
    document.querySelector("#gl").addEventListener("pointercancel", endCanvasJump);
  }

  _press(k, down) {
    if (k === "left") this.left = down;
    else if (k === "right") this.right = down;
    else if (k === "jump") {
      this.keyJump = down;
      if (down) this.jumpPressed = true;
    } else if (k === "bell") {
      if (down) this.bellPressed = true;
    } else if (k === "pause") {
      if (down) this.pausePressed = true;
    } else if (k === "confirm") {
      if (down) this.confirmPressed = true;
    } else if (k === "diag") {
      if (down) this.diagPressed = true;
    }
  }

  release() {
    this.left = this.right = false;
    this.keyJump = this.canvasJump = false;
  }

  get steer() {
    const k = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    const p = Math.abs(this.padSteer) > Math.abs(k) ? this.padSteer : k;
    return this.enabled ? p : 0;
  }

  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && [...pads].find((p) => p && p.connected);
    if (!pad) {
      this.padSteer = 0;
      return;
    }
    const ax = pad.axes[0] || 0;
    this.padSteer = Math.abs(ax) < 0.16 ? 0 : Math.max(-1, Math.min(1, ax * 1.15));
    const btn = (i) => !!pad.buttons[i]?.pressed;
    const edges = [
      [0, () => (this.jumpPressed = true)], // A：跳
      [2, () => (this.bellPressed = true)], // X：铃
      [9, () => (this.pausePressed = true)], // Start：暂停
      [8, () => (this.confirmPressed = true)], // Back：确认
    ];
    for (const [i, fire] of edges) {
      const now = btn(i);
      if (now && !this.padPrev[i] && this.enabled) fire();
      this.padPrev[i] = now;
    }
    this.padJump = btn(0);
  }

  get jump() {
    return this.keyJump || this.canvasJump || this.padJump;
  }

  endFrame() {
    this.jumpPressed = false;
    this.bellPressed = false;
    this.pausePressed = false;
    this.confirmPressed = false;
    this.mutePressed = false;
    this.diagPressed = false;
  }
}
