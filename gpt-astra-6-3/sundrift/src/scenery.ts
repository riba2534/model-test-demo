import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng } from './world'
import { oceanSurface } from './waterOcean'
import { mooredYachts } from './waterYachts'

const noise = `
 uniform sampler2D noiseMap;
 uniform float t;
 uniform float night;
 float n(vec2 q){return texture2D(noiseMap,(q+.5)/256.).x;}
 float fb(vec2 q){
  float f=0.;
  mat2 m=mat2(1.68,1.16,-1.16,1.68);
  float a=.5;
  for(int i=0;i<6;i++){ f+=n(q)*a;q=m*q + 35.7;a*=.5; }
  return f;
 }
 const vec3 sun=normalize(vec3(.585,.148,-.798));
`
const vertexShader = `
 varying vec3 pos;
 void main(){
   pos=(modelMatrix*vec4(position,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
 }
`
const skyFrag =
  noise +
  `
 varying vec3 pos;
 void main(){
  vec3 d=normalize(pos-cameraPosition);
  float h=max(d.y,0.);
  float shine=max(0.,dot(d,sun));
  vec3 sky=mix(vec3(1.,.75,.54),vec3(.235,.65,.926),smoothstep(-.045,.318,h));
  sky=mix(sky,vec3(.072,.357,.70),smoothstep(.23,.87,h));
  sky+=vec3(.32,.13,.02)*pow(shine,6.);
  vec2 p=4.0*d.xz/(h+.055)+vec2(t*.014,2.);
  float v=fb(p*vec2(.78,1.)+vec2(fb(p*.62),0.));
  float cloud=smoothstep(.465,.654,v)*smoothstep(.012,.13,h);
  float silver=clamp(2.9*(v-fb(p*vec2(.78,1.)+vec2(.38,-.24))),0.,1.);
  vec3 base=mix(vec3(1.,.966,.894),vec3(.6,.668,.802),smoothstep(.53,.8,v));
  base+=vec3(.22,.175,.093)*silver;
  base+=vec3(.16,.076,.01)*pow(shine,3.);
  sky=mix(sky,base,cloud*.87);
  sky+=vec3(1.,.607,.24)*(.34*pow(shine,26.)+.52*pow(shine,420.)+2.*smoothstep(.99932,.99949,shine));
  if(night>.0){
    vec3 blue=mix(vec3(.62,.326,.491),vec3(.071,.108,.274),smoothstep(.0,.32,h));
    blue=mix(blue,vec3(.025,.038,.128),h);
    blue+=cloud*vec3(.058,.024,.092);
    blue+=vec3(.43,.58,.85)*(.36*pow(shine,34.)+.4*pow(shine,320.)+1.4*smoothstep(.99954,.99961,shine));
    blue+=.73*step(.997,n(floor(vec2(atan(d.z,d.x),asin(h))*694.)))*smoothstep(.08,.42,h);
    sky=mix(sky,blue,night);
  }
  gl_FragColor=vec4(pow(max(sky,vec3(0.)),vec3(2.2)),1.);
  #include <colorspace_fragment>
 }`

// Static pieces local to a landmark share a single draw call.
class Assembly {
  geos: T.BufferGeometry[] = []
  part(geo: T.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const geometry = geo.index ? geo.toNonIndexed() : geo
    const rgb = new T.Color(color),
      count = geometry.attributes.position.count
    const array = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) rgb.toArray(array, i * 3)
    geometry.setAttribute('color', new T.BufferAttribute(array, 3))
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    this.geos.push(geometry)
  }
  box(color: number, x: number, y: number, z: number, w: number, h: number, l: number, rz = 0) {
    this.part(new T.BoxGeometry(w, h, l), color, x, y, z, 0, 0, rz)
  }
  mesh() {
    return new T.Mesh(
      mergeGeometries(this.geos),
      new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    )
  }
}
function pier(scene: T.Scene) {
  const a = new Assembly(),
    wheel = new Assembly()
  const red = 0xd94329,
    white = 0xfff6dd
  for (let j = 0; j < 2; j++) {
    const z = j ? 4 : -4
    for (let s = -1; s <= 1; s += 2) a.box(white, s * 6, 16, z, 1.55, 33, 1.4, s * 0.38)
    for (let j = 0; j < 3; j++)
      wheel.part(
        new T.TorusGeometry([26, 23, 9][j], j === 0 ? 0.39 : 0.22, 6, 96),
        j === 1 ? red : white,
        0,
        0,
        z * 0.49
      )
  }
  for (let i = 0; i < 32; i++) {
    const phi = (i * Math.PI) / 16,
      cs = Math.cos(phi),
      sn = Math.sin(phi)
    wheel.box(white, cs * 13, sn * 13, 0, 26, 0.145, 0.165, phi)
    wheel.box(white, cs * 26, sn * 26, 0, 0.3, 0.3, 4.6)
    wheel.part(
      new T.SphereGeometry(1, 10, 7).scale(1.48, 1.5, 2),
      [red, 0xffb52c, 0x1686bb, white][i % 4],
      cs * 26,
      sn * 26,
      0
    )
  }
  wheel.part(new T.CylinderGeometry(2.5, 2.5, 11, 16), red, 0, 0, 0, Math.PI / 2)
  a.box(0x9d7858, -12, 1.15, 0, 93, 1, 12)
  for (let x = -57; x <= 33; x += 6) {
    for (const z of [-5.7, 5.7]) a.box(0x614e3d, x, 0.15, z, 0.65, 3.4, 0.7)
  }
  for (let x = -45; x < -16; x += 9) {
    a.box(0xffedd8, x, 3, 0, 6, 4, 5)
    a.part(new T.ConeGeometry(5, 3, 4), x % 2 ? red : 0x31abb6, x, 6.5, 0, 0, Math.PI / 4)
  }
  const root = a.mesh(),
    circle = wheel.mesh()
  root.position.set(96, 0, -33)
  root.rotation.y = -0.46
  circle.position.y = 31
  root.add(circle)
  scene.add(root)
  return circle
}
function bridge(scene: T.Scene) {
  const beam = new Assembly(),
    red = 0xdc5a49
  beam.box(0x727281, 0, 18, 0, 690, 3, 19)
  for (let x = -340; x <= 340; x += 68) beam.box(0x958984, x, 8, 0, 5.2, 17, 10.8)
  beam.box(0xbbaba5, -329, 8, 0, 32, 17, 22)
  beam.box(0xbbaba5, 328, 8, 0, 34, 17, 22)
  beam.box(0x727281, 488, 18, 0, 288, 3, 19)
  for (let x = 381; x <= 640; x += 61) beam.box(0x958984, x, 8, 0, 5, 17, 10.8)
  for (const x of [-140, 140]) {
    for (const z of [-9, 9]) {
      beam.box(red, x, 38, z, 5, 80, 5)
      beam.box(0xffdfbe, x, 79, z, 3.3, 2, 3.3)
      for (let h = 23; h < 68; h += 15) beam.box(red, x, h, 0, 4, 2.6, 21)
    }
  }
  for (const z of [-9, 9])
    for (let x = -280; x < 280; x += 7) {
      function top(a: number) {
        return 26 + 51 * Math.pow(Math.abs(a) > 140 ? (280 - Math.abs(a)) / 140 : a / 140, 2)
      }
      const h = top(x),
        next = top(x + 7)
      beam.box(red, x, (h + 18) / 2, z, 0.52, h - 18, 0.52)
      beam.box(
        red,
        x + 3.5,
        (h + next) / 2,
        z,
        Math.hypot(7, next - h) + 0.5,
        1.65,
        1.7,
        Math.atan2(next - h, 7)
      )
    }
  const mesh = beam.mesh()
  mesh.position.set(370, 0, -425)
  mesh.rotation.y = -0.11
  scene.add(mesh)
  return mesh
}

// A single point batch per moving landmark. The soft fringe is drawn in
// screen space so that distant bulbs remain legible through the mist.
function bulbs(parent: T.Object3D, values: number[], size: number) {
  const geo = new T.BufferGeometry()
  const data = new T.InterleavedBuffer(new Float32Array(values), 6)
  geo.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0))
  geo.setAttribute('tint', new T.InterleavedBufferAttribute(data, 3, 3))
  const mat = new T.ShaderMaterial({
    uniforms: { size: { value: size } },
    vertexShader: `
    attribute vec3 tint; uniform float size; varying vec3 rgb;
    void main(){
      vec4 v=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*v;
      rgb=tint*(1.-smoothstep(700.,1070.,-v.z));
      gl_PointSize=clamp(size/max(1.,-v.z),3.,21.);
    }`,
    fragmentShader: `
    varying vec3 rgb;
    void main(){
      float falloff=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(rgb*(.31*exp(-falloff*3.2)+1.75*exp(-falloff*falloff*32.)),1.);
    }`,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
  })
  const lights = new T.Points(geo, mat)
  parent.add(lights)
  return lights
}
function boardwalk(wheel: T.Object3D, bridge: T.Object3D) {
  const rim: number[] = [],
    cable: number[] = []
  for (let i = 0; i < 128; i++) {
    const a = (Math.PI * i) / 64
    const tint = [
      [1, 0.22, 0.13],
      [1, 0.58, 0.18],
      [0.08, 0.74, 1],
      [1, 0.15, 0.51],
    ][(i >> 3) % 4]
    for (const radius of [26, 23, 9]) {
      if (radius === 9 && i % 2) continue
      rim.push(Math.cos(a) * radius, Math.sin(a) * radius, 2.35, ...tint)
    }
  }
  for (let i = -280; i <= 280; i += 7) {
    const x = Math.abs(i)
    cable.push(i, 26 + 51 * Math.pow((x > 140 ? 280 - x : x) / 140, 2), 10.24, 1, 0.44, 0.12)
    cable.push(i, 20.22, 10.24, 0.45, 0.58, 1)
  }
  const leds = bulbs(wheel, rim, 1530),
    span = bulbs(bridge, cable, 2650)
  return (night: boolean) => {
    leds.visible = span.visible = night
  }
}

function gulls(scene: T.Scene) {
  const count = 22,
    random = rng(2038)
  const data = new Float32Array(count * 18)
  const geometry = new T.BufferGeometry()
  const vertices = new T.BufferAttribute(data, 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', vertices)
  const flock = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: 0x525367, side: T.DoubleSide }))
  flock.frustumCulled = false
  const circles = Array.from({ length: count }, (_, i) => ({
    x: 38 + random() * 44,
    z: 126 + random() * 26 - Math.floor(i / 7) * 73,
    y: 8 + random() * 8,
    phase: random() * 6.28,
    rad: 8 + random() * 20,
    rate: 0.14 + 0.12 * random(),
  }))
  scene.add(flock)
  return (time: number, night: boolean) => {
    flock.visible = !night
    if (night) return
    let i = 0
    for (const p of circles) {
      const a = p.phase + time * p.rate,
        s = Math.sin(a),
        c = Math.cos(a)
      const x = p.x + p.rad * c,
        z = p.z + p.rad * s,
        y = p.y + 1.3 * Math.sin(a * 2.75)
      const flap = 0.16 + 0.29 * Math.sin(time * 5.8 + p.phase) * Math.max(0, Math.cos(a * 2.1))
      for (const side of [-1, 1]) {
        vertices.setXYZ(i++, x - 0.113 * s, y, z + 0.113 * c)
        vertices.setXYZ(i++, x + 0.165 * s, y - 0.09, z - 0.165 * c)
        vertices.setXYZ(i++, x + 0.69 * c * side + 0.14 * s, y + flap, z + 0.69 * s * side - 0.14 * c)
      }
    }
    vertices.needsUpdate = true
  }
}
export function makeSky(scene: T.Scene) {
  const r = rng(92),
    noiseTex = new T.DataTexture(
      Uint8Array.from({ length: 256 * 256 }, () => r() * 256),
      256,
      256,
      T.RedFormat
    )
  noiseTex.minFilter = noiseTex.magFilter = T.LinearFilter
  noiseTex.wrapS = noiseTex.wrapT = T.RepeatWrapping
  noiseTex.needsUpdate = true
  const uniforms = { t: { value: 0 }, noiseMap: { value: noiseTex }, night: { value: 0 } }
  const sky = new T.Mesh(
    new T.SphereGeometry(1200, 40, 24),
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: skyFrag,
      uniforms,
      side: T.BackSide,
      depthWrite: false,
    })
  )
  sky.renderOrder = 100
  const ocean = oceanSurface(noise, uniforms)
  scene.add(sky, ocean)
  const wheel = pier(scene)
  const yachts = mooredYachts(scene)
  const sparkle = boardwalk(wheel, bridge(scene)),
    birds = gulls(scene)
  for (let row = 0; row < 2; row++) {
    const geo = new T.PlaneGeometry(1550, 240, 200, 8)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i)
      const h =
        66 + Math.sin(x * 0.018) * 26 + Math.sin(x * 0.051 + row) * 10 + Math.cos(x * 0.0074) * 32 + r() * 13
      pos.setXYZ(i, x, ((y + 120) / 240) * h - 20, 32 * r() - 16 + Math.sin(x * 0.04) * 30)
    }
    geo.computeVertexNormals()
    const mountains = new T.Mesh(
      geo,
      new T.MeshLambertMaterial({ color: row ? 0x706481 : 0x6a8894, side: T.DoubleSide })
    )
    mountains.position.set(500, 0, row ? -738 : 740)
    scene.add(mountains)
  }
  return (time: number, cam: T.Object3D, night = false) => {
    sky.position.copy(cam.position)
    uniforms.t.value = time
    wheel.rotation.z = time * 0.029
    uniforms.night.value = night ? 1 : 0
    yachts(time, cam.position, night)
    sparkle(night)
    birds(time, night)
    wheel.material.emissive.setHex(night ? 0xff9057 : 0).multiplyScalar(0.24)
  }
}
