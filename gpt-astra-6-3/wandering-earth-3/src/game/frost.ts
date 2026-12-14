import * as T from 'three'
import {shaft, sunDir, type BuildLandscape} from './world.ts'

const tau = 2 * Math.PI
const sun = new T.Vector3(...sunDir).normalize()
const clamp = (v:number) => Math.max(0, Math.min(1,v))
function ease(t:number) { return t*t*(3-2*t) }
function ramp(a:number,b:number,v:number) { return ease(clamp((v-a)/(b-a))) }
function random(seed:number) {
  return () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296)
}
const rand = random(3719)
const lattice = Float32Array.from({length:65536}, () => rand()*2-1)

function noise(x:number,y:number,mask=255) {
  const i=Math.floor(x),j=Math.floor(y),f=ease(x-i),g=ease(y-j)
  const a=i&mask,b=(i+1)&mask,c=(j&mask)<<8,d=((j+1)&mask)<<8
  return (lattice[c+a]*(1-f)+lattice[c+b]*f)*(1-g)+(lattice[d+a]*(1-f)+lattice[d+b]*f)*g
}

// Two independent, seamless octave sums and the gradient of the first.
// The same small field feeds cloud density, shale, ice, and snow normals.
function weatherMap() {
  const n=512, last=n-1, pixels=new Uint8Array(n*n*4)
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const k=(i+j*n)*4
    let a=0,b=0,w=.55
    for (let cells=4;cells<=256;cells*=2) {
      const x=i*cells/n,y=j*cells/n
      a+=w*noise(x+3.3,y+1.73,cells-1)
      b+=w*noise(y-1.91,x+6.1,cells-1)
      w*=.56
    }
    pixels[k]=255*clamp(.5+.56*a)
    pixels[k+1]=255*clamp(.5+.56*b)
  }
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const k=(i+j*n)*4
    const x=pixels[4*(j*n+((i+1)&last))]-pixels[4*(j*n+((i-1)&last))]
    const z=pixels[4*(((j+1)&last)*n+i)]-pixels[4*(((j-1)&last)*n+i)]
    pixels[k+2]=255*clamp(.5+x/76)
    pixels[k+3]=255*clamp(.5+z/76)
  }
  const map=new T.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

const finish=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

function sky(map:T.Texture, clock:T.IUniform<number>) {
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{field:{value:map},solar:{value:sun},clock},
    vertexShader:`
      varying vec3 bearing;
      void main() {
        bearing=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }
    `,
    fragmentShader:`
      varying vec3 bearing;
      uniform sampler2D field;
      uniform vec3 solar;
      uniform float clock;
      vec2 vapour(vec2 uv) {return texture2D(field,uv).rg-.5;}
      void main() {
        vec3 d=normalize(bearing);
        float e=max(.0,d.y), delta=length(d-solar);
        float horizon=1.-smoothstep(.0,.48,e);
        vec2 wind=vec2(.0019,-.00043)*clock;
        vec2 p=d.xz*(.39/(e+.105));
        vec2 a=vapour(p*.57+wind*.46);
        vec2 b=vapour(p*1.59+wind+a*.47);
        vec2 q=p+a*.28+b*.075+wind;
        vec2 c=vapour(q*3.7), f=vapour(q*11.);
        float cloud=.8*a.x+.54*b.y+.26*c.x+.12*f.y+.052*vapour(q*35.).x;
        float broad=vapour(p*.31+wind*.26).y;
        float gap=exp(-16.*delta*delta);
        float density=cloud+.19+.48*broad-.24*gap;
        float cover=smoothstep(-.17,.16,density);
        float glow=exp(-6.*delta);
        float diffuse=exp(-2.25*delta);
        float lining=exp(-abs(density)*12.)*diffuse;
        vec3 haze=vec3(.43,.55,.65)+diffuse*vec3(.47,.36,.22);
        vec3 clear=mix(vec3(.017,.058,.11),haze,pow(horizon,1.55));
        clear+=diffuse*vec3(.35,.29,.21);
        vec3 deck=mix(vec3(.023,.043,.079),vec3(.285,.369,.46),
                      clamp(.83-1.38*density+.14*b.y+.32*f.x,.0,1.));
        deck+=.09*c.x+.04*f.y;
        deck+=horizon*.10+vec3(.49,.40,.32)*(lining+glow*.56);
        vec3 color=mix(clear,deck,cover);

        // A thin auroral curtain high above the moving cloud deck.
        float az=atan(d.x,-d.z);
        float curtain=.31+.108*sin(3.3*az+.032*clock)+.053*cos(6.6*az-.015*clock);
        float fold=vapour(vec2(az*.75,.012*clock)).y;
        float rays=vapour(vec2(az*12.,.04*clock)).x;
        float v=e-curtain-.066*fold;
        float veil=exp(-abs(v)*13.)*smoothstep(-.048,.006,v)*(.86+fold+rays*.64);
        color+=mix(vec3(.022,.30,.216),vec3(.105,.045,.17),smoothstep(.025,.15,v))
               *veil*max(.0,d.x*.5-d.z*.85)*(1.-.91*cover);
        color=mix(color,haze,.92*(1.-smoothstep(.0,.2,e)));

        // Direct light breaks through in front of an upper layer of cirrus.
        vec2 cirrus=vec2(p.x+.17*p.y,p.y)*vec2(.66,1.9)-wind;
        float wisp=vapour(cirrus).x+.37*vapour(cirrus*4.1).y+.19*vapour(cirrus*9.).x;
        color*=1.-.27*smoothstep(-.14,.29,wisp)*(1.-horizon);
        vec3 raysOut=normalize(d-solar+vec3(.00001));
        vec2 rayUV=vec2(raysOut.x-.58*raysOut.z,raysOut.y);
        float shafts=vapour(rayUV*.74+wind).y+.43*vapour(rayUV*2.1+wind).x;
        color+=vec3(1.,.823,.66)*(.44+shafts)*diffuse*.27*smoothstep(.0,.096,solar.y-e);
        float sunDisc=1.-smoothstep(.009,.014,delta);
        float ring=exp(-650.*delta*delta);
        float beam=exp(-32.*delta)*3.+glow*.75+ring*.45+sunDisc*5.;
        color+=vec3(1.,.802,.566)*(beam*(1.-.79*cover)+.09*diffuse)*(1.-.47*max(.0,wisp));
        gl_FragColor=vec4(max(color,.0),1.);
        ${finish}
      }
    `,
  })
  const mesh=new T.Mesh(new T.SphereGeometry(1,32,16),material)
  mesh.name='Polar stratus'
  mesh.frustumCulled=false
  mesh.renderOrder=30
  return mesh
}

// A glacial valley has successive bands of foothills, eroded spurs and
// a high divide. Give the sun a saddle to shine through to the station.
function relief(x:number,z:number) {
  const r=Math.sqrt(x*x+(z+57)*(z+57))
  const talus=14*noise(x*.034,z*.034)
  const clear=ramp(108+talus,165,Math.hypot(x,z))*ramp(144+talus,212,Math.hypot(x-shaft.x,z-shaft.z))
  if(clear<=0 || r<70)return 0
  const theta=Math.atan2(x,-z-57)
  const u=x/r,v=(z+57)/r
  const saddle=Math.exp(-((theta+.65)**2)*60)
  const lowPass=Math.exp(-((theta-.47)**2)*38)
  const spur=1-.59*saddle-.48*lowPass
  const center=340+65*noise(u*4+4,v*4+10)
  const far=616+75*noise(u*6+40,v*6+5)
  const a=x+43*noise(.013*x,.013*z),b=z+43*noise(.014*x-10,.014*z-10)
  const fault=23*noise(a*.022,b*.022)
  const shape=(offset:number,width:number)=>Math.max(0,1-Math.abs(offset)/width)
  const shelf=shape(r-162+fault*.51,85)*(.74+noise(7*u,7*v)*.43)
  const mid=shape(r-center+fault,159)*(.78+noise(u*10+8,v*10)*.38)
  const back=shape(r-far+fault,267)*(.82+noise(9*u,9*v)*.31)
  const ridge=Math.max(42*shelf,109*mid,178*back)
  let grit=0,amp=1,fx=a/77,fz=b/77
  for(let octave=0;octave<5;octave++) {
    grit+=amp*(.39-Math.abs(noise(fx,fz)))
    const next=1.63*fx-1.27*fz
    fz=1.27*fx+1.63*fz+13
    fx=next+23
    amp*=.57
  }
  return clear*(5+ridge*(.92+grit*.42)+Math.max(-3,(14+ridge*.08)*grit))*spur
}

function rangeGeometry(columns:number,rows:number) {
  const coords=new Float32Array(columns*(rows+1)*3)
  const occlusion=new Float32Array(columns*(rows+1))
  const inside=new Uint8Array(occlusion.length)
  const triangles=[]
  const jitter=random(6791)
  for(let j=0;j<=rows;j++)for(let i=0;i<columns;i++) {
    const k=j*columns+i
    const phi=tau*(i+.47*(jitter()-.5))/columns
    const step=j>0 ? .53*(jitter()-.5) : 0
    const r=79+830*Math.pow((j+step)/rows,1.49)
    const x=Math.sin(phi)*r, z=-Math.cos(phi)*r-57
    coords[3*k]=x
    coords[3*k+1]=relief(x,z)-.16
    coords[3*k+2]=z
    inside[k]=Number(Math.hypot(x-shaft.x,z-shaft.z)<shaft.r+9)
  }
  // Soften isolated spikes that are shorter than one triangle at distance.
  const raw=coords.slice()
  for(let j=1;j<rows;j++)for(let i=0;i<columns;i++) {
    const k=j*columns+i,l=j*columns+(i+columns-1)%columns,r=j*columns+(i+1)%columns
    const mean=(raw[l*3+1]+raw[r*3+1]+raw[(k-columns)*3+1]+raw[(k+columns)*3+1])*.25
    coords[k*3+1]+=(mean-raw[k*3+1])*.44
  }
  for(let j=1;j<=rows;j++)for(let i=0;i<columns;i++) {
    const k=j*columns+i
    const prev=j*columns+(i+1)%columns
    if (inside[k]||inside[prev]||inside[k-columns]||inside[prev-columns])continue
    if (Math.max(coords[k*3+1],coords[prev*3+1],coords[(k-columns)*3+1],coords[(prev-columns)*3+1])<0)continue
    triangles.push(k-columns,prev-columns,k, k,prev-columns,prev)
  }
  // Compute a coarse, stable horizon in sunlight coordinates once. The
  // sun is far enough away for a single parallel projection over the range.
  const side=new T.Vector3(sun.z,0,-sun.x).normalize()
  const up=new T.Vector3().crossVectors(sun,side)
  const lights=new Float32Array(512*256).fill(-1800)
  const indices=new Uint32Array(occlusion.length)
  const along=new Float32Array(occlusion.length)
  const vec=new T.Vector3()
  for(let k=0;k<indices.length;k++) {
    vec.fromArray(coords,k*3)
    const a=Math.round(256+vec.dot(side)/4)
    const b=Math.round(97+vec.dot(up)/4)
    const idx=indices[k]=b*512+a
    const dist=along[k]=vec.dot(sun)
    lights[idx]=Math.max(lights[idx],dist)
  }
  for(let k=0;k<indices.length;k++) {
    let shade=0
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      shade+=ramp(7,45,lights[indices[k]+i+j*512]-along[k])
    }
    occlusion[k]=shade/9
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(triangles)
  geometry.setAttribute('position',new T.BufferAttribute(coords,3))
  geometry.setAttribute('shelter',new T.BufferAttribute(occlusion,1))
  geometry.computeVertexNormals()
  return geometry
}

function mountains(map:T.Texture, compact:boolean,clock:T.IUniform<number>) {
  const material=new T.ShaderMaterial({
    uniforms:{field:{value:map},solar:{value:sun},clock},
    vertexShader:`
      attribute float shelter;
      varying vec3 point,face;
      varying float shade;
      void main() {
        point=position;
        face=normal;
        shade=shelter;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 point, face;
      varying float shade;
      uniform sampler2D field;
      uniform vec3 solar;
      uniform float clock;
      vec4 stone(vec3 p,vec3 w) {
        return texture2D(field,p.yz)*w.x+texture2D(field,p.xz)*w.y+texture2D(field,p.xy)*w.z-.5;
      }
      void main() {
        // Subpixel coverage at the irregular shelf boundary keeps the
        // ground and the first rising slopes from drawing a hard seam.
        float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.0058388))));
        if(point.y<.05+2.9*threshold*smoothstep(8.,95.,cameraPosition.y))discard;
        vec3 ray=point-cameraPosition;
        vec3 eye=normalize(ray);
        vec3 n0=normalize(face);
        vec3 w=n0*n0;
        vec4 base=stone(point*.009,w);
        vec3 strata=point+vec3(base.xy*8.,base.x*3.);
        vec4 grain=stone(strata*.052,w);
        vec4 fissure=stone(strata*.216,w);
        vec2 section=vec2(.39*strata.x-.71*strata.z,strata.y+.31*point.x+.12*point.z);
        float band=texture2D(field,section*vec2(.026,.151)+grain.xy*.10).r;
        vec3 edge=normalize(cross(dFdx(point),dFdy(point)));
        vec3 n=normalize(mix(n0,edge,.175)+vec3(grain.b,.44*base.y,grain.a)*.75);
        float deposits=n.y+.42*base.r+.87*grain.g+.61*fissure.r+.29*(band-.5);
        float snow=smoothstep(.49,.698,deposits);
        float exposed=clamp(.02+band*.95+grain.x*1.2+fissure.x*1.1,.0,1.);
        vec3 shale=mix(vec3(.014,.021,.029),vec3(.218,.251,.27),exposed);
        vec3 ice=vec3(.68,.8,.9)*(.89+.15*grain.g+.24*base.r+.17*fissure.g);
        float direct=max(dot(n,solar),.0)*(1.-shade);
        float scatter=.29+.29*max(n.y,.0)-shade*.18;
        vec3 light=vec3(.76,.89,1.)*scatter+vec3(1.,.898,.74)*direct*1.17;
        vec3 rock=mix(shale,ice,snow)*light;
        float distanceM=length(ray);
        float sunward=max(.0,dot(eye,solar));
        vec3 air=vec3(.36,.463,.55)+vec3(.37,.26,.15)*pow(sunward,17.);
        float mist=1.-exp(-.00080*max(distanceM-55.,.0));
        vec2 drift=vec2(point.x-.61*point.z+clock*1.74,point.y+.021*point.z);
        float veil=texture2D(field,drift*vec2(.003,.019)+base.xy*.12).g;
        mist+=(.18+.55*veil)*exp(-point.y*.027)*(1.-mist);
        vec3 whitened=vec3(.369,.475,.578)*(1.+base.g*.15+grain.r*.08);
        float fade=smoothstep(.0,8.+4.*base.x,point.y);
        gl_FragColor=vec4(mix(whitened,mix(rock,air,mist),fade),1.);
        ${finish}
      }
    `
  })
  const mesh=new T.Mesh(rangeGeometry(compact?440:704,compact?93:128),material)
  mesh.name='Transantarctic divide'
  return mesh
}

const sastrugi=`
  uniform sampler2D field;
  uniform vec3 solar;
  varying vec3 surface;

  // A pair of trampled caterpillar tracks. The grouser pitch is filtered
  // against projected pixel size to keep distant tracks from shimmering.
  float trackMarks(vec2 p,float chips) {
    float tread=abs(p.x)-1.12;
    float d=abs(tread+.116*chips);
    float edge=max(.018,fwidth(p.x));
    float q=(p.y+.082*abs(tread)+.017*chips)/.19;
    float crossbar=1.-smoothstep(.1,.23,abs(fract(q)-.5));
    float rut=1.-smoothstep(.23-edge,.248+edge,d);
    float shoulder=1.-smoothstep(.0,.093+edge,abs(d-.287));
    float pattern=mix(crossbar,.32,smoothstep(.16,.7,fwidth(q)));
    return rut*(.21+.19*pattern+.23*chips)-.125*shoulder;
  }
`

const powder=`
  vec2 p=surface.xz;
  float camDist=length(surface-cameraPosition);
  vec2 swept=mat2(.926,.378,-.378,.926)*p;
  vec4 broad=texture2D(field,p*.018)-.5;
  vec4 low=texture2D(field,p*.105)-.5;
  vec2 scoured=(swept+.88*low.rg+.075*broad.ba)*vec2(.126,.65);
  vec4 drift=texture2D(field,scoured,-.72)-.5;
  vec4 ribs=texture2D(field,scoured*3.+drift.rg*.067,-.78)-.5;
  vec4 granule=texture2D(field,p*2.92,-.95)-.5;
  vec4 grit=texture2D(field,p*12.,-.82)-.5;

  float cut=smoothstep(.017,.33,broad.g-.23*low.r+.41*drift.g+.26*ribs.r);
  float windCrust=.29*drift.r+.19*ribs.r+.045*ribs.a+.19*broad.r+.19*low.g;
  float sparkle=.17*grit.b+.21*granule.a+.19*granule.g+.15*grit.r;
  float chips=granule.r+ribs.g+.2*low.r;
  float pathA=p.x+5.27-.178*p.y-.84*sin(p.y*.128+1.4);
  float pathB=p.x-6.79+.524*p.y-1.5*sin(.057*p.y+.23);
  float tracks=trackMarks(vec2(pathA,p.y*1.018),chips)
              +(.68+.77*low.r)*trackMarks(vec2(pathB*.892,p.y*1.119),chips);
  tracks*=1.-smoothstep(19.,41.,camDist);
  float trampling=.13*exp(-abs(pathA)*.62)+.077*exp(-abs(pathB)*.74);

  vec3 ice=mix(vec3(.744,.835,.926),vec3(.393,.56,.693),cut);
  float relief=1.+windCrust+sparkle-tracks-trampling-.045*cut;
  diffuseColor.rgb*=ice*max(.25,relief);
  vec2 slopes=.19*drift.ba+.23*ribs.ba+.235*granule.ba+.139*grit.ba;
  normal=normalize(normal+mat3(viewMatrix)*vec3(slopes.x,0.,slopes.y));
  vec3 worldView=normalize(cameraPosition-surface);
  vec3 halfDir=normalize(solar+worldView);
  float frost=max(dot(halfDir,normalize(vec3(slopes.x,1.,slopes.y))),.0);
  float glitter=pow(frost,119.)*smoothstep(.18,.37,grit.b+granule.g);
  totalEmissiveRadiance+=vec3(1.,.97,.92)*(.085*pow(frost,13.)+.48*glitter);
`

function iceShelf(map:T.Texture) {
  // Equal winding on both angular rows gives a circular, genuinely open
  // bore. No transparent geometry is needed above the shaft.
  const n=384,coords=[],normals=[],indices=[]
  for(let i=0;i<n;i++) {
    const angle=tau*i/n, j=(i+1)%n
    for(const radius of [shaft.r-.06,1750]) {
      coords.push(shaft.x+radius*Math.sin(angle),0,shaft.z-radius*Math.cos(angle))
      normals.push(0,1,0)
    }
    indices.push(i*2,j*2,i*2+1, i*2+1,j*2,j*2+1)
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geom.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geom.setIndex(indices)
  const mat=new T.MeshLambertMaterial({color:0xffffff})
  mat.onBeforeCompile=(shader)=>{
    shader.uniforms.field={value:map}
    shader.uniforms.solar={value:sun}
    shader.vertexShader='varying vec3 surface;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          surface=(instanceMatrix*vec4(position,1.)).xyz;
        #else
          surface=position;
        #endif
      `)
    shader.fragmentShader=sastrugi+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',powder)
  }
  const mesh=new T.Mesh(geom,mat)
  mesh.receiveShadow=true
  mesh.name='Wind-scoured ice shelf'
  return mesh
}

function scree(scene:T.Scene,snow:T.MeshLambertMaterial,compact:boolean) {
  const r=random(682300)
  const rock=new T.IcosahedronGeometry(1,1)
  const facets=rock.getAttribute('position')
  const rockColor=new Float32Array(facets.count*3)
  for(let i=0;i<facets.count;i++) {
    const x=facets.getX(i),y=facets.getY(i),z=facets.getZ(i)
    const m=1+.39*noise(x*2+z,y*1.7-x)
    facets.setXYZ(i,m*x,m*y*.74,m*z)
    const tint=.072+.12*m+.58*ramp(.37,.9,y+.23*noise(x*5,z*5))
    rockColor.fill(tint,3*i,3*i+3)
  }
  rock.setAttribute('color',new T.BufferAttribute(rockColor,3))
  rock.computeVertexNormals()
  const rockField=new T.InstancedMesh(rock,new T.MeshLambertMaterial({flatShading:true,vertexColors:true}),520)
  const obj=new T.Object3D(),tint=new T.Color()
  const place=(surface:T.InstancedMesh,x:number,y:number,z:number,
    sx:number,sy:number,sz:number,angle:number,color:number,intensity:number)=>{
    if(surface.count===surface.instanceMatrix.count)return
    const i=surface.count++
    obj.rotation.y=angle
    obj.position.set(x,y,z)
    obj.scale.set(sx,sy,sz)
    obj.updateMatrix()
    surface.setMatrixAt(i,obj.matrix)
    surface.setColorAt(i,tint.setHex(color).multiplyScalar(intensity))
  }
  rockField.count=0
  for(let cluster=0;cluster<68;cluster++) {
    const major=cluster<36
    const x=major?(r()<.5?-1:1)*(53+r()*31):r()*76-38
    const z=r()*89-52
    if(Math.hypot(x-shaft.x,z-shaft.z)<shaft.r+9)continue
    if(Math.abs(x)<4&&z<10)continue
    for(let i=0;i<9;i++) {
      const size=(.044+Math.pow(r(),4)*.081)*(major?17:1)
      const xx=x+(r()+r()-1)*(major?12:3), zz=z+(r()+r()-1)*(major?9:1.6)
      const rotation=r()*tau, tint=.54*r()+.49
      if((compact&&i%2)||(major&&Math.abs(xx)<49)||(!major&&Math.abs(xx)<6))continue
      place(rockField,xx,-size*.28,zz,size*1.2,size*.93,size*.76,rotation,0xc2d3e2,tint)
    }
  }
  rockField.name='Basalt scree'
  scene.add(rockField)

  // Asymmetric sculpted dunes give the distant shelf a low broken edge.
  const bank=new T.SphereGeometry(1,compact?10:14,compact?5:6,0,tau,0,Math.PI*.5)
  const vertices=bank.getAttribute('position')
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i),z=vertices.getZ(i),y=vertices.getY(i)
    vertices.setXYZ(i,x-.19*y,y*y*y*(1+.22*noise(x*2,z*2)),z)
  }
  bank.computeVertexNormals()
  const drifts=new T.InstancedMesh(bank,snow,160)
  drifts.count=0
  for(let i=0;i<270;i++) {
    const x=r()*190-95,z=r()*123-68
    if(Math.hypot(x-shaft.x,z-shaft.z)<shaft.r+12)continue
    const outer=ramp(45,69,Math.abs(x))+ramp(31,47,z)
    if(outer===0&&Math.abs(x)<21)continue
    const size=(1.2+r()*2.71)*(.61+outer)
    place(drifts,x,-.027,z,size*1.7,(.024+outer*.117)*size,size*.76,
      .29+r()*.29,0xffffff,.94+.09*r())
  }
  drifts.name='Leeward snowdrifts'
  drifts.receiveShadow=true
  scene.add(drifts)
}

export const buildLandscape:BuildLandscape=(scene)=>{
  const clock={value:0}
  const field=weatherMap()
  const compact=typeof window!=='undefined'&&
     (Math.min(window.innerWidth,window.innerHeight)<590||window.matchMedia?.('(pointer:coarse)').matches)
  const shelf=iceShelf(field)
  scene.add(shelf,mountains(field,compact,clock),sky(field,clock))
  scree(scene,shelf.material,compact)
  return {
    height:()=>0,
    update(time) { clock.value=time }
  }
}
