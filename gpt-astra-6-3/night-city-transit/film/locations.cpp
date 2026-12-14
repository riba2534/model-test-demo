#include "shots.hpp"
namespace {
void palm(City& g,V base,float h,Rand& r){
    V p=base;
    float lean=r.f(-2.1,2.1);
    for(int j=0;j<21;++j){
        float t=(j+1)/21.f;
        V q=base+V{lean*t*t,t*h,.7f*t};
        float w=.16f+.25f*(1-t);
        g.beam(p,q,w,w,j%2?0x594143:0x423339,Concrete);
        p=q;
    }
    for(int j=0;j<19;++j){
        float a=j*2.39996f;
        V f={cosf(a),0,sinf(a)},v={-sinf(a),0,cosf(a)};
        float lift=3.4f-j*.194f,span=r.f(2.1,4.9);
        V last=p;
        for(int k=1;k<=10;++k){
            float t=k*.1f;
            V q=p+f*(span*t)+V{0,t*lift+2*t*(1-t)-1.82f*t*t,0};
            float w=.48*sinf(pi*t*.92f);
            g.beam(last,q,.065,.063,0x263e31,Leaf);
            for(float d:{-1.f,1.f}) g.beam(last,q+f*.32f+v*(d*w*r.f(.65,1.25))+V{0,-.32f,0},.24f,.048f,j%3?0x2e5135:0x687537,Leaf);
            last=q;
        }
    }
}
const V hub={-62,48,10};
void shuttle(City& g,V p,float yaw,float scale){
    V x={cosf(yaw),0,-sinf(yaw)},z={sinf(yaw),0,cosf(yaw)};
    auto b=[&](float a,float h,float d,float w,float y,float l,Color c,Mat m=Metal,float q=1){
        g.box(p+(x*a+z*d+V{0,h,0})*scale,V{w,y,l}*scale,c,m,q,0,yaw);
    };
    if(scale>1.f){
        // Raked canopy, layered armour, ducts, flaps and four vector lift pods.
        auto detail=[&](V first,V last,float w,float depth,Color c,Mat m=Metal,float power=1){
            auto at=[&](V q)->V{return p+(x*q.x+z*q.z+V{0,q.y,0})*scale;};
            g.beam(at(first),at(last),w*scale,depth*scale,c,m,power);
        };
        for(float side:{-1.f,1.f}){
            for(int j=0;j<13;j++){
                float a=j/12.f;
                b(side*(1.39-a*.17),.45+a*.56,-2.57+a*.91,.15,.09,.16,0x65738a,Trim);
                b(side*1.19,.53+a*.45,3.34-1.09*a,.39,.09,.17,0x344254);
                b(side*1.33,-.34+a*.44,3.8f-a*.32f,.35,.055,.2,0x142437);
            }
            b(side*1.6,.09,-1.48,.21,.37,2.8,0x617a8c,Trim);
            b(side*1.19,.24,3.76,.55,.078,.095,0xff4227,Neon,5);
            b(side*1.34,.78,2.82,.18,.079,1.11,0xc47338);
            b(side*1.74,.59,2.47,1.18,.11,.82,0x354a56);
            b(side*1.94,.64,2.87,.84,.06,.048,0xff2022,Neon,4);
            for(float d:{-2.35f,2.35f}){
                b(side*2.07,.184,d,1.04,.21,1.46,0x192735);
                b(side*2.07,.305,d,.72,.08,1.12,0x657383);
                for(int j=0;j<8;j++)b(side*2.07,.35,d-.43+j*.125,.65,.056,.065,0x1b2433);
                b(side*2.05,-.26,d+.943,.82,.34,.14,0x0b1625);
                b(side*2.05,-.26,d+1.02,.59,.125,.039,0xff2638,Neon,4);
                detail(V{side*2.43f,.29f,d-.45f},V{side*2.93f,.71f,d+.4f},.09,.51,0x141b34);
                b(side*2.86,.74,d+.5,.14,.047,.23,0xdffafa,Neon,3);
                b(side*2.72,-.16,d,.092,.47,1.22,0x243c52);
            }
        }
        b(0,-.29,3.81,2.64,.31,.063,0x172438,Grille);
        b(0,-.58,3.62,2.29,.18,.17,0x435569);
        b(0,1.04,.42,1.95,.11,3.04,0x17243b,BlackGlass);
        for(int j=0;j<10;j++)b(0,1.14,1.78-j*.162,1.72,.082,.078,0x283845);
        b(0,1.18,1.83,1.41,.058,.08,0xff1617,Neon,2);
        b(0,.58,3.64,3.3,.12,.32,0x0c182a);
    }
    b(0,0,0,3.1,1,7.4,0x314354);b(0,.58,-.3,2.8,.62,5.2,0x12243b,BlackGlass);
    b(0,.95,.2,2.75,.15,4.5,0x3a444c);b(0,-.55,0,2.9,.28,6.9,0x0f1825);
    b(0,0,3.72,2.55,.15,.12,0xff2511,Neon,6);
    for(float k:{-1.f,1.f}){
        b(k*1.56,0,0,.22,.28,5.6,0xc98234);
        b(k*1.57,.21,.2,.056,.1,4.2,0x44ddff,Neon,4);
        b(k*1.1,.1,-3.7,.82,.2,.16,0xbffaff,Neon,9);
        for(float j:{-2.35f,2.35f}){
            b(k*2.06,-.2,j,1.2,.72,1.86,0x3f4b59,Trim);
            b(k*2.01,-.6,j,1.11,.1,1.64,0x41cbff,Neon,4);
            b(k*2.66,-.18,j,.05,.25,1.45,0x0b1924,Grille);
        }
    }
}
}
void coast(City& g,int s){
    if(s!=4)return;
    g.box({0,-2,-23},{2200,5,51},0x89706d,Concrete);
    g.box({0,1,1.5},{2200,2,2},0x645859);
    Rand r(786);
    for(int j=-20;j<21;++j){
        float x=j*13.f;
        palm(g,V{x+r.f(-4,4),.5f,r.f(-22,-4)},r.f(8,21),r);
        g.box({x,2.02,2.6},{12.9,.075,.075},0x27bcfc,Neon,2);
        g.box({x,4.4,1},{.18,5.2,.18},0x31394a);
        g.box({x,7,1},{.3,.24,2},0xff8958,Neon,5);
    }
    for(float z:{5.f,15.f})for(float dir:{-1.f,1.f}){
        g.beam({hub.x+dir*22,1,z},hub+V{0,0,z-10},2.15,2,0x90423a);
        g.beam({hub.x+dir*22,1,z+1.1f},hub+V{0,0,z-8.9f},.22,.19,0xff5e15,Neon,3);
    }
    g.box({hub.x,2,10},{60,5,27},0x393343,Concrete);
    g.box({hub.x,4.5,23.51},{59,.17,.21},0xef2435,Neon,4);
}
void animate(City& g,int s,float sec){
    if(s==4){
        auto ring=[&](float rad,float z,float a)->V{return hub+V{rad*cosf(a),rad*sinf(a),z};};
        float a=sec*.085;
        for(int i=0;i<128;++i){
            float x=a+i*(pi/64), y=x+pi/64;
            for(float d:{-2.f,2.f}){
                g.beam(ring(39,d,x),ring(39,d,y),.66,.66,0x97443a);
                g.beam(ring(38,d,x),ring(38,d,y),.32,.34,i%8<4?0xff3250:0xffb352,Neon,4);
                g.beam(ring(35,d,x),ring(35,d,y),.22,.22,0x12dcff,Neon,3);
                g.beam(ring(35,d,x),ring(39,d,y),.18,.18,0xc9b6ae);
                if(i%4==0){
                    g.beam(ring(2,d,x),ring(39,d,x),.37,.37,0x93919b);
                    g.beam(ring(4,d,x+.1),ring(35,d,x),.14,.14,0xb97666);
                    g.beam(ring(7,d+.3,x),ring(29,d+.3,x),.115,.115,(i%16==0?0xff4150:0xb82256),Neon,2);
                }
            }
            if(i%4==0){
                V p=ring(39,0,x);g.beam(p-V{0,0,2},p+V{0,0,2},.35,.35,0xeb6233);
                g.box(p+V{0,-1.7,0},{3.25,2.7,3.5},0x942d31);
                g.box(p+V{0,-1.4,0},{3.3,1.4,3.55},0xffb763,Neon,1.28);
                g.box(p+V{0,-.4,0},{3.6,.4,3.89},0x51303f);
            }
        }
        g.box(hub,{6,6,11},0x804236);
        for(int j=0;j<48;++j)g.beam(ring(4,5.7,j*pi/24),ring(4,5.7,(j+1)*pi/24),.45,.3,0xffb954,Neon,5);
    }
    if(s==0)shuttle(g,V{-161+sec*30-.52f*sec*sec,28+sec*10.4f,380-sec*36-.45f*sec*sec},-.64f+sec*.023f,1.26);
    if(s==1)shuttle(g,V{11,30+sec*.9f,-205+sec*33},pi,1);
    if(s==5)shuttle(g,V{199-sec*38,188+sec*15,212-sec*5},1.44,1.22);
    if(s==2)return;
    Rand r(277+s);
    for(int i=0;i<68;++i){
        float dir=i%2?1.f:-1.f;
        float x=r.f(-870,870)+dir*sec*r.f(19,39), h=r.f(92,338),z=r.f(-708,-75);
        if(s==1){h+=64;z-=150;}
        if(s==3||s==4)h*=.64;
        shuttle(g,V{x,h,z},-dir*pi/2,r.f(.58,1.27));
    }
}
