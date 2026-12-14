import * as T from 'three'

// Spot-reading the subject distance keeps a companion just behind the player in focus.
export function makeLens(renderer: T.WebGLRenderer) {
  const mobile = matchMedia('(pointer:coarse)').matches
  const floatBuffer = !mobile && renderer.extensions.has('EXT_color_buffer_float')
  const gl = renderer.getContext() as WebGL2RenderingContext
  const support = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    floatBuffer ? gl.RGBA16F : gl.RGBA8,
    gl.SAMPLES,
  ) as Int32Array
  const samples = Math.min(mobile ? 2 : 4, Math.max(0, ...support))
  const target = new T.WebGLRenderTarget(1, 1, {
    type: floatBuffer ? T.HalfFloatType : T.UnsignedByteType,
    samples,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const size = new T.Vector2()
  const uniforms = {
    photo: { value: target.texture },
    zTex: { value: target.depthTexture },
    size: { value: size },
    near: { value: 0 },
    far: { value: 0 },
    distanceToSubject: { value: 3 },
    aperture: { value: 1 },
    gold: { value: 0 },
  }
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      defines: { RAYS: mobile ? 7 : 12 },
      vertexShader: `varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    varying vec2 v;
    uniform sampler2D photo,zTex;
    uniform vec2 size;
    uniform float near,far,distanceToSubject,aperture,gold;
    float distanceAt(vec2 p){
      return (near*far)/(far-texture2D(zTex,p).r*(far-near));
    }
    // A paired sample ignores the linear change of depth across a sloping surface.
    float occlusion(vec2 q,float center){
      float x=distanceAt(v+q),y=distanceAt(v-q);
      vec2 dz=vec2(center-x,center-y);
      float radius=clamp(.032*center,.065,.34);
      vec2 w=1.-smoothstep(.1*radius,radius,abs(dz));
      return max(0.,dot(clamp(dz/(.28*radius),-1.,1.),w));
    }
    void main(){
      float z=distanceAt(v);
      vec2 px=1./size;
      float coc=smoothstep(.27,.96,1.-distanceToSubject/max(z,.05));
      float r=coc*aperture*size.y*.0048;
      vec3 color=texture2D(photo,v).rgb;
      if(r>.38){
        vec2 dir=vec2(.7,.71414);
        float sum=1.;
        for(int i=0;i<RAYS;i++){
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
          vec2 p=v+dir*px*r*sqrt((float(i)+.5)/float(RAYS));
          float weight=smoothstep(.03,.57,1.-distanceToSubject/max(.05,distanceAt(p)));
          color+=weight*texture2D(photo,p).rgb;
          sum+=weight;
        }
        color/=sum;
      }
      if(z<21.){
        vec2 u=px*size.y*clamp(.038/z,.0035,.015);
        float ao=occlusion(vec2(u.x,0.),z)+occlusion(vec2(0.,u.y),z)
           +occlusion(.4*u,z)+occlusion(.4*u*vec2(-1.,1.),z);
        color*=1.-.36*min(ao*.33,1.)*(1.-smoothstep(10.,21.,z));
      }
      // Compress only the specular highlights. Preserve the palette of the ink and paint.
      vec3 h=max(color-.76,0.);
      color=min(color,vec3(.76))+h/(1.+h*3.85);
      color*=vec3(1.042,1.011,.975)+gold*vec3(.035,.012,.004);
      vec2 uv=v-.5;
      color*=1.018-.31*dot(uv,uv);
      color=pow(max(color,vec3(0.)),vec3(1.036));
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  scene.add(quad)
  return (world: T.Scene, cam: T.PerspectiveCamera, focus: T.Vector3, dusk: number, indoors: boolean) => {
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x, size.y)
    uniforms.near.value = cam.near
    uniforms.far.value = cam.far
    uniforms.distanceToSubject.value = cam.position.distanceTo(focus)
    uniforms.aperture.value =
      (indoors ? 0.33 : 0.45) * T.MathUtils.smoothstep(uniforms.distanceToSubject.value, 1.12, 2.66)
    uniforms.gold.value = dusk
    renderer.setRenderTarget(target)
    renderer.render(world, cam)
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  }
}

// Broad softboxes and a narrow strip are reflected in the enamel, glass and metal.
export function studioReflection() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, 256)
  for (const [stop, color] of [
    [0, '#bddbff'],
    [0.48, '#7794b4'],
    [0.52, '#574638'],
    [1, '#ac978b'],
  ] as const)
    gradient.addColorStop(stop, color)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 512, 256)
  ctx.fillStyle = '#fffbee'
  for (const [x, y, w, h] of [
    [55, 41, 96, 57],
    [338, 80, 67, 20],
    [255, 42, 8, 82],
    [466, 79, 29, 69],
  ])
    ctx.fillRect(x, y, w, h)
  const env = new T.CanvasTexture(canvas)
  env.mapping = T.EquirectangularReflectionMapping
  env.colorSpace = T.SRGBColorSpace
  return env
}
