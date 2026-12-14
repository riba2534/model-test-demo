#include "city.hpp"
#include <algorithm>

namespace {
constexpr Color steel=0x485768, graphite=0x233044, alloy=0x81929c, soot=0x171f2b;
constexpr Color red=0xff2532, ice=0x5edfff, amber=0xff9536, pearl=0xd6faff;
constexpr Color aqua=0x3ffadc, coral=0xff526b, pink=0xff268a;
constexpr Color livery[]={0x516782,0x4c5565,0x898a88,0x38445b,0x616e79,0x435365,0x8c847a};
constexpr Color lamps[]={ice,pearl,amber,red,aqua,ice,pink,amber};

// Local building coordinates: doors, signs and structural details face +Z.
struct Site {
    City& scene;
    V origin;
    float angle;
    V side,face;
    Site(City& c,V p,float a=0):scene(c),origin(p),angle(a),
        side{cosf(a),0,-sinf(a)},face{sinf(a),0,cosf(a)} {}
    V world(V p) const {return origin+side*p.x+face*p.z+V{0,p.y,0};}
    Site at(V p,float a=0) const {return {scene,world(p),angle+a};}
    void b(V p,V size,Color col,Mat mat=Metal,float k=1,int id=0) const {
        scene.box(world(p),size,col,mat,k,id,angle);
    }
    void bar(V a,V b,float w,float d,Color col,Mat mat=Metal,float k=1) const {
        V delta=b-a;
        V x=simd_normalize(simd_cross(delta,fabsf(delta.z)<.98f*simd_length(delta)?V{0,0,1}:V{1,0,0}));
        V z=simd_normalize(simd_cross(x,delta));
        auto rotate=[&](V p){return side*p.x+face*p.z+V{0,p.y,0};};
        scene.axes(world((a+b)*.5f),rotate(x)*(.5f*w),rotate(delta)*.5f,rotate(z)*(.5f*d),col,mat,k);
    }
    void sign(V p,float w,float h,int id,float power=1.45f) const {
        float frame=std::min(w,h)*.065f;
        b(p,{w+frame*2,h+frame*2,frame},soot,Grille);
        b(p+V{0,0,frame*.52f},{w,h,.15f},0xffffff,Screen,power,id);
    }
    void aerial(V foot,float h,float r=.33f) const {
        b(foot+V{0,h*.5f,0},{r,h,r},alloy,Trim);
        b(foot+V{0,h*.23f,0},{r*2,h*.46f,r*2},steel);
        b(foot+V{0,h+.18f,0},{r*1.8f,.64f,r*1.8f},red,Neon,7);
    }
    void ring(float y,float r,float h,float d,int count,Color c,Mat m=Metal,float pow=1) const {
        for(int i=0;i<count;i++)
            at({0,y,0},2*pi*i/count).b({0,0,r},{(r+d*.5f)*2*tanf(pi/count),h,d},c,m,pow);
    }
};

void roofPlant(const Site& s,Rand& g,float w,float d,int n){
    for(int i=0;i<n;i++){
        float x=g.f(-w*.38f,w*.38f),z=g.f(-d*.38f,d*.38f);
        float h=g.f(.8f,4.2f),a=g.f(.06f,.17f)*w,b=g.f(.08f,.2f)*d;
        s.b({x,h*.5f,z},{a,h,b},livery[g.i(0,6)],Grille);
        if(i%3==0)s.b({x,h+.1f,z},{a+.25f,.2f,b+.25f},graphite);
        if(i%7==0)s.aerial({x,h,z},g.f(4,23),.21f);
    }
}

// Split blade: the same landmark seen across the water and again from above.
void landmark(const Site& s,Rand& g){
    s.b({0,35,0},{157,70,117},graphite,Glass,.6f);
    for(float y: {10.f,35.f,59.f,69.f}){
        s.b({0,y,0},{162,3,121},steel,Grille);
        s.b({0,y-1.6f,0},{162,.32f,121},red,Neon,3);
    }
    for(int k:{-1,1}){
        float h=k<0?406:366;
        Site tower=s.at({k*36.f,0,k*7.f});
        tower.b({0,h*.5f,0},{51,h,61},0x24374c,Glass,.92f);
        // Recessed shadow joints separate the backbone from the curtain wall.
        tower.b({k*25.f,h*.47f,-4},{11,h*.94f,49},soot,Grille);
        for(int side:{-1,1}){
            Site front=tower.at({0,0,side*30.5f},side==-1?pi:0);
            front.b({0,h-31,.45f},{49,53,1},graphite,BlackGlass);
            int outer=side*k;
            for(float x:{-24.f,-20.f,20.f,24.f}){
                front.b({x,h*.5f,1},{2.5f,h+1,3},steel,Trim);
                front.b({x,h*.56f,2.6f},{.32f,h*.82f,.5f},x*outer>0?red:pearl,Neon,2.8f);
            }
            for(int i=-8;i<=8;i++){
                front.b({2.1f*i,h*.5f,1.1f},{.23f,h-.5f,1.3f},soot,Trim);
            }
            for(float y=78;y<h-57;y+=30){
                front.b({0,y,.95f},{39,2.7f,1.7f},soot,Grille);
                front.b({0,y+1.17f,1.97f},{39,.45f,1.12f},steel,Trim);
                for(int j=0;j<12;j++){
                    float x=(j-5.5f)*3.13f;
                    front.b({x,y+2.15f,2.2f},{.21f,1.8f,.22f},alloy,Trim);
                }
                front.b({0,y+2.98f,2.21f},{38.5f,.15f,.2f},alloy,Trim);
                for(int i=0;i<7;i++){
                    float x=-16.5f+i*5.4f;
                    front.b({x,y-1,1.9f},{g.f(1,4.7f),.21f,.28f},g.chance(.17f)?red:pearl,Neon,1.65f);
                }
            }
            for(int i=0;i<6;i++){
                float y=h-48+i*2.4f;
                front.b({outer*(10-i*.9f),y,2},{12.f-i,1.1f,.45f},red,Neon,3.6f);
            }
            // Clipped crown and sloping shoulders.
            front.bar({-outer*23.f,h+1,0},{outer*23.f,h+14,0},4,7,alloy,Trim);
            front.bar({-outer*23.f,h+3.1f,3.3f},{outer*23.f,h+16.1f,3.3f},.55f,.6f,red,Neon,4.2f);
            for(int i=0;i<12;i++){
                float x=-22+i*4.f,a=1.5f+i*1.08f;
                front.b({outer*x,h+a*.5f,0},{3.9f,a,4},steel,Grille);
            }
            front.aerial({outer*22.f,h+12,1},13);
            // Gondola guide rails on the inside edge, behind the observation deck.
            Site rail=front.at({-outer*21.5f,0,3.48f});
            for(int r:{-1,1}){
                rail.b({r*1.52f,h*.54f,0},{.37f,h*.88f,.76f},graphite,Trim);
                for(float y=74;y<h-10;y+=5.6f){
                    rail.b({r*1.52f,y,.28f},{.68f,.62f,.52f},alloy,Trim);
                }
            }
            for(float y:{153.f+k*13,269.f-k*9}){
                rail.b({0,y,.54f},{3.4f,9.4f,2.1f},graphite,Grille);
                rail.b({0,y,1.42f},{3.1f,6.4f,.81f},alloy,Glass,1.35f);
                for(int r:{-1,1})rail.b({0,y+4*r,1.61f},{3.2f,.28f,.36f},red,Neon,3.2f);
            }
        }
        Site flank=tower.at({k*30.5f,0,-4},k*pi*.5f);
        for(int i=0;i<9;i++){
            float x=(i-4)*5.25f, cap=h*(.91f-.019f*abs(i-4));
            flank.b({x,cap*.5f,1},{4.8f,cap,3.5f},i%3==0?alloy:steel,i%3==0?Metal:Housing,.7f);
            flank.b({x,cap-5,3},{3.85f,3,.56f},red,Neon,2.7f);
        }
        for(int j=0;j<5;j++){
            float y=95.f+48*j;
            flank.bar({-22,y,4},{22,y+46,4},2.5f,3,graphite);
            flank.b({0,y,4},{47,3,3},soot);
            flank.b({0,y,5.6f},{41,.57f,.5f},red,Neon,2.7f);
        }
        // A counterweight slab projects over the lower plaza.
        float tip=k<0?286.f:231.f;
        Site fin=tower.at({k*36.f,0,27});
        fin.b({0,tip*.5f,0},{15,tip,32},steel,Glass);
        for(int i=-2;i<=2;i++){
            float x=i*3.f;
            fin.b({x,tip*.5f,16.1f},{.37f,tip,1.4f},alloy,Trim);
            fin.b({x,tip-9,17.f},{.68f,17,.76f},red,Neon,4.8f);
        }
        fin.bar({0,tip,10},{-k*18.f,tip+47,10},5,9,steel);
        fin.bar({0,tip,15},{-k*18.f,tip+47,15},.78f,.9f,red,Neon,3);
        roofPlant(tower.at({0,h,0}),g,44,49,45);
        tower.aerial({k*12.f,h,-7},38,.78f);
        tower.aerial({k*9.f,h,-11},29,.39f);
    }
    for(int j=0;j<3;j++){
        float y=j==2?325:110+j*86;
        float w=j==2?138:77;
        s.b({0,y,1},{w,16,85},graphite,Glass,1.5f);
        for(int k:{-1,1}){
            s.b({0,y+k*8.f,1},{w+2.5f,3,88},soot,Grille);
            s.b({0,y+k*6.4f,1},{w+2.6f,.48f,88.1f},red,Neon,3.8f);
        }
        for(int i=-4;i<=4;i++)s.bar({i*8.f-4,y-6,44},{i*8.f+4,y+6,44},1,1,steel);
        for(int k:{-1,1}){
            Site support=s.at({0,y,0},k<0?pi:0);
            for(int q:{-1,1}){
                support.bar({q*14.f,-36,32},{q*(w*.5f-3),-8,41},2.6f,3.6f,steel);
                support.bar({q*14.f,-36,34},{q*(w*.5f-3),-8,43},.45f,.68f,red,Neon,2.2f);
                support.b({q*14.f,-22,32},{1.8f,28,5},graphite,Trim);
                support.b({q*14.f,-35,34.2f},{2.4f,3,2.4f},steel,Grille);
                support.b({q*14.f,-35,35.5f},{.9f,1,.52f},amber,Neon,3.2f);
            }
            for(int i=-6;i<=6;i++){
                support.b({i*5.f,9.6f,43},{3.4f,.31f,.47f},i%3?pearl:red,Neon,2.1f);
                support.b({i*5.f,10.3f,42},{.24f,1.74f,.26f},steel,Trim);
            }
            support.b({0,11.1f,42},{60,.22f,.24f},steel,Trim);
        }
        if(j<2)roofPlant(s.at({0,70,50.f-j*100.f}),g,113,13,19);
    }
    // Three luminous, swept vanes on the dark panel above the observation bridge.
    for(int k:{-1,1}){
        Site logo=s.at({0,326,k*46.f},k<0?pi:0);
        logo.b({0,0,0},{64,32,4},soot,BlackGlass);
        for(int i=0;i<3;i++){
            float x=-19+i*13.f;
            logo.bar({x,-9,2.3f},{x+10,9,2.3f},4.3f,1,pearl,Neon,2.7f);
            logo.bar({x+10,9,2.3f},{x+18,9,2.3f},4.3f,1,red,Neon,4);
        }
    }
    Site deck=s.at({-40,0,83});
    deck.b({0,23,-13},{48,46,39},steel,Glass,1.3f);
    deck.ring(48,18,4,4,40,graphite);
    deck.ring(50,17,1,.6f,40,ice,Neon,3);
    deck.ring(47,8,5.8f,16,40,steel);
    for(int i:{-1,1})deck.b({i*4.1f,50.26f,0},{1.42f,.19f,13},pearl,Neon,.75f);
    deck.b({0,50.26f,0},{7,.19f,1.5f},pearl,Neon,.75f);
    deck.ring(50.23f,12,.16f,.57f,40,pearl,Neon,.85f);
}

// Faceted office cylinder with stacked circular maintenance decks, slanted
// sun baffles and an open crown.
void rotunda(const Site& s,float h,float r,Color light){
    constexpr int n=18;
    float pitch=r*2*tanf(pi/n);
    s.b({0,h*.51f,0},{r*1.25f,1.02f*h,r*1.25f},graphite,Grille);
    for(int i=0;i<n;i++){
        Site bay=s.at({0,0,0},i*2*pi/n);
        bay.b({0,h*.49f,r-1.5f},{pitch,h*.98f,3},0x3b5067,Glass,.85f);
        bay.b({pitch*.49f,h*.48f,r},{1.15f,h*.96f,1.4f},steel,Trim);
        float over=h*(.036f+.065f*(.5f+.5f*cosf(2*pi*i/n)));
        bay.b({0,h+over*.5f-4,r-1},{pitch-1.1f,over+10,2.5f},alloy,Grille);
        bay.b({0,h+over-1,r+.3f},{pitch-1.24f,1.42f,.55f},light,Neon,2.3f);
        if(i%3==0)bay.aerial({0,h+over,r-1},3.7f,.39f);
        for(int k=0;k<7;k++){
            float y=k*h*.137f;
            bay.bar({-pitch*.45f,y,r+1.4f},{pitch*.45f,y+h*.0685f,r+1.4f},1.3f,2,steel);
            bay.bar({pitch*.45f,y+h*.0685f,r+1.4f},{-pitch*.45f,y+h*.137f,r+1.4f},1.3f,2,steel);
        }
    }
    for(int k=1;k<8;k++){
        float y=k*h*.137f;
        s.ring(y,r+.2f,5.4f,6.7f,n,graphite,Grille);
        s.ring(y+2.58f,r+.2f,.88f,7.45f,n,alloy,Trim);
        s.ring(y-1.8f,r+3.58f,.73f,.65f,n,light,Neon,2.6f);
    }
    s.ring(h*.924f,r+1.6f,7.2f,3.4f,n,steel,Glass,1.35f);
    s.ring(h*.94f,r+3.31f,.77f,.36f,n,pearl,Neon,2.8f);
    s.aerial({0,h*1.02f,0},h*.22f,1.7f);
    s.aerial({-6,h*1.02f,3},h*.13f,.83f);
}

void wedge(const Site& s,float h,float w){
    // Receding fins form a deep sawtooth silhouette against the bay.
    s.b({0,h*.38f,0},{w*.89f,h*.76f,w*.81f},steel,Glass,.92f);
    for(int i=0;i<9;i++){
        float x=(i-4)*w/9;
        float height=h*(.68f+.04f*i);
        float d=w*(.96f-.039f*abs(i-4));
        s.b({x,height*.52f,0},{w*.106f,height*.96f,d},i%4?steel:graphite,Glass,.93f);
        s.b({x,height*.96f,0},{w*.11f,11,d+.5f},graphite,Grille);
        s.b({x,height*.96f-4,0},{w*.11f,.79f,d+1},ice,Neon,2.3f);
        s.b({x,height-3,0},{w*.105f,7,d+.5f},steel);
        s.b({x+w*.053f,height*.5f,d*.5f},{.85f,height,1.5f},alloy,Trim);
        if(i%2==0)s.b({x+w*.053f,height*.72f,d*.5f+.87f},{.51f,height*.5f,.5f},ice,Neon,1.89f);
        if(i%4==0)s.aerial({x,height,3},h*(i==8?.15f:.04f),.95f);
    }
    s.b({0,h*.56f,0},{w+3,9,w+3},graphite,Grille);
    s.b({0,h*.56f-3,0},{w+3.2f,.75f,w+3.2f},ice,Neon,2.1f);
    s.sign({-w*.19f,h*.407f,w*.51f},w*.41f,w*.67f,6,1.6f);
}

// Secondary towers. A limited family of silhouettes but varied setbacks, cores and crowns.
void tower(const Site& s,Rand& g,float w,float h,float d,int lod,int family=-1){
    Color tint=livery[g.i(0,6)], light=lamps[g.i(0,7)];
    float p=g.f(.4f,1.3f);
    int style=family<0?g.i(0,4):family;
    bool housing=style==1 || style==3;
    Mat skin=housing?Housing:Glass;
    float cap=h*(style==0?.81f:style==2?.88f:1.f);
    s.b({0,cap*.5f,0},{w,cap,d},tint,skin,p);
    if(cap<h){
        float step=style==0?.65f:.83f;
        s.b({w*(1-step)*.39f,(cap+h)*.5f,0},{w*step,h-cap,d*.79f},tint,Glass,p);
    }
    if(style==1 || style==2){
        s.b({-.42f*w,.49f*h,0},{.21f*w,1.02f*h,d*1.08f},steel,Grille);
        s.b({-.42f*w,.85f*h,.545f*d},{.05f*w,.25f*h,.5f},light,Neon,2.2f);
    }
    if(style==3){
        s.b({.29f*w,cap*.52f,0},{.46f*w,cap*1.07f,d*.75f},graphite,Metal);
        s.b({.29f*w,cap*1.05f,0},{.47f*w,1.3f,d*.77f},light,Neon,2.4f);
        s.b({.29f*w,cap*1.05f+1,0},{.48f*w,1.6f,d*.78f},steel,Grille);
    }
    if(style==4 || g.chance(.45f)){
        s.b({0,cap-2,0},{w+1,2.8f,d+1},soot);
        s.b({0,cap-.5f,0},{w+1,.55f,d+1},light,Neon,2.5f);
    }
    if(g.chance(.72f))s.aerial({g.f(-.21f,.25f)*w,h,0},g.f(3,h*.11f+5),.42f);
    if(lod==0)return;
    int n=std::max(1,std::min(int(cap/g.f(19,45)),9));
    for(int i=0;i<n;i++){
        float y=cap*(i+1)/(n+1);
        s.b({0,y,0},{w+1.1f,2.65f,d+1.1f},graphite,Grille);
        if(g.chance(.38f))s.b({0,y+.95f,0},{w+1.3f,.4f,d+1.3f},light,Neon,1.75f);
    }
    if(style==2){
        for(int i=0;i<6;i++){
            s.b({w*(i*.1f-.15f),h*.49f,d*.47f},{.06f*w,g.f(.94f,1.05f)*h,d*.13f},steel);
        }
    }
    if(style==4){
        for(int k:{-1,1}){
            s.b({w*.49f*k,h*.5f,0},{1.85f,h+4,d+3},graphite);
            s.b({w*.49f*k,h*.61f,d*.5f+1.6f},{.68f,h*.75f,.5f},light,Neon,2);
        }
    }
    if(style==1 && h>w*1.4f && g.chance(.65f))s.sign({0,cap*.69f,d*.5f+1.1f},w*.5f,w*.82f,g.i(0,7));
    if(lod<2)return;
    roofPlant(s.at({0,h,0}),g,w*.73f,d*.68f,g.i(5,15));
    if(style==3){
        s.b({w*.28f,cap*1.05f+3,0},{w*.35f,2.5f,d*.53f},soot,Grille);
        s.aerial({w*.2f,cap*1.05f+4,0},6);
    }
    for(int k:{-1,1}){
        Site wall=s.at({w*.5f*k,0,0},k*pi*.5f);
        for(float y=4;y<cap-20;y+=19){
            wall.b({-.28f*d,y+7,1},{d*.18f,13.5f,2.4f},steel,Grille);
            wall.b({-.28f*d,y+1,2.3f},{d*.15f,.4f,.45f},pearl,Neon,1.5f);
        }
        for(int i=0;i<3;i++)wall.b({d*.31f-i*1.3f,cap*.5f,.8f},{.69f,cap,1.8f},alloy,Trim);
        if(style==0||style==3){
            for(int j=0;j<4;j++){
                float a=cap*.25f*j;
                s.bar({-.42f*w,a,d*.5f+1},{.42f*w,a+cap*.25f,d*.5f+1},1.6f,2,steel);
            }
            break;
        }
    }
}

void terraces(const Site& city,Rand& g,int shot){
    // Block sizes vary per street. Leave the city centre and fly-through clear.
    for(int j=0;j<22;j++){
        float z=shot==5?620.f-93*j:-113.f-78*j;
        float pitch=g.f(68,94);
        for(int i=-18;i<=18;i++){
            float x=(i+.5f*(j%2))*pitch+g.f(-7,7);
            float radius=hypotf(x,z);
            if(radius>1660 || (shot==5 && radius<149))continue;
            if(shot==0 && (fabsf(x)<385 && z>-673))continue;
            if(shot==3 && z>-503)continue;
            if(shot==4 && z>-316)continue;
            if((shot==1||shot==2) && z>-541 && fabsf(x)<106)continue;
            float w=g.f(.45f,.8f)*pitch,d=g.f(29,55);
            float h=g.f(28,129)+g.f()*g.f()*g.f(25,238);
            if(shot==5){
                if(radius<355)h=g.f(38,97);
                else h+=g.f(15,130);
            }
            if(shot==0 && z<-755 && fabsf(x)<347)h*=.78f;
            if(shot==4)h*=.46f;
            int lod=radius<430?2:radius<881?1:0;
            if(shot==1||shot==2||shot==3)lod=radius<385?1:0;
            Site district=city.at({x,0,z+g.f(-6,6)},g.chance(.14f)?pi*.25f:0);
            if(shot==5 && radius>355 && radius<610 && (3*i+j)%11==0)
                rotunda(district,h*.89f,std::min(w,d)*.46f,(i%3==0)?amber:ice);
            else if(shot==5 && radius>355 && radius<820 && (i-j)%11==0)
                wedge(district,h*.87f,std::min(w,d));
            else tower(district,g,w,h,d,lod);
        }
    }
}

void crane(const Site& s,float h,float arm){
    Color paint=0xc0582e;
    for(int k:{-1,1}){
        for(int j:{-1,1})s.bar({k*6.f,0,j*5.f},{k*2.f,h,j*2.f},1.35f,1.4f,paint);
        for(float y=2;y<h-6;y+=6){
            float a=5-3*y/h;
            s.bar({-a,y,k*a},{a,y+6,k*a},.41f,.54f,paint);
            s.bar({a,y,k*a},{-a,y+6,k*a},.41f,.54f,paint);
        }
    }
    s.b({0,h-2,0},{10,6,8},steel,Grille);
    s.b({-3,h-.7f,4},{4,3,3},alloy,Glass,1.7f);
    s.b({arm*.25f,h+2,0},{arm,1,4.5f},paint);
    s.b({arm*.25f,h+5,0},{arm,.52f,3.4f},paint);
    s.b({0,h+8,0},{1.3f,16,2},paint);
    for(int j=0;j<17;j++){
        float x=arm*(-.25f+j/17.f);
        s.bar({x,h+2,2},{x+arm/17,h+5,2},.38f,.4f,paint);
    }
    for(float x:{-.22f,.28f,.7f})s.bar({0,h+16,0},{x*arm,h+5,0},.15f,.15f,graphite);
    for(int k:{-1,1})s.b({arm*.55f+k*1.25f,h*.73f,0},{.16f,.55f*h,.16f},graphite);
    s.b({arm*.55f,h*.46f,0},{4,2,3},paint);
    s.b({arm*-.2f,h+2,0},{8,7,7},alloy,Concrete);
    s.aerial({0,h+16,0},1);
    s.aerial({arm*.74f,h+5,0},1);
}

// Cluster near the water. The bay remains open in front of the two spires.
void waterfront(const Site& s,Rand& g){
    s.b({0,1,-780},{3610,6,1550},steel,Concrete);
    Site shore=s.at({0,4,0});
    landmark(shore.at({0,0,-448}),g);
    for(int side:{-1,1}){
        Site b=shore.at({side*186.f,0,-345},side*-.16f);
        if(side<0)rotunda(b,287,31,amber);
        else wedge(b,319,71);
        tower(b.at({side*59.f,0,-57}),g,39,side<0?275:237,52,2,2);
        tower(shore.at({side*300.f,0,-550},-side*.12f),g,78,side<0?379:348,72,2,0);
        for(int i=0;i<7;i++){
            float x=side*(86.f+43*i);
            tower(shore.at({x,0,-224+g.f(-18,18)}),g,g.f(27,40),g.f(72,155)+9*i,42,2);
            tower(shore.at({x,0,-618+g.f(-20,20)}),g,39,g.f(99,247),49,1);
        }
        tower(shore.at({side*115.f,0,-501}),g,46,239,54,2,1);
        tower(shore.at({side*239.f,0,-469}),g,69,160,57,2,4);
        tower(shore.at({side*327.f,0,-352}),g,66,245,66,2,3);
        tower(shore.at({side*60.f,0,-302}),g,48,126,44,2,2);
        for(int j=0;j<2;j++)for(int i=0;i<7;i++)
            tower(shore.at({side*(31.f+i*49),0,-84-j*62.f+g.f(-6,6)}),g,
                  g.f(26,42),g.f(14,67)+j*18,41,2);
    }
    for(int i=-19;i<=19;i++){
        float x=42.f*i;
        Site pier=shore.at({x,0,0});
        float height=g.f(6,21);
        pier.b({0,height*.5f,-29},{39,height,35},livery[g.i(0,6)],Housing,1.25f);
        pier.b({0,height,-29},{40,1,37},steel);
        pier.b({0,height-.8f,-10.45f},{g.f(14,34),.6f,.42f},lamps[g.i(0,7)],Neon,3);
        pier.b({0,-2,-4},{42,5,6},graphite,Concrete);
        pier.b({0,.7f,-1},{41,.36f,.5f},amber,Neon,3);
        for(int j=0;j<6;j++){
            float a=j*7.f-17;
            pier.b({a,-1.8f,-1},{1.1f,5,1.3f},soot);
            pier.b({a,.93f,-1},{.85f,.27f,1.45f},pearl,Neon,2.9f);
        }
        roofPlant(pier.at({0,height+.5f,-29}),g,30,28,8);
        if(abs(i)>1 && i%4==0)crane(pier.at({0,.5f,-6},i<0?.68f:2.78f),g.f(29,42),49);
    }
}

void plaza(const Site& s,Rand& g){
    landmark(s,g);
    // Low drum of the aerial tram terminus and concentric promenade.
    s.ring(12,102,22,11,72,graphite,Glass,1.15f);
    s.ring(25,102,5,13,72,steel,Grille);
    s.ring(27.6f,108,.35f,1,72,red,Neon,3.8f);
    for(int i=0;i<72;i++){
        Site stage=s.at({0,0,0},i*2*pi/72);
        stage.b({0,22,109},{.68f,26,1.3f},alloy);
        stage.b({0,34,109},{.72f,2,1.4f},pearl,Neon,2.7f);
        if(i%4==0)stage.b({0,9,108.5f},{9,.74f,.4f},red,Neon,3);
    }
    // Tiny red flight-path beacons hook the eye into the far background.
    for(int i=0;i<12;i++){
        Site district=s.at({0,0,0},i*2*pi/12);
        district.b({0,18,125},{40,36,12},graphite,Glass,.65f);
        district.b({0,35,125},{41,2,14},steel);
        district.b({0,34,132},{36,.65f,.4f},i%2?red:ice,Neon,2.5f);
        roofPlant(district.at({0,36,125}),g,38,12,13);
    }
}

// Utility lines sag between maintenance brackets rather than cutting across windows.
void cable(const Site& s,V a,V b,float drop,float w){
    V prev=a;
    for(int i=1;i<=14;i++){
        float t=i/14.f;
        V next=a+(b-a)*t-V{0,4*drop*t*(1-t),0};
        s.bar(prev,next,w,w,soot);
        prev=next;
    }
}

void watson(const Site& s,Rand& g,float w,float h,int id){
    Color warning=id%2?0xd99432:0xa95635;
    Color light=id%3==0?ice:amber;
    // Concrete portal enclosing inset apartments and a projecting service core.
    s.b({0,h*.5f,-26},{w,h,47},livery[g.i(0,6)],Housing,g.f(.65f,1.24f));
    s.b({0,4,-1.6f},{w,8,5},steel,Grille);
    int bays=std::max(3,int(w/10));
    for(int i=0;i<bays;i++){
        float x=w*((i+.5f)/bays-.5f);
        s.b({x,3.5f,1},{w/bays-.8f,6,.45f},graphite,BlackGlass);
        s.b({x,7,1},{w/bays-.8f,.28f,.74f},i%2?light:pearl,Neon,2.7f);
    }
    for(int k:{-1,1}){
        float edge=(w*.5f-3.2f)*k;
        s.b({edge,h*.49f,-1},{6,h,9},graphite,Concrete);
        s.b({edge,h*.33f,3.8f},{4,h*.65f,.95f},soot,Grille);
        for(int j=-1;j<=1;j++)
            s.b({edge+j*1.2f,h*.35f,4.71f},{.49f,h*.7f,.61f},j==0?warning:alloy,Trim);
        s.b({edge-k*3.1f,h*.4f,3.55f},{.42f,h*.76f,.24f},light,Neon,2.7f);
        for(float y=8;y<h-15;y+=7){
            s.b({edge,y,4.9f},{5.5f,.44f,.93f},steel);
            s.b({edge+k*1.96f,y+1,5.3f},{.84f,.34f,.44f},red,Neon,3);
        }
    }
    for(float y=10;y<h-6;y+=14.5f){
        s.b({0,y,-.2f},{w-8,2.4f,5.2f},steel,Concrete);
        s.b({0,y+.7f,2.5f},{w-9,.95f,.43f},soot,Grille);
        s.b({0,y+1.3f,2.6f},{w-7,.3f,.84f},alloy,Trim);
        for(int i=0;i<5;i++){
            float x=(i-2.f)*(w-13)*.192f;
            float width=(w-13)*.17f;
            if(g.chance(.74f)){
                s.b({x,y-.98f,2.5f},{width,.23f,.28f},g.chance(.6f)?pearl:light,Neon,1.85f);
            }
            if(y<65){
                s.b({x,y+2.3f,2.37f},{width,.13f,.22f},steel,Trim);
                s.b({x-width*.5f,y+1.8f,2.37f},{.13f,1.2f,.22f},steel);
                if(g.chance(.4f)){
                    s.b({x,y+2.1f,.28f},{width*.72f,1.3f,3.5f},livery[g.i(0,6)],Grille);
                }
            }
        }
    }
    // Wall-mounted lightboxes, cranes and pipe runs facing the train.
    if(id%3!=0){
        float sw=std::min(17.f,w*.38f),sh=sw*1.63f;
        s.sign({-w*.1f,sh*.5f+12,4.4f},sw,sh,id%8,1.36f);
        s.b({-w*.1f,12+sh+.55f,4.1f},{sw+2,.36f,2.3f},warning);
        s.b({-w*.1f,11,4.1f},{sw+2,.76f,2.3f},steel);
        if(id%2)s.sign({w*.21f,22,4.2f},3.9f,16,16+id%8);
    } else {
        s.b({0,23,1.5f},{w*.64f,24,6.5f},warning);
        s.b({0,22,4.9f},{w*.61f,15,1.1f},graphite,Grille);
        s.sign({-1,28,5.5f},w*.48f,w*.17f,8+id%8);
        for(int i=0;i<8;i++){
            float a=w*(i-3.5f)*.073f;
            s.b({a,17,5.6f},{1.84f,6,.45f},steel);
            s.b({a,17,5.9f},{.31f,g.f(2,6),.29f},ice,Neon,2);
        }
    }
    for(int i=0;i<4;i++){
        float y=8.5f+.4f*i;
        s.b({0,y,3.36f},{w,.28f,.34f},i%3?alloy:warning,Trim);
    }
    // Maintenance gantry and service duct tucked under the large screens.
    s.b({0,10.36f,4.3f},{w,.28f,4.4f},graphite,Grille);
    s.b({0,10.55f,6.4f},{w,.31f,.33f},warning,Metal);
    for(int i=0;i<18;i++){
        float x=(i/18.f-.5f)*w;
        s.b({x,11.21f,6.37f},{.095f,1.26f,.12f},alloy,Trim);
        if(i%2==0){
            s.bar({x,7,3.3f},{x,10.21f,6.2f},.23f,.22f,steel);
            s.b({x,10.55f,6.6f},{1.14f,.15f,.15f},pearl,Neon,2.2f);
        }
    }
    for(float y:{11.2f,11.8f})s.b({0,y,6.37f},{w,.1f,.15f},alloy,Trim);
    for(int k:{-1,1}){
        float x=(w*.5f-3.65f)*k;
        for(int i=0;i<3;i++){
            s.b({x,16+i*10.f,5.1f},{4.8f,3.5f,1.15f},steel);
            s.b({x,16+i*10.f,5.7f},{4.34f,3.21f,.35f},graphite,Grille);
            s.b({x,17.3f+i*10,5.93f},{3.54f,.14f,.12f},light,Neon,1.8f);
        }
        cable(s,V{x,19,5.9f},V{x-k*6,14,5.9f},1.22f,.091f);
        cable(s,V{x,19,5.9f},V{x-k*7,14,5.9f},2.65f,.068f);
    }
    s.b({0,h-4,-6},{w+2,8,21},steel,Grille);
    s.b({0,h-8,-6},{w+2.3f,.76f,21.2f},red,Neon,2);
    roofPlant(s.at({0,h,-21}),g,w,34,11);
    if(h>120 && id%2==0)tower(s.at({w*.15f,h,-18}),g,w*.52f,h*.37f,28,1,2);
}

void alley(const Site& s,Rand& g,float w,float h,int id){
    Color hue=lamps[id%8];
    float edge=w*.5f-.56f;
    s.b({0,(h+8)*.5f,-13},{w,h-8,24},livery[g.i(0,6)],Housing,1.15f);
    s.b({0,8.35f,-.22f},{w+.15f,.71f,3.5f},graphite,Concrete);
    s.b({0,8.17f,1.58f},{w*.93f,.15f,.18f},hue,Neon,2.4f);
    for(int k:{-1,1}){
        s.b({edge*k,(h+8)*.5f,-.31f},{.78f,h-8,2.2f},graphite);
        for(int j=0;j<3;j++){
            s.b({k*(edge-.21f+j*.21f),21,.92f},{.145f,26,.19f},j==1?alloy:steel,Trim);
        }
    }
    // Stack apartment balconies, air handlers and external ducts above the shops.
    for(float y=9.5f;y<h-3;y+=4.1f){
        s.b({0,y,0},{w-.6f,.33f,2.5f},steel,Concrete);
        s.b({0,y+1.1f,1.18f},{w-.6f,.09f,.1f},alloy,Trim);
        s.b({0,y+.48f,1.12f},{w-.6f,.64f,.13f},graphite,BlackGlass);
        if(y<28){
            for(float x=-edge+.46f;x<edge;x+=1.21f)
                s.b({x,y+.56f,1.18f},{.06f,1.12f,.1f},steel,Trim);
            for(int i=0;i<3;i++){
                float x=g.f(-edge+1.1f,edge-1.1f);
                s.b({x,y+.55f,-.41f},{1.35f,.85f,1.41f},alloy,Grille);
                s.b({x-.47f,y+.88f,.33f},{.15f,.07f,.05f},amber,Neon,1.65f);
                s.b({x,y-.24f,.56f},{2.4f,.11f,.18f},g.chance(.38f)?hue:pearl,Neon,1.7f);
            }
        }
        if(g.chance(.33f))s.b({0,y,1.29f},{w-.86f,.15f,.23f},hue,Neon,2.65f);
    }
    // Projecting banners with supporting cantilevers. Both street directions visible.
    int dir=(s.angle>0)?-1:1;
    float x=-dir*w*.29f;
    float bw=g.f(1.65f,2.85f),bh=bw*4.1f,base=g.f(8.74f,11.7f);
    for(float y:{base+.4f,base+bh-.4f}){
        s.b({x,y,2.1f},{.25f,.23f,6},steel);
        s.bar({x,y+1.2f,1},{x,y,3.2f},.14f,.19f,alloy);
    }
    Site banner=s.at({x,base+.5f*bh,3.34f},dir*pi*.5f);
    banner.sign({0,0,.15f},bw,bh,16+(id+2)%8,1.45f);
    banner.b({0,-bh*.5f-.14f,0},{bw+.42f,.19f,.59f},hue,Neon,2.4f);
    if(id%3==0){
        s.sign({w*.1f,17.1f,1.77f},w*.55f,w*.93f,id%8,1.26f);
    } else {
        s.sign({0,11.54f,1.62f},w*.61f,w*.207f,8+id%8,1.42f);
        s.b({dir*w*.35f,18.1f,1.5f},{.34f,15,1.1f},soot);
        s.b({dir*w*.35f,18.1f,2.1f},{.16f,14.8f,.16f},hue,Neon,3.4f);
    }
    for(int i=0;i<4;i++){
        float y=10.f+i*.36f;
        cable(s,V{-edge,y,1.46f},V{edge,y,1.46f},g.f(.35f,1.26f),.046f);
    }
    if(id%4==0)roofPlant(s.at({0,h,-13}),g,w,24,6);
}

void walkways(const Site& city,bool japan){
    int n=japan?5:4;
    float width=japan?20:48;
    for(int i=0;i<n;i++){
        float z=japan?(-24.f-83*i):(44.f-119*i);
        float y=japan?22+i%2*9.f:39+i%2*18.f;
        float d=japan?3.85f:9.f,h=japan?3.9f:6.3f;
        Site bridge=city.at({0,y,z});
        bridge.b({0,0,0},{width+5,h,d},graphite,Glass,1.37f);
        for(int k:{-1,1}){
            bridge.b({0,k*h*.5f,0},{width+5,.88f,d+.74f},steel);
            bridge.b({0,k*(h*.5f+.23f),d*.5f+.43f},{width,.21f,.18f},japan?pink:ice,Neon,3);
            bridge.b({0,-h*.5f-.52f,k*d*.31f},{width,.26f,.36f},alloy,Trim);
        }
        for(int j=0;j<10;j++){
            float x=width*(j*.1f-.5f);
            bridge.bar({x,-h*.5f,d*.5f},{x+width*.1f,h*.5f,d*.5f},.41f,.56f,steel);
            bridge.b({x+width*.05f,-h*.5f-.55f,0},{width*.07f,.13f,1},pearl,Neon,2);
        }
        if(!japan||i>0)bridge.sign({0,0,d*.5f+.55f},h*2.48f,h*.87f,8+(i+5)%8);
        if(!japan)cable(bridge,V{-24,-3,4},V{24,-3,4},4,.19f);
    }
}

void canyon(const Site& city,Rand& g,bool japan){
    float margin=japan?10:24;
    for(int k:{-1,1}){
        float z=188;
        int i=k>0?3:0;
        while(z>-459){
            float w=japan?g.f(11,18):g.f(39,64);
            float h=japan?g.f(26,68):g.f(53,162);
            float setback=g.f(0,japan?1.75f:4.f);
            Site lot=city.at({k*(margin+setback),0,z-w*.5f},-k*pi*.5f);
            if(japan)alley(lot,g,w,h,i);
            else watson(lot,g,w,h,i);
            z-=w+g.f(.13f,1.2f);
            if(++i%4==0)z-=japan?4:13;
        }
        if(japan)for(int j=0;j<14;j++){
            tower(city.at({k*63.f,0,144-j*48.f}),g,46,g.f(57,148),39,1);
        }
    }
    walkways(city,japan);
    tower(city.at({0,0,-503}),g,84,187,42,2,3);
    city.sign({-3,69,-480},32,59,japan?1:0);
    if(japan){
        // Framing overhead utility bundles near the street-level camera.
        for(int j=0;j<8;j++){
            float z=34-j*17.f;
            for(int i=0;i<4;i++){
                float h=10+g.f()*4;
                cable(city,V{-10,h,z},V{10,h+g.f(-.65f,.68f),z-3.4f},g.f(1.2f,2.1f),.042f);
            }
        }
    }
}

// Radial cladding approximates a tapered cylinder. Tessellation follows the scale
// of each vessel; slats flare out towards the crossover with the next course.
void course(const Site& s,float y,float y2,float r,float r2,int n,Color c,Mat mat,float depth){
    float w=2*std::max(r,r2)*tanf(pi/n)+.035f;
    for(int i=0;i<n;i++){
        Site sector=s.at({0,0,0},i*2*pi/n);
        V p{0,y,r},q{0,y2,r2};
        V up=q-p;
        V normal=simd_normalize(sector.face*up.y-V{0,up.z,0});
        s.scene.axes(sector.world((p+q)*.5f),sector.side*(w*.5f),
                     (V{0,up.y,0}+sector.face*up.z)*.5f,normal*(depth*.5f),c,mat);
    }
}

void cooler(const Site& s,float h,float r){
    auto profile=[=](float t){float a=(t-.78f)*1.18f;return r*sqrtf(.34f+a*a);};
    for(int i=0;i<13;i++){
        float a=i/13.f,b=(i+1)/13.f;
        course(s,8+a*h,8+b*h,profile(a),profile(b),32,i%4==2?0x776e6b:0x817e79,Concrete,1.2f);
    }
    s.ring(h+8,profile(1),2,1.94f,32,steel,Grille);
    s.ring(h+7,profile(1)+.86f,.35f,.35f,32,amber,Neon,2.2f);
    s.ring(7.8f,profile(0),2,1.94f,32,steel,Grille);
    for(int i=0;i<32;i++){
        Site b=s.at({0,0,0},i*2*pi/32);
        b.bar({-3,0,profile(0)+2},{3,8,profile(0)},1.2f,1.2f,alloy,Concrete);
        b.bar({3,0,profile(0)+2},{-3,8,profile(0)},1.2f,1.2f,alloy,Concrete);
        if(i%8==0)b.aerial({0,h+9,profile(1)},1);
    }
}

void chimney(const Site& s,float h){
    course(s,0,h*.64f,5.6f,3.9f,16,0x827d74,Concrete,.7f);
    for(int i=0;i<7;i++){
        float y=h*(.64f+.36f*i/7);
        course(s,y,y+h*.36f/7,3.9f-i*.1f,3.8f-i*.1f,16,i%2?0xb8b7a5:0xb54a31,Concrete,.72f);
        if(i%2==0)s.ring(y,3.95f-i*.1f,.72f,1.52f,16,steel,Grille);
    }
    s.ring(h*.4f,4.7f,1.4f,1.7f,16,steel,Grille);
    s.ring(h,3.19f,1.24f,1.65f,16,soot);
    s.ring(h-1,3.65f,.47f,.44f,16,red,Neon,3.6f);
    for(int k=0;k<4;k++){
        Site b=s.at({0,0,0},k*pi*.5f);
        b.bar({0,0,5.95f},{0,h,3.75f},.38f,.37f,graphite);
        b.aerial({0,h+.4f,3.58f},1.2f);
    }
}

void processing(const Site& s,Rand& g,float h){
    float w=5.8f;
    for(int k:{-1,1})for(int j:{-1,1})
        s.b({k*w,h*.5f,j*w},{.56f,h,.56f},steel);
    for(float y=3.f;y<h-3;y+=7){
        s.b({0,y,0},{13.2f,.7f,13.2f},steel,Grille);
        s.b({0,y+1,0},{13.1f,.16f,13.1f},0xbe7939,Trim);
        s.b({0,y-.43f,6.66f},{6,.21f,.4f},g.chance(.72f)?amber:pearl,Neon,3.3f);
        for(int k:{-1,1}){
            s.bar({-w*k,y,w},{w*k,y+7,w},.32f,.35f,alloy);
            s.bar({k*w,y,-w},{k*w,y+7,w},.32f,.35f,alloy);
        }
    }
    course(s,0,h+4,3.8f,3.8f,12,alloy,Trim,.58f);
    for(int j=0;j<6;j++){
        float x=-3.2f+j*1.35f;
        float height=g.f(.62f,1.09f)*h;
        s.b({x,height*.5f,4.6f},{.56f,height,.57f},j%3?alloy:0xc17935,Trim);
        s.b({x,height,3.25f},{.56f,.56f,3},alloy);
    }
    s.aerial({w,h,w},2);
    s.aerial({-w,h,w},1);
}

void industrial(const Site& city,Rand& g){
    for(V stack:{V{-112,128,-108},V{-94,116,-108},V{52,151,-166},V{72,151,-166}})
        chimney(city.at({stack.x,0,stack.z}),stack.y);
    cooler(city.at({-254,0,-147}),116,37);
    cooler(city.at({-173,0,-166}),103,35);
    cooler(city.at({188,0,-213}),125,42);
    cooler(city.at({282,0,-236}),121,44);
    for(int i=-3;i<=3;i++){
        Site plant=city.at({i*89.f,0,-277+g.f(-8,8)});
        if(i%2==0){
            chimney(plant.at({-18,0,0}),g.f(83,188));
            chimney(plant.at({0,0,0}),g.f(85,174));
        }
        tower(plant.at({22,0,0}),g,22,g.f(36,75),32,2,3);
    }
    for(int k:{-1,1}){
        crane(city.at({k*153.f,0,-79},k<0?.12f:pi-.62f),66,69);
        Site hall=city.at({k*77.f,0,-133});
        hall.b({0,20,0},{108,40,32},0x7e674e,Grille);
        hall.b({0,25,0},{110,10,34},graphite,Glass,1.8f);
        hall.b({0,40,0},{111,2,35},soot,Grille);
        hall.b({0,38,0},{111,.56f,35},amber,Neon,2.7f);
        for(int i=-8;i<=8;i++){
            float x=6.f*i;
            hall.b({x,19,17},{1.2f,38,1.5f},alloy);
            hall.b({x,38,17.85f},{.5f,2,.3f},pearl,Neon,2.2f);
        }
        roofPlant(hall.at({0,41,0}),g,99,30,56);
    }
    for(int j=0;j<3;j++)for(int i=-12;i<=12;i++){
        Site lot=city.at({i*26.f+j*4,0,-19-j*31.f});
        if(j==2 && abs(i)==6)continue;
        if((i+j)%3==0){
            processing(lot,g,g.f(22,43)+12*j);
        } else if((i+j)%3==1){
            float height=g.f(13,25);
            course(lot,0,height,9,9,20,0x9c8970,Metal,.6f);
            course(lot,height,height+3,9,1,20,alloy,Trim,.7f);
            lot.ring(height-1,9.3f,.65f,.36f,20,0xc06736);
            lot.ring(height*.37f,9.3f,.65f,.36f,20,steel);
            lot.b({0,height*.5f,9.46f},{1,height+.5f,.45f},graphite,Grille);
            lot.aerial({0,height,9},1);
        } else {
            float height=g.f(11,26);
            lot.b({0,height*.5f,0},{21,height,22},steel,Grille);
            lot.b({0,height-4,0},{21.3f,3,22.3f},graphite,Housing,1.7f);
            lot.b({0,height,0},{22,.6f,23},alloy);
            roofPlant(lot.at({0,height,0}),g,20,21,12);
        }
    }
    for(int j=0;j<3;j++){
        Site rack=city.at({0,0,-4-j*31.f});
        float h=9+j*4;
        for(int i=0;i<6;i++){
            rack.b({0,h+i*.7f,0},{800,.58f,.7f},i==2?0xcf8d45:alloy,Trim);
        }
        for(int i=-29;i<=29;i++){
            rack.b({i*13.f,h*.5f+2,0},{.89f,h+4,1.48f},steel);
            rack.b({i*13.f,h+4.1f,0},{.46f,.24f,1.5f},amber,Neon,3.5f);
            rack.bar({i*13.f,2,0},{i*13.f+8,h,0},.34f,.34f,steel);
        }
    }
}

// Abandoned beachfront. Sweeping balconies break up into empty bays, ending
// at the unfinished skeleton of a second wing.
void resort(const Site& s,Rand& g,int floors,Color light){
    Color stone=0xa49789;
    constexpr float radius=57.f, angle=.111f;
    float height=4.24f*floors;
    for(int i=-7;i<=7;i++){
        Site unit=s.at({0,0,-radius},i*angle).at({0,0,radius});
        float h=height-4.24f*std::max(0,abs(i)-4);
        unit.b({0,h*.5f,-6},{6.34f,h,12},alloy,Housing,.52f);
        unit.b({0,h*.5f,-21},{5.4f,h,18},graphite,Grille);
        unit.b({0,h*.5f,.13f},{5.96f,h-.5f,.44f},graphite,BlackGlass);
        for(int j=0;j<floors && j*4.24f<h-.5f;j++){
            float y=j*4.24f;
            unit.b({0,y,1.3f},{6.83f,.43f,4.5f},stone,Concrete);
            unit.b({-3,y+2,.24f},{.36f,4.1f,.41f},alloy,Trim);
            if(g.chance(.77f)){
                unit.b({0,y+.72f,3.45f},{6.68f,1,.17f},steel,BlackGlass);
                unit.b({0,y+1.24f,3.45f},{6.68f,.1f,.19f},alloy,Trim);
            }
            if(g.chance(.26f)){
                unit.b({0,y+2.2f,.39f},{5.32f,2.65f,.13f},g.chance(.7f)?amber:pearl,Neon,g.f(.19f,.87f));
                unit.b({.17f,y+2.2f,.51f},{.17f,2.68f,.17f},soot);
            }
            if(j%5==0 && g.chance(.86f))unit.b({0,y-.13f,3.6f},{6.74f,.15f,.21f},light,Neon,2.4f);
        }
        unit.b({0,h,0},{6.83f,1.36f,9.6f},stone,Concrete);
        unit.b({0,h-.73f,4.75f},{6.79f,.22f,.24f},light,Neon,3.2f);
        if(i%3==0)unit.aerial({0,h+.7f,0},g.f(2,5));
    }
    for(int k:{-1,1}){
        Site service=s.at({k*44.f,0,-25},k*.65f);
        service.b({0,height*.5f,0},{15,height,24},stone,Concrete);
        for(int i=-2;i<=2;i++){
            service.b({i*2.2f,height*.5f,12.1f},{1.53f,height-3,1.3f},steel,Grille);
            service.b({i*2.2f,height*.84f,12.76f},{.35f,height*.27f,.22f},light,Neon,2.65f);
        }
        roofPlant(service.at({0,height,0}),g,15,21,17);
    }
    s.b({0,height-2,-25},{47,19,24},steel,Glass,.62f);
    s.sign({0,height+6,-9},24,8.8f,13,1.2f);
    s.b({0,6,1},{103,12,22},stone,Grille);
    s.b({0,8,1},{105,4,23},graphite,Glass,1.24f);
    s.b({0,12,1},{109,1,27},alloy,Concrete);
    for(int i=-10;i<=10;i++)s.b({5.f*i,6,13},{1,12,1},stone,Concrete);
}

void unfinished(const Site& s,Rand& g,int floors){
    for(int i=-3;i<=3;i++)for(int j=-1;j<=1;j++){
        float h=floors*4+g.f(1,8);
        s.b({i*8.f,h*.5f,j*9.f},{1.35f,h,1.35f},alloy,Concrete);
        s.b({i*8.f,h,j*9.f},{.75f,4,.75f},graphite,Grille);
    }
    for(int level=0;level<floors;level++){
        float y=level*4;
        s.b({0,y,0},{52,.68f,22},alloy,Concrete);
        if(level%4==0)s.b({0,y-.35f,11.1f},{47,.15f,.1f},amber,Neon,1.66f);
        for(int i=-3;i<=2;i++)if(g.chance(.23f)){
            s.b({i*8.f+4,y+2,9},{7,4,.69f},livery[g.i(0,6)],Grille);
        }
    }
    s.b({-6,floors*2.f,0},{14,floors*4.f+14,13},steel,Concrete);
    s.aerial({-6,floors*4.f+7,0},3.6f);
}

void pacifica(const Site& s,Rand& g){
    s.b({0,-2,-954},{3333,6,1812},alloy,Concrete);
    Site land=s.at({0,1,0});
    resort(land.at({52,0,-110},-.13f),g,22,pink);
    unfinished(land.at({-29,0,-129}),g,12);
    crane(land.at({-16,0,-151},.3f),71,53);
    resort(land.at({-215,0,-132},.27f),g,18,aqua);
    unfinished(land.at({121,0,-130}),g,26);
    resort(land.at({213,0,-129},-.22f),g,14,coral);
    tower(land.at({-158,0,-214}),g,39,163,42,2,4);
    tower(land.at({-103,0,-188}),g,46,49,38,2,1);
    tower(land.at({94,0,-240}),g,46,152,42,2,1);
    for(int i=-10;i<=10;i++){
        float x=i*31.f;
        Site shop=land.at({x,0,-64});
        float h=g.f(5,13);
        shop.b({0,h*.5f,0},{30,h,24},livery[g.i(0,6)],Grille);
        shop.b({0,3,0},{30,4.2f,24.3f},graphite,Glass,1.45f);
        shop.b({0,h,0},{30.5f,.66f,26},alloy,Concrete);
        if(i%3==0)shop.sign({0,h+1.85f,7},10,3.75f,8+abs(i)%8);
        shop.b({0,4.93f,13},{26,.22f,.2f},i%2==0?pink:aqua,Neon,2);
        roofPlant(shop.at({0,h+.32f,0}),g,24,14,5);
    }
}
} // namespace

void skyline(City& city,int shot){
    Site origin(city,V{0,0,0});
    Rand g(8122+shot*163);
    switch(shot){
        case 0: waterfront(origin,g); break;
        case 1: canyon(origin,g,false); break;
        case 2: canyon(origin,g,true); break;
        case 3: industrial(origin,g); break;
        case 4: pacifica(origin,g); break;
        case 5: plaza(origin,g); break;
        default: return;
    }
    terraces(origin,g,shot);
}
