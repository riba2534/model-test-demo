import { GridHelper, Material, Mesh, Object3D, Sprite, Texture } from 'three'

export function free(root: Object3D) {
  const mats = new Set<Material>()
  const textures = new Set<Texture>()
  root.traverse((obj) => {
    if (!(obj instanceof Mesh || obj instanceof Sprite || obj instanceof GridHelper)) return
    obj.geometry.dispose()
    if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m))
    else mats.add(obj.material)
  })
  mats.forEach((mat) => {
    for (const v of Object.values(mat)) if (v instanceof Texture) textures.add(v)
    mat.dispose()
  })
  textures.forEach((t) => t.dispose())
}

export function fadeGhost(root: Object3D) {
  // Wheels share a finish with the body. Test the original opacity before changing any material.
  const opaque = new Set<Material>()
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    if (obj.material.transparent) obj.visible = false
    else opaque.add(obj.material)
  })
  opaque.forEach((m) => {
    m.transparent = true
    m.opacity = 0.43
    m.depthWrite = false
    m.forceSinglePass = true
  })
}
