#include <metal_stdlib>
using namespace metal;

struct View { float4 eye, right, up, front, sun, haze, top, key, ambient, center, sx, sy, meta; };
struct Block { float4 pos,x,y,z; };
struct Lamp {float4 pos,rgb;};
struct Quad {float4 position [[position]];float2 uv;};
struct Out {
    float4 pos [[position]];
    float3 world;
    float3 normal [[flat]];
    float2 tex;
    float2 scale [[flat]];
    float4 attr [[flat]];
    float2 seed [[flat]];
};
constexpr sampler lin(filter::linear,address::clamp_to_edge);
constexpr sampler signSampler(filter::linear,max_anisotropy(8),mip_filter::linear,address::clamp_to_edge);
constexpr sampler shadowSampler(coord::normalized,filter::linear,address::clamp_to_edge,compare_func::less_equal);
float hash(float2 p){
    float3 q=fract(p.xyx*float3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
float noise(float2 p){
    float2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+float2(1,0)),f.x),mix(hash(i+float2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(float2 p){
    float v=0.,w=.52;
    for(int i=0;i<6;i++){
        v+=noise(p)*w;
        p=float2(1.74*p.x+1.12*p.y,-1.12*p.x+1.74*p.y)+4.3;
        w*=.49;
    }
    return v;
}
float3 unpack(float c){uint i=uint(c);return float3(i>>16,(i>>8)&255,i&255)/255.;}
float sq(float v){return v*v;}
float3 normcolor(float3 a){return a*a;}
float3 tonemap(float3 a){return saturate((a*(2.51*a+.03))/(a*(2.43*a+.59)+.14));}
float3 rayAt(constant View& u,float2 uv){
    float2 q=uv*2.-1.;
    return normalize(u.front.xyz+u.up.w*(q.x*u.right.xyz*u.right.w-q.y*u.up.xyz));
}
float3 projection(constant View& u,float3 w){
    float3 q=w-u.eye.xyz;
    float z=dot(q,u.front.xyz);
    return float3(.5+.5*float2(dot(q,u.right.xyz)/u.right.w,-dot(q,u.up.xyz))/(z*u.up.w),z);
}
float3 shadowCoord(constant View& u,float3 p){
    float3 q=p-u.center.xyz;
    return float3(dot(q,u.sx.xyz)/u.center.w,dot(q,u.sy.xyz)/u.center.w,.5-dot(q,u.sun.xyz)/3000.);
}
vertex Quad screenQuad(uint i [[vertex_id]]){
    float2 st=float2(i==1?2:0,i==2?2:0);
    return {float4(st*float2(2,-2)+float2(-1,1),.0000001,1),st};
}
float3 horizon(constant View& u,float3 d){
    float k=saturate(.5+.5*dot(d,u.sun.xyz));
    return mix(u.haze.rgb*(.56+.57*pow(k,5.)),u.top.rgb,smoothstep(-.12,.52,d.y));
}
fragment half4 sky(Quad i [[stage_in]],constant View& u [[buffer(0)]]){
    float3 d=rayAt(u,i.uv);
    float el=max(d.y,0.001);
    float a=dot(d,u.sun.xyz),sun=max(a,0.);
    float2 p=d.xz*2.7/(el+.095)+u.front.w*14.+float2(u.eye.w*.012,0);
    float clouds=cloud(p*float2(.91,1.43));
    float v=smoothstep(.35,.75,clouds);
    float3 c=horizon(u,d);
    float3 rim=mix(u.key.rgb,u.haze.rgb,.27)*(.12+.44*pow(sun,6.));
    float3 cloudsCol=mix(rim,c*.19,smoothstep(.39,.72,clouds));
    c=mix(c,cloudsCol,v*.85*smoothstep(.02,.2,el));
    c+=u.key.rgb*(.19*pow(sun,14.)+.44*pow(sun,100.)+1.4*pow(sun,440.))*(1.-.79*v);
    float disc=smoothstep(.99863,.99882,a);
    c+=disc*(1.-.9*v)*float3(6.8,4.1,1.8);
    float edge=.03+.065*cloud(float2(atan2(d.x,d.z)*21.,u.front.w*2.));
    if(d.y<edge && u.front.w!=2.)c=mix(c,horizon(u,d)*.53,.85);
    return half4(half3(c),1);
}
// Instanced rectangular solids, ordered +Z -Z +X -X +Y -Y
constant float2 corners[6]={ {-1,-1},{1,-1},{1,1},{-1,-1},{1,1},{-1,1} };
inline Out boxPoint(const device Block& b,uint vertexIndex){
    uint face=vertexIndex/6;
    float faceSign=face%2?-1:1;
    float2 k=corners[vertexIndex%6];
    float3 x=b.x.xyz,y=b.y.xyz,z=b.z.xyz;
    float3 along=(face<2?x:(face<4?-z:x))*faceSign;
    float3 height=face<4?y:-z;
    float3 n=(face<2?z:(face<4?x:y))*faceSign;
    float3 w=b.pos.xyz+n+along*k.x+height*k.y;
    Out o;
    o.world=w;o.normal=normalize(n);o.tex=k*.5+.5;
    o.scale=2.*float2(length(along),length(height));
    o.attr=float4(b.pos.w,b.x.w,b.y.w,b.z.w);
    o.seed=float2(hash(b.pos.xz+b.pos.y*.157),float(face));
    return o;
}
vertex float4 occluder(uint i [[vertex_id]],uint j [[instance_id]],constant View& u [[buffer(0)]],device const Block* blocks [[buffer(1)]]){
    return float4(shadowCoord(u,boxPoint(blocks[j],i).world),1.);
}
vertex Out model(uint i [[vertex_id]],uint j [[instance_id]],constant View& u [[buffer(0)]],device const Block* blocks [[buffer(1)]]){
    Out o=boxPoint(blocks[j],i);
    float3 r=o.world-u.eye.xyz;
    o.pos=float4(dot(r,u.right.xyz)/(u.right.w*u.up.w),dot(r,u.up.xyz)/u.up.w,.084,dot(r,u.front.xyz));
    return o;
}
float shadowAt(depth2d<float> shadow,constant View& u,float3 p,float3 n){
    float3 s=shadowCoord(u,p+n*(u.center.w*.00052));
    if(any(abs(s.xy)>1.))return 1.;
    float2 uv=s.xy*float2(.5,-.5)+.5;
    return shadow.sample_compare(shadowSampler,uv,s.z-.000025);
}
float3 tint(float v){
    return v<.24 ? float3(1,.49,.18):v<.5 ? float3(.2,.79,1):v<.9 ? float3(.63,.86,1):float3(1,.14,.19);
}
float3 wet(constant View& u,float3 p,float3 dir,texture2d<half> mirror,bool sea){
    float2 st=projection(u,p).xy;
    float2 q=p.xz;
    float sec=u.eye.w;
    float soften=smoothstep(55.,350.,length(u.eye.xyz-p));
    float nn=noise(q*float2(.44,2.7)+sec*.73);
    float a=noise(q*float2(.116,.58)-sec*.54);
    float m=noise(q*float2(.78,4.1)+float2(0.,sec*1.8));
    float2 delta;
    if(sea){
        delta=float2(m-.5,.62*nn+.22*m+.75*a-.795)*float2(.007,.064)*(1.-.54*soften);
    }else{
        float b=noise(q*float2(4,32));
        float e=noise(q*float2(36,8));
        delta=float2(e-.5,b-.5)*float2(.017,.107)*(.19+.82*noise(q*1.9));
    }
    float3 col=0.;
    for(int k=-2;k<=2;k++){
        float2 uv=st+delta+float2(0.,k*(sea?.0026:.008));
        col+=float3(mirror.sample(lin,uv).rgb)*.2;
    }
    float f=pow(saturate(1.-abs(dir.y)),3.);
    if(sea)return col*(.29+.54*f)+float3(.002,.011,.023)*(.7+.8*a);
    float patch=smoothstep(.28,.7,noise(q*float2(.88,2.4))*.7+.3*noise(q*9.14));
    return col*(.17+.43*f)*(.35+.65*patch);
}
fragment half4 surface(Out i [[stage_in]],constant View& u [[buffer(0)]],device const Lamp* lamps [[buffer(1)]],
    depth2d<float> shadow [[texture(0)]], texture2d<half> ads [[texture(1)]],texture2d<half> signs [[texture(2)]],texture2d<half> mirror [[texture(3)]]){
    float3 p=i.world,n=i.normal;
    float3 v=u.eye.xyz-p;
    float d=length(v);v/=d;
    int mat=int(i.attr.y),id=int(i.attr.w);
    float power=i.attr.z,seed=i.seed.x;
    if(u.meta.y>.5 && p.y<.001)discard_fragment();
    float3 base=normcolor(unpack(i.attr.x)),emit=0.,spec=0.;
    float2 xy=i.tex*i.scale;
    float2 aa=max(fwidth(xy),.0001);
    float3 incident=reflect(-v,n);
    float fresnel=pow(saturate(1.-dot(v,n)),4.);
    float3 skyReflection=horizon(u,incident);
    float3 sun=u.sun.xyz;
    float3 halfDir=normalize(v+sun);
    float gloss=0.;
    float expn=32.;
    float dir=saturate(dot(n,sun));
    float shk=shadowAt(shadow,u,p,n);
    if(mat==4){
        emit=base*power;
        base*=.16;
    }else if(mat==5&&i.seed.y==0.){
        float2 uv=float2(i.tex.x,1.-i.tex.y)*.977+.0115;
        if(id<8){
            uv=(uv+float2(id%4,id/4))/float2(4.,2.);
            emit=float3(ads.sample(signSampler,uv).rgb);
        }else{
            uv=(uv+float2((id-8)%4,(id-8)/4))/4.;
            emit=float3(signs.sample(signSampler,uv).rgb);
        }
        emit*=power*(.92+.08*sin(p.y*39.)*saturate(1.-aa.y*14.));
        emit+=.013*float3(0,.2,1.);
        base=float3(.03);
    }else if((mat==1||mat==2)&&abs(n.y)<.5){
        bool home=mat==2;
        float2 cell=home?float2(3.1,3.33):float2(1.96+seed*.68,3.96);
        float2 q=xy/cell;
        float2 unit=fract(q);
        float2 idx=floor(q)+floor(seed*401.);
        float2 edge=min(unit,1.-unit);
        float2 bevel=aa*.47/cell;
        float2 edgeWidth=home?float2(.104,.23):float2(.038,.094);
        float2 win=smoothstep(edgeWidth-bevel,edgeWidth+bevel,edge);
        float fade=smoothstep(.6,1.35,max(aa.x/cell.x,aa.y/cell.y));
        float k=hash(idx);
        float row=hash(float2(idx.y,seed));
        float room=hash(floor(idx/float2(home?1.:3.,1.)));
        float pane=win.x*win.y;
        float mullion=1.-.68*(1.-smoothstep(.009,.025+bevel.x,abs(unit.x-.5)))*(1.-fade);
        float slats=.73+.27*smoothstep(.12,.28,fract(q.y*11.))*(1.-fade);
        float glow=(home?.35:.56)*room+.24*k+.2*row;
        float on=smoothstep(home?.508:.632,home?.56:.686,glow);
        float3 tube=tint(hash(float2(floor(seed*19.),floor(idx.y*.21))) *.61+room*.39);
        float3 lamp=tube*(.24+1.22*k*k)*on;
        float ceiling=.49+.51*smoothstep(.57,.84,unit.y);
        emit=power*mix(lamp*ceiling*slats*pane*mullion,tube*.041,fade)*(.55+.45*smoothstep(0.,30.,p.y));
        gloss=.38*pane;
        expn=110;
        base*=mix(.66+.28*row,.12+.26*k,pane);
        base*=1.-.37*(1.-smoothstep(.045,.068+bevel.y,unit.y));
        spec+=skyReflection*pane*(.035+fresnel*.31)*(.4+.6*k);
        if(home&&unit.y<.18)base*=.42;
    }else if(mat==11||mat==12||mat==6){
        float grit=noise(p.xz*27.);
        base*=.48+grit*.84;
        if(u.meta.y==0. && n.y>.7 && (mat!=6||p.y<.15)) spec+=wet(u,p,v,mirror,mat==11);
        if(mat==11)base*=.15;
        gloss=.13*grit;
    }else if(mat==8){
        base*=.32;spec+=skyReflection*(.19+.64*fresnel);gloss=.8;expn=160.;
    }else{
        float2 h=xy/(mat==3?float2(3.,1.28):float2(1.56,.89));
        float2 seam=abs(fract(h)-.5);
        float line=smoothstep(.47,.499,max(seam.x,seam.y))*saturate(1.-length(aa)*2.5);
        float variation=hash(floor(h)+seed);
        float grime=noise(xy*float2(2.12,.24)+seed*257.);
        float dirt=.61+.24*variation+.29*grime;
        if(mat==9)dirt*=.25+.7*smoothstep(.26,.65,fract(xy.y*9.));
        if(mat==13)dirt*=1.5;
        base*=dirt*(1.-.57*line);
        if(mat==3)base*=.64+.52*noise(xy*20.11);
        gloss=mat==7?.64:(mat==3?.024:.12);
        spec+=skyReflection*gloss*(.08+fresnel*.28);
        if(mat==5)base*=.07;
    }
    float height=smoothstep(0.,115.,p.y);
    float ao=.69+.31*height;
    float3 light=u.ambient.rgb*(.28+.38*max(n.y,0.)+.16*height+.07*n.x)*ao;
    light+=u.key.rgb*dir*shk;
    spec+=gloss*shk*u.key.rgb*pow(saturate(dot(halfDir,n)),expn);
    if(d<350. && mat!=4 && mat!=5){
        for(int l=0;l<int(u.meta.x);l++){
            Lamp lamp=lamps[l];
            float3 delta=lamp.pos.xyz-p;
            float q=dot(delta,delta)/sq(lamp.pos.w);
            if(q>=1.)continue;
            float3 L=normalize(delta);
            float3 e=lamp.rgb.rgb*lamp.rgb.rgb*(lamp.rgb.w*sq(1.-sqrt(q))/(.24+q*3.));
            light+=e*(.08+.92*saturate(dot(n,L)));
            spec+=e*gloss*pow(saturate(dot(n,normalize(v+L))),26.);
        }
    }
    float3 c=base*light+spec+emit;
    float mist=exp(-d*u.sun.w*(1.24-.57*smoothstep(3.,228.,p.y)));
    float facing=pow(saturate(dot(-v,sun)),14.);
    float3 fog=horizon(u,-v)*(.39+.23*facing)+u.key.rgb*facing*.15;
    if(u.front.w==3.)fog*=float3(.65,.64,.72);
    c=mix(fog,c,mist)+emit*mist*(1.-mist)*.49;
    return half4(half3(max(c,0.)),1);
}
fragment half4 reduceLight(Quad i [[stage_in]],texture2d<half> src [[texture(0)]]){
    float2 d=.85/float2(src.get_width(),src.get_height());
    half3 c=src.sample(lin,i.uv).rgb*0.25h;
    for(int x=-1;x<=1;x+=2)for(int y=-1;y<=1;y+=2)
        c+=src.sample(lin,i.uv+d*float2(x,y)).rgb*.1875h;
    return half4(c,1);
}
float streaks(float2 q,float t,float scale){
    q.x-=q.y*.114;
    q*=float2(462.,13.)*scale;
    float k=hash(float2(floor(q.x),79.3));
    q.y-=t*(9.+k*6.)*scale+k*50.;
    float2 local=fract(q)-.5;
    return smoothstep(.89,1.,hash(floor(q)))*saturate(1.-abs(local.x)*8.)*saturate(1.-abs(local.y)*5.);
}
fragment half4 grade(Quad i [[stage_in]],constant View& u [[buffer(0)]],
    texture2d<half> color [[texture(0)]],texture2d<half> b1 [[texture(1)]],texture2d<half> b2 [[texture(2)]],
    texture2d<half> b3 [[texture(3)]],texture2d<half> b4 [[texture(4)]],texture2d<half> b5 [[texture(5)]],
    texture2d<half> b6 [[texture(6)]],depth2d<float> depth [[texture(7)]],texture2d<half> previous [[texture(8)]]){
    float2 uv=i.uv,p=uv-.5;
    float3 c=float3(color.sample(lin,uv).rgb);
    float3 closeBloom=float3(b1.sample(lin,uv).rgb)*.21+float3(b2.sample(lin,uv).rgb)*.39+float3(b3.sample(lin,uv).rgb)*.4;
    float3 farBloom=float3(b4.sample(lin,uv).rgb)*.41+float3(b5.sample(lin,uv).rgb)*.32+float3(b6.sample(lin,uv).rgb)*.27;
    float t=u.eye.w;
    int shot=int(u.front.w);
    constexpr sampler nearSampler(filter::nearest,address::clamp_to_edge);
    float z=.084/max(depth.sample(nearSampler,uv),1e-6);
    float occ=0.;
    for(int j=0;j<12;j++){
        float angle=j*2.4;
        float2 off=float2(cos(angle)*.5625,sin(angle))*(.0012+j*.0014);
        float ratio=(z-.084/max(depth.sample(nearSampler,uv+off),1e-6))/z;
        occ+=smoothstep(.001,.032,ratio)*(1.-smoothstep(.048,.3,ratio));
    }
    c*=1.-.047*occ;
    c+=max(closeBloom-.08,0.)*.14+max(farBloom-.028,0.)*.36;
    float3 flare=0.;
    for(int k=1;k<=7;k++){
        float2 delta=float2(.015*k,0);
        flare+=max(float3(b3.sample(lin,uv+delta).rgb)-.65,0.)/float(k);
        flare+=max(float3(b3.sample(lin,uv-delta).rgb)-.65,0.)/float(k);
    }
    c+=flare*float3(.025,.041,.076);
    if(shot==2||shot==1){
        c+=(streaks(uv,t,1.)*.36+streaks(uv+1.,t,1.9)*.3)*(.14+farBloom)*(shot==2?1.:.3);
    }
    if(shot==2){
        // Moving steam rising from vents on both curbs.
        for(int k=0;k<5;k++){
            float3 q=projection(u,float3(k%2?-4.1:4.6,.12,31.-14.*k));
            if(q.z<.7||q.z>z+1.)continue;
            float2 local=(uv-q.xy)*float2(1.778,-1.)*q.z*2.*u.up.w;
            if(local.y<-.15||local.y>5.||abs(local.x)>4.)continue;
            float f=cloud(local*1.46+float2(k*17.,-t*1.36));
            float plume=1.-smoothstep(.18,1.3,abs(local.x+(f-.5)*local.y*.76)/(.31+abs(local.y)*.52));
            plume*=smoothstep(.22,.67,f)*(1.-smoothstep(.05,4.7,local.y))*smoothstep(-.14,.1,local.y);
            c+=plume*(k%2?float3(.23,.062,.11):float3(.074,.137,.238))*.86;
        }
    }
    if(shot==3){
        float3 chimneys[4]={float3(-112,128,-108),float3(-94,116,-108),float3(52,151,-166),float3(72,151,-166)};
        for(int k=0;k<4;k++){
            float3 q=projection(u,chimneys[k]);
            float2 local=(uv-q.xy)*float2(1.778,-1.)*q.z*2.*u.up.w;
            if(local.y<0.||z<q.z-1.)continue;
            local.x-=local.y*.49;
            float f=cloud(local*float2(.083,.04)+float2(k*19.,-t*.48));
            float smoke=1.-smoothstep(.13,1.,abs(local.x+(.5-f)*local.y*.62)/(4.+local.y*.48));
            smoke*=smoothstep(.22,.76,f)*(1.-smoothstep(0.,111.,local.y));
            c=mix(c,float3(.043,.029,.051),smoke*.82);
        }
    }
    float vig=1.-.83*dot(p,p);
    c*=vig*(shot==0?1.02:(shot==3?.88:(shot==2?.78:1.08)));
    c=tonemap(max(c-.004,0.));
    c=mix(float3(dot(c,float3(.23,.7,.07))),c,1.12);
    c=pow(saturate(c),float3(.467))+float3(.008,.012,.024);
    if(shot==5)c*=1.-smoothstep(9.3,10.,t);
    c+=(hash(i.position.xy+t*.043)-.5)*.01;
    if(u.meta.z<1.)c=mix(float3(previous.sample(lin,uv).rgb),c,u.meta.z);
    return half4(half3(c),1);
}
