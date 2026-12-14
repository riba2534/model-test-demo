// 世界流式加载的边界计算（纯函数，便于单测）。
// 分块编号 = floor(赛道距离 / 分块长度)。玩家固定在原点，所以：
//   分块 i 的局部 z = 玩家距离 - i * 分块长度，i 越大越靠前。
export const chunkIndex = (s, len) => Math.floor(s / len);

// 当前需要存在的分块编号范围（含两端）
export function chunkRange(dist, behind, ahead, len) {
  return { first: Math.floor((dist - behind) / len), last: Math.floor((dist + ahead) / len) };
}

// 从 first 往前数，连续存在的最远分块编号；一个都没有时返回 first - 1。
// 编号为负的分块不存在（赛道从 0 开始），所以起点最低钳到 -1。
export function contiguousTop(has, first) {
  let top = Math.max(-1, first - 1);
  while (has(top + 1)) top++;
  return top;
}

// 物件可以安全分发到的赛道距离上界：
// 只能发给“已经建好”的分块，而且不能超过赛道已经生成的范围
export function itemBound(cursor, top, len) {
  return Math.min(cursor, (top + 1) * len);
}
