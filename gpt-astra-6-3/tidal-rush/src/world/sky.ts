import {
  ClampToEdgeWrapping, Color, DirectionalLight, FogExp2, HemisphereLight, Mesh, PlaneGeometry,
  ShaderMaterial, SphereGeometry, BackSide, MeshBasicMaterial,
} from 'three'
import type { Scene } from 'three'
import type { Theme } from '../types'
import { paint, randomSequence, TAU } from './mesh'

const colors = {
  bay: {
    sky:['#d8fbff','#82edff','#209bff','#0052ce','#092c8c'],
    clouds:['#89c9fc','#c5efff','#fffefe'], fog:0xb6ebff,
    top:0xfff4d9, low:0x1597cf, key:0xfff1cc, ambient:0xecf8ff, ocean:0x00abc4,
  },
  sunset: {
    sky:['#ffe197','#ff9572','#d44d7e','#6b3992','#1d165c'],
    clouds:['#e67179','#ffb272','#fff4ad'], fog:0xffbe95,
    top:0xffbb53, low:0x813a80, key:0xffbb6e, ambient:0xffd6d8, ocean:0xa65a88,
  },
  night: {
    sky:['#bf72ef','#633fbd','#1c267d','#0c0c41','#030621'],
    clouds:['#552e9b','#8043ba','#c46ce7'], fog:0x553099,
    top:0x497bff, low:0x8b41bc, key:0xaacaff, ambient:0xaccdff, ocean:0x12184d,
  },
}

export function createSky(scene:Scene, theme:Theme) {
  const {sky,clouds,key,ambient,low,fog,ocean,top}=colors[theme]
  const rnd=randomSequence(323)
  const night=theme==='night', sunset=theme==='sunset'
  scene.background=new Color(fog)
  scene.fog=new FogExp2(fog, night ? .0027 : .0024)
  const light=new DirectionalLight(key,night?1.65:2.06)
  light.position.set(160,220,-240)
  scene.add(light,new HemisphereLight(ambient,night?0xe588ff:0xb8c7f1,night?1.75:1.88))

  // An equirectangular sky, drawn once. Each cloud mass has an independently
  // lit edge and a blue or purple shaded belly, like a painted background.
  const map=paint(4096,1024,g=>{
    const gradient=g.createLinearGradient(0,1024,0,0)
    sky.forEach((c,i)=>gradient.addColorStop([0,.08,.25,.6,1][i],c))
    g.fillStyle=gradient
    g.fillRect(0,0,4096,1024)
    if(night) for(let i=0;i<2600;i++) {
      const x=rnd()*4096,y=rnd()*990,r=.4+rnd()**7*2
      g.fillStyle='white'
      g.globalAlpha=.25+.68*rnd()
      g.fillRect(x-r/2,y-r/2,r,r)
      if(r>2) {
        g.fillRect(x-4,y-.4,8,.8)
        g.fillRect(x-.4,y-4,.8,8)
      }
    }
    const orbX=1360, orbY=sunset?927:814
    const radius=night?36:sunset?67:29
    const glow=g.createRadialGradient(orbX,orbY,radius*.67,orbX,orbY,night?160:330)
    glow.addColorStop(0,night?'#a6ceff':'#fffec4')
    glow.addColorStop(.35,night?'#89c4ff47':'#ffe6997d')
    glow.addColorStop(1,'#fff3bb00')
    g.globalAlpha=1
    g.fillStyle=glow
    g.fillRect(0,0,4096,1024)
    g.fillStyle=night?'#e9fbff':'#fffddd'
    g.beginPath()
    g.arc(orbX,orbY,radius,0,TAU)
    g.fill()
    function puff(x:number,y:number,rx:number,ry:number,color:string) {
      for(const dx of [0,4096,-4096]) {
        if(x+dx+rx<0 || x+dx-rx>4096) continue
        g.fillStyle=color
        g.beginPath()
        g.ellipse(x+dx,y,rx,ry,0,0,TAU)
        g.fill()
      }
    }
    for(let i=0;i<44;i++) {
      const cx=rnd()*4096, cy=985-rnd()*rnd()*300
      const scale=(night ? .5 : 1)*(.35+rnd())
      if(Math.abs(cx-orbX)<275) continue
      g.globalAlpha=night ? .36 : .75
      for(let j=0;j<7;j++)
        puff(cx+rnd()*310-155,cy+rnd()*22,45+rnd()*112,1+rnd()*6,clouds[1])
      if(i>22) continue
      const masses=Array.from({length:11},()=>{
        const d=rnd()*2-1
        return {x:cx+d*110*scale,y:cy-(1-d*d)*rnd()*88*scale,r:scale*(21+40*rnd())}
      })
      g.globalAlpha=night ? .5 : .96
      for(const {x,y,r} of masses) {
        puff(x,y,r*1.3,r,clouds[2])
        for(let k=0;k<8;k++) {
          const a=TAU*rnd()
          puff(x+1.17*r*Math.cos(a),y+.91*r*Math.sin(a),r*.35,r*.27,clouds[2])
        }
      }
      for(const {x,y,r} of masses) {
        puff(x-r*.2,y+r*.52,r*1.32,r*.86,clouds[1])
        puff(x-r*.33,y+r*.85,r,r*.5,clouds[0])
      }
      for(let k=0;k<16;k++) puff(cx+(rnd()-.5)*300*scale,cy+scale*rnd()*30,100*scale,5*scale,clouds[k%2])
    }
  })
  map.wrapT=ClampToEdgeWrapping
  const dome=new Mesh(new SphereGeometry(930,64,32,0,TAU,0,Math.PI/2),new MeshBasicMaterial({
    side:BackSide,fog:false,depthWrite:false,map,
  }))
  dome.frustumCulled=false
  dome.renderOrder=-100
  dome.onBeforeRender=(_r,_s,camera)=>{
    dome.position.copy(camera.position)
    dome.updateMatrixWorld()
  }
  scene.add(dome)

  const water=new ShaderMaterial({
    uniforms:{ deep:{value:new Color(ocean)}, shallow:{value:new Color(top)},
      haze:{value:new Color(fog)}, tint:{value:new Color(low)}, t:{value:0} },
    vertexShader:`
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      uniform float t;
      uniform vec3 deep,shallow,haze,tint;
      void main(){
        vec2 p=world.xz;
        float d=length(world-cameraPosition);
        float wave=sin(p.x*.4+sin(p.y*1.2+t)+p.y*1.82-t)
                  +sin(p.x*.61+sin(p.y*2.1-t*.75)-p.y*1.8+t*.65);
        float glare=pow(max(0.,dot(normalize(world-cameraPosition),normalize(vec3(.45,0.,-1.)))),9.);
        vec3 sea=mix(deep,tint,.25+.25*sin(.06*p.x+.04*p.y));
        float sparkle=smoothstep(1.84-glare*.6,2.-glare*.6,wave);
        float ripples=(.08*wave+sparkle*.77)*(1.-smoothstep(70.,235.,d));
        sea=mix(sea,shallow,ripples+.25*glare);
        gl_FragColor=vec4(mix(sea,haze,smoothstep(140.,800.,d)),1.);
        #include <colorspace_fragment>
      }`,
  })
  const sea=new Mesh(new PlaneGeometry(2450,2450),water)
  sea.rotation.x=-Math.PI/2
  scene.add(sea)
  return (t:number)=>{ water.uniforms.t.value=t }
}
