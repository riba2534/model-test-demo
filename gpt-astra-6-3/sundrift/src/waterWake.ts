import * as T from 'three'
import { type Boat, moorings, waterY } from './bay'
import type { Game } from './game'
import { type Point, rng } from './world'
import { swell } from './waterOcean'
import { yachtHeading } from './waterYachts'

// One instanced pass draws hull contact shadows, froth and circular ripples.
// Deform each patch to the same two waves as the ocean, even after the source
// has moved on. World-space noise keeps successive stamps from sliding.
function wakeLayer(scene: T.Scene) {
  const random = rng(128)
  const texture = new T.DataTexture(
    Uint8Array.from({ length: 128 * 128 }, () => random() * 256),
    128,
    128,
    T.RedFormat
  )
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  const clock = { value: 0 },
    night = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { t: clock, night, foamMap: { value: texture } },
    transparent: true,
    depthWrite: false,
    vertexShader:
      swell +
      `
   uniform float t;
   attribute vec4 patchPose;
   attribute vec4 params;
   varying vec2 coord;
   varying vec2 world;
   varying vec2 style;
   void main(){
     coord=position.xy*2.;
     vec2 dir=patchPose.zw;
     vec2 p=patchPose.xy+dir*position.x*params.x+vec2(dir.y,-dir.x)*position.y*params.y;
     world=p;
     style=params.zw;
     vec3 loc=vec3(p.x,surfaceHeight(p,t)+.031,p.y);
     gl_Position=projectionMatrix*viewMatrix*vec4(loc,1.);
   }`,
    fragmentShader: `
   uniform sampler2D foamMap;
   uniform float night;
   uniform float t;
   varying vec2 coord;
   varying vec2 world;
   varying vec2 style;
   void main(){
    float r=length(coord);
    if(r>1.||world.x<40.5)discard;
    float f=style.x;
    vec3 color=mix(vec3(.86,.966,.968),vec3(.165,.415,.62),night);
    float opacity;
    if(f<.5){
      color=vec3(.004,.036,.048);
      opacity=1.-smoothstep(.34,1.,r);
    }else{
      float grit=texture2D(foamMap,(world*14.8+t*.89)/128.).r;
      float bubbles=texture2D(foamMap,(world*4.56+vec2(.31,-.73)*t)/128.).r;
      float n=grit*.39+bubbles*.61;
      if(f>1.5){
       float d=abs(r-.728+.038*(bubbles-.5));
       opacity=(1.-smoothstep(.005,.095,d))*(.42+.58*n);
       opacity+=.32*(1.-smoothstep(.01,.051,abs(d-.148)));
      }else{
       opacity=(1.-smoothstep(.16,.98,r-.17*n))*(.18+.82*smoothstep(.24,.7,n));
      }
    }
    gl_FragColor=vec4(color,style.y*opacity);
    #include <colorspace_fragment>
   }`,
  })
  const base = new T.PlaneGeometry(1, 1, 4, 6),
    geometry = new T.InstancedBufferGeometry()
  const capacity = 840
  const pose = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4).setUsage(T.DynamicDrawUsage)
  const params = new T.InstancedBufferAttribute(new Float32Array(4 * capacity), 4).setUsage(T.DynamicDrawUsage)
  geometry.setIndex(base.index)
  geometry.setAttribute('position', base.getAttribute('position'))
  geometry.setAttribute('patchPose', pose)
  geometry.setAttribute('params', params)
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Foam and ripples'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  let count = 0
  function stamp(
    x: number,
    z: number,
    yaw: number,
    width: number,
    length: number,
    kind: number,
    alpha: number
  ) {
    if (count >= capacity || alpha < 0.008) return
    pose.setXYZW(count, x, z, Math.cos(yaw), -Math.sin(yaw))
    params.setXYZW(count, width, length, kind, alpha)
    count++
  }
  function flush(t: number, dark: boolean) {
    geometry.instanceCount = count
    mesh.visible = count > 0
    if (count) {
      pose.needsUpdate = params.needsUpdate = true
      clock.value = t
      night.value = +dark
    }
    count = 0
  }
  return { stamp, flush }
}

// Droplets follow ballistic arcs. Position and radius are streamed through
// fixed buffers, and the oldest particle is recycled first under heavy load.
function sprayLayer(scene: T.Scene) {
  const cap = 560
  const pool = Array.from({ length: cap }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, born: -2, size: 0 }))
  let next = 0,
    expires = -1
  const positions = new T.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage)
  const attrs = new T.BufferAttribute(new Float32Array(cap * 2), 2).setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry().setAttribute('position', positions).setAttribute('particle', attrs)
  const night = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { night },
    vertexShader: `
  attribute vec2 particle;
  varying float strength;
  void main(){
   vec4 mv=viewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*mv;
   gl_PointSize=clamp(particle.x*projectionMatrix[1][1]*288./max(.3,-mv.z),1.,32.);
   strength=particle.y*smoothstep(.4,1.6,-mv.z);
  }`,
    fragmentShader: `
  varying float strength;
  uniform float night;
  void main(){
   vec2 uv=gl_PointCoord-.5;
   float d=length(vec2(uv.x*1.26,uv.y));
   float fog=1.-smoothstep(.0,.49,d);
   float mist=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   float a=fog*(.32+.44*mist)+.36*(1.-smoothstep(.02,.12,d));
   gl_FragColor=vec4(mix(vec3(.95,.984,1.),vec3(.28,.58,.91),night),a*strength);
   #include <colorspace_fragment>
  }`,
  })
  const mesh = new T.Points(geometry, material)
  mesh.name = 'Sea spray'
  mesh.renderOrder = 2
  mesh.frustumCulled = false
  scene.add(mesh)
  function emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number, size: number) {
    expires = t + 1.1
    const p = pool[next]
    next = (next + 1) % cap
    p.x = x
    p.y = y
    p.z = z
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.born = t
    p.size = size
  }
  function flush(t: number, dark: boolean) {
    if (t > expires) {
      mesh.visible = false
      geometry.setDrawRange(0, 0)
      return
    }
    let count = 0
    for (const p of pool) {
      const age = t - p.born
      if (age < 0 || age > 1.1) continue
      const x = p.x + age * p.vx,
        z = p.z + age * p.vz,
        y = p.y + age * (p.vy - 6.2 * age)
      if (y < waterY(x, z, t)) continue
      positions.setXYZ(count, x, y, z)
      attrs.setXY(count++, p.size * (1 + age * 0.95), 1 - age / 1.1)
    }
    mesh.visible = count > 0
    geometry.setDrawRange(0, count)
    if (count) {
      night.value = +dark
      positions.needsUpdate = attrs.needsUpdate = true
    }
  }
  return { emit, flush }
}

type Trail = Point & { born: number; yaw: number; strength: number; ring: boolean }
type Source = Point & { at: number; splash: number; amount: number }
export function makeWake(scene: T.Scene) {
  const foam = wakeLayer(scene),
    spray = sprayLayer(scene),
    random = rng(5112)
  const marks: Trail[] = []
  const sources = new WeakMap<Boat, Source>()
  let prev = -1,
    swimming = false,
    lastRipple = -1

  function splash(p: Point, time: number, size: number) {
    marks.push({ x: p.x, z: p.z, yaw: 0, strength: size, born: time, ring: true })
    const water = waterY(p.x, p.z, time)
    for (let i = 0; i < size * 83; i++) {
      const a = random() * 2 * Math.PI,
        c = Math.cos(a),
        s = Math.sin(a),
        r = 0.37 + size * random() * 0.76
      const v = size * (1.35 + random() * 5.68)
      spray.emit(
        p.x + c * r,
        water + 0.09,
        p.z + s * r,
        c * v,
        size * (1 + random() * 4.96),
        s * v,
        time,
        0.07 + random() * 0.28
      )
    }
  }
  function boat(b: Boat, t: number, dt: number, d: number, main: boolean) {
    if (d > 110 ** 2) return
    const { x, z, yaw, lift } = b
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw)
    foam.stamp(x + sn * 0.32, z + cs * 0.32, yaw, 2.72 + lift, 5.68 + lift, 0, 0.53 / (1 + lift))
    let state = sources.get(b)
    if (!state) {
      state = { at: -1, x, z, splash: 0, amount: 0 }
      sources.set(b, state)
    }
    if (b.splash > 0.28 && b.splash > state.splash + 0.19) splash(b, t, main ? 1.1 : 0.9)
    state.splash = b.splash
    const speed = Math.abs(b.speed)
    if (lift > 0.12 || speed < 0.94) {
      state.at = -1
      return
    }
    const strength = Math.min(1, speed / 24)
    const back = b.speed < 0 ? -1 : 1
    // Distance-based interpolation also fills gaps at low frame rates. Do
    // not bridge teleports back to the grid or the player's aerial jumps.
    const dist = Math.hypot(x - state.x, z - state.z)
    if (t - state.at >= 0.047 || dist >= 2.25) {
      const n = state.at < 0 || dist > 9 || t - state.at > 0.23 ? 1 : Math.max(1, Math.ceil(dist / 2.25))
      for (let i = 1; i <= n; i++)
        marks.push({
          x: state.x + ((x - state.x) * i) / n + sn * 1.22 * back,
          z: state.z + ((z - state.z) * i) / n + cs * 1.22 * back,
          yaw,
          strength,
          born: t,
          ring: false,
        })
      state.x = x
      state.z = z
      state.at = t
    }
    if (d > 58 ** 2) return
    state.amount += dt * (main ? 401 : 168) * strength * (b.boost ? 1.38 : 1)
    const y = waterY(x, z, t) + 0.13
    while (state.amount >= 1) {
      state.amount--
      const side = random() < 0.5 ? -1 : 1
      const wake = random() * 2.46 - 0.28
      const width = (0.51 + 0.24 * random()) * side
      const eject = (1.1 + random() * 4.22) * strength * side + b.steer * strength * 1.68
      const drag = b.speed * (0.39 + 0.52 * random())
      spray.emit(
        x + cs * width + sn * wake,
        y,
        z - sn * width + cs * wake,
        cs * eject - sn * drag,
        0.43 + strength * random() * 3.54,
        -sn * eject - cs * drag,
        t,
        0.042 + 0.34 * random() ** 2
      )
    }
  }

  return (g: Game, night: boolean) => {
    const { sea, time: t, walker } = g
    const view = sea.riding ? sea.boat : g.player
    const dt = prev < 0 ? 0 : Math.max(0, Math.min(0.12, t - prev))
    prev = t
    const range = (p: Point) => (p.x - view.x) ** 2 + (p.z - view.z) ** 2
    for (const p of moorings) if (range(p) < 98 ** 2) foam.stamp(p.x, p.z, yachtHeading, 6.43, 16.7, 0, 0.51)
    boat(sea.boat, t, dt, range(sea.boat), true)
    if (sea.racing) for (const rival of sea.rivals) boat(rival, t, dt, range(rival), false)
    if (sea.swimming) {
      if (!swimming) splash(walker, t, 0.66)
      if (!swimming || t - lastRipple > (Math.abs(walker.speed) > 0.3 ? 0.29 : 0.81)) {
        lastRipple = t
        marks.push({ x: walker.x, z: walker.z, yaw: 0, born: t, ring: true, strength: 0.38 })
      }
      foam.stamp(walker.x, walker.z, walker.yaw, 1.45, 2.62, 0, 0.32)
    }
    swimming = sea.swimming
    let keep = 0
    for (const m of marks) {
      const age = t - m.born
      if (age < 0 || age > 2.23 || range(m) > 113 ** 2) continue
      marks[keep++] = m
      const { x, z, yaw, strength } = m
      const a = Math.sqrt(strength) * (1 - age / 2.23) ** 1.52
      if (m.ring) {
        const diameter = 1.12 + age * strength * 7.12
        foam.stamp(x, z, 0, diameter, diameter, 2, a)
      } else {
        foam.stamp(x, z, yaw, 1.26 + 2.42 * age, 3.87 + 1.67 * age, 1, a * 0.88)
        const span = 0.67 + age * (1.52 + 1.74 * strength)
        for (const side of [-1, 1]) {
          const r = span * side
          foam.stamp(
            x + r * Math.cos(yaw),
            z - r * Math.sin(yaw),
            yaw + side * 0.134,
            0.89 + age * 0.97,
            4.59 + age,
            1,
            a * 0.83
          )
        }
      }
    }
    marks.length = keep
    foam.flush(t, night)
    spray.flush(t, night)
  }
}
