import {shaft,type Barrier} from './world.ts'
import {clamp,distance} from './mission.ts'
type Point={x:number,z:number}
// Half-metre navigation cells. Steer clear of solid corners and never cut
// diagonally across a blocked edge when simplifying the trail.
const w=177,h=167
const point=(n:number):Point=>({x:(n%w)*.5-43,z:Math.floor(n/w)*.5-56})
const cell=(p:Point)=>Math.round(clamp(p.z+56,0,83)*2)*w+Math.round(clamp(p.x+43,0,88)*2)
export function paths(barriers:Barrier[]){
 const blocked=new Uint8Array(w*h)
 for(let i=0;i<blocked.length;i++){
  const p=point(i)
  if(distance(p,shaft)<shaft.r+2.85)blocked[i]=1
 }
 for(const b of barriers){
   const mx=('r' in b?b.r:b.w/2)+.68,mz=('r' in b?b.r:b.d/2)+.68
   const start=cell({x:b.x-mx,z:b.z-mz}),end=cell({x:b.x+mx,z:b.z+mz})
   for(let j=start;j<=end;j+=w)for(let k=0;k<=end%w-start%w;k++){
     const p=point(j+k)
     if('r' in b?distance(p,b)<b.r+.63:Math.abs(p.x-b.x)<mx&&Math.abs(p.z-b.z)<mz)blocked[j+k]=1
   }
 }
 const visible=(a:Point,b:Point)=>{
  const n=Math.ceil(distance(a,b)*5)
  for(let i=1;i<=n;i++)if(blocked[cell({x:a.x+(b.x-a.x)*i/n,z:a.z+(b.z-a.z)*i/n})])return false
  return true
 }
 return (from:Point,dest:Point&{r:number})=>{
  const first=cell(from),visited=new Int32Array(w*h).fill(-1),queue=new Int32Array(w*h)
  visited[first]=first;queue[0]=first
  for(let i=0,count=1;i<count;i++){
    const cur=queue[i],p=point(cur)
    if(distance(p,dest)<dest.r-.51){
      const reverse:Point[]=[]
      for(let v=cur;v!==first;v=visited[v])reverse.push(point(v))
      const path:Point[]=[]
      while(reverse.length){
        const origin=path.at(-1)??from
        let j=0
        while(j<reverse.length-1&&!visible(origin,reverse[j]))j++
        path.push(reverse[j]);reverse.length=j
      }
      return path
    }
    for(const d of [-w,w,1,-1,-w-1,-w+1,w+1,w-1]){
      const next=cur+d
      if(next<0||next>=w*h||visited[next]!==-1||Math.abs(next%w-cur%w)>1)continue
      if(blocked[next]&&distance(point(next),from)>.71)continue
      if(Math.abs(d)>1&&Math.abs(d)!==w&&(blocked[cur+Math.sign(d)*w]||blocked[cur+d-Math.sign(d)*w]))continue
      visited[next]=cur;queue[count++]=next
    }
  }
  return []
 }
}
