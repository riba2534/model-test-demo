/**
 * 人物着色器。使用方需要定义宏 FIGURE_LOD（0–3）与 FIGURE_KIND（见 tint.ts，默认步卒）；依赖 shared.ts 的 NOISE 与 uTime。
 * 材质请用 DoubleSide：旗面与部件开口都是单层面。
 */
import { BIG } from './officer.ts'
import { armConsts, POSES, SIT } from './poses.ts'

export const FIGURE_POSE = /* glsl */ `
#ifndef FIGURE_LOD
#define FIGURE_LOD 0
#endif
#ifndef FIGURE_KIND
#define FIGURE_KIND 0
#endif
struct Pose { float raiseR, raiseL, swayR, swayL, walk, stride, headYaw, headPitch, lean, breathe, kneel, wind, seed; };

// 坐姿、骑姿相对站姿的位移
#if FIGURE_KIND == 2
const vec3 LIFT=vec3(0.,.56,-.03);
#elif FIGURE_KIND == 1
const vec3 LIFT=vec3(0.,${SIT},0.);
#else
const vec3 LIFT=vec3(0.);
#endif
// 关节（左侧，+x），与雕刻时的静止姿态一致
const vec3 J_SHOULDER=vec3(.188,1.425,-.012), J_ELBOW=vec3(.252,1.14,-.03), J_HAND=vec3(.3,.815,.1), J_HIP=vec3(.092,.92,0.), J_ANKLE=vec3(.106,.085,-.02);
#if FIGURE_KIND == 0
const vec3 J_WRIST=vec3(.3,.818,.046);
#else
const vec3 J_WRIST=J_HAND;
#endif
const vec3 J_WAIST=vec3(0.,.98,0.), J_NECK=vec3(0.,1.53,-.018);
const float LEG_UP=.42, LEG_LO=.4157;
#if FIGURE_KIND == 6
const float FLAG_TOP=${(BIG.y1 - 0.012).toFixed(3)}, FLAG_W=${BIG.w.toFixed(3)}, FLAG_H=${BIG.h.toFixed(3)};
#else
const float FLAG_TOP=1.563, FLAG_W=.52, FLAG_H=.4;
#endif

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
  float yaw=(q.seed-.5)*.36*open+.1*sin(uTime*.9+q.seed*50.)*q.wind+(side>0.?-2.74:FIGURE_KIND==6?2.74:.4)*both; c.x*=-side; m.x*=-side;
  turn(c,m,vec3(0.),yaw);
  p=vec3(side*J_HAND.x,FLAG_TOP,J_HAND.z)+c; n=-m;
}

#if FIGURE_KIND == 0
/** 每人的站姿：x 重心偏移（向 +x 为正），y 前后错脚，z 脚尖外撇，w 耸肩 */
vec4 stance(float seed){ vec4 h=fract(seed*vec4(41.3,97.7,23.9,61.1)); float a=h.x<.3?0.:h.x<.62?1.:-1.; return vec4(a*(.012+.022*h.y),(h.y-.5)*.17,.1+.26*h.z,(h.w-.5)*.09); }
#endif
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

#if FIGURE_KIND == 2
/** 马腿的角度：x 根部（向前为正），y 中段合角，z 球节，w 着地权重。t=0 为落蹄 */
vec4 gaitLeg(float t, float hind, float go, float trot, float gal){
  float d=mix(mix(.62,.44,trot),.25,gal), fwd=mix(mix(.3,.4,trot),mix(.56,.6,hind),gal)*go, bak=mix(mix(.34,.44,trot),mix(.66,.62,hind),gal)*go, fold=mix(mix(.75,1.25,trot),mix(2.05,1.35,hind),gal)*go;
  if(t<d){ float s=t/d; return vec4(mix(fwd,-bak,s),.1*gal*sin(3.1416*s),-(.22+.3*gal)*go*sin(3.1416*s),1.); }
  float s=(t-d)/(1.-d), e=s*s*(3.-2.*s), k=sin(3.14159*pow(s,mix(.72,.85,hind)));
  float w=1.-smoothstep(0.,.14,s)*smoothstep(1.,.86,s);
  return vec4(mix(-bak,fwd,e)+(.16+.2*gal)*go*sin(3.14159*s)*s, fold*k*k, (.55+.5*gal)*go*sin(3.14159*pow(s,.6)), w);
}
/** 躯体的起伏、俯仰与收腹 */
void horseBody(inout vec3 p, inout vec3 n, float t, float go, float trot, float gal, float restZ){
  float tuck=gal*(.16*cos(6.2832*(t-.93))+.03)*smoothstep(.12,-.5,restZ);
  flex(p,n,vec3(0.,1.24,-.12),tuck);
  flex(p,n,vec3(0.,1.15,0.),gal*.085*cos(6.2832*(t-.1))+.012*go*sin(12.566*t));
  p.y+=gal*(.075*cos(6.2832*(t-.86))-.03)+(1.-gal)*(.012+.03*trot)*go*cos(12.566*(t-.1));
}
void legChain(inout vec3 p, inout vec3 n, vec4 a, float hind, float side, float wUp, float wLo, float restY){
  float fet=smoothstep(.2,.13,restY)*wLo; vec3 m=vec3(side,1.,1.);
  if(hind<.5){
    flex(p,n,vec3(.15,.165,.44)*m,-a.z*fet);
    flex(p,n,vec3(.15,.5,.455)*m,-a.y*wLo);
    flex(p,n,vec3(.145,1.04,.42)*m,a.x*wUp);
  } else {
    flex(p,n,vec3(.15,.175,-.605)*m,-a.z*fet);
    flex(p,n,vec3(.15,.565,-.655)*m,a.y*1.05*wLo);
    flex(p,n,vec3(.165,.92,-.36)*m,-a.y*smoothstep(1.,.78,restY)*wUp);
    flex(p,n,vec3(.13,1.14,-.46)*m,(a.x+a.y*.32)*wUp);
  }
}
void poseFigure(inout vec3 p, inout vec3 n, uvec4 rig, vec4 paint, Pose q){
  vec3 rest=p; float go=min(q.stride,1.), trot=clamp(q.stride-1.,0.,1.), gal=clamp(q.stride-2.,0.,1.), t=fract(q.walk/6.2831853);
  float wNeck=boneWeight(rig,14u,14u), nod=-gal*(.2+.13*cos(6.2832*(t-.1)))+.05*go*(1.-gal)*sin(12.566*t+1.)+.03*sin(q.breathe*.7);
  if(rig.x>=13u||(rig.y>=13u&&rig.x>=13u)){
    float wUp=boneWeight(rig,15u,22u);
    if(wUp>0.){
      uint b=max(rig.x,rig.y); float side=rest.x>0.?1.:-1., hind=b>=19u?1.:0.;
      // 落蹄次序：慢步 后左、前左、后右、前右；快步对角成对；奔腾 后左、后右、前左、前右，再腾空
      float o=hind>.5?(side>0.?0.:mix(.5,.11,gal)):(side>0.?mix(mix(.25,.5,trot),.33,gal):mix(mix(.75,1.,trot),.49,gal));
      float lo=hind>.5?boneWeight(rig,20u,20u)+boneWeight(rig,22u,22u):boneWeight(rig,16u,16u)+boneWeight(rig,18u,18u);
      vec4 a=gaitLeg(fract(t-o),hind,go,trot,gal);
      legChain(p,n,a,hind,side,wUp,lo,rest.y); horseBody(p,n,t,go,trot,gal,rest.z);
      // 支撑相把蹄底压到地面，由肩胛与髋的滑动吸收
      vec3 h=hind>.5?vec3(.15*side,0.,-.55):vec3(.15*side,0.,.49), hn=vec3(0.,1.,0.);
      legChain(h,hn,a,hind,side,1.,1.,0.); horseBody(h,hn,t,go,trot,gal,hind>.5?-.55:.49);
      p.y-=clamp(h.y,-.16,.2)*max(a.w,step(h.y,0.))*wUp*go;
      return;
    }
    if(rig.x==14u||rig.y==14u||wNeck>0.) flex(p,n,vec3(0.,1.25,.44),nod*wNeck+q.headPitch*wNeck);
    float wTail=boneWeight(rig,23u,23u);
    if(wTail>0.){ float k=clamp((1.32-rest.y)/.65,0.,1.); flex(p,n,vec3(0.,1.3,-.7),-(.12*go+.75*gal+.12*gal*sin(6.2832*t+1.-k*2.))*wTail); p.x+=k*k*wTail*(.05+.05*gal)*sin(uTime*1.7+q.seed*30.+k); }
    horseBody(p,n,t,go,trot,gal,min(rest.z,.4)); return;
  }
  // 骑手
  float wUpper=boneWeight(rig,1u,6u)+boneWeight(rig,11u,12u);
  p-=LIFT; vec3 r=p;
  float wR=boneWeight(rig,3u,4u), wL=boneWeight(rig,5u,6u);
  if(wR+wL>0.){
    float side=wL>wR?1.:-1., raise=side>0.?q.raiseL:q.raiseR, lo=boneWeight(rig,4u,4u)+boneWeight(rig,6u,6u); vec3 m=vec3(side,1.,1.);
    float up=smoothstep(0.,1.,raise);
    flex(p,n,vec3(.25,1.165,.045)*m,lo*(-.55*up+.1*nod)); flex(p,n,vec3(.17,1.408,-.005)*m,(wR+wL)*(1.5*up-.12*nod)); spread(p,n,vec3(.17,1.408,-.005)*m,side*.3*up*(wR+wL));
  }
  float wHead=boneWeight(rig,2u,2u);
  if(wHead>0.){ turn(p,n,J_NECK,q.headYaw*wHead); flex(p,n,J_NECK,(q.headPitch+.12*trot+.1*gal)*wHead); }
  if(rig.x==11u){
    if(int(rig.w)==8){ // 背上令旗，旗面向后
      vec3 c=clothAt(paint.yz,1.,q.wind+.5*gal,q.seed,uTime), e=clothAt(paint.yz+vec2(.04,0.),1.,q.wind+.5*gal,q.seed,uTime), f=clothAt(paint.yz+vec2(0.,.06),1.,q.wind+.5*gal,q.seed,uTime);
      vec3 k=normalize(cross(f-c,e-c)); c.x*=1.19; c.y*=1.1; p=vec3(c.z,3.008+c.y,-.2-c.x)-LIFT; n=vec3(k.z,k.y,-k.x);
    }
    flex(p,n,vec3(0.,1.2,-.1),.1*gal*sin(6.2832*t-.6)+.04*trot*sin(12.566*t)+.02*sin(uTime*1.3+q.seed*9.));
  }
  float post=gal*.045*cos(6.2832*(t-.98))+trot*(1.-gal)*.05*max(sin(12.566*t),0.);
  flex(p,n,J_WAIST-vec3(0.,.06,0.),-(q.lean+.05*trot+.36*gal+gal*.08*cos(6.2832*(t-.25)))*wUpper);
  p.y+=post*(wUpper+.45*boneWeight(rig,7u,7u)+.45*boneWeight(rig,9u,9u))+.0035*sin(q.breathe)*wUpper*smoothstep(1.1,1.4,r.y);
  p+=LIFT;
  horseBody(p,n,t,go,trot,gal,.1);
}
#else
#if FIGURE_KIND == 1
${armConsts(POSES.scribe.R, POSES.scribe.L)}
#elif FIGURE_KIND == 3
${armConsts(POSES.emperor.R, POSES.emperor.L)}
#elif FIGURE_KIND == 4
${armConsts(POSES.neumann.R, POSES.neumann.L)}
#elif FIGURE_KIND == 5
${armConsts(POSES.newton.R, POSES.newton.L)}
#elif FIGURE_KIND == 7
${armConsts(POSES.drummer.R, POSES.drummer.L)}
#endif
/** 绕任意轴旋转 */
void twist(inout vec3 p, inout vec3 n, vec3 o, vec4 a, float k){ float w=a.w*k, c=cos(w), s=sin(w); vec3 q=p-o; p=o+q*c+cross(a.xyz,q)*s+a.xyz*dot(a.xyz,q)*(1.-c); n=n*c+cross(a.xyz,n)*s+a.xyz*dot(a.xyz,n)*(1.-c); }
void poseFigure(inout vec3 p, inout vec3 n, uvec4 rig, vec4 paint, Pose q){
  #if FIGURE_KIND == 1
  p-=LIFT; float write=q.kneel*6.2831853; q.kneel=0.; q.stride=0.; q.headPitch-=.42-.03*sin(write); q.lean+=.1;
  #endif
  vec3 rest=p; float run=clamp(q.stride-1.,0.,1.), go=min(q.stride,1.);
  float wLeg=boneWeight(rig,7u,10u), wTorso=boneWeight(rig,1u,6u)+boneWeight(rig,11u,12u);
  float drop=.028*go+.05*run-(.014*go+.035*run)*cos(q.walk*2.+.5)+.405*q.kneel;

  // 手臂与旗
  float wR=boneWeight(rig,3u,4u)+boneWeight(rig,11u,11u), wL=boneWeight(rig,5u,6u)+boneWeight(rig,12u,12u);
  if(wR+wL>0.){
    float side=wL>wR?1.:-1., wArm=max(wR,wL), raise=side>0.?q.raiseL:q.raiseR, sway=side>0.?q.swayL:q.swayR;
    float wFore=side>0.?boneWeight(rig,6u,6u)+boneWeight(rig,12u,12u):boneWeight(rig,4u,4u)+boneWeight(rig,11u,11u), wFlag=boneWeight(rig,11u,12u);
    #if FIGURE_KIND != 0 && FIGURE_KIND != 6
    // 专用姿势：在静止位与目标位之间转动肩、肘与手中物
    float up=smoothstep(0.,1.,raise), lo=smoothstep(0.,.85,raise)+.12*sin(3.14159*clamp(raise,0.,1.));
    float swing=sin(q.walk+(side>0.?0.:3.14159))*(.28*go+.4*run)*(1.-up);
    if(side<0.){
      #if FIGURE_KIND == 1
      turn(p,n,AR_E,(.1*sin(write)+.03*sin(write*3.+1.))*wFore); flex(p,n,AR_E,(.035*sin(write*9.)+.02*sin(write*4.))*wFore*(1.-up));
      #endif
      if(wFlag>0.) twist(p,n,AR_H,AR_P,up*wFlag); twist(p,n,AR_E,AR_F,lo*wFore); twist(p,n,AR_S,AR_U,up*wArm); flex(p,n,AR_S,swing*wArm); spread(p,n,AR_S,sway*wArm);
    } else {
      if(wFlag>0.) twist(p,n,AL_H,AL_P,up*wFlag); twist(p,n,AL_E,AL_F,lo*wFore); twist(p,n,AL_S,AL_U,up*wArm); flex(p,n,AL_S,swing*wArm); spread(p,n,AL_S,sway*wArm);
    }
    #if FIGURE_KIND == 1 || FIGURE_KIND == 3
    // 宽袖的垂幅始终向下：抬臂时沿前臂滑向肘
    if(rig.w==2u&&wFore>0.&&up>0.){
      vec3 S=side<0.?AR_S:AL_S,E=side<0.?AR_E:AL_E,H=side<0.?AR_H:AL_H,f=normalize(H-E),a=E+f*clamp(dot(rest-E,f),0.,length(H-E)),o=a,m0=vec3(0.,1.,0.);
      if(side<0.){ twist(a,m0,E,AR_F,lo*wFore); twist(a,m0,S,AR_U,up*wArm); } else { twist(a,m0,E,AL_F,lo*wFore); twist(a,m0,S,AL_U,up*wArm); }
      float l=length(rest-o), k=smoothstep(.075,.15,l)*up; vec3 u=(p-a)/max(l,1e-4), v=normalize(vec3(0.,-1.,0.)+u*.18), w=u+v;
      p=mix(p,a+v*l,k); n=normalize(mix(n,n-w*(dot(n,w)/max(1.+dot(u,v),.02))+2.*dot(n,u)*v,k));
    }
    #endif
    #else
    #if FIGURE_LOD >= 2
    wArm=step(.5,wArm); wFore=step(.5,wFore); wFlag=step(.5,wFlag);
    #endif
    float A,B,C; raiseAngles(raise,A,B,C);
    #if FIGURE_KIND == 0
    // 举旗的高低、屈肘各人不同；抬臂后袖子向肘滑落几厘米
    { vec2 h=fract(q.seed*vec2(71.3,33.7)+side*.27); float up=smoothstep(.2,1.,raise); A+=(h.x-.55)*.42*up; B+=(.1+.5*h.y*h.y)*up-.12*up+(.34+.32*h.x)*(1.-up); C+=(h.x-.55)*.3*up;
      #if FIGURE_LOD < 2
      if(rig.w==2u&&wFore>0.){ vec3 f=normalize(J_ELBOW-J_WRIST); f.x*=side; p+=f*(.022+.035*h.y)*up*wFore; }
      #endif
    }
    #endif
    float swing=sin(q.walk+(side>0.?0.:3.14159))*(.3*go+.45*run)*(1.-clamp(raise*2.,0.,1.)); A+=swing; B+=max(swing,0.)*.5+run*.9*(1.-clamp(raise*2.,0.,1.));
    vec3 m=vec3(side,1.,1.);
    if(wFlag>0.){
      #if FIGURE_KIND == 0
      if(rig.w==7u&&rest.y<J_HAND.y) p.y=J_HAND.y-(J_HAND.y-p.y)*(1.-.62*smoothstep(.3,1.,raise)); // 举起时握在杆尾
      #endif
      if(int(rig.w)==8||int(rig.w)==9) clothVertex(p,n,paint,side,raise,smoothstep(.45,.95,min(q.raiseR,q.raiseL)),q);
      spread(p,n,J_WRIST*m,-side*(.05*(1.-raise)+.04*raise)*wFlag+sway*.7*wFlag);
      flex(p,n,J_WRIST*m,(C-A-B)*wFlag);
    }
    flex(p,n,J_ELBOW*m,B*wFore);
    flex(p,n,J_SHOULDER*m,A*wArm);
    spread(p,n,J_SHOULDER*m,(sway*.4+side*.05*sin(clamp(raise,0.,1.)*3.14159))*wArm);
    p.y+=.022*smoothstep(.3,1.,raise)*wArm;
    #endif
  }
  #if FIGURE_KIND == 3 && FIGURE_LOD < 2
  // 旒随头摆动
  if(rig.x==2u&&abs(rest.z)>.16&&rest.y<1.855) { float k=1.855-rest.y; p.z+=k*(.1*sin(uTime*1.9+rest.x*14.)+.25*q.headPitch)*.6; p.x+=k*.07*sin(uTime*1.4+rest.x*9.); }
  #endif
  // 头颈
  float wHead=boneWeight(rig,2u,2u);
  if(wHead>0.){
    #if FIGURE_LOD < 2
    // 千人千面：脸宽、下颌、鼻与面长随 seed 轻微变化
    float s1=fract(q.seed*7.31)-.5, s2=fract(q.seed*13.7)-.5, s3=fract(q.seed*29.1)-.5; vec3 h=p-vec3(0.,1.66,0.);
    p.x*=1.+wHead*(.07*s1+.11*s2*smoothstep(0.,-.09,h.y)); p.y+=wHead*h.y*(.05*s3-.03*s1); p.z+=wHead*.004*s2*smoothstep(.09,.115,h.z);
    #endif
    #if FIGURE_KIND == 0
    spread(p,n,J_NECK,(fract(q.seed*83.9)-.5)*.16*wHead);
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
  #if FIGURE_KIND == 0 && FIGURE_LOD < 3
  // 站定时各人重心、错脚与脚尖不同；走动时收起
  vec4 st=stance(q.seed)*vec4(1.-go,1.-go,1.-.7*go,1.)*(1.-q.kneel); drop+=.0035*step(.001,abs(st.x))+.02*abs(st.y);
  spread(p,n,J_WAIST,(-st.x*1.6+st.w*.5)*wTorso);
  #endif
  // 腿与裙摆
  if(wLeg>0.&&(q.stride>0.||q.kneel>0.||FIGURE_KIND==0&&FIGURE_LOD<3)){
    float side=rest.x>0.?1.:-1.; vec3 m=vec3(side,1.,1.); vec2 hip=vec2(J_HIP.y-drop,0.);
    vec3 f=q.stride>0.?footPath(q.walk+(side>0.?3.14159:0.),q.stride):vec3(0.);
    vec2 to=vec2(J_ANKLE.y+f.x,J_ANKLE.z+f.y); float foot=f.z;
    #if FIGURE_KIND == 0 && FIGURE_LOD < 3
    to.y+=st.y*side; float free=step(.001,-st.x*side); to.y+=.05*free*(1.-go); // 不承重的一侧略向前、屈膝
    #endif
    if(q.kneel>0.){ to=mix(to,side>0.?vec2(.085,.3):vec2(.12,-.4),q.kneel); foot=mix(foot,side>0.?0.:-1.15,q.kneel); }
    vec2 a=legSolve(hip,to,LEG_UP,LEG_LO,1.);
    float wShin=boneWeight(rig,8u,8u)+boneWeight(rig,10u,10u);
    if(wShin>0.){ float wf=smoothstep(.135,.085,rest.y); flex(p,n,J_ANKLE*m,(foot-a.y)*wf*wShin); flex(p,n,vec3(m.x*J_HIP.x,.5,.004),(a.y-a.x)*wShin); }
    flex(p,n,J_HIP*m,a.x*wLeg);
    #if FIGURE_KIND == 0 && FIGURE_LOD < 3
    turn(p,n,J_HIP*m,side*(st.z+.12*free*(1.-go))*wLeg);
    #endif
  }
  #if FIGURE_KIND == 0 && FIGURE_LOD < 3
  p.x+=st.x*smoothstep(.05,.92,rest.y)*(1.-.35*smoothstep(1.1,1.6,rest.y));
  #endif
  #if FIGURE_LOD < 2
  // 衣摆随风
  if(rig.w==2u&&rest.y<.95){ float k=.95-rest.y; p.xz+=k*k*q.wind*vec2(.03*sin(uTime*2.1+q.seed*60.+rest.y*5.),.045*sin(uTime*2.7+q.seed*80.+rest.x*6.)); }
  #endif
  #if FIGURE_KIND == 6
  // 披风：自肩向后鼓起，下摆翻卷；羽随风轻颤
  if(rig.w==14u){ float v=clamp(paint.z,0.,1.), u=paint.y-.5, k=v*v, a=v*5.-uTime*(2.6+1.4*q.wind)+u*3.+q.seed*30., w=q.wind*k;
    p.z-=w*(.2+.075*sin(a))*(1.-u*u*1.6)+.12*go*k+.35*run*k; p.x+=w*(.05*sin(a*.8+1.)+.05*sin(uTime*.9)); p.y+=w*.05*(1.+sin(a+.8)); n=normalize(n+vec3(0.,.35*cos(a)*q.wind*v,0.)); }
  if(rig.w==13u){ float k=paint.z*paint.z; p.z+=k*(.02*sin(uTime*3.1+rest.x*20.)-.05*q.wind); p.x+=k*.016*sin(uTime*2.3+rest.x*30.); }
  #endif
  p.y-=drop;
  #if FIGURE_KIND == 1
  p+=LIFT;
  #endif
}
#endif
`

export const FIGURE_SURFACE = /* glsl */ `
#ifndef FIGURE_LOD
#define FIGURE_LOD 0
#endif
#ifndef FIGURE_KIND
#define FIGURE_KIND 0
#endif
#if FIGURE_KIND == 2
const vec3 LIFTED=vec3(0.,.56,-.03);
#elif FIGURE_KIND == 1
const vec3 LIFTED=vec3(0.,${SIT},0.);
#else
const vec3 LIFTED=vec3(0.);
#endif
struct FigureTint { vec3 robe; vec3 armor; vec3 cord; vec3 trouser; vec3 flagR; vec3 flagL; float skin; float wear; float fade; };

/** 高度沿屏幕两个方向的差分 → 世界法线扰动。rest 在三角形内线性，结果平滑 */
vec3 relief(vec3 N, float hx, float hy){
  vec3 dx=dFdx(vO), dy=dFdy(vO), r1=cross(dy,N), r2=cross(N,dx); float d=dot(dx,r1);
  return normalize(max(abs(d),1e-12)*N-sign(d)*(hx*r1+hy*r2));
}
/** 周期纹理在像素变粗时淡出 */
float finer(vec2 c){ vec2 w=fwidth(c); return smoothstep(.42,.14,max(w.x,w.y)); }

/** 甲片：返回高度（米）；id 为片号，edge 为到片缘的距离（米），pin 为甲钉，lace 为甲带 */
float plate(vec3 r, float arm, out vec2 id, out float edge, out float pin, out float lace){
  #if FIGURE_KIND == 6
  // 鱼鳞甲：上排压下排，片尾圆弧
  const float CW=.0255, CH=.0215; vec2 g;
  if(arm>.5){ vec3 s0=vec3(sign(r.x)*.188,1.425,-.012), ax0=normalize(vec3(sign(r.x)*.064,-.285,-.018)), q0=r-s0; float t0=dot(q0,ax0); vec3 k0=q0-ax0*t0; g=vec2(atan(k0.z,k0.x*sign(r.x))*.082/CW,40.-t0/CH); }
  else g=vec2(atan(r.x/.19,(r.z-.004)/.138)*(42./6.2831853),r.y/CH);
  float row=floor(g.y), f=g.y-row, gx=g.x+.5*mod(row,2.), dx=fract(gx)-.5, arc=(1.-sqrt(max(1.-3.7*dx*dx,0.)))*.72, up=f;
  if(f>arc) edge=(f-arc)*CH; else { edge=(arc-f)*CH; row-=1.; gx=g.x+.5*mod(row,2.); dx=fract(gx)-.5; up=f+1.; }
  id=vec2(floor(gx),row); pin=0.; lace=smoothstep(.0022,.0014,length(vec2(dx*CW,max(abs(up-.62)-.12,0.)*CH)));
  return .0021*(1.-up*.55)-1.6*dx*dx*CW*.055+lace*.0006;
  #else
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
  #endif
}

/** 头部原点高度（两眼连线） */
const float HEAD_Y=1.66;
/** 眉的浓淡 */
float brow(vec3 r){
  float x=abs(r.x), y=r.y-HEAD_Y, s=(x-.0125)/.0385; if(r.z<.045||y<.009||y>.044) return 0.;
  #if FIGURE_KIND == 3
  float c=.0168+.0165*clamp(s,0.,1.)-.012*s*s*s, w=mix(.0052,.0022,clamp(s,0.,1.)); // 剑眉
  #elif FIGURE_KIND == 4
  float c=.0183+.0062*sin(clamp(s,0.,1.)*2.)-.0042*s, w=mix(.0052,.0024,clamp(s,0.,1.)); // 浓而平
  #elif FIGURE_KIND == 5
  float c=.0202+.0088*sin(clamp(s,0.,1.)*2.2)-.0062*s, w=mix(.0038,.002,clamp(s,0.,1.));
  #else
  float c=.0192+.0098*sin(clamp(s,0.,1.)*2.3)-.0035*s, w=mix(.0042,.0016,clamp(s,0.,1.));
  #endif
  return smoothstep(w*1.35,w*.45,abs(y-c))*smoothstep(-.09,.1,s)*smoothstep(1.12,.8,s);
}
float strands(vec3 r, out float tone){
  vec3 c=vec3(-.03,HEAD_Y+.125,-.018), d=r-c; float a,l;
  #if FIGURE_KIND == 4
  // 向后梳平
  a=atan(r.x,r.y-HEAD_Y+.03)*42.+r.z*26.*sign(r.x); l=r.z*24.;
  #else
  if(r.y<HEAD_Y-.078){ a=r.x*1100.+r.z*700.; l=r.y*22.; }
  else if(r.y<HEAD_Y-.02&&r.z>.05){ a=r.y*900.+r.x*200.; l=r.x*30.; }
  else if(length(d*vec3(1.,.7,1.))<.034){ a=atan(d.x,d.z)*14.+d.y*620.; l=d.y*40.; }
  else { float z=length(d.xz)+.0001; a=atan(d.x,d.z)*46.; l=z*9.+d.y*9.; }
  #endif
  float n1=vnoise(vec2(a,l)), n2=vnoise(vec2(a*2.7+9.,l*1.6)); tone=n1*.6+n2*.4;
  return .0011*n1+.0006*n2;
}
#if FIGURE_KIND == 3
/** 章纹：q 在 [-1,1] 的方格内，k 为纹样序号，返回金线遮罩 */
float line2(float d, float w){ float a=fwidth(d)+1e-4; return smoothstep(w+a,w-a*.2,abs(d)); }
float motif(vec2 q, float k){
  float r=length(q), a=atan(q.y,q.x);
  if(k<.5) return max(line2(r-.55,.07),max(line2(r-.2,.1),line2(sin(a*6.),.35)*step(.62,r)*step(r,.88)));       // 日
  if(k<1.5) return max(line2(r-.6,.07),line2(length(q-vec2(.28,.1))-.48,.06)*step(r,.6));                       // 月
  if(k<2.5) return line2(q.y+.5-1.1*abs(fract(q.x*1.5+.5)-.5)*1.6,.09)*step(abs(q.x),.85)+line2(q.y+.72,.05)*step(abs(q.x),.85); // 山
  if(k<3.5) return max(line2(r-.5-.2*sin(a*2.+r*5.),.08),line2(r-.18,.08));                                      // 龙，盘曲
  if(k<4.5){ vec2 c=fract(q*2.2)-.5; return line2(length(c)-.22,.08)*step(r,.95); }                              // 粉米
  if(k<5.5) return line2(q.x-.32*sin(q.y*5.),.1)*step(abs(q.y),.85)+line2(q.x+.32*sin(q.y*5.),.1)*step(abs(q.y),.85); // 藻
  if(k<6.5) return max(line2(abs(q.x)-.3-.25*abs(q.y),.08)*step(abs(q.y),.7),line2(abs(q.y)-.7,.07)*step(abs(q.x),.48)); // 黼
  vec2 b=vec2(abs(q.x),q.y); return max(line2(b.x-.18,.07)*step(abs(q.y),.75),max(line2(abs(b.y)-.68,.07),line2(abs(b.y)-.26,.07))*step(.18,b.x)*step(b.x,.72)); // 黻
}
/** 衣与裳的章纹布置 */
float brocade(vec3 r, vec3 n, float skirt){
  float f=n.z>0.?1.:-1.;
  if(skirt<.5){
    float m=0.; vec2 s=vec2(abs(r.x)-.135,r.y-1.36); if(abs(s.x)<.055&&abs(s.y)<.055) return motif(s/.055,r.x>0.?0.:1.);
    vec2 g=vec2(atan(r.x,r.z*1.15)*2.7+.5*floor(r.y/.105),r.y/.105); if(abs(r.x)>.24&&r.y>.7) g=vec2(r.z/.1+.5*floor(r.y/.1),r.y/.1); vec2 c=fract(g)-.5; float id=mod(floor(g.x)+floor(g.y)*2.,3.);
    return motif(c*2.6,id<.5?3.:id<1.5?2.:3.)*step(max(abs(c.x),abs(c.y)),.4);
  }
  vec2 g=vec2(atan(r.x,r.z)*5.1,r.y/.088); g.x+=.5*floor(g.y); vec2 c=fract(g)-.5; return motif(c*2.5,4.+mod(floor(g.y)+floor(g.x),4.))*step(max(abs(c.x),abs(c.y)),.42);
}
float meander(vec2 q){ vec2 c=fract(q)-.5; float r=max(abs(c.x),abs(c.y)); return max(line2(r-.42,.05),line2(r-.2,.05)*step(-.1,c.x+c.y)); }
#endif
#if FIGURE_KIND == 6
/** 菱格几何纹织锦 */
vec3 trim(vec2 q){ q=vec2(q.x+q.y,q.x-q.y)*.5; vec2 c=fract(q)-.5, i=floor(q); float r=max(abs(c.x),abs(c.y)), a=fwidth(q.x)+.02, k=mod(i.x+i.y,3.);
  vec3 b=k<.5?vec3(.3,.035,.02):k<1.5?vec3(.03,.075,.14):vec3(.05,.12,.07); b=mix(b,vec3(.5,.42,.28),smoothstep(.4-a,.4+a,r)); return mix(b,vec3(.5,.42,.28),smoothstep(.13+a,.13-a,r)); }
#endif
float cloth(vec3 r){ return .0032*vnoise3(r*vec3(17.,7.,17.))+.0012*vnoise3(r*vec3(43.,21.,43.)+5.); }

void figureSurface(int mat, vec3 rest, vec3 restN, vec4 paint, FigureTint t, float detail, inout Surf s){
  vec3 N=s.N, at=rest; if(mat!=12&&mat!=13) rest-=LIFTED; float ao=paint.x; bool near=detail>.01; vec3 rx=vec3(0.), ry=vec3(0.);
  #if FIGURE_LOD < 2
  rx=dFdx(rest); ry=dFdy(rest);
  #else
  near=false;
  #endif
  float grime=near?vnoise3(rest*vec3(14.,9.,14.)+t.wear*7.):.5;
  s.metal=0.; s.rough=.85; s.ao=ao;
  if(mat==0){ // 肤
    #if FIGURE_KIND == 4 || FIGURE_KIND == 5
    vec3 c=vec3(.54,.335,.245); const vec3 HAIRY=FIGURE_KIND==5?vec3(.23,.19,.15):vec3(.05,.034,.024);
    #else
    vec3 c=mix(vec3(.47,.285,.185),vec3(.25,.135,.075),t.skin); const vec3 HAIRY=vec3(.016,.012,.01);
    #endif
    float warm=paint.w;
    c=mix(c,c*vec3(1.12,.74,.66),warm*.5);
    c=mix(c,vec3(.27,.105,.08)*mix(1.25,.8,t.skin),paint.y*.8);
    #if FIGURE_KIND < 2
    // 常年日晒：额、鼻、颧更深，眼窝与颏下略浅；肤色不匀，沾着尘土。文吏晒得少
    { float sun=smoothstep(-.02,.05,rest.z)*smoothstep(1.52,1.66,rest.y)*(FIGURE_KIND==0?1.:.45); c*=mix(vec3(1.),vec3(.86,.78,.72),sun*(.3+.7*t.wear)); if(near){ float b=vnoise3(rest*22.+t.fade*30.), g2=vnoise3(rest*75.+t.wear*11.); c*=mix(vec3(1.04,1.,.98),vec3(.94,.88,.84),b); c=mix(c,vec3(.24,.17,.105),(FIGURE_KIND==0?.34:.16)*t.wear*smoothstep(.5,.85,g2*.6+grime*.4)); } }
    #endif
    if(near){ float m=vnoise3(rest*190.),k=vnoise3(rest*620.); c*=.93+.14*vnoise3(rest*38.); 
      #ifdef FINE
      float bw=brow(rest)*.45;
      #else
      float bw=brow(rest);
      #endif
      float hair=max(paint.z,bw)*(.5+.8*vnoise(vec2(rest.y*1500.-abs(rest.x)*750.,abs(rest.x)*330.+rest.y*160.))); c=mix(c,HAIRY,clamp(hair,0.,1.)*.92);
      #define PORE(r) (.00005*vnoise3((r)*900.)+.00016*vnoise3((r)*230.)+.0005*vnoise3((r)*70.))
      float h0=PORE(rest); N=relief(N,(PORE(rest+rx)-h0)*detail,(PORE(rest+ry)-h0)*detail); s.rough=.5+.14*k-.1*paint.y-.06*warm; }
    else { c=mix(c,HAIRY,max(paint.z,brow(rest))*.8); s.rough=.58; }
    #if FIGURE_LOD > 0
    { vec2 e=vec2((abs(rest.x)-.0312)/.0145,(rest.y-HEAD_Y-.0008)/.0044); float k=dot(e,e); if(rest.z>.04&&k<1.) c=mix(vec3(.34,.29,.25),vec3(.012,.008,.006),max(smoothstep(.4,.2,abs(e.x)),smoothstep(.45,.95,k)));
      float x=abs(rest.x), y=rest.y-HEAD_Y; if(rest.z>.05){ c*=1.-.6*smoothstep(.0022,.0008,abs(y+.0658))*step(x,.026);
        #if FIGURE_KIND != 4 && FIGURE_KIND != 5 && (FIGURE_KIND > 1 || FIGURE_LOD > 1)
        c=mix(c,vec3(.016,.012,.01),smoothstep(.0042,.0022,abs(y+.0555+.12*x))*smoothstep(.036,.03,x)*.9);
        #endif
      } }
    #endif
    s.albedo=c*(.55+.45*ao); s.trans=.12; s.skin=1.;
  } else if(mat==1){ // 发
    float tone=.5; s.albedo=vec3(.017,.0135,.0115); s.rough=.46;
    #if FIGURE_KIND == 4
    s.albedo=mix(vec3(.05,.034,.024),vec3(.2,.17,.145),smoothstep(.045,.0,rest.y-HEAD_Y)*.55);
    #endif
    if(paint.y>.5){ s.albedo=mix(mix(vec3(.011,.009,.008),vec3(.045,.033,.025),paint.z*paint.z),vec3(.36,.33,.29),smoothstep(.97,.62,paint.y)); s.rough=.94; s.ao=.35+.65*ao; s.trans=.3; s.N=N; return; } // 单根的须发
    #if FIGURE_KIND == 1
    float gray=paint.w;
    #endif
    if(near){ float h0=strands(rest,tone),b; N=relief(N,(strands(rest+rx,b)-h0)*detail,(strands(rest+ry,b)-h0)*detail); s.albedo*=.6+.9*tone; s.rough=FIGURE_KIND<2?.56+.24*tone:.38+.2*tone; s.ao*=.6+.5*tone; }
    #if FIGURE_KIND == 1
    s.albedo=mix(s.albedo,vec3(.3,.275,.24)*(.5+.8*tone),gray*(.45+.55*tone));
    #endif
  } else if(mat==2||mat==10||mat==15){ // 麻布战袍、裤与绑腿、呢料
    vec3 c=mat==10?t.trouser:t.robe;
    #if FIGURE_KIND == 4 || FIGURE_KIND == 5
    if(mat==2){ c=vec3(.62,.6,.55); if(near) c*=.94+.08*vnoise3(rest*120.); s.rough=.7; s.trans=.2; float h0=cloth(rest)*.35; if(near) N=relief(N,(cloth(rest+rx)*.35-h0)*detail,(cloth(rest+ry)*.35-h0)*detail); s.albedo=c; s.N=N; return; }
    #endif
    #if FIGURE_KIND == 4
    // 炭灰细条纹呢
    { float w=paint.w>.5?paint.z*24.:rest.x/.0145; c*=paint.y>.5?1.18:1.; if(near) c=mix(c,vec3(.24,.24,.25),smoothstep(.055,.03,abs(fract(w)-.5))*finer(vec2(w*2.))*.42);
      if(near&&paint.w<.5&&paint.y<.5&&rest.z>.03){ vec2 f=abs(vec2(abs(rest.x)-.134,rest.y-.905+(abs(rest.x)-.134)*.08))-vec2(.041,.0235), g=abs(vec2(rest.x-.105,rest.y-1.27-(rest.x-.105)*.12))-vec2(.026,.0085); float e=min(abs(max(f.x,f.y)),abs(max(g.x,g.y))); c*=mix(1.,.3,smoothstep(.0021,.0008,e)); s.ao*=mix(1.,.6,smoothstep(.006,.001,e)); } }
    #endif
    #if FIGURE_KIND == 5
    if(mat==15){ c*=1.; s.rough=.78; float g=smoothstep(.5,.56,paint.w);
      if(near&&rest.z>-.02&&rest.y>.8&&rest.y<.89){ vec2 q=vec2(abs(rest.x)-.166,rest.y-.845); float f=max(abs(q.x)-.052,abs(q.y)-.028), a=fwidth(f); g=max(g,smoothstep(.0055+a,.0055-a,abs(f+.0065))); float b=length(vec2(abs(q.x)-.03*step(.015,abs(q.x)),q.y)); g=max(g,smoothstep(.0062+a,.0062-a,b)); s.ao*=mix(1.,.45,smoothstep(.005,.0,abs(f-.002))); }
      if(g>0.){ float k=(rest.x+rest.y+rest.z)*620., f=near?finer(vec2(k*.16)):0.; c=mix(c,vec3(.46,.3,.095)*(1.-f*.45*(.5+.5*sin(k))),g); s.metal=.55*g; s.rough=mix(s.rough,.42,g); } }
    #endif
    #if FIGURE_KIND < 2 || FIGURE_KIND == 7
    // 褪色：洗晒多年，凸起的褶棱最浅，凹处尚留本色
    { float r=mat==2&&FIGURE_LOD<2&&paint.z>0.?paint.z*2.-1.:0., l=dot(c,vec3(.3,.55,.15)), f=.18+.5*t.fade; c=mix(c,vec3(l)*vec3(1.16,1.02,.86),f*(.5+.35*r)); c*=1.+.35*f*r; }
    #endif
    if(mat==2&&paint.w>.5) c=paint.y>.5?vec3(.3,.262,.2)*(.75+.35*t.fade):FIGURE_KIND==1?mix(vec3(.05,.02,.017),vec3(.022,.024,.03),step(.5,fract(t.fade*3.))):mix(t.robe,t.cord,.4)*.5;
    s.fuzz=.75;
    if(near){
      float h0=cloth(rest); N=relief(N,(cloth(rest+rx)-h0)*detail,(cloth(rest+ry)-h0)*detail);
      vec2 w=vec2(abs(restN.x)>abs(restN.z)?rest.z:rest.x,rest.y)*3000.; float f=finer(w*.16)*detail;
      float th=(sin(w.x)*.5+.5)*(sin(w.y)*.5+.5); c*=mix(1.,.82+.5*th,f)*(.86+.28*vnoise3(rest*70.));
      if(FIGURE_KIND!=4&&FIGURE_KIND!=5&&mat==10&&rest.y<.452&&(FIGURE_KIND!=6||length(vec2(abs(rest.x)-.1,rest.z+.01))<.075)){ // 绑腿：螺旋缠绕，上缘压下一圈
        #define WRAP(r) fract((r).y/.047+atan(abs((r).x)-.1,(r).z+.01)/6.2831853)
        float w0=WRAP(rest), k=.0028*(1.-w0); float a1=.0028*(1.-WRAP(rest+rx))-k, a2=.0028*(1.-WRAP(rest+ry))-k; N=relief(N,clamp(a1,-.0009,.0009)*detail,clamp(a2,-.0009,.0009)*detail);
        c*=.62+.38*smoothstep(0.,.16,1.-w0)+.12*vnoise3(rest*30.); }
      #if FIGURE_KIND == 0
      // 下摆与绑腿沾土，汗渍与磨痕
      c=mix(c,vec3(.25,.18,.11),clamp((.75*smoothstep(.85,.08,at.y)+.07)*smoothstep(.25,.75,grime)*(.35+.65*t.wear)+.35*smoothstep(.5,.43,at.y)*vnoise3(rest*vec3(40.,60.,40.)),0.,.8)); c*=.9+.2*vnoise3(rest*vec3(9.,5.,9.)+t.wear*9.);
      #else
      c=mix(c,vec3(.26,.185,.11),(.5*smoothstep(.75,.05,at.y)+.06)*smoothstep(.35,.8,grime)*t.wear);
      #endif
    } else c=mix(c,vec3(.3,.215,.13),.28*smoothstep(.75,.05,at.y)*t.wear);
    s.rough=.9; s.trans=.08;
    #if FIGURE_KIND == 3 && FIGURE_LOD < 2
    if(mat==2&&near){ s.rough=.62; float g=paint.w>.5?(paint.y>.5?0.:meander(vec2(atan(rest.x,rest.z)*26.+rest.z*28.,(rest.y+abs(rest.x)*.6)*62.))):brocade(rest,restN,0.);
      if(paint.w>.5&&paint.y<.5) c=vec3(.085,.012,.01); g*=.55+.45*finer(vec2((rest.x+rest.y)*420.))*(.5+.5*sin((rest.x+rest.y)*2600.)); c=mix(c,vec3(.34,.2,.062),g*.8); s.metal=g*.5; s.rough=mix(s.rough,.46,g); }
    #endif
    s.albedo=c;
  } else if(mat==3){ // 髹漆札甲
    vec3 c=t.armor;
    if(near){
      vec2 id,i2; float e,p,l,e2,p2,l2; float h0=plate(rest,paint.y,id,e,p,l);
      float hx=plate(rest+rx,paint.y,i2,e2,p2,l2)-h0; if(i2!=id) hx=clamp(hx,-.0008,.0008); float hy=plate(rest+ry,paint.y,i2,e2,p2,l2)-h0; if(i2!=id) hy=clamp(hy,-.0008,.0008);
      N=relief(N,hx*detail,hy*detail);
      float r=hash12(id+3.7), sc=vnoise3(rest*vec3(90.,240.,90.));
      c*=.72+.6*r; float wear=smoothstep(.0045,.0004,e+.007*(vnoise3(rest*60.)-.3))*(.3+.6*t.wear)*(FIGURE_KIND==0?.45:1.);
      c=mix(c,vec3(.17,.105,.062),wear*.6); s.rough=.36+.2*sc+.22*wear;
      #if FIGURE_KIND == 6
      c=mix(c,mod(id.y,4.)<.5?vec3(.035,.1,.085):mod(id.y,4.)<1.5?vec3(.12,.022,.016):c,.75)*(.75+.5*r); c=mix(c,vec3(.36,.24,.1),smoothstep(.0022,.0006,e)*.55); s.metal=.25;
      #endif
      c=mix(c,vec3(.34,.21,.1),p*.85); s.metal=max(s.metal,p*.75);
      c=mix(c,t.cord*(.55+.3*sin(rest.y*2100.)*finer(vec2(rest.y*330.)))*(.6+.5*r),l); s.rough=mix(s.rough,.82,l);
      float gap=smoothstep(.0,.0026,e); s.ao*=mix(1.,.35+.65*gap,detail);
      c=mix(c,vec3(.3,.215,.13),t.wear*(.05+(FIGURE_KIND==0?.0:.4)*smoothstep(.0035,0.,e))*smoothstep(.4,.85,grime)); if(FIGURE_KIND==0) c*=mix(1.,.35+.65*gap,detail);
    } else { c=mix(c*vec3(.92,1.02,1.),vec3(.2,.14,.085),.05+.08*t.wear); s.rough=.72; }
    #if FIGURE_KIND == 6 && FIGURE_LOD < 2
    if(paint.w>.5){ // 织锦包边
      vec2 q=paint.y>.5?vec2(atan(rest.z+.012,abs(rest.x)-.21)*.082,rest.y):vec2(atan(rest.x/.19,rest.z/.14)*.165,rest.y-(rest.z>0.?abs(rest.x)*1.15:0.));
      c=trim(q/.021); s.metal=0.; s.rough=.7; N=s.N; s.ao=ao; }
    #endif
    s.albedo=c;
  }
  #if FIGURE_KIND == 0 && FIGURE_LOD == 0
  else if(mat==20){ // 逐片雕出的甲片：髹漆皮革，缘口磨出底色，低处积灰
    float code=floor(paint.w*255.+.5)-1., sort=floor(code/84.), id=fract(code*.6180339+t.wear), r=hash11(code+t.wear*61.); vec2 q=paint.yz*2.-1., hs=sort>1.5?vec2(.0272,.0275):vec2(.0275,.033); vec2 d=(1.-abs(q))*hs; float e=min(d.x,d.y);
    vec3 c=t.armor*(.55+.75*r); float sc=vnoise3(rest*vec3(110.,320.,110.)), big=vnoise3(rest*34.+r*7.);
    float worn=smoothstep(.0036,.0004,e+.0085*(vnoise3(rest*95.)-.3))*(.25+.6*t.wear), rub=smoothstep(.62,.86,big)*.55*t.wear;
    c=mix(c,vec3(.135,.082,.05)*(.7+.6*sc),clamp(worn+rub,0.,1.)*.8); s.rough=.4+.07*sc+.25*clamp(worn+rub,0.,1.)+.08*r;
    if(near){ float h0=.00007*vnoise3(rest*vec3(150.,420.,150.))+.0006*vnoise3(rest*31.+r*5.); N=relief(N,(.00007*vnoise3((rest+rx)*vec3(150.,420.,150.))+.0006*vnoise3((rest+rx)*31.+r*5.)-h0)*detail,(.00007*vnoise3((rest+ry)*vec3(150.,420.,150.))+.0006*vnoise3((rest+ry)*31.+r*5.)-h0)*detail); }
    #ifndef FINE
    // 特写级之外，甲钉与甲带画在片面上
    { vec2 o=vec2(abs(q.x)-.62,q.y>.06?q.y-.55:q.y+.42)*hs; float pin=smoothstep(.0033,.002,length(o)), l=sort<.5?max((abs(abs(q.x)-.2))*hs.x-.0019,abs(q.y-.52)*hs.y-.0052):max(abs(q.x)*hs.x-.0031,abs(q.y-.16)*hs.y-.011), k=smoothstep(.0008,-.0006,l);
      c=mix(c,vec3(.13,.085,.045),pin*.7); s.metal=pin*.5; c=mix(c,t.cord*(.3+.3*r),k); s.rough=mix(s.rough,.85,k); }
    #endif
    c=mix(c,vec3(.27,.195,.12),clamp(t.wear*(.14+.2*smoothstep(.006,0.,e))*smoothstep(.35,.8,grime)+.1*smoothstep(.3,1.,N.y),0.,.7)); s.rough=mix(s.rough,.8,smoothstep(.45,.85,grime)*t.wear*.6);
    s.ao*=.4+.6*smoothstep(0.,.0035,e); s.albedo=c*(.5+.5*smoothstep(0.,.0022,e));
  }
  #endif
  else if(mat==4){ s.albedo=t.cord*(FIGURE_KIND==0?.62:FIGURE_KIND==1?.3:1.)*(near?.7+.5*(sin((rest.x+rest.y*1.3+rest.z)*1500.)*.5+.5)*finer(vec2((rest.x+rest.y*1.3+rest.z)*240.)):1.); s.rough=.75; }
  else if(mat==5){ // 革
    vec3 c=vec3(.052,.03,.018); if(near){ float k=vnoise3(rest*160.); c*=.7+.6*k; float h0=.0006*vnoise3(rest*230.); N=relief(N,.0006*vnoise3((rest+rx)*230.)-h0,.0006*vnoise3((rest+ry)*230.)-h0); s.rough=(FIGURE_KIND==0?.66:.5)+.25*k; }
    if(paint.z>.5){ c=vec3(.013,.011,.011)*(near?.8+.4*vnoise3(rest*300.):1.); s.rough=.4; }
    c=mix(c,vec3(.3,.215,.13),t.wear*smoothstep(.2,.0,at.y)*(.35+.6*grime)); s.albedo=c;
  } else if(mat==6||mat==19){ // 青铜、钢
    vec3 c=mat==6?vec3(.62,.41,.17)*(FIGURE_KIND==0?.6:1.):vec3(.56,.56,.55); float pat=0.; s.rough=.34;
    #if FIGURE_KIND == 3
    if(paint.y>.5){ // 剑身：青白带菱形暗纹
      vec2 q=abs(fract(vec2(paint.z*44.+.5,paint.z*44.))-.5); c=vec3(.5,.47,.38)*(.82+.18*smoothstep(.05,.12,abs(q.x-.25))); s.metal=1.; s.rough=.26+.12*(near?vnoise3(rest*160.):.5); s.albedo=c; s.N=N; return; }
    #endif
    if(near){ pat=smoothstep(.5,.78,vnoise3(rest*75.)*.65+vnoise3(rest*210.)*.35+(1.-ao)*.35)*(FIGURE_KIND==3?.25:FIGURE_KIND==4||FIGURE_KIND==5?.1:FIGURE_KIND>3?.35:1.); s.rough=.3+.22*vnoise3(rest*130.); }
    s.metal=1.-pat*.85; s.albedo=mix(c,mat==6?vec3(.095,.2,.155):vec3(.12,.07,.045),pat*.8); s.rough=mix(s.rough,.8,pat);
  } 
  #if FIGURE_KIND == 4
  else if(mat==7){ // 雪茄：茄衣、腰圈、烟灰与余烬
    float v=paint.z; vec3 c=vec3(.095,.045,.02)*(near?.7+.6*vnoise3(rest*vec3(260.)):1.); c=mix(c,vec3(.16,.02,.015),step(.3,v)*step(v,.42)); c=mix(c,vec3(.3,.29,.28),step(.93,v)); s.albedo=c; s.rough=.7; s.emissive+=vec3(1.6,.32,.05)*smoothstep(.03,.0,abs(v-.925))*(.6+.4*sin(uTime*1.3)); }
  #endif
  else if(mat==7){ vec3 c=vec3(.17,.09,.042); if(near) c*=.65+.7*vnoise(vec2(rest.x*700.+rest.z*500.,rest.y*18.)); s.albedo=c; s.rough=.55; }
  else if(mat==8||mat==9){ // 旗：丝绸
    vec3 c=mat==8?t.flagR:t.flagL; vec2 uv=paint.yz;
    if(near){ vec2 w=uv*vec2(520.,400.)*6.2831853*.5; float f=finer(w*.42)*detail; c*=mix(1.,.86+.28*(sin(w.x)*.5+.5)*(sin(w.y)*.5+.5),f);
      float hem=min(min(uv.x,1.-uv.x)*.52,min(uv.y,1.-uv.y)*.4); c*=.82+.18*smoothstep(.006,.011,hem); c*=.94+.1*vnoise(uv*vec2(9.,5.)); }
    c=min(c,vec3(.6,.575,.52)); s.albedo=c; s.rough=.78; s.trans=.7; s.ao=1.; s.fuzz=.3;
  } else if(mat==11){ // 竹：简片、编绳与墨迹
    vec3 c=vec3(.33,.245,.135); s.rough=.55;
    if(near){ c*=.8+.35*vnoise(vec2(rest.x*900.,rest.z*22.));
      #if FIGURE_KIND == 1
      if(paint.w>.5){ // 逐片：片色各异，近缘发暗；写到哪一片，墨迹就到哪一片
        float id=paint.z*255., x=abs(paint.y-.5), f=finer(vec2(rest.x/.0115,0.)); c=mix(c,vec3(.3,.2,.1),.55*hash11(id+3.))*(.82+.36*hash11(id*1.7+t.wear*9.)); c*=mix(1.,1.-.5*smoothstep(.38,.5,x),f);
        float cord=min(abs(rest.z-.245),abs(rest.z-.355)); c=mix(c,vec3(.075,.035,.022)*(.7+.6*sin(rest.x*2200.)*f),smoothstep(.0026,.0016,cord)); s.ao*=mix(1.,.7,smoothstep(.006,.002,cord));
        float g=rest.z/.0098, ink=step(.4,vnoise(vec2(rest.x*860.,rest.z*700.)))*step(x,.33)*step(.2,fract(g))*step(.12,hash12(vec2(id,floor(g))))*step(rest.x,-.0615)*step(rest.x<-.074?-1.:rest.z,.34); if(restN.y>.6&&abs(rest.x)<.195) c=mix(c,vec3(.02,.016,.014),ink*f*.88); }
      #endif
    }
    #if FIGURE_KIND == 1
    else if(restN.y>.5&&abs(rest.x)<.2) c*=rest.x<-.06?.72:.95;
    #endif
    s.albedo=c; }
  #if FIGURE_KIND == 6
  else if(mat==13){ // 鹖尾：黄褐底，深褐横斑，羽轴浅
    float u=abs(paint.y-.5)*2., v=paint.z*13.+u*.7; vec3 c=mix(vec3(.2,.105,.04),vec3(.02,.012,.008),smoothstep(.2,.34,abs(fract(v)-.5))); c=mix(c,vec3(.36,.27,.16),smoothstep(.09,.03,u)); c*=near?.75+.5*vnoise(vec2(paint.z*420.-u*50.,u*3.)):1.;
    s.albedo=c; s.rough=.6; s.trans=.35; }
  #endif
  else if(mat==12||mat==13){ // 马：短毛贴身，四肢、吻、蹄色深
    vec3 c=t.flagL; if(mat==13) c=vec3(.016,.012,.01); else c=mix(c,vec3(.014,.011,.01),paint.y*.92); s.rough=mat==13?.5:.46;
    if(near){
      vec3 k=rest*vec3(330.,60.,60.); float a=vnoise3(k), b=vnoise3(rest*9.); c*=(.8+.35*a)*(.82+.36*b);
      #define HAIRS(r) ((mat==13?.0011:.00022)*vnoise3((r)*(mat==13?vec3(90.,60.,60.):vec3(330.,210.,210.)))+.0045*vnoise3((r)*13.))
      float h0=HAIRS(rest); N=relief(N,(HAIRS(rest+rx)-h0)*detail,(HAIRS(rest+ry)-h0)*detail); s.rough+=.16*a-.05;
      if(paint.z>.5){ c=vec3(.045,.036,.028)*(.7+.6*vnoise(vec2(atan(rest.x,rest.z)*4.,rest.y*160.))); s.rough=.5; }
    }
    c=mix(c,vec3(.27,.195,.12),t.wear*smoothstep(.7,.0,rest.y)*(.2+.6*grime)); s.albedo=c;
  }
  else if(mat==14){ // 丝帛
    vec3 c=t.trouser; s.rough=.5; s.trans=.15;
    #if FIGURE_KIND == 5
    c=vec3(.4,.33,.2); s.rough=.46;
    if(near){ vec2 g=vec2(atan(rest.x,rest.z)*7.,rest.y/.044); g.x+=.5*mod(floor(g.y),2.); vec2 k=fract(g)-.5; float r=length(k), a=atan(k.y,k.x), m=smoothstep(.05,.0,r-.2-.09*sin(a*5.+floor(g.x)*2.))+smoothstep(.03,.0,abs(k.x-.42*sin(k.y*6.))-.012); c=mix(c,vec3(.42,.2,.06),clamp(m,0.,1.)*.7*finer(g*3.)); }
    if(paint.w>.5){ c=vec3(.46,.3,.095); s.metal=.5; s.rough=.42; }
    #elif FIGURE_KIND == 4
    { float k=fract((rest.x*.8+rest.y)*46.); c=mix(t.cord,vec3(.2,.17,.12),smoothstep(.1,.06,abs(k-.5))); c=mix(c,vec3(.02,.025,.05),smoothstep(.05,.03,abs(k-.72))); s.rough=.42; }
    #elif FIGURE_KIND == 0
    { float h=fract(t.skin*7.7+t.fade*3.1); c=h<.46?vec3(.15,.034,.022):h<.7?vec3(.045,.04,.037):h<.88?vec3(.115,.078,.046):t.robe*.8; float l=dot(c,vec3(.3,.55,.15)); c=mix(c,vec3(l)*vec3(1.2,1.,.84),.2+.45*t.fade)*(paint.y>.5?.82:1.); s.rough=.9; s.trans=.1; s.fuzz=.7;
      if(near){ vec2 w=vec2(atan(rest.x,rest.z+.01)*.1,rest.y)*3000.; float f=finer(w*.16); c*=mix(1.,.8+.55*(sin(w.x)*.5+.5)*(sin(w.y)*.5+.5),f); c=mix(c,vec3(.25,.18,.11),smoothstep(.45,.85,grime)*t.wear*.3); } }
    #elif FIGURE_KIND == 7
    c=t.cord*.72; s.rough=.72;
    #elif FIGURE_KIND == 6
    c=t.cord*vec3(.62,.5,.5); s.trans=.3; { float e=min(min(paint.y,1.-paint.y)*1.1,1.-paint.z); if(e<.035) c=mix(vec3(.02,.022,.03),vec3(.36,.24,.09),step(abs(e-.018),.004)); }
    #endif
    if(near){ float h0=cloth(rest); N=relief(N,(cloth(rest+rx)-h0)*detail,(cloth(rest+ry)-h0)*detail); c*=.86+.28*vnoise3(rest*60.);
      #if FIGURE_KIND == 3
      float g=paint.w>.5?meander(vec2(rest.x*36.,rest.y*36.)):brocade(rest,restN,1.); c=mix(c,vec3(.34,.2,.062),g*.75); s.metal=g*.45; s.rough=mix(.5,.44,g);
      #endif
    }
    s.albedo=c; }
  else if(mat==16){ // 假发：银白卷束
    vec3 c=vec3(.5,.475,.43); s.rough=.62;
    if(near){
      #define CURL(r) vnoise(vec2((r).y*520.+atan(abs((r).x),(r).z+.02)*70.*(1.-.6*smoothstep(1.7,1.78,(r).y)),atan(abs((r).x),(r).z+.02)*26.+(r).y*30.))
      float h0=CURL(rest); N=relief(N,.0011*(CURL(rest+rx)-h0)*detail,.0011*(CURL(rest+ry)-h0)*detail); c=mix(vec3(.3,.275,.24),vec3(.68,.66,.62),h0); s.rough=.5+.2*h0; }
    s.albedo=c*(.45+.55*ao); s.trans=.15; }
  else if(mat==17){ vec3 c=mix(vec3(.4,.5,.38),vec3(.62,.6,.5),paint.y); if(near) c*=.8+.4*vnoise3(rest*70.); s.albedo=c; s.rough=.16; s.trans=.45; }
  else if(mat==18&&paint.y>.5){ s.albedo=vec3(.012,.006,.004); s.rough=.08; s.ao=.5+.5*ao; }
  else if(mat==18){ // 眼
    vec3 g=normalize(restN+vec3(0.,.02,0.)); float r=length(g.xy), fr=step(0.,g.z);
    float iris=smoothstep(.485,.455,r)*fr, pupil=smoothstep(.2,.17,r)*fr;
    vec3 c=vec3(.4,.34,.29)*(1.-.45*smoothstep(.45,.9,abs(g.x))); c=mix(c,vec3(.3,.12,.09),smoothstep(.62,.95,abs(g.x))*.5); c=mix(c,(FIGURE_KIND==5?vec3(.075,.095,.105):vec3(.03,.0145,.008))*(1.2+.9*sin(atan(g.x,g.y)*31.)*.3)*smoothstep(.5,.3,r)+vec3(.006),iris); c=mix(c,vec3(.003),pupil);
    s.albedo=c*(.35+.65*smoothstep(.42,-.1,g.y))*(.5+.5*ao); s.rough=.09; s.ao=.4+.6*ao;
  }
  // 凹凸不把法线扳到背向镜头的一侧，否则甲片边缘会映出一道天光
  { vec3 V=normalize(-vO); float k=dot(N,V); if(k<.15) N=normalize(N+V*(.15-k)); }
  s.N=N;
}
`
