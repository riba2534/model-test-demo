import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group,
  IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  Object3D, Points, RepeatWrapping, ShaderMaterial, Vector2, Vector3,
} from 'three'
import { floorY, smooth, type Layer } from './film.ts'

// Fixed world space, including all noise and deposits. Rewinding the film never rebuilds a tile.
function hash(x: number, z: number) {
  let h = Math.imul(x, 0x5bd1e995) ^ Math.imul(z, 0x632be59b) ^ 0xd32e3885
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
  return ((h ^ h >>> 16) >>> 0) / 4294967296
}
function noise(x: number, z: number, tile = 0) {
  let i = Math.floor(x), j = Math.floor(z)
  const tx = x - i, tz = z - j
  const u = tx*tx*(3-2*tx), v = tz*tz*(3-2*tz)
  let ii = i+1, jj = j+1
  if (tile) {
    i = (i % tile + tile) % tile
    j = (j % tile + tile) % tile
    ii = (i+1) % tile
    jj = (j+1) % tile
  }
  return (hash(i,j)*(1-u)+hash(ii,j)*u)*(1-v) + (hash(i,jj)*(1-u)+hash(ii,jj)*u)*v
}
const iceBand = (x:number) => smooth(19,30,x)*(1-smooth(47,59,x))
const opalBand = (x:number) => smooth(109,121,x)*(1-smooth(141,154,x))
const ashBand = (x:number) => smooth(65,89,x)*(1-smooth(96,113,x))

// Seamless, packed mineral albedo / roughness / fissure mask and a matching tangent-space normal.
function basalt(low: boolean) {
  const n = low ? 256 : 512
  const atlas = new Uint8Array(n*n*4), normals = new Uint8Array(n*n*4)
  const height = new Float32Array(n*n)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j*n+i, u = i/n, v = j/n
      const grain = hash(i,j)
      const grit = noise(u*140,v*140,140)
      const fine = noise(u*72,v*72,72)
      const warp = .056*noise(u*4,v*4,4)+.014*noise(u*17,v*17,17) + .004*fine
      const a = u+warp, b = v+warp*.61
      const ridge = noise(a*12,b*18,6)
      const beds = noise(a*6,b*3,3)
      const strata = noise(24*(a+b),48*b,24)
      const crack = 1-smooth(.003,.052,Math.abs(noise(a*5,b*5,5)-.5))
      const faults = crack * (.35 + .65*ridge)
      const cavities = Math.max(0,.32-grit)*.76
      const rock = .22*beds+.24*ridge+.15*strata+.16*fine+.14*grit+.09*grain-cavities
      height[k] = .62*beds+.37*ridge+.12*strata+.075*fine+.043*grit+.018*grain-.22*cavities-.091*faults
      atlas[k*4] = Math.max(5,Math.min(255, 255*(rock*1.45-.15-.30*faults)))
      atlas[k*4+1] = Math.min(255, 255*(.28+.34*(1-beds)+.18*(1-grit)+.16*faults))
      atlas[k*4+2] = 255*faults*smooth(.34,.65,strata+.25*grit)
      atlas[k*4+3] = 255
    }
  }
  const strength = n*.024
  for (let j=0; j<n; j++) {
    for (let i=0; i<n; i++) {
      const k = j*n+i
      const x = (height[j*n+(i+n-1)%n]-height[j*n+(i+1)%n])*strength
      const y = (height[((j+n-1)%n)*n+i]-height[((j+1)%n)*n+i])*strength
      const d = 127/Math.hypot(x,y,1)
      normals[k*4] = 128+x*d
      normals[k*4+1] = 128+y*d
      normals[k*4+2] = 128+d
      normals[k*4+3] = 255
    }
  }
  function texture(bytes: Uint8Array) {
    const tex = new DataTexture(bytes,n,n)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.generateMipmaps = true
    tex.anisotropy = low ? 2 : 4
    tex.magFilter = LinearFilter
    tex.minFilter = LinearMipmapLinearFilter
    tex.needsUpdate = true
    return tex
  }
  const material = new MeshStandardMaterial({
    map: texture(atlas), normalMap: texture(normals), normalScale: new Vector2(.66,.66),
    metalness: .14, vertexColors: true,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float outcrop;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      outcrop = smoothstep(109.,121.,position.x)*(1.-smoothstep(141.,154.,position.x));
    `)
    shader.fragmentShader = 'varying float outcrop;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 stone = texture2D(map, vMapUv).rgb;
        diffuseColor.rgb *= stone.rrr;
        totalEmissiveRadiance += outcrop * stone.b * vec3(.014,.38,.52);
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = stone.g;')
  }
  return material
}

// Mesh grid, rows along Z. A single indexed ridge has no overlaps between its strips.
function grid(nx: number,nz: number,vertex: (x:number,z:number) => number[], textured = false) {
  const p = new Float32Array((nx+1)*(nz+1)*3)
  const c = new Float32Array(p.length)
  const uv = textured ? new Float32Array((nx+1)*(nz+1)*2) : undefined
  const idx = new Uint16Array(nx*nz*6)
  for (let i=0; i<=nx; i++) {
    for (let j=0; j<=nz; j++) {
      const k = i*(nz+1)+j
      const v = vertex(i,j)
      p[k*3] = v[0]; p[k*3+1] = v[1]; p[k*3+2] = v[2]
      c[k*3] = v[3]; c[k*3+1] = v[4]; c[k*3+2] = v[5]
      if (uv) { uv[k*2] = v[6]; uv[k*2+1] = v[7] }
      if (i<nx && j<nz) {
        const e = k+nz+1
        idx.set([k,k+1,e, e,k+1,e+1],(i*nz+j)*6)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(p,3))
  geo.setAttribute('color',new BufferAttribute(c,3))
  if (uv) geo.setAttribute('uv',new BufferAttribute(uv,2))
  geo.setIndex(new BufferAttribute(idx,1))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

export function surface(x:number,z:number) {
  const d = Math.abs(z)
  const relief = .011 + smooth(1.18,3.8,d)*.18 + smooth(3.5,5.6,d)*.56
  const ledge = noise(x*1.8,z*2.6) + .35*noise(x*6.3,z*7.1) + .24*noise(x*14,z*13)
  return floorY(x,z) + relief*(ledge-.81)-smooth(3.25,7,d)*2.9
}

function path(left:number,low:boolean,previous?: BufferGeometry) {
  const nx = low ? 80 : 128, nz = low ? 48 : 80
  const geo = grid(nx,nz,(i,j) => {
    const x = left+i*8/nx
    const a = 2*j/nz-1
    const z = 3.35*a+3.65*a*a*a
    const y = surface(x,z)
    const bed = noise(x*.77,z*1.3)
    const grain = noise(x*8,z*8)
    const frost = iceBand(x)*smooth(.3,.75,bed+.15*grain)
    const dust = ashBand(x)*(.35+.65*bed)
    const veins = opalBand(x)*bed
    const gold = smooth(152,166,x)*smooth(.4,.85,bed+.15*grain)
    const v = (.43+.7*bed+.58*grain)*(1-.58*smooth(3,6,Math.abs(z)))
    return [x,y,z,
      v*(.08+.17*frost+.25*dust+.11*gold),
      v*(.092+.30*frost+.22*dust+.075*gold+.055*veins),
      v*(.104+.42*frost+.18*dust+.031*gold+.085*veins),
      x*.58+.15*bed, z*.58+.13*noise(x*.8+13,z*.95)]
  },true)
  return stitch(geo,nx,nz,previous)
}

// Average normals along the shared edge to hide seams in the skim of reflected light.
function stitch(geo:BufferGeometry,nx:number,nz:number,previous?:BufferGeometry) {
  if (previous) {
    const a = previous.attributes.normal,b = geo.attributes.normal
    const normal = new Vector3()
    for (let j=0; j<=nz; j++) {
      const i = nx*(nz+1)+j
      normal.set(a.getX(i)+b.getX(j), a.getY(i)+b.getY(j), a.getZ(i)+b.getZ(j)).normalize()
      a.setXYZ(i,normal.x,normal.y,normal.z)
      b.setXYZ(j,normal.x,normal.y,normal.z)
    }
  }
  return geo
}

// Several eroded ranges with a valley under the rising planet at the opening.
function peaks(left:number,side:number,low:boolean,previous?:BufferGeometry) {
  const nx = low ? 91 : 176, nz = low ? 37 : 68
  const geo = grid(nx,nz,(i,j)=>{
    // Break the grid alignment on both faces of the ridge, pinning the shared edges.
    const jitter = i===0 || i===nx ? 0 : (hash(i,j)-.5)*.46
    const x = left+(i+jitter)*24/nx
    const row = j+(j===0 || j===nz ? 0 : (hash(j,Math.round(10*x))-.5)*.48)
    const z = side*(5.8+35*(side>0 ? row/nz : 1-row/nz))
    const d = Math.abs(z)
    const flank = x+3.7*noise(x*.11,.095*z)
    const shelf = Math.max(
      1.65-.59*Math.abs(d-11+1.4*Math.sin(x*.76)),
      3.65-.77*Math.abs(d-19+2.7*Math.sin(x*.33)),
      5.1-.65*Math.abs(d-31+3*Math.cos(x*.32)))
    const base = noise(flank*.154,z*.078)
    const rock = 1-2*Math.abs(noise(flank*.46,z*.27)-.5)
    const scree = noise(x*1.18,z*.72)
    const strata = noise(x*3.9,z*2.1)
    const valley = side<0 ? 1-smooth(5.8,12,Math.abs(x+1)) : 0
    const shape = .32+.68*base+.24*rock+.14*scree
    const fade = smooth(6,11,d)
    const h = Math.max(.1,shelf)*shape+.68*rock+.58*scree+.43*strata
    const crest = Math.abs((x-.7)+.54*Math.sin(d*.79)+.4*rock)
    const spur = Math.max(0, 1-.17*Math.abs(crest-10.5)-.195*Math.abs(d-17.5))
    const needles = spur*(5.15+1.35*rock+.91*strata)
    const erosion = .23*(noise((x+rock*.26)*5.5,z*1.3)-.5)
    const y = -4.15 + fade*(Math.max(h*(1-.31*valley), needles)+1.39+erosion)
    // A slanted projection follows the walls down into the basin without a seam at the crest.
    const u = x+.15*y+.22*rock+.12*d
    const v = y-.48*d+.31*base
    return [x,y,z,rock,scree,base,u*.21,v*.13]
  },true)
  return stitch(geo,nx,nz,previous)
}

function alpineRock(stone:MeshStandardMaterial) {
  const material = new MeshStandardMaterial({
    map:stone.map, normalMap:stone.normalMap, normalScale:new Vector2(.59,.72),
    vertexColors:true, roughness:.89,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 cliff;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      cliff = vec2(position.y, normal.y);
    `)
    shader.fragmentShader = 'varying vec2 cliff;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 strataUv = vMapUv*vec2(.47,.52);
        vec3 bed = texture2D(map, strataUv).rgb;
        vec2 groove = vMapUv*vec2(1.14,.58)+vec2(.086*bed.g,.13*bed.r);
        vec3 fault = texture2D(map, groove).rgb;
        vec3 dust = texture2D(map, vMapUv*2.9).rgb;
        float shelves = dot(vColor,vec3(.27,.26,.11))+.7*cliff.y;
        float erosion = .67*fault.r+.41*dust.r-.45*fault.b-.27*bed.b;
        float altitude = smoothstep(-2.1,2.9,cliff.x+1.35*(bed.r-.5));
        float deposit = .69*altitude+.68*shelves+.73*erosion-.35*bed.g;
        float snow = smoothstep(1.06,1.24,deposit) * (.45+.55*altitude);
        vec3 mineral = vec3(.027,.039,.055) * (.23+1.71*erosion+.29*bed.r);
        vec3 ice = vec3(.46,.57,.68) * (.39+.41*dust.r+.38*fault.r);
        diffuseColor.rgb = mix(max(mineral,vec3(.009)),ice,snow);
      `)
      .replace('#include <color_fragment>','')
      .replace('#include <fog_fragment>',`
        #ifdef USE_FOG
          float air = smoothstep(-2.8,1.4,cliff.x+.59*bed.r+.34*fault.r);
          float range = vFogDepth * fogDensity * mix(1.08,.77,air);
          float lowMist = (1.-air)*(.47+.2*bed.r);
          float veil = 1. - exp(-range*range)*(1.-lowMist);
          vec3 haze = fogColor*mix(vec3(.78,.84,.96),vec3(1.),air);
          gl_FragColor.rgb = mix(gl_FragColor.rgb,haze,veil);
        #endif
      `)
  }
  return material
}

// Hexagonal crystals with uneven inclusions, an angled fracture and a secondary bevel.
function prism() {
  const p:number[] = [], color:number[] = [], idx:number[] = []
  for (let j=0; j<5; j++) {
    for (let i=0; i<6; i++) {
      const angle = Math.PI*i/3
      const radius = [1,.92,.97,.89,.2][j]*(.8+.22*hash(i,9))
      const y = [0,.24,.68,.83,.996][j]+(j>0 ? .071*Math.sin(angle+.5) : 0)
      p.push(radius*Math.cos(angle)+y*y*.32, y, radius*Math.sin(angle)*.82)
      const l = [.16,.54,.73,1.13,2.15][j]*(.58+.42*hash(i,j))
      color.push(l*.78,l,l*1.15)
      if (j<4) {
        const s=j*6+i,t=j*6+(i+1)%6
        idx.push(s,s+6,t,t,s+6,t+6)
      }
    }
  }
  idx.push(24,26,25,24,27,26,24,28,27,24,29,28)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(p,3))
  geometry.setAttribute('color',new Float32BufferAttribute(color,3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}

function glimmer() {
  return new ShaderMaterial({
    uniforms:{seconds:{value:0},mist:{value:0}},
    transparent:true, depthWrite:false, blending:AdditiveBlending,
    vertexShader:`
      uniform float seconds;
      uniform float mist;
      attribute vec3 tint;
      varying vec3 light;
      void main(){
        vec4 eye = modelViewMatrix*vec4(position,1.);
        gl_Position = projectionMatrix*eye;
        float beat = sin(seconds*1.72+position.z*37.+position.x*23.);
        float glint = pow(max(0.,beat),15.);
        gl_PointSize = clamp((5.+39.*glint)/max(-eye.z,.5),1.,24.);
        light = tint*(.1+glint)*(1.-mist*.87)*(1.-smoothstep(8.,21.,-eye.z));
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 p = gl_PointCoord-.5;
        float r = length(p);
        float crossLight = exp(-min(abs(p.y),abs(p.x))*56.) * (1.-smoothstep(.05,.5,r));
        gl_FragColor = vec4(light, exp(-r*9.)+.35*crossLight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export const createRidge: Layer = (scene, low) => {
  const root = new Group()
  root.name = 'Basalt escarpment'
  scene.add(root)
  const strata = basalt(low)
  const granite = alpineRock(strata)
  const grit = new MeshStandardMaterial({
    roughness:.67, metalness:.12, vertexColors:true, normalMap:strata.normalMap, normalScale:new Vector2(.48,.48)
  })
  const quartz = new MeshStandardMaterial({roughness:.24, metalness:.21, flatShading:true, vertexColors:true})
  quartz.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      float rim = 1. - abs(dot(normalize(vViewPosition),normal));
      rim *= rim;
      totalEmissiveRadiance += vColor.rgb * (.16 + .97*rim);
    `)
  }
  const pebble = new IcosahedronGeometry(1)
  const pebblePos = pebble.attributes.position
  const shades:number[] = []
  for (let i=0; i<pebblePos.count; i++) {
    const x=pebblePos.getX(i), y=pebblePos.getY(i), z=pebblePos.getZ(i)
    const r = .79+.32*hash(Math.round(17*x+5*y),Math.round(11*z))
    pebblePos.setXYZ(i,x*r,y*r,z*r)
    const l = .38+.78*smooth(-.15,.98,y)
    shades.push(l,l,l)
  }
  pebble.setAttribute('color',new Float32BufferAttribute(shades,3))
  pebble.computeVertexNormals()
  const stoneNormal = new Vector3(), softened = new Vector3()
  const facets = pebble.attributes.normal
  for (let i=0; i<pebblePos.count; i++) {
    stoneNormal.fromBufferAttribute(pebblePos,i).normalize()
    softened.fromBufferAttribute(facets,i).lerp(stoneNormal,.72).normalize()
    facets.setXYZ(i,softened.x,softened.y,softened.z)
  }
  const shard = prism(), glint = glimmer()
  const obj = new Object3D(), tone = new Color()
  const glints:number[] = [], colors:number[] = []
  const crystalTip = new Vector3()
  const tiles:Group[] = []
  let previous: BufferGeometry | undefined
  for (let left=-32; left<208; left+=8) {
    const tile = new Group()
    const ground = new Mesh(path(left,low,previous),strata)
    previous = ground.geometry
    ground.receiveShadow = true
    tile.add(ground)
    root.add(tile)
    tiles.push(tile)
    let seq=0
    const rand = () => hash(left,++seq)
    const count = low ? 420 : 975
    const gravel = new InstancedMesh(pebble,grit,count)
    for(let i=0; i<count; i++) {
      const x = left+rand()*8
      const sign = rand()<.5 ? -1 : 1
      const d = rand()*4.95, z = sign*d
      const clump = noise(x*1.7,z*1.2)
      const drift = smooth(1.28,3.7,d)
      const talus = sign<0 ? smooth(3.3,4.9,d) : 0
      const r = .008+(.024+.15*drift+.69*talus)*Math.pow(rand(),3)*(.4+.7*clump)
      const h = r*(.36+.57*rand())
      obj.position.set(x,surface(x,z)-h*(.23+.24*talus),z)
      obj.scale.set(r*(.85+.72*rand()),h,r*(.59+.52*rand()))
      obj.rotation.set(.52*(rand()-.5),rand()*6.28,.57*(rand()-.5))
      obj.updateMatrix()
      gravel.setMatrixAt(i,obj.matrix)
      const brightness = (.42+1.42*rand())*(.49+.81*clump)
      const ice = iceBand(x)*rand(), dust = ashBand(x)
      const amber = rand()>.95 ? .28 : 0
      tone.setRGB(.058+.21*ice+.17*dust+amber,.073+.34*ice+.14*dust+.24*amber,.089+.44*ice+.12*dust)
      gravel.setColorAt(i,tone.multiplyScalar(brightness))
      if (rand() < .077 && d<3.7) {
        glints.push(x,obj.position.y+h*.87,z)
        colors.push(.36+2.3*amber,.48+.34*ice,.59+.65*ice)
      }
    }
    gravel.receiveShadow = true
    tile.add(gravel)
    const deposits = new InstancedMesh(shard,quartz,low ? 96 : 184)
    let n=0
    for (let j=0; j<(low ? 12 : 23); j++) {
      const x = left+rand()*8
      const opal = opalBand(x), ice = iceBand(x)
      const band = opal+ice
      if (rand() > band+.1) continue
      const high = rand()>.42
      const z = high ? -3.82-rand()*1.58 : (rand()<.52 ? 1 : -1)*(1.86+1.66*rand())
      const scale = high ? .48+band*(.85+rand()**2*2.85) : .038+band*.14*rand()
      const size = 3+Math.floor(rand()*6)
      for (let i=0; i<size; i++) {
        const a = i===0 ? x : x+scale*.24*(rand()-.5)
        const b = i===0 ? z : z+scale*.25*(rand()-.5)
        const reach = i===0 ? scale : scale*(.19+.63*rand())
        const width = reach*(.062+.20*rand())
        obj.position.set(a,surface(a,b)-reach*.11,b)
        obj.scale.set(width,reach,width)
        obj.rotation.set((rand()-.55)*.44,rand()*6.28,(rand()-.5)*(i===0 ? .36 : 1.36))
        obj.updateMatrix()
        deposits.setMatrixAt(n,obj.matrix)
        tone.setRGB(.083+ice*.087,.18+.16*ice+.45*opal,.23+.23*ice+.59*opal)
        deposits.setColorAt(n++,tone.multiplyScalar(.39+.61*rand()))
        if (i===0 || rand()<.31) {
          crystalTip.set(.32,1,0).applyMatrix4(obj.matrix)
          glints.push(...crystalTip.toArray())
          colors.push(.73,.86+opal,.98+1.5*opal)
        }
      }
    }
    if (n) {
      deposits.count = n
      deposits.receiveShadow = deposits.castShadow = true
      tile.add(deposits)
    }
  }
  for (const side of [-1,1]) {
    let last:BufferGeometry|undefined
    for (let p=-72; p<240; p+=24) {
      last = peaks(p,side,low,last)
      root.add(new Mesh(last,granite))
    }
  }
  const stars = new BufferGeometry()
  stars.setAttribute('position',new Float32BufferAttribute(glints,3))
  stars.setAttribute('tint',new Float32BufferAttribute(colors,3))
  root.add(new Points(stars,glint))

  return ({t,x,storm}) => {
    glint.uniforms.seconds.value = t
    glint.uniforms.mist.value = storm
    // Keep full coverage even for axial tracking shots, without submitting the whole road.
    tiles.forEach((tile,i) => { tile.visible = Math.abs(-28+i*8-x)<48 })
  }
}
