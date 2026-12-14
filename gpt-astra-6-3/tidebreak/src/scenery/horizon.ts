import {
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  LinearFilter,
  LinearMipMapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
} from 'three'
import { Batch, p, seeded } from './mesh.ts'

export const sunDirection = p(-0.66, 1, 0.44).normalize()
export const horizonColor = new Color(0xc7dbe0)
const seaLevel = -4.3

function noise() {
  const r = seeded(4081)
  const data = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < data.length; i++) data[i] = r() * 256
  const tex = new DataTexture(data, 256, 256)
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipMapLinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.needsUpdate = true
  return tex
}

const skyShader = `
  uniform vec3 sun, haze;
  uniform sampler2D noiseMap;
  uniform float clock;
  varying vec3 vRay;
  float layers(vec2 p){
    return dot(vec4(texture2D(noiseMap,p).r,
                    texture2D(noiseMap,p*2.17).g,
                    texture2D(noiseMap,p*4.23).b,
                    texture2D(noiseMap,p*9.12).a),
               vec4(.49,.25,.16,.10));
  }
  void main(){
    vec3 ray=normalize(vRay);
    float h=max(.0,ray.y);
    float cosine=max(.0,dot(ray,sun));
    vec3 color=mix(haze,vec3(.042,.23,.475),smoothstep(.02,.62,pow(h,.72)));
    color+=vec3(.21,.13,.062)*pow(cosine,5.);
    vec2 uv=.013*ray.xz/(h+.12)+vec2(.00022,.00011)*clock;
    vec2 bend=texture2D(noiseMap,uv*1.34).rg;
    float n=layers(uv+bend*.0038);
    float amount=smoothstep(.44,.71,n)*smoothstep(.022,.2,h)*.95;
    float rim=texture2D(noiseMap,uv+sun.xz*.0026).r;
    vec3 shade=mix(vec3(.35,.45,.57),vec3(.97,.93,.87),smoothstep(.32,.79,n+.23*(rim-.5)));
    color=mix(color,shade,amount);
    color+=vec3(1.,.92,.7)*(pow(cosine,24.)*.3+pow(cosine,218.)*.72+smoothstep(.99935,.99955,cosine))*(1.-.6*amount);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
const seaShader = `
  uniform vec3 sun,haze;
  uniform sampler2D noiseMap;
  uniform float clock;
  varying vec3 vPosition;
  void main(){
    vec3 eye=normalize(cameraPosition-vPosition);
    vec2 uv=vPosition.xz*vec2(.012,.025);
    vec2 flow=vec2(clock*.002,-clock*.003);
    vec3 n=texture2D(noiseMap,uv+flow).rgb+texture2D(noiseMap,uv*.33-flow).rgb-1.;
    vec3 N=normalize(vec3(n.x*.18,1.,n.y*.25));
    float swell=pow(max(0.,dot(N,normalize(eye+sun))),150.);
    float f=pow(1.-clamp(dot(N,eye),0.,1.),3.);
    float shore=1.-smoothstep(15.,20.,abs(vPosition.x));
    float foam=smoothstep(.84,.97,n.z+shore*.5);
    vec3 water=mix(vec3(.004,.073,.137),vec3(.092,.33,.45),f);
    water+=vec3(1.,.88,.57)*swell*1.86+vec3(.54,.59,.57)*foam;
    water=mix(water,haze,1.-smoothstep(.003,.012,eye.y));
    gl_FragColor=vec4(water,1.);
    #include <colorspace_fragment>
  }
`

// Smooth long slopes and a much finer tree line on each of three depth planes.
const islandShader = `
  varying vec3 vPosition;
  uniform sampler2D noiseMap;
  uniform vec3 haze;
  vec3 field(vec2 v){
    vec2 grid=floor(v)+smoothstep(vec2(0.),vec2(1.),fract(v));
    return texture2D(noiseMap,(grid+.5)/256.).rgb;
  }
  void main(){
    vec2 p=vPosition.xz;
    float elevation=vPosition.y+4.3;
    vec3 n=field(p*.043)*.56+field(p*.105)*.24+field(p*.27)*.11+
           field(p*.87)*.055+field(p*3.14)*.035;
    vec3 ridge=(n-vec3(.26,.39,.42))*vec3(26.,19.,14.);
    if(elevation>max(max(ridge.x,ridge.y),ridge.z))discard;
    float grain=texture2D(noiseMap,p*.0043+vec2(.0012,.003)*elevation).r;
    vec3 color=vec3(.27,.393,.46);
    if(elevation<ridge.y)color=vec3(.137,.253,.307);
    if(elevation<ridge.z)color=vec3(.051,.142,.17);
    float mist=.1+.51*exp(-.39*max(0.,elevation));
    color=mix(color*(.88+.21*grain),haze,mist);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
const worldVertex = `
  varying vec3 vPosition;
  void main(){
    vPosition=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(vPosition,1.);
  }
`

/** One noise texture supplies independent fields for the sea, islands and clouds. */
export function horizon(scene: Scene) {
  const clock = { value: 0 }
  const uniforms = {
    clock,
    noiseMap: { value: noise() },
    sun: { value: sunDirection },
    haze: { value: horizonColor },
  }
  const sky = new Mesh(
    new BoxGeometry(),
    new ShaderMaterial({
      uniforms,
      depthWrite: false,
      side: BackSide,
      vertexShader: `
      varying vec3 vRay;
      void main(){
        vRay=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }
    `,
      fragmentShader: skyShader,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 100
  const sea = new Mesh(
    new PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms,
      vertexShader: worldVertex,
      fragmentShader: seaShader,
    }),
  )
  sea.position.y = seaLevel
  sea.renderOrder = 98
  const islands = new Mesh(
    new CylinderGeometry(151, 151, 22, 128, 1, true),
    new ShaderMaterial({
      uniforms,
      vertexShader: worldVertex,
      fragmentShader: islandShader,
      side: BackSide,
    }),
  )
  islands.position.y = seaLevel + 10
  islands.renderOrder = 97
  scene.add(sky, sea, islands)
  return clock
}

export function distance(m: Batch) {
  const r = seeded(84)
  for (const s of [-1, 1]) {
    const x = 67 * s,
      z = 18 * s
    m.block(x, -3, z, 9, 3.1, 42, 0x8c3820)
    m.block(x, -1.36, z, 9, 0.63, 42, 0x263b4d)
    m.block(x, 1.63, z + 15, 6, 5.5, 6, 0xe4e3d8)
    m.block(x, 4.5, z + 15, 7, 0.9, 6.1, 0x234158)
    m.block(x, 5.06, z + 15, 7.1, 0.28, 6.2, 0xdfddcf)
    m.block(x, 6.67, z + 15, 0.17, 3.55, 0.17, 0x525557)
    for (let i = 0; i < 5; i++)
      for (let j = -1; j <= 1; j++)
        for (let n = 0; n < (i === 1 ? 3 : 2); n++) {
          m.block(
            x + 2.7 * j,
            n * 2.23,
            z - 17 + i * 6.1,
            2.62,
            2.21,
            6,
            [0x6f7979, 0xc05636, 0x1c4566, 0x446a73][Math.floor(r() * 4)],
          )
        }
    for (let i = 0; i < 3; i++) {
      const X = 81 * s,
        Z = (i * 13 - 45) * s
      m.block(X, seaLevel + 0.48, Z, 11, 2, 15, 0x545966)
      m.block(X, 6, Z, 1, 18, 0.9, 0x9c6943)
      m.block(X, 12, Z, 28, 1, 1, 0x97643f)
      for (const a of [-1, 1]) {
        m.beam(p(X, 15, Z), p(X + a * 13, 12, Z), 0.12, 0x69554f)
        m.beam(p(X, 11, Z), p(X + a * 4, -3, Z), 0.63, 0x813e30)
      }
    }
  }
}

export function radar(scene: Scene) {
  const arm = new Batch()
  arm.block(0, 0, 0, 0.23, 0.32, 3.63, 0xe0ded4)
  arm.block(0, -0.21, 0, 0.36, 0.26, 0.63, 0x415758)
  const mast = new Mesh(arm.finish(), new MeshLambertMaterial({ vertexColors: true }))
  mast.position.set(0, 14.55, -30)
  scene.add(mast)
  return mast
}
