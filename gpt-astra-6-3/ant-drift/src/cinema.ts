import * as T from 'three'
import { createSky } from './sky.ts'
import { createAnt,createCaravan } from './ant.ts'
import { createRidge,surface } from './ridge.ts'
import { studio,lighting,motes,sprout } from './atmosphere.ts'
import { flight,squalls } from './wind.ts'
import { optics } from './optics.ts'
import { direct } from './director.ts'
import { FPS, FRAMES, smooth, type Layer } from './film.ts'

const company:Layer=(scene,low)=>{
  const count=low?21:39
  const move=createCaravan(scene,count,surface)
  return ({t,x})=>{
    const join=smooth(91,124,t)
    const settle=smooth(316,336,t)
    for (let i=0;i<count;i++) {
      const rank=Math.floor(i/3), line=i%3
      const scale=[.49,.41,.38][line]+.048*Math.sin(4.73*i)
      const phase=.55*t+2.53*i
      const lag=rank*2.78+[1.16,2.85,3.45][line]+.28*Math.sin(i*7.62)+.4*settle
      const theta=.115*Math.cos(phase)
      const px=x-lag+.167*Math.sin(phase)-15*(1-join)+.26*settle*rank
      const z=[-1.67,1.72,.01][line]+.16*Math.sin(phase+i*.3)+.14*Math.sin(i*2.82)
      move(i,px,z,join>0?scale:0,theta,Math.min(335,t))
    }
  }
}
export function createCinema(canvas:HTMLCanvasElement,low=false,master=false){
  const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance',
    preserveDrawingBuffer:master})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.05
  renderer.shadowMap.enabled=!low
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(31,1920/1012,.025,450)
  studio(renderer,scene)
  const output=optics(renderer,low,master)
  const layers=[createSky,lighting,createRidge,createAnt,company,motes,flight,squalls,sprout].map(fn=>fn(scene,low))
  function resize(w:number,h:number){
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    output.resize(w,h)
  }
  function draw(index:number){
    const frame=direct(Math.max(0,Math.min(FRAMES-1,Math.floor(index)))/FPS,camera)
    for (const update of layers) update(frame)
    output.draw(scene,camera,frame.focus,frame.aperture,frame.t)
  }
  return {resize,draw}
}
