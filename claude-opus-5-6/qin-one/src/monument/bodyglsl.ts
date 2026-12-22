/** 塔身表面：夯土、条石、砌体、铺石、踏跺、丹陛、灰瓦、木构、方砖与星图 */
export const BODY_GLSL = /* glsl */ `
uniform sampler2D tCloud, tTile;
float PX;
/** 波长为 l 的细节在像素足迹超过它之前淡出 */
float fil(float l){ return 1.-smoothstep(.16,.5,PX/l); }

/** 夯土纹理的公共坐标：受扰动的标高 */
float strataY(vec2 uv, float y){ return y+.55*vnoise(vec2(uv.x*.09,y*.11))+.16*vnoise(vec2(uv.x*.7,y*.6)); }
/** 架眼 */
float putlog(vec2 uv, float bi, float bf){ float q=uv.x/2.3+hash11(bi)*.7; vec2 o=vec2((fract(q)-.5)*2.3,(bf-.5)*1.7); return smoothstep(.10,.075,length(o))*step(.4,hash12(vec2(floor(q),bi))); }
float seamDist(vec2 uv, float bi, float bf){ float sx=uv.x/4.6+hash11(bi+2.)*9., sf=fract(sx); return min(min(bf,1.-bf)*1.7, min(sf,1.-sf)*4.6+.02); }
/** 剥落：外皮沿版缝成片掉落，边缘是硬的。返回 0–1 */
float spall(vec2 uv, float y){ float bi=floor(y/1.7), pn=hash12(vec2(floor(uv.x/4.6+hash11(bi+2.)*9.),bi)); float n=vnoise(vec2(uv.x*.15+7.,y*.28))+.28*(pn-.5)+.17*(vnoise(vec2(uv.x*.7,y*.9)+3.)-.5)+.07*(vnoise(uv*3.1)-.5); float w=.02+PX*.10; return smoothstep(.66-w,.66+w,n); }
/** 版缝时隐时现，磨平处看不出横棱 */
float worn(vec2 uv, float bi){ return smoothstep(.30,.68,vnoise(vec2(uv.x*.24+bi*11.3,bi*1.9))); }
/** 纴木孔：每四版一排方孔 */
float socket(vec2 uv, float y){ float B=y/6.8, bi=floor(B); vec2 o=vec2((fract(uv.x/2.3+hash11(bi+4.))-.5)*2.3,(B-bi-.5)*6.8); float w=.03+PX*.4; return smoothstep(.20+w,.20-w,max(abs(o.x),abs(o.y)))*step(.12,hash12(vec2(floor(uv.x/2.3+hash11(bi+4.)),bi))); }
float earthH(vec2 uv, float y0){
  float y=strataY(uv,y0), L=y/.15, f=fract(L), B=y/1.7, bi=floor(B), bf=B-bi;
  float h=smoothstep(0.,.25,f)*smoothstep(1.,.75,f)*.020*fil(.15)*(.4+.6*vnoise(vec2(uv.x*.5,floor(L))));
  float wr=worn(uv,bi); h-=.03*smoothstep(.09,.0,seamDist(uv,bi,bf)-.05*vnoise(uv*2.3))*fil(.16)*(.2+.8*wr);
  h-=.10*putlog(uv,bi,bf)*fil(.24)+.16*socket(uv,y)*fil(.5);
  // 每一版下沿略收、上沿略出，版与版之间留一道横棱
  h+=.11*smoothstep(.0,.85,bf)*smoothstep(1.,.86,bf)*(.25+.75*wr)*fil(1.9)+(hash12(vec2(floor(uv.x/4.6+hash11(bi+2.)*9.),bi))-.5)*.035*fil(1.2);
  h-=.10*spall(uv,y)*fil(.7);
  h+=(vnoise(uv*vec2(1.7,2.6)+5.)-.5)*.05*fil(.6)-.035*max(vnoise(uv*vec2(4.,5.)+1.)+.35*vnoise(uv*14.)-.78,0.)*fil(.25);
  h+=(vnoise(uv*9.)-.5)*.022*fil(.2)+(vnoise(uv*37.)-.5)*.007*fil(.05);
  return h;
}
vec3 earthC(vec2 uv, vec3 R, float sd, inout float cav){
  float y=strataY(uv,R.y);
  vec3 c=mix(vec3(.165,.112,.072),vec3(.285,.215,.142),vnoise(vec2(y*.19,3.1))*.6+vnoise(vec2(y*.62,uv.x*.013+9.))*.45);
  c=mix(c,vec3(.205,.108,.068),smoothstep(.58,.84,vnoise(vec2(y*.27,17.+uv.x*.004)))*.65);
  c=mix(c,vec3(.225,.208,.18),smoothstep(.56,.86,vnoise(vec2(y*.36,41.)))*.6);
  float L=y/.15, id=floor(L), f=L-id, k=fil(.15), lay=smoothstep(0.,.22,f)*smoothstep(1.,.8,f);
  c*=1.+(hash11(id)-.5)*.34*fil(.3); c*=mix(1.,.74+.26*lay,k); cav*=mix(1.,.68+.32*lay,k*.7);
  float B=y/1.7, bi=floor(B), bf=B-bi, sx=uv.x/4.6+hash11(bi+2.)*9., pn=hash12(vec2(floor(sx),bi));
  c*=1.+(pn-.5)*.24*fil(1.3);
  float wr=worn(uv,bi), cut=smoothstep(.07,.0,seamDist(uv,bi,bf)-.05*vnoise(uv*2.3))*fil(.16)*(.15+.85*wr); c*=1.-.45*cut; cav*=1.-.4*cut;
  float km=fil(1.9), sag=smoothstep(.0,.35,bf); c*=mix(1.,mix(.90,.72,wr)+mix(.12,.32,wr)*sag,km); cav*=mix(1.,.8+.2*sag,km);
  // 剥落处露出颜色较深的内层
  float sp=spall(uv,y), ks=fil(1.6); c=mix(c,c*vec3(.80,.73,.68)*(.86+.28*vnoise(uv*2.2+4.)),sp*ks);
  float ho=max(putlog(uv,bi,bf)*fil(.24),socket(uv,y)*fil(.6)); c*=1.-.86*ho; cav*=1.-.8*ho;
  c*=1.-.20*smoothstep(.55,.84,vnoise(vec2(uv.x*.21+y*.10,R.y*.05+2.))); c=mix(c,vec3(.33,.27,.195),smoothstep(.60,.92,vnoise(vec2(uv.x*.14-7.,R.y*.16+20.)))*.3);
  c*=1.+(vnoise(uv*vec2(1.7,2.6)+5.)-.5)*.3*fil(.6);
  c*=1.+(vnoise(uv*9.)-.5)*.24*fil(.2)+(vnoise(uv*37.)-.5)*.3*fil(.05); return c;
}
/** 錾痕：一行行平行的短槽，方向逐石不同，深浅有缺漏 */
float chisel(vec2 uv, float sd){ float a=(sd-.5)*1.5; vec2 q=vec2(uv.x*cos(a)+uv.y*sin(a),-uv.x*sin(a)+uv.y*cos(a)); float y=q.y/.135+.3*vnoise(vec2(q.x*2.,sd*9.)), g=floor(y), v=y-g; float x=q.x/.031+hash11(g+sd*7.)*9.+.7*vnoise(q*7.), i=floor(x), f=abs(x-i-.5)*2.;
  return 1.-(1.-smoothstep(.05,.8,f))*smoothstep(.1,.6,hash12(vec2(i,g+sd*50.)))*smoothstep(0.,.2,v)*smoothstep(1.,.75,v); }
float stoneH(vec2 uv, float sd){ return (chisel(uv,sd)-.7)*.0085*fil(.05)*smoothstep(.25,.6,vnoise(uv*.9+sd*40.))+(vnoise(uv*4.3+sd*17.)-.5)*.034*fil(.22)+(vnoise(uv*29.)-.5)*.006*fil(.035)-.09*max(vnoise(uv*2.6+sd*9.)+.35*vnoise(uv*11.)-.92,0.)*fil(.3); }
vec3 stoneC(vec2 uv, vec3 R, float sd, out float rough){
  float n=vnoise(uv*.8+sd*31.), n2=vnoise(uv*4.3+sd*17.), n3=vnoise(uv*29.);
  vec3 c=mix(vec3(.112,.117,.113),vec3(.215,.209,.188),sd*.55+n*.45);
  c=mix(c,vec3(.20,.158,.112),smoothstep(.5,.95,vnoise(uv*.23+sd*5.))*.6);
  c*=1.+(n2-.5)*.3*fil(.22)+(n3-.5)*.34*fil(.035)+(chisel(uv,sd)-.7)*.30*fil(.05)*smoothstep(.25,.6,vnoise(uv*.9+sd*40.));
  float lich=smoothstep(.62,.8,vnoise(uv*2.7+90.)+.18*(n3-.5))*fil(.37); c=mix(c,vec3(.175,.19,.13),lich*.45);
  rough=.88-.14*n; return c;
}
/** 错缝砌筑：返回石块随机数与到缝的距离 */
vec2 ashlar(vec2 uv, vec2 sz){ float r=floor(uv.y/sz.y); float x=uv.x/sz.x+.5*mod(r,2.)+hash11(r)*.3; float i=floor(x); vec2 f=vec2(x-i,uv.y/sz.y-r); vec2 e=min(f,1.-f)*sz; return vec2(hash12(vec2(i,r)),min(e.x,e.y)); }
/** 单线回纹（方形螺旋），返回 0–1 的凸线 */
float leiwen(vec2 p){ p=(fract(p)-.5)*2.; const float w=.36; float r=p.y>0.?max(abs(p.x),abs(p.y)):max(abs(p.x-w*.5),abs(p.y))+w*.5; float e=max(abs(p.x),abs(p.y));
  float s=abs(fract(r/w)-.5)*2.; return smoothstep(.28,.55,s)*step(e,.93)*step(.1,r); }

const vec2 MAS=vec2(2.6,1.15), PAV=vec2(1.7,1.7);
/** 各类表面的高度场，供三点差分 */
float surfH(int k, vec2 uv, float y, float sd){
  if(k==0) return earthH(uv,y);
  if(k==1) return stoneH(uv,sd);
  if(k==3) return stoneH(uv,sd)*.5;
  if(k==7){ vec2 a=ashlar(uv,MAS); return stoneH(uv,a.x)+.035*smoothstep(0.,.08,a.y)*fil(.2)+(a.x-.5)*.03*fil(.3); }
  if(k==2){ vec2 a=ashlar(uv,PAV); return stoneH(uv,a.x)*.7+.028*smoothstep(0.,.07,a.y)*fil(.2); }
  return 0.;
}

/** 塔顶方砖：每砖二米四，柿蒂纹，回纹作缘 */
const float TS=2.4;
vec3 floorTile(vec2 q, vec3 P, inout vec3 N, inout float rough, inout float cav, float sd){
  vec2 t=q/TS, id=floor(t), f=t-id; float r=floor(hash12(id+3.)*4.); vec2 g=f; if(r>2.5) g=vec2(f.y,1.-f.x); else if(r>1.5) g=1.-f; else if(r>.5) g=vec2(1.-f.y,f.x);
  vec2 dx=dFdx(t), dy=dFdy(t), gx=dx, gy=dy; if(r>2.5){ gx=vec2(dx.y,-dx.x); gy=vec2(dy.y,-dy.x);} else if(r>1.5){ gx=-dx; gy=-dy; } else if(r>.5){ gx=vec2(-dx.y,dx.x); gy=vec2(-dy.y,dy.x); }
  float wear=smoothstep(.35,.85,fbm(q*.16+7.)); float wear2=smoothstep(.4,.75,vnoise(q*.9)); float amp=mix(.85,.06,clamp(wear*.75+.4*wear2*wear2,0.,1.));
  float h=textureGrad(tTile,g,gx,gy).r, hx=textureGrad(tTile,g+gx,gx,gy).r, hy=textureGrad(tTile,g+gy,gx,gy).r;
  vec2 e2=min(f,1.-f)*TS; float e=min(e2.x,e2.y), j=smoothstep(.0,.022,e), kj=fil(.12);
  float n=vnoise(q*1.3+id*3.), n2=vnoise(q*13.), n3=vnoise(q*61.);
  vec3 c=mix(vec3(.052,.058,.060),vec3(.125,.125,.115),hash12(id)*.55+n*.35); c*=.86+.28*mix(.6,h,amp); c*=1.+(n2-.5)*.22*fil(.1)+(n3-.5)*.2*fil(.02);
  // 细部看不清时换成等效的平均明度，免得远处像换了一种砖
  float low=(1.-h)*fil(.12)*amp; c=mix(c,vec3(.17,.135,.095),clamp(wear*.35+.22*smoothstep(.6,.0,e/.25)*n+low*.30*smoothstep(.35,.7,n),0.,.8));
  float chip=smoothstep(.80,.86,vnoise(q*5.3+id)+.22*(n3-.5)); c=mix(c,vec3(.135,.128,.112),chip*.6*fil(.1)); amp*=1.-.8*chip;
  float a=(hash12(id+9.)-.5)*.012, b=(hash12(id+17.)-.5)*.012; N=normalize(N+vec3(a,0.,b));
  N=relief(N,(hx-h)*amp*.028*fil(.12),(hy-h)*amp*.028*fil(.12));
  N=bump(N,P,(vnoise(q*7.)-.5)*.004*fil(.15)+j*.012*fil(.06),1.);
  c*=mix(1.,.28+.72*j,kj); cav*=mix(1.,.45+.55*j,kj)*mix(1.,.72+.28*h,amp*fil(.2));
  // 光泽：低处像留着夜露，踩磨处更亮
  float damp=smoothstep(.42,.82,fbm(q*.13+31.)+.16*(n-.5))*.75; rough=mix(.70,.42,damp)+.16*(n2-.5)*fil(.1)-.08*wear*(1.-damp); rough=mix(rough,.8,(1.-j)*kj); c*=mix(1.,.74,damp);
  return c;
}
/** 地面星图：错金铜线嵌在黑石里，三圈赤道、黄道与二十八宿距星 */
vec3 starChart(vec2 q, float R0, inout vec3 N, inout float rough, inout float metal, vec3 P){
  float r=length(q)/R0, a=atan(q.y,q.x); float w=max(PX/R0*.8,.0021);
  #define LINE(d,t) (1.-smoothstep((t),(t)+w,abs(d)))
  float m=0.;
  m=max(m,LINE(r-.985,.007)); m=max(m,LINE(r-.90,.004)); m=max(m,LINE(r-.80,.003)); m=max(m,LINE(r-.52,.0045)); m=max(m,LINE(r-.24,.0035)); m=max(m,LINE(r-.945,.0015));
  vec2 ec=q/R0-vec2(.13,.09); m=max(m,LINE(length(ec)-.52,.0035));
  float t28=a/6.2831853*28., i28=floor(t28+.5); float xo=(hash11(i28+40.)-.5)*.5; float da=(t28-i28-xo*.6)/28.*6.2831853*r; m=max(m,LINE(da,.0016)*step(.24,r)*step(r,.90));
  float t365=a/6.2831853*365.25; float dt=(abs(fract(t365)-.5)-.5)/365.25*6.2831853*r; float len=mod(floor(t365+.5),10.)<.5?.03:.016; m=max(m,LINE(dt,.0008)*step(.985-len-.0,r)*step(r,.985)*fil(.14));
  // 星官：以格点生星，邻近者连线
  vec2 g=q/R0*7.5; vec2 id=floor(g); float d1=9., ln=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 c=id+vec2(i,j); vec2 p=c+.15+.7*hash22(c+5.); float on=step(.36,hash12(c+2.)); vec2 v=g-p; float s=mix(.055,.11,hash12(c+11.)); d1=min(d1,mix(9.,length(v)-s,on));
    vec2 c2=c+(hash12(c+6.)>.5?vec2(1,0):vec2(0,1)); float on2=on*step(.36,hash12(c2+2.)); vec2 p2=c2+.15+.7*hash22(c2+5.), e=p2-p; float u=clamp(dot(v,e)/dot(e,e),0.,1.); ln=max(ln,on2*(1.-smoothstep(.012,.012+w*7.5,length(v-e*u)))*step(.12,length(v))*step(.12,length(g-p2))); }
  float in1=step(r,.78); m=max(m,max(1.-smoothstep(0.,w*7.5,d1),ln*.8)*in1);
  float disc=1.-smoothstep(.055,.055+w,r); m=max(m,disc);
  float n=vnoise(q*2.), n2=vnoise(q*17.); vec3 base=mix(vec3(.030,.034,.040),vec3(.062,.066,.068),n)*(1.+(n2-.5)*.3*fil(.07));
  float worn=smoothstep(.35,.8,vnoise(q*1.1+4.)); vec3 brass=mix(vec3(.72,.50,.22),vec3(.36,.27,.14),worn*.7);
  rough=mix(mix(.22,.48,n)+.1*(n2-.5),.34+.25*worn,m); metal=m; N=bump(N,P,m*.004*fil(.05),1.);
  return mix(base,brass,m);
}

void body(inout Surf s, vec3 P){
  vec3 R=vR; vec2 uv=vUv; float ao=clamp(vK.y,0.,1.), sd=clamp(vK.z,0.,1.); int k=int(vK.x+.5);
  vec3 fw=fwidth(R); PX=max(max(fw.x,fw.y),fw.z);
  bool zf=abs(R.z)>=abs(R.x); vec3 outw=zf?vec3(0,0,sign(R.z)):vec3(sign(R.x),0,0);
  vec3 N=s.N, c=vec3(.2); float rough=.92, cav=1., dust=.55, metal=0.;
  if(PX<.7&&(k==0||k==1||k==2||k==3||k==7)){ float h0=surfH(k,uv,R.y,sd); N=relief(N,surfH(k,uv+dFdx(uv),R.y+dFdx(R.y),sd)-h0,surfH(k,uv+dFdy(uv),R.y+dFdy(R.y),sd)-h0); }
  if(k==0){ c=earthC(uv,R,sd,cav); rough=.96; dust=.3; }
  else if(k==5){ float n=vnoise3(R*.7), m=vnoise3(R*4.); c=mix(vec3(.10,.058,.034),vec3(.19,.115,.068),n)*(.8+.4*m); N=bump(N,P,(m-.5)*.14*fil(.3)+(n-.5)*.5*fil(1.5),1.); rough=1.; dust=0.; }
  else if(k==1){ c=stoneC(uv,R,sd,rough); }
  else if(k==7||k==2){ vec2 a=ashlar(uv,k==7?MAS:PAV); c=stoneC(uv,R,a.x,rough); float j=smoothstep(.0,.07,a.y), q=fil(.33); c*=mix(1.,.42+.58*j,q); cav*=mix(1.,.5+.5*j,q); c*=1.+(a.x-.5)*.2*fil(1.5); if(k==2){ dust=.8; c*=.8+.35*vnoise(uv*.12); } }
  else if(k==3){ float f=fil(.5); c=stoneC(uv,R,.35+.3*fract(sd+floor(uv.x/2.5)*.37),rough); N=normalize(mix(normalize(outw+vec3(0,.98,0)),N,f)); ao=mix(.8,ao,f); c*=.92+.25*vnoise(vec2(uv.x*.35,R.y*.4)); dust=.45; }
  else if(k==4){ // 丹陛：云气为主纹，边框回纹
    vec2 p=uv; float e=5.25-abs(p.x); vec2 q=p/6.+vec2(.5,0.), dx=dFdx(q), dy=dFdy(q);
    float inb=smoothstep(.95,1.,e), a=texture(tCloud,q).r, ax=textureGrad(tCloud,q+dx,dx,dy).r, ay=textureGrad(tCloud,q+dy,dx,dy).r;
    c=stoneC(uv,R,.8,rough)*1.25; N=relief(N,(ax-a)*inb*.17*fil(.3),(ay-a)*inb*.17*fil(.3)); float fa=mix(.62,mix(.50,1.,a),fil(1.4)); c*=mix(.8,fa+.14,inb); cav*=mix(1.,mix(.55,1.,a),inb*.8*fil(1.));
    float bd=1.-smoothstep(.92,.97,e), w=leiwen(vec2(e/.92,p.y/.92)); N=bump(N,P,w*.03*bd*fil(.2),1.); c*=mix(1.,.6+.5*w,bd*fil(.3)); c*=1.-.5*smoothstep(.03,.0,abs(e-.97))*fil(.15); dust=.25; }
  else if(k==6){ c=floorTile(R.xz,P,N,rough,cav,sd); dust=0.; }
  else if(k==8){ c=starChart(uv,8.6,N,rough,metal,P); dust=0.; }
  else if(k==9){ // 灰陶筒瓦：垄与瓦当
    dust=.22; rough=.82;
    if(uv.y>89.){ vec2 q=vec2(fract(uv.x/.46)-.5,(uv.y-90.15)/.46); float d=length(q), f=fil(.3); float disc=smoothstep(.32,.28,d); c=vec3(.075,.074,.07)*(.7+.5*vnoise(uv*4.)); N=bump(N,P,disc*.05*fil(.2),1.); c*=mix(1.,.45+.75*disc-.4*smoothstep(.05,.0,abs(d-.17)),f); }
    else { float x=uv.x/.46, kr=fil(.46), f=(fract(x)-.5)*2.; float ri=min(abs(f)/.62,1.), rib=sqrt(max(1.-ri*ri,0.)), row=fract(uv.y/.42), lip=smoothstep(.0,.12,row);
      c=mix(vec3(.050,.053,.053),vec3(.105,.102,.094),mix(.5,hash12(vec2(floor(x),floor(uv.y/.42))),fil(.8))); c*=.8+.4*vnoise(uv*.5); c*=mix(.62,(.3+.7*rib)*(.7+.3*lip),kr); cav*=mix(.8,.35+.65*rib,kr);
      vec3 T=normalize(cross(vec3(0,1,0),N)); N=normalize(mix(N,normalize(N+T*(-f/.62)*step(abs(f),.62)*1.1),kr*.85));
      c=mix(c,vec3(.10,.115,.06),smoothstep(.62,.85,vnoise(uv*.9+3.))*.4); } }
  else if(k==10){ float g=vnoise(vec2(uv.x*14.,uv.y*.9))*.6+vnoise(vec2(uv.x*60.,uv.y*2.))*.4*fil(.05); c=mix(vec3(.045,.024,.017),vec3(.115,.060,.038),g); float raf=step(.5,fract(uv.x/.6)); c*=mix(.7,.4+.8*raf,fil(.6)); rough=.8; dust=.08; }
  // 墙脚与檐下压暗，台沿下的水痕
  if(k<3||k==7){ float r=zf?abs(R.z):abs(R.x), d=1e3, below=1e3;
    for(int i=0;i<9;i++) if(R.y<TY[i]+.8&&R.y>TY[i]-1.) d=min(d,max(r-RF[i],0.));
    for(int i=9;i>0;i--) if(R.y<TY[i]) below=TY[i]-R.y;
    cav*=mix(.62,1.,smoothstep(0.,5.,d));
    if(N.y<.8&&R.y<299.){ float u=zf?R.x:R.z, sp=abs(fract(u/12.+.5)-.5)*12.; cav*=mix(1.,.5,smoothstep(10.,4.5,below)*step(2.4,below));
      float drip=smoothstep(1.7+.8*vnoise(vec2(u*2.,R.y*.3)),.2,sp)*exp(-below*.05), seep=smoothstep(.35,.8,vnoise(vec2(u*.5,1.7)))*exp(-below*.13)*.7;
      c*=1.-.45*max(drip,seep); c=mix(c,c*vec3(.8,.92,.82),drip*.5); rough-=.12*drip; } }
  float up=smoothstep(.6,.95,s.N.y); c=mix(c,vec3(.262,.205,.142),up*dust*(.35+.5*vnoise(R.xz*.35)+.25*(vnoise(R.xz*3.)-.5)*fil(.35)));
  s.N=N; s.albedo=max(c,vec3(0)); s.rough=clamp(rough,.12,1.); s.metal=metal; s.ao=ao*cav; s.sunVis=mix(1.,ao,.5)*mix(1.,cav,.35);
  float dist=length(P-uCam); if(dist>560.&&uCrack<.02) s.sunVis*=mix(1.,macroShadow(R,s.N,uSunDir[0]),smoothstep(560.,740.,dist));
  s.emissive=s.albedo*s.ao*brazierLight(R,s.N);
}
`
