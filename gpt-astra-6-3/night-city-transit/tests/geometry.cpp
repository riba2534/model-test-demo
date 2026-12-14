#include "../film/city.hpp"
#include <cassert>
int main(){
    City g;
    g.box({0,2,0},{1,2,3},0xffff03,Screen,2,5,pi/2);
    g.beam({0,0,0},{0,0,4},1,2,0x00aaaa);
    g.beam({1,2,3},{1,2,3},.1f,.1f,1);
    assert(g.objects.size()==2);
    assert(fabs(g.objects[0].z.x-1.5f)<.001f && g.objects[0].pos.w==0xffff03);
    assert(g.objects[1].pos.z==2 && g.objects[1].y.z==2);
}
