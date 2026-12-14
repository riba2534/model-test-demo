import * as THREE from "three";
import { TUNE } from "../config.js";
import { roadHeight, zoneIndexOf, zoneBlendOut, LAND_COLS, hillAt } from "../logic/height.js";
import { SEA_LEVEL } from "./sea.js";
import { asphaltTexture, woodTexture, sandTexture, noiseTexture } from "./textures.js";

// 地形由若干“缎带”组成：每条缎带是一个横截面 + 沿赛道方向的条带网格。
// 玩家固定在原点，每帧只需要按路面高度重算顶点的 y，开销极小。
const Z_NEAR = -40;
const Z_FAR = TUNE.view.drawDistance + 20;
const WALK_X = 6.6; // 人行道外沿
export const sandY = (x) => -0.006 * (x - WALK_X);

class Ribbon {
  // cols: [{ x, dy(h, s, x) | number, dyn(h) }]
  constructor(cols, step, material, { uv = false, period = 6, shadow = true } = {}) {
    this.cols = cols;
    this.step = step;
    this.period = period;
    this.uv = uv;
    this.rows = Math.floor((Z_FAR - Z_NEAR) / step) + 1;
    const n = this.rows * cols.length;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    const uvArr = uv ? new Float32Array(n * 2) : null;
    const idx = [];
    const lastX = cols[cols.length - 1];
    const flip = (lastX.dyn ? lastX.dyn(0) : lastX.x) < (cols[0].dyn ? cols[0].dyn(0) : cols[0].x);
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < cols.length - 1; c++) {
        const a = r * cols.length + c;
        const b = a + 1;
        const d = a + cols.length;
        // 列是从左往右排就逆时针绕，否则反过来，保证面朝上
        if (flip) idx.push(a, b, d, b, d + 1, d);
        else idx.push(a, d, b, b, d, d + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    if (uvArr) {
      for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < cols.length; c++) {
          const i = r * cols.length + c;
          uvArr[i * 2] = cols[c].u ?? c / (cols.length - 1);
        }
      g.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.receiveShadow = shadow;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = cols[0].renderOrder ?? 0;
    this.geo = g;
  }

  rowS(r) {
    return Z_NEAR + r * this.step;
  }

  update(dist, colorFn) {
    const { cols, rows, pos } = this;
    const uvArr = this.uv ? this.geo.attributes.uv.array : null;
    const vBase = ((Z_NEAR - dist) / this.period) % 1;
    for (let r = 0; r < rows; r++) {
      const z = this.rowS(r);
      const s = dist - z;
      const h = roadHeight(s);
      for (let c = 0; c < cols.length; c++) {
        const i = r * cols.length + c;
        const col = cols[c];
        const x = col.dyn ? col.dyn(h, s) : col.x;
        const dy = typeof col.dy === "function" ? col.dy(h, s, x) : col.dy ?? 0;
        pos[i * 3] = x;
        pos[i * 3 + 1] = h + dy;
        pos[i * 3 + 2] = z;
        if (uvArr) uvArr[i * 2 + 1] = vBase + (r * this.step) / this.period;
        if (colorFn) colorFn(this.col, i, col, c, s, h);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    if (uvArr) this.geo.attributes.uv.needsUpdate = true;
    if (colorFn) this.geo.attributes.color.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

// 每个海岸带：草地/地面各列的颜色（从近路到远山），sRGB 十六进制
const LAND_COLORS = [
  [0xbfb08a, 0xa9c268, 0x9dbb63, 0x8bad5f, 0x7a9c5c, 0x6f9460, 0x8fa383],
  [0xbfb08a, 0xb0a899, 0xaaa79f, 0x87996c, 0x7a9066, 0x6f8468, 0x8c9caa],
  [0xa39a84, 0x7a7f5e, 0x6b7356, 0x77797a, 0x73767a, 0x686d72, 0x7a8290],
  [0xc4b48c, 0xc6a870, 0xbe9c66, 0x92a068, 0x7e9668, 0x738b68, 0x8c9cae],
];
const WALK_COLORS = [
  [0xdcd5c6, 0xa2b466],
  [0xd2b58c, 0xb4b2a8],
  [0xbdbcb9, 0x7a7a7a],
  [0xd0cbc2, 0x868a86],
];
const _ca = new THREE.Color();
const _cb = new THREE.Color();

export class Terrain {
  constructor(scene) {
    this.group = new THREE.Group();
    this.wood = new THREE.MeshLambertMaterial({ map: woodTexture(), transparent: true, opacity: 0, depthWrite: false });
    const roadMat = new THREE.MeshLambertMaterial({ map: asphaltTexture() });
    const noise = noiseTexture();
    const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: noise });
    const roadCols = [{ x: -TUNE.road.halfWidth, u: 0 }, { x: TUNE.road.halfWidth, u: 1 }];

    this.road = new Ribbon(roadCols, 2, roadMat, { uv: true, period: 6 });
    // 木板路叠在柏油路上方 2 厘米，淡入淡出
    this.woodRibbon = new Ribbon(roadCols.map((c) => ({ ...c, dy: 0.02 })), 4, this.wood, { uv: true, period: 4.8, shadow: false });
    this.woodRibbon.mesh.renderOrder = 2;

    this.land = new Ribbon(
      LAND_COLS.map((c) => ({ x: c.x, dy: c.dy ?? ((h, s) => hillAt(s, c.k)) })),
      4,
      vcMat,
      { uv: true, period: 6 }
    );
    const run = (h) => 1.7 * h + 0.9;
    this.shoulder = new Ribbon(
      [
        { x: 4.5, dy: 0 },
        { x: 4.8, dy: 0.13, c: 0 },
        { x: WALK_X, dy: 0.13, c: 1 },
        { x: WALK_X + 0.18, dy: -0.02, c: 2 },
        { dyn: (h) => WALK_X + 0.18 + run(h), dy: (h, s, x) => sandY(x) + 0.05 - h, c: 3 },
        { dyn: (h) => WALK_X + 0.18 + run(h) + 3, dy: (h, s, x) => sandY(x) + 0.08 - h, c: 4 },
      ],
      4,
      vcMat,
      { uv: true, period: 6 }
    );
    this.sand = new Ribbon(
      [{ x: WALK_X, dy: (h, s, x) => sandY(x) - h + 0.1 }, { x: 520, dy: (h, s, x) => sandY(x) - h }],
      40,
      new THREE.MeshLambertMaterial({ map: sandTexture() }),
      { uv: true, period: 8 }
    );
    for (const r of [this.road, this.woodRibbon, this.land, this.shoulder, this.sand]) this.group.add(r.mesh);
    scene.add(this.group);
  }

  update(dist) {
    this.road.update(dist);
    const phase = (dist / TUNE.zoneLength) % 4;
    // 木栈道是第二条带：在第二段海岸带（phase 1..2）内淡入淡出
    const woodOpacity = Math.max(0, Math.min((phase - 0.86) / 0.24, (2.14 - phase) / 0.24, 1));
    this.wood.opacity = woodOpacity * 0.97;
    this.woodRibbon.mesh.visible = woodOpacity > 0.01;
    if (this.woodRibbon.mesh.visible) this.woodRibbon.update(dist);

    const landColor = (arr, i, col, c, s) => {
      const zi = zoneIndexOf(s);
      const t = zoneBlendOut(s);
      _ca.setHex(LAND_COLORS[zi][c]).lerp(_cb.setHex(LAND_COLORS[(zi + 1) % 4][c]), t);
      arr[i * 3] = _ca.r;
      arr[i * 3 + 1] = _ca.g;
      arr[i * 3 + 2] = _ca.b;
    };
    this.land.update(dist, landColor);
    this.shoulder.update(dist, (arr, i, col, c, s) => {
      const zi = zoneIndexOf(s);
      const t = zoneBlendOut(s);
      const ci = c === 3 ? 1 : 0;
      const a = WALK_COLORS[zi][ci];
      const b = WALK_COLORS[(zi + 1) % 4][ci];
      _ca.setHex(a).lerp(_cb.setHex(b), t);
      if (c === 0) _ca.setHex(0xc7c2b3);
      if (c === 2) _ca.multiplyScalar(0.55);
      if (c === 4) _ca.setHex(0xf0e4c4);
      arr[i * 3] = _ca.r;
      arr[i * 3 + 1] = _ca.g;
      arr[i * 3 + 2] = _ca.b;
    });
    this.sand.update(dist);
  }
}

export { WALK_X, SEA_LEVEL };
