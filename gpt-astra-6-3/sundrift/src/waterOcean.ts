import * as T from 'three'
import { waterline } from './bay'

// This is the same phase as bay.waterY(). Buoyant hulls, foam, launch ramps
// and the vertex grid all read the same clock. Base height never heaves inland.
export const swell = `
  float surfaceHeight(vec2 p,float clockTime) {
    vec2 phase=vec2(dot(p,vec2(.123,.075))-clockTime*1.68,
                    dot(p,vec2(-.057,.211))+clockTime*2.13);
    return ${waterline}+clamp((p.x-41.)/22.,0.,1.)*dot(vec2(.105,.052),sin(phase));
  }
`

// Camera-relative stretched grid. Sub-metre tessellation under the camera,
// broad bands near the horizon. Only sampling density changes with the view,
// all wave coordinates are in metres and stay fixed as the camera turns.
const oceanVertex =
  swell +
  `
  uniform float t;
  varying vec3 pos;
  varying vec2 slope;
  void main(){
    vec2 q=vec2(position.x,-position.y);
    vec2 q2=q*q;
    vec2 offset=q*(64.+1580.*q2*q2*q2);
    vec2 p=cameraPosition.xz+offset;
    p.x=max(p.x,40.);
    float fade=1.-smoothstep(90.,235.,length(offset));
    float y=mix(${waterline},surfaceHeight(p,t),fade);
    float amp=clamp((p.x-41.)/22.,0.,1.);
    vec2 angles=vec2(dot(p,vec2(.123,.075))-1.68*t,dot(p,vec2(-.057,.211))+2.13*t);
    vec2 d=cos(angles)*vec2(.105,.052);
    slope=(vec2(.123,.075)*d.x+vec2(-.057,.211)*d.y)*amp*fade;
    pos=vec3(p.x,y,p.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`

const oceanFragment = `
  varying vec3 pos;
  varying vec2 slope;

  // Two counter-propagating trains of short ripples, with extra nearby
  // capillaries. Distant detail fades before the glitter can alias.
  float waveNoise(vec2 q){
    float a=.56*n(q);
    mat2 turn=mat2(1.63,1.32,-1.32,1.63);
    q=turn*q+21.6;a+=.25*n(q);
    q=turn*q+57.3;a+=.13*n(q);
    return a+.06*n(turn*q);
  }

  void main(){
    vec2 p=pos.xz;
    vec3 v=cameraPosition-pos;
    float range=max(length(v),.001);
    v/=range;
    float nearField=1.-smoothstep(15.,67.,range);
    vec2 flow=p+vec2(.41,-.24)*t;
    vec2 bend=vec2(n(flow*.31),n(flow*.23+33.))-.5;
    float a=waveNoise(p*vec2(1.62,.73)+.76*bend+vec2(.64,.23)*t);
    float b=waveNoise(p*vec2(.76,3.11)-.73*bend-vec2(.31,.81)*t);
    vec2 ripples=vec2(a-.5,b-.5);
    if(nearField>0.){
      ripples+=nearField*.156*(vec2(n(p*vec2(9.7,5.3)+t*.79),n(p*vec2(5.1,14.3)-t*1.24))-.5);
    }
    float distant=smoothstep(45.,275.,range);
    vec2 tangent=ripples*vec2(.53,.4)*(1.-.59*distant)-slope;
    vec3 normal=normalize(vec3(tangent.x,1.,tangent.y));
    vec3 r=reflect(-v,normal);
    float fresnel=pow(clamp(1.-dot(normal,v),0.,1.),4.);
    float solar=max(0.,dot(r,sun));
    float glint=pow(solar,640.)+pow(solar,105.)*.21;
    float depth=smoothstep(40.,130.,p.x+9.*bend.x);
    vec3 body=mix(vec3(.235,.842,.796),vec3(.018,.343,.536),depth);
    // Shallow refraction, mottled bottom and patches catching the light.
    body+=vec3(.09,.19,.22)*(a+b-1.)+vec3(.04,.08,.095)*bend.x;
    body+=vec3(.14,.14,.11)*(1.-depth)*nearField*pow(1.-min(1.,abs(a-b)*3.2),5.);
    vec3 sky=mix(vec3(.99,.772,.588),vec3(.29,.657,.939),smoothstep(-.08,.39,r.y));
    sky+=vec3(.23,.085,.025)*pow(solar,9.);
    vec3 c=mix(body,sky,.078+.46*fresnel);
    c+=vec3(.84,.63,.337)*glint;

    float beach=p.x-41.;
    float foam=0.;
    if(beach<9.){
      float front=beach+1.14*sin(t*1.24+p.y*.089+1.5*bend.y)+a-.45;
      float broken=smoothstep(.3,.67,b+.35*bend.x);
      foam=(1.-smoothstep(.15,2.6,front))*broken;
      float surge=abs(sin(.94*beach+.94*t+.7*bend.y+.87*a));
      foam+=.7*(1.-smoothstep(.06,.39,surge))*smoothstep(.31,.63,a)*(1.-smoothstep(2.,8.,beach));
    }
    c=mix(c,vec3(.965,.821,.731),smoothstep(160.,940.,range));

    if(night>.0){
      vec2 pier=vec2(96.,-33.)-cameraPosition.xz;
      float strip=dot(pier,vec2(v.z,-v.x))/max(length(pier),.01)+.32*ripples.x;
      float reflections=(1.-smoothstep(.008,.125,abs(strip)))*smoothstep(.89,1.29,a+b)*step(.001,dot(pier,-v.xz));
      vec3 dark=mix(vec3(.067,.143,.241),vec3(.039,.084,.192),depth);
      dark+=vec3(.224,.119,.242)*fresnel+vec3(.397,.589,.97)*glint;
      dark+=vec3(.045,.135,.176)*(a+b-1.)+.07*smoothstep(1.23,1.36,a+b);
      dark+=mix(vec3(.96,.37,.31),vec3(.29,.84,1.),b)*reflections;
      c=mix(c,mix(dark,vec3(.18,.115,.281),smoothstep(200.,810.,range)),night);
    }
    c=mix(c,mix(vec3(.97,1.,.96),vec3(.36,.69,.82),night),clamp(foam,0.,.92));
    gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
    #include <colorspace_fragment>
  }`

export function oceanSurface(noise: string, uniforms: Record<string, T.IUniform>) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2, 144, 144),
    new T.ShaderMaterial({
      vertexShader: oceanVertex,
      fragmentShader: noise + oceanFragment,
      uniforms,
    })
  )
  mesh.name = 'Rolling bay'
  mesh.frustumCulled = false
  // Opaque land and hulls can reject ocean fragments before the noise lookups.
  mesh.renderOrder = 5
  return mesh
}
