#include "city.hpp"

namespace {
constexpr Color steel=0x596675, coal=0x252936, ink=0x151822, rail=0x82949d;
constexpr Color red=0xff271d, gold=0xff9632, ice=0x9dfaff, cyan=0x05ddff;
constexpr Color rose=0xff1665, white=0xfff4dd, amber=0xffad5a, paint=0xb3b3ac;
constexpr Color bodies[]={0x723f3b,0x13334a,0xa4a5a2,0x304347,0x303643,0xb8812b,0x532823,0x5e6373};

// Local +z follows the lane. The same frame places cars on straight roads and curves.
struct Frame {
    City& g;
    V origin, x, z;
    float yaw;
    Frame(City& g,V p,float a=0):g(g),origin(p),x{cosf(a),0,-sinf(a)},z{sinf(a),0,cosf(a)},yaw(a){}
    V at(V q)const{return origin+x*q.x+V{0,q.y,0}+z*q.z;}
    void box(V q,V d,Color c,Mat m=Metal,float power=1,int id=0)const{
        g.box(at(q),d,c,m,power,id,yaw);
    }
    void beam(V a,V b,float w,float d,Color c,Mat m=Metal,float power=1)const{
        g.beam(at(a),at(b),w,d,c,m,power);
    }
};

void wire(City& g,V a,V b,float dip,float w,Color c,int steps=16){
    V prev=a;
    for(int i=1;i<=steps;i++){
        float t=float(i)/steps;
        V p=a+(b-a)*t-V{0,4*dip*t*(1-t),0};
        g.beam(prev,p,w,w,c);
        prev=p;
    }
}

void car(const Frame& f,int type,bool close=false){
    Color col=bodies[type%8];
    bool van=type%7==3;
    float h=van?1.28f:.57f;
    f.box({0,.36f,0},{1.89f,.42f,4.26f},ink);
    f.box({0,.73f,.02f},{2.03f,.54f,4.66f},col);
    f.box({0,1+h*.45f,-.29f},{1.81f,h,van?3.75f:2.49f},0x243e50,BlackGlass);
    f.box({0,1+h*.91f,-.4f},{1.85f,.14f,van?3.62f:2.21f},col);
    if(van) f.box({0,1.49f,-.9f},{1.9f,1.33f,2.61f},col);
    if(close && !van){
        f.beam({0,1.5f,-1.47f},{0,.95f,-1.99f},1.74f,.064f,0x1b2634,BlackGlass);
        f.beam({0,1.48f,.72f},{0,1,1.41f},1.72f,.06f,0x19242b,BlackGlass);
        f.box({0,1.145f,-2.19f},{2.04f,.071f,.26f},ink,Trim);
        f.box({0,.83f,-2.37f},{.67f,.133f,.06f},coal);
        f.box({0,.34f,-2.27f},{1.62f,.16f,.26f},ink,Grille);
        for(float k:{-1.f,1.f}){
            f.box({k*.594f,1.06f,-2.16f},{.072f,.117f,.124f},ink);
            f.box({k*.819f,.916f,-2.36f},{.352f,.05f,.051f},red,Neon,3);
            f.box({k*.49f,.32f,-2.44f},{.19f,.11f,.11f},rail,Trim);
            f.box({k*.49f,.32f,-2.502f},{.148f,.076f,.02f},ink);
            f.box({k*.828f,.82f,-2.416f},{.043f,.106f,.036f},ink);
        }
        for(int j=0;j<5;j++)
            f.box({0,1.428f-j*.091f,-1.605f-j*.09f},{1.71f,.043f,.112f},coal,Trim);
    }
    f.box({0,.79f,-2.34f},{1.85f,.125f,.04f},red,Neon,4);
    for(float s:{-1.f,1.f}){
        f.box({.695f*s,.82f,2.37f},{.53f,.138f,.11f},ice,Neon,6);
        for(float t:{-1.f,1.f})
            f.box({s*.93f,.33f,1.53f*t},{.255f,.655f,.73f},ink,Solid);
        if(!close) continue;
        for(float t:{-1.f,1.f}){
            f.box({s*1.07f,.33f,1.53f*t},{.045f,.408f,.41f},steel,Trim);
            f.box({s*1.101f,.33f,1.53f*t},{.018f,.21f,.21f},coal);
            f.beam({s*.90f,1,-.27f+t*1.59f},{s*.82f,1+h*.87f,-.36f+t*1.06f},.12f,.13f,col);
            f.box({s*1.021f,.815f,.83f*t},{.04f,.04f,.22f},rail,Trim);
        }
        f.box({s*1.025f,.52f,0},{.025f,.064f,2.26f},gold,Neon,.85f);
        f.box({s*1.077f,1.046f,.78f},{.24f,.134f,.154f},col);
        f.box({s*.912f,1+h*.44f,-.27f},{.04f,h,.1f},ink);
        f.box({0,.55f,s*2.36f},{1.72f,.28f,.047f},coal,Grille);
        f.box({0,.58f,s*2.39f},{.52f,.19f,.025f},paint);
    }
}

void laneTraffic(City& g,V center,float angle,float length,float seconds,int count,unsigned seed){
    Frame lane(g,center,angle);
    Rand rng(seed);
    float interval=length/count;
    for(int i=0;i<4;i++){
        float speed=(i==1 || i==2)?29.f:21.f;
        float dir=i>=2?1.f:-1.f;
        for(int j=0;j<count;j++){
            float offset=interval*(j+rng.f(.17f,.83f));
            float along=fmodf(offset+speed*seconds,length)-length*.5f;
            car(Frame(g,lane.at({(i-1.5f)*3.84f,0,dir*along}),angle+(dir>0?0:pi)),rng.i(0,23));
        }
    }
}

// A four-lane viaduct with continuous parapets, deceleration stripes and expansion joints.
void highway(City& g,V center,float angle,float length,bool elevated,Color lights){
    Frame f(g,center,angle);
    f.box({0,-1,0},{17.6f,1.72f,length},steel,Concrete);
    f.box({0,-.075f,0},{16.55f,.15f,length},coal,Road);
    f.box({0,.37f,0},{.45f,.74f,length},steel,Concrete);
    for(float s:{-1.f,1.f}){
        f.box({s*8.54f,.36f,0},{.52f,1,length},steel,Concrete);
        f.box({s*8.8f,.91f,0},{.27f,.128f,length},rail,Trim);
        f.box({s*8.82f,.19f,0},{.087f,.105f,length},lights,Neon,1.95f);
        f.box({s*7.88f,.015f,0},{.16f,.026f,length},paint,Solid);
        f.box({s*.57f,.015f,0},{.15f,.026f,length},0xd49929,Solid);
        if(elevated){
            f.box({s*6.55f,-2.3f,0},{1.04f,1.7f,length},coal);
            f.box({s*6.55f,-3.21f,0},{1.43f,.24f,length},steel);
        }
    }
    for(float t=-length*.5f+4;t<length*.5f;t+=8){
        for(float s:{-1.f,1.f}){
            f.box({s*3.84f,.016f,t},{.15f,.028f,3.84f},paint,Solid);
            f.box({s*8.74f,.88f,t},{.14f,.28f,.91f},lights,Neon,2.5f);
            if(elevated)
                f.beam({s*8.3f,-1.45f,t},{s*6.88f,-2.85f,t},.4f,.51f,coal);
        }
    }
    for(float t=-length*.5f+18;t<length*.5f;t+=36){
        f.box({0,.008f,t},{16,.011f,.11f},ink);
        f.box({0,3.95f,t},{.185f,7,.185f},rail);
        for(float s:{-1.f,1.f}){
            f.beam({0,6.1f,t},{s*1.86f,8.21f,t},.138f,.142f,rail);
            f.box({s*2.52f,8.2f,t},{1.55f,.14f,.4f},rail);
            f.box({s*2.53f,8.11f,t},{1.39f,.08f,.31f},white,Neon,5);
        }
        if(!elevated) continue;
        f.box({0,-3.37f,t},{14.5f,.91f,2.65f},steel,Concrete);
        f.box({0,-4,t},{8.45f,.85f,2.82f},rail);
        for(float s:{-1.f,1.f}){
            f.box({s*2.55f,-center.y*.5f-2,t},{2.45f,center.y-3,3.28f},steel,Concrete);
            f.beam({s*2.55f,-9,t},{s*6.3f,-3.5f,t},1.78f,1.85f,steel,Concrete);
            f.box({s*2.55f,-6.73f,t},{2.59f,.49f,3.58f},coal);
            f.box({s*2.55f,-7.26f,t},{2.59f,.16f,3.58f},lights,Neon,1);
        }
        f.box({0,.42f-center.y,t},{11,1.6f,6.6f},coal,Concrete);
    }
}

void bridge(City& g){
    highway(g,V{0,22,145},pi*.5f,1584,true,cyan);
    // Split pylons support asymmetric cable fans. Keep the waterline vista open.
    for(float x:{-510.f,-199.f,189.f,500.f}){
        for(float s:{-1.f,1.f}){
            float z=145+s*10;
            V top{x-9,98,145+s*3};
            g.beam({x,2,z},top,3.84f,3.74f,steel,Concrete);
            g.beam({x,2,z+s*1.95f},top+V{0,0,s*1.95f},.56f,.29f,rail,Trim);
            g.beam({x-2,25,z+s*.33f},top+V{0,0,s*2.25f},.2f,.18f,cyan,Neon,2.7f);
            g.box({x,2,z},{8.8f,4.5f,9},steel,Concrete);
            g.box(top,{4.2f,.71f,4.2f},red,Neon,3.8f);
            g.box(top+V{0,2.4f,0},{.23f,5,.23f},rail,Trim);
            g.box(top+V{0,5,0},{.32f,.54f,.32f},red,Neon,7);
            for(float sign:{-1.f,1.f}) for(int i=0;i<16;i++){
                V upper=top+V{i*.13f,-2-i*1.35f,s*i*.12f};
                V lower={x+sign*(140-i*7.35f),21.94f,145+s*8.78f};
                g.beam(upper,lower,.17f,.17f,i%5?rail:ice,i%5?Trim:Neon,.85f);
                g.beam(lower,lower+(upper-lower)*.045f,.4f,.4f,coal);
            }
        }
        g.box({x-7.69f,84,145},{3.6f,4,11},rail,Concrete);
        g.box({x-5.81f,84,145},{.22f,.21f,10},gold,Neon,3);
    }
}

void train(City& g,float seconds){
    float front=185-36*seconds;
    Rand occupants(1537);
    for(int i=0;i<6;i++){
        Frame f(g,V{-5,13,front+8+i*16.66f});
        f.box({0,.62f,0},{3.72f,.98f,15.7f},ink);
        f.box({0,1.36f,0},{4.15f,.91f,15.95f},0xbf5032);
        f.box({0,2.59f,0},{4,1.59f,15.9f},0x162333,BlackGlass);
        f.box({0,3.65f,0},{4.06f,.63f,15.94f},0xc5c9b8);
        f.box({0,4,0},{3.47f,.39f,15.32f},steel);
        g.glow(f.at({2.5f,2,0}),8,cyan,1.35f);
        if(i==0) g.glow(f.at({0,1.5f,-10}),8.5f,ice,2.65f);
        if(i<5) f.box({0,2.38f,8.31f},{3.51f,2.69f,.92f},coal,Grille);
        for(float s:{-1.f,1.f}){
            f.box({s*2.09f,1.55f,0},{.096f,.086f,15.89f},cyan,Neon,3.65f);
            f.box({s*2.026f,3.47f,0},{.064f,.072f,15.91f},white,Neon,1.82f);
            f.box({s*1.43f,4.26f,0},{.12f,.09f,14.2f},rail,Trim);
            for(float t:{-1.f,1.f}){
                float z=t*5.23f;
                f.box({s*2.051f,2.34f,z},{.117f,2.68f,1.96f},0xc8cacb);
                f.box({s*2.124f,2.4f,z},{.053f,2.68f,.061f},coal);
                f.box({s*1.99f,1.15f,t*7.51f},{.129f,.12f,.58f},gold,Neon,2.8f);
                for(float k:{-.42f,.42f})
                    f.box({s*2.111f,2.61f,z+k},{.064f,1.1f,.62f},0x35778c,BlackGlass);
            }
            for(int j=-2;j<=2;j++){
                float z=1.56f*j;
                f.box({s*2.01f,2.65f,z},{.04f,1.06f,1.33f},j==-1?0x65b7ce:0xe3ce85,Neon,.64f);
                f.box({s*2.05f,3.01f,z},{.045f,.035f,1.34f},coal);
                f.box({s*2.05f,2.21f,z},{.032f,.108f,1.34f},steel);
                for(float offset:{-.315f,.315f}){
                    if(occupants.chance(.34f)) continue;
                    float p=z+offset+occupants.f(-.073f,.073f);
                    float y=occupants.f(2.56f,2.94f);
                    float lean=occupants.f(-.046f,.046f);
                    for(int k=-4;k<=4;k++){
                        float h=k*.22f;
                        float width=.193f*sqrtf(1-h*h)*(k<0?.85f:1);
                        f.box({s*2.049f,y+h*.114f,p+lean*(1+h)},{.036f,.027f,width},ink,Solid);
                    }
                    f.box({s*2.046f,y-.115f,p},{.03f,.102f,.111f},ink,Solid);
                    for(int k=0;k<4;k++){
                        f.box({s*2.055f,y-.15f-k*.025f,p},{.041f,.028f,.178f+.08f*k},ink,Solid);
                    }
                    f.box({s*2.055f,(y+1.965f)*.5f,p},{.041f,y-2.429f,.446f},ink,Solid);
                }
            }
            g.box(f.at({s*2.04f,2.49f,6.93f}),{1.64f,.64f,.11f},white,Screen,1.8f,11,s*pi*.5f);
            f.box({0,4.25f,s*4.62f},{2.08f,.29f,3.84f},rail,Grille);
            f.box({0,4.421f,s*4.62f},{1.66f,.068f,3.29f},coal,Grille);
            f.box({s*1.63f,.48f,5.71f},{.49f,.91f,2.56f},coal);
            for(float z:{-4.62f,4.62f}){
                if(s>0) for(int j=-7;j<=7;j++)
                    f.box({0,4.47f,z+j*.21f},{1.66f,.059f,.06f},steel);
                f.box({s*1.23f,4.213f,z},{.021f,.062f,3.17f},amber,Neon,.62f);
            }
            f.box({s*2.12f,1.125f,0},{.092f,.339f,7.86f},coal,Grille);
            for(int j=-16;j<=16;j++)
                f.box({s*2.171f,1.137f,j*.23f},{.041f,.353f,.047f},steel);
        }
        if(i%2==0){
            float t=fmodf(f.origin.z+464,24)/24;
            float height=6.24f-1.72f*t*(1-t);
            for(float s:{-1.f,1.f}){
                f.beam({s*.64f,4.16f,0},{s*.58f,4.95f,1.51f},.057f,.068f,ink);
                f.beam({s*.58f,4.95f,1.51f},{s*.46f,height,0},.057f,.068f,ink);
            }
            f.box({0,height,0},{2.02f,.082f,.104f},rail,Trim);
        }
        for(float end:{-1.f,1.f}){
            if((i==0 && end<0)||(i==5 && end>0)){
                f.box({0,1.36f,end*8.15f},{3.8f,.86f,.53f},steel);
                f.box({0,2.51f,end*8.14f},{3.61f,1.48f,.43f},0x203545,BlackGlass);
                f.box({0,3.17f,end*8.38f},{1.58f,.42f,.06f},amber,Neon,1.1f);
                for(float s:{-1.f,1.f})
                    f.box({s*1.37f,1.45f,end*8.44f},{.66f,.24f,.13f},end<0?white:red,Neon,6.5f);
            }
        }
    }
}

void watson(City& g){
    highway(g,V{1,.012f,-138},0,696,false,gold);
    Rand r(924);
    for(float s:{-1.f,1.f}){
        float x=17*s;
        g.box({x,.16f,-138},{13,.32f,696},steel,Concrete);
        g.box({s*10.62f,.3f,-138},{.38f,.23f,696},rail,Concrete);
        g.box({s*21,3.82f,-138},{6.1f,7.4f,696},steel,Concrete);
        g.box({s*21,7.72f,-138},{7.32f,.47f,696},coal);
        for(float z=-474;z<196;z+=12){
            Frame shop(g,V{s*17.89f,.37f,z},-s*pi/2);
            shop.box({0,2.99f,0},{10,5.97f,.41f},coal,Grille);
            shop.box({0,5.12f,.44f},{6.92f,1.42f,.51f},white,Screen,1.25f,r.i(8,15));
            shop.box({0,6.71f,.85f},{11.3f,.46f,2.72f},steel);
            shop.box({0,6.4f,1.45f},{9.87f,.114f,.16f},amber,Neon,3);
            shop.box({5.32f,2.99f,.5f},{.47f,5.97f,.46f},steel,Trim);
            for(float dx:{-4.f,0.f,4.f}){
                shop.box({dx,.53f,6.32f},{.21f,1.14f,.21f},0xbb631b);
                shop.box({dx,.91f,6.32f},{.222f,.16f,.222f},gold,Neon,1.6f);
            }
            if(r.chance(.38f)) car(Frame(g,V{s*12.98f,.33f,z},s>0?pi:0),r.i(0,16));
        }
        for(float z=-409;z<175;z+=76){
            float x=s*r.f(15.6f,17.8f);
            g.box({x,13,z},{1.06f,12,1.26f},steel);
            g.box({x,19,z},{6.82f,12.6f,1.58f},coal);
            g.box({x,19,z+.86f},{6.02f,11.96f,.16f},white,Screen,1.53f,r.i(0,7));
            for(float dx:{-1.f,1.f}){
                g.box({x+dx*3.31f,19,z+.86f},{.12f,11.9f,.15f},s>0?amber:cyan,Neon,2.4f);
                g.box({x+dx*3.28f,14.71f,z},{.38f,14,.68f},steel,Trim);
            }
            g.box({x,25.44f,z},{7.35f,.31f,1.81f},steel);
            g.box({x,25.72f,z},{.32f,.34f,.33f},red,Neon,6);
            if(z>-212) g.glow({x-s*2,15,z+1.5f},14,s>0?amber:cyan,1.55f);
        }
    }
    Frame railbed(g,V{-5,13,-138});
    railbed.box({0,-1.26f,0},{6.34f,1.28f,696},steel,Concrete);
    railbed.box({0,-2.44f,0},{4.64f,1.16f,696},coal);
    railbed.box({0,-.71f,0},{4.29f,.35f,696},coal,Grille);
    for(float s:{-1.f,1.f}){
        railbed.box({s*1.32f,-.16f,0},{.18f,.32f,696},rail,Trim);
        railbed.box({s*1.32f,-.04f,0},{.26f,.11f,696},0xb6c2c5,Trim);
        railbed.box({s*2.82f,-.16f,0},{1.13f,.91f,696},rail);
        railbed.box({s*3.42f,-.46f,0},{.12f,.13f,696},cyan,Neon,3.51f);
        railbed.box({s*3.27f,1.26f,0},{.12f,.11f,696},rail,Trim);
        railbed.box({s*3.27f,.81f,0},{.09f,.09f,696},steel);
        railbed.box({s*2.46f,-2.36f,0},{.27f,.26f,696},0x8b4633);
        railbed.box({s*2.46f,-2.71f,0},{.24f,.22f,696},0xb26b37);
    }
    for(float z=-482;z<208;z+=.85f)
        g.box({-5,12.61f,z},{3.61f,.21f,.34f},steel);
    for(float z=-482;z<208;z+=3){
        for(float s:{-1.f,1.f}){
            g.box({-5+s*3.26f,13.76f,z},{.08f,1.09f,.081f},rail);
            g.box({-5+s*3.39f,13.21f,z},{.112f,.124f,.56f},ice,Neon,1.25f);
            g.box({-5+s*2.46f,10.53f,z},{.42f,.79f,.13f},steel);
        }
    }
    for(float z=-464;z<210;z+=24){
        g.box({-10.5f,4.51f,z},{1.59f,9,2.47f},steel,Concrete);
        g.box({-10.5f,1.43f,z},{1.74f,2.88f,2.63f},0xb3622a);
        g.box({-7.69f,9.4f,z},{7.94f,1.32f,2.17f},steel,Concrete);
        g.beam({-10.5f,5,z},{-5.5f,9,z},1.17f,1.58f,steel,Concrete);
        g.box({-8.47f,15.14f,z},{.25f,10.46f,.28f},rail);
        g.beam({-8.47f,18.23f,z},{-7.42f,20.18f,z},.18f,.18f,steel);
        g.box({-6.5f,20.22f,z},{4.4f,.18f,.19f},rail);
        g.box({-5,19.7f,z},{.32f,.82f,.32f},coal,Grille);
        g.box({-8.47f,20.59f,z},{.18f,.43f,.18f},red,Neon,4.5f);
        g.box({-8.3f,17.71f,z},{.46f,1.79f,.36f},ice,Neon,2);
        wire(g,V{-5,19.28f,z},V{-5,19.28f,z+24},.43f,.061f,ink,8);
        wire(g,V{-8.47f,19.28f,z},V{-8.47f,19.28f,z+24},.65f,.098f,ink,8);
        if(z>-192) g.glow({-8,17,z},10,cyan,2.8f);
    }
    for(float z:{-316.f,-181.f}){
        g.box({0,23,z},{52,4.5f,6},coal);
        g.box({0,23,z+3.2f},{48,2.45f,.44f},0x41868b,Glass,1.5f);
        g.box({0,21.05f,z+3.26f},{49,.14f,.32f},amber,Neon,3.5f);
        for(float x=-24;x<24;x+=4)
            g.beam({x,21,z+3.56f},{x+4,25,z+3.56f},.28f,.28f,steel);
    }
}

void industrial(City& g){
    highway(g,V{0,16,58},pi*.5f,1440,true,gold);
    for(float y:{6.f,8.5f,11.f}){
        g.box({0,y,8},{1350,1.71f,1.71f},y>8?steel:0xa25028,Trim);
        for(float x=-520;x<520;x+=9)
            g.box({x,y,8},{.42f,1.97f,1.97f},coal);
    }
    for(float x=-516;x<516;x+=18){
        g.box({x,6,8},{.81f,12.7f,2.92f},steel,Concrete);
        g.box({x,12.51f,8},{1.52f,.19f,3.74f},rail);
        g.box({x,12.92f,8},{.19f,.57f,.19f},amber,Neon,2.84f);
    }
    // Tapered steel lattice pylons with cross arms, insulators and hanging conductors.
    constexpr float pitch=115;
    for(float x=-509;x<540;x+=pitch){
        auto node=[x](float s,float t,float h){
            float w=fmaxf(.67f,6.64f-.127f*h);
            return V{x+s*w,h,24+t*w*.76f};
        };
        for(float y=0;y<58;y+=4.5f){
            float h=y+4.5f;
            for(float s:{-1.f,1.f}) for(float t:{-1.f,1.f}){
                V a=node(s,t,y),b=node(s,t,h);
                g.beam(a,b,.32f,.32f,steel);
                g.beam(a,node(-s,t,h),.15f,.15f,steel);
                g.beam(a,node(s,-t,h),.15f,.15f,steel);
                if(t>0) g.beam(a,node(s,-t,y),.18f,.18f,steel);
                if(s>0) g.beam(a,node(-s,t,y),.18f,.18f,steel);
                if(y==0) g.box(a,{2.15f,3.4f,2.1f},steel,Concrete);
            }
        }
        for(float y:{34.f,43.f,52.f}){
            float L=y==43?13:10;
            for(float s:{-1.f,1.f}){
                V a{x,y,24+s*L};
                g.beam(node(1,s,y),a,.28f,.28f,steel);
                g.beam(node(-1,s,y),a,.28f,.28f,steel);
                g.beam(node(1,s,y+3),a,.19f,.19f,steel);
                g.beam(node(-1,s,y+3),a,.19f,.19f,steel);
                g.box(a-V{0,1.53f,0},{.28f,3.06f,.28f},ink);
                for(int i=0;i<9;i++)
                    g.box(a-V{0,.34f+i*.285f,0},{.61f,.15f,.61f},0x537875,Trim);
                a.y-=3;
                wire(g,a,a+V{pitch,0,0},7.88f,.112f,ink,24);
                for(float t:{.42f,.58f})
                    g.box(a+V{pitch*t,-7.88f*4*t*(1-t),0},{.69f,.69f,.69f},0xb54521);
            }
        }
        g.box({x,59,24},{.72f,1,.72f},red,Neon,5);
        wire(g,V{x,58,24},V{x+pitch,58,24},5.61f,.077f,ink,24);
    }
}

void plaza(City& g){
    // A pair of counterrotating traffic rings above the streets.
    constexpr int n=144;
    for(float r:{127.f,146.f}){
        float y=r>140?11:21;
        for(int k=0;k<n;k++){
            float a=2*pi*k/n,len=2*r*tanf(pi/n);
            Frame arc(g,V{r*cosf(a),y,r*sinf(a)},-a);
            arc.box({0,-1.01f,0},{11.6f,1.59f,len*1.08f},steel,Concrete);
            arc.box({0,-.12f,0},{10.88f,.24f,len*1.045f},coal,Road);
            arc.box({0,.035f,0},{.14f,.06f,len*.53f},paint);
            for(float s:{-1.f,1.f}){
                float span=len*(1+s*5.55f/r);
                arc.box({s*5.55f,.26f,0},{.56f,.94f,span*1.015f},rail);
                arc.box({s*5.55f,.79f,0},{.23f,.16f,span*1.015f},r>140?gold:cyan,Neon,3);
            }
            if(k%4==0){
                arc.box({0,-y*.5f,0},{3.2f,y-1,2.7f},steel,Concrete);
                arc.box({0,-2.21f,0},{8.51f,1.31f,3.54f},steel);
                arc.box({4.89f,3,0},{.16f,6,.17f},rail);
                arc.box({4.37f,6.1f,0},{1.24f,.26f,.44f},white,Neon,5.3f);
            }
        }
    }
    highway(g,V{0,18,193},pi*.5f,1200,true,amber);
}

void ringTraffic(City& g,float seconds){
    Rand r(684);
    for(float radius:{127.f,146.f}) for(float lane:{-2.34f,2.34f}){
        float d=radius+lane,s=radius>140?1:-1;
        for(int i=0;i<35;i++){
            float a=2*pi*(i+r.f(.17f,.83f))/35+s*seconds*(23+lane)/d;
            car(Frame(g,V{cosf(a)*d,radius>140?11.f:21.f,sinf(a)*d},-a+(s<0?pi:0)),r.i(0,23));
        }
    }
}

constexpr Color tubes[]={0xff3538,0xff8535,0x29cfff,0xee2768,0xbd58ff,0x2dffdf,0xfaa24d,0x96d4ff};
constexpr Color tiles[]={0x97332d,0x205253,0x262f42,0x592039,0x52255e,0x3c2527,0x873230,0x3a4953};

// Overlapping rotated boxes make softly polygonal lamps, stools, and hardware.
void roundPart(City& g,V p,float diameter,float height,Color c,Mat m=Metal,float power=1){
    for(int i=0;i<4;i++) g.box(p,{diameter,height,diameter*.4142f},c,m,power,0,i*pi*.25f);
}

void lantern(City& g,V p,float size,Color tint){
    roundPart(g,p,size,.94f*size,tint,Neon,1.82f);
    for(float s:{-1.f,1.f}){
        roundPart(g,p+V{0,s*.52f*size,0},size*.79f,.17f*size,tint,Neon,1.57f);
        roundPart(g,p+V{0,s*.66f*size,0},size*.58f,.13f*size,ink);
        roundPart(g,p+V{0,s*.328f*size,0},size*1.015f,.017f*size,0x792524);
    }
    g.box(p-V{0,.88f*size,0},{.081f*size,.32f*size,.081f*size},0xad3f23);
}

void vending(const Frame& f,Rand& r,Color accent){
    f.box({0,1.045f,0},{1.23f,2.09f,.81f},accent);
    f.box({0,1.54f,.411f},{1.115f,.901f,.053f},ink);
    f.box({0,1.54f,.45f},{1.025f,.871f,.041f},ice,Neon,.75f);
    for(int row=0;row<3;row++){
        float y=1.118f+.287f*row;
        f.box({0,y,.505f},{1.1f,.061f,.112f},steel,Trim);
        f.box({0,y+.045f,.571f},{1.1f,.024f,.021f},white,Neon,1.58f);
        for(int i=-4;i<=4;i++){
            float x=i*.109f;
            float h=r.f(.125f,.184f);
            f.box({x,y+.05f+h*.5f,.528f},{.082f,h,.093f},tubes[r.i(0,7)],Neon,.53f);
            f.box({x,y+.061f+h,.529f},{.048f,.014f,.05f},ink);
            f.box({x,y+.1f,.578f},{.062f,.035f,.008f},white);
            f.box({x,y,.565f},{.057f,.021f,.014f},r.chance(.2f)?rose:cyan,Neon,2.1f);
        }
    }
    f.box({.39f,.875f,.438f},{.27f,.296f,.12f},coal);
    f.box({.4f,.96f,.499f},{.147f,.061f,.031f},0x45ffcc,Neon,2);
    f.box({.396f,.82f,.507f},{.181f,.026f,.018f},ink);
    f.box({-.19f,.715f,.411f},{.713f,.331f,.026f},white,Screen,1.41f,r.i(8,15));
    f.box({0,.288f,.438f},{.944f,.244f,.107f},rail);
    f.box({0,.291f,.5f},{.831f,.189f,.086f},ink,Grille);
    f.box({0,.38f,.551f},{.805f,.02f,.025f},white,Neon,1.68f);
}

void counter(const Frame& f,Rand& r,float w,Color tint){
    f.box({0,.48f,.54f},{w-.41f,.96f,.92f},0x4e302a);
    f.box({0,1.01f,.71f},{w-.23f,.11f,1.45f},0x8a5637);
    f.box({0,.96f,1.388f},{w-.41f,.061f,.045f},tint,Neon,1.94f);
    f.box({0,1.76f,-.42f},{w-.28f,2.33f,.061f},0x30242a);
    for(float y:{1.35f,1.76f,2.17f}){
        f.box({0,y,-.177f},{w-.55f,.07f,.27f},0x7e4f3a);
        f.box({0,y-.06f,-.084f},{w-.58f,.047f,.041f},amber,Neon,2.27f);
        for(float x=.61f-w*.5f;x<w*.5f-.45f;x+=r.f(.115f,.49f)){
            float h=r.f(.161f,.269f);
            f.box({x,y+.043f+h*.5f,-.16f},{.108f,h,.098f},r.chance(.67f)?0x865029:0x254e48);
            f.box({x,y+.058f+h,-.16f},{.053f,.09f,.054f},steel);
            f.box({x,y+.141f,-.104f},{.097f,.063f,.021f},white,Neon,.35f);
        }
    }
    for(float x=.6f-w*.5f;x<w*.5f-.42f;x+=.93f){
        V stool=f.at({x,0,1.7f});
        roundPart(f.g,stool+V{0,.75f,0},.391f,.113f,0x772b32);
        roundPart(f.g,stool+V{0,.043f,0},.36f,.069f,steel,Trim);
        roundPart(f.g,stool+V{0,.375f,0},.081f,.72f,rail,Trim);
        f.box({x,.265f,1.7f},{.12f,.041f,.461f},rail,Trim);
        f.box({x,1.07f,1.09f},{.61f,.016f,.32f},coal);
        roundPart(f.g,f.at({x-.18f,1.138f,1.12f}),.21f,.123f,paint);
        roundPart(f.g,f.at({x+.184f,1.146f,1.035f}),.086f,.18f,rail,Trim);
        f.box({x+.132f,1.091f,1.209f},{.22f,.016f,.032f},0xac7745);
    }
}

void canopy(const Frame& f,float w,float depth,Color fabric,Color light,bool detailed){
    constexpr float slope=.26f;
    V span=f.z*depth-V{0,depth*slope,0};
    V normal=simd_normalize(V{0,1,0}+f.z*slope);
    V end=f.at({0,3.42f-depth*slope,depth});
    f.g.axes(end-span*.5f,f.x*(w*.5f),normal*.045f,span*.5f,fabric,Solid);
    f.g.axes(end-V{0,.125f,0},f.x*w*.5f,V{0,.15f,0},f.z*.04f,fabric,Solid);
    f.g.axes(end-V{0,.271f,0},f.x*w*.5f,V{0,.024f,0},f.z*.05f,light,Neon,1.4f);
    f.box({0,2.81f,depth*.48f},{w*.72f,.071f,.086f},white,Neon,2.7f);
    if(!detailed) return;
    for(float x=.093f-w*.5f;x<w*.5f;x+=.77f){
        f.g.axes(end-span*.5f+f.x*x+normal*.054f,f.x*.028f,normal*.025f,span*.5f,rail,Trim);
        f.g.axes(end+f.x*x-V{0,.116f,0},f.x*.024f,V{0,.138f,0},f.z*.047f,paint,Solid);
    }
    for(float s:{-1.f,1.f}){
        float x=(w*.5f-.191f)*s;
        f.beam({x,2.11f,0},{x,3.38f-depth*slope,depth-.08f},.066f,.067f,rail);
        f.beam({x,3.77f,0},{x,3.51f-depth*slope,depth},.019f,.018f,ink);
    }
}

// Small, unlit details behind the light boxes break up the shopfront rhythm.
void services(const Frame& f,float w,float depth,Color wall,int serial){
    float left=-w*.5f+.31f;
    Rand r(4175+serial);
    if(serial%4==1){
        f.box({0,2.54f,depth-.54f},{w,.041f,.04f},rail,Trim);
        float pitch=(w-.73f)/9;
        for(int i=-4;i<=4;i++){
            if(i==0) continue;
            float h=r.f(.37f,.52f), x=i*pitch;
            f.box({x,2.54f-h*.5f,depth-.54f},{pitch-.034f,h,.018f},wall,Solid);
            for(float shift:{-.35f,.35f})
                f.box({x+pitch*shift,2.54f-h*.5f,depth-.514f},{.028f,h,.024f},wall,Solid);
            f.box({x,2.57f-h,depth-.517f},{pitch-.047f,.026f,.016f},paint,Solid);
            for(int k=0;k<3;k++)
                f.box({x-.09f,2.43f-.064f*k,depth-.526f},{r.f(.09f,.21f),.035f,.013f},paint,Solid);
        }
    }else if(serial%3==0){
        for(int i=0;i<2;i++){
            float x=left+.36f+i*.61f;
            f.box({x,.451f,1.51f},{.527f,.852f,.51f},steel);
            f.box({x,.83f,1.51f},{.558f,.163f,.536f},coal);
            f.box({x,.76f,1.78f},{.424f,.21f,.04f},ink);
            f.box({x,.5f,1.784f},{.24f,.082f,.047f},i?ice:amber,Neon,.51f);
            f.box({x,.18f,1.77f},{.411f,.178f,.034f},coal,Grille);
        }
    }
    float h=r.f(5.39f,5.59f);
    for(int i=0;i<3;i++){
        V a=f.at({left,h,.81f+i*.064f});
        V b=f.at({-left,h+.23f,.83f+i*.071f});
        wire(f.g,a,b,r.f(.19f,.37f),.038f,ink,9);
    }
    if(serial%3==1) return;
    // Narrow steel service balcony with backlit rails.
    f.box({0,5.79f,.96f},{w-.128f,.145f,1.391f},coal,Grille);
    for(float y:{6.11f,6.53f,6.85f})
        f.box({0,y,1.61f},{w-.122f,.042f,.044f},steel,Trim);
    for(float x=left;x<-left;x+=.63f){
        f.box({x,6.32f,1.61f},{.043f,1.13f,.043f},rail);
        f.beam({x,5.39f,.39f},{x,5.75f,1.58f},.072f,.064f,steel);
    }
    for(int i=0;i<4;i++){
        float y=5.97f+.211f*i;
        f.box({-.47f,y,1.01f},{1.81f,.179f,.177f},i%2?rail:wall,Trim);
        f.beam({.34f,y,1.01f},{.76f,y,.47f},.171f,.17f,wall);
    }
}

void shop(City& g,Rand& r,float side,float z,float w,int serial){
    float x=side*r.f(7.38f,8.1f);
    bool detail=z>-72 && z<55;
    int type=r.i(0,7);
    Color accent=tubes[type], wall=tiles[type];
    float half=w*.5f;
    float depth=r.f(1.38f,2.11f);
    Frame f(g,V{x,.18f,z},-side*pi*.5f);
    // Recessed storefront, shop sign, weathered upper-floor service strip.
    f.box({0,4,-2.16f},{w,8.28f,3.26f},wall,Concrete);
    f.box({0,5.93f,-.23f},{w,4.36f,1.08f},steel);
    f.box({0,5.62f,.38f},{w-.25f,.193f,.47f},coal);
    f.box({0,7.94f,.39f},{w,.21f,.91f},rail);
    f.box({0,6.65f,.35f},{w-.59f,1.61f,.081f},ink,BlackGlass);
    for(float dx=-half+.51f;dx<half-.25f;dx+=1.03f){
        f.box({dx,6.66f,.42f},{.83f,1.4f,.042f},r.chance(.58f)?0xffb253:0x5c9dd9,Neon,r.chance(.52f)?.86f:.06f);
        f.box({dx,6.78f,.471f},{.85f,.074f,.072f},coal);
    }
    f.box({0,4.32f,.58f},{w-.4f,1.78f,.61f},ink);
    f.box({0,4.32f,.92f},{std::min(w-.68f,5.57f),1.6f,.094f},white,Screen,1.16f,8+((3*serial+(side>0?2:0))%8));
    f.box({0,5.18f,.92f},{w-.4f,.064f,.096f},accent,Neon,2);
    for(float s:{-1.f,1.f}){
        float dx=s*(half-.18f);
        f.box({dx,1.74f,0},{.35f,3.52f,.76f},wall);
        f.box({dx,1.75f,.41f},{.075f,3.36f,.086f},accent,Neon,1.34f);
    }
    int mode=serial%4;
    if(mode==1 && detail){
        counter(f,r,w,amber);
    }else{
        f.box({0,1.57f,-.29f},{w-.48f,3.19f,.41f},ink);
        for(float dx=-half+.86f;dx<half-.39f;dx+=1.07f){
            f.box({dx,1.64f,-.05f},{.97f,2.41f,.106f},mode==0?coal:0xffd279,mode==0?Grille:Neon,r.f(.28f,.81f));
            f.box({dx,1.17f,.055f},{1.04f,.11f,.081f},coal);
            f.box({dx,2.41f,.055f},{1.04f,.087f,.081f},coal);
            if(detail && mode!=0) for(int k=-2;k<=2;k++)
                f.box({dx+k*.151f,1.62f,.03f},{.027f,2.58f,.04f},wall);
        }
        if(detail && mode==0){
            vending(Frame(g,f.at({-.81f,0,.56f}),f.yaw),r,wall);
            vending(Frame(g,f.at({.55f,0,.56f}),f.yaw),r,0x724347);
        }
    }
    canopy(f,w-.163f,depth,wall,accent,detail);
    if(detail){
        services(f,w,depth,wall,serial);
        for(float dx=-half+.55f;dx<half-.2f;dx+=mode==1?.75f:1.58f){
            float size=r.f(.26f,.44f);
            f.box({dx,2.65f,depth-.26f},{.018f,.34f,.02f},coal);
            lantern(g,f.at({dx,2.4f,depth-.26f}),size,mode==1?0xff6524:accent);
        }
        float px=half-.07f;
        for(float shift:{0.f,.14f,.26f}){
            f.box({px-shift,5.92f,.63f},{.092f,4.36f,.091f},shift==0?0x8c512f:rail,Trim);
            for(float h:{4.22f,6.07f,7.41f})
                f.box({px-shift,h,.63f},{.129f,.053f,.132f},coal);
        }
        f.box({-half+.87f,6.82f,.71f},{1.14f,.79f,.54f},0x8a8c7f);
        f.box({-half+.87f,6.82f,.994f},{.99f,.62f,.05f},coal,Grille);
        f.box({-half+.87f,6.85f,1.037f},{.065f,.68f,.04f},rail);
        f.box({-half+.86f,6.3f,.69f},{1.39f,.11f,.81f},rail,Trim);
        f.beam({-half+1.44f,6.92f,.83f},{-half+1.91f,7.28f,.83f},.061f,.062f,coal);
        for(int n=0;n<r.i(1,4);n++){
            float h=.23f+n*.391f;
            f.box({half-.59f,h,1.35f},{.58f,.38f,.68f},n%2?steel:wall,Grille);
            f.box({half-.59f,h+.163f,1.35f},{.602f,.061f,.706f},rail);
        }
    }
    // Independent suspended blade sign, perpendicular to the storefront.
    if(serial%5!=3){
        float height=r.f(3.62f,6.54f), width=height*.25f;
        float xSign=side*r.f(4.31f,5.83f), y=r.f(3.16f,4.56f)+height*.5f;
        float zSign=z+half-.69f;
        float tilt=-side*r.f(0,.45f);
        Frame blade(g,V{xSign,y,zSign},tilt);
        for(float k:{-1.f,1.f}){
            V anchor={x,y+k*height*.32f,zSign};
            g.beam(anchor,blade.at({0,k*height*.32f,0}),.138f,.14f,steel);
            if(detail) g.beam(anchor+V{0,.65f,0},blade.at({0,k*height*.32f,0}),.073f,.07f,coal);
            blade.box({k*(width*.5f+.09f),0,.18f},{.046f,height+.18f,.055f},accent,Neon,1.95f);
        }
        blade.box({0,0,0},{width+.19f,height+.27f,.354f},ink);
        int legend=16+((serial*5+(side>0?6:0))%8);
        blade.box({0,0,.2f},{width,height,.064f},white,Screen,r.f(1.09f,1.58f),legend);
        blade.box({0,-height*.5f-.089f,.206f},{width+.15f,.05f,.078f},accent,Neon,1.9f);
    }
    if(z>-72 && z<50){
        g.glow({side*4.06f,3.21f,z},8.81f,mode==1?amber:accent,3.44f);
    }
}

// The umbrella canopy consists of short sloping sectors with a contrasting underside.
void umbrella(City& g,V top,float radius,Color fabric,Color edging,float tilt){
    constexpr int count=16;
    V up={sinf(tilt),cosf(tilt),0}, axis={up.y,-up.x,0};
    for(int i=0;i<count;i++){
        float a=2*pi*i/count;
        V out=axis*cosf(a)+V{0,0,sinf(a)};
        V across=simd_cross(up,out);
        V prev=top;
        for(int j=1;j<=4;j++){
            float r=j*.25f;
            V next=top+radius*(out*r-up*(.13f*r+.34f*r*r));
            V d=(next-prev)*.5f;
            V normal=simd_normalize(simd_cross(across,d));
            float w=r*radius*tanf(pi/count)*1.02f;
            g.axes((next+prev)*.5f,across*w,d,normal*.011f,fabric,Solid);
            if(j==4){
                g.axes(next,across*w,up*.017f,out*.012f,edging,Neon,.8f);
                if(i%2==0) g.beam(top-.16f*up,next-.02f*up,.014f,.018f,ink);
            }
            prev=next;
        }
    }
    roundPart(g,top,.067f,.12f,ink);
}

void pedestrian(City& g,V p,float yaw,float phase,int palette){
    Frame f(g,p,yaw);
    float swing=sinf(phase),lift=.038f*fabsf(cosf(phase));
    float y=.94f+lift;
    Color cloth=tiles[palette], accent=tubes[palette];
    for(float s:{-1.f,1.f}){
        float step=s*cosf(phase)>0?s*swing:2*asinf(s*swing)/pi;
        V hip{.12f*s,y,-.02f}, ankle{.13f*s,.117f+.15f*fmaxf(s*cosf(phase),0),step*.312f};
        V knee=(hip+ankle)*.5f+V{0,0,.11f-.12f*step*step};
        f.beam(hip,knee,.172f,.173f,coal,Solid);
        f.beam(knee,ankle,.137f,.146f,ink,Solid);
        f.box(ankle+V{0,-.033f,.058f},{.151f,.152f,.286f},ink,Solid);
        f.box(ankle+V{0,-.096f,.058f},{.152f,.031f,.287f},rail,Solid);
        V shoulder{s*.203f,y+.419f,0}, elbow{.273f*s,y+.165f,-.13f*step};
        V hand=s>0?V{.199f,y+.279f,.221f}:V{-.262f,y-.095f,-.18f*step};
        f.beam(shoulder,elbow,.134f,.162f,cloth,Solid);
        f.beam(elbow,hand,.129f,.123f,cloth,Solid);
        f.box(hand,{.091f,.11f,.094f},ink,Solid);
    }
    roundPart(g,f.at({0,y+.193f,0}),.421f,.516f,cloth,Solid);
    roundPart(g,f.at({0,y+.394f,0}),.46f,.144f,cloth,Solid);
    roundPart(g,f.at({0,y+.486f,0}),.34f,.11f,ink,Solid);
    roundPart(g,f.at({0,y+.603f,0}),.251f,.24f,ink,Solid);
    roundPart(g,f.at({0,y+.728f,0}),.204f,.081f,ink,Solid);
    f.box({0,y+.264f,-.25f},{.312f,.396f,.137f},coal,Solid);
    f.box({0,y+.31f,-.326f},{.231f,.019f,.015f},accent,Neon,1.32f);
    V top=f.at({.118f,y+1.094f,.18f});
    g.beam(top,f.at({.2f,y+.19f,.22f}),.021f,.021f,rail,Trim);
    umbrella(g,top,.732f,cloth,accent,.105f);
}

void streetWalkers(City& g,float sec){
    pedestrian(g,V{-3.63f,.02f,26-1.16f*sec},pi,sec*5.9f,3);
    pedestrian(g,V{3.58f,.02f,3+1.22f*sec},0,sec*6.3f+3,1);
    pedestrian(g,V{-3.48f,.02f,-23+1.08f*sec},0,sec*5.7f,2);
    pedestrian(g,V{3.7f,.02f,-14-1.33f*sec},pi,sec*6.64f,6);
    for(int i=0;i<6;i++){
        float direction=i%2==0?1.f:-1.f;
        pedestrian(g,V{direction*(1.11f+.19f*i),.02f,-35-7.2f*i+direction*1.21f*sec},direction>0?0:pi,sec*6.1f+i,(i+3)%8);
    }
}

void crosswalk(City& g,float z){
    for(int j=-5;j<=5;j++)
        g.box({j*.689f,.018f,z},{.376f,.024f,2.61f},0x858080,Solid);
    for(float s:{-1.f,1.f}){
        g.box({s*1.83f,.018f,z+2.05f*s},{3.29f,.022f,.193f},paint,Solid);
        V pole{s*4.59f,.18f,z+2.83f*s};
        roundPart(g,pole+V{0,2.57f,0},.139f,5.14f,rail);
        roundPart(g,pole+V{0,.56f,0},.258f,1.1f,0xc48633);
        for(float h:{.27f,.53f,.8f}) roundPart(g,pole+V{0,h,0},.273f,.145f,coal);
        g.box(pole+V{-s*1.04f,4.94f,0},{2.41f,.091f,.11f},steel);
        V signal=pole+V{-s*2.04f,4.77f,0};
        g.box(signal,{1.19f,.48f,.318f},coal);
        for(int j=-1;j<=1;j++){
            g.box(signal+V{j*.367f,0,.172f},{.245f,.248f,.041f},j==1?red:ink,j==1?Neon:Solid,4);
            g.box(signal+V{j*.367f,.145f,.228f},{.312f,.023f,.176f},ink);
        }
        g.box(pole+V{0,2.53f,.143f},{.401f,.821f,.231f},ink);
        g.box(pole+V{0,2.69f,.27f},{.276f,.222f,.043f},0x40ff9d,Neon,2.5f);
        g.box(pole+V{0,2.31f,.27f},{.276f,.222f,.043f},coal,Grille);
    }
}

void alleyGate(City& g,float z){
    for(float s:{-1.f,1.f}){
        g.box({s*4.92f,3.95f,z},{.58f,7.91f,.69f},0x66242d);
        g.box({s*4.92f,.57f,z},{.89f,1.17f,.94f},coal);
        g.box({s*4.92f,4.43f,z+.36f},{.118f,6.2f,.141f},rose,Neon,2.5f);
        g.beam({s*4.86f,5.01f,z},{s*2.29f,7.23f,z},.29f,.48f,0x85322b);
        g.box({s*4.92f,7.65f,z},{1.46f,.49f,1.21f},steel);
        g.beam({s*4.79f,8.21f,z},{s*6.48f,8.58f,z},.43f,.98f,ink);
        g.beam({s*4.8f,8.42f,z+.47f},{s*6.56f,8.81f,z+.47f},.12f,.14f,cyan,Neon,3);
    }
    g.box({0,7.11f,z},{12.22f,.41f,.57f},0x742334);
    g.box({0,8.21f,z},{9.67f,.47f,1.02f},ink);
    g.box({0,8.43f,z+.47f},{9.68f,.11f,.13f},cyan,Neon,3);
    g.box({0,7.51f,z+.24f},{4.78f,1.92f,.88f},ink);
    g.box({0,7.51f,z+.73f},{4.53f,1.75f,.138f},white,Screen,1.51f,13);
    for(float s:{-1.f,1.f}) for(int i=0;i<4;i++){
        V p{s*(.63f+.85f*i),5.79f,z};
        g.box(p+V{0,.84f,0},{.044f,.89f,.046f},coal);
        lantern(g,p,.548f,0xff4123);
    }
}

void japanTown(City& g){
    Rand r(3713);
    for(float s:{-1.f,1.f}){
        float z=56.3f+r.f(0,3.8f);
        for(int i=0;z>-455;i++){
            float w=r.f(5.38f,8.8f);
            shop(g,r,s,z-.5f*w,w,i+(s>0?1:3));
            z-=w;
        }
        // Recess the curb around the bays, so parked cars sit on the street.
        float edge=-460;
        auto sidewalk=[&](float end,float inset){
            float mid=(edge+end)*.5f, length=end-edge;
            g.box({s*(7.24f+inset*.5f),.077f,mid},{5.91f-inset,.153f,length},steel,Concrete);
            g.box({s*(4.29f+inset),.092f,mid},{.238f,.184f,length},rail,Concrete);
            g.box({s*(4.12f+inset),.02f,mid},{.109f,.029f,length},coal,Grille);
            edge=end;
        };
        auto bay=[&](float center){
            sidewalk(center-2.99f,0);
            sidewalk(center+2.99f,1.25f);
            for(float k:{-1.f,1.f})
                g.box({s*4.24f,.02f,center+k*2.86f},{2.02f,.025f,.092f},paint);
        };
        for(float t:{-175.f,-101.f,-75.f,-49.f}) bay(s<0?t:t-9);
        if(s<0)bay(-3.08f);
        sidewalk(62,0);
        auto insideBay=[&](float t){
            if(s<0 && fabsf(t+3.08f)<3.71f) return true;
            for(float z:{-101.f,-75.f,-49.f}) if(fabsf(t-(s<0?z:z-9))<3.71f) return true;
            return false;
        };
        g.box({s*3.21f,.019f,-199},{.092f,.026f,522},0xbd8827,Solid);
        for(float t=-89;t<53;t+=1.34f){
            if(insideBay(t)) continue;
            g.box({s*5.43f,.16f,t},{2.11f,.022f,.032f},coal,Solid);
            g.box({s*4.789f,.165f,t},{.307f,.014f,1.306f},0x9e672a,Solid);
            for(int k=-2;k<=2;k++)
                g.box({s*4.789f+k*.064f,.18f,t},{.026f,.019f,1.204f},0xbb8232,Solid);
        }
        for(float t=-119;t<53;t+=5.39f){
            if(insideBay(t)) continue;
            g.box({s*4.292f,.182f,t},{.229f,.036f,1.56f},0xab6025,Solid);
            g.box({s*3.919f,.026f,t},{.34f,.031f,.61f},rail,Trim);
            for(int k=-4;k<=4;k++)
                g.box({s*3.919f,.046f,t+k*.06f},{.29f,.015f,.029f},ink,Solid);
            if(fabsf(t-21)<4 || fabsf(t+19)<4) continue;
            V base={s*4.378f,.181f,t};
            roundPart(g,base+V{0,.371f,0},.139f,.773f,rail,Trim);
            roundPart(g,base+V{0,.665f,0},.146f,.095f,amber,Neon,1.1f);
            roundPart(g,base+V{0,.043f,0},.23f,.11f,coal);
        }
        for(float t=-293;t<55;t+=14){
            g.box({s*6.91f,8.52f,t},{.174f,6.88f,.17f},coal);
            g.box({s*6.91f,11.81f,t},{1.61f,.14f,.11f},steel);
            for(float k:{-.65f,0.f,.65f}){
                V a={s*6.91f+k,11.88f,t};
                wire(g,a,a+V{0,0,14},r.f(.83f,1.67f),.042f,ink,8);
            }
        }
    }
    for(float z=-178;z<54;z+=r.f(11.31f,21.37f)){
        V a={-7.48f,r.f(8.38f,13.86f),z},b={7.48f,r.f(8.4f,13.23f),z+r.f(-4,4)};
        for(int i=0;i<r.i(3,6);i++){
            wire(g,a,b,r.f(.81f,2.26f),r.f(.026f,.082f),ink);
            a.z+=r.f(.07f,.4f); b.z+=r.f(.05f,.32f);
        }
    }
    for(float z:{-52.f,1.f,34.f}){
        V a={-7.72f,7.76f,z},b={7.72f,7.29f,z+2.82f};
        wire(g,a,b,1.7f,.031f,ink,32);
        for(int i=5;i<=15;i++){
            float t=i*.05f;
            V hook=a+(b-a)*t-V{0,4*1.7f*t*(1-t),0};
            g.box(hook-V{0,.112f,0},{.017f,.31f,.016f},ink);
            lantern(g,hook-V{0,.46f,0},.413f,i%4?0xff3c21:0xffcc59);
        }
        g.glow({0,5.23f,z+1.42f},7.83f,0xff4823,2.52f);
    }
    for(float z=-185;z<50;z+=5.41f)
        if(fabsf(z-21)>4 && fabsf(z+19)>4)
            g.box({0,.018f,z},{.117f,.024f,2.51f},0x9e9b93,Solid);
    crosswalk(g,21); crosswalk(g,-19);
    alleyGate(g,-31); alleyGate(g,-109);
    for(float z:{-12.f,28.f}){
        V cover={z<0?-1.12f:1.42f,.031f,z};
        roundPart(g,cover,.753f,.034f,coal);
        roundPart(g,cover+V{0,.023f,0},.683f,.026f,steel,Grille);
    }
    for(float z:{-49.f,-75.f,-101.f,-175.f}){
        car(Frame(g,V{-4.14f,.025f,z},pi),r.i(0,10),true);
        car(Frame(g,V{4.14f,.025f,z-9}),r.i(0,10),true);
    }
    car(Frame(g,V{-4.14f,.025f,-3.08f},pi),5,true);
    g.glow({-4.14f,.86f,-.41f},4.75f,red,2.1f);
}

} // namespace

void transit(City& g,int shot){
    switch(shot){
        case 0: bridge(g); break;
        case 1: watson(g); break;
        case 2: japanTown(g); break;
        case 3: industrial(g); break;
        case 5: plaza(g); break;
    }
}

void traffic(City& g,int shot,float seconds){
    switch(shot){
        case 0: laneTraffic(g,V{0,22,145},pi*.5f,1584,seconds,64,840); break;
        case 1: laneTraffic(g,V{1,.012f,-138},0,696,seconds,34,853); train(g,seconds); break;
        case 2: streetWalkers(g,seconds); break;
        case 3: laneTraffic(g,V{0,16,58},pi*.5f,1440,seconds,57,860); break;
        case 5: laneTraffic(g,V{0,18,193},pi*.5f,1200,seconds,41,871); ringTraffic(g,seconds); break;
    }
}
