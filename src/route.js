import {Vector3, MathUtils} from 'three'
import {desert,winter,hills,alpine} from './map.js'
import {padAt} from './desert-sites.js'
import {padAt as snowPad,homes as cabins,igloos,castles} from './winter-sites.js'
export const {clamp,lerp}=MathUtils
export const mix=lerp
export const TAU=Math.PI*2
export const LENGTH=24000, STAGE=4000, CHUNK=80, PAVE=4.25, RAIL=4.68
// Four lanes. Scenery is laid out against the original two-lane road: PAVE,
// RAIL and every lateral offset handed to roadPoint, sidePoint, groundPoint
// and terrainHeight are layout offsets. roadPoint widens that layout once:
// everything from the old painted edge line outward (shoulder, kerb, rails,
// verge and beyond) moves out by WIDEN, and the carriageway between the
// edge lines stretches to fill the new width. The car, traffic, tyre marks
// and the asphalt itself work in true metres through lanePoint.
export const WIDEN=3.5
const KNEE=3.937,STRETCH=(KNEE+WIDEN)/KNEE
export function lateral(l){return Math.abs(l)<KNEE?l*STRETCH:l+Math.sign(l)*WIDEN}
export function layout(x){return Math.abs(x)<KNEE+WIDEN?x/STRETCH:x-Math.sign(x)*WIDEN}
// Cross-fall, in true metres: the wider crown still drops 2.5 cm to the
// edge, so kerbs, verges and the old layout heights meet it unchanged.
export const CROWN=.00117*(4.585/(4.585+WIDEN))**2
// Painted lines and lane centres, in true metres.
export const EDGE_LINE=3.937+WIDEN, LANE_LINE=EDGE_LINE*.5, LANE_GAP=3.55
// The asphalt's lateral survey (one side, true metres). Kerbs start at the
// last cut, where the old 4.585 m edge used to be.
export const DECK=[0,1.9,LANE_LINE,5.58,3.96+WIDEN,4.585+WIDEN]
export const sections=hills?[
  {name:'Prati Alti',label:'High meadows',start:0},
  {name:'Riva Smeraldo',label:'Emerald lakes',start:4000},
  {name:'Bosco del Colle',label:'Hilltop forest',start:8000},
  {name:'Le Onde',label:'Rolling fields',start:12000},
  {name:'Cima Verde',label:'Hill station',start:16000},
  {name:'Valle Serena',label:'Valley of lakes',start:20000}
]:winter?[
  {name:'Les Sapins',label:'Fir woods',start:0},
  {name:'Lac Bleu',label:'Frozen lakes',start:4000},
  {name:'Saint Nicolas',label:'Christmas village',start:8000},
  {name:'Pic Blanc',label:'White peak',start:12000},
  {name:'Combe des Ours',label:'Igloo camp',start:16000},
  {name:'Lac des Etoiles',label:'Starlit lakes',start:20000}
]:desert?[
  {name:'Puerta del Sol',label:'Desert gate',start:0},
  {name:'Llano Seco',label:'Dry plain',start:4000},
  {name:'Los Adobes',label:'Sand houses',start:8000},
  {name:'Roca Roja',label:'Red rock flats',start:12000},
  {name:'Mesa Alta',label:'High mesa',start:16000},
  {name:'Valle del Ocaso',label:'Sunset valley',start:20000}
]:[
  {name:'Lago di Sera',label:'Lakeside',start:0},
  {name:'Bosco Verde',label:'Old forest',start:4000},
  {name:'San Luca',label:'The villages',start:8000},
  {name:'Val di Rocca',label:'Upper valley',start:12000},
  {name:'Passo delle Aquile',label:'Mountain pass',start:16000},
  {name:'Costa d’Oro',label:'Sunset coast',start:20000}
]
export const finishName=hills?'Riva Verde':winter?'Lac Polaire':desert?'Pozo Viejo':'Punta Stella'
// Mesa Seca, Col Blanc and Colline Verdi are open roads: no tunnels, bridges, villages,
// creeks or Strada forest. Their houses are scenery (desert-sites.js,
// winter-sites.js), not towns with kerbed streets.
export const tunnels=!alpine?[]:[[1472,1648],[5352,5512],[7112,7352],[10400,10560],[12912,13128],[14800,14944],[16312,16720],[19040,19144],[21136,21336],[22960,23152]]
export const bridges=!alpine?[]:[[712,1032],[2896,3128],[5896,6080],[8936,9312],[11304,11576],[14104,14456],[17832,18144],[19712,19928],[20600,20976],[22520,22704],[23592,23792]]
export const towns=!alpine?[]:[[2096,2392],[3248,3520],[7792,8544],[9632,9920],[10720,11112],[12128,12400],[15304,15648],[18640,18840],[21456,21920],[23232,23472]]
export const creeks=!alpine?[]:[[3720,4676],[4968,5264]]
export const forests=!alpine?[]:[[185,593],[1100,1440],[1730,1920],[2512,2776],[3696,5312],[5528,5856],[6224,7056],[7384,7624],[9440,9592],[11592,11960],[12600,12880],[13296,13904],[15016,15208],[15920,16200],[18360,18592],[19360,19648],[22064,22416]]
export const ranges=(d,arr,pad=0)=>{
  for(let i=0;i<arr.length;i++){
    const a=arr[i]
    if(d<a[0]-pad)return null
    if(d<=a[1]+pad)return a
  }
  return null
}
export function smooth(a,b,x){
  const f=clamp((x-a)/(b-a),0,1)
  return f*f*(3-2*f)
}
// From the middle of the road to the rail or kerb on one side (true metres).
export function roadWidth(d,side,rails){
  const deck=blend(d,bridges,6)
  const tunnel=blend(d,tunnels,7)
  // Without a lakeside barrier the open roads are kerbed on both sides.
  const ordinary=side<0&&alpine?RAIL-.033:PAVE+.135
  // Layout widths, moved out with the kerbs and rails to the four-lane road.
  return WIDEN+ordinary+deck*(PAVE+.057-ordinary)+tunnel*(4.405-ordinary)+(rails?.offset(d,side)??0)
}
/** the narrowest the road gets on that side over the next `reach` metres: tunnels and bridges take a little off it */
export function widthAhead(d,side,rails,reach){
  let width=roadWidth(d,side,rails)
  for(let i=1;i<5;i++)width=Math.min(width,roadWidth(d+reach*i*.25,side,rails))
  return width
}
export function blend(d,list,pad){
  const m=ranges(d,list,pad)
  return m?smooth(-pad,0,Math.min(d-m[0],m[1]-d)):0
}
export function random(seed){
  let x=seed|0
  return ()=>{
    x=x+0x6d2b79f5|0
    let t=Math.imul(x^x>>>15,1|x)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
function hash(i){
  let k=Math.imul(i^0x51b7028f,0x68e31da4)
  k=Math.imul(k^(k>>>14),0x1b56c4e9)
  return ((k^k>>>13)>>>0)/2147483648-1
}
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),fx=smooth(0,1,x-i),fz=smooth(0,1,z-j)
  const k=i+j*9311
  return mix(mix(hash(k),hash(k+1),fx),mix(hash(k+9311),hash(k+9312),fx),fz)
}
export const stageAt=d=>clamp(Math.floor(d/STAGE),0,sections.length-1)
export function timeStr(t){
  if(!(t>=0)||!Number.isFinite(t))return '–:––.–––'
  const ms=Math.floor(t*1000+1e-6)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
// All world queries share the same arc length table. Positive offset is the uphill shoulder.
const pad=1600, size=LENGTH+pad*2+10
const X=new Float64Array(size), Z=new Float64Array(size), Y=new Float64Array(size),
      A=new Float64Array(size), K=new Float64Array(size), S=new Float64Array(size), B=new Float64Array(size)
const elevation=[
  [-1700,48],[-200,68],[0,62],[181,55],[530,61],[1130,85],[1600,67],[2270,34],[2690,25],[2970,39],[3500,20],[4040,38],
  [4700,71],[4960,68],[5540,95],[5910,121],[6400,99],[6760,103],[7350,57],[7800,26],[8400,11],[8750,24],[9170,29],[9610,18],[10106,36],[10740,62],[11060,65],[11450,88],[11720,79],[12410,117],
  [13190,174],[13600,185],[14180,217],[14600,198],[15500,267],[15940,289],[16380,322],[16700,338],[17440,354],[18000,326],[18300,301],[18880,278],[19400,242],[19770,214],[20100,222],[20600,184],[21030,163],[21440,135],[22040,119],[22540,83],[23010,75],[23400,47],[23870,58],[24180,65],[25700,72]
]
function sampleSpline(points,d,i){
  const [a,y]=points[i], [b,t]=points[i+1], [c,r]=points[Math.max(0,i-1)], [e,q]=points[Math.min(i+2,points.length-1)]
  const f=(d-a)/(b-a)
  const m0=(t-r)*(b-a)/(b-c),m1=(q-y)*(b-a)/(e-a)
  return mix(y,t,f*f*(3-2*f))+f*(1-f)*((1-f)*m0-f*m1)
}
const initHeading=[[-1700,0],[-440,-.16],[-189,.31],[-76,-.028],[-12,-.009],[5,.007],[73,.395],[105,.48],[190,-.281],[235,-.336],[317,.385],[376,.416],[468,-.174],[552,-.465],[661,.199],[721,.192],[851,-.354],[999,-.196]]
// The open roads (Mesa Seca, Col Blanc): straights joined by smooth bends.
// Each bend eases in and out (zero curvature at both ends) and the heading
// stays within ±0.6 rad, so the road always runs north and the terrain rows
// never fold.
const desertRoad={
  seed:0x3e5d17,straight:[360,520,260,380,300,440],turn:[.14,.46],tightOdds:[.16,.2,.3,.36,.3,.34],
  tight:[92,118],wide:[230,560],flick:.24,flickRadius:[150,260],
  elev:{start:38,step:[430,640],jump:21,lo:24,hi:78},
  // The familiar roll of a desert highway: long swells and short dips.
  roll:d=>.95*Math.sin(.0157*d+1.1)+.52*Math.sin(.0411*d+.3)
}
// Col Blanc winds more and climbs higher, between frozen lakes and the
// mountain walls, with shorter straights and more tight bends.
const winterRoad={
  seed:0x5a0f2b,straight:[250,210,300,190,230,260],turn:[.16,.42],tightOdds:[.3,.34,.28,.4,.42,.32],
  tight:[104,110],wide:[210,430],flick:.3,flickRadius:[140,220],
  // Climbs to Pic Blanc, drops into Combe des Ours, then down to the lakes.
  elev:{start:62,step:[380,520],jump:22,lo:-24,hi:24,
    trend:[[-1700,58],[0,62],[4000,84],[8000,118],[12000,172],[15200,226],[17600,196],[20000,184],[24000,142],[26500,140]]},
  roll:d=>.6*Math.sin(.0143*d+.4)+.3*Math.sin(.039*d+1.3)
}
// Colline Verdi snakes over the fields in S-bends: short straights, a
// flick back after most bends, and long climbs onto the forested tops.
const hillsRoad={
  seed:0x6b3e91,straight:[210,170,230,190,160,220],turn:[.18,.4],tightOdds:[.22,.26,.3,.28,.34,.26],
  tight:[112,104],wide:[190,360],flick:.55,flickRadius:[130,190],
  // Up to the hill station at Cima Verde, then down to the valley of lakes.
  elev:{start:70,step:[360,480],jump:22,lo:-22,hi:22,
    trend:[[-1700,66],[0,70],[4000,96],[8000,142],[12000,130],[16000,198],[18600,214],[21200,154],[24000,120],[26500,118]]},
  // Fields roll under the road in long, low waves.
  roll:d=>1.5*Math.sin(.0068*d+.4)+.6*Math.sin(.0181*d+2.1)
}
function openProfile(cfg){
  const rng=random(cfg.seed)
  const nodes=[[-pad-20,0],[-150,0],[90,0]]
  let d=90,a=0
  const push=(span,b)=>{d+=span;nodes.push([d,b]);a=b}
  while(d<LENGTH+pad+60){
    const sec=stageAt(d)
    push(cfg.straight[sec]*(.4+rng()*1.3),a)
    let turn=(rng()<.5?-1:1)*(cfg.turn[0]+rng()*cfg.turn[1])
    if(Math.abs(a+turn)>.58)turn=-turn
    const b=clamp(a+turn,-.6,.6)
    const tight=rng()<cfg.tightOdds[sec]
    const radius=tight?cfg.tight[0]+rng()*cfg.tight[1]:cfg.wide[0]+rng()*cfg.wide[1]
    push(Math.max(70,Math.abs(b-a)*radius*1.5),b)
    // Now and then the road flicks straight back the other way.
    if(rng()<cfg.flick){
      const c=clamp(-b*.35+(rng()-.5)*.2,-.6,.6)
      push(Math.max(70,Math.abs(c-b)*(cfg.flickRadius[0]+rng()*cfg.flickRadius[1])*1.5),c)
    }
  }
  const {start,step,jump,lo,hi:top,trend}=cfg.elev
  const elev=[[-pad-20,start]]
  // With a trend, the walk is an offset from it rather than the height.
  const base=e=>{
    if(!trend)return 0
    let i=0
    while(i<trend.length-2&&e>trend[i+1][0])i++
    const [a,y0]=trend[i],[b,y1]=trend[i+1]
    return mix(y0,y1,smooth(a,b,e))
  }
  for(let e=-pad-20,y=trend?0:start;e<LENGTH+pad+900;){
    e+=step[0]+rng()*step[1]
    y=clamp(y+(rng()-.5)*jump,lo,top)
    elev.push([e,base(e)+y])
  }
  let gi=0,hi=0
  for(let i=0;i<size;i++){
    const d=i-pad
    while(d>nodes[gi+1][0])gi++
    while(d>elev[hi+1][0])hi++
    const [d0,a0]=nodes[gi],[d1,a1]=nodes[gi+1]
    A[i]=mix(a0,a1,smooth(d0,d1,d))
    Y[i]=sampleSpline(elev,d,hi)+cfg.roll(d)
  }
}
function buildPath(){
  if(desert)openProfile(desertRoad)
  else if(winter)openProfile(winterRoad)
  else if(hills)openProfile(hillsRoad)
  else alpineProfile()
  for(let i=1;i<size;i++){
    const theta=(A[i-1]+A[i])*.5
    const len=Math.sqrt(1-(Y[i]-Y[i-1])**2)
    X[i]=X[i-1]+Math.sin(theta)*len;Z[i]=Z[i-1]-Math.cos(theta)*len
  }
  for(let i=1;i<size-1;i++){
    S[i]=(Y[i+1]-Y[i-1])*.5
    K[i]=(A[i+1]-A[i-1])*.5
    B[i]=clamp((A[Math.min(size-1,i+15)]-A[Math.max(0,i-15)])*-.114,-.065,.065)
  }
  const ox=X[pad],oz=Z[pad]
  for(let i=0;i<size;i++){X[i]-=ox;Z[i]-=oz}
}
function alpineProfile(){
  const nodes=initHeading.slice()
  const rng=random(0xd66e21)
  let d=999,a=-.196
  while(d<LENGTH+pad+20){
    const sec=stageAt(d)
    const twist=[.9,.93,.84,1.04,1.16,.90][sec]
    const b=rng()>.73?a*.48+(rng()-.5)*.51:-Math.sign(a||1)*(.15+rng()*.57)*twist
    const span=Math.max(Math.abs(a-b)*[118,107,132,100,86,111][sec],(74+rng()**2*125)/twist)
    d+=span
    nodes.push([d,b]);a=b
    if(rng()<.21){
      d+=28+26*rng()
      a*=.945; nodes.push([d,a])
    }
  }
  let gi=0,hi=0
  for(let i=0;i<size;i++){
    const d=i-pad
    while(d>nodes[gi+1][0])gi++
    while(d>elevation[hi+1][0])hi++
    A[i]=sampleSpline(nodes,d,gi)
    Y[i]=sampleSpline(elevation,d,hi)+1.55*Math.sin(.019*d+.16)+.8*Math.sin(.0083*d+.51)+.117*Math.sin(d*.047)
  }
}
buildPath()
const get=(data,d)=>{const a=clamp(d+pad,1,size-3),i=Math.floor(a);return mix(data[i],data[i+1],a-i)}
export const heading=d=>get(A,d), grade=d=>get(S,d), altitude=d=>get(Y,d), curve=d=>get(K,d), bank=d=>get(B,d)
// True metres across the carriageway.
export function lanePoint(d,l=0,h=0,target=new Vector3()){
  const a=heading(d)
  return target.set(get(X,d)+l*Math.cos(a),get(Y,d)+h+l*bank(d),get(Z,d)+l*Math.sin(a))
}
// Layout offsets, widened for four lanes (see WIDEN).
export function roadPoint(d,l=0,h=0,target=new Vector3()){
  return lanePoint(d,lateral(l),h,target)
}
// Artist files bake world positions beside the two-lane road. Find the
// station square to a point (search a window, then refine), and move that
// point out exactly as roadPoint moves a layout offset at that station.
const foot=new Vector3()
export function stationOf(x,z,lo=-200,hi=LENGTH+200,step=8){
  let best=lo,far=Infinity
  for(let d=lo;d<=hi;d+=step){
    lanePoint(d,0,0,foot)
    const r=(x-foot.x)**2+(z-foot.z)**2
    if(r<far){far=r;best=d}
  }
  let d=best
  for(let i=0;i<6;i++){
    lanePoint(d,0,0,foot)
    const a=heading(d)
    const next=clamp(d+(x-foot.x)*Math.sin(a)-(z-foot.z)*Math.cos(a),best-step,best+step)
    if(Math.abs(next-d)<.0005){d=next;break}
    d=next
  }
  return d
}
// Refine a station from a nearby seed (for large, coherent vertex sets).
export function stationNear(x,z,seed){
  let d=seed
  for(let i=0;i<5;i++){
    lanePoint(d,0,0,foot)
    const a=heading(d),step=(x-foot.x)*Math.sin(a)-(z-foot.z)*Math.cos(a)
    d+=step
    if(Math.abs(step)<.0005)break
  }
  return d
}
// The ground under a world point before and after the road widened: the
// terrain there now comes from a layout offset WIDEN nearer the road.
export function groundChange(x,z,d){
  lanePoint(d,0,0,foot)
  const a=heading(d)
  const l=(x-foot.x)*Math.cos(a)+(z-foot.z)*Math.sin(a)
  return {before:narrowHeight(d,l),after:terrainHeight(d,layout(l))}
}
export function widenWorld(array,i,d){
  lanePoint(d,0,0,foot)
  const a=heading(d),c=Math.cos(a),s=Math.sin(a)
  const l=(array[i]-foot.x)*c+(array[i+2]-foot.z)*s
  const shift=lateral(l)-l
  // Rise as the verge does (widenRise), fading out at the lake level.
  array[i]+=shift*c;array[i+1]+=shift*bank(d)*clamp((array[i+1]+7)/2,0,1);array[i+2]+=shift*s
  return shift
}
// Move a rigid landmark out with the ground beside it. Waterside sites keep
// their height so the piers and moorings stay on the lake.
export function widenAnchor(position,lo,hi,level=false){
  const at=position.toArray(),y=at[1]
  widenWorld(at,0,stationOf(at[0],at[2],lo,hi,4))
  if(level)at[1]=y
  return position.fromArray(at)
}
export function direction(d,target=new Vector3()){
  const a=heading(d)
  return target.set(Math.sin(a),grade(d),-Math.cos(a)).normalize()
}
export function sidePoint(d,l,h=0,target=new Vector3()){
  const limited=clamp(l,-32,32)
  roadPoint(d,limited,h,target)
  target.x+=l-limited
  return target
}
export const creekExtent=d=>blend(d,creeks,31)
export const creekWidth=d=>10.84+1.38*noise(d*.034,932)+.516*noise(d*.093,388)
// Sample the longitudinal profile through a monotone warp. Closely
// spaced contours form little pools and rapids without reversing the flow.
const creekLevel=d=>altitude(d+1.538*Math.sin(.45*d)+.171*Math.sin(1.34*d))-.388+bank(d)*5.25
// The bed beside the four lanes rises with the verge (widenRise).
export const creekHead=d=>creekLevel(d)+bank(d)*WIDEN
// Uneven banks left by the plough. Their height also controls the snow
// coverage in the ground material. Keep the kerbs and bridge joints clear.
export function drift(d,l){
  if(!alpine||d<16732||d>18344)return 0
  const width=Math.abs(l)
  if(width<4.53||width>8.38)return 0
  const verge=smooth(4.53,5.25,width)*(1-smooth(5.41,8.38,width))
  const line=smooth(16732,16926,d)*(1-smooth(17980,18344,d))*(1-blend(d,bridges,35))
  const pile=noise(d*.056,Math.sign(l)*8+.047*width)+.313*noise(d*.311,l*.651)
  return (.023+.287*smooth(-.223,.794,pile))*line*verge
}
const dune=new Vector3()
// Mesa Seca: a shallow swale beside each shoulder, a rolling sand floor with
// cacti, then gravel fans and low ridges rising toward the ranges. House
// pads are levelled (desert-sites.js).
function desertHeight(d,l){
  const a=Math.max(0,Math.abs(l)-PAVE)
  const gradeBias=bank(d)*lateral(clamp(l,-32,32))
  const {x,z}=sidePoint(d,l,0,dune)
  const far=Math.abs(l)
  const swale=-.42*smooth(.5,3.2,a)*(1-smooth(5.5,13,a))
  const floor=1.9*noise(x*.0093,z*.0093)+.8*noise(x*.027+5.3,z*.027)+.24*noise(x*.093,z*.093+2.1)
  const fan=smooth(110,430,far)*(8+23*smooth(-.35,.75,noise(x*.0021+3.7,z*.0021-1.2)))
  const ridge=smooth(60,170,far)*Math.max(0,noise(x*.0068-4.1,z*.0068+8.3)-.16)*27
  const pad=padAt(d,l)
  const h=swale+smooth(4,26,a)*(floor+.62)*(1-.88*pad)+(fan+ridge)*(1-pad)
  return altitude(d)+gradeBias-.038+smooth(0,.84,a)*h
}
// Col Blanc: plough banks along both shoulders, rolling snowfields with the
// fir woods, then mountain walls that close in or open into wide valleys.
// Cabin and igloo pads are levelled (winter-sites.js); lakes sit in their
// own flattened hollows.
const snowAt=new Vector3()
function winterRaw(d,l){
  const a=Math.max(0,Math.abs(l)-PAVE),far=Math.abs(l),side=l<0?-1:1
  const gradeBias=bank(d)*lateral(clamp(l,-32,32))
  const {x,z}=sidePoint(d,l,0,snowAt)
  const berm=(.42+.3*noise(d*.09,side*31))*smooth(.6,1.8,a)*(1-smooth(2.8,5.4,a))
  const ditch=-.3*smooth(4.6,7,a)*(1-smooth(9,16,a))
  const floor=2.1*noise(x*.0081,z*.0081)+.85*noise(x*.023+5.3,z*.023)+.24*noise(x*.083,z*.083+2.1)
  // 0 in an open valley, 1 where the mountain wall comes down to the road.
  const wall=smooth(-.45,.55,noise(d*.00105+side*7.7,side*3.1))
  const slope=smooth(60,450,far)*(16+118*wall)*(.75+.25*noise(x*.0031,z*.0031))
  const crag=smooth(140,380,far)*Math.max(0,noise(x*.0059-4.1,z*.0059+8.3)-.1)*(18+30*wall)
  const pad=snowPad(d,l)
  const h=berm+ditch+smooth(5,26,a)*(floor+.9)*(1-.9*pad)+(slope+crag)*(1-pad)
  return altitude(d)+gradeBias-.038+smooth(0,.84,a)*h
}
// Colline Verdi: a soft grass shoulder and a shallow swale, then smooth
// rolling fields. The road runs along the hillsides, so one side climbs
// while the other falls away, and forested tops rise farther out. Lakes
// sit in their own flattened hollows, as on Col Blanc.
const fieldAt=new Vector3()
// 0 on open grass, 1 on a hilltop crowned with forest (hills-grove.js).
export function hilltop(x,z){
  return smooth(-.12,.5,noise(x*.0019+5.1,z*.0019-3.3)+.3*noise(x*.0063-1.7,z*.0063+8.2))
}
function hillsRaw(d,l){
  const a=Math.max(0,Math.abs(l)-PAVE),far=Math.abs(l),side=l<0?-1:1
  const gradeBias=bank(d)*lateral(clamp(l,-32,32))
  const {x,z}=sidePoint(d,l,0,fieldAt)
  const verge=.14*smooth(.4,1.6,a)*(1-smooth(2.4,4.2,a))
  const swale=-.32*smooth(3.4,5.6,a)*(1-smooth(7.5,13,a))
  const swell=8.5*noise(x*.0046,z*.0046)+3.2*noise(x*.0121+3.1,z*.0121-2.7)+.6*noise(x*.034,z*.034+1.3)
  // The same field leans the valley: uphill on one side, downhill on the other.
  const lean=side*noise(d*.00085+2.3,4.9)
  const across=smooth(10,170,far)*(9+24*lean)
  const tops=smooth(70,330,far)*(14+66*hilltop(x,z))
  const h=verge+swale+smooth(5,30,a)*(swell+1.1)+across+tops
  return altitude(d)+gradeBias-.038+smooth(0,.84,a)*h
}
// Lakes are ellipses in route coordinates with a wavy shore. r is 1 near
// the waterline; the water mesh (winter.js) reaches a little further and
// hides under the bank.
export const lakes=[]
export function lakeRadius(k,d,l){
  const u=(d-k.d)/k.rd,v=(l-k.l)/k.rl
  const th=Math.atan2(v,u)
  return Math.hypot(u,v)/(1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2]))
}
const lakeSpread=2.3,lakeLobe=1.26
function lakeShape(k,h,d,l){
  const r=lakeRadius(k,d,l)
  if(r>=lakeSpread)return h
  // Flatten a hollow around the water, but never near the road.
  const w=(1-smooth(1.12,lakeSpread,r))*smooth(6,14,Math.abs(l))
  h=mix(h,k.level+.5,w)
  const bed=k.level-.4-k.depth*(1-smooth(0,.9,r))
  return mix(bed,h,smooth(.82,1.12,r))
}
// Smallest normalised lake radius at a station: below 1 is open water.
export function lakeAt(d,l){
  let best=9
  for(const k of lakes)if(d>k.lo&&d<k.hi)best=Math.min(best,lakeRadius(k,d,l))
  return best
}
const lakeRaw=hills?hillsRaw:winterRaw
function lakeHeight(d,l){
  let h=lakeRaw(d,l)
  for(const k of lakes)if(d>k.lo&&d<k.hi)h=lakeShape(k,h,d,l)
  return h
}
function placeLakes(){
  const rng=random(hills?0x7a4c2d:0x1ce1a7)
  const buildings=hills?[]:[...cabins,...igloos,...castles]
  // The green valleys hold more lakes beside the road than the snowy ones.
  const nearOdds=hills?.62:.5,gap=hills?[440,640]:[500,760]
  for(let d=380,tries=0;d<LENGTH+500;){
    // A rejected site gets two more tries at the same station.
    if(tries===0)d+=gap[0]+rng()*gap[1]
    tries=(tries+1)%3
    const near=rng()<nearOdds,side=rng()<.5?-1:1
    let rd,rl,l
    if(near){
      rd=40+rng()*55;rl=18+rng()*20
      l=side*(10+1.45*rl+rng()*14)
    }else{
      const c=105+rng()*150
      rd=100+rng()*160
      rl=Math.min(50+rng()*90,(455-c)/(lakeLobe*1.15),(c-40)/(lakeLobe*1.15))
      l=side*c
    }
    const k={d,l,rd,rl,ph:[rng()*TAU,rng()*TAU,rng()*TAU],depth:2.4+rng()*3.6,near}
    const reach=lakeSpread*lakeLobe
    k.lo=d-reach*rd;k.hi=d+reach*rd
    // Keep clear of the start line, cabins, igloos and earlier lakes.
    if(k.lo<60)continue
    if(buildings.some(b=>Math.hypot((b.d-d)/rd,(b.l-l)/rl)<lakeLobe*1.3+b.r*2/Math.min(rd,rl)))continue
    if(lakes.some(o=>Math.abs(o.d-d)<(o.rd+rd)*1.6&&Math.sign(o.l)===side))continue
    let lowest=Infinity,highest=-Infinity
    for(let i=0;i<=7;i++)for(let j=0;j<24;j++){
      const rho=i/7*1.25,th=j/24*TAU
      const R=1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2])
      const h=lakeRaw(d+Math.cos(th)*rho*R*rd,l+Math.sin(th)*rho*R*rl)
      lowest=Math.min(lowest,h);highest=Math.max(highest,h)
    }
    // A far lake perched on a steep wall would need a deep terrace cut.
    if(!near&&highest-lowest>48)continue
    k.level=lowest-.45
    lakes.push(k)
    tries=0
  }
}
if(winter||hills)placeLakes()
export function terrainHeight(d,l){
  if(winter||hills)return lakeHeight(d,l)
  if(desert)return desertHeight(d,l)
  const y=narrowHeight(d,l)
  return y+widenRise(d,l,y)
}
// The alpine relief keeps the shape it had beside the two-lane road, since
// baked meshes (crinale, riva, the cable car) were surveyed against it. Only
// the verge tilt follows the widened offsets, fading out at the lake level.
export function widenRise(d,l,y){
  const c=clamp(l,-32,32)
  return bank(d)*(lateral(c)-c)*clamp((y+7)/2,0,1)
}
const farAt=new Vector3()
export function narrowHeight(d,l){
  if(l< -32){
    // Continue the road section down to the actual water level. The old
    // profile resumed climbing offshore and was cut off at a constant
    // offset, leaving angular yellow wedges across the mouth of a bay.
    if(l<=-166)return -7
    const edge=narrowHeight(d,-32)
    if(edge<0)return -7
    const wood=blend(d,forests,76)
    const broad=noise(d*.0082,62.59),bay=noise(d*.021,19.36)
    const span=clamp(7+Math.pow(edge,.863)*1.32+wood*18+broad*18+bay*9,13,142)
    const x=-l-32
    const along=noise(d*.052,x*.039)+.47*noise(d*.119,x*.092)
    const f=(x+smooth(0,22,x)*(along*4.32+2.35*noise(d*.155,x*.182)))/span
    const rough=(3.47*along+7.82*broad+4.31*bay+2.64*noise(d*.029,x*.031))*smooth(0,13,x)
    // Shadowed ribs alternate with lower coves. Even in heavily wooded
    // areas the outermost points meet the lake on an irregular contour.
    const rib=1.-Math.abs(noise(.034*d+x*.006,x*.032))
    // Vertical curtains at the end of a gallery used to read as straight
    // triangular ramps across the lake. Interleave a short crest, steeper
    // joint faces and a longer foot of loose stone. The surface still
    // shares its first point with the regularly spaced verge survey.
    const cap=smooth(47,108,edge)
    const fault=noise(d*.031+x*.014,104.31+x*.022)
    const offset=.107*cap*fault+.041*noise(d*.137,x*.053)
    const front=f+offset*smooth(0,.26,f)
    const scar=.221*smooth(-.04,.261,front)+.493*smooth(.192,.424,front)+
               .213*smooth(.373,.767,front)+.073*smooth(.61,.931,front)
    const fall=mix(f,scar,.802*cap*smooth(0,7,x))
    const fluting=(rib-.558)*6.7+noise(d*.162,x*.263)*2.61
    const base=rough*(1.-smooth(.78,1.08,f))
    const shoulder=smooth(0,.157,f)*(1.-smooth(.54,1.,f))
    const y0=edge*(1.-fall)+base+shoulder*(rib*7.9-6.+cap*fluting*1.72)
    return mix(clamp(y0,-7,Math.max(6,edge+3)), -7, smooth(107,134,x))
  }
  const a=Math.max(0,Math.abs(l)-PAVE)
  const rocky=(noise(d/21,l/9)+.55*noise(d/7,l/3)+.2*noise(d/2,l/1.26))*Math.min(3.1,.07+a*.128)
  const viaduct=blend(d,bridges,24)
  const village=blend(d,towns,32)
  const wood=blend(d,forests,76)
  const cliff=blend(d,tunnels,35)
  const gradeBias=bank(d)*clamp(l,-32,32)
  let height
  if(l>0){
    const strength=.87+.31*Math.cos(d*.021)+.56*noise(d/83,15)
    height=.043+Math.max(0,a-.95)*(.78+.36*strength)*Math.max(.16,strength)
    height+=rocky+.14*noise(d*.24,l*.2)
    height+=smooth(.6,10,a)*cliff*11.6
    height=mix(height,Math.max(0,a-14)*1.07+.01+rocky*.16,village)
    if(d>3686&&d<5296&&l<21){
      const ext=creekExtent(d)
      if(ext>0){
        const end=creekWidth(d)
        const channel=smooth(5.03,6.55,l)*(1-smooth(end-1.62,end+.57,l))
        const flood=creekLevel(d)-altitude(d)-gradeBias-.44+rocky*.212
        const rise=.113+Math.max(0,l-end)*(.87+strength*.722)+rocky*.678
        const slope=mix(rise,height,smooth(end+2.35,20.,l))
        height=mix(height,mix(slope,flood,channel),ext*smooth(4.93,5.51,l))
      }
    }
  }else{
    const slope=1.09+.35*noise(d*.009,52)
    height=.01-Math.max(0,a-1.11)*slope+rocky
    height=mix(height,Math.max(0,a-1.32)*(.35+noise(d*.019,42)*.32)+rocky*1.29,wood*.98)
    height=mix(height,.01+rocky*.11-Math.max(0,a-14)*1.17,village*.78)
    height=mix(height,Math.max(0,a-.33)*1.41+rocky+11*smooth(.8,8,a),cliff)
  }
  const y=altitude(d)+gradeBias-.038+smooth(0,.84,a)*height+drift(d,l)
  // The cut under a bridge is full width beneath the deck. Farther
  // out, gullies meet it at oblique angles. Keep the abutments fixed.
  const west=smooth(10,32,-l)
  let notch=viaduct
  if(west&&ranges(d,bridges,56)){
    const swale=blend(d,bridges,39+12*noise(d*.038,l*.147))
    notch=mix(viaduct,swale,west)
  }
  let final=mix(y,Math.min(-3,y-51),notch)
  if(l>25){
    const c=Math.min(l,32),p=lanePoint(d,c,0,farAt)
    p.x+=l-c
    const n=noise(p.x*.006,p.z*.006)
    const far=altitude(d)+10+Math.min(126,l*.433)*(.68+.56*n)+noise(d*.019,l*.052)*6
    final=mix(final,far,smooth(25,84,l))
  }
  if(l< -29)final-=(-(l+29)/54)*Math.max(0,final+5)*.81
  return final
}
export function groundPoint(d,l,h=0){
  const v=sidePoint(d,l);v.y=terrainHeight(d,l)+h
  return v
}
export function tunnelShade(d){
  const m=ranges(d,tunnels,9)
  return m?smooth(-7,9,Math.min(d-m[0],m[1]-d)):0
}
