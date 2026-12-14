// 界面文案：中英双语，默认跟随浏览器语言。
const STRINGS = {
  zh: {
    loading: "正在给车胎打气…",
    kicker: "A PELICAN ON A BICYCLE",
    title: "鹈鹕骑士",
    tagline: "迎着日落，沿着海岸线一路骑下去。",
    start: "开始骑行",
    best: "最远 {dist} m · 最高 {score} 分",
    hint_steer: "转向",
    hint_jump: "跳跃",
    hint_glide: "按住滑翔 · 空中再按一次振翅",
    hint_bell: "按铃",
    hint_touch: "左右按钮转向 · 右下角跳跃（按住滑翔）",
    sound: "声音",
    quality: "画质",
    auto: "自动",
    high: "高",
    medium: "中",
    low: "低",
    credit: "Three.js · Web Audio · 全部程序化生成，没有任何外部素材",
    score: "分数",
    fish: "条鱼",
    pause: "暂停",
    paused: "暂停中",
    resume: "继续骑行",
    restart: "重新开始",
    toTitle: "回到主页",
    speed: "km/h",
    zone_beach: "日落海滩",
    zone_boardwalk: "海滨栈道",
    zone_cliffs: "灯塔悬崖",
    zone_pier: "清晨码头",
    zone_beach_sub: "GOLDEN HOUR",
    zone_boardwalk_sub: "DUSK",
    zone_cliffs_sub: "MOONLIGHT",
    zone_pier_sub: "SUNRISE",
    magnet: "磁铁",
    shield: "护盾",
    boost: "冲刺",
    pop_near: "险过",
    pop_glide: "滑翔",
    pop_air: "滞空",
    pop_perfect: "完美落地",
    pop_bump: "哐当",
    pop_slip: "打滑！",
    pop_stumble: "颠簸！",
    pop_hit: "摔车！",
    pop_shield: "护盾挡住了！",
    pop_launch: "起飞！",
    tier: "喉囊升级",
    over_hit: "摔车啦！",
    over_title: "这趟骑行结束",
    newRecord: "新纪录！",
    again: "再来一次",
    stat_score: "总分",
    stat_dist: "骑行距离",
    stat_fish: "吃到的鱼",
    stat_combo: "最高连击",
    stat_mult: "最高倍率",
    stat_trick: "特技次数",
    stat_near: "险过",
    meters: "米",
    times: "次",
    go: "出发！",
    touch_jump: "跳",
    touch_bell: "铃",
    hint_pause: "暂停",
    bestLabel: "最佳",
    record_dist: "最远骑行",
    record_score: "最高分",
  },
  en: {
    loading: "Pumping the tires…",
    kicker: "A PELICAN ON A BICYCLE",
    title: "Pelican Rider",
    tagline: "Chase the sunset down the coast.",
    start: "Start riding",
    best: "Best {dist} m · {score} pts",
    hint_steer: "Steer",
    hint_jump: "Jump",
    hint_glide: "Hold to glide · press again mid-air to flap",
    hint_bell: "Bell",
    hint_touch: "Steer with the pads · jump button on the right (hold to glide)",
    sound: "Sound",
    quality: "Quality",
    auto: "Auto",
    high: "High",
    medium: "Med",
    low: "Low",
    credit: "Three.js · Web Audio · fully procedural, no external assets",
    score: "Score",
    fish: "fish",
    pause: "Pause",
    paused: "Paused",
    resume: "Resume",
    restart: "Restart",
    toTitle: "Main menu",
    speed: "km/h",
    zone_beach: "Sunset Beach",
    zone_boardwalk: "Boardwalk",
    zone_cliffs: "Lighthouse Cliffs",
    zone_pier: "Morning Pier",
    zone_beach_sub: "GOLDEN HOUR",
    zone_boardwalk_sub: "DUSK",
    zone_cliffs_sub: "MOONLIGHT",
    zone_pier_sub: "SUNRISE",
    magnet: "Magnet",
    shield: "Shield",
    boost: "Boost",
    pop_near: "Close call",
    pop_glide: "Glide",
    pop_air: "Air",
    pop_perfect: "Perfect landing",
    pop_bump: "Clonk",
    pop_slip: "Slip!",
    pop_stumble: "Bump!",
    pop_hit: "Crash!",
    pop_shield: "Shield saved you!",
    pop_launch: "Take off!",
    tier: "Pouch upgrade",
    over_hit: "Wipeout!",
    over_title: "Ride over",
    newRecord: "New record!",
    again: "Ride again",
    stat_score: "Score",
    stat_dist: "Distance",
    stat_fish: "Fish eaten",
    stat_combo: "Best combo",
    stat_mult: "Best multiplier",
    stat_trick: "Tricks",
    stat_near: "Close calls",
    meters: "m",
    times: "",
    go: "GO!",
    touch_jump: "Jump",
    touch_bell: "Bell",
    hint_pause: "Pause",
    bestLabel: "Best",
    record_dist: "Longest ride",
    record_score: "High score",
  },
};

const LANG_KEY = "pelican.lang";
const detect = () => {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch {}
  return (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en";
};

let lang = detect();

export function getLang() {
  return lang;
}

export function setLang(l) {
  lang = l === "en" ? "en" : "zh";
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {}
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  applyLang();
  window.dispatchEvent(new CustomEvent("langchange"));
}

export function t(key, vars) {
  const s = (STRINGS[lang] && STRINGS[lang][key]) ?? STRINGS.zh[key] ?? key;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
}

// 把带 data-i18n 的元素文案刷新一遍
export function applyLang(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
    el.setAttribute("aria-label", t(el.dataset.i18nTitle));
  });
}
