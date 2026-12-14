import * as THREE from "three";
import { TUNE } from "../config.js";
import { Track } from "../logic/track.js";
import { roadHeight, roadSlope } from "../logic/height.js";
import { Terrain } from "../render/terrain.js";
import { makeProp, obstacleModel } from "../entities/props.js";
import { buildChunkDecor, updateDecorDyn } from "./decor.js";
import { Ambient } from "./ambient.js";
import { chunkRange, contiguousTop, itemBound, chunkIndex } from "../logic/stream.js";

const CH = TUNE.view.chunkLength;
const BEHIND = 45;
const AHEAD = TUNE.view.drawDistance;
const _v = new THREE.Vector3();

// 世界流式加载：玩家固定在原点，分块按“赛道距离”在身前生成、身后销毁。
// 每个分块是一个 Group，它的 z = 已骑行距离 - 分块起点，于是分块内的物件永远用局部坐标。
export class World {
  constructor(scene, seed = 1) {
    this.scene = scene;
    this.terrain = new Terrain(scene);
    this.ambient = new Ambient(scene);
    this.chunks = new Map();
    this.actives = [];
    this.decorDyn = [];
    this.track = null;
    this.itemIdx = 0;
    this.reset(seed);
  }

  reset(seed = (Math.random() * 2 ** 31) >>> 0) {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear();
    this.actives.length = 0;
    this.decorDyn.length = 0;
    this.track = new Track(seed);
    this.itemIdx = 0;
    this.topChunk = -1; // 已经连续建好的最远分块编号
  }

  disposeChunk(c) {
    this.scene.remove(c.group);
    c.decor.traverse((o) => {
      if (o.isMesh && o.geometry.userData.owned) o.geometry.dispose();
    });
  }

  createChunk(index) {
    const start = index * CH;
    const group = new THREE.Group();
    const decor = buildChunkDecor(start, CH, index, 0x5eed);
    decor.group.traverse((o) => {
      if (o.isMesh) o.geometry.userData.owned = true; // 这些几何体是本分块独占的，销毁时要释放
    });
    group.add(decor.group);
    const chunk = { index, start, group, decor: decor.group, dyn: decor.dyn, items: [] };
    group.position.z = -start;
    this.scene.add(group);
    this.chunks.set(index, chunk);
    for (const d of decor.dyn) this.decorDyn.push(d);
    return chunk;
  }

  spawnItem(item, chunk) {
    const y = roadHeight(item.s);
    const z = chunk.start - item.s;
    const act = { item, chunk, dead: false, state: "idle", x: item.x, s: item.s, phase: item.id * 1.7, t: 0, vx: 0, vy: 0, vz: 0, spin: 0, minGap: Infinity, passed: false };
    if (item.kind === "obstacle") {
      act.obj = makeProp(obstacleModel(item.type, item));
      act.obj.position.set(item.x, y, z);
      act.baseY = y;
      if (item.type === "crab") {
        act.obj.rotation.y = Math.PI / 2;
        act.speed = item.speed;
        act.dir = item.dir;
      }
    } else if (item.kind === "fish") {
      act.obj = makeProp(item.type === "gold" ? "gold" : "fish");
      act.obj.position.set(item.x, y + item.y, z);
      act.baseY = y + item.y;
      act.gold = item.type === "gold";
    } else if (item.kind === "power") {
      act.obj = makeProp(item.type);
      act.obj.position.set(item.x, y + item.y - 0.5, z);
      act.baseY = y + item.y - 0.5;
    } else if (item.kind === "ramp") {
      act.obj = makeProp("ramp");
      act.obj.position.set(item.x, y, z);
      act.obj.rotation.x = Math.atan(roadSlope(item.s + TUNE.ramp.length / 2));
    } else {
      act.obj = makeProp("target");
      act.obj.position.set(item.x, y + 0.035, z);
      act.obj.rotation.x = Math.atan(roadSlope(item.s));
      act.r = item.r;
    }
    chunk.group.add(act.obj);
    chunk.items.push(act);
    this.actives.push(act);
    return act;
  }

  update(dist, dt, time, player, magnet) {
    this.terrain.update(dist);

    const { first, last } = chunkRange(dist, BEHIND, AHEAD, CH);
    // 每帧最多新建一个远处分块，摊平开销；脚下和紧邻的分块必须立即存在
    let built = 0;
    const near = chunkIndex(dist, CH) + 1;
    for (let i = Math.max(0, first); i <= last; i++)
      if (!this.chunks.has(i) && (i <= near || built === 0)) {
        this.createChunk(i);
        built++;
      }
    // 从身后第一块往后数连续存在的分块，物件只分发到这个范围（传送后编号不连续也不会卡住）
    this.topChunk = contiguousTop((i) => this.chunks.has(i), first);
    for (const [i, c] of this.chunks)
      if (i < first || i > last) {
        this.disposeChunk(c);
        this.chunks.delete(i);
      }
    for (const c of this.chunks.values()) c.group.position.z = dist - c.start;

    // 把已确定的新物件装进对应分块
    this.track.ensure((last + 1) * CH + 90);
    const items = this.track.items;
    const bound = itemBound(this.track.cursor, this.topChunk, CH);
    while (this.itemIdx < items.length && items[this.itemIdx].s < bound) {
      const it = items[this.itemIdx++];
      const chunk = this.chunks.get(Math.floor(it.s / CH));
      if (chunk) this.spawnItem(it, chunk);
    }

    // 活动物件
    const px = player.x, py = player.y;
    for (const a of this.actives) {
      if (a.dead) continue;
      const o = a.obj;
      const k = a.item.kind;
      if (a.state === "captured") {
        a.t += dt;
        const gz = a.chunk.group.position.z;
        _v.set(px, py + 1.25, -gz);
        o.position.lerp(_v, Math.min(1, dt * (6 + a.t * 60)));
        o.rotation.y += dt * 18;
        if (a.t > 0.26) {
          a.dead = true;
          o.visible = false;
        }
      } else if (a.state === "knocked") {
        a.t += dt;
        a.vy -= 24 * dt;
        o.position.x += a.vx * dt;
        o.position.y += a.vy * dt;
        o.position.z += a.vz * dt;
        o.rotation.x += a.spin * dt;
        o.rotation.z += a.spin * 0.7 * dt;
        if (o.position.y < a.baseY) {
          o.position.y = a.baseY;
          a.vy = Math.abs(a.vy) * 0.35;
          a.vx *= 0.6;
          a.vz *= 0.6;
        }
        if (a.t > 2) {
          a.dead = true;
          o.visible = false;
        }
      } else if (k === "fish") {
        if (magnet) {
          const ds = a.s - player.s;
          if (ds > -3 && ds < 9 && Math.abs(a.x - px) < 7) {
            a.x += (px - a.x) * Math.min(1, dt * 9);
            a.item.y += py + 1.25 - roadHeight(a.s) - a.item.y * Math.min(1, dt * 9);
          }
        }
        o.position.set(a.x, roadHeight(a.s) + a.item.y + Math.sin(time * 3 + a.phase) * 0.08, a.chunk.start - a.s);
        o.rotation.z = Math.sin(time * 7 + a.phase) * 0.22;
        if (a.gold) {
          o.rotation.y = Math.sin(time * 2.2 + a.phase) * 0.5;
          const sc = 1.25 + Math.sin(time * 6 + a.phase) * 0.1;
          o.scale.setScalar(sc);
        }
      } else if (k === "power") {
        o.position.y = a.baseY + 0.12 + Math.sin(time * 2.4 + a.phase) * 0.08;
        o.rotation.y = time * 2.2 + a.phase;
      } else if (k === "target") {
        const sc = 1 + Math.sin(time * 4 + a.phase) * 0.05;
        o.scale.set(sc, sc, sc);
        o.rotation.z = time * 0.6;
      } else if (a.item.type === "crab") {
        a.x += a.dir * a.speed * (a.flee ? 3.2 : 1) * dt;
        if (a.x > 3.7) {
          a.x = 3.7;
          a.dir = -1;
        } else if (a.x < -3.7) {
          a.x = -3.7;
          a.dir = 1;
        }
        if (a.flee && Math.abs(a.x) > 3.4) a.flee = false;
        o.position.x = a.x;
        o.position.y = a.baseY + Math.abs(Math.sin(time * 16 + a.phase)) * 0.07;
      }
    }
    while (this.actives.length && this.actives[0].s < dist - BEHIND + 8) this.actives.shift();

    for (const d of this.decorDyn) if (d.obj.parent) updateDecorDyn([d], time);
    // 地标部件随分块销毁后被移出场景，顺手清理引用
    if (this.decorDyn.length > 12) this.decorDyn = this.decorDyn.filter((d) => d.obj.parent);
    this.ambient.update(dt, time, dist, player, this);
  }

  // 附近的坡道，供物理层判断起跳
  rampsNear(dist) {
    const out = [];
    for (const a of this.actives) {
      if (a.item.kind !== "ramp") continue;
      if (a.item.s > dist - 8 && a.item.s < dist + 16) out.push({ x: a.item.x, s: a.item.s, length: TUNE.ramp.length, height: TUNE.ramp.height, halfWidth: TUNE.ramp.halfWidth });
      if (a.item.s > dist + 16) break;
    }
    return out;
  }
}
