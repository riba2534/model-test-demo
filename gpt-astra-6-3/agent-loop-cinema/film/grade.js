import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

// Linear-light lens pass. Blur distant scenery without bleeding foreground silhouettes.
export function lens(renderer,width,height,camera){
  const buffer=new T.WebGLRenderTarget(width,height,{
    type:T.HalfFloatType,samples:4,depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType)
  })
  const mat=new T.ShaderMaterial({
    uniforms:{colorTex:{value:buffer.texture},depthTex:{value:buffer.depthTexture},focus:{value:10},
      near:{value:camera.near},far:{value:camera.far},strength:{value:1},scale:{value:1}},
    vertexShader:'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
    varying vec2 coord;
    uniform sampler2D colorTex,depthTex;
    uniform float focus,near,far,strength,scale;
    float dist(vec2 uv){
      return near*far/(far-texture2D(depthTex,uv).x*(far-near));
    }
    const vec2 aspect=vec2(.5625,1.);
    void main(){
      vec2 uv=coord;
      float d=dist(uv);
      vec3 col=texture2D(colorTex,uv).rgb;
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float phi=grain*6.283185;
      vec2 dir=vec2(cos(phi),sin(phi));
      mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
      float blur=(smoothstep(1.0,5.8,d-focus)*.008+smoothstep(1.3,3.,focus-d)*.005)*strength;
      float occ=0.;
      vec3 acc=col;float wt=1.;
      float aod=.026*scale;
      for(int i=0;i<18;i++){
        dir=turn*dir;
        float s=(float(i)+grain+.15)/18.;
        vec2 delta=dir*aspect;
        float dd=d-dist(uv+delta*aod*s);
        occ+=smoothstep(.003,.025,dd)*(1.-smoothstep(.025,.37,dd));
        if(blur>.0001){
          vec2 tap=uv+delta*sqrt(s)*blur;
          float w=step(d-.65,dist(tap));
          acc+=texture2D(colorTex,tap).rgb*w;wt+=w;
        }
      }
      col=acc/wt;
      col*=1.-min(occ*.039,.4);
      vec2 q=uv-.5;
      col*=1.042-.24*dot(q,q);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(grain-.5)*.008;
    }`
  })
  const quad=new FullScreenQuad(mat)
  return (scene,focus,strength=1)=>{
    mat.uniforms.focus.value=focus
    mat.uniforms.strength.value=strength
    mat.uniforms.scale.value=10/focus
    renderer.setRenderTarget(buffer)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    quad.render(renderer)
  }
}
