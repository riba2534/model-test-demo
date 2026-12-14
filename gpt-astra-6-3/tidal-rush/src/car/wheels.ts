import { Panels, type Point, paint, carbon, cavity, alloy, steel, yellow } from './geometry'
import { radius } from './body'

const polar=(x:number,r:number,a:number):Point=>[x, r*Math.cos(a),r*Math.sin(a)]

export function wheel(detailed:boolean) {
  const b=new Panels()
  const n=detailed ? 40 : 16
  const rubber=paint(0x20212b,.015)
  const satin=paint(0x34394b,.32)
  const sections=detailed ? [
    [-.167,0],[-.169,.34],[-.156,.373],[-.132,radius],[.128,radius],[.156,.379],
    [.167,.357],[.17,.337],[.17,.322],[.174,.316],[.179,.309],[.17,.296],
    [.09,.296],[.09,.249],[.093,.156],[.12,.059],[.163,.053],[.167,.034],[.18,.025],[.18,0],
  ] : [
    [-.167,0],[-.159,radius],[.143,radius],[.17,.352],[.17,.318],[.179,.309],
    [.17,.296],[.09,.249],[.12,.059],[.17,.035],[.18,0],
  ]
  const materials=detailed ? [
    cavity,rubber,rubber,carbon,rubber,rubber,rubber,carbon,carbon,alloy,
    satin,cavity,cavity,steel,carbon,satin,alloy,satin,yellow,
  ] : [cavity,carbon,rubber,rubber,alloy,satin,cavity,steel,carbon,yellow]
  b.strips(Array.from({length:n+1},(_,i)=> sections.map(([x,r])=>polar(x,r,2*i*Math.PI/n))),...materials)
  const spokes=detailed ? 10 : 6
  for(let i=0;i<spokes;i++) {
    const a=i*2*Math.PI/spokes
    const core=polar(.147,.046,a)
    const tip=polar(.171,.31,a+.252)
    const edge=polar(.171,.306,a+.323)
    const root=polar(.143,.044,a+.51)
    b.prism(satin,[-.022,0,0],core,tip,edge,root)
    b.face(steel,core,tip,polar(.179,.299,a+.28),polar(.166,.053,a+.04))
    if (detailed) {
      const pin=polar(.168,.078,a+.13)
      b.face(alloy,pin,polar(.176,.298,a+.092),polar(.171,.303,a+.15),polar(.167,.1,a+.25))
      b.face(cavity,polar(.096,.192,a),polar(.096,.218,a),polar(.096,.21,a+.092))
    }
  }
  if(detailed) {
    for(let i=0;i<5;i++) {
      const a=i*Math.PI*.4
      b.face(cavity,polar(.171,.039,a),polar(.171,.048,a+.2),polar(.171,.04,a+.4),polar(.171,.033,a+.22))
    }
    // Sidewall markings and a contrast stripe to show rotation at low speed.
    for(const a of [0,Math.PI]) {
      for(let j=0;j<3;j++) {
        const t=a+j*.095
        b.face(steel,polar(.173,.339,t),polar(.173,.352,t+.015),polar(.173,.352,t+.07),polar(.173,.339,t+.055))
      }
    }
    b.face(yellow,polar(.18,.309,.351),polar(.18,.323,.354),polar(.18,.323,.446),polar(.18,.309,.44))
  }
  return b.geometry()
}

export function caliper() {
  const b=new Panels()
  b.prism(paint(0xff2717,.17),[-.024,0,0],
    [.115,-.112,.165],[.115,-.087,.254],[.115,.087,.254],
    [.115,.112,.165],[.115,.082,.136],[.115,-.077,.136])
  return b.geometry()
}
