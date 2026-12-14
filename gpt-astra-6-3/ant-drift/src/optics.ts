import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
`

// Two diffusion scales and an aperture based on the signed focal distance.
// Keep the sky legible in wide shots, even when the ant is in the near field.
export function optics(renderer:T.WebGLRenderer,low:boolean,master:boolean) {
  const type=renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType:T.UnsignedByteType
  const beauty = new T.WebGLRenderTarget(2,2,{type,samples:low?0:master?4:2,depthTexture:new T.DepthTexture(2,2)})
  const soft = new T.WebGLRenderTarget(2,2,{type,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const filter = new T.ShaderMaterial({vertexShader,depthTest:false,depthWrite:false,
    uniforms: { image:{value:beauty.texture}, px:{value:new T.Vector2()} },
    fragmentShader:`
    uniform sampler2D image;
    uniform vec2 px;
    varying vec2 vUv;
    void main(){
      vec3 c=texture2D(image,vUv+px).rgb+texture2D(image,vUv-px).rgb
        +texture2D(image,vUv+vec2(-px.x,px.y)).rgb+texture2D(image,vUv+vec2(px.x,-px.y)).rgb;
      gl_FragColor=vec4(min(c*.25,vec3(8.)),1.);
    }`})
  const finish=new T.ShaderMaterial({vertexShader,depthTest:false,depthWrite:false,
    uniforms:{image:{value:beauty.texture},soft:{value:soft.texture},zMap:{value:beauty.depthTexture},
      px:{value:new T.Vector2()},focus:{value:1},aperture:{value:.5},time:{value:0}},
    fragmentShader:`
    uniform sampler2D image, soft, zMap;
    uniform vec2 px;
    uniform float focus,aperture,time;
    varying vec2 vUv;
    float noise(vec2 p){return fract(52.982*fract(.06711056*p.x+.00583715*p.y));}
    void main() {
      vec2 uv=vUv;
      float d=texture2D(zMap,uv).x;
      float z=.025*450./(450.-d*(450.-.025));
      float coc=clamp(abs(1.-focus/z)*aperture,0.,1.);
      vec3 c=texture2D(image,uv).rgb;
      vec3 wide=textureLod(soft,uv,3.75).rgb, bloom=textureLod(soft,uv,1.8).rgb;
      float radius=clamp(7.5*coc,0.,7.5);
      if (radius>.12) {
        vec3 b=textureLod(soft,uv,max(0.,log2(radius*.7))).rgb;
        c=mix(c,b,smoothstep(.12,1.9,radius)*.92);
      }
      c+=max(vec3(0.),bloom-.52)*.21+max(vec3(0.),wide-.2)*.16;
      c=mix(c,wide,.046);
      vec2 q=uv*2.-1.;
      c*=1.015-.145*dot(q,q);
      c=pow(max(c,vec3(0.)),vec3(1.045));
      c+=vec3(.001,.0025,.004);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=.023*(noise(gl_FragCoord.xy+floor(time*24.)*vec2(21.,9.))-.5);
    }`})
  const pass=new FullScreenQuad(filter)
  return {
    resize(w:number,h:number) {
      beauty.setSize(w,h)
      soft.setSize(Math.ceil(w/2),Math.ceil(h/2))
      filter.uniforms.px.value.set(.53/w,.53/h)
      finish.uniforms.px.value.set(1/w,1/h)
    },
    draw(scene:T.Scene,camera:T.Camera,focus:number,aperture:number,time:number){
      finish.uniforms.focus.value=focus
      finish.uniforms.aperture.value=aperture
      finish.uniforms.time.value=time
      renderer.setRenderTarget(beauty)
      renderer.render(scene,camera)
      renderer.setRenderTarget(soft)
      pass.material=filter; pass.render(renderer)
      renderer.setRenderTarget(null)
      pass.material=finish; pass.render(renderer)
    }
  }
}
