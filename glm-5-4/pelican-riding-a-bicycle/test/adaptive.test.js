import { test } from "node:test";
import assert from "node:assert/strict";
import { QualityGovernor } from "../src/logic/adaptive.js";

const FPS = 60;
// 按“当前档位下的帧时间函数”模拟 seconds 秒，返回期间发生过的换档
function simulate(governor, seconds, msAt) {
  const changes = [];
  for (let i = 0; i < seconds * FPS; i++) {
    const before = governor.rank;
    const r = governor.frame(msAt(governor.rank) / 1000);
    if (r !== null) changes.push([+(i / FPS).toFixed(2), before, r]);
  }
  return changes;
}

test("持续偏慢：逐档下降到最低档，之后即使变快也不再回升", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  const changes = simulate(g, 60, () => 33);
  assert.deepEqual(changes.map((c) => c[1] + ">" + c[2]), ["2>1", "1>0"], "恰好降两次");
  assert.equal(g.rank, 0);
  assert.equal(simulate(g, 60, () => 10).length, 0, "最低档不该再变化");
});

test("高档偏慢、低档够快：不会来回震荡（回归：原先每十几秒切一次）", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 3 });
  const changes = simulate(g, 180, (rank) => (rank >= 1 ? 33 : 10));
  assert.equal(changes.length, 2, `三分钟内只应换档两次，实际 ${JSON.stringify(changes)}`);
  assert.equal(g.rank, 0);
  // 降档发生得及时：开局 10 秒内已经落到最低档
  assert.ok(changes[1][0] < 10, `第二次降档发生在 ${changes[1][0]}s`);
});

test("帧率一直很好：不换档", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  assert.equal(simulate(g, 60, () => 16.7).length, 0);
  assert.equal(simulate(g, 60, () => 8.3).length, 0);
  assert.equal(g.rank, 2);
});

test("偶发的短卡顿不算持续负载", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  let i = 0;
  const changes = simulate(g, 120, () => (i++ % 120 === 0 ? 150 : 16.7)); // 每两秒卡一下 150ms
  assert.equal(changes.length, 0);
  assert.equal(g.rank, 2);
});

test("单次超长卡顿（切后台回来）直接忽略，并重新预热", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  assert.equal(g.frame(16.7 / 1000), null);
  assert.equal(g.frame(4), null, "4 秒的一帧不该触发降档");
  assert.equal(g.warm > 0.4, true, "之后应当重新预热");
  assert.equal(g.n, 0);
});

test("预热期内不统计", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 3 });
  assert.equal(simulate(g, 2.9, () => 50).length, 0);
  const changes = simulate(g, 10, () => 50);
  assert.equal(changes.length, 2);
});

test("手动设置档位后从新档位重新开始", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  g.setRank(0);
  assert.equal(simulate(g, 20, () => 40).length, 0, "已在最低档");
  g.setRank(2, 0);
  assert.equal(simulate(g, 20, () => 40).length, 2);
});

test("回到前台后重新预热，避免误判", () => {
  const g = new QualityGovernor({ rank: 2, warmup: 0 });
  simulate(g, 10, () => 16.7);
  g.rearm(1);
  assert.equal(simulate(g, 0.9, () => 50).length, 0);
});
