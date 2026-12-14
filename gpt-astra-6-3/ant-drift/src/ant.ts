// Macro worker. +X points at the jaws; all procedural detail is seeded.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { floorY, smooth, type Layer } from './film.ts'

const V = T.Vector3
const { sin, cos, PI, sqrt, hypot, max, min } = Math
const xAxis = new V(1, 0, 0)
const TAU = 2 * PI
type Part = T.BufferGeometry
type Section = [number, number, number, number] // x, spine height, vertical & lateral radii

function randomSource() {
  let n = 13023
  return () => (n = Math.imul(n, 16807) >>> 0) / 4294967296
}

// Shells of revolution with an offset, vertically curved spine. The overlap
// between plates produces the thin specular ridges along the abdomen.
function shell(profile: Section[], sides: number, color: number, bristles = 0, seed = 0) {
  const vertices: number[] = [], uv: number[] = [], indices: number[] = [], colors: number[] = []
  const c = new T.Color(color)
  const rows = (profile.length - 1) * (sides >= 24 ? 4 : 2)
  const rand = randomSource()
  const section = (u: number) => {
    const t = u * (profile.length - 1)
    const i = min(Math.floor(t), profile.length - 2)
    const f = t - i
    return profile[i].map((b, k) => {
      const a = profile[max(i-1, 0)][k], d = profile[min(i+2, profile.length-1)][k], v = profile[i+1][k]
      return b + .5*f*(v-a + f*(2*a-5*b+4*v-d + f*(3*(b-v)+d-a)))
    })
  }
  for (let r = 0; r <= rows; r++) {
    const u = r/rows, [x, y, h, w] = section(u)
    for (let j = 0; j <= sides; j++) {
      const a = j * TAU/sides
      const q = (.78 + .22*cos(a)) * (1 + .065*sin(a*9 + u*2 + seed))
      vertices.push(x, y+cos(a)*max(.0001,h), sin(a)*max(.0001,w))
      uv.push(u, j/sides)
      colors.push(c.r*q, c.g*q, c.b*q)
      const n = r*(sides+1) + j
      if (j < sides && r < rows) indices.push(n,n+1,n+sides+1, n+1,n+sides+2,n+sides+1)
    }
  }
  // Fine, tapered setae lean towards the rear of the insect.
  for (let n=0; n<bristles; n++) {
    const u = .14 + rand()*.72, a = rand()*TAU + seed
    const [x,y,h,w] = section(u)
    const k = .012 + .038*rand()**2
    const p = vertices.length/3
    const b = .06*k
    const v = y+h*cos(a), z = w*sin(a)
    vertices.push(x,v+b*sin(a),z-b*cos(a), x,v-b*sin(a),z+b*cos(a), x+b,v,z, x-k*.65,v+k*cos(a),z+k*sin(a))
    for (let l=0; l<4; l++) {
      uv.push(u,a/TAU)
      colors.push(.23,.135,.074)
    }
    indices.push(p,p+1,p+3, p+1,p+2,p+3, p+2,p,p+3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const normals = g.getAttribute('normal')
  for (let i=0; i<=rows; i++) {
    const a = i*(sides+1), b = a+sides
    const n = new V().fromBufferAttribute(normals,a).add(new V().fromBufferAttribute(normals,b)).normalize()
    for (const j of [a,b]) normals.setXYZ(j,n.x,n.y,n.z)
  }
  return g
}

function paint(g: Part, color: number) {
  const a = new T.BufferAttribute(new Float32Array(g.getAttribute('position').count*3),3)
  const c = new T.Color(color)
  for (let n=0; n<a.count; n++) a.setXYZ(n,c.r,c.g,c.b)
  g.setAttribute('color', a)
  return g
}
function ovoid(x:number,y:number,z:number, rx:number,ry:number,rz:number, color:number, sides=16) {
  return paint(new T.SphereGeometry(1,sides,max(4,sides/2)).scale(rx,ry,rz).translate(x,y,z),color)
}
function thread(points:T.Vector3[], radius:number, color:number, rings=12) {
  return paint(new T.TubeGeometry(new T.CatmullRomCurve3(points),rings,radius,5,false), color)
}
function assemble(parts:Part[]) {
  const g = mergeGeometries(parts)
  for (const geometry of parts) geometry.dispose()
  return g
}
function mount(parent:T.Object3D, geometry:Part, material:T.Material) {
  const m = new T.Mesh(geometry,material)
  m.castShadow = m.receiveShadow = true
  parent.add(m)
  return m
}
function pigment(low:boolean) {
  const size = low ? 128 : 256
  const pixels = new Uint8Array(size*size*4)
  const rand = randomSource()
  for (let i=0;i<size*size;i++) {
    const a = TAU*(i%size)/size, b = TAU*Math.floor(i/size)/size
    const grain = rand()**5
    const ridge = sin(23*b + sin(a*3)*2 + sin(a*6+b)*.4)
    const pore = max(0,sin(14*a+sin(13*b))*sin(34*b+sin(4*a)))**3
    const d = 119 + 41*rand() + 18*ridge - 52*grain - 36*pore
    pixels.set([d, d*.8 + 24, d,255],4*i)
  }
  const tex = new T.DataTexture(pixels,size,size)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(2,3)
  tex.needsUpdate = true
  return new T.MeshStandardMaterial({
    vertexColors:true, roughness:.66, metalness:.29,
    roughnessMap:tex, bumpMap:tex, bumpScale:.0031, envMapIntensity:1.21,
  })
}
function radialTexture() {
  const p = new Uint8Array(64*64*4)
  for (let i=0; i<4096; i++) {
    const r = hypot(i%64-31.5,Math.floor(i/64)-31.5)/31.5
    p.set([255,255,255,255*max(0,1-r*r)**3],i*4)
  }
  const t = new T.DataTexture(p,64,64)
  t.minFilter = t.magFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

// One moving parent per major articulation. Merge the stationary pieces of
// each region so adding detail does not add a draw call per tooth or hair.
function anatomy(scene:T.Scene, low:boolean, chitin:T.Material) {
  const sides = low ? 22 : 40
  const hairs = low ? 0 : 1
  const body = new T.Group(), abdomen = new T.Group(), head = new T.Group()
  body.name = 'Thorax'
  head.name = 'Head'
  abdomen.name = 'Gaster'
  scene.add(body)
  body.add(abdomen,head)
  abdomen.position.set(-.476,.06,0)
  head.position.set(.48,.075,0)
  const chest = [
    shell([[-.405,.015,.036,.04],[-.335,.06,.16,.16],[-.24,.086,.224,.205],[-.09,.064,.19,.168],[.09,.055,.156,.17],[.29,.088,.196,.21],[.485,.098,.073,.066],[.56,.093,.04,.05]],sides,0x432c26,160*hairs),
    shell([[-.568,.048,.064,.076],[-.495,.097,.16,.134],[-.45,.092,.139,.129],[-.383,.053,.055,.074],[-.334,.048,.06,.055]],sides,0x291e1e,43*hairs),
    shell([[.051,.083,.121,.115],[.083,.085,.182,.191],[.196,.086,.246,.238],[.325,.093,.222,.214],[.428,.107,.148,.144],[.45,.105,.075,.082]],sides,0x382425,95*hairs),
    ovoid(.008,.137,0,.12,.142,.193,0x57332a),
    ovoid(.477,.084,0,.137,.114,.119,0x261d1a)
  ]
  for (const s of [-1,1]) {
    chest.push(
      ovoid(-.215,-.034,s*.131,.122,.124,.092,0x321f1d),
      ovoid(.019,-.035,s*.139,.132,.133,.079,0x513027),
      ovoid(.256,-.028,s*.14,.138,.136,.094,0x412621),
      thread([new V(-.31,.122,s*.145),new V(-.22,.143,s*.198),new V(-.12,.135,s*.174),new V(-.075,.11,s*.153)],.011,0x734637),
      thread([new V(.074,.153,s*.16),new V(.225,.141,s*.229),new V(.325,.168,s*.201),new V(.41,.14,s*.17)],.009,0x643d2b)
    )
  }
  mount(body,assemble(chest),chitin)
  mount(abdomen,assemble([
    shell([[-1.266,.125,.006,.007],[-1.147,.086,.152,.157],[-.924,.078,.315,.328],[-.615,.068,.387,.397],[-.365,.058,.331,.32],[-.179,.046,.199,.183],[-.047,.003,.074,.078],[.012,.004,.069,.069]],sides,0x784d35),
    shell([[-1.254,.123,.002,.003],[-1.23,.13,.096,.106],[-1.149,.132,.193,.212],[-1.106,.127,.22,.234],[-1.092,.098,.166,.174]],sides,0x472c28,68*hairs),
    shell([[-1.105,.125,.186,.219],[-1.084,.123,.249,.255],[-.997,.118,.318,.317],[-.956,.107,.33,.344],[-.944,.102,.282,.301]],sides,0x2b2021,140*hairs,1),
    shell([[-.95,.11,.298,.319],[-.927,.117,.355,.353],[-.81,.112,.398,.395],[-.736,.105,.4,.403],[-.729,.097,.376,.38]],sides,0x282023,220*hairs,2),
    shell([[-.741,.09,.362,.375],[-.709,.104,.419,.42],[-.565,.094,.415,.411],[-.492,.092,.401,.392],[-.48,.073,.354,.351]],sides,0x292022,220*hairs,3),
    shell([[-.489,.079,.34,.358],[-.463,.082,.389,.385],[-.339,.081,.358,.352],[-.212,.062,.27,.259],[-.119,.044,.15,.151],[-.086,.029,.066,.075]],sides,0x2d2020,240*hairs,4),
  ]),chitin)

  const skull = [
    shell([[-.013,.06,.092,.097],[.04,.104,.214,.238],[.174,.109,.316,.324],[.34,.089,.361,.356],[.486,.052,.343,.332],[.593,.01,.26,.274],[.679,-.03,.171,.199],[.72,-.043,.092,.148],[.72,-.062,.015,.02]],sides,0x362122,430*hairs),
    ovoid(.621,.049,0,.094,.155,.142,0x432920),
    ovoid(.683,-.054,0,.066,.102,.167,0x2c1d19)
  ]
  const eyes: Part[] = []
  const jaws = []
  for (const s of [-1,1]) {
    skull.push(
      ovoid(.542,-.035,.173*s,.146,.186,.115,0x462721),
      ovoid(.427,.163,.301*s,.118,.134,.066,0x713e25,22),
      ovoid(.558,.207,.175*s,.081,.076,.076,0x211919),
      ovoid(.592,.237,.174*s,.056,.048,.052,0x74452b),
      thread([new V(.663,.046,.146*s),new V(.581,.183,.165*s),new V(.487,.307,.144*s),new V(.351,.41,.124*s),new V(.2,.408,.088*s)],.012,0x573225),
      thread([new V(.665,.014,.183*s),new V(.568,-.106,.274*s),new V(.459,-.176,.245*s)],.009,0x724028)
    )
    eyes.push(ovoid(.431,.165,.307*s,.108,.121,.073,0x120f12,24))
    if (!low) {
      // Honeycomb of individual convex facets over each compound eye.
      for (let row=-8;row<=8;row++) for (let col=-8;col<=8;col++) {
        const v = row*.114, u = (col + (row & 1)*.5)*.133
        if (u*u+v*v > .9) continue
        const glint = (u+.36)**2 + (v-.42)**2*2.1
        const color = glint<.018 ? 0x9eacb5 : glint<.054 ? 0x525d68 : glint<.14 ? 0x29313a : 0x181315
        eyes.push(ovoid(.431+u*.108,.165+v*.121,s*(.307+.073*sqrt(1-u*u-v*v)),.0081,.0081,.005,color,6))
      }
    }
    const jaw = mount(head,assemble([
      shell([[-.005,0,.021,.024],[.063,-.018,.086,.071],[.149,-.039,.079,.069],[.264,-.09,.049,.046],[.353,-.108,.028,.029],[.428,-.079,.002,.002]],18,0x512d20,51*hairs),
      ovoid(.056,-.016,0,.072,.093,.078,0x532f21),
      ...[0,1,2].map(n=>shell([[0,0,.031,.021],[.07,.026,.001,.002]],8,0x865035).translate(.141+.059*n,-.011-.029*n,-.045*s))
    ]),chitin)
    jaw.position.set(.595,-.066,.145*s)
    jaws.push(jaw)
  }
  mount(head,assemble(skull),chitin)
  mount(head,assemble(eyes),new T.MeshPhysicalMaterial({
    vertexColors:true,metalness:.32,roughness:.15,envMapIntensity:2.35,
    clearcoat:low?0:.85, clearcoatRoughness:.18,
  }))
  return { body,head,abdomen,jaws }
}

function batch(scene:T.Object3D, geo:Part, mat:T.Material, count:number) {
  const m = new T.InstancedMesh(geo,mat,count)
  m.frustumCulled = false
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
  return m
}
function limbBatch(scene:T.Object3D, geo:Part, mat:T.Material, count:number) {
  const m = batch(scene,geo,mat,count)
  const delta = new V(), q = new T.Quaternion(), scale = new V(), matrix = new T.Matrix4()
  let i = 0
  return {
    link(a:T.Vector3,b:T.Vector3,r:number) {
      delta.subVectors(b,a)
      scale.set(delta.length(),r,r)
      q.setFromUnitVectors(xAxis,delta.normalize())
      m.setMatrixAt(i++,matrix.compose(a,q,scale))
    },
    finish() {
      m.count = i
      i = 0
      m.instanceMatrix.needsUpdate = true
    }
  }
}
function antennae(head:T.Group, mat:T.Material, low:boolean) {
  const tips = limbBatch(head,shell([
    [-.025,0,.24,.24],[.024,0,.76,.76],[.19,0,.98,.98],
    [.71,0,.84,.84],[.91,0,1,1],[1.03,0,.54,.54]
  ],low ? 6 : 10,0x693b24),mat,24)
  const world = new V()
  return (t:number, bend:number, storm:number, gaze:number) => {
    for (const s of [-1,1]) {
      const scan = .36*sin(1.88*t + s*.94) + .15*cos(3.13*t + s*2) + .08*sin(8.3*t)
      const a = .94 + scan*.62 - .34*bend - .23*storm + .66*gaze
      let p = new V(.585,.227,s*.17)
      let end = p.clone().add(new V(.57*cos(a), .57*sin(a), s*(.272 + scan*.14)))
      tips.link(p,end,.019)
      p = end
      for (let n=0;n<11;n++) {
        const phase = n/10
        const r = -.055 + scan + .31*sin(t*2.93 + s*2 - n*.16) - .74*phase - .13*bend + .36*gaze
        const len = n === 10 ? .105 : .069
        end = p.clone().add(new V(len*cos(r),len*sin(r),s*len*(.21+.26*sin(t*2+s))))
        // Feelers flex against the path on a steep uphill or during release.
        world.copy(end).applyMatrix4(head.matrixWorld)
        const gap = world.y - floorY(world.x,world.z)
        if (gap<.06) end.y += (.06-gap)*1.36
        tips.link(p,end,(n>7 ? .018 : .014) - .003*phase)
        p = end
      }
    }
    tips.finish()
  }
}
const footX = [1.22,-.04,-1.23]
const footZ = [.78,1.19,.88]
const coxaX = [.276,.024,-.23]
const endX = [.463,.011,-.377]

// Let the shadow conform to the ground even when directional shadows turn off.
function contact(scene:T.Scene,tex:T.Texture) {
  const g = new T.PlaneGeometry(1,1,24,12).rotateX(-PI/2)
  const m = new T.Mesh(g,new T.MeshBasicMaterial({
    color:0x0a0503,map:tex,transparent:true,opacity:.61,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
  }))
  scene.add(m)
  const feet = new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-PI/2),m.material,6)
  feet.frustumCulled = false
  scene.add(feet)
  const mat = new T.Matrix4()
  const pos = g.getAttribute('position')
  const base = pos.clone()
  m.frustumCulled = false
  return {
    belly(x:number) {
      for (let i=0;i<pos.count;i++) {
        const a = x-.13+3.65*base.getX(i), b = 1.54*base.getZ(i)
        pos.setXYZ(i,a,floorY(a,b)+.012,b)
      }
      pos.needsUpdate = true
    },
    toe(i:number,p:T.Vector3) {
      mat.makeScale(.26,.22,.21).setPosition(p.x,floorY(p.x,p.z)+.009,p.z)
      feet.setMatrixAt(i,mat)
      feet.instanceMatrix.needsUpdate = true
    }
  }
}

function legs(scene:T.Scene,body:T.Group,mat:T.Material,low:boolean,shadow:ReturnType<typeof contact>) {
  const shank = limbBatch(scene,shell([
    [-.015,0,.25,.25],[.004,0,.83,.83],[.062,0,.93,.93],[.14,0,.77,.77],[.38,0,.79,.79],
    [.82,0,.55,.55],[.924,0,.61,.61],[.969,0,.84,.84],[1.015,0,.18,.18]
  ],low?8:14,0x472722),mat,18)
  const thin = limbBatch(scene,shell([
    [-.013,0,.23,.23],[.05,0,.99,.99],[.23,0,.86,.86],[.84,.09,.42,.42],[1.02,.1,.09,.09]
  ],7,0x844629),mat,126)
  const joints = batch(scene,ovoid(0,0,0,1,1,1,0x281718,low?8:12),mat,24)
  const matrix = new T.Matrix4()
  const joint = (i:number,p:T.Vector3,r:number) => {
    joints.setMatrixAt(i,matrix.makeScale(r,r,r).setPosition(p))
  }
  return (x:number,drive:number,lean:number) => {
    shadow.belly(body.position.x)
    for (let i=0; i<6; i++) {
      const k = i%3, s = i<3 ? -1 : 1
      const hip = new V(coxaX[k],-.083,s*.15).applyMatrix4(body.matrixWorld)
      const base = new V(endX[k],-.227,s*.31).applyMatrix4(body.matrixWorld)
      // The two tripods alternate. During stance the world-space contact
      // point stays put, because phase advances in distance, not clock time.
      const stride = .456
      const phase = ((x/stride + (i%2)*.5 + .017*k)%1 + 1)%1
      const swing = smooth(.612,1,phase)
      const lift = sin(PI*swing)*drive
      const ax = x + footX[k] + stride*(.306-phase+swing)
      const az = s*(footZ[k]+.055*lift)
      const toe = new V(ax,floorY(ax,az)+.021+.132*lift,az)
      const across = new V(k===1 ? -.22 : (1-k)*.84,0,s*.73).normalize()
      const ankle = toe.clone().addScaledVector(across,-.238)
      ankle.y = floorY(ankle.x,ankle.z)+.08+.144*lift
      // Analytic two-bone IK, with the knee constrained to bend upwards.
      const axis = new V().subVectors(ankle,base)
      const d = max(.01,axis.length())
      axis.multiplyScalar(1/d)
      const plane = new V(k===2 ? -.07 : -.33,1,s*(.18+.10*lean))
      plane.addScaledVector(axis,-plane.dot(axis)).normalize()
      const femur = [.594,.587,.72][k], tibia = [.932,.917,1.056][k]
      const along = (d*d + femur**2 - tibia**2)/(2*d)
      const knee = base.clone().addScaledVector(axis,along).addScaledVector(plane,sqrt(max(.01,femur**2-along**2)))
      shank.link(hip,base,.075)
      shank.link(base,knee,k===2 ? .059 : .05)
      shank.link(ankle,knee,.036)
      joint(i*4,hip,.066)
      joint(i*4+1,base,.053)
      joint(i*4+2,knee,.042)
      joint(i*4+3,ankle,.032)
      let prev = ankle
      for (let j=1; j<=4; j++) {
        const p = ankle.clone().lerp(toe,j/4)
        p.y = max(floorY(p.x,p.z)+.016,p.y-.021*sin(j/4*PI))
        thin.link(prev,p,.029-.002*j)
        prev = p
      }
      for (const f of [-1,1]) {
        const p = toe.clone().addScaledVector(across,.051)
        p.x += f*.018*across.z
        p.z -= f*.018*across.x
        p.y -= .014
        thin.link(toe,p,.013)
      }
      if (!low) {
        for (let j=0;j<14;j++) {
          const p = ankle.clone().lerp(knee,.048+j*.065)
          const tip = p.clone().add(new V((j%2===0?1:-1)*.038,-.066,s*.037))
          thin.link(p,tip,.005)
        }
      }
      shadow.toe(i,toe)
    }
    shank.finish()
    thin.finish()
    joints.instanceMatrix.needsUpdate = true
  }
}

function ember(scene:T.Scene, tex:T.Texture, low:boolean) {
  const pod = new T.Group()
  pod.name = 'Amber seed'
  scene.add(pod)
  const center = new T.MeshBasicMaterial({color:new T.Color(3.2,1.2,.15)})
  pod.add(new T.Mesh(new T.SphereGeometry(1,24,16).scale(.193,.115,.108),center))
  const amber = new T.MeshPhysicalMaterial({
    color:0xff9b2d, emissive:0xff5e03, emissiveIntensity:.76, roughness:.17,
    transparent:true,opacity:.81,metalness:.11,depthWrite:false, clearcoat:low?0:.52,
  })
  const skin = new T.IcosahedronGeometry(1,low?2:4)
  const coords = skin.getAttribute('position')
  for (let i=0;i<coords.count;i++) {
    const x = coords.getX(i), y = coords.getY(i), z = coords.getZ(i)
    const r = 1 - .21*x + .08*sin(5*Math.atan2(y,z) - x*2)
    coords.setXYZ(i,x*.28,y*.159*r,z*.153*r)
  }
  skin.computeVertexNormals()
  pod.add(new T.Mesh(skin,amber))
  const filaments = []
  for (let j=0;j<9;j++) {
    const arc = []
    for (let i=0;i<=14;i++) {
      const p = i/14*PI, x = cos(p)
      const a = j/9*TAU+x*.46+.088*sin(4*p+j)
      const r = sin(p)*(1-.21*x+.08*sin(5*a-2*x))
      arc.push(new V(.281*x,r*sin(a)*.161,r*cos(a)*.156))
    }
    filaments.push(thread(arc,j%2===0?.004:.002,0xffca67,24))
  }
  const fibers = new T.MeshBasicMaterial({color:new T.Color(2.8,1.49,.31)})
  pod.add(new T.Mesh(assemble(filaments),fibers))
  const halo = new T.Sprite(new T.SpriteMaterial({
    map:tex, color:0xff7617, transparent:true, blending:T.AdditiveBlending, opacity:.56,
    depthWrite:false, toneMapped:false,
  }))
  halo.scale.set(1.7,1.65,1)
  pod.add(halo)
  const light = new T.PointLight(0xff792b,.39,2.85,2)
  pod.add(light)
  return {pod, pulse(t:number,camera:T.PerspectiveCamera) {
    const k = 1+.085*sin(t*3.7)+.037*cos(t*6.1) + smooth(344,350,t)*.65
    halo.position.subVectors(camera.position,pod.position).normalize().multiplyScalar(.23)
    light.position.copy(halo.position).multiplyScalar(.84).x -= .096
    light.intensity = .35*k
    amber.emissiveIntensity = .87*k
    halo.material.opacity = .46*k
  }}
}

export const createAnt: Layer = (scene,low) => {
  const chitin = pigment(low), radial = radialTexture()
  const { body, head, abdomen, jaws } = anatomy(scene,low,chitin)
  const step = legs(scene,body,chitin,low,contact(scene,radial))
  const sense = antennae(head,chitin,low)
  const {pod,pulse} = ember(scene,radial,low)
  const offset = new V(1.19,-.124,0)
  const landing = new V()
  return ({t,x:track,speed,camera,storm}) => {
    // Take two strides back once the jaws open. Distance drives the same
    // foot contacts in reverse, with no dependence on playback direction.
    const retreat = T.MathUtils.clamp((t-344.42)/3.5,0,1)
    const backSpeed = (.9/3.5)*6*retreat*(1-retreat)
    const x = track - .9*smooth(0,1,retreat)
    const drive = smooth(0,.18,max(speed,backSpeed))
    const gaze = smooth(345.4,349.1,t)
    const phase = x/.456*TAU
    const bend = smooth(337,344,t)-smooth(344.8,348,t)
    const tilt = Math.atan((floorY(x+1.17,0)-floorY(x-1.17,0))/2.34)
    const bob = drive*(.016*cos(phase*2)+.004*sin(phase)) + .006*sin(t*2.65)
    body.position.set(x,floorY(x,0)+.72+bob-.12*bend-.066*storm,.023*sin(phase)*drive)
    body.rotation.set(.041*sin(phase)*drive,.016*cos(phase)*drive,tilt-.22*bend-.028*storm+.014*sin(phase*2)*drive,'ZYX')
    abdomen.rotation.z = -.029 - .025*cos(phase*2-.8)*drive+.026*sin(t*1.72) - .055*bend
    abdomen.rotation.y = .056*cos(phase)*drive
    const nod = .067*sin(t*1.45) + .023*cos(t*4.1) + .049*sin(t*.52) - .072*storm + .14*gaze
    landing.set(track+1.67,floorY(track+1.67,0)+.165,0)
    // Solve the neck angle and lean so the seed can transfer exactly from
    // the mandibles to the ground without drifting on a sloping surface.
    const neck = head.position.clone().applyQuaternion(body.quaternion).add(body.position)
    const angle = Math.asin(T.MathUtils.clamp((landing.y-neck.y)/offset.length(),-.99,.99))-Math.atan2(offset.y,offset.x)
    const lean = landing.x-neck.x-offset.x*cos(angle)+offset.y*sin(angle)
    body.position.x += lean*bend
    head.rotation.set(.056*sin(t*1.83)*(1-bend),(.14*sin(t*.86)+.048*sin(t*3.28))*(1-bend),T.MathUtils.lerp(nod,angle-body.rotation.z,bend),'ZYX')
    for (let i=0;i<2;i++) {
      jaws[i].rotation.y = (i===0 ? -1 : 1)*(.108+.013*cos(t*4.2)-.39*smooth(343,344.5,t)+.28*smooth(346,348,t))
    }
    body.updateMatrixWorld()
    if (t<344) pod.position.copy(offset).applyMatrix4(head.matrixWorld)
    else pod.position.copy(landing)
    pulse(t,camera)
    sense(t,bend,storm,gaze)
    step(x,drive,bend)
  }
}

// The procession shares three batches: shells, articulated legs, contact.
export function createCaravan(scene:T.Scene,count:number,ground = floorY) {
  const pieces:Part[] = [
    shell([[-1.735,.936,.001,.001],[-1.52,.914,.319,.324],[-1.16,.875,.408,.402],[-.833,.838,.365,.354],[-.535,.765,.056,.063]],10,0x332523),
    ovoid(-.453,.8,0,.142,.154,.135,0x49291c,8),
    ovoid(-.187,.758,0,.243,.226,.176,0x533128,8),
    ovoid(.193,.798,0,.291,.249,.237,0x442825,8),
    ovoid(.492,.812,0,.137,.121,.123,0x44231a,8),
    ovoid(.862,.857,0,.368,.361,.352,0x3a2523,10),
  ]
  for (const s of [-1,1]) {
    pieces.push(
      ovoid(.927,.973,.298*s,.093,.103,.069,0x110e0f,8),
      thread([new V(1.066,1.04,.16*s),new V(1.389,1.437,.39*s),new V(1.86,1.31,.52*s)],.022,0x63382a,4),
      thread([new V(1.108,.744,.155*s),new V(1.3,.681,.141*s),new V(1.45,.627,.073*s)],.042,0x5b3020,4)
    )
  }
  const mat = new T.MeshStandardMaterial({vertexColors:true,metalness:.22,roughness:.37})
  const bodies = batch(scene,assemble(pieces),mat,count)
  const limbs = batch(scene,shell([[0,0,.046,.046],[.43,0,.036,.036],[1.02,0,.022,.022]],5,0x49291e),mat,count*18)
  const shadows = new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-PI/2),new T.MeshBasicMaterial({
    map:radialTexture(),color:0x09070a,transparent:true,opacity:.55,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
  }),count*9)
  shadows.frustumCulled=false
  shadows.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(shadows)
  const hidden = new T.Matrix4().makeScale(0,0,0)
  for (const mesh of [bodies,limbs,shadows]) {
    for (let i=0;i<mesh.count;i++) mesh.setMatrixAt(i,hidden)
  }
  const hips = new V(), foot = new V(), knee = new V(), p = new V(), axis = new V(), toe = new V()
  const q = new T.Quaternion(), angles = new T.Euler(0,0,0,'YXZ')
  const matrix = new T.Matrix4(), rod = new T.Matrix4(), size = new V()
  function link(i:number,a:T.Vector3,b:T.Vector3,scale:number) {
    axis.subVectors(b,a)
    size.set(axis.length(),scale,scale)
    q.setFromUnitVectors(xAxis,axis.normalize())
    limbs.setMatrixAt(i,rod.compose(a,q,size))
  }
  return (i:number, x:number,z:number,scale:number,theta:number,t:number) => {
    bodies.instanceMatrix.needsUpdate = limbs.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true
    if (scale<=0) {
      bodies.setMatrixAt(i,hidden)
      for (let k=0;k<18;k++) limbs.setMatrixAt(i*18+k,hidden)
      for (let k=0;k<9;k++) shadows.setMatrixAt(i*9+k,hidden)
      return
    }
    theta += .086*sin(t*1.53+i*2.36)+.034*cos(3.13*t+.73*i)
    const dx = cos(theta)*scale, dz = sin(theta)*scale
    const incline = (ground(x+dx,z+dz)-ground(x-dx,z-dz))/(2*scale)
    const phase = t*(1.69+.23*sin(i*9.13)) + i*.37 + .16*cos(1.43*t+i*1.3)
    const y = ground(x,z)
    p.set(x,y+.018*scale*cos(phase*TAU*2),z)
    q.setFromEuler(angles.set(.048*sin(phase*TAU),-theta,Math.atan(incline)))
    matrix.compose(p,q,size.setScalar(scale))
    bodies.setMatrixAt(i,matrix)
    // Fit overlapping discs to the tangent plane beneath each body lobe.
    for(let j=0;j<3;j++) {
      const a=x+(j-1.18)*dx,b=z+(j-1.18)*dz
      const sx=(ground(a+.18,b)-ground(a-.18,b))/.36
      const sz=(ground(a,b+.18)-ground(a,b-.18))/.36
      const w=1.96*scale,h=1.53*scale
      rod.set(w,0,0,a, w*sx,1,h*sz,ground(a,b)+.012, 0,0,h,b, 0,0,0,1)
      shadows.setMatrixAt(9*i+j,rod)
    }
    for (let j=0; j<6; j++) {
      const k = j%3, s = j<3?-1:1
      const f = (1+phase+j*.5+.02*k)%1
      const step = .53*(.29 - f + smooth(.58,1,f))
      const lift = sin(PI*smooth(.58,1,f))
      hips.set(coxaX[k],.676,.125*s).applyMatrix4(matrix)
      foot.set(footX[k]+step-.161*(1-k),0,s*(footZ[k]-.12)).applyMatrix4(matrix)
      foot.y = ground(foot.x,foot.z)+scale*(.077+.164*lift)
      toe.set(footX[k]+step,0,s*footZ[k]).applyMatrix4(matrix)
      const contactY = ground(toe.x,toe.z)
      toe.y = contactY+scale*(.007+.145*lift)
      knee.set(endX[k]+(1-k)*.315+.28*step,.982+(k===2?.13:0)+.085*lift,.57*s).applyMatrix4(matrix)
      const n=18*i+3*j
      link(n,hips,knee,scale)
      link(n+1,knee,foot,scale*.77)
      link(n+2,foot,toe,scale*.62)
      const r = (.39-.15*lift)*scale
      shadows.setMatrixAt(9*i+3+j,rod.makeScale(r,1,r).setPosition(toe.x,contactY+.008,toe.z))
    }
  }
}
