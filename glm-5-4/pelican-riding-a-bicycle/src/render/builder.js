import * as THREE from "three";

// MeshBuilder：把一堆基础几何体按变换摆好、染上顶点色，合并成一个 BufferGeometry。
// 整个场景的静态装饰、角色部件都走这里，每个成品只占一次 draw call。

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

const lcg = (seed) => {
  let x = (seed >>> 0) || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
};

function compose(o) {
  const [px, py, pz] = o.pos || [0, 0, 0];
  const [rx, ry, rz] = o.rot || [0, 0, 0];
  const s = o.scale ?? 1;
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(px, py, pz);
  if (typeof s === "number") _s.set(s, s, s);
  else _s.set(s[0], s[1], s[2]);
  return _m.compose(_p, _q, _s);
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const ICO = [new THREE.IcosahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 1)];
const SMOOTH = new THREE.SphereGeometry(1, 16, 12);
export const SMOOTH_LO = new THREE.SphereGeometry(1, 10, 8);
const CONE = new THREE.ConeGeometry(1, 1, 8);
export const CONE_LO = new THREE.ConeGeometry(1, 1, 5);

export class MeshBuilder {
  // opts: { seed, jitter }  jitter 为面片色差强度，给低多边形表面增加颗粒感
  constructor({ seed = 7, jitter = 0 } = {}) {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.sway = [];
    this.glow = [];
    this.rand = lcg(seed);
    this.jitter = jitter;
  }

  get empty() {
    return this.pos.length === 0;
  }

  // o: { pos, rot, scale, matrix, color, jitter, flat, glow, sway, swayPhase, faceColor }
  //   sway: 数值 | (x,y,z)=>数值（用变换前的局部坐标） | { base, k }（按变换后的离地高度加权）
  //   faceColor: (cx, cy, cz, faceIndex, color) => void  按面改色，传入面重心（变换前的局部坐标）
  add(geometry, o = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const src = g.attributes.position.array.slice(); // 变换前的局部坐标（applyMatrix4 会原地改写）
    const n = src.length / 3;
    const spec = o.sway;
    const swayFn =
      typeof spec === "function" ? (x, y, z) => spec(x, y, z) :
      spec && typeof spec === "object" ? (x, y, z, wy) => Math.max(0, wy - spec.base) * spec.k :
      typeof spec === "number" ? () => spec : null;
    const phase = o.swayPhase ?? this.rand() * 6.283;
    const swayArr = new Float32Array(n);
    const glow = o.glow ?? 0;
    const jit = o.jitter ?? this.jitter;
    const faceCol = o.faceColor ? new Float32Array(n) : null;

    if (o.flat) g.computeVertexNormals();
    g.applyMatrix4(o.matrix || compose(o));
    const p = g.attributes.position.array;
    const nr = g.attributes.normal.array;

    if (swayFn && typeof spec === "object")
      for (let v = 0; v < n; v++) swayArr[v] = swayFn(0, 0, 0, p[v * 3 + 1]);
    else if (swayFn) for (let v = 0; v < n; v++) swayArr[v] = swayFn(src[v * 3], src[v * 3 + 1], src[v * 3 + 2], 0);

    for (let i = 0; i < n; i += 3) {
      const f = jit ? 1 + (this.rand() - 0.5) * jit : 1;
      let cr = 0, cg = 0, cb = 0;
      if (faceCol) {
        _c.set(o.color ?? 0xffffff);
        o.faceColor(
          (src[i * 3] + src[i * 3 + 3] + src[i * 3 + 6]) / 3,
          (src[i * 3 + 1] + src[i * 3 + 4] + src[i * 3 + 7]) / 3,
          (src[i * 3 + 2] + src[i * 3 + 5] + src[i * 3 + 8]) / 3,
          i / 3,
          _c
        );
        cr = _c.r; cg = _c.g; cb = _c.b;
      } else {
        _c.set(o.color ?? 0xffffff);
        cr = _c.r; cg = _c.g; cb = _c.b;
      }
      for (let k = 0; k < 3 && i + k < n; k++) {
        const v = i + k;
        this.pos.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
        this.nor.push(nr[v * 3], nr[v * 3 + 1], nr[v * 3 + 2]);
        this.col.push(cr * f, cg * f, cb * f);
        this.sway.push(swayArr[v], phase);
        this.glow.push(glow);
      }
    }
    g.dispose();
    return this;
  }

  // 管件：在两点之间连一根圆柱/圆台，用来搭车架、灯柱、树干
  tube(a, b, r1, r2 = r1, o = {}, seg = 8) {
    const ax = a[0], ay = a[1], az = a[2];
    const dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return this; // 两点重合时无法确定朝向，跳过而不是产生 NaN
    const geo = new THREE.CylinderGeometry(r2, r1, len, seg, 1, !!o.open);
    _q.setFromUnitVectors(_p.set(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    _s.set(1, 1, 1);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(ax + dx / 2, ay + dy / 2, az + dz / 2),
      _q.clone(),
      _s
    );
    const opts = { ...o, matrix: m };
    if (o.rot) delete opts.rot;
    return this.add(geo, opts);
  }

  box(w, h, d, o = {}) {
    return this.add(UNIT_BOX, { ...o, scale: [w, h, d] });
  }
  // detail: 0/1 低多边形二十面体，2+ 球面
  ball(r, o = {}, detail = 1) {
    const g = detail >= 2 ? (detail === 2 ? SMOOTH_LO : SMOOTH) : ICO[detail];
    return this.add(g, { ...o, scale: r });
  }
  ellipsoid(rx, ry, rz, o = {}) {
    return this.add(SMOOTH, { ...o, scale: [rx, ry, rz] });
  }
  cone(r, h, o = {}, low = false) {
    return this.add(low ? CONE_LO : CONE, { ...o, scale: [r, h, r] });
  }
  cyl(rt, rb, h, o = {}, seg = 8) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!o.open), o);
  }
  disc(r, o = {}, seg = 16) {
    return this.add(new THREE.CircleGeometry(r, seg), o);
  }
  torus(r, tube, o = {}, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(r, tube, 8, Math.max(6, Math.round(arc * 8)), arc), o);
  }

  build(material, { cast = true, receive = true, name = "" } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    if (this.sway.length) {
      g.setAttribute("aSway", new THREE.Float32BufferAttribute(this.sway, 2));
      g.setAttribute("aGlow", new THREE.Float32BufferAttribute(this.glow, 1));
    }
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.name = name;
    return mesh;
  }
}

// 把一个 BufferGeometry 转成可合并的非索引几何（给 builder.add 之外的场景用）
export function toMergeable(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
  return g;
}
