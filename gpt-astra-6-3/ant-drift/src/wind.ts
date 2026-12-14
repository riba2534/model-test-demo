import * as T from 'three'
import { floorY,smooth, type Layer } from './film.ts'

// A flight of silver seed-carriers rises out of the pass. Wing axes are
// authored in local space, so all three banks of flight survive scrubbing.
export const flight:Layer=(scene,low)=>{
  const count=low?32:64
  const light=new T.MeshBasicMaterial({color:new T.Color(2.58,1.02,.21)})
  const hearts=new T.InstancedMesh(new T.SphereGeometry(1,10,8).scale(.063,.027,.025),light,count)
  const g=new T.PlaneGeometry(1,1,8,12)
  const p=g.getAttribute('position')
  const tint=new T.Float32BufferAttribute(new Float32Array(p.count*3),3)
  for(let i=0;i<p.count;i++){
    const v=p.getY(i)+.5,u=p.getX(i),e=Math.sin(Math.PI*v)
    p.setXYZ(i,e*.105*u-.091*v*v,.018*e-.015*v*u,v*.204)
    const color=new T.Color(.76,.95,1.3).multiplyScalar(.4+u*u*3+v*.3)
    tint.setXYZ(i,color.r,color.g,color.b)
  }
  g.setAttribute('color',tint)
  const wings=new T.InstancedMesh(g,new T.MeshBasicMaterial({
    transparent:true,side:T.DoubleSide,opacity:.63,vertexColors:true,
    depthWrite:false,blending:T.AdditiveBlending
  }),count*2)
  const group=new T.Group()
  for(const mesh of [hearts,wings]){mesh.frustumCulled=false;group.add(mesh)}
  scene.add(group)
  const o=new T.Object3D(),m=new T.Matrix4()
  return ({x,t})=>{
    const wave=t<100?[36,61]:t<180?[92,116]:t<322?[221,271]:[345,366]
    const u=(t-wave[0])/(wave[1]-wave[0])
    group.visible=u>0&&u<1
    if(!group.visible)return
    const birth=t>345
    const amp=smooth(0,.17,u)*(1-smooth(.74,1,u))
    for(let i=0;i<count;i++){
      const row=i%3,ph=i*32.143,flutter=Math.cos(ph+t*20.11)
      const n=Math.sin(i*17.5),depth=Math.cos(i*12.1),age=smooth(0,.55,u)
      const a=birth?.38*age:1
      const dx=(u-.5)*32-row*2.9+n*3.9+i*.089
      const dy=2.6+Math.sin(.76*dx+row*.9)*.44+Math.sin(ph+t*1.23)*.17+depth*.25+row*.45
      o.position.set(x+(birth?1.67+age*(dx+4.65):dx),
        floorY(x,0)+(birth?.5+age*dy:dy),a*(-4.8+depth*3.5+n*.42-row*1.3))
      o.rotation.set(Math.sin(t+ph)*.46,.14*Math.sin(t+ph),.34*Math.cos(.76*dx+row*.9))
      o.scale.setScalar((.88+.36*depth)*amp*(birth?.68:1))
      o.updateMatrix()
      hearts.setMatrixAt(i,o.matrix)
      for (const side of [1,-1]) {
        m.makeRotationX(side*(.15+flutter*.93)+(side<0?Math.PI:0))
        wings.setMatrixAt(i*2+(side<0?1:0),m.premultiply(o.matrix))
      }
    }
    hearts.instanceMatrix.needsUpdate=wings.instanceMatrix.needsUpdate=true
  }
}

export const squalls:Layer=(scene,low)=>{
  const patches=new T.Group()
  const material=new T.MeshBasicMaterial({color:new T.Color(1.5,2.2,3.4),transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,fog:false})
  let seed=435998
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const stroke=(p:T.Vector3,dx:number,len:number,r:number)=>{
    const pts=[p]
    for(let j=1;j<=len;j++){
      const a=pts[j-1]
      pts.push(new T.Vector3(a.x+dx+(rnd()-.5)*.42,a.y+.18,a.z+(rnd()-.5)*.19))
    }
    patches.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),len*2,r,4),material))
    return pts
  }
  const curve=stroke(new T.Vector3(0,0,0),.014,48,.014)
  for(let i=0;i<5;i++){
    const a=curve[5+i*6]
    stroke(a,rnd()>.5?.14:-.16,12,.005)
  }
  scene.add(patches)
  const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({color:0xa5c7da,roughness:.36,metalness:.25}),low?92:250)
  chips.frustumCulled=false
  scene.add(chips)
  const obj=new T.Object3D()
  return ({t,x,storm})=>{
    const burst=[172,183.5,194.3,204.5,213].find(start=>t>=start&&t<start+.42)
    patches.visible=!!burst
    if(burst){
      patches.position.set(x-3+Math.sin(burst)*1.5,-.2,-8)
      patches.rotation.y=burst
      material.opacity=Math.exp(-7*(t-burst))*(.8+.4*Math.cos(52*(t-burst)))
    }
    chips.visible=storm>.001
    if(!chips.visible)return
    for(let i=0;i<chips.count;i++){
      const v=.5+.5*Math.sin(i*746.2)
      const u=(i*3.231+t*.38*(.75+.42*v))%1
      const z=4.56*Math.sin(i*32.77)
      const px=x+8-16*u
      const h=Math.abs(Math.sin(i-t*2))*v*2.2
      obj.position.set(px,floorY(px,z)+.13+h,z)
      obj.scale.set(.014,.021,.052).multiplyScalar(storm*(.4+v)*Math.sin(Math.PI*u))
      obj.rotation.set(t*4+i,t*6+i*13,i*3)
      obj.updateMatrix()
      chips.setMatrixAt(i,obj.matrix)
    }
    chips.instanceMatrix.needsUpdate=true
  }
}
