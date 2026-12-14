import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { ease, clamp, lerp, mod } from './motion.ts'

function solid(parent: T.Object3D, geo: T.BufferGeometry, color: number, x: number, y: number, z: number) {
  const part = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: 0.44 }))
  part.position.set(x, y, z)
  parent.add(part)
  return part
}
function box(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0.025,
) {
  return solid(parent, new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z)
}
function ball(parent: T.Object3D, color: number, x: number, y: number, z: number, r: number) {
  return solid(parent, new T.SphereGeometry(r, 24, 16), color, x, y, z)
}
function stage() {
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xfff1d9, 2.4)
  key.position.set(-3, 5, 4)
  scene.add(key, new T.HemisphereLight(0xfffffa, 0xffcfe0, 1.9))
  return scene
}

// The live view of the destination fills the opening as the camera passes through.
export function anywhereDoor() {
  const scene = stage(),
    cam = new T.PerspectiveCamera(48, 1, 0.03, 45)
  const pink = 0xff79ad,
    trim = 0xffa6ca,
    edge = 0xc8437e,
    gold = 0xffcd53
  const door = new T.Group(),
    hinge = new T.Group()
  scene.add(door)
  door.add(hinge)
  hinge.position.x = 0.644
  const shade = new T.MeshBasicMaterial({
    color: 0x365396,
    transparent: true,
    opacity: 0.91,
    depthWrite: false,
  })
  for (const s of [-1, 1]) {
    box(door, edge, s * 0.725, 0, 0, 0.17, 2.65, 0.24)
    box(door, trim, s * 0.725, 0, 0.12, 0.14, 2.61, 0.045)
    box(door, pink, s * 0.725, 0, 0.145, 0.09, 2.57, 0.025)
    box(door, pink, 0, s * 1.27, 0, 1.72, 0.136, 0.37)
    box(door, trim, 0, s * 1.335, 0, 1.8, 0.051, 0.394)
    for (const side of [true, false]) {
      const curtain = new T.Mesh(new T.PlaneGeometry(40, 40), shade)
      curtain.position.set(side ? s * 20.65 : 0, side ? 0 : s * 21.24, -0.02)
      door.add(curtain)
    }
  }
  box(hinge, 0xf070a5, -0.644, 0, 0, 1.292, 2.437, 0.126)
  for (const s of [-1, 1]) {
    box(hinge, pink, -0.644, 0, s * 0.066, 1.172, 2.295, 0.056)
    box(hinge, trim, -0.644, 1.15, s * 0.093, 1.177, 0.032, 0.024)
    box(hinge, edge, -0.644, -1.15, s * 0.093, 1.177, 0.032, 0.024)
    box(hinge, edge, -1.12, -0.07, s * 0.107, 0.113, 0.23, 0.045)
    ball(hinge, gold, -1.12, -0.045, s * 0.215, 0.097)
    ball(hinge, gold, -1.12, -0.045, s * 0.143, 0.061)
  }
  return (renderer: T.WebGLRenderer, aspect: number, u: number) => {
    const pass = ease(clamp((u - 0.44) / 0.56, 0, 1))
    hinge.rotation.y = 1.88 * ease(clamp((u - 0.12) / 0.57, 0, 1))
    door.rotation.y = -0.24 * (1 - pass)
    shade.opacity = 0.88 * (1 - pass)
    cam.aspect = aspect
    cam.updateProjectionMatrix()
    cam.position.z = lerp(Math.max(3.65, 2.13 / aspect) - 0.46 * u, 0.065, pass)
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(scene, cam)
    renderer.autoClear = true
  }
}

function dial() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 384
  const c = canvas.getContext('2d')!
  c.translate(192, 192)
  c.fillStyle = '#fffced'
  c.fillRect(-192, -192, 384, 384)
  c.font = 'bold 42px serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#1e375b'
  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI) / 30
    c.save()
    c.rotate(a)
    c.fillRect(-2, -178, 4, i % 5 ? 8 : 18)
    c.restore()
    if (i % 5 === 0) c.fillText(String(i / 5 || 12), 133 * Math.sin(a), -133 * Math.cos(a))
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.Mesh(new T.CircleGeometry(1, 48), new T.MeshBasicMaterial({ map }))
}

export function timeMachine() {
  const scene = stage(),
    cam = new T.PerspectiveCamera(48, 1, 0.03, 130)
  const time = { value: 0 },
    ratio = { value: 1 }
  const tunnel = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { time, ratio },
      vertexShader: `varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    varying vec2 v;uniform float time,ratio;
    void main(){
      vec2 p=v*vec2(ratio,1.)-vec2(.13*sin(time),.22);
      float r=max(length(p),.025),a=atan(p.y,p.x);
      float z=2.8/r+time*4.;
      float wave=sin(3.*a+.77*z+sin(a*4.+time)*.8);
      float star=pow(.5+.5*sin(52.*a+3.*wave+z*.13),34.);
      vec3 col=mix(vec3(.09,.14,.5),vec3(.24,.72,1.),.51+.42*wave);
      col+=vec3(.51,.63,.69)*pow(.5+.5*cos(z*2.2+wave),7.)*.58;
      col+=.26*star+vec3(.47,.22,.42)*max(0.,sin(z*.67-a*2.));
      gl_FragColor=vec4(mix(vec3(1.),col,smoothstep(.09,.65,r)),1.);
    }`,
    }),
  )
  tunnel.frustumCulled = false
  tunnel.renderOrder = -10
  scene.add(tunnel)
  const face = dial()
  const clocks = Array.from({ length: 15 }, (_, i) => {
    const clock = new T.Group()
    scene.add(clock)
    clock.add(face.clone())
    solid(clock, new T.TorusGeometry(1, 0.075, 10, 48), [0xff3756, 0xffb811, 0x42ced1][i % 3], 0, 0, 0)
    const hand = new T.Group()
    clock.add(hand)
    box(hand, 0x253862, 0, 0.36, 0.03, 0.052, 0.85, 0.035)
    box(clock, 0x283c64, 0.21, 0.13, 0.062, 0.072, 0.56, 0.06).rotation.z = -1
    ball(clock, 0xea4048, 0, 0, 0.076, 0.085)
    return { clock, hand }
  })
  const craft = new T.Group()
  scene.add(craft)
  const blue = 0x2866bc,
    yellow = 0xffca40,
    cream = 0xffed96,
    red = 0xd72c53
  box(craft, blue, 0, 0, 0, 3.06, 0.21, 2.71, 0.1)
  box(craft, 0x85d6fd, 0, 0.109, 0, 3.04, 0.085, 2.69)
  for (const s of [-1, 1]) {
    box(craft, blue, 1.37 * s, 0.23, 0, 0.18, 0.19, 2.33, 0.075)
    box(craft, cream, 1.23 * s, 0.42, 0.43, 0.22, 0.51, 1.17)
    for (let i = 0; i < 3; i++) {
      box(craft, blue, 1.23 * s, 0.675, 0.04 + i * 0.37, 0.146, 0.044, 0.148)
      box(craft, yellow, 1.23 * s, 0.797, 0.04 + i * 0.37, 0.038, 0.24, 0.038)
      ball(craft, red, 1.23 * s, 0.938, 0.04 + i * 0.37, 0.069)
    }
  }
  box(craft, red, 0, 0.432, -0.89, 1.64, 0.54, 0.54, 0.13)
  for (let i = 0; i < 4; i++) box(craft, 0xe34165, (i - 1.5) * 0.38, 0.898, -1.025, 0.39, 1.3, 0.264, 0.121)
  box(craft, yellow, 0, 0.39, 1.046, 1.53, 0.465, 0.419)
  box(craft, cream, 0, 0.41, 1.259, 1.4, 0.28, 0.04)
  box(craft, 0x43598a, 0, 0.64, 1.04, 1.36, 0.05, 0.344)
  for (let i = 0; i < 9; i++) {
    box(craft, [0xff5957, 0xffd65e, 0x85ffeb][i % 3], (i - 4) * 0.143, 0.682, 1, 0.11, 0.056, 0.106)
    box(craft, 0xcaa04e, (i - 4) * 0.109, 0.415, 1.284, 0.05, 0.133, 0.015)
  }
  const stem = new T.CatmullRomCurve3([
    new T.Vector3(-1.28, 0.15, -0.66),
    new T.Vector3(-1.28, 1.86, -0.66),
    new T.Vector3(-1.17, 2.23, -0.57),
    new T.Vector3(-0.56, 2.33, -0.31),
  ])
  solid(craft, new T.TubeGeometry(stem, 32, 0.036, 10, false), yellow, 0, 0, 0)
  ball(craft, yellow, -0.47, 2.335, -0.26, 0.22).scale.set(1.33, 0.44, 0.8)
  ball(craft, 0xfffee5, -0.47, 2.273, -0.26, 0.185).scale.set(1.26, 0.3, 0.74)
  const riders = new T.Group()
  riders.position.y = 0.157
  craft.add(riders)
  return {
    riders,
    render(renderer: T.WebGLRenderer, aspect: number, t: number) {
      time.value = t
      ratio.value = aspect
      cam.aspect = aspect
      cam.fov = aspect < 0.9 ? 58 : 48
      cam.updateProjectionMatrix()
      cam.position.set(0, 1.96, Math.max(4.17, 2.94 / aspect) + 0.39 * Math.cos(t))
      cam.lookAt(0, 1.025, 0)
      clocks.forEach(({ clock, hand }, i) => {
        const a = i * 2.4 + 0.28 * t
        const d = mod(i * 1.83 - t * 5.1, 27)
        clock.position.set(4.7 * Math.sin(a), 2.15 + 3.83 * Math.cos(a), 2.32 - d)
        clock.rotation.set(0.38 * Math.cos(a), -0.72 * Math.sin(a), a * 0.88)
        hand.rotation.z = -t * 5 + i
      })
      craft.rotation.set(
        0.066 * Math.cos(2 * t),
        0.64 * Math.sin(t * 1.07 - 0.45),
        0.093 * Math.cos(t * 1.63),
      )
      craft.position.y = 0.094 * Math.sin(t * 3.22)
      renderer.render(scene, cam)
    },
  }
}
