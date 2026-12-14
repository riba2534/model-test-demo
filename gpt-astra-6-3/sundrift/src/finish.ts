import * as T from 'three'
import type { Game } from './game'

// One screen pass. Reconstruct camera distance from the depth attachment.
// Paired taps cancel the slope of a flat pavement, preserving small creases
// along shoes, raised kerbs, window reveals and panels.
export function finish(renderer: T.WebGLRenderer, cam: T.PerspectiveCamera, compact: boolean) {
  const size = new T.Vector2()
  const buffer = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: Math.min(renderer.capabilities.maxSamples, compact ? 2 : 4),
    colorSpace: T.SRGBColorSpace,
  })
  const u = {
    colorMap: { value: buffer.texture },
    depthMap: { value: buffer.depthTexture },
    texel: { value: new T.Vector2() },
    planes: { value: new T.Vector2(cam.near, cam.far) },
    projectionY: { value: 1 },
    night: { value: 0 },
    flash: { value: 0 },
    splash: { value: 0 },
    solar: { value: new T.Vector3() },
  }
  const stage = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
      fragmentShader: `
      uniform sampler2D colorMap, depthMap;
      uniform vec2 texel,planes;
      uniform float projectionY,night,flash,splash;
      uniform vec3 solar;
      varying vec2 st;
      float depth(vec2 uv){
        float z=texture2D(depthMap,uv).r;
        return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
      }
      float occ(float d,float offset){
        return clamp(d/max(offset,.008),-1.,1.)*(1.-smoothstep(.09,.53,abs(d)));
      }
      vec3 halo(vec2 uv){
        vec3 color=texture2D(colorMap,uv).rgb;
        return max(vec3(0.),color-mix(.7,.39,night));
      }
      void main(){
        vec2 uv=st;
        float glint=0.;
        if(splash>.001){
          // Water beads briefly refract the edges after the hull touches down.
          vec2 p=st*vec2(texel.y/texel.x,1.)*14.;
          p.y+=.29*(1.-splash);
          vec2 tile=floor(p);
          vec2 rand=fract(sin(vec2(dot(tile,vec2(42.9,23.1)),dot(tile,vec2(12.1,33.5))))*1521.6);
          vec2 d=fract(p)-.5-(rand-.5)*.57;
          float r=length(d)*9.;
          float edge=smoothstep(.26,.6,length(st-.5))*smoothstep(.36,.66,rand.x);
          float bead=(1.-smoothstep(.5,1.,r))*edge*splash;
          uv+=bead*d*.063;
          glint=bead*(.12-2.1*d.y);
        }
        vec3 c=texture2D(colorMap,uv).rgb+glint;
        float z=depth(st);
        float pattern=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(z<54.){
          float radius=clamp(projectionY*.26/z,3.*texel.y,.076);
          float sum=0.;
          float rot=pattern*.59;
          vec2 v=vec2(cos(rot),sin(rot));
          for(int i=0;i<6;++i){
            float s=float(i)*.17+.125;
            vec2 delta=v*radius*s*s*vec2(texel.x/texel.y,1.);
            float w=s*s*.244;
            float a=occ(z-depth(st+delta),w);
            float b=occ(z-depth(st-delta),w);
            sum+=max(0.,a+b-.078);
            v=mat2(-.73737,.67549,-.67549,-.73737)*v;
          }
          c*=exp(-sum*vec3(.137,.129,.115)*(1.-smoothstep(21.,54.,z)));
        }
        vec3 glow=vec3(0.);
        vec2 off=texel*2.2;
        for(int i=0;i<3;i++){
          glow+=halo(st+off)+halo(st-off)+halo(st+vec2(off.x,-off.y))+halo(st+vec2(-off.x,off.y));
          off*=2.57;
        }
        c+=glow*mix(.019,.047,night);
        vec2 s=st-solar.xy;
        s.x*=texel.y/texel.x;
        c+=solar.z*vec3(1.,.57,.29)*(.043*exp(-6.*length(s))+.086*exp(-24.*length(s)))*(1.-night);
        float lum=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(lum),c,1.065);
        c=pow(max(c,vec3(.001)),vec3(1.077,1.052,1.034))*vec3(1.055,1.019,.977);
        c+=vec3(.003,.005,.011)*exp(-lum*6.);
        c+=flash*vec3(.25,.009,.002)*smoothstep(.09,.48,length(st-.5));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(pattern-.5)*.007;
      }
    `,
    })
  )
  quad.frustumCulled = false
  stage.add(quad)
  const sunRay = new T.Vector3(0.585, 0.148, -0.798)
  return (scene: T.Scene, g: Game, night: boolean) => {
    renderer.getDrawingBufferSize(size)
    buffer.setSize(size.x, size.y)
    u.texel.value.set(1 / size.x, 1 / size.y)
    u.projectionY.value = cam.projectionMatrix.elements[5] * 0.5
    u.night.value = Number(night)
    u.splash.value = g.sea.riding ? g.sea.boat.splash * (g.firstPerson ? 1 : 0.52) : 0
    const spot = u.solar.value.copy(sunRay).add(cam.position).project(cam)
    spot.set((1 + spot.x) * 0.5, (1 + spot.y) * 0.5, spot.z < 1 ? 1 : 0)
    const hit = g.fight.impact
    u.flash.value = hit?.hurt ? Math.max(0, 1 - (g.time - hit.at) * 3.8) : 0
    renderer.setRenderTarget(buffer)
    renderer.render(scene, cam)
    renderer.setRenderTarget(null)
    renderer.render(stage, lens)
  }
}
