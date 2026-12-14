import * as THREE from "three";

const _t = new THREE.Vector3();
const _n = new THREE.Vector3();

// 动态圆管：沿一串控制点生成管面，每帧只改顶点位置，不重建几何体。
// 用于鹈鹕的脖子。副法线固定为 X 轴，因此曲线要大致留在 YZ 平面内。
export class DynamicTube {
  constructor(rings, radial, material, colorFn) {
    this.rings = rings;
    this.radial = radial;
    const n = rings * radial;
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const idx = [];
    for (let r = 0; r < rings; r++) {
      colorFn(c, r / (rings - 1));
      for (let i = 0; i < radial; i++) {
        const k = r * radial + i;
        col[k * 3] = c.r;
        col[k * 3 + 1] = c.g;
        col[k * 3 + 2] = c.b;
        if (r < rings - 1) {
          const a = k;
          const b = r * radial + ((i + 1) % radial);
          idx.push(a, b, a + radial, b, b + radial, a + radial);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.geo = g;
  }

  // points: Vector3 数组（长度等于 rings），radius: (t) => 半径
  update(points, radius) {
    const { radial, pos, nor, rings } = this;
    for (let r = 0; r < rings; r++) {
      const p = points[r];
      _t.subVectors(points[Math.min(rings - 1, r + 1)], points[Math.max(0, r - 1)]).normalize();
      _n.set(1, 0, 0).cross(_t).normalize(); // X × t，垂直于 X 和切线
      const rad = radius(r / (rings - 1));
      for (let i = 0; i < radial; i++) {
        const phi = (i / radial) * Math.PI * 2;
        const cn = Math.cos(phi);
        const nx = Math.sin(phi);
        const ny = _n.y * cn;
        const nz = _n.z * cn;
        const k = (r * radial + i) * 3;
        pos[k] = p.x + nx * rad;
        pos[k + 1] = p.y + ny * rad;
        pos[k + 2] = p.z + nz * rad;
        nor[k] = nx;
        nor[k + 1] = ny;
        nor[k + 2] = nz;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }
}

// 动态布条：沿一串节点生成一条有宽度的带子，用于围巾。
export class DynamicRibbon {
  constructor(segments, material, colorFn) {
    this.segments = segments;
    const n = (segments + 1) * 2;
    this.pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const idx = [];
    for (let i = 0; i <= segments; i++) {
      colorFn(c, i / segments);
      for (let k = 0; k < 2; k++) {
        col[(i * 2 + k) * 3] = c.r;
        col[(i * 2 + k) * 3 + 1] = c.g;
        col[(i * 2 + k) * 3 + 2] = c.b;
      }
      if (i < segments) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setIndex(idx);
    const mat = material.clone();
    mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.geo = g;
  }

  // points: Vector3 数组（长度 segments+1）；width(t) 带宽；twist(t) 绕切线的扭转角
  update(points, width, twist) {
    const pos = this.pos;
    for (let i = 0; i <= this.segments; i++) {
      const t = i / this.segments;
      const p = points[i];
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(this.segments, i + 1)];
      const tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const dx = tx / tl, dy = ty / tl, dz = tz / tl;
      // 横向向量：X 轴去掉沿切线的分量
      const dot = dx;
      let sx = 1 - dx * dot, sy = -dy * dot, sz = -dz * dot;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      // 面法向 = 横向 × 切线
      const fx = sy * dz - sz * dy;
      const fy = sz * dx - sx * dz;
      const fz = sx * dy - sy * dx;
      const tw = twist(t);
      const ct = Math.cos(tw), st = Math.sin(tw);
      const ox = (sx * ct + fx * st) * width(t) * 0.5;
      const oy = (sy * ct + fy * st) * width(t) * 0.5;
      const oz = (sz * ct + fz * st) * width(t) * 0.5;
      const k = i * 6;
      pos[k] = p.x + ox; pos[k + 1] = p.y + oy; pos[k + 2] = p.z + oz;
      pos[k + 3] = p.x - ox; pos[k + 4] = p.y - oy; pos[k + 5] = p.z - oz;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}
