import { maskOf } from './glyphs.ts'
import { makeJob } from './job.ts'
import { THREEBODY_POINTS, THREEBODY_RECORD } from './types.ts'
import type { Job, Rasterize } from './types.ts'

/**
 * 三日的初值与单位。引力常数与三颗太阳的质量都取 1，坐标与速度以 1/4096 为单位；
 * 每 120 小时走 104 步，每步 1/512 个时间单位。
 */
export const THREE_SUNS = {
  steps: 104,
  stepShift: 9,
  /** x1、y1、x2、y2、x3、y3 */
  position: [1806, -1336, -2280, -1111, 474, 2447],
  velocity: [4557, -660, 696, 1498, -5252, -838],
  /** 行星绕质心缓缓而行，地平面随自转变向：[起始角, 每条记录转过的角]，以圈计 */
  planet: { radius: 0.4, orbit: [0.2, 2 / 146], spin: [0.35, 0.381966] },
} as const

const Q24 = (v: number) => Math.round(v * 2 ** 24)
const turn = ([, step]: readonly [number, number] | readonly number[]) => [Q24(Math.cos(step * 2 * Math.PI)), Q24(Math.sin(step * 2 * Math.PI))]
const start = ([from]: readonly number[], r = 1) => [Q24(r * Math.cos(from * 2 * Math.PI)), Q24(r * Math.sin(from * 2 * Math.PI))]

/** 程序里用到的定点初值，测试中的直接实现也取这一份 */
export function sunTables() {
  const { position, velocity, planet } = THREE_SUNS
  const pick = (a: readonly number[], k: number) => [a[k], a[k + 2], a[k + 4]].map((v) => v * 4096)
  return {
    横: pick(position, 0), 纵: pick(position, 1), 横速: pick(velocity, 0), 纵速: pick(velocity, 1),
    行星: start(planet.orbit, planet.radius), 行星转: turn(planet.orbit), 天顶: start(planet.spin), 天顶转: turn(planet.spin),
  }
}

const THREEBODY = `
// 推演三日：三颗太阳两两相引，每颗都受另外两颗牵动，没有现成的公式可用，只能一小步一小步地推
// 小数用定点表示，二的二十四次方当作 1。每步先挪位置，再按新位置改速度
常 一 = 0x1000000;
常 迹总 = 7592, 近尾 = 1500, 远尾 = 4200;     // 尾迹分三段：近处亮，远处暗，更远的只留淡影
设 横[3], 纵[3], 横速[3], 纵速[3];
设 行星[2], 行星转[2], 天顶[2], 天顶转[2];
设 亮[3], 暗[3];
设 迹[22776], 迹数, 画数;
设 底图[30], 旧横[3], 旧纵[3], 有日;
设 题上[196], 题下[196];

// 甲、乙相引：引力与距离平方成反比，一边加多少，另一边就减多少
法 相引(甲, 乙, 移) {
  设 dx = 横[乙] - 横[甲], dy = 纵[乙] - 纵[甲];
  设 近 = 定除(一, 定开方(定乘(dx, dx) + 定乘(dy, dy)));   // 距离的倒数
  设 势 = 定乘(近, 近 >> 3);                                 // 倒数的平方，先除以八免得装不下
  dx = 定乘(定乘(dx, 近), 势) >> 移;
  dy = 定乘(定乘(dy, 近), 势) >> 移;
  横速[甲] += dx; 纵速[甲] += dy;
  横速[乙] -= dx; 纵速[乙] -= dy;
}
法 改速(移) { 相引(0, 1, 移); 相引(1, 2, 移); 相引(2, 0, 移); }

// 把一支箭头转过一个角
法 转(矢, 角) {
  设 x = 内存[矢], y = 内存[矢 + 1], c = 内存[角], s = 内存[角 + 1];
  内存[矢] = 定乘(x, c) - 定乘(y, s);
  内存[矢 + 1] = 定乘(x, s) + 定乘(y, c);
}

// 每一百二十小时记一笔：时刻、三日的位置、各日是否在行星的地平线之上
法 记(条) {
  录(条 * 120);
  设 见 = 0;
  循 (设 i = 0; i < 3; i += 1) {
    录(横[i] >> 8); 录(纵[i] >> 8);
    设 高 = 定乘(横[i] - 行星[0], 天顶[0]);
    高 += 定乘(纵[i] - 行星[1], 天顶[1]);
    若 (高 > 0) 见 |= 1 << i;
  }
  录(见);
  转(行星, 行星转); 转(天顶, 天顶转);
  块(0, 68, 56, 24, 0);
  中字数右(条 * 5, 7, 68, 铺色(7));
}

// ———— 画面 ————
法 取色(x, y) { 归 内存[(y << 5) + (x >>> 3) + 显存] >>> ((x & 7) << 2) & 15; }
法 改色(点位, 旧, 新) {
  设 x = 点位 & 255, y = 点位 >>> 8;
  若 (取色(x, y) == 旧) 点(x, y, 新);
}
法 留迹() {
  设 p = 迹数 * 3;
  循 (设 i = 0; i < 3; i += 1) {
    设 x = 横[i], y = 纵[i];
    x = 148 + (x * 40 >> 24); y = 39 + (y * 40 >> 24);
    迹[p + i] = y << 8 | x;
  }
  迹数 += 1;
}
// 太阳盖住的一小块先抄下来，挪走时再还回去
法 抄底(i, 还) {
  设 p = (旧纵[i] - 2 << 5) + (旧横[i] - 2 >>> 3) + 显存, q = i * 10 + 底图;
  循 (设 k = 0; k < 5; k += 1) {
    若 (还) { 内存[p] = 内存[q]; 内存[p + 1] = 内存[q + 1]; }
    否则 { 内存[q] = 内存[p]; 内存[q + 1] = 内存[p + 1]; }
    p += 32; q += 2;
  }
}
法 描() {
  设 i;
  若 (有日) 循 (i = 2; i >= 0; i -= 1) 抄底(i, 1);
  循 (; 画数 < 迹数; 画数 += 1) {
    循 (i = 0; i < 3; i += 1) {
      设 k = 画数 * 3 + i, 位 = 迹[k];
      点(位 & 255, 位 >>> 8, 亮[i]);
      若 (画数 >= 近尾) 改色(迹[k - 近尾 * 3], 亮[i], 暗[i]);
      若 (画数 >= 远尾) 改色(迹[k - 远尾 * 3], 暗[i], 2);
    }
  }
  循 (i = 0; i < 3; i += 1) {
    位 = 迹[画数 * 3 - 3 + i];
    设 x = 位 & 255, y = 位 >>> 8;
    旧横[i] = x; 旧纵[i] = y;
    抄底(i, 0);
    块(x - 1, y - 2, 3, 5, 亮[i]);
    块(x - 2, y - 1, 5, 3, 亮[i]);
    块(x - 1, y - 1, 3, 3, 1);
  }
  有日 = 1;
}

法 主() {
  抄字(题上, (6 << 5), 7, 28, 铺色(3));
  抄字(题下, (35 << 5), 7, 28, 铺色(3));
  改速(步移 - 2);                     // 速度先走半步，与位置错开，这样推得更准
  循 (设 条 = 0; 条 < 146; 条 += 1) {
    记(条);
    循 (设 步 = 0; 步 < 每条步数; 步 += 1) {
      循 (设 i = 0; i < 3; i += 1) { 横[i] += 横速[i] >> 步移; 纵[i] += 纵速[i] >> 步移; }
      改速(步移 - 3);
      若 (步 & 1) 留迹();
      若 ((步 & 7) == 7) 描();
    }
  }
}
`

export function threeBodyJob(edict: string, rasterize: Rasterize): Job {
  const total = THREEBODY_POINTS * THREEBODY_RECORD
  return makeJob({
    kind: 'threebody', title: '推演三日', edict,
    about: `三颗太阳两两相引，没有公式可套，只能一小步一小步地推：算三段距离，得六份引力，改速度，挪位置。两年共走 ${THREEBODY_POINTS * THREE_SUNS.steps} 步，每 120 小时由文吏记一笔。`,
    source: THREEBODY, fonts: { medium: true },
    consts: { 每条步数: THREE_SUNS.steps, 步移: THREE_SUNS.stepShift },
    data: { ...Object.fromEntries(Object.entries(sunTables()).map(([k, v]) => [k, v.map((n) => n >>> 0)])), 亮: [3, 6, 10], 暗: [4, 14, 12], 题上: maskOf(rasterize('推演', 56, 28), 56, 28), 题下: maskOf(rasterize('三日', 56, 28), 56, 28) },
    estimate: 75_000_000,
    readout: (o) => {
      const n = Math.floor(o.length / THREEBODY_RECORD)
      if (n === 0) return '尚在推算'
      const seen = Array.from({ length: n }, (_, i) => o[i * THREEBODY_RECORD + 7])
      const all = seen.filter((f) => f === 7).length, none = seen.filter((f) => f === 0).length
      const sky = `三日凌空 ${all} 次，长夜 ${none} 次`
      return o.length < total ? `已推到第 ${(n - 1) * 5} 日，${sky}` : `两年的太阳运行全部推完，录得 ${n} 条：${sky}${all > 0 ? `，头一回三日凌空在第 ${seen.indexOf(7) * 5} 日` : ''}`
    },
  })
}
