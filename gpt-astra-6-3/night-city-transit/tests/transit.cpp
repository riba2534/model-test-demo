#include "../film/city.hpp"
#include <cassert>
#include <cstdio>

static void check(const City& city){
    for(const auto& b:city.objects){
        for(F4 v:{b.pos,b.x,b.y,b.z})
            for(unsigned i=0;i<4;i++) assert(std::isfinite(v[i]));
        assert(b.pos.w>=0 && b.pos.w<=0xffffff);
        assert(b.x.w>=Metal && b.x.w<=Leaf);
        assert(b.x.w!=Screen || (b.z.w>=0 && b.z.w<24));
        V x=b.x.xyz,y=b.y.xyz,z=b.z.xyz;
        assert(simd_length(x)>0 && simd_length(y)>0 && simd_length(z)>0);
        assert(simd_dot(simd_cross(x,y),z)>0);
    }
    for(const auto& light:city.lamps){
        assert(light.pos.w>0 && light.rgb.w>0);
        for(int i=0;i<4;i++) assert(std::isfinite(light.pos[i]) && std::isfinite(light.rgb[i]));
    }
}

int main(){
    for(int i=0;i<6;i++){
        City fixed,first,other;
        transit(fixed,i);
        traffic(first,i,0);
        traffic(other,i,5);
        printf("shot %d static %zu lamps %zu moving %zu\n",i,fixed.objects.size(),fixed.lamps.size(),first.objects.size());
        check(fixed);
        assert(fixed.objects.size()<=60000 && fixed.lamps.size()<=50);
        if(i==4){
            assert(fixed.objects.empty() && first.objects.empty());
            continue;
        }
        assert(!fixed.objects.empty() && !first.objects.empty());
        assert(first.objects.size()==other.objects.size());
        assert(simd_distance(first.objects.front().pos.xyz,other.objects.front().pos.xyz)>1);
        for(float time:{0.f,2.5f,5.f,7.5f,9.99f}){
            City moving;
            traffic(moving,i,time);
            check(moving);
            assert(moving.objects.size()==first.objects.size() && moving.objects.size()<=5000);
            assert(fixed.lamps.size()+moving.lamps.size()<=50);
            if(i==1){
                // Verify continuous motion of the train independently of motorway traffic.
                assert(!moving.lamps.empty());
                assert(fabsf(moving.lamps.front().pos.z-first.lamps.front().pos.z+36*time)<.001f);
            }
            if(time==5) for(size_t k=0;k<moving.objects.size();k++)
                assert(simd_distance(moving.objects[k].pos,other.objects[k].pos)==0);
        }
        if(i==2){
            assert(fixed.lamps.size()>=20);
            unsigned blades=0;
            for(const auto& b:fixed.objects){
                if(b.x.w==Screen && b.z.w>=16 && b.z.z>0) ++blades;
                // The parking bay must be clear of protruding bollards or curb stones.
                if(fabsf(b.pos.z+3.08f)<2.42f && b.pos.x>-5.29f && b.pos.x<-3.01f && b.pos.y<.81f)
                    assert(b.x.w!=Concrete && fabsf(b.y.y)<.35f);
            }
            assert(blades>20);
            // The camera has three metres of clearance on either side along the main street.
            for(const auto& b:fixed.objects){
                V extent=simd_abs(b.x.xyz)+simd_abs(b.y.xyz)+simd_abs(b.z.xyz);
                if(b.pos.z+extent.z<0 || b.pos.z-extent.z>46 || b.pos.y+extent.y<.75f || b.pos.y-extent.y>3) continue;
                assert(fabsf(b.pos.x)-extent.x>=3);
            }
        }
    }
}
