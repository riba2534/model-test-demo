// 全局调参表。长度单位为米，时间单位为秒。
export const TUNE = {
  road: {
    halfWidth: 4.5, // 路面半宽
    lateralLimit: 3.8, // 玩家中心可到达的横向边界
    laneX: [-3, 0, 3],
  },
  speed: {
    base: 13,
    max: 32,
    rampDistance: 2600, // 距离越远越快，按指数逼近 max
    boostMul: 1.55,
    hitMul: 0.55,
    stumbleMul: 0.7,
  },
  physics: {
    gravity: 30,
    jumpV: 9.5,
    flapV: 8,
    glideGravityMul: 0.22,
    glideMaxFall: 3.2,
    steerRate: 9.5, // 最大横向速度
    steerAccelGround: 46,
    steerAccelAir: 16,
    airControlMul: 0.62,
    rampBase: 4.5, // 坡道基础起跳速度，保证低速时也能腾空
    rampK: 1.2, // 坡道起跳随速度放大的系数
    playerHalfW: 0.36,
    playerHalfL: 0.55,
    coyoteTime: 0.09,
    jumpBuffer: 0.12,
  },
  ramp: { length: 3.4, height: 0.8, halfWidth: 1.25 },
  rules: {
    startClear: 90, // 开局无敌距离
    hitInvuln: 1.6,
    stumbleInvuln: 0.9,
    hearts: 3,
    comboTiers: [0, 15, 40, 80, 150],
    fishValue: 10,
    goldValue: 60,
    nearMiss: 35,
    glidePointPerSec: 220,
    perfectLand: 200,
    airPointPerSec: 120,
    distancePointPerMeter: 1,
    boostTime: 3.2,
    magnetTime: 9,
    glideMinAir: 0.45,
  },
  view: {
    drawDistance: 330,
    chunkLength: 40,
    fogNear: 70,
    fogFar: 300,
  },
  zoneLength: 700,
};
