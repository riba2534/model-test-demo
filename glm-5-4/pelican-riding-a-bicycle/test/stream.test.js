import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkRange, contiguousTop, itemBound, chunkIndex } from "../src/logic/stream.js";

const LEN = 40;

test("开局：身后没有分块，上界也不该是负数", () => {
  const { first, last } = chunkRange(0, 45, 330, LEN);
  assert.equal(first, -2);
  assert.ok(last >= 8);
  // 实际会从 0 号开始建
  const built = new Set();
  for (let i = Math.max(0, first); i <= last; i++) built.add(i);
  const top = contiguousTop((i) => built.has(i), first);
  assert.equal(top, last);
  assert.ok(itemBound(1000, top, LEN) > 0);
});

test("每帧只建一个远分块时，上界随着已建分块推进", () => {
  const built = new Set([0, 1, 2]);
  const { first } = chunkRange(10, 45, 330, LEN);
  let top = contiguousTop((i) => built.has(i), first);
  assert.equal(top, 2);
  assert.equal(itemBound(5000, top, LEN), 120);
  built.add(3);
  top = contiguousTop((i) => built.has(i), first);
  assert.equal(itemBound(5000, top, LEN), 160);
});

test("传送后分块编号不连续：上界从新位置的第一个分块重新起算", () => {
  // 旧分块 0..22 还在，新位置需要 25..34
  const built = new Set();
  for (let i = 0; i <= 22; i++) built.add(i);
  const { first, last } = chunkRange(1050, 45, 330, LEN);
  assert.equal(first, 25);
  for (let i = first; i <= last; i++) built.add(i);
  const top = contiguousTop((i) => built.has(i), first);
  assert.equal(top, last);
  assert.ok(itemBound(5000, top, LEN) >= 1050, "新位置前方的物件必须能被分发");
});

test("正常骑行时上界始终领先玩家", () => {
  const built = new Set();
  for (let dist = 0; dist <= 3000; dist += 7) {
    const { first, last } = chunkRange(dist, 45, 330, LEN);
    for (const i of built) if (i < first) built.delete(i);
    for (let i = Math.max(0, first); i <= last; i++) built.add(i);
    const top = contiguousTop((i) => built.has(i), first);
    assert.ok(itemBound(1e9, top, LEN) >= dist, `dist=${dist} 时物件上界落后于玩家`);
  }
});

test("分块编号", () => {
  assert.equal(chunkIndex(0, LEN), 0);
  assert.equal(chunkIndex(39.9, LEN), 0);
  assert.equal(chunkIndex(40, LEN), 1);
});
