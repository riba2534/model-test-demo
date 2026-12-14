import * as T from 'three'
import {texture,shine} from './props.ts'
import {clamp} from './mission.ts'
export function seeded(seed=23){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
const fade=texture(128,128,c=>{
 const grad=c.createRadialGradient(64,64,0,64,64,64)
 grad.addColorStop(0,'white');grad.addColorStop(.52,'#ffffff82');grad.addColorStop(1,'#ffffff00')
 c.fillStyle=grad;c.fillRect(0,0,128,128)
})
export function groundShadow(parent:T.Object3D,w:number,d:number,y=.019){
 const sh=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({color:0x19212b,map:fade,opacity:.55,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}))
 sh.position.y=y;sh.rotation.x=-Math.PI/2;parent.add(sh)
 return sh
}
export function blizzard(scene:T.Scene,lite:boolean){
 const rand=seeded()
 const n=lite?1300:3800,verts=new Float32Array(n*3)
 for(let i=0;i<verts.length;i++)verts[i]=rand()
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(verts,3))
 const snow=new T.Points(geo,new T.ShaderMaterial({
  uniforms:{now:{value:0},density:{value:1}},transparent:true,depthWrite:false,
  vertexShader:`uniform float now,density;
   varying float alpha;
   void main(){
    vec3 p=position;
    float t=now*(.8+p.z*.35);
    vec3 b=vec3(33.,16.,37.);
    vec3 m=p*b+vec3(-1.32*t+sin(p.y*70.+t)*.24,-.84*t+.43*cos(p.x*63.+t),-.43*t);
    vec3 w=mod(m-cameraPosition+b*.5,b)-.5*b;
    vec4 mv=modelViewMatrix*vec4(cameraPosition+w,1.);
    gl_Position=projectionMatrix*mv;
    float z=-mv.z;
    gl_PointSize=clamp((14.+p.y*18.)*density/max(z,.05),1.,9.);
    alpha=(.32+.55*p.x)*smoothstep(.45,2.,z)*(1.-smoothstep(9.,17.,length(w)));
   }`,
  fragmentShader:`varying float alpha;
   void main(){
    vec2 v=gl_PointCoord-.5;
    v=mat2(.72,.694,-.694,.72)*v;
    float f=1.-smoothstep(.05,.48,length(v*vec2(1.52,.88)));
    gl_FragColor=vec4(.94,.985,1.,alpha*f);
   }`
 }))
 snow.frustumCulled=false;scene.add(snow)
 const t=texture(96,196,c=>{
  c.shadowBlur=5;c.shadowColor='#ffffff8a';c.fillStyle='#ffffffa6'
  c.beginPath();c.roundRect(9,4,78,120,35);c.fill()
  c.beginPath();c.roundRect(13,129,70,61,20);c.fill()
  c.fillStyle='#ffffffcf'
  for(let i=0;i<9;i++){
   c.beginPath();c.moveTo(15,22+i*18);c.lineTo(48,32+i*18);c.lineTo(81,22+i*18);c.lineWidth=6;c.strokeStyle='white';c.stroke()
  }
 })
 const prints=new T.InstancedMesh(new T.PlaneGeometry(.153,.307).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:t,color:0x486074,opacity:.42,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),180)
 const tmp=new T.Object3D()
 let idx=0
 prints.count=0;prints.frustumCulled=false;scene.add(prints)
 return {step:(x:number,y:number,z:number,ang:number)=>{
   const side=idx%2?.109:-.109
   tmp.position.set(x+Math.cos(ang)*side,y+.026,z-Math.sin(ang)*side)
   tmp.rotation.y=ang+side;tmp.updateMatrix()
   prints.setMatrixAt(idx++%180,tmp.matrix)
   prints.count=Math.min(180,idx)
   prints.instanceMatrix.needsUpdate=true
 },tick:(time:number,ratio:number)=>{snow.material.uniforms.now.value=time;snow.material.uniforms.density.value=ratio},reset:()=>{idx=prints.count=0}}
}
export function plasma(scene:T.Scene){
 const group=new T.Group();group.position.set(5,.9,-11.5);scene.add(group)
 const light=new T.PointLight(0xff6623,0,18,1.7)
 light.position.y=1.03;group.add(light)
 const sprite=shine(group,0,.46,0,0xff913d,4.8)
 const rand=seeded(222)
 const n=920,geom=new T.BufferGeometry()
 const points=new Float32Array(n*3)
 for(let j=0;j<n*3;j++)points[j]=rand()
 geom.setAttribute('position',new T.BufferAttribute(points,3))
 const m=new T.ShaderMaterial({
   uniforms:{t:{value:0},v:{value:0},ratio:{value:1}},
   blending:T.AdditiveBlending,transparent:true,depthWrite:false,
   vertexShader:`uniform float t,v,ratio;
   varying vec4 heat;
   void main(){
    vec3 p=position;
    float f=fract(p.y+t*mix(.49,1.5,p.z));
    float spark=step(.48,p.x);
    vec3 pos=vec3((p.x-.5)*1.38,0.,(p.z-.5)*.75);
    pos.x+=.68-spark*.67;
    pos.y+=f*(1.5+spark*2.9)*(.42+p.z)*v;
    pos.x+=sin(p.z*26.+f*7.)*.16*f-spark*f*f*.92;
    pos.z+=cos(p.y*53.)*f*.46;
    vec4 mv=modelViewMatrix*vec4(pos,1.);
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp(ratio*mix(320.*(1.-f),15.,spark)*(.55+p.z)/max(.5,-mv.z),.2,164.);
    heat=vec4(1.,mix(.23,.85,1.-f),mix(.06,.3,1.-f),mix(.22,.93,spark)*(1.-f)*v);
   }`,
   fragmentShader:`varying vec4 heat;void main(){float a=1.-smoothstep(.01,.47,length(gl_PointCoord-.5));gl_FragColor=heat*vec4(1.,1.,1.,a*a);}`
 })
 const fire=new T.Points(geom,m);fire.frustumCulled=false;group.add(fire)
 const smoke=Array.from({length:22},(_,i)=>{
   const s=new T.Sprite(new T.SpriteMaterial({map:fade,transparent:true,depthWrite:false,color:i%3?0x423934:0x8c827c}))
   group.add(s);return s
 })
 return (t:number,ratio:number)=>{
   group.visible=t>=0
   if(t<0)return
   const value=Math.max(.22,Math.min(1,t*2,1.4-t*.11))
   m.uniforms.v.value=value;m.uniforms.t.value=t;m.uniforms.ratio.value=ratio
   sprite.material.opacity=value*.72
   light.intensity=(48+11*Math.sin(t*25)+7*Math.sin(t*53))*value
   for(let i=0;i<smoke.length;i++){
    const p=(i/22+t*.27)%1
    smoke[i].position.set(-2.3*p+Math.sin(3*i+p*8)*.49,.73+5*p,Math.sin(43*i)*p)
    smoke[i].scale.setScalar(1.4+p*2.97)
    smoke[i].material.opacity=clamp(t-p*3.3,0,1)*Math.sin(p*Math.PI)*.46*value
   }
 }
}
// A self-contained view from orbit. The cloud field, polar glow and transmission
// sphere all come from the same analytic ray direction, independent of the film.
export function orbit(){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2)
 const material=new T.ShaderMaterial({
 uniforms:{time:{value:0},aspect:{value:1}},depthTest:false,depthWrite:false,
 vertexShader:`varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}`,
 fragmentShader:`varying vec2 p;uniform float time,aspect;
 float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 float clouds(vec2 p){float a=.54,n=0.;for(int i=0;i<6;i++){n+=a*noise(p);a*=.52;p=mat2(1.53,1.33,-1.33,1.53)*p+3.14;}return n;}
 void main(){
  vec2 uv=vec2(p.x*aspect,p.y);float t=time;
  float k=smoothstep(0.,6.,t);
  vec3 light=normalize(vec3(-.83,.54,-.4));
  vec3 bg=vec3(.006,.014,.023)+vec3(.034,.06,.08)*pow(clouds(uv*2.+t*.02),2.);
  vec2 sky=uv*440.;float s=hash(floor(sky*.49));
  bg+=smoothstep(.993,1.,s)*(.45+.35*sin(s*256.+t))*(1.-smoothstep(.0,.36,length(fract(sky*.49)-.5)));
  float radius=mix(2.4,.54,k);
  vec2 center=mix(vec2(.65,-2.45),vec2(.03,.01),k);
  vec2 q=(uv-center)/radius;
  float r=length(q);vec3 col=bg;
  vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
  vec2 w=vec2(atan(n.x,n.z),asin(clamp(n.y,-1.,1.)))+vec2(t*.035,.2);
  vec3 ice=vec3(.66,.79,.91);
  float v=clouds(w*6.);
  vec3 earth=mix(vec3(.024,.16,.26),vec3(.29,.32,.25),smoothstep(.5,.56,v));
  earth=mix(earth,ice,smoothstep(.4,.72,clouds(w*13.+v*4.+9.)));
  float d=dot(n,light);
  earth*=.085+max(0.,d)*1.6;
  earth+=vec3(.18,.62,.99)*pow(1.-n.z,3.)*smoothstep(-.16,.75,d);
  float edge=abs(r-1.);
  float g=smoothstep(2.9,5.85,t);
  vec2 cell=w*68.;
  float nodes=1.-smoothstep(.02,.16,length(fract(cell)-.5));
  float data=nodes*hash(floor(cell)+floor(t*5.));
  vec3 core=vec3(.37,.84,1.)*(.18+.29*cos(59.*r+clouds(w*8.)*3.+t)+data+v*v+.76*pow(1.-n.z,1.8));
  col=mix(col,mix(earth,core,g),1.-smoothstep(.998,1.001,r));
  col+=mix(vec3(.25,.63,1.)*max(.0,d),vec3(.41,.8,1.),g)*(.7*exp(-edge*84.)+.41*exp(-edge*12.));
  vec2 l=uv-center-light.xy*radius*1.1;
  col+=vec3(1.,.84,.69)*(.056/max(.008,length(l))+.018/max(.004,abs(l.y)+abs(l.x)*.082))*(1.-g);
  col+=vec3(.15,.48,.71)*g*exp(-edge*2.)*smoothstep(.99,1.,r)*noise(vec2(atan(q.y,q.x)*129.,t*.43));
  gl_FragColor=vec4(col,1.);
 }`
 })
 scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material))
 return (renderer:T.WebGLRenderer,t:number,aspect:number)=>{
  material.uniforms.time.value=t;material.uniforms.aspect.value=aspect;renderer.render(scene,camera)
 }
}
