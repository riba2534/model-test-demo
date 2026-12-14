import * as T from 'three'
import { dist, ground, type Game, tokens } from './game'
import { rng } from './world'

export function effects(scene: T.Scene) {
  const anchor = new T.Group()
  const ring = new T.Mesh(new T.TorusGeometry(5.2, 0.086, 6, 80), new T.MeshBasicMaterial({ color: 0xffe775 }))
  ring.rotation.x = Math.PI / 2
  const wall = new T.Mesh(
    new T.CylinderGeometry(5.22, 5.22, 3.9, 64, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      vertexShader:
        'varying vec2 st; void main(){st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 st; void main(){gl_FragColor=vec4(1.,.75,.018,(.52+.09*sin(1420.*st.x))*pow(1.-st.y,2.7));}',
    })
  )
  wall.position.y = 1.95
  anchor.add(ring, wall)
  scene.add(anchor)
  const coins = tokens.map((p) => {
    const medal = new T.Group(),
      mat = new T.MeshStandardMaterial({
        color: 0xffbc22,
        emissive: 0xf2820a,
        emissiveIntensity: 0.55,
        metalness: 0.44,
        roughness: 0.26,
      })
    const shape = new T.Shape()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.24 : 0.52,
        a = (i * Math.PI) / 5 + Math.PI / 2
      shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    shape.closePath()
    const star = new T.Mesh(
      new T.ExtrudeGeometry(shape, { depth: 0.065, bevelSize: 0.012, bevelThickness: 0.012 }),
      mat
    )
    medal.add(new T.Mesh(new T.TorusGeometry(0.59, 0.046, 8, 32), mat), star)
    medal.position.set(p.x, 1.6, p.z)
    scene.add(medal)
    return medal
  })
  const r = rng(581)
  const dust = Array.from({ length: 44 }, () => ({ x: 0, y: 0, z: 0, life: 0 }))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!,
    gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,.35)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const smoke = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }),
    dust.length
  )
  smoke.frustumCulled = false
  scene.add(smoke)
  const dummy = new T.Object3D()
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    12
  )
  sparks.frustumCulled = false
  scene.add(sparks)
  const dir = new T.Vector3()
  const axis = new T.Vector3(0, 1, 0)
  return (g: Game, cam: T.Camera, dt: number) => {
    const hit = g.fight.impact
    const age = hit ? (g.time - hit.at) / 0.21 : 1
    sparks.visible = age < 1
    if (hit && sparks.visible) {
      sparks.material.color.setHex(hit.blocked ? 0x9fd9ff : 0xffd886)
      sparks.material.opacity = 0.9 * (1 - age)
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4,
          radius = (hit.heavy ? 0.67 : 0.49) * Math.sqrt(age) * (1 - i * 0.031)
        dir
          .set(Math.cos(a), Math.sin(a), 0.18 * Math.sin(a * 1.5))
          .normalize()
          .applyQuaternion(cam.quaternion)
        dummy.position
          .set(hit.x, ground(hit.x, hit.z) + 1.49 - age * age * 0.21, hit.z)
          .addScaledVector(dir, radius)
        dummy.quaternion.setFromUnitVectors(axis, dir)
        dummy.scale.set(0.009, 0.09 * (1 - age), 0.009)
        dummy.updateMatrix()
        sparks.setMatrixAt(i, dummy.matrix)
      }
      sparks.instanceMatrix.needsUpdate = true
    }
    const { goal, player: p } = g
    anchor.visible = !g.sea.racing && !!goal && dist(goal, p) < 260
    if (goal) {
      anchor.position.set(goal.x, ground(goal.x, goal.z) + 0.07, goal.z)
      anchor.scale.setScalar(g.jobs.id === 1 || g.jobs.id === 3 ? 0.35 : 1)
    }
    coins.forEach((m, i) => {
      m.visible = !g.data.found.includes(i) && dist(p, tokens[i]) < 135
      m.position.y = 1.56 + Math.sin(g.time * 3 + i) * 0.18
      m.rotation.y = g.time * 1.65
    })
    let j = 0,
      spawn = Math.abs(g.slip) > 0.165 && Math.abs(p.speed) > 6 ? 2 : 0
    for (const cloud of dust) {
      if (cloud.life <= 0 && spawn > 0) {
        const side = spawn === 1 ? -1 : 1
        cloud.x = p.x + Math.sin(p.yaw) * 1.6 + Math.cos(p.yaw) * side * 0.88
        cloud.z = p.z + Math.cos(p.yaw) * 1.6 - Math.sin(p.yaw) * side * 0.88
        cloud.y = 0.23
        cloud.life = 0.8 + r() * 0.36
        spawn--
      }
      if (cloud.life <= 0) continue
      cloud.life -= dt
      cloud.y += dt * 0.82
      dummy.position.set(cloud.x, cloud.y, cloud.z)
      dummy.quaternion.copy(cam.quaternion)
      dummy.scale.setScalar(Math.max(0, Math.sin(cloud.life * 2.5) * 2.8))
      dummy.updateMatrix()
      smoke.setMatrixAt(j++, dummy.matrix)
    }
    smoke.count = j
    smoke.instanceMatrix.needsUpdate = true
  }
}
