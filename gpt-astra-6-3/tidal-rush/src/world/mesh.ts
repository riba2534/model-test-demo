import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace, Vector3 as V,
} from 'three'
import type { Scene, Texture } from 'three'
import type { Frame } from '../types'

export { V }
export const TAU = Math.PI * 2
export const up = new V(0,1,0)
const axis = new V(1,0,0)
export const point = (f:Frame, x:number, y=0, z=0) =>
  f.point.clone().addScaledVector(f.right,x).addScaledVector(up,y).addScaledVector(f.forward,z)
export const offset = (p:V, x=0, y=0, z=0) => new V(p.x+x,p.y+y,p.z+z)
export const radial = (p:V, r:number, t:number, h=0) => offset(p, r*Math.cos(t), h, r*Math.sin(t))

export function randomSequence(seed:number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function paint(w:number, h:number, fn:(g:CanvasRenderingContext2D)=>void) {
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  fn(c.getContext('2d')!)
  const tex=new CanvasTexture(c)
  tex.wrapS=tex.wrapT=RepeatWrapping
  tex.colorSpace=SRGBColorSpace
  tex.anisotropy=4
  return tex
}

// Static scenery is packed by material rather than a scene object per prop.
export class Batch {
  private pos:number[]=[]
  private rgb:number[]=[]
  private idx:number[]=[]
  private uv:number[]=[]
  private color=new Color()

  tri(a:V,b:V,c:V,tint:number) {
    const i=this.pos.length/3
    this.pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z)
    const {r,g,b:blue}=this.color.setHex(tint)
    for(let j=0;j<3;j++) this.rgb.push(r,g,blue)
    this.idx.push(i,i+1,i+2)
  }

  quad(a:V,b:V,c:V,d:V,tint:number,u0?:number,v0=0,u1=1,v1=1) {
    const i=this.pos.length/3
    this.pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z)
    const {r,g,b:blue}=this.color.setHex(tint)
    for(let j=0;j<4;j++) this.rgb.push(r,g,blue)
    this.idx.push(i,i+1,i+2,i,i+2,i+3)
    if(u0!==undefined) this.uv.push(u0,v0,u1,v0,u1,v1,u0,v1)
  }

  // Oriented rectangular extrusion along a segment.
  beam(a:V,b:V,w:number,h:number,tint:number,right?:V) {
    const d=b.clone().sub(a).normalize()
    const side=(right?.clone() ?? (Math.abs(d.y)>.999 ? axis.clone() : d.clone().cross(up).normalize()))
    const y=side.clone().cross(d).setLength(h/2)
    side.multiplyScalar(w/2)
    const corners = (p:V) => [
      p.clone().sub(side).sub(y), p.clone().add(side).sub(y),
      p.clone().add(side).add(y), p.clone().sub(side).add(y),
    ]
    const p=corners(a), q=corners(b)
    for(let i=0;i<4;i++) {
      const j=(i+1)%4
      this.quad(p[i],p[j],q[j],q[i],tint)
    }
    this.quad(p[3],p[2],p[1],p[0],tint)
    this.quad(q[0],q[1],q[2],q[3],tint)
  }

  box(p:V,w:number,h:number,l:number,tint:number,side?:V) {
    this.beam(offset(p,0,-h/2),offset(p,0,h/2),w,l,tint,side)
  }

  taper(p:V,r:number,r2:number,h:number,tint:number,n=8) {
    for(let i=0;i<n;i++) {
      const a=TAU*i/n,b=TAU*(i+1)/n
      const q=radial(p,r,a),s=radial(p,r,b),t=radial(p,r2,b,h)
      if(!r2) this.tri(q,s,t,tint)
      else this.quad(q,s,t,radial(p,r2,a,h),tint)
    }
  }

  disc(p:V,r:number,tint:number,n=8) {
    for(let i=0;i<n;i++) this.tri(p,radial(p,r,TAU*i/n),radial(p,r,TAU*(i+1)/n),tint)
  }

  build(scene:Scene,lit=false,map?:Texture,transparent=false) {
    if(!this.idx.length) return
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.pos,3))
    g.setAttribute('color',new Float32BufferAttribute(this.rgb,3))
    if(this.uv.length) g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setIndex(this.idx)
    if(lit) g.computeVertexNormals()
    const opts={vertexColors:true,side:DoubleSide,map:map??null,transparent,depthWrite:!transparent}
    const m=lit ? new MeshLambertMaterial(opts) : new MeshBasicMaterial(opts)
    m.forceSinglePass=true
    const mesh=new Mesh(g,m)
    scene.add(mesh)
    this.idx=[]; this.rgb=[]; this.pos=[]; this.uv=[]
    return mesh
  }
}
