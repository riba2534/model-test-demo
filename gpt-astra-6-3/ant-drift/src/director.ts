import type { PerspectiveCamera } from 'three'
import { chapters, DURATION, floorY, smooth, type Frame } from './film.ts'

type Pose = [azimuth:number, distance:number, elevation:number, targetX:number, targetY:number, fov:number, targetZ?:number]
type Shot = [start:number, from:Pose, to:Pose, aperture?:number, roll?:number]
// Azimuth is measured clockwise from the +Z axis. Targets travel with the colony.
export const shots: Shot[] = [
  [0, [4,6.35,3,-.09,.95,32], [10,5.44,1,.22,.91,30], .16],
  [11, [55,3.1,4,1.19,.82,29], [31,2.68,11,1.12,.81,27], .9],
  [19, [-34,3.3,-1,-.12,.40,25], [-9,3.42,1,.32,.48,27], .75],
  [26, [19,6.6,60,.15,.72,39], [5,8,27,.6,.76,38], .42],
  [34, [74,4.8,5,.6,.79,30], [105,4.3,7,.87,.83,32], .69],
  [42, [7,6.7,1,.35,.82,34], [-13,10,2,1.1,.85,38], .08],
  [52, [-40,7,16,1,.6,36], [-7,6.3,3,.65,.77,31], .32],
  [64, [34,2.4,-3,1.44,.67,27], [3,2.68,2,1.27,.75,27], 1.1],
  [72, [-21,7,6,-.6,.55,35], [19,7.3,14,.4,.59,33], .35],
  [84, [65,5.5,28,.4,.77,33], [51,4.3,36,.78,.72,31], .57],
  [93, [-4,3.1,2,.66,.93,30], [-22,3.4,5,.37,.99,29], .84],
  [101, [-57,8,4,1,.99,36], [-36,10,16,1.4,.7,35], .28],
  [110, [38,9.5,12,-1.2,.58,36,-.58], [19,8.2,6,-.65,.72,32,-.45], .21],
  [122, [-8,5.4,6,-1.35,.57,31,1.25], [-32,4.9,9,-.65,.62,30,.75], .58],
  [131, [14,9.9,74,-1.4,.2,36], [-15,12,53,-1.5,.1,38], .17],
  [142, [64,6.2,2,.18,.6,32], [87,6.15,6,.52,.72,32], .45],
  [150, [9,4.6,5,.38,.84,26], [25,3.65,7,.68,.9,25], .68],
  [158, [-14,9,7,-.4,.6,37], [2,11.7,2,.72,1.05,41], .12],
  [170, [4,6.7,5,-.24,.7,33], [17,5.4,1,.53,.79,32], .37,-.045],
  [180, [43,2.8,4,1.17,.84,31], [63,3.45,6,.99,.83,27], .73,.042],
  [188, [-48,4.4,0,-.63,.46,26], [-28,4.9,3,.25,.47,29], .66,-.04],
  [195, [12,9.1,42,-.7,.33,39], [34,8.2,15,-.25,.53,36], .17,.06],
  [205, [6,3.35,2,.4,.89,28], [-12,2.65,1,.69,.98,26], .73,-.03],
  [212, [91,4.69,10,.86,.73,30], [68,4.35,3,.94,.79,28], .52],
  [221, [31,4.5,3,.65,.9,29], [8,6.1,-1,.5,1.1,35], .27],
  [232, [-8,8,1,.7,1.08,42], [8,10.3,-2,.4,1.76,45], .07],
  [245, [-44,6.7,2,-.68,.62,29], [-8,6,5,-.42,.65,31], .4],
  [255, [26,3,11,.89,.94,25], [9,2.4,4,.96,.94,24], .94],
  [263, [9,9.4,22,-1.2,.55,33], [-9,8.5,6,-.69,.82,36], .18],
  [275, [53,5.1,1,.26,.77,29], [30,4.6,3,.45,.83,30], .52],
  [283, [-11,8.4,0,.56,1.18,39], [0,9,1,.94,1.08,38], .12],
  [295, [-58,8.2,13,1,.51,36], [-31,7.3,4,1.7,.7,36], .33],
  [306, [25,6.6,9,.4,.72,30], [0,6,3,.55,.74,33], .36],
  [316, [14,4.5,2,1,.82,30], [36,4.25,3,1.14,.74,29], .58],
  [325, [-20,8.5,21,-.31,.58,37], [1,7,8,.4,.6,34], .27],
  [336, [31,3.3,4,1.23,.6,31], [12,2.86,6,1.48,.35,29], .87],
  [345, [17,4.6,3,.74,.63,32], [2,8.2,3,.38,1.05,36], .28],
]
export function travel(t:number) {
  // Cubic ease of velocity at the storm's eye and at the nest.
  const ramp=(a:number,b:number)=>{
    const u=Math.min(1,Math.max(0,(t-a)/(b-a)))
    return (b-a)*(u**3-.5*u**4)+Math.max(t-b,0)
  }
  return .5*(t-ramp(331,335))+.20*(ramp(165,179)-ramp(194,204))-.34*(ramp(204,209)-ramp(216,230))
}
export function direct(t:number,camera:PerspectiveCamera): Frame & { aperture:number, focus:number, shot:number } {
  const chapter=chapters.findLastIndex(c=>t>=c[0])
  const start=chapters[chapter][0], end=chapters[chapter+1]?.[0]??DURATION
  const progress=(t-start)/(end-start)
  const storm=smooth(156,189,t)*(1-smooth(217,232,t))
  const dawn=smooth(282,342,t)
  const shot=shots.findLastIndex(s=>t>=s[0])
  const [at,a,b,aperture=.4,roll=0]=shots[shot]
  const u=(t-at)/((shots[shot+1]?.[0]??DURATION)-at)
  function lerp(i:number) {return (a[i]??0)+((b[i]??0)-(a[i]??0))*(u*.56+.44*u*u*(3-2*u))}
  const x=travel(t), speed=(travel(t+.001)-travel(t-.001))*500
  const base=floorY(x,0)
  const yaw=(lerp(0)+Math.sin(.47*t)*.18)*Math.PI/180
  const pitch=(lerp(2)+Math.sin(.82*t)*.16)*Math.PI/180
  const tx=x+lerp(3), ty=base+lerp(4)+.012*Math.sin(1.5*t), tz=lerp(6)
  const dist=lerp(1), flat=Math.cos(pitch)*dist
  const cx=tx+Math.sin(yaw)*flat,cz=tz+Math.cos(yaw)*flat
  const cy=Math.max(ty+dist*Math.sin(pitch),floorY(cx,Math.max(-3,Math.min(cz,3)))+.33)
  camera.position.set(cx,cy,cz)
  camera.lookAt(tx+.011*storm*Math.sin(t*16),ty+storm*.019*Math.cos(t*12.7),tz)
  camera.rotateZ(roll+.002*Math.sin(t*.64)+storm*.006*Math.cos(t*3.8))
  camera.fov=lerp(5)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return { t,x,speed,chapter,progress,storm,dawn,camera,aperture,focus:dist,shot }
}
