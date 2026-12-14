import * as T from 'three'
import { mod } from './motion.ts'
import { centers, lot, type Block } from './world.ts'
import { deliveries } from './delivery.ts'

export function makeLight(scene: T.Scene, renderer: T.WebGLRenderer) {
  const skyTex = new T.TextureLoader().load('/sky.webp')
  skyTex.wrapS = T.RepeatWrapping
  const uniforms = { photo: { value: skyTex }, dusk: { value: 0 } }
  const sky = new T.Mesh(
    new T.SphereGeometry(300, 64, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
    varying vec3 dir;
    void main(){
      dir=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `
    varying vec3 dir;
    uniform sampler2D photo;
    uniform float dusk;
    void main(){
      vec3 v=normalize(dir);
      float y=max(v.y,0.);
      vec2 uv=vec2(atan(v.z,v.x)/6.283185+.06,.5+asin(y)*.21);
      vec3 sampleColor=texture2D(photo,uv).rgb;
      float clouds=smoothstep(.065,.207,sampleColor.r-sampleColor.b*.76);
      vec3 cyan=mix(vec3(.93,.97,1.),vec3(.19,.71,.996),smoothstep(-.06,.27,y));
      cyan=mix(cyan,vec3(.08,.34,.86),smoothstep(.18,.89,y));
      vec3 evening=mix(vec3(1.,.692,.424),vec3(.574,.467,.811),smoothstep(.0,.4,y));
      evening=mix(evening,vec3(.19,.21,.57),smoothstep(.28,1.,y));
      vec3 col=mix(cyan,evening,dusk);
      col=mix(col,mix(vec3(1.),vec3(1.,.833,.747),dusk),clouds*smoothstep(0.,.085,y)*.97);
      float glow=max(0.,dot(v,normalize(vec3(-.86,mix(.66,.19,dusk),-.34))));
      col+=vec3(1.,.68,.36)*pow(glow,17.)*(.14+dusk*.42)+smoothstep(.998,.999,glow)*.68;
      gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  sky.renderOrder = -100
  const sun = new T.DirectionalLight(0xfff2dc, 2.05)
  const ambient = new T.HemisphereLight(0xfffaff, 0xc9c1dc, 1.82)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const size = matchMedia('(pointer:coarse)').matches ? 2048 : 4096
  sun.shadow.mapSize.set(size, size)
  sun.shadow.normalBias = 0.019
  sun.shadow.bias = -0.000145
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -32, right: 32, bottom: -32, top: 32, near: 1, far: 155 })
  sun.shadow.camera.updateProjectionMatrix()
  const fog = (scene.fog = new T.FogExp2(0xa2d8fb, 0.0105))
  const rim = new T.DirectionalLight(0xffefd1, 0.58)
  rim.position.set(4, 3, -6)
  scene.add(sun, sun.target, ambient, sky, rim)
  const c = (a: number, b: number, k: number) => new T.Color(a).lerp(new T.Color(b), k)
  let prev = -1
  return (eye: T.Vector3, look: T.Vector3, k: number) => {
    sky.position.copy(eye)
    sun.target.position.set(Math.round(look.x * 2) / 2, 0, Math.round(look.z * 2) / 2)
    sun.position.set(-34 - 19 * k, 52 - 22 * k, 26 - 39 * k).add(sun.target.position)
    if (prev === k) return
    prev = k
    sun.color.copy(c(0xfff1d4, 0xffa15f, k))
    sun.intensity = 2.32 + 0.3 * k
    ambient.color.copy(c(0xf0f9ff, 0xffc2de, k))
    ambient.groundColor.copy(c(0xc9c1dc, 0xb7a6ea, k))
    ambient.intensity = 1.58 - 0.53 * k
    rim.intensity = 0.62 - 0.38 * k
    uniforms.dusk.value = k
    fog.color.copy(c(0xb2e2ff, 0xffba9e, k))
  }
}

function boxes(root: T.Group, shadows = false) {
  const list: { c: number; m: T.Matrix4 }[] = []
  const frame = new T.Object3D()
  return {
    put: (c: number, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0) => {
      frame.position.set(x, y, z)
      frame.scale.set(w, h, d)
      frame.rotation.z = rz
      frame.updateMatrix()
      list.push({ c, m: frame.matrix.clone() })
    },
    end: () => {
      const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), list.length)
      list.forEach(({ c, m }, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new T.Color(c))
      })
      mesh.receiveShadow = true
      mesh.castShadow = shadows
      root.add(mesh)
    },
  }
}
export function buildOutskirts(
  root: T.Group,
  plant: (r: T.Group, x: number, z: number, s: number, pink: boolean) => void,
  block: Block,
) {
  let seed = 99
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const { put, end } = boxes(root)
  const parkedLights = deliveries(root, block)
  const trees = new T.Group()
  for (const x of centers)
    for (const z of centers)
      if (lot(x, z) === 'homes') {
        for (const dx of [-4.5, 4.5]) {
          const scale = 0.94 + 0.33 * rand()
          plant(trees, x + dx, z, scale, rand() < 0.18)
          block(x + dx, z, 0.43 * scale, 0.43 * scale, 6.35 * scale)
        }
      }
  for (let i = -80; i <= 80; i += 5) {
    for (const x of [-101, 67]) plant(trees, x + rand() * 1.6, i, 1.1 + rand() * 0.6, rand() < 0.3)
    plant(trees, i, 67, 1 + rand() * 0.5, rand() < 0.3)
  }
  // Batch the repeated garden and embankment trees.
  trees.updateMatrixWorld(true)
  const byModel = new Map<string, T.Mesh[]>()
  trees.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const key = obj.geometry.uuid + '_' + obj.material.uuid
    if (!byModel.has(key)) byModel.set(key, [])
    byModel.get(key)!.push(obj)
  })
  for (const group of byModel.values()) {
    const mesh = new T.InstancedMesh(group[0].geometry, group[0].material, group.length)
    group.forEach((item, i) => mesh.setMatrixAt(i, item.matrixWorld))
    mesh.receiveShadow = mesh.castShadow = true
    root.add(mesh)
  }
  put(0x8bb96c, 85, -0.64, 0, 300, 1, 340)
  put(0x8bb96c, -164, -0.64, 0, 130, 1, 340)
  // A river below the path with glints of reflected light and two bridges.
  const water = new T.Mesh(
    new T.PlaneGeometry(36, 400),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, dusk: { value: 0 } },
      vertexShader: `
    varying vec3 world;
    void main(){
      world=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
      fragmentShader: `
    varying vec3 world;
    uniform float time;
    uniform float dusk;
    void main(){
      vec3 look=normalize(world-cameraPosition);
      vec2 p=world.xz;
      float ripple=sin(13.1*p.x+time*1.32+sin(p.y*1.63))*.46
        +sin(8.7*p.x-time*1.13+sin(p.y*2.8+p.x))*.36
        +sin(2.6*p.x+time*.79+sin(p.y*.71))*.18;
      float rim=pow(1.+look.y,3.);
      vec3 blue=mix(vec3(.19,.7,.82),vec3(.69,.91,.97),rim);
      vec3 amber=mix(vec3(.31,.39,.66),vec3(1.,.68,.54),rim);
      float path=pow(max(0.,dot(normalize(look.xz),normalize(vec2(-1.,-.41)))),22.);
      float fade=1.-smoothstep(28.,82.,distance(world,cameraPosition));
      ripple*=fade;
      vec3 col=mix(blue,amber,dusk)+.055*ripple;
      col+=path*mix(vec3(.25),vec3(1.,.53,.22),dusk)*(.54+ripple*.7);
      col+=smoothstep(.77,.92,ripple)*(.45+path);
      gl_FragColor=vec4(pow(max(vec3(0.),col),vec3(2.2)),1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(-82, -2.17, 0)
  root.add(water)
  for (const x of [-64, -99]) {
    put(0xadb3a7, x, -1.15, 0, 1, 2.28, 350)
    for (let z = -70; z < 70; z += 2) {
      put(0xf6eedb, x, 0.46, z, 0.105, 0.91, 0.105)
      for (const y of [0.49, 0.9]) put(0xedf7ec, x, y, z + 1, 0.07, 0.07, 2)
    }
  }
  for (const z of [-43, 53]) {
    put(0xd9d2bf, -81, -0.28, z, 36, 0.5, 5)
    for (const x of [-95, -88, -81, -74, -67]) put(0xb9b7ad, x, -1.4, z, 0.8, 2.5, 3)
    for (const side of [z - 2.45, z + 2.45]) {
      put(0xd45038, -81, 0.95, side, 36, 0.17, 0.22)
      for (let x = -99; x < -63; x++) put(0xad4432, x, 0.5, side, 0.1, 1, 0.12)
    }
  }
  // Beyond the low wooden houses, a second ring of larger apartment buildings.
  for (let x = -145; x <= 145; x += 11)
    for (let z = -145; z <= 145; z += 12) {
      if ((Math.abs(z) < 76 && Math.abs(x) < 76) || (x < -64 && x > -106)) continue
      const h = 5 + rand() ** 2 * 20
      const w = rand() * 3 + 6
      put([0xe4d9c9, 0xf0ebdf, 0xf3dfbf, 0xd0d9df][Math.floor(rand() * 4)], x, h / 2 - 0.15, z, w, h, 8)
      put(0xe9eaee, x + 1, h + 0.4, z, 2, 1.1, 3)
      for (let m = 2; m < h - 0.6; m += 3) {
        put(0x89a6b7, x, m, z, w + 0.08, 1, 8.1)
        put(0xfaf8e9, x, m - 0.69, z, w + 0.53, 0.28, 8.45)
      }
      for (let dx = -2; dx <= 2; dx += 2) put(0xdddaca, x + dx, h / 2, z, 0.26, h, 8.18)
    }
  end()
  // Painted, overlapping mountain silhouettes.
  const mountains: T.MeshBasicMaterial[] = []
  for (let row = 0; row < 3; row++) {
    const verts: number[] = [],
      idx: number[] = []
    for (let i = 0; i <= 384; i++) {
      const a = (i * Math.PI) / 192
      const r = 184 + row * 29
      const h =
        16 +
        row * 12 +
        6 * Math.sin(a * 8 + row) +
        4 * Math.cos(a * 17 + row) +
        rand() * 3 +
        11 * Math.sin(a * 4)
      for (const height of [-10, h]) verts.push(Math.sin(a) * r, height, Math.cos(a) * r)
      const n = i * 2
      if (i) idx.push(n - 2, n - 1, n, n, n - 1, n + 1)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    geo.setIndex(idx)
    const mesh = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ side: T.DoubleSide, color: [0x8bc3db, 0x9acbe9, 0xa4d8f4][row], fog: false }),
    )
    mountains.push(mesh.material)
    root.add(mesh)
  }
  const railway = boxes(root, true),
    b = railway.put
  b(0xc5c2b7, 0, 3.9, -67, 310, 0.7, 4.5)
  for (const z of [-66.2, -67.8]) b(0x677481, 0, 4.36, z, 310, 0.16, 0.14)
  for (let x = -143; x <= 143; x += 11) {
    b(0xc4c4bd, x, 1.8, -67, 1.2, 4, 3.2)
    b(0x63717a, x, 6.6, -68.7, 0.13, 5.1, 0.14)
    b(0x63717a, x, 9, -67, 0.13, 0.14, 3.7)
  }
  b(0x45556c, 0, 8.73, -67, 310, 0.04, 0.04)
  b(0xebdfca, 30, 4.25, -63.9, 32, 1, 3)
  b(0x2f827e, 30, 8.2, -64, 33, 0.32, 4.5)
  for (let x = 14; x <= 46; x += 4) b(0x7b807d, x, 4, -63.7, 0.22, 8, 0.22)
  b(0xfff8ee, 30, 1.94, -64.4, 12, 3.88, 3)
  b(0x28434f, 30, 1.45, -62.85, 6, 2.95, 0.2)
  b(0x2d9186, 30, 3.88, -63, 14, 0.26, 2)
  block(30, -63.6, 12, 1.9, 4)
  block(30, -63.7, 33, 1.8, 8.2)
  for (const dir of [-1, 1]) {
    const x = 30 + dir * 4.44
    b(0x596567, x, 1.42, -62.81, 2.28, 2.85, 0.17)
    b(0x83afc6, x, 1.78, -62.7, 2.03, 1.62, 0.12)
    b(0x49636d, x, 1.79, -62.6, 0.07, 1.65, 0.06)
    b(0xffefcf, x, 1.02, -62.6, 2.37, 0.12, 0.44)
    for (let j = 0; j < 3; j++) {
      b(0x2b8c8a, 30 + dir * (0.6 + j * 0.95), 0.65, -62.41, 0.38, 1.29, 0.66)
      b(0xb6e7dc, 30 + dir * (0.6 + j * 0.95), 0.96, -62.06, 0.32, 0.29, 0.05)
      b(0xffde65, 30 + dir * (0.6 + j * 0.95), 1.33, -62.24, 0.25, 0.04, 0.31)
    }
    b(0x7ca9ac, 30 + dir * 1.44, 2.13, -62.73, 2.8, 1.19, 0.11)
    b(0x277479, 30 + dir * 2.9, 1.41, -62.62, 0.19, 2.82, 0.27)
    b(0xffdb65, 30 + dir * 1.94, 2.54, -62.54, 1.18, 0.26, 0.12)
  }
  b(0xffd55f, 30, 0.016, -61.7, 7, 0.03, 0.44)
  block(30, -62.35, 5.88, 0.66, 1.38)
  for (let x = 14; x < 46; x += 0.43) b(0x8ba2a2, x, 5.17, -62.5, 0.047, 0.99, 0.06)
  b(0x517573, 30, 5.62, -62.51, 32, 0.088, 0.096)
  b(0x517573, 30, 4.93, -62.51, 32, 0.088, 0.096)
  railway.end()
  const sign = document.createElement('canvas')
  sign.width = 768
  sign.height = 128
  const ctx = sign.getContext('2d')!
  ctx.fillStyle = '#1e625f'
  ctx.fillRect(0, 0, 768, 128)
  ctx.font = 'bold 62px sans-serif'
  ctx.fillStyle = 'white'
  ctx.textAlign = 'center'
  ctx.fillText('海 風 駅   •   UMIKAZE', 384, 89)
  const tex = new T.CanvasTexture(sign)
  tex.colorSpace = T.SRGBColorSpace
  const board = new T.Mesh(new T.PlaneGeometry(5.4, 0.9), new T.MeshBasicMaterial({ map: tex }))
  board.position.set(30, 3.47, -61.95)
  root.add(board)
  const train = new T.Group(),
    cars = boxes(train),
    q = cars.put
  for (let i = -2; i <= 2; i++) {
    const x = i * 13.3
    q(0xfff4d7, x, 6.16, -67, 13, 2.85, 2.68)
    q(0x227572, x, 5.35, -67, 13.07, 1.08, 2.71)
    q(0xf89849, x, 5.86, -67, 13.08, 0.12, 2.73)
    q(0x757b7d, x, 7.6, -67, 12.8, 0.2, 2.6)
    q(0xadaeab, x, 7.79, -67, 4, 0.25, 1.54)
    q(0x364e5e, x, 6.62, -67, 13.08, 1, 2.14)
    for (let j = -5; j <= 5; j++) {
      if (Math.abs(j) === 3) q(0x238382, x + j * 1.1, 6, -67, 1, 2.3, 2.74)
      q(0x244961, x + j * 1.1, 6.6, -67, 0.81, 1, 2.77)
      q(0x95c6da, x + j * 1.1, 6.89, -67, 0.72, 0.23, 2.78)
    }
    for (const dx of [-4, 4]) q(0x324053, x + dx, 4.67, -67, 2.5, 0.61, 2.25)
  }
  cars.end()
  root.add(train)
  const day = mountains.map((m) => m.color.clone())
  const night = [0xc98fa5, 0xe4a0a3, 0xf9b18c].map((c) => new T.Color(c))
  return (t: number, dusk: number) => {
    parkedLights(dusk)
    train.position.x = mod(10 * t + 130, 350) - 175
    water.material.uniforms.time.value = t
    water.material.uniforms.dusk.value = dusk
    mountains.forEach((m, i) => m.color.lerpColors(day[i], night[i], dusk))
  }
}
