import { Panels, type Paint, type Point, paint, pearl, yellow, cavity, carbon, steel, alloy, mark } from './geometry'

export const exhaustX=.635
export const exhaustY=.342
export const exhaustZ=2.305
const red=paint(0xff1431)
const garnet=paint(0x660418,.58)
const ice=paint(0xc6faff)

// Colour the actual faces so hood and deck stripes meet without coplanar
// decals shimmering as the camera pulls back.
function stripedLip(b:Panels, rows:Point[][], coat:Paint) {
  for(let i=1; i<rows.length; i++) {
    const color = b.side===1 && (i===2 || i===4) ? pearl : coat
    b.strips([rows[i-1],rows[i]],color,color)
  }
}

export function front(b:Panels, lights:Panels, coat:Paint, detailed:boolean) {
  // Full-depth bumper with recessed intake split by a floating nose.
  for (const side of [-1,1]) {
    b.side=lights.side=side
    b.face(cavity,[0,.152,-2.26],[.936,.152,-2.26],[.936,.509,-2.26],[.815,.558,-2.26],[0,.51,-2.26])
    b.prism(carbon,[0,.048,0],[0,.104,-2.365],[.798,.104,-2.339],[1.028,.104,-2.302],[.929,.104,-2.146],[0,.104,-2.146])
    b.face(yellow,[.335,.12,-2.358],[.824,.12,-2.339],[.844,.147,-2.338],[.324,.147,-2.358])
    b.prism(coat,[0,0,.147],[.975,.159,-2.296],[.861,.432,-2.285],[.934,.521,-2.261],[1.008,.186,-2.261])
    b.prism(coat,[0,0,.075],[.598,.15,-2.32],[.724,.162,-2.323],[.48,.444,-2.308],[.359,.391,-2.293])
    b.face(carbon,[.539,.445,-2.302],[.859,.438,-2.285],[.936,.523,-2.27],[.548,.547,-2.269])
    stripedLip(b, [[0,.547],[.114,.547],[.325,.547],[.355,.547],[.398,.547],[.58,.535]].map(([x,y])=>[
      [x,y,-2.26],[x,y-.053,-2.354+x*.096],[x,y-.15+x*.12,-2.326+x*.061],
    ]),coat)
    // Faceted lens hugging the corner of the fender.
    b.face(cavity,[.487,.544,-2.284],[.895,.587,-2.277],[.971,.751,-2.011],[.737,.701,-2.065])
    b.face(cavity,[.487,.545,-2.286],[.895,.587,-2.278],[.899,.472,-2.285],[.527,.445,-2.304])
    lights.face(ice,[.503,.53,-2.301],[.904,.57,-2.288],[.897,.546,-2.289],[.535,.497,-2.303])
    lights.face(ice,[.904,.57,-2.288],[.977,.755,-2.011],[.981,.723,-2.011],[.897,.546,-2.289])
    lights.face(ice,[.548,.469,-2.309],[.86,.507,-2.293],[.832,.486,-2.293],[.568,.451,-2.308])
    if (detailed) {
      for (let i=0;i<3;i++) {
        const x=.57+i*.089
        lights.face(ice,[x,.564+i*.009,-2.264],[x+.037,.568+i*.009,-2.261],
          [x+.109,.635+i*.016,-2.164],[x+.078,.63+i*.016,-2.167])
      }
      for(let i=0;i<9;i++) {
        const x=.03+i*.052
        b.face(carbon,[x,.153,-2.286],[x+.014,.153,-2.286],[x-.017,.344,-2.286],[x-.031,.344,-2.286])
      }
      for(let i=0;i<4;i++) {
        const y=.194+i*.056
        b.face(steel,[.692-.043*i,y,-2.288],[.903-.01*i,y,-2.28],[.878-.01*i,y+.018,-2.28],[.688-.043*i,y+.018,-2.281])
      }
    }
  }
  b.side=lights.side=1
  mark(b,(x,y)=>[.089-.178*x,.439+.083*y,-2.362-.011*y])
}

// Lettering is baked into the mesh, so plates stay sharp in close-ups and
// there's no extra texture resource per vehicle.
function plate(b:Panels) {
  b.prism(carbon,[0,0,.032],[-.31,.439,2.227],[.31,.439,2.227],[.298,.661,2.227],[-.298,.661,2.227])
  b.face(pearl,[-.272,.468,2.261],[.272,.468,2.261],[.272,.64,2.261],[-.272,.64,2.261])
  const ink = paint(0x101d3a)
  const letters = [
    ['11111','00100','00100','00100','00100'], ['11','11','11','11','11'],
    ['11110','10001','10001','10001','11110'], ['01110','10001','11111','10001','10001'],
    ['1000','1000','1000','1000','1111'],
  ]
  let left=-.228
  letters.forEach(letter=>{
    letter.forEach((row,i)=>{
      for(let j=0;j<row.length;j++) {
        if (row[j]==='0') continue
        const x=left+j*.018+(4-i)*.004, y=.498+(4-i)*.022
        b.face(ink,[x,y,2.263],[x+.0181,y,2.263],[x+.0221,y+.0221,2.263],[x+.004,y+.0221,2.263])
      }
    })
    left+=(letter[0].length+1)*.018
  })
}

function turbine(b:Panels, detailed:boolean) {
  // Bevelled, slightly oval exhaust. The open pipe's lip lines up with
  // the boost plume without intersecting the diffuser.
  const n=detailed ? 28 : 10
  const rings=[[.155,2.215],[.153,2.26],[.135,exhaustZ],[.112,exhaustZ+.004],[.103,2.267],[0,2.264]]
  b.strips(Array.from({length:n+1},(_,i)=>{
    const a=i*2*Math.PI/n
    return rings.map(([r,z]):Point=>[exhaustX+Math.cos(a)*r,exhaustY+Math.sin(a)*r*.835,z])
  }),carbon,steel,alloy,carbon,cavity)
  if (!detailed) return
  const edge=paint(0x2f6c95,.36)
  for(let j=0;j<12;j++) {
    const a=j*Math.PI/6
    const v=(r:number,t:number):Point=>[exhaustX+Math.cos(t)*r,exhaustY+Math.sin(t)*r*.835,2.281]
    b.face(edge,v(.101,a),v(.101,a+.127),v(.076,a+.24),v(.076,a+.113))
  }
}

export function rear(b:Panels, lights:Panels, brakes:Panels, coat:Paint, detailed:boolean) {
  for(const side of [-1,1]) {
    b.side=lights.side=brakes.side=side
    b.face(cavity,[0,.143,2.22],[1.024,.149,2.22],[1.024,.837,2.22],[.9,.86,2.22],[0,.855,2.22])
    stripedLip(b, [[0,.938],[.114,.938],[.325,.938],[.355,.938],[.398,.938],[.58,.926],
      [1.024*.738,.881],[1.024*.874,.913],[1.024*.969,.897],[1.024,.838]].map(([x,y])=>[
      [x,y,2.22],[x,.883-.037*x*x,2.274-x*.032],[x,.837-.042*x*x,2.252-x*.02]
    ]),coat)
    b.prism(coat,[0,0,-.088],[1.031,.824,2.223],[.929,.786,2.242],[.928,.482,2.236],[1.042,.264,2.222])
    b.face(carbon,[0,.661,2.225],[.875,.633,2.225],[1.004,.798,2.228],[0,.848,2.227])
    b.face(garnet,[.11,.786,2.241],[.986,.811,2.24],[.857,.658,2.239],[.417,.674,2.24])
    // Twin light blades, hooked at the ends.
    brakes.face(red,[.085,.803,2.248],[1.004,.818,2.247],[.945,.774,2.247],[.206,.764,2.248])
    brakes.face(red,[1.004,.818,2.247],[.92,.81,2.248],[.814,.688,2.247],[.872,.688,2.247])
    brakes.face(red,[.868,.718,2.248],[.821,.682,2.247],[.42,.693,2.248],[.356,.724,2.248])
    brakes.face(red,[1.004,.818,2.247],[1.045,.831,2.223],[1.046,.784,2.223],[.957,.784,2.247])
    brakes.face(red,[1.045,.831,2.223],[1.091,.849,2.095],[1.084,.807,2.095],[1.046,.784,2.223])
    b.prism(coat,[0,0,-.087],[.278,.657,2.249],[.978,.621,2.245],[1.003,.555,2.232],[.303,.587,2.245])
    b.face(coat,[.284,.586,2.249],[.343,.593,2.248],[.591,.406,2.263],[.308,.421,2.264])
    b.face(carbon,[.31,.42,2.272],[.576,.407,2.263],[.514,.223,2.261],[.3,.183,2.248])
    b.prism(coat,[0,0,-.132],[.937,.559,2.24],[1.047,.555,2.232],[1.069,.163,2.21],[.784,.202,2.249])
    b.face(carbon,[0,.137,2.303],[1.06,.137,2.24],[1.034,.22,2.22],[0,.216,2.264])
    b.face(yellow,[.713,.142,2.278],[1.058,.142,2.258],[1.044,.166,2.256],[.727,.165,2.275])
    for (const x of [.136,.31,.442,.86]) {
      b.prism(carbon,[.036,0,0],[x,.085,2.294],[x,.133,2.137],[x,.259,2.222],[x,.251,2.305])
    }
    if(detailed) {
      for(let i=0;i<5;i++) {
        const y=.41+i*.032
        b.face(steel,[.564-i*.029,y,2.243],[.848+.011*i,y,2.241],[.856+.011*i,y+.01,2.241],[.558-i*.029,y+.01,2.243])
      }
      lights.face(ice,[.372,.604,2.253],[.545,.588,2.253],[.544,.567,2.253],[.399,.584,2.253])
      b.face(yellow,[.844,.603,2.256],[.935,.591,2.253],[.944,.561,2.253],[.85,.571,2.255])
    }
    turbine(b,detailed)
  }
  b.side=lights.side=brakes.side=1
  mark(b,(x,y)=>[-.091+.182*x,.692+.105*y,2.251])
  brakes.face(red,[-.198,.29,2.271],[.198,.29,2.271],[.183,.243,2.273],[-.183,.243,2.273])
  plate(b)
}
