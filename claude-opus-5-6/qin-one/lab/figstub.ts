/** 人物子项合入前的占位网格 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Uint8BufferAttribute } from 'three'
export function stub(): BufferGeometry {
  const parts: [BufferGeometry, number, number][] = [
    [new BoxGeometry(0.46, 0.95, 0.28).translate(0, 0.98, 0), 1, 3], [new BoxGeometry(0.42, 0.55, 0.3).translate(0, 0.27, 0), 0, 2], [new BoxGeometry(0.2, 0.3, 0.2).translate(0, 1.63, 0), 2, 0],
    [new BoxGeometry(0.02, 0.9, 0.02).translate(-0.34, 0.9, 0.1), 11, 7], [new BoxGeometry(0.5, 0.38, 0.01).translate(-0.34 + 0.25, 1.2, 0.1), 11, 8],
    [new BoxGeometry(0.02, 0.9, 0.02).translate(0.34, 0.9, 0.1), 12, 7], [new BoxGeometry(0.5, 0.38, 0.01).translate(0.34 - 0.25, 1.2, 0.1), 12, 9],
  ]
  const p: number[] = [], n: number[] = [], r: number[] = [], a: number[] = [], ix: number[] = []
  for (const [g, b, m] of parts) { const o = p.length / 3; const gp = g.attributes.position!, gn = g.attributes.normal!; for (let i = 0; i < gp.count; i++) { p.push(gp.getX(i), gp.getY(i), gp.getZ(i)); n.push(gn.getX(i), gn.getY(i), gn.getZ(i)); r.push(b, b, 0, m); a.push(1, 0, 0, 0) } for (const i of g.index!.array) ix.push(o + i) }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3))
  const rig = new Uint8BufferAttribute(r, 4); rig.gpuType = 1013; g.setAttribute('aRig', rig)
  g.setAttribute('aPaint', new BufferAttribute(new Uint8Array(a.map(v => v * 255)), 4, true)); g.setIndex(ix)
  return g
}
export const POSE = `struct Pose { float raiseR, raiseL, swayR, swayL, walk, stride, headYaw, headPitch, lean, breathe, kneel, wind, seed; };
void poseFigure(inout vec3 p, inout vec3 n, uvec4 rig, vec4 paint, Pose q){ if(rig.x==11u) p.y+=q.raiseR*1.15; if(rig.x==12u) p.y+=q.raiseL*1.15; }`
export const SURF = `struct FigureTint { vec3 robe; vec3 armor; vec3 cord; vec3 trouser; vec3 flagR; vec3 flagL; float skin; float wear; };
void figureSurface(int mat, vec3 rest, vec3 restN, vec4 paint, FigureTint t, float detail, inout Surf s){ s.albedo=mat==8?t.flagR:mat==9?t.flagL:mat==3?t.armor:mat==0?vec3(.4,.24,.16):t.robe; s.rough=.7; if(mat==8||mat==9) s.trans=.6; }`
