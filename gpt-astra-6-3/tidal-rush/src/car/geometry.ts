import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshPhongMaterial,
} from 'three'

export type Point = [number, number, number]
export type Paint = { rgb: Color, shine: number }
export const paint = (hex: number, shine = 0): Paint => ({ rgb: new Color(hex), shine })

// Neighbouring stations share normals lengthwise. The rails between strips
// remain hard creases, even when two strips use the same paint.
export class Panels {
  private positions: number[] = []
  private colors: number[] = []
  private coats: number[] = []
  private indices: number[] = []
  side = 1

  private vertex([x, y, z]: Point, { rgb, shine }: Paint) {
    this.positions.push(x * this.side, y, z)
    this.colors.push(rgb.r, rgb.g, rgb.b)
    this.coats.push(shine)
  }

  face(p: Paint, ...points: Point[]) {
    const first = this.coats.length
    for (const point of points) this.vertex(point, p)
    for (let i = 2; i < points.length; i++) this.indices.push(first, first+i-1, first+i)
  }

  strips(rows: Point[][], ...paints: Paint[]) {
    paints.forEach((color, j) => {
      for (let i = 0; i < rows.length; i++) {
        const k = this.coats.length
        this.vertex(rows[i][j], color)
        this.vertex(rows[i][j+1], color)
        if (i) this.indices.push(k-2, k-1, k, k, k-1, k+1)
      }
    })
  }

  // Extrude a profile parallel to any one axis.
  prism(p: Paint, delta: Point, ...points: Point[]) {
    const back: Point[] = points.map(([x,y,z]) => [x+delta[0],y+delta[1],z+delta[2]])
    this.face(p, ...points)
    this.face(p, ...back)
    points.forEach((v,i) => {
      const j = (i+1) % points.length
      this.face(p, v, points[j], back[j], back[i])
    })
  }

  geometry() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('coat', new Float32BufferAttribute(this.coats, 1))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    return geometry
  }
}

export const pearl = paint(0xf5ffff, .55)
export const yellow = paint(0xffcd12, .32)
export const glass = paint(0x061123, 1)
export const carbon = paint(0x161c28, .13)
export const cavity = paint(0x040812)
export const steel = paint(0x69738a, .4)
export const alloy = paint(0xb7c2cc, .55)

// Project the two pieces of the Tidal emblem onto a local panel.
export function mark(b: Panels, v: (u:number,v:number)=>Point) {
  b.face(pearl,v(.103,1),v(1,1),v(.872,.704),v(0,.704))
  b.face(pearl,v(.36,.704),v(.59,.704),v(.308,0),v(.076,0))
  b.face(yellow,v(.641,.593),v(.923,.593),v(.667,0),v(.436,0))
}

// Clearcoat with a procedural sky, horizon and softbox highlights. No cube
// capture, texture load or additional render pass as the car turns.
export function lacquer() {
  const material = new MeshPhongMaterial({
    side: DoubleSide, vertexColors: true, shininess: 85, specular: 0x303445,
  })
  material.onBeforeCompile = program => {
    program.vertexShader = 'attribute float coat; varying float vCoat;\n' + program.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\n vCoat = coat;')
    program.fragmentShader = 'varying float vCoat;\n' + program.fragmentShader
      .replace('#include <envmap_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 r = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        float edge = pow(1.0 - clamp(dot(eye, normal), 0., 1.), 3.);
        float h = r.y - .11 * r.x + .05 * r.z;
        vec3 sky = mix(vec3(.015,.02,.055), vec3(.27,.60,.96), smoothstep(-.04, .07, h));
        sky *= 1. - .72*smoothstep(.10,.70,h);
        float glint = 1. - smoothstep(.012,.05,abs(h-.11));
        glint += (1. - smoothstep(.05,.23,abs(r.x-.37*r.z))) * smoothstep(.25,.6,h) * .42;
        outgoingLight += vCoat * (sky*(.13 + .72*edge) + vec3(.51,.82,1.)*(.22*glint+.21*edge));
      `)
  }
  return material
}
