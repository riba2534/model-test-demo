import { Panels, type Paint, type Point, pearl, carbon, cavity, glass, yellow, alloy, steel, mark } from './geometry'

export const axle = 1.41
export const radius = .385

// Each station gives distance from centre, half beam, bonnet and crown heights.
// Front fenders rise independently of the low bonnet and narrow at the doors.
const sections = [
  [-2.26,.934,.535,.579], [-2.03,1.043,.61,.73], [-1.84,1.08,.64,.817],
  [-1.63,1.106,.676,.895], [-1.41,1.112,.692,.921], [-1.2,1.094,.708,.893],
  [-.99,1.044,.724,.832], [-.76,.992,.736,.769], [-.56,.971,.745,.770],
  [.12,.979,.753,.799], [.58,1.018,.783,.844], [.93,1.087,.811,.922],
  [1.22,1.124,.851,.972], [1.41,1.13,.864,.977], [1.74,1.126,.881,.956],
  [2.02,1.093,.91,.938], [2.22,1.024,.926,.913],
]

function panelRows(detailed:boolean) {
  const stations = new Set(sections.map(s => s[0]))
  const n = detailed ? 22 : 8
  for (const sign of [-1, 1]) {
    for (let i=0; i<=n; i++) stations.add(sign*(axle+.436*Math.cos(i*Math.PI/n)))
    stations.add(sign*(axle-.466))
    stations.add(sign*(axle+.466))
  }
  return [...stations].sort((a,b) => a-b).map(z => {
    const end = Math.max(1, sections.findIndex(s => s[0]>=z))
    const a = sections[end-1], b = sections[end]
    const k = (z-a[0])/(b[0]-a[0])
    const [,w,h,f] = a.map((v,i) => v+(b[i]-v)*k)
    const d = Math.abs(Math.abs(z)-axle)
    const arch = d < .4361 ? radius+Math.sqrt(Math.max(0,.436**2-d*d)) : .155
    const waist = Math.max(0,1-d/.466)
    return {z,w,h,f,arch,waist}
  })
}

export function body(b:Panels, coat:Paint, detailed:boolean) {
  const rows = panelRows(detailed)
  const tinted:Paint = { rgb:coat.rgb.clone().multiplyScalar(.54), shine: .46 }
  for (const side of [-1,1]) {
    b.side = side
    const stripe = side===1 ? pearl : coat
    b.strips(rows.map(({z,w,h,f,arch,waist}) => {
      const sill = w-.09+.093*waist
      const shoulder = Math.max(arch+.007, f-.075)
      return [
        [0,h+.012,z],[.114,h+.012,z],[.325,h+.012,z],[.355,h+.012,z],[.398,h+.012,z],
        [.58,h,z],[.738*w,f-.032,z],[.874*w,f,z],[.969*w,f-.016,z],
        [w,shoulder,z],[w-.015, shoulder*.69+arch*.31,z],
        [sill,arch+.019,z],[sill-.01,arch,z],[.685,arch-.141*waist,z],[.685,.157,z],
      ]
    }),coat,stripe,coat,stripe,coat,coat,coat,coat,coat,coat,tinted,coat,carbon,cavity)
    // Side skirt, front dive plane and intake behind the door.
    b.prism(carbon,[0,-.068,0],[.841,.18,-1],[1.024,.19,-.95],[1.086,.24,.926],[.84,.193,.98])
    b.face(coat,[1.024,.19,-.95],[1.085,.24,.92],[1.091,.42,.88],[1.02,.264,-.26])
    b.face(yellow,[1.026,.17,-.9],[1.083,.216,.74],[1.083,.241,.74],[1.026,.19,-.9])
    b.face(cavity,[.965,.302,-.032],[1.083,.67,.83],[1.058,.345,.862],[1.01,.312,.43])
    b.face(coat,[1.083,.67,.83],[1.058,.345,.862],[1.082,.31,.91],[1.094,.749,.91])
    b.strips([
      [-.869,1.021,.609],[-.76,.991,.624],[-.56,.971,.648],[.12,.981,.698],
      [.58,1.024,.762],[.882,1.081,.827]
    ].map(([z,x,y])=>[[x+.003,y,z],[x,y-.069,z]]),pearl)
    b.strips([
      [-.864,1.012,.518],[-.76,.982,.526],[-.56,.961,.543],[.12,.971,.594],
      [.58,1.013,.66],[.773,1.059,.694]
    ].map(([z,x,y])=>[[x,y,z],[x-.002,y-.025,z]]),pearl)
    b.prism(carbon,[0,.053,0],[.79,.109,-2.32],[1.039,.11,-2.30],[1.096,.111,-1.864],[.792,.111,-1.922])
    b.face(carbon,[1.043,.161,-2.29],[1.097,.163,-1.886],[1.095,.284,-1.951])
    // Wing mirror stem and swept shell.
    b.prism(carbon,[0,.03,0],[.81,.792,-.597],[1.097,.858,-.495],[1.114,.85,-.402],[.81,.792,-.5])
    b.prism(coat,[0,.02,-.136],[1.014,.849,-.384],[1.211,.875,-.375],[1.195,.942,-.332],[1.038,.936,-.344])
    b.face(steel,[1.039,.866,-.379],[1.191,.888,-.37],[1.187,.932,-.33],[1.044,.922,-.34])
    if (detailed) {
      b.face(carbon,[.996,.811,.335],[1.017,.829,.557],[1.022,.793,.548],[1.001,.78,.372])
      b.face(steel,[1,.803,.352],[1.018,.819,.526],[1.019,.806,.522],[1.004,.788,.371])
      // Slotted brake duct with a bright lip beside the rear wheel.
      for (let i=0; i<3; i++) {
        const z=.55+i*.091, y=.39+i*.039
        b.face(carbon,[1.036+i*.014,y+.098,z],[1.048+i*.014,y+.128,z+.054],
          [1.04+i*.014,.358,z+.043],[1.031+i*.014,.351,z-.021])
      }
      mark(b,(x,y)=>[.956+.033*y,.326+.111*y,-.38+side*.179*(.5-x)])
      // Bonnet extractors.
      for (let i=0;i<3;i++) {
        const z=-1.73+i*.096, h=.68+i*.009
        b.face(carbon,[.435,h,z],[.579,h+.049,z-.06],[.58,h+.053,z+.006],[.439,h+.008,z+.055])
      }
    }
  }
  b.side=1
  b.face(cavity,[-.82,.15,-2.26],[.82,.15,-2.26],[.82,.15,2.22],[-.82,.15,2.22])
  canopy(b,coat,detailed)
}

// [z, roof height, roof half-width, bottom width, belt line height]
const roof = [
  [-1.066,.711,.637,.72,.715],[-.932,.813,.659,.783,.752],
  [-.326,1.148,.624,.845,.767],[-.164,1.211,.618,.853,.779],
  [-.089,1.232,.617,.851,.783],[.129,1.253,.624,.85,.787],
  [.551,1.26,.621,.858,.817],[.674,1.247,.616,.86,.819],
  [.864,1.191,.61,.867,.841],[1.48,.962,.617,.844,.878],[1.721,.853,.648,.78,.865],
]
function canopy(b:Panels, coat:Paint, detailed:boolean) {
  const top = (s:number[][]):Point[][] => s.map(([z,h,w])=>[
    [0,h+.021,z],[.114,h+.021,z],[.325,h+.017,z],[.355,h+.016,z],
    [.398,h+.015,z],[w-.044,h+.003,z],[w,h-.012,z],
  ])
  for (const side of [-1,1]) {
    b.side = side
    const line = side===1 ? pearl : coat
    b.strips(top(roof.slice(0,4)),glass,glass,glass,glass,glass,carbon)
    b.strips(top(roof.slice(3,8)),coat,line,coat,line,coat,coat)
    b.strips(top(roof.slice(7)),glass,glass,glass,glass,glass,carbon)
    const windowRows:Point[][] = roof.map(([z,h,w,x,y]) => [
      [w,h-.012,z],[w+.044,h-.041,z],[w+.06,h-.073,z],[x-.018,y+.043,z],[x,y,z],[x-.033,y-.098,z],
    ])
    b.strips(windowRows.slice(0,2),coat,coat,coat,coat,coat)
    b.strips(windowRows.slice(1,8),coat,carbon,glass,carbon,coat)
    b.strips(windowRows.slice(7),coat,coat,coat,coat,coat)
    b.face(carbon,[.852,.851,.608],[.852,.851,.672],[.68,1.181,.65],[.68,1.181,.586])
    if (detailed) {
      for (let i=0;i<3;i++) {
        const z = 1.099 + .12*i, h=1.141-.045*i
        b.prism(carbon,[0,.012,0],[0,h,z],[.6,h-.035,z],[.6,h-.052,z+.061],[0,h-.018,z+.061])
      }
    }
  }
  b.side=1
}

export function wing(b:Panels, coat:Paint, detailed:boolean) {
  for(const s of [-1,1]) {
    b.side=s
    b.prism(carbon,[.05,0,0],[.531,.892,1.688],[.531,.88,1.917],[.531,1.211,2.037],[.531,1.205,1.924])
    b.prism(steel,[.006,0,0],[.582,.94,1.797],[.582,.945,1.849],[.582,1.201,1.998],[.582,1.198,1.962])
    b.strips([
      [0,1.213,1.817],[.58,1.223,1.863],[1.057,1.232,1.968],
    ].map(([x,y,z])=>[
      [x,y,z],[x,y+.027,z+.041],[x,y+.054,z+.249],[x,y+.026,z+.249],[x,y-.026,z+.041],[x,y,z],
    ]),carbon,carbon,steel,carbon,carbon)
    b.face(coat,[.78,1.263,1.972],[.844,1.264,1.985],[1.054,1.292,2.209],[.985,1.292,2.194])
    b.prism(coat,[.033,0,0],[1.05,1.184,1.885],[1.05,1.144,2.235],[1.05,1.346,2.258],[1.05,1.3,2.044])
    b.face(yellow,[1.084,1.209,1.927],[1.084,1.186,2.216],[1.084,1.218,2.22])
    if(detailed) {
      mark(b,(x,y)=>[1.085,1.226+.074*y,2.136+s*.117*(.5-x)])
      for(const z of [2.039,2.215]) b.face(alloy,[1.085,1.241,z],[1.085,1.249,z+.01],[1.085,1.24,z+.02],[1.085,1.23,z+.01])
    }
  }
  b.side=1
}
