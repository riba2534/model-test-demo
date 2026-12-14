import {
  BackSide, BoxGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Matrix3, Mesh, RepeatWrapping, ShaderMaterial, Vector3,
} from 'three'
import { smooth, type Layer } from './film.ts'

// A single periodic atlas, generated once. R = cloud field, G = folded noise,
// B = fine grain, A = stellar flux. Preintegrating the octaves keeps the sky
// inexpensive even when the camera looks almost vertically upward.
function stardust() {
  let state = 38577
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  const n = 512
  const data = new Uint8Array(n * n * 4)
  const field = new Float32Array(n * n * 2)
  const interp = (x: number) => x * x * (3 - 2 * x)
  const at = (x: number, y: number) => ((x & (n-1)) + n * (y & (n-1))) * 4
  for (let i = 2; i < data.length; i += 4) data[i] = random() * 256
  for (let stride = 64, weight = 0.428; stride >= 1; stride /= 2, weight *= 0.58) {
    for (let y = 0; y < n; y++) {
      const iy = y - y % stride
      const v = interp((y - iy) / stride)
      for (let x = 0; x < n; x++) {
        const ix = x - x % stride
        const u = interp((x - ix) / stride)
        const a = data[at(ix, iy) + 2] * (1-u) + data[at(ix + stride, iy) + 2] * u
        const b = data[at(ix, iy + stride) + 2] * (1-u) + data[at(ix + stride, iy + stride) + 2] * u
        const sample = a + (b - a) * v
        const i = (x + y*n) * 2
        field[i] += weight * sample
        field[i+1] += weight * Math.abs(2*sample - 255)
      }
    }
  }
  for (let i = 0; i < field.length; i += 2) {
    data[2*i] = Math.min(255, field[i])
    data[2*i+1] = Math.min(255, field[i+1])
  }
  for (let i = 0; i < 850; i++) {
    const x = random() * n | 0, y = random() * n | 0
    const intensity = 6 + 247 * random() ** 9
    const radius = intensity > 195 ? 5 : 0
    for (let v = -radius; v <= radius; v++) for (let u = -radius; u <= radius; u++) {
      const d = u*u + v*v
      const diffraction = (u === 0 || v === 0) ? .12 : .04
      const flux = intensity * (d === 0 ? 1 : diffraction / d)
      const p = at(x + u, y + v) + 3
      data[p] = Math.max(data[p], flux)
    }
  }
  const texture = new DataTexture(data, n, n)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const vertexShader = /* glsl */`
  varying vec3 worldRay, planetRay;
  uniform mat3 worldToPlanet;
  void main() {
    worldRay = position;
    planetRay = worldToPlanet * position;
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }
`

const fragmentShader = /* glsl */`
  varying vec3 worldRay, planetRay;
  uniform sampler2D atlas;
  uniform vec3 sun, light;
  uniform float time, dusk, daylight, storm, dawn, polar;
  const vec3 eye = vec3(0., 2.15, 8.12); // In planet radii, equator in the XZ plane.
  const vec3 ice = vec3(.26,.70,.97);
  const vec3 gold = vec3(1.,.49,.18);
  float sat(float x) { return clamp(x, 0., 1.); }
  float sq(float x) { return x*x; }
  vec2 cloud(vec2 p) { return texture2D(atlas,p).rg; }

  vec3 deepSpace(vec2 uv) {
    vec2 warp = cloud(uv * vec2(.96,1.72))-.5;
    vec2 plume = cloud(uv * vec2(.63,1.21) + warp * .095);
    float arm = uv.y - .30*uv.x - .123 + .115*(plume.r-.5);
    float lane = exp(-sq(arm*10.));
    float veil = pow(sat(1.7*plume.r-.36*plume.g+.3*warp.y), 3.);
    vec3 mist = mix(vec3(.019,.115,.19),vec3(.12,.088,.10),plume.g);
    vec3 color = vec3(.002,.008,.019) + lane * mist * veil * (.92-.4*daylight);
    vec4 stars = texture2D(atlas, uv * 1.9098593);
    float twinkle = .88+.12*sin(stars.r*52.+time*2.);
    color += stars.a * twinkle * mix(ice,vec3(1.,.8,.6),stars.g) * (1.62-.75*daylight);
    #ifndef ECONOMY
      float dust = texture2D(atlas, uv*3.8197186+vec2(.61,.6)).a;
      color += ice * dust * (.17+lane*veil);
    #endif
    return color;
  }

  // Read the gas belts in spherical coordinates. Large coherent vortices
  // displace a finer jet stream pattern, independent of camera movement.
  vec3 gas(vec3 n, float edge) {
    float lon = atan(n.x,n.z)*.15915494+.0017*time;
    vec2 p = vec2(lon*2.,n.y*.72);
    vec2 wind = cloud(p + vec2(.014*sin(n.y*19.),0.))-.5;
    float lat = n.y + .064*wind.x+.016*wind.y;
    vec2 filaments = cloud(vec2(lon*4.,lat*3.8)+wind*.035);
    float belts = .5+.21*sin(lat*24.)+.14*sin(lat*48.)+.045*sin(lat*171.);
    float density = sat(belts+.73*(filaments.r-.5)+.38*wind.x);
    vec3 body = mix(vec3(.13,.068,.044),vec3(.88,.65,.41),density);
    body *= .68+.68*filaments.g;
    float lit = dot(n,light);
    // Equatorial rings cast a ribbon of shade across the sunlit hemisphere.
    float rayT = -n.y / light.y;
    float r = length(n.xz+light.xz*rayT);
    float shadow = step(0.,rayT)*smoothstep(1.26,1.52,r)*(1.-smoothstep(2.1,2.37,r));
    vec3 night = vec3(.004,.014,.029) * (.25+1.6*density);
    vec3 tint = mix(vec3(.97,.72,.55),vec3(.36,.58,.88),dusk);
    vec3 rim = mix(ice,gold,smoothstep(-.3,.55,lit));
    return night + body*tint*pow(max(0.,lit),.85)*(1.-.68*shadow)
      + rim * (edge + .08*sqrt(edge))*(.18+.86*max(lit,0.));
  }

  // Analytic sphere and plane intersection maintains correct occlusion
  // between the near and far halves of the ring, including the planet's umbra.
  vec3 systemColor(vec3 c, vec3 ray, float aa) {
    float center = -dot(ray,eye);
    vec3 miss = eye + ray * center;
    float radius = length(miss);
    if (center < 0. || radius > 2.55) return c;
    float root = sqrt(max(0.,1.-radius*radius));
    if (radius < 1.+aa) {
      vec3 n = normalize(miss-ray*root);
      vec3 surface = gas(n,exp(-55.*abs(radius-1.)));
      c = mix(surface,c,smoothstep(1.-aa,1.+aa,radius));
    }
    if (radius > 1.) {
      float lit = sat(dot(normalize(miss),light)+.15);
      c += mix(ice,gold,lit)*(.035+.27*lit)*exp(-33.*(radius-1.));
    }
    float plane = -eye.y / min(ray.y,-.00001);
    if (radius < 1. && plane > center-root) return c;
    vec3 hit = eye + ray*plane;
    float r = length(hit.xz);
    if (r > 2.48 || r < 1.19) return c;
    // Project the radial footprint of a pixel onto the ring plane. The
    // back of the ring can be almost edge-on: filter the grooves there.
    float dr = aa*.20*plane*sqrt(1.+sq(dot(hit,ray)/(r*ray.y)));
    float band = smoothstep(1.21,1.49,r) * (1.-smoothstep(2.10,2.34,r));
    float division = smoothstep(.009,.031+.18*dr,abs(r-1.916));
    float grain = texture2D(atlas, vec2(r*.52,.293)).b;
    float ridges = .69+.18*sin(74.*r)*(1.-smoothstep(.023,.075,dr))+.23*grain;
    float width = max(.01,.74*dr);
    float alpha = band * division * ridges + (.006/width)*exp(-sq((r-2.357)/width));
    float dist = length(hit-light*min(0.,dot(hit,light)));
    float sunlight = smoothstep(.91,1.04,dist);
    vec3 stone = mix(vec3(.037,.067,.089),mix(vec3(.46,.30,.16),ice*.45,dusk),sunlight);
    return mix(c,stone*(.42+.55*grain),sat(alpha*.82));
  }

  vec3 curtain(vec2 uv, float phase) {
    float u = uv.x + .009*time + phase;
    vec2 field = cloud(vec2(u*.51,.0018*time));
    float base = .095 + .042*sin(u*13.)+.14*(field.x-.5)+.047*phase;
    float h = uv.y - base;
    float ray = texture2D(atlas,vec2(.69*u+.08*h+.002*time,.21)).b;
    float veil = smoothstep(-.025,.007,h)*exp(-12.*abs(h));
    return mix(vec3(.045,.82,.57),vec3(.28,.14,.71),sat(h*7.))
      * veil * (.43+.61*ray)*(.084+1.15*field.y*field.y);
  }

  // Each trail has a deterministic time window and a distinct radiant.
  vec3 starfall(vec2 uv) {
    float glow = 0.;
    for (int i=0;i<3;i++) {
      float tick = time*(.39+.13*float(i)) + .337*float(i);
      vec2 seed = texture2D(atlas,vec2(floor(tick)*.113,float(i)*.217)).rg;
      float t = fract(tick);
      vec2 head = vec2((seed.x-.4)*3.2,.33+.59*(seed.y-.5))-vec2(.49,.28)*t;
      vec2 delta = uv-head;
      float b = delta.y - delta.x*(.28/.49);
      float trail = smoothstep(-.003,.003,delta.x)*exp(-21.*abs(delta.x));
      glow += trail*(exp(-abs(b)*1180.)+ .16*exp(-abs(b)*250.))*sin(t*3.14159);
    }
    return vec3(.69,.88,1.) * glow * 2.;
  }

  void main() {
    vec3 dir = normalize(worldRay);
    float aa = 5.*length(dFdy(dir));
    vec2 uv = vec2(atan(dir.x,-dir.z),asin(clamp(dir.y,-1.,1.)));
    vec3 local = normalize(planetRay);
    vec3 color = systemColor(deepSpace(uv),local,aa);
    if (polar>.001) {
      color += polar*(.34*curtain(uv,0.)+.18*curtain(uv,.47)+starfall(uv));
    }
    float h = max(0.,dir.y);
    float air = exp(-18.*h);
    float distanceSun = length(dir-sun);
    float lobe = exp(-11.*distanceSun);
    vec3 tint = mix(vec3(.056,.147,.224),vec3(.018,.055,.10),dusk);
    vec2 skyUV = vec2(uv.x*.92-time*.0013,uv.y*4.4);
    vec2 cloudA = cloud(skyUV);
    vec2 cloudB = cloud(skyUV*vec2(1.73,1.22) + .19*cloudA);
    float vapor = smoothstep(.36,.80,cloudA.x*.62+cloudB.x*.36+cloudB.y*.18);
    float haze = sat(air*(.78+.50*vapor)+.14*vapor*exp(-6.*h));
    color = mix(color,tint*(.50+.76*cloudB.y),haze);
    vec3 sunTint = mix(vec3(1.,.349,.081),vec3(1.,.59,.23),dawn);
    float visibility = smoothstep(1.-aa,1.+aa,length(cross(local,eye)));
    float direct = (1.-smoothstep(.009,.011,distanceSun))*visibility;
    float halo = .073/(.013+sq(22.*distanceSun));
    float horizon = air*exp(-4.*distanceSun)*(.26+.42*vapor);
    color += daylight * sunTint * ((.06+.81*haze)*lobe + horizon
      + (halo+7.*direct)*(1.-.5*vapor));
    if (storm>.001) {
      vec2 squall = cloud(vec2(uv.x-.036*time,uv.y*2.6)+cloudB*.17);
      color = mix(color, vec3(.36,.52,.64)*(.26+.65*squall.x+.42*air),storm);
    }
    gl_FragColor = vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export const createSky: Layer = (scene, low) => {
  const uniforms = {
    atlas: { value: stardust() },
    worldToPlanet: { value: new Matrix3() },
    sun: { value: new Vector3() }, light: { value: new Vector3() },
    time: { value: 0 }, dusk: { value: 0 }, daylight: { value: 0 },
    storm: { value: 0 }, dawn: { value: 0 }, polar: { value: 0 },
  }
  const sky = new Mesh(new BoxGeometry(), new ShaderMaterial({
    name: 'Ant Drift celestial dome',
    uniforms, vertexShader, fragmentShader, defines: low ? { ECONOMY: 1 } : {},
    side: BackSide, depthWrite: false,
  }))
  sky.name = 'Sky'
  sky.frustumCulled = false
  // Draw at the far plane after opaque terrain and before transparent dust.
  sky.renderOrder = 1000
  scene.add(sky)
  const planet = new Vector3(), east = new Vector3(), north = new Vector3()
  const axis = new Vector3(), near = new Vector3()
  const tilt = Math.atan2(2.15, 8.12)
  return ({ t, storm, dawn }) => {
    const rise = smooth(40, 300, t)
    planet.set(-.305+.00076*t+.17*rise,.093-.034*Math.sin(t*.013),-1).normalize()
    east.set(-planet.z, 0, planet.x).normalize().applyAxisAngle(planet, -.27)
    north.crossVectors(east, planet)
    axis.copy(north).multiplyScalar(Math.cos(tilt)).addScaledVector(planet,-Math.sin(tilt))
    near.crossVectors(east,axis)
    uniforms.worldToPlanet.value.set(east.x,east.y,east.z,axis.x,axis.y,axis.z,near.x,near.y,near.z)
    const dusk = smooth(21,117,t)*(1-dawn)
    const sun = uniforms.sun.value.set(-.147,.037-.101*smooth(73,220,t)+.156*dawn,-1).normalize()
    const alignment = sun.distanceTo(planet)
    uniforms.daylight.value = smooth(.108,.131,alignment)*smooth(-.05,.021,sun.y)
    uniforms.light.value.set(1-2*rise,-.42,-.29-.4*dusk).normalize()
    uniforms.dusk.value = dusk
    uniforms.storm.value = storm
    uniforms.dawn.value = dawn
    uniforms.time.value = t
    uniforms.polar.value = smooth(211,242,t)*(1-smooth(286,315,t))
  }
}
