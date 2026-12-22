/**
 * 人物着色器。使用方需要定义宏 FIGURE_LOD（0–3）与 FIGURE_KIND（见 tint.ts，默认步卒）；依赖 shared.ts 的 NOISE 与 uTime。
 * 材质请用 DoubleSide：旗面与部件开口都是单层面。
 */
export const FIGURE_POSE = /* glsl */ `
#ifndef FIGURE_LOD
#define FIGURE_LOD 0
#endif
#ifndef FIGURE_KIND
#define FIGURE_KIND 0
#endif
struct Pose { float raiseR, raiseL, swayR, swayL, walk, stride, headYaw, headPitch, lean, breathe, kneel, wind, seed; };

// 关节（左侧，+x），与雕刻时的静止姿态一致
const vec3 J_SHOULDER=vec3(.188,1.425,-.012), J_ELBOW=vec3(.252,1.14,-.03), J_HAND=vec3(.3,.815,.1), J_HIP=vec3(.092,.92,0.), J_ANKLE=vec3(.106,.085,-.02);
const vec3 J_WAIST=vec3(0.,.98,0.), J_NECK=vec3(0.,1.53,-.018);
const float LEG_UP=.42, LEG_LO=.4157, FLAG_TOP=1.563, FLAG_W=.52, FLAG_H=.4;

/** 屈：绕左右轴旋转，垂下的肢体向前抬 */
void flex(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a), s=sin(a); vec2 q=p.yz-o.yz; p.yz=vec2(q.x*c+q.y*s, q.y*c-q.x*s)+o.yz; n.yz=vec2(n.y*c+n.z*s, n.z*c-n.y*s); }
/** 展：绕前后轴旋转，垂下的肢体向 +x 抬 */
void spread(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a), s=sin(a); vec2 q=p.xy-o.xy; p.xy=vec2(q.x*c-q.y*s, q.x*s+q.y*c)+o.xy; n.xy=vec2(n.x*c-n.y*s, n.x*s+n.y*c); }
/** 转：绕竖轴，前方转向 +x */
void turn(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a), s=sin(a); vec2 q=p.xz-o.xz; p.xz=vec2(q.x*c+q.y*s, q.y*c-q.x*s)+o.xz; n.xz=vec2(n.x*c+n.z*s, n.z*c-n.x*s); }
float boneWeight(uvec4 r, uint a, uint b){ float w=float(r.z)*(1./255.); return (r.x>=a&&r.x<=b?1.-w:0.)+(r.y>=a&&r.y<=b?w:0.); }

/** 旗面在旗杆坐标里的位置：杆顶为原点，x 离杆，y 向上。open 0 收拢 1 展开 */
vec3 clothAt(vec2 uv, float open, float wind, float seed, float t){
  float u=uv.x, v=uv.y, amp=(.012+.05*wind)*u;
  float a=u*7.2-t*(4.6+2.6*wind)+v*1.1+seed*37., b=u*13.5-t*(7.9+3.*wind)-v*2.6+seed*91.;
  vec3 o=vec3(u*FLAG_W*(.985-.03*wind), -v*FLAG_H-u*u*.055*(1.15-.6*wind)*(1.-.4*v)-.01*u*sin(a*.7+v*3.), amp*(sin(a)+.32*sin(b)*u));
  #if FIGURE_LOD < 2
  if(open<.999){
    float g=u*8.6+v*1.3+seed*6., r=.0125+.0105*u+.0045*sin(v*13.+seed*20.)*u+.006*sin(3.14159*v);
    vec3 f=vec3(r*cos(g), -v*FLAG_H*.97-.03*u, r*sin(g));
    o=mix(f,o,smoothstep(0.,1.,open*1.7-(1.-u)*.7));
  }
  #else
  o.xz*=mix(.11,1.,open);
  #endif
  return o;
}
void clothVertex(inout vec3 p, inout vec3 n, vec4 paint, float side, float raise, float both, Pose q){
  float open=smoothstep(.34,.86,raise); vec2 uv=paint.yz;
  vec3 c=clothAt(uv,open,q.wind,q.seed+side*.13,uTime), m;
  #if FIGURE_LOD < 2
  vec2 e=vec2(uv.x>.5?-.04:.04, uv.y>.5?-.06:.06);
  vec3 cu=clothAt(uv+vec2(e.x,0.),open,q.wind,q.seed+side*.13,uTime)-c, cv=clothAt(uv+vec2(0.,e.y),open,q.wind,q.seed+side*.13,uTime)-c;
  m=normalize(cross(cv,cu)*(e.x*e.y>0.?1.:-1.)+vec3(0.,0.,1e-7));
  #else
  float a=uv.x*7.2-uTime*(4.6+2.6*q.wind)+uv.y*1.1+(q.seed+side*.13)*37.;
  m=normalize(vec3(-(.02+.6*q.wind*uv.x)*cos(a)*open*.8, .08, 1.));
  #endif
  // 旗面朝身体中线展开；两旗同举时顺风平行，互不相碰
  float yaw=(q.seed-.5)*.36*open+.1*sin(uTime*.9+q.seed*50.)*q.wind+(side>0.?-2.74*both:.4*both); c.x*=-side; m.x*=-side;
  turn(c,m,vec3(0.),yaw);
  p=vec3(side*J_HAND.x,FLAG_TOP,J_HAND.z)+c; n=-m;
}

/** 举旗：先屈肘提杆，再抬臂过顶、伸肘 */
void raiseAngles(float r, out float shoulder, out float elbow, out float pole){
  float up=smoothstep(.1,1.,r), bend=smoothstep(0.,.42,r)*(1.-smoothstep(.45,1.02,r));
  shoulder=2.5*up+max(r-1.,0.)*1.2; elbow=1.75*bend+.2*r; pole=.06+.11*r-.42*bend*smoothstep(.1,.5,r)+max(r-1.,0.)*1.6;
}

/** 两节腿的反解：髋到踝的目标 → 大腿屈角与小腿合角（均以垂下为零，向前为正） */
vec2 legSolve(vec2 hip, vec2 ankle, float a, float b, float dir){
  vec2 d=ankle-hip; float l=clamp(length(d),abs(a-b)+.02,(a+b)*.9995), g=atan(d.y,-d.x);
  float t=acos(clamp((a*a+l*l-b*b)/(2.*a*l),-1.,1.)), k=3.14159-acos(clamp((a*a+b*b-l*l)/(2.*a*b),-1.,1.));
  return vec2(g+dir*t, g+dir*t-dir*k);
}
/** 步态：返回踝的 (高, 前) 与足俯仰 */
vec3 footPath(float phase, float stride){
  float run=clamp(stride-1.,0.,1.), amp=.36*min(stride,1.)+.15*run, duty=mix(.61,.36,run), t=fract(phase/6.2831853);
  float z,h,f;
  if(t<duty){ float s=t/duty; z=amp*(1.-2.*s); float e=smoothstep(.62,1.,s); h=.075*e; f=.2*(1.-smoothstep(0.,.16,s))-.62*e; }
  else { float s=(t-duty)/(1.-duty), e=s*s*(3.-2.*s); z=amp*(-1.+2.*e); h=mix(.075,0.,s)+mix(.09,.34,run)*sin(3.14159*pow(s,.8))*(1.-.45*s); f=mix(-.62,.2,smoothstep(0.,.8,s)); }
  return vec3(h,z,f)*vec3(min(stride,1.),1.,min(stride,1.));
}

void poseFigure(inout vec3 p, inout vec3 n, uvec4 rig, vec4 paint, Pose q){
  vec3 rest=p; float run=clamp(q.stride-1.,0.,1.), go=min(q.stride,1.);
  float wLeg=boneWeight(rig,7u,10u), wTorso=boneWeight(rig,1u,6u)+boneWeight(rig,11u,12u);
  float drop=.028*go+.05*run-(.014*go+.035*run)*cos(q.walk*2.+.5)+.405*q.kneel;

  // 手臂与旗
  float wR=boneWeight(rig,3u,4u)+boneWeight(rig,11u,11u), wL=boneWeight(rig,5u,6u)+boneWeight(rig,12u,12u);
  if(wR+wL>0.){
    float side=wL>wR?1.:-1., wArm=max(wR,wL), raise=side>0.?q.raiseL:q.raiseR, sway=side>0.?q.swayL:q.swayR;
    float wFore=side>0.?boneWeight(rig,6u,6u)+boneWeight(rig,12u,12u):boneWeight(rig,4u,4u)+boneWeight(rig,11u,11u), wFlag=boneWeight(rig,11u,12u);
    #if FIGURE_LOD >= 2
    wArm=step(.5,wArm); wFore=step(.5,wFore); wFlag=step(.5,wFlag);
    #endif
    float A,B,C; raiseAngles(raise,A,B,C);
    float swing=sin(q.walk+(side>0.?0.:3.14159))*(.3*go+.45*run)*(1.-clamp(raise*2.,0.,1.)); A+=swing; B+=max(swing,0.)*.5+run*.9*(1.-clamp(raise*2.,0.,1.));
    vec3 m=vec3(side,1.,1.);
    if(wFlag>0.){
      if(int(rig.w)==8||int(rig.w)==9) clothVertex(p,n,paint,side,raise,smoothstep(.45,.95,min(q.raiseR,q.raiseL)),q);
      spread(p,n,J_HAND*m,-side*(.05*(1.-raise)+.04*raise)*wFlag+sway*.7*wFlag);
      flex(p,n,J_HAND*m,(C-A-B)*wFlag);
    }
    flex(p,n,J_ELBOW*m,B*wFore);
    flex(p,n,J_SHOULDER*m,A*wArm);
    spread(p,n,J_SHOULDER*m,(sway*.4+side*.05*sin(clamp(raise,0.,1.)*3.14159))*wArm);
    p.y+=.022*smoothstep(.3,1.,raise)*wArm;
  }
  // 头颈
  float wHead=boneWeight(rig,2u,2u);
  if(wHead>0.){
    #if FIGURE_LOD < 2
    // 千人千面：脸宽、下颌、鼻与面长随 seed 轻微变化
    float s1=fract(q.seed*7.31)-.5, s2=fract(q.seed*13.7)-.5, s3=fract(q.seed*29.1)-.5; vec3 h=p-vec3(0.,1.66,0.);
    p.x*=1.+wHead*(.07*s1+.11*s2*smoothstep(0.,-.09,h.y)); p.y+=wHead*h.y*(.05*s3-.03*s1); p.z+=wHead*.004*s2*smoothstep(.09,.115,h.z);
    #endif
    #if FIGURE_LOD < 2 && FIGURE_KIND == 0
    if(rig.w==1u&&rest.z>.066&&rest.y<1.63) p.z-=.03*step(fract(q.seed*5.77),.3); // 三成人不留须
    #endif
    turn(p,n,J_NECK,q.headYaw*wHead); flex(p,n,J_NECK,q.headPitch*wHead);
  }
  // 躯干
  if(wTorso>0.){
    turn(p,n,J_WAIST,-(.09*go+.12*run)*sin(q.walk)*wTorso*(1.-.8*wHead));
    #if FIGURE_LOD < 2
    p.z+=.0045*sin(q.breathe)*wTorso*smoothstep(1.02,1.28,rest.y)*smoothstep(1.55,1.4,rest.y)*step(0.,rest.z);
    p.y+=.0035*sin(q.breathe-.4)*wTorso*smoothstep(1.1,1.4,rest.y);
    #endif
    flex(p,n,J_WAIST,-(q.lean+.03*go+.16*run)*wTorso);
  }
  // 腿与裙摆
  if(wLeg>0.&&(q.stride>0.||q.kneel>0.)){
    float side=rest.x>0.?1.:-1.; vec3 m=vec3(side,1.,1.); vec2 hip=vec2(J_HIP.y-drop,0.);
    vec3 f=footPath(q.walk+(side>0.?3.14159:0.),q.stride);
    vec2 to=vec2(J_ANKLE.y+f.x,J_ANKLE.z+f.y); float foot=f.z;
    if(q.kneel>0.){ to=mix(to,side>0.?vec2(.085,.3):vec2(.12,-.4),q.kneel); foot=mix(foot,side>0.?0.:-1.15,q.kneel); }
    vec2 a=legSolve(hip,to,LEG_UP,LEG_LO,1.);
    float wShin=boneWeight(rig,8u,8u)+boneWeight(rig,10u,10u);
    if(wShin>0.){ float wf=smoothstep(.135,.085,rest.y); flex(p,n,J_ANKLE*m,(foot-a.y)*wf*wShin); flex(p,n,vec3(m.x*J_HIP.x,.5,.004),(a.y-a.x)*wShin); }
    flex(p,n,J_HIP*m,a.x*wLeg);
  }
  #if FIGURE_LOD < 2
  // 衣摆随风
  if(rig.w==2u&&rest.y<.95){ float k=.95-rest.y; p.xz+=k*k*q.wind*vec2(.03*sin(uTime*2.1+q.seed*60.+rest.y*5.),.045*sin(uTime*2.7+q.seed*80.+rest.x*6.)); }
  #endif
  p.y-=drop;
}
`

export const FIGURE_SURFACE = /* glsl */ `
#ifndef FIGURE_LOD
#define FIGURE_LOD 0
#endif
#ifndef FIGURE_KIND
#define FIGURE_KIND 0
#endif
struct FigureTint { vec3 robe; vec3 armor; vec3 cord; vec3 trouser; vec3 flagR; vec3 flagL; float skin; float wear; };

/** 高度沿屏幕两个方向的差分 → 世界法线扰动。rest 在三角形内线性，结果平滑 */
vec3 relief(vec3 N, float hx, float hy){
  vec3 dx=dFdx(vP), dy=dFdy(vP), r1=cross(dy,N), r2=cross(N,dx); float d=dot(dx,r1);
  return normalize(max(abs(d),1e-12)*N-sign(d)*(hx*r1+hy*r2));
}
/** 周期纹理在像素变粗时淡出 */
float finer(vec2 c){ vec2 w=fwidth(c); return smoothstep(.42,.14,max(w.x,w.y)); }

/** 甲片：返回高度（米）；id 为片号，edge 为到片缘的距离（米），pin 为甲钉，lace 为甲带 */
float plate(vec3 r, float arm, out vec2 id, out float edge, out float pin, out float lace){
  float v,cw,ch,u,dir=1.;
  if(arm>.5){
    vec3 s=vec3(sign(r.x)*.188,1.425,-.012), ax=normalize(vec3(sign(r.x)*.064,-.285,-.018)), q=r-s; float t=dot(q,ax); vec3 k=q-ax*t;
    ch=.046; cw=.058; v=1.-fract((t+.08)/ch); id.y=floor((t+.08)/ch)+20.; u=atan(k.z,k.x*sign(r.x))*.082/cw+.5;
  } else {
    float a=atan(r.x/.19,(r.z-.004)/.138); cw=.0535; u=a*(20./6.2831853)+.5;
    if(r.y>1.02){ ch=.058; float t=(r.y-1.02)/ch; v=fract(t); id.y=floor(t); } else { ch=.052; float t=(1.02-r.y)/ch; v=fract(t); id.y=-1.-floor(t); dir=-1.; }
  }
  id.x=floor(u); float x=fract(u)-.5; vec2 q=vec2(x*cw,(v-.5)*ch);
  // 片面略拱，下缘圆角
  vec2 b=vec2(cw*.5-.0012,ch*.5-.0009), d=abs(q)-b+.006; edge=-(length(max(d,0.))+min(max(d.x,d.y),0.)-.006);
  float h=.0024*smoothstep(0.,.0035,edge)-.09*q.x*q.x*4.;
  vec2 o=vec2(abs(q.x)-cw*.31,q.y+ch*.16); float e=length(o); vec2 o2=vec2(abs(q.x)-cw*.31,q.y-ch*.27); e=min(e,length(o2));
  pin=smoothstep(.0034,.0024,e); h+=.0016*sqrt(max(1.-e*e/1.1e-5,0.));
  float l=dir<0.||arm>.5?max(abs(q.x)-.003,abs(q.y-ch*.14)-ch*.25):max(abs(abs(q.x)-cw*.09)-.0017,abs(q.y-ch*.3)-ch*.1);
  lace=smoothstep(.0008,-.0006,l); h+=lace*(.0017+.0006*sin(q.y*2100.));
  return h;
}

/** 头部原点高度（两眼连线） */
const float HEAD_Y=1.66;
/** 眉的浓淡 */
float brow(vec3 r){
  float x=abs(r.x), y=r.y-HEAD_Y, s=(x-.0125)/.0385; if(r.z<.045||y<.009||y>.04) return 0.;
  float c=.0192+.0098*sin(clamp(s,0.,1.)*2.3)-.0035*s, w=mix(.0042,.0016,clamp(s,0.,1.));
  return smoothstep(w*1.35,w*.45,abs(y-c))*smoothstep(-.09,.1,s)*smoothstep(1.12,.8,s);
}
float strands(vec3 r, out float tone){
  vec3 c=vec3(-.03,HEAD_Y+.125,-.018), d=r-c; float a,l;
  if(r.y<HEAD_Y-.02&&r.z>.05){ a=r.y*900.+r.x*200.; l=r.x*30.; }
  else if(length(d*vec3(1.,.7,1.))<.034){ a=atan(d.x,d.z)*14.+d.y*620.; l=d.y*40.; }
  else { float z=length(d.xz)+.0001; a=atan(d.x,d.z)*46.; l=z*9.+d.y*9.; }
  float n1=vnoise(vec2(a,l)), n2=vnoise(vec2(a*2.7+9.,l*1.6)); tone=n1*.6+n2*.4;
  return .0011*n1+.0006*n2;
}
float cloth(vec3 r){ return .0032*vnoise3(r*vec3(17.,7.,17.))+.0012*vnoise3(r*vec3(43.,21.,43.)+5.); }

void figureSurface(int mat, vec3 rest, vec3 restN, vec4 paint, FigureTint t, float detail, inout Surf s){
  vec3 N=s.N; float ao=paint.x; bool near=detail>.01; vec3 rx=vec3(0.), ry=vec3(0.);
  #if FIGURE_LOD < 2
  rx=dFdx(rest); ry=dFdy(rest);
  #else
  near=false;
  #endif
  float grime=near?vnoise3(rest*vec3(14.,9.,14.)+t.wear*7.):.5;
  s.metal=0.; s.rough=.85; s.ao=ao;
  if(mat==0){ // 肤
    vec3 c=mix(vec3(.47,.285,.185),vec3(.25,.135,.075),t.skin); float warm=paint.w;
    c=mix(c,c*vec3(1.12,.74,.66),warm*.5);
    c=mix(c,vec3(.27,.105,.08)*mix(1.25,.8,t.skin),paint.y*.8);
    if(near){ float m=vnoise3(rest*190.),k=vnoise3(rest*620.); c*=.93+.14*vnoise3(rest*38.); 
      float hair=max(paint.z,brow(rest))*(.5+.8*vnoise(vec2(rest.y*1500.-abs(rest.x)*750.,abs(rest.x)*330.+rest.y*160.))); c=mix(c,vec3(.016,.012,.01),clamp(hair,0.,1.)*.92);
      #define PORE(r) (.00005*vnoise3((r)*900.)+.00016*vnoise3((r)*230.)+.0005*vnoise3((r)*70.))
      float h0=PORE(rest); N=relief(N,(PORE(rest+rx)-h0)*detail,(PORE(rest+ry)-h0)*detail); s.rough=.5+.14*k-.1*paint.y-.06*warm; }
    else { c=mix(c,vec3(.016,.012,.01),max(paint.z,brow(rest))*.8); s.rough=.58; }
    #if FIGURE_LOD > 0
    { vec2 e=vec2((abs(rest.x)-.0312)/.0145,(rest.y-HEAD_Y-.0008)/.0044); float k=dot(e,e); if(rest.z>.04&&k<1.) c=mix(vec3(.34,.29,.25),vec3(.012,.008,.006),max(smoothstep(.4,.2,abs(e.x)),smoothstep(.45,.95,k)));
      float x=abs(rest.x), y=rest.y-HEAD_Y; if(rest.z>.05){ c*=1.-.6*smoothstep(.0022,.0008,abs(y+.0658))*step(x,.026);
        #if FIGURE_KIND != 4 && FIGURE_KIND != 5
        c=mix(c,vec3(.016,.012,.01),smoothstep(.0042,.0022,abs(y+.0555+.12*x))*smoothstep(.036,.03,x)*.9);
        #endif
      } }
    #endif
    s.albedo=c*(.55+.45*ao); s.trans=.12;
  } else if(mat==1){ // 发
    float tone=.5; s.albedo=vec3(.017,.0135,.0115); s.rough=.46;
    if(near){ float h0=strands(rest,tone),b; N=relief(N,(strands(rest+rx,b)-h0)*detail,(strands(rest+ry,b)-h0)*detail); s.albedo*=.6+.9*tone; s.rough=.38+.2*tone; s.ao*=.6+.5*tone; }
  } else if(mat==2||mat==10||mat==15){ // 麻布战袍、裤与绑腿、呢料
    vec3 c=mat==10?t.trouser:t.robe;
    if(mat==2&&paint.w>.5) c=paint.y>.5?vec3(.33,.285,.21):mix(t.robe,t.cord,.4)*.5;
    if(near){
      float h0=cloth(rest); N=relief(N,(cloth(rest+rx)-h0)*detail,(cloth(rest+ry)-h0)*detail);
      vec2 w=vec2(abs(restN.x)>abs(restN.z)?rest.z:rest.x,rest.y)*3000.; float f=finer(w*.16)*detail;
      float th=(sin(w.x)*.5+.5)*(sin(w.y)*.5+.5); c*=mix(1.,.82+.5*th,f)*(.86+.28*vnoise3(rest*70.));
      if(mat==10&&rest.y<.452){ // 绑腿：螺旋缠绕，上缘压下一圈
        #define WRAP(r) fract((r).y/.047+atan(abs((r).x)-.1,(r).z+.01)/6.2831853)
        float w0=WRAP(rest), k=.0028*(1.-w0); float a1=.0028*(1.-WRAP(rest+rx))-k, a2=.0028*(1.-WRAP(rest+ry))-k; N=relief(N,clamp(a1,-.0009,.0009)*detail,clamp(a2,-.0009,.0009)*detail);
        c*=.62+.38*smoothstep(0.,.16,1.-w0)+.12*vnoise3(rest*30.); }
      c=mix(c,vec3(.26,.185,.11),(.5*smoothstep(.75,.05,rest.y)+.06)*smoothstep(.35,.8,grime)*t.wear);
    } else c=mix(c,vec3(.3,.215,.13),.28*smoothstep(.75,.05,rest.y)*t.wear);
    s.albedo=c; s.rough=.9; s.trans=.08;
  } else if(mat==3){ // 髹漆札甲
    vec3 c=t.armor;
    if(near){
      vec2 id,i2; float e,p,l,e2,p2,l2; float h0=plate(rest,paint.y,id,e,p,l);
      float hx=plate(rest+rx,paint.y,i2,e2,p2,l2)-h0; if(i2!=id) hx=clamp(hx,-.0008,.0008); float hy=plate(rest+ry,paint.y,i2,e2,p2,l2)-h0; if(i2!=id) hy=clamp(hy,-.0008,.0008);
      N=relief(N,hx*detail,hy*detail);
      float r=hash12(id+3.7), sc=vnoise3(rest*vec3(90.,240.,90.));
      c*=.72+.6*r; float wear=smoothstep(.0045,.0004,e+.007*(vnoise3(rest*60.)-.3))*(.3+.6*t.wear);
      c=mix(c,vec3(.17,.105,.062),wear*.6); s.rough=.36+.2*sc+.22*wear;
      c=mix(c,vec3(.34,.21,.1),p*.85); s.metal=p*.75;
      c=mix(c,t.cord*(.55+.3*sin(rest.y*2100.)*finer(vec2(rest.y*330.)))*(.6+.5*r),l); s.rough=mix(s.rough,.82,l);
      float gap=smoothstep(.0,.0026,e); s.ao*=mix(1.,.35+.65*gap,detail);
      c=mix(c,vec3(.3,.215,.13),t.wear*(.05+.4*smoothstep(.0035,0.,e))*smoothstep(.4,.85,grime));
    } else { c=mix(c*vec3(.92,1.02,1.),vec3(.2,.14,.085),.05+.08*t.wear); s.rough=.72; }
    s.albedo=c;
  } else if(mat==4){ s.albedo=t.cord*(near?.7+.5*(sin((rest.x+rest.y*1.3+rest.z)*1500.)*.5+.5)*finer(vec2((rest.x+rest.y*1.3+rest.z)*240.)):1.); s.rough=.75; }
  else if(mat==5){ // 革
    vec3 c=vec3(.052,.03,.018); if(near){ float k=vnoise3(rest*160.); c*=.7+.6*k; float h0=.0006*vnoise3(rest*230.); N=relief(N,.0006*vnoise3((rest+rx)*230.)-h0,.0006*vnoise3((rest+ry)*230.)-h0); s.rough=.5+.25*k; }
    c=mix(c,vec3(.3,.215,.13),t.wear*smoothstep(.2,.0,rest.y)*(.35+.6*grime)); s.albedo=c;
  } else if(mat==6||mat==19){ // 青铜、钢
    vec3 c=mat==6?vec3(.62,.41,.17):vec3(.56,.56,.55); float pat=0.; s.rough=.34;
    if(near){ pat=smoothstep(.5,.78,vnoise3(rest*75.)*.65+vnoise3(rest*210.)*.35+(1.-ao)*.35); s.rough=.3+.22*vnoise3(rest*130.); }
    s.metal=1.-pat*.85; s.albedo=mix(c,mat==6?vec3(.095,.2,.155):vec3(.12,.07,.045),pat*.8); s.rough=mix(s.rough,.8,pat);
  } else if(mat==7){ vec3 c=vec3(.17,.09,.042); if(near) c*=.65+.7*vnoise(vec2(rest.x*700.+rest.z*500.,rest.y*18.)); s.albedo=c; s.rough=.55; }
  else if(mat==8||mat==9){ // 旗：丝绸
    vec3 c=mat==8?t.flagR:t.flagL; vec2 uv=paint.yz;
    if(near){ vec2 w=uv*vec2(520.,400.)*6.2831853*.5; float f=finer(w*.16)*detail; c*=mix(1.,.86+.28*(sin(w.x)*.5+.5)*(sin(w.y)*.5+.5),f);
      float hem=min(min(uv.x,1.-uv.x)*.52,min(uv.y,1.-uv.y)*.4); c*=.82+.18*smoothstep(.006,.011,hem); c*=.94+.1*vnoise(uv*vec2(9.,5.)); }
    s.albedo=c; s.rough=.78; s.trans=.7; s.ao=1.;
  } else if(mat==11){ s.albedo=vec3(.42,.31,.15)*(near?.75+.4*vnoise(vec2(rest.x*300.,rest.z*20.)):1.); s.rough=.6; }
  else if(mat==14){ s.albedo=t.trouser; s.rough=.42; s.trans=.2; }
  else if(mat==16){ s.albedo=vec3(.55,.52,.47); s.rough=.6; }
  else if(mat==17){ s.albedo=vec3(.42,.5,.4); s.rough=.18; s.trans=.5; }
  else if(mat==18){ // 眼
    vec3 g=normalize(restN+vec3(0.,.02,0.)); float r=length(g.xy), fr=step(0.,g.z);
    float iris=smoothstep(.485,.455,r)*fr, pupil=smoothstep(.2,.17,r)*fr;
    vec3 c=vec3(.58,.51,.46)*(1.-.35*smoothstep(.5,.95,abs(g.x))); c=mix(c,vec3(.045,.021,.011)*(1.2+.9*sin(atan(g.x,g.y)*31.)*.3)*smoothstep(.5,.3,r)+vec3(.006),iris); c=mix(c,vec3(.003),pupil);
    s.albedo=c*(.35+.65*smoothstep(.42,-.1,g.y))*(.5+.5*ao); s.rough=.09; s.ao=.4+.6*ao;
  }
  s.N=N;
}
`
