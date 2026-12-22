import { maskOf } from './glyphs.ts'
import { makeJob } from './job.ts'
import type { Job, Rasterize } from './types.ts'

const WAIT = '尚在推算'
const mask = (r: Rasterize, text: string, w: number, h: number) => maskOf(r(text, w, h), w, h)

// ───────────── 自检 ─────────────

const SELFTEST = `
// 自检：逐项考验中军与内存，过一关绿条就长一截；有一处不符便举赤旗、报错停机
设 题寄存[576], 题演算[576], 题堆栈[576], 题内存[576], 题完成[1152];
设 考题[240];           // 二十四题，每题：甲、乙、加、减、与、或、异或、左移、右移、算术右移
设 进度;

法 换题(题) { 块(80, 12, 96, 48, 0); 抄字(题, (12 << 5) + 10, 12, 48, 满 & 0x66666666); }
法 进() { 块(18 + (进度 << 2), 74, 4, 12, 8); 进度 += 1; }
法 败() { 块(18, 74, 220, 12, 3); }

法 考演算(题) {
  设 a = 内存[题], b = 内存[题 + 1];
  若 (a + b != 内存[题 + 2]) 归 1;
  若 (a - b != 内存[题 + 3]) 归 1;
  若 ((a & b) != 内存[题 + 4]) 归 1;
  若 ((a | b) != 内存[题 + 5]) 归 1;
  若 ((a ^ b) != 内存[题 + 6]) 归 1;
  若 (a << (b & 31) != 内存[题 + 7]) 归 1;
  若 (a >>> (b & 31) != 内存[题 + 8]) 归 1;
  若 (a >> (b & 31) != 内存[题 + 9]) 归 1;
  归 0;
}

// 一千零二十四个字：每字先写入「地址异或旗样」，再逐字读回核对
法 考内存(首, 样) {
  设 尾 = 首 + 1024;
  循 (设 p = 首; p < 尾; p += 1) 内存[p] = p ^ 样;
  循 (p = 首; p < 尾; p += 1) 若 (内存[p] != (p ^ 样)) 归 1;
  归 0;
}

法 主() {
  块(14, 70, 228, 20, 15); 块(16, 72, 224, 16, 0);

  换题(题寄存);
  循 (设 i = 0; i < 16; i += 1) {
    若 (考寄存(1 << i) + 考寄存(~(0x10000 << i)) != 0) { 败(); 报错(2); }
    若 (i & 1) 进();
  }
  换题(题演算);
  循 (i = 0; i < 24; i += 1) {
    若 (考演算(考题 + i * 10) != 0) { 败(); 报错(3); }
    若 ((i & 1) == 0) 进();
  }
  换题(题堆栈);
  循 (i = 0; i < 14; i += 1) {
    若 (考堆栈(i * 0x1357 + 1) != 0) { 败(); 报错(4); }
    若 (i & 1) 进();
  }
  换题(题内存);
  循 (i = 0; i < 28; i += 1) {
    设 首 = 0x8000 + (i << 10);
    若 (考内存(首, 0x5555AAAA) != 0) { 败(); 报错(5); }
    若 (考内存(首, 0xAAAA5555) != 0) { 败(); 报错(5); }
    进();
  }
  块(80, 12, 96, 48, 0);
  抄字(题完成, (12 << 5) + 4, 24, 48, 满 & 0x88888888);
  录(进度);
}
`

/** 自检里直接点名寄存器与堆栈的两段，只能用汇编写 */
const SELFTEST_ASM = {
  // 一面旗样依次反相传过七个寄存器，再两两核对
  考寄存: {
    params: ['样'], uses: [4, 5, 6, 7],
    code: `
XOR r2, r1, -1
XOR r3, r2, -1
XOR r4, r3, -1
XOR r5, r4, -1
XOR r6, r5, -1
XOR r7, r6, -1
BNE r7, r1, 坏
BNE r5, r3, 坏
BNE r6, r2, 坏
BNE r4, r2, 坏
ADD r1, r0, 0
JMP end
坏:
ADD r1, r0, 1`,
  },
  // 连压十二个字，再倒着取出来核对
  考堆栈: {
    params: ['样'], uses: [4],
    code: `
ADD r3, r0, 12
压:
PUSH r1
ADD r1, r1, 4369
ADD r3, r3, -1
BNE r3, r0, 压
ADD r3, r0, 12
ADD r4, r0, 0
取:
ADD r1, r1, -4369
POP r2
BEQ r1, r2, 对
ADD r4, r0, 1
对:
ADD r3, r3, -1
BNE r3, r0, 取
ADD r1, r4, 0`,
  },
}

export function selftestJob(edict: string, rasterize: Rasterize): Job {
  const quiz: number[] = []
  let s = 0x2545f491
  const next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s | 0 }
  const special = [[0, 0], [-1, 1], [0x7fffffff, 1], [-0x80000000, -1], [0x55555555, 0x2aaaaaaa], [0x0000ffff, 0x00010001]]
  for (let i = 0; i < 24; i++) {
    const [a, b] = special[i] ?? [next(), next()]
    quiz.push(a, b, a + b, a - b, a & b, a | b, a ^ b, a << (b & 31), a >>> (b & 31), a >> (b & 31))
  }
  return makeJob({
    kind: 'selftest', title: '自检', edict,
    about: '依次考验寄存器、演算军、堆栈与两万八千余字内存：写进去、取出来、与事先备好的答案核对，每过一关绿条长一截。',
    source: SELFTEST, asm: SELFTEST_ASM,
    data: {
      题寄存: mask(rasterize, '寄存', 96, 48), 题演算: mask(rasterize, '演算', 96, 48), 题堆栈: mask(rasterize, '堆栈', 96, 48),
      题内存: mask(rasterize, '内存', 96, 48), 题完成: mask(rasterize, '自检完成', 192, 48), 考题: quiz.map((v) => v >>> 0),
    },
    estimate: 600_000,
    readout: (o) => (o.length === 0 ? '尚在自检' : '自检完成：寄存器、演算军、堆栈、内存各项全部相符'),
  })
}

// ───────────── 质数 ─────────────

const PRIMES = `
// 列质数：从 2 起，每遇到一个没被划掉的数便是质数，再把它的倍数全部划掉
设 题质数[144], 题最大[144];
设 已划[上限 + 1];
设 色表[8];

// 第 n 个数在画面上的一格
法 点亮(n, 色) {
  n -= 1;
  块((n & 列掩) << 边移, (n >>> 行移) << 边移, 格, 格, 色);
}

法 主() {
  循 (设 n = 1; n <= 上限; n += 1) 点亮(n, 7);
  点亮(1, 2);
  设 个数 = 0, 最大 = 0, 色 = 0;
  循 (设 p = 2; p <= 上限; p += 1) {
    若 (已划[p]) 续;
    点亮(p, 6);
    录(p);
    个数 += 1; 最大 = p;
    若 (p > 180) 续;               // 180 的平方已超过上限，往后不必再划
    循 (设 m = p * p; m <= 上限; m += p) {
      若 (已划[m]) 续;
      已划[m] = 1;
      点亮(m, 色表[色]);
    }
    若 (色 < 7) 色 += 1;
  }
  抄字(题质数, (68 << 5) + 1, 6, 24, 满 & 0x77777777);
  中字数(个数, 7, 68, 铺色(6));
  抄字(题最大, (68 << 5) + 16, 6, 24, 满 & 0x77777777);
  中字数(最大, 22, 68, 铺色(6));
  录(0);
}
`
export const PRIMES_MAX = 16384

export function primesJob(edict: string, limit: number, rasterize: Rasterize): Job {
  // 画面上部 256 × 64 分成大小合适的格子
  const shift = limit <= 64 ? 4 : limit <= 256 ? 3 : limit <= 1024 ? 2 : limit <= 4096 ? 1 : 0
  const cell = 1 << shift, columns = 256 >> shift
  return makeJob({
    kind: 'primes', title: '列质数', edict,
    about: `筛法：从 2 数到 ${limit}，遇到没被划掉的数就记作质数，再把它的倍数逐个划掉。一格一数，黄旗是质数，其余颜色是划掉它的那个质数。`,
    source: PRIMES, fonts: { medium: true },
    consts: { 上限: limit, 边移: shift, 格: shift >= 2 ? cell - 1 : cell, 列掩: columns - 1, 行移: 8 - shift },
    data: { 题质数: mask(rasterize, '质数', 48, 24), 题最大: mask(rasterize, '最大', 48, 24), 色表: [12, 11, 9, 10, 8, 13, 4, 4] },
    estimate: 20_000 + limit * 250,
    readout: (o) => {
      if (o[o.length - 1] !== 0) return o.length === 0 ? WAIT : `已找到 ${o.length} 个质数，最近一个是 ${o[o.length - 1]}`
      const list = o.slice(0, -1), n = list.length
      const some = n <= 25 ? list.join('、') : `${list.slice(0, 10).join('、')} … ${list.slice(-3).join('、')}`
      return n === 0 ? `${limit} 以内没有质数` : `${limit} 以内有 ${n} 个质数：${some}`
    },
  })
}

// ───────────── 斐波那契 ─────────────

const FIBONACCI = `
// 斐波那契数列：每一项是前两项之和。左边拿它们作边长铺方块、连成螺线，右边列出前二十四项
常 块数 = 11;
设 数列[48], 方横[12], 方纵[12], 色表[12];
设 心横, 心纵, 翻横, 翻纵;

法 弧点(a, b) { 点(心横 + (a ^ 翻横), 心纵 + (b ^ 翻纵), 1); }
法 弧(r) {
  设 a = 0, b = r - 1, 界 = r * r << 2;
  当 (a < r) {
    弧点(a, b);
    当 (b > 0 && (a == r - 1 || (2 * a + 1) * (2 * a + 1) + (2 * b + 1) * (2 * b + 1) > 界)) { b -= 1; 弧点(a, b); }
    a += 1;
  }
}

法 主() {
  数列[1] = 1; 数列[2] = 1; 录(1); 录(1);
  循 (设 n = 3; n <= 47; n += 1) { 数列[n] = 数列[n - 1] + 数列[n - 2]; 录(数列[n]); }

  // 从最大的方块往里安排位置：依次靠左、靠上、靠右、靠下
  设 x = 4, y = 3, 宽 = 144, 高 = 89, 边;
  循 (设 k = 块数; k > 0; k -= 1) {
    边 = 数列[k];
    设 向 = 块数 - k & 3;
    方横[k] = 向 == 2 ? x + 宽 - 边 : x;
    方纵[k] = 向 == 3 ? y + 高 - 边 : y;
    若 (向 == 0) x += 边;
    若 (向 == 1) y += 边;
    若 (向 & 1) 高 -= 边; 否则 宽 -= 边;
  }
  // 再从最小的铺起，一圈圈长大
  循 (k = 1; k <= 24; k += 1) {
    设 末列 = k <= 8 ? 21 : k <= 16 ? 25 : 31;
    小字数右(数列[k], 末列, (k - 1 & 7) * 12, 铺色(k & 1 ? 6 : 7));
    若 (k > 块数) 续;
    边 = 数列[k]; 向 = 块数 - k & 3; x = 方横[k]; y = 方纵[k];
    块(x, y, 边, 边, 色表[k]);
    心横 = 向 == 0 || 向 == 3 ? x + 边 : x; 翻横 = 向 == 0 || 向 == 3 ? 满 : 0;
    心纵 = 向 < 2 ? y + 边 : y; 翻纵 = 向 < 2 ? 满 : 0;
    弧(边);
  }
  录(0);
}
`

export function fibonacciJob(edict: string): Job {
  return makeJob({
    kind: 'fib', title: '斐波那契', edict,
    about: '从两个 1 开始，每次把最近两个数相加得到下一个。左边用这些数作边长铺方块，恰好一圈圈拼成长方形，四分之一圆弧连成螺线。',
    source: FIBONACCI, fonts: { small: true },
    data: { 色表: [0, 5, 3, 5, 14, 9, 11, 12, 13, 4, 9, 12] },
    estimate: 102_000,
    readout: (o) => (o.length === 0 ? WAIT : `${o.slice(0, 10).join('、')} … 第 ${Math.min(47, o.length)} 个是 ${o[Math.min(47, o.length) - 1]}`),
  })
}

// ───────────── 九九表 ─────────────

const TIMES_TABLE = `
// 九九表：竖看是乘数，横看是被乘数，积用移位相加算出
设 题[400];

法 主() {
  抄字(题, (3 << 5) + 21, 10, 40, 铺色(6));
  循 (设 i = 1; i <= 9; i += 1) {
    设 行 = (i - 1) * 9 + 2;
    微字(i, 1, 行, 铺色(3));
    循 (设 j = 1; j <= i; j += 1) {
      设 积 = i * j;
      录(积);
      微字数右(积, 3 + j * 3, 行, 铺色(i == j ? 6 : i & 1 ? 1 : 10));
    }
    微字(i, 2 + i * 3, 84, 铺色(3));
  }
}
`

export function tableJob(edict: string, rasterize: Rasterize): Job {
  return makeJob({
    kind: 'table', title: '九九表', edict,
    about: '两重循环，把 1 到 9 两两相乘。机器没有乘法军令，每个积都由「移位、相加」凑出来。黄字是平方数。',
    source: TIMES_TABLE, fonts: { tiny: true },
    data: { 题: mask(rasterize, '九九', 80, 40) },
    estimate: 33_000,
    readout: (o) => (o.length < 45 ? WAIT : `九九八十一，四十五句全部算出，合计 ${o.reduce((a, b) => a + b, 0)}`),
  })
}

// ───────────── 生命游戏 ─────────────

const LIFE = `
// 生命游戏：格子上下左右首尾相接。一个字管三十二格，邻居个数用逐位加法一次算出
常 总数 = 192;                   // 四十八行，每行四个字
设 今[192], 昔[192], 逝[192];     // 这一代、下一代、刚刚死去的
设 横低[192], 横高[192], 双低[192], 双高[192];
设 展[16];                       // 四个格子 → 八个像素的模子

// 每个字先算好：左右两邻之和（双），连自己之和（横），各占高低两位
法 横加() {
  循 (设 i = 0; i < 总数; i += 1) {
    设 中 = 今[i];
    设 左 = 中 << 1 | 今[(i & ~3) + (i - 1 & 3)] >>> 31;
    设 右 = 中 >>> 1 | 今[(i & ~3) + (i + 1 & 3)] << 31;
    设 异 = 左 ^ 右, 与 = 左 & 右;
    双低[i] = 异; 双高[i] = 与;
    横低[i] = 异 ^ 中; 横高[i] = 与 | 异 & 中;
  }
}

// 恰有三邻则生，二邻则守，其余皆死
法 换代() {
  循 (设 i = 0; i < 总数; i += 1) {
    设 上 = i < 4 ? i + 188 : i - 4, 下 = i >= 188 ? i - 188 : i + 4;
    设 甲 = 横低[上], 乙 = 横低[下], 丙 = 双低[i];
    设 单 = 甲 ^ 乙 ^ 丙, 进 = 甲 & 乙 | (甲 ^ 乙) & 丙;
    甲 = 横高[上]; 乙 = 横高[下]; 丙 = 双高[i];
    设 多 = 甲 & 乙 | 丙 & 进;
    昔[i] = (甲 ^ 乙 ^ 丙 ^ 进) & ~多 & (单 | 今[i]);
  }
}

// 新生举黄旗，长存举绿旗，方死举靛旗
法 画(i, 生, 存, 死) {
  设 p = ((i & ~3) << 4) + ((i & 3) << 3);
  循 (设 k = 0; k < 8; k += 1) {
    设 旗 = 展[生 & 15] & 0x66666666 | 展[存 & 15] & 0x88888888;
    旗 |= 展[死 & 15] & 0xCCCCCCCC;
    内存[p + 显存] = 旗; 内存[p + 显存 + 32] = 旗;
    生 = 生 >>> 4; 存 = 存 >>> 4; 死 = 死 >>> 4;
    p += 1;
  }
}

法 主() {
  循 (设 i = 0; i < 总数; i += 1) 画(i, 今[i], 0, 0);
  循 (设 代 = 1; 代 <= 代数; 代 += 1) {
    横加();
    换代();
    循 (i = 0; i < 总数; i += 1) {
      设 旧 = 今[i], 新 = 昔[i], 死 = 旧 & ~新;
      今[i] = 新;
      若 ((旧 ^ 新 | 新 | 逝[i]) != 0) 画(i, 新 & ~旧, 新 & 旧, 死);
      逝[i] = 死;
    }
  }
  设 活 = 0;
  循 (i = 0; i < 总数; i += 1) 循 (新 = 今[i]; 新 != 0; 新 &= 新 - 1) 活 += 1;
  录(代数); 录(活);
}
`
export const LIFE_GENERATIONS = 320

/** 左右、上下都对称的开局 */
export function lifeSeed(seed: number): Uint32Array {
  const cells = new Uint32Array(192)
  let s = seed
  const set = (x: number, y: number) => { cells[y * 4 + (x >> 5)] |= (1 << (x & 31)) >>> 0 }
  for (let y = 10; y < 24; y++) for (let x = 34; x < 64; x++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5
    if ((s >>> 7) % 100 < 36) { set(x, y); set(127 - x, y); set(x, 47 - y); set(127 - x, 47 - y) }
  }
  return cells
}

export function lifeJob(edict: string): Job {
  return makeJob({
    kind: 'life', title: '生命', edict,
    about: `六千一百四十四个格子各看各的八个邻居：恰有三邻则生，二邻则守，其余皆死。如此推演 ${LIFE_GENERATIONS} 代，黄旗新生，绿旗长存，靛旗方死。`,
    source: LIFE, consts: { 代数: LIFE_GENERATIONS },
    data: { 今: lifeSeed(1243), 展: Array.from({ length: 16 }, (_, n) => [0, 1, 2, 3].reduce((w, k) => ((n >> k) & 1 ? (w | (0xff << (k * 8))) >>> 0 : w), 0)) },
    estimate: 18_500_000,
    readout: (o) => (o.length < 2 ? WAIT : `推演 ${o[0]} 代之后，场上还有 ${o[1]} 格活着`),
  })
}

// ───────────── 曼德博集 ─────────────

const MANDELBROT = `
// 左半幅是曼德博集，右半幅是朱利亚集。反复做「自乘再加一个数」，看几步之后跑出圈外
// 小数用定点表示：4096 当作 1。乘法改用平方表：2xy = (x + y)² − x² − y²
常 步限 = 47;
设 平方[16384];
设 色带[48];

法 主() {
  // 平方表靠累加奇数得来：n² + 2n + 1 = (n + 1)²
  设 积 = 0;
  循 (设 n = 0; n < 16384; n += 1) { 平方[n] = 积 >>> 12; 积 += n + n + 1; }

  设 位 = 0;
  循 (设 行 = 0; 行 < 96; 行 += 1) {
    循 (设 列 = 0; 列 < 256; 列 += 8) {
      设 字 = 0;
      循 (设 移 = 0; 移 < 32; 移 += 4) {
        设 x, y, 加横, 加纵;
        若 (列 < 128) {
          加横 = (列 + (移 >>> 2)) * 104 - 9000; 加纵 = 行 * 104 - 4940;
          x = 0; y = 0;
        } 否则 {
          x = (列 + (移 >>> 2)) * 100 - 19150; y = 行 * 100 - 4750;
          加横 = 朱横; 加纵 = 朱纵;
        }
        设 步 = 0;
        当 (步 < 步限) {
          设 和 = x + y;
          若 (x < 0) x = -x;
          若 (y < 0) y = -y;
          若 (x > 8191 || y > 8191) 止;
          设 甲 = 平方[x], 乙 = 平方[y];
          若 (甲 + 乙 > 16384) 止;
          若 (和 < 0) 和 = -和;
          y = 平方[和] - 甲 - 乙 + 加纵;
          x = 甲 - 乙 + 加横;
          步 += 1;
        }
        字 |= 色带[步] << 移;
      }
      内存[位 + 显存] = 字;
      位 += 1;
    }
  }
  录(步限);
}
`

export function mandelbrotJob(edict: string): Job {
  const band = [12, 12, 12, 11, 11, 9, 9, 10, 10, 8, 7, 7, 6, 6, 5, 5, 3, 3, 4, 4, 13, 13, 12, 12, 11, 11, 9, 9, 10, 10, 7, 7, 6, 6, 5, 5, 3, 3, 4, 4, 13, 13, 12, 11, 9, 10, 1, 2]
  return makeJob({
    kind: 'mandel', title: '曼德博集', edict,
    about: '画面上每一点代表一个复数，反复「自乘再加」，最多四十七步。跑出圈外用了几步，就举几号颜色；始终跑不出去的留作黑色。右边是与之对应的朱利亚集。',
    source: MANDELBROT, consts: { 朱横: -3277, 朱纵: 639 }, data: { 色带: band },
    estimate: 13_700_000,
    readout: (o) => (o.length === 0 ? '尚在描画' : '两万四千五百七十六个点全部描完：左为曼德博集，右为朱利亚集'),
  })
}

// ───────────── 排序 ─────────────

const SORT = `
// 冒泡排序：相邻两根比一比，高的往右挪；每走完一趟，最右边就多一根站定
设 数[64], 高[64], 色表[16];
设 比较, 交换;

法 画(i, 色) {
  设 x = 左边 + i * 间距 + 留边, h = 高[i];
  块(x, 0, 柱宽, 底 - h, 0);
  块(x, 底 - h, 柱宽, h, 色);
}
法 本色(i) { 归 色表[(高[i] * 15) / 底]; }

法 标(i) {
  若 (标宽 == 0) 归;
  设 列 = (左边 + i * 间距 >>> 3);
  块(列 << 3, 底, 间距, 12, 0);
  设 v = 数[i], 负 = v < 0;
  若 (负) v = -v;
  拆数(v);
  列 += (间距 >> 3) - 位数 - 负 >> 1;
  若 (负) { 小字(10, 列, 底, 铺色(7)); 列 += 1; }
  小字数(v, 列, 底, 铺色(7));
}

法 主() {
  // 高矮按最大与最小之差折算
  设 大 = 数[0], 小 = 数[0];
  循 (设 i = 1; i < 个数; i += 1) { 若 (数[i] > 大) 大 = 数[i]; 若 (数[i] < 小) 小 = 数[i]; }
  若 (大 == 小) 大 += 1;
  循 (i = 0; i < 个数; i += 1) {
    高[i] = 6 + (数[i] - 小) * (底 - 8) / (大 - 小);
    画(i, 本色(i)); 标(i);
  }
  循 (设 尾 = 个数 - 1; 尾 > 0; 尾 -= 1) {
    设 动 = 0;
    循 (i = 0; i < 尾; i += 1) {
      画(i, 1); 画(i + 1, 1);
      比较 += 1;
      设 a = 数[i], b = 数[i + 1];
      若 (降序 ? a < b : a > b) {
        数[i] = b; 数[i + 1] = a;
        a = 高[i]; 高[i] = 高[i + 1]; 高[i + 1] = a;
        交换 += 1; 动 = 1;
        画(i, 1); 画(i + 1, 1);
        标(i); 标(i + 1);
      }
      画(i, 本色(i));
    }
    画(尾, 本色(尾));
    若 (!动) 止;
  }
  画(0, 本色(0));
  录(比较); 录(交换);
  循 (i = 0; i < 个数; i += 1) 录(数[i]);
}
`
export const SORT_MAX = 64

/** 未给出数目时，用一到六十四打乱了来排 */
export function sortJob(edict: string, given: number[] | null, descending: boolean): Job {
  let list = given ?? []
  if (!given) {
    let s = 0x1234567
    list = Array.from({ length: 64 }, (_, i) => i + 1)
    for (let i = 63; i > 0; i--) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const j = (s >>> 0) % (i + 1); [list[i], list[j]] = [list[j], list[i]] }
  }
  const n = list.length, digits = Math.max(...list.map((v) => String(v).length))
  const pitch = n <= 8 ? 32 : n <= 10 ? 24 : n <= 16 ? 16 : n <= 32 ? 8 : 4
  const label = given !== null && digits * 8 < pitch ? digits : 0
  const width = pitch >= 24 ? pitch - 6 : pitch > 8 ? pitch - 3 : pitch - 1
  return makeJob({
    kind: 'sort', title: '排序', edict,
    about: `冒泡排序：${n} 根柱子两两相比，${descending ? '矮' : '高'}的往右挪。白旗是正在比较的两根；颜色按高矮而定，排好之后恰成一道渐变。`,
    source: SORT, fonts: { small: true },
    consts: { 个数: n, 间距: pitch, 柱宽: width, 留边: (pitch - width) >> 1, 左边: ((256 - n * pitch) >> 4) << 3, 底: label > 0 ? 82 : 94, 标宽: label, 降序: descending ? 1 : 0 },
    data: { 数: list.map((v) => v >>> 0), 色表: [13, 12, 12, 11, 11, 9, 9, 10, 8, 8, 7, 6, 6, 5, 3, 3] },
    estimate: n * n * (n <= 16 ? 6500 : 3600),
    readout: (o) => {
      if (o.length < n + 2) return '尚在排队'
      const v = o.slice(2).map((w) => w | 0)
      return `${descending ? '从大到小' : '从小到大'}：${n <= 20 ? v.join('、') : `${v.slice(0, 5).join('、')} … ${v.slice(-3).join('、')}`}。比较 ${o[0]} 次，对调 ${o[1]} 次`
    },
  })
}

// ───────────── 书 ─────────────

const TEXT = `
// 书：字模早已写在内存里，由机器逐列搬上阵列，像卷轴从中间向两边展开
设 字模[3072];

法 展列(x) {
  设 移 = (x & 7) << 2, p = x >>> 3, 刀 = 15 << 移;
  设 地 = 底色 << 移, 墨 = 字色 << 移;
  循 (设 k = 96; k > 0; k -= 1) {
    内存[p + 显存] = 内存[p + 显存] & ~刀 | (内存[p + 字模] & 刀 ? 墨 : 地);
    p += 32;
  }
}
法 轴(x) { 块(x, 0, 4, 96, 14); }

法 主() {
  循 (设 k = 0; k < 128; k += 1) {
    若 (k < 124) { 轴(123 - k); 轴(129 + k); }
    展列(127 - k); 展列(128 + k);
  }
  录(128);
}
`
export const TEXT_MAX = 8

export function textJob(edict: string, text: string, rasterize: Rasterize): Job {
  const chars = [...text], n = chars.length
  const bits = new Uint8Array(256 * 96)
  const rows = n <= 4 ? [chars] : [chars.slice(0, Math.ceil(n / 2)), chars.slice(Math.ceil(n / 2))]
  const size = n <= 3 ? 80 : n === 4 ? 64 : 46
  const top = (96 - size * rows.length) >> 1
  rows.forEach((row, r) => {
    const w = size * row.length, img = rasterize(row.join(''), w, size), x0 = (256 - w) >> 1, y0 = top + r * size
    for (let y = 0; y < size; y++) for (let x = 0; x < w; x++) if (img[y * w + x]) bits[(y0 + y) * 256 + x0 + x] = 1
  })
  return makeJob({
    kind: 'text', title: '书', edict,
    about: `「${text}」先化成 256 × 96 的点阵存进内存，再由机器一列一列搬上显示阵列。`,
    source: TEXT, consts: { 底色: 4, 字色: 6 }, data: { 字模: maskOf(bits, 256, 96) },
    estimate: 872_000,
    readout: (o) => (o.length === 0 ? '尚在书写' : `书就：${text}`),
  })
}

// ───────────── 圆周率 ─────────────

const PI = `
// 圆周率：把 π 写成 2 + 1/3 (2 + 2/5 (2 + 3/7 (2 + …)))，从最里一层算起，每一轮挤出四位数字
设 余项[项数 + 1];
设 格数;

法 写(码) {
  设 色 = 格数 < 2 ? 3 : (格数 - 2) / 5 & 1 ? 5 : 6;
  字号(码, (格数 & 每行 - 1) << 字移, 首行 + (格数 >>> 行移) * 行高, 铺色(色));
  格数 += 1;
}

法 主() {
  循 (设 i = 0; i <= 项数; i += 1) 余项[i] = 2000;
  设 进 = 0, 剩 = 位数总, 首 = 1;
  循 (设 尾 = 项数; 尾 > 0 && 剩 > 0; 尾 -= 14) {
    设 积 = 0;
    循 (i = 尾; i > 0; i -= 1) {
      积 += 余项[i] * 10000;
      设 母 = i + i - 1;
      设 商 = 无号除(积, 母);
      余项[i] = 余数;
      积 = i > 1 ? 商 * (i - 1) : 商;
    }
    设 组 = 进 + 无号除(积, 10000);
    进 = 余数;
    循 (设 权 = 1000; 权 > 0; 权 = 权 / 10) {
      若 (剩 == 0) 止;
      设 数 = 无号除(组, 权);
      组 = 余数;
      写(数); 录(数);
      若 (首) { 写(11); 首 = 0; } 否则 剩 -= 1;
    }
  }
  录(255);
}
`
export const PI_DEFAULT = 60
export const PI_MAX = 200

export function piJob(edict: string, digits: number): Job {
  const big = digits <= 62, rows = Math.ceil((digits + 2) / (big ? 16 : 32)), height = big ? 24 : 12
  return makeJob({
    kind: 'pi', title: '圆周率', edict,
    about: `把圆周率写成一长串连套的分数，从最里一层往外算，每一轮挤出四位数字，共 ${digits} 位小数。全程只有整数的乘、除与取余。`,
    source: PI.replace('字号(', big ? '中字(' : '小字('), fonts: big ? { medium: true } : { small: true },
    consts: { 项数: (Math.ceil((digits + 1) / 4) + 1) * 14, 位数总: digits, 每行: big ? 16 : 32, 字移: big ? 1 : 0, 行移: big ? 4 : 5, 行高: height, 首行: (96 - rows * height) >> 1 },
    estimate: digits * digits * 136 + digits * 2400,
    readout: (o) => {
      const done = o[o.length - 1] === 255, d = done ? o.slice(0, -1) : o
      if (d.length === 0) return WAIT
      return `${done ? '圆周率' : '已得'} ${d[0]}.${d.slice(1).join('')}${done ? ' …' : ''}`
    },
  })
}
