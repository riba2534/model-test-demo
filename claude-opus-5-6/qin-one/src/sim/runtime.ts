import type { AsmFunc } from './compiler.ts'

const lines = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('\n')

/** 定点乘：两数取绝对值，低 frac 位逐位「加、右移」，整数位照常移位相加 */
const fixedMul = (frac: number): AsmFunc => ({
  params: ['a', 'b'], uses: [4, 5],
  code: `
XOR r5, r1, r2
BGE r1, r0, 甲正
SUB r1, r0, r1
甲正:
BGE r2, r0, 乙正
SUB r2, r0, r2
乙正:
ADD r3, r0, 0
${lines(frac, (i) => `AND r4, r2, 1
BEQ r4, r0, 略${i}
ADD r3, r3, r1
略${i}:
SHR r3, r3, 1
SHR r2, r2, 1`)}
整数:
BEQ r2, r0, 定号
AND r4, r2, 1
BEQ r4, r0, 不加
ADD r3, r3, r1
不加:
SHL r1, r1, 1
SHR r2, r2, 1
JMP 整数
定号:
ADD r1, r3, 0
BGE r5, r0, end
SUB r1, r0, r1`,
})

export const LIBRARY: Record<string, AsmFunc> = {
  // 移位相加
  乘: {
    params: ['a', 'b'], uses: [4],
    code: `
ADD r3, r0, 0
BGEU r1, r2, 起
ADD r4, r1, 0
ADD r1, r2, 0
ADD r2, r4, 0
起:
BEQ r2, r0, 完
回:
AND r4, r2, 1
BEQ r4, r0, 不加
ADD r3, r3, r1
不加:
SHL r1, r1, 1
SHR r2, r2, 1
BNE r2, r0, 回
完:
ADD r1, r3, 0`,
  },
  // 长除法：除数左移对齐，再逐位试减。商为返回值，余数另存
  无号除: {
    params: ['a', 'b'], uses: [4],
    code: `
ADD r3, r0, 0
BNE r2, r0, 可除
TRAP 1
可除:
ADD r4, r0, 1
对齐:
BGEU r2, r1, 试减
BLT r2, r0, 试减
SHL r2, r2, 1
SHL r4, r4, 1
JMP 对齐
试减:
BLTU r1, r2, 不够
SUB r1, r1, r2
OR r3, r3, r4
不够:
SHR r2, r2, 1
SHR r4, r4, 1
BNE r4, r0, 试减
ST r0, 余数, r1
ADD r1, r3, 0`,
  },
  定乘: fixedMul(24),
  // 定点除：先求整数商，再续求二十四位小数。两数皆为正
  定除: {
    params: ['a', 'b'], uses: [4],
    code: `
ADD r3, r0, 0
ADD r4, r0, 24
整:
BLTU r1, r2, 小数
SUB r1, r1, r2
ADD r3, r3, 1
JMP 整
小数:
SHL r1, r1, 1
SHL r3, r3, 1
BLTU r1, r2, 不够
SUB r1, r1, r2
ADD r3, r3, 1
不够:
ADD r4, r4, -1
BNE r4, r0, 小数
ADD r1, r3, 0`,
  },
  // 定点开方：每次取两位，试减「二倍已得之根加一」
  定开方: {
    params: ['a'], uses: [4, 5, 6],
    code: `
ADD r2, r0, 0
ADD r3, r0, 0
ADD r6, r0, 28
回:
SHL r2, r2, 2
SHR r4, r1, 30
OR r2, r2, r4
SHL r1, r1, 2
SHL r5, r3, 2
OR r5, r5, 1
SHL r3, r3, 1
BLTU r2, r5, 不够
SUB r2, r2, r5
OR r3, r3, 1
不够:
ADD r6, r6, -1
BNE r6, r0, 回
ADD r1, r3, 0`,
  },
}

/** 每个程序都带着的公用段落 */
export const PRELUDE = `
常 显存 = 0xF000, 满 = -1;
设 余数;
// 带正负号的除与取余
法 除(a, b) {
  设 号 = a ^ b;
  若 (a < 0) a = -a;
  若 (b < 0) b = -b;
  设 q = 无号除(a, b);
  若 (号 < 0) 归 -q;
  归 q;
}
法 余(a, b) {
  若 (b < 0) b = -b;
  若 (a < 0) { 无号除(-a, b); 归 -余数; }
  无号除(a, b);
  归 余数;
}
// 把一种旗色铺满八个像素
法 铺色(色) {
  色 |= 色 << 4;
  色 |= 色 << 8;
  归 色 | 色 << 16;
}
// 在第 y 行、第 x 列点一面旗
法 点(x, y, 色) {
  设 p = (y << 5) + (x >>> 3);
  设 s = (x & 7) << 2;
  x = 内存[p + 显存] & ~(15 << s);
  内存[p + 显存] = x | 色 << s;
}
// 填一个矩形
法 块(x, y, 宽, 高, 色) {
  设 尾 = x + 宽 - 1;
  设 左 = 满 << ((x & 7) << 2);
  设 右 = 满 >>> (28 - ((尾 & 7) << 2));
  设 p = (y << 5) + (x >>> 3), 终 = (y << 5) + (尾 >>> 3);
  设 旗 = 铺色(色);
  若 (p == 终) 左 &= 右;
  当 (高 > 0) {
    设 q = p;
    内存[q + 显存] = 内存[q + 显存] & ~左 | 旗 & 左;
    若 (q < 终) {
      q += 1;
      当 (q < 终) { 内存[q + 显存] = 旗; q += 1; }
      内存[q + 显存] = 内存[q + 显存] & ~右 | 旗 & 右;
    }
    p += 32; 终 += 32;
    高 -= 1;
  }
}
// 把一幅字模抄到显存：每行若干个字，共若干行。笔画处换成新旗，其余不动
法 抄字(模, 位, 字宽, 行数, 旗) {
  当 (行数 > 0) {
    设 k = 字宽;
    当 (k > 0) {
      设 笔 = 内存[模];
      若 (笔 != 0) 内存[位 + 显存] = 内存[位 + 显存] & ~笔 | 笔 & 旗;
      模 += 1; 位 += 1; k -= 1;
    }
    位 += 32 - 字宽;
    行数 -= 1;
  }
}
// 把一个数拆成十进制，低位在前
设 数位[12], 位数;
法 拆数(值) {
  位数 = 0;
  当 (1) {
    值 = 无号除(值, 10);
    数位[位数] = 余数; 位数 += 1;
    若 (值 == 0) 归;
  }
}
`
