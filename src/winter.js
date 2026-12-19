// Col Blanc scenery on top of the forest: the trimmings of the Christmas
// trees, snowy bushes, snowmen, snow-roofed cabins, igloos of snow and of
// ice, ice and stone castles, and the frozen lakes. Everything here is
// built from code; no model files. The trees and rocks themselves are
// Strada's forest, planted by winter-grove.js and snowed on in
// vegetation.js; the snowy ranges come from light.js and route.js.
//
// Buildings and bushes stream with the road in 80 m chunks and are drawn
// as instances (scenery-kit.js). Each chunk is seeded by its index, so a
// stretch of road always looks the same. Building sites come from
// winter-sites.js and the lakes from route.js, both shared with the terrain.
import * as T from 'three'
import {common,skyFunctions} from './light.js'
import {CHUNK,LENGTH,sidePoint,roadPoint,terrainHeight,random,noise,smooth,lakes,lakeAt} from './route.js'
import {homes,igloos,castles,padAt} from './winter-sites.js'
import {xmasIn,crownRadius} from './winter-trees.js'
import {V,TAU,Mesher,frame,box,cylinder,ellipsoid,lerp3,AHEAD,tintFor,ChunkScenery} from './scenery-kit.js'

// Vertex colour alpha: 0 fixed colour, 1 takes the instance tint,
// 2 glows (lit windows, lanterns, the star), 3 glows and twinkles.
const GLOW=2,TWINKLE=3
const snowWhite=[.9,.93,.96]
const scaled=(x,y,z,sx,sy,sz,yaw=0,pitch=0,roll=0)=>frame(x,y,z,yaw,pitch,roll).scale(new V(sx,sy,sz))

// ---------------------------------------------------------------- trees
// The trees themselves are Strada's forest (winter-grove.js). Christmas
// trees are its fir with these decorations on top: baubles, a spiral of
// twinkling lights and a star, laid out on the fir's measured crown in
// the model's own units, so one instance matrix fits tree and trimmings.
const baubleColours=[[.78,.06,.05],[.95,.7,.16],[.12,.3,.85],[.8,.82,.86],[.7,.08,.38]]
const lightColours=[[1,.86,.55],[1,.25,.18],[.35,1,.42],[.35,.6,1],[1,.85,.25]]
// Decorations are built for a tree whose crown is 1.4 times wider than
// its height scale; the y radii undo the instance's sideways stretch.
const wide=1.4
function decorations(seed){
  const m=new Mesher(),rng=random(seed)
  const ball=(x,y,z,r,c,mask,seg=6,rings=4)=>ellipsoid(m,scaled(x,y,z,r,r*wide,r),seg,rings,()=>c,mask)
  for(let k=0;k<46;k++){
    const y=3+rng()*15.4,a=rng()*TAU,r=crownRadius(y)*(.78+rng()*.12)
    ball(Math.cos(a)*r,y,Math.sin(a)*r,.3+rng()*.12,baubleColours[Math.floor(rng()*baubleColours.length)],0)
  }
  // Five turns of lights from the lowest branches to the crown.
  for(let k=0;k<90;k++){
    const t=k/90,y=2.8+t*16.6,a=t*TAU*5
    const r=crownRadius(y)*.9+.12
    ball(Math.cos(a)*r,y,Math.sin(a)*r,.15,lightColours[k%lightColours.length],TWINKLE,4,3)
  }
  // The star: two crossed five-point stars so it reads from any side.
  for(const yaw of [0,Math.PI/2]){
    const mat=frame(0,21.3,0,yaw)
    const centre=m.v(new V(0,0,0).applyMatrix4(mat),[1,.82,.3],GLOW)
    const pts=[]
    for(let j=0;j<10;j++){
      const a=Math.PI/2+j/10*TAU,r=j%2?.36:.9
      pts.push(m.v(new V(Math.cos(a)*r/wide,Math.sin(a)*r,0).applyMatrix4(mat),[1,.86,.36],GLOW))
    }
    for(let j=0;j<10;j++)m.idx.push(centre,pts[j],pts[(j+1)%10])
  }
  return m.geometry()
}
// A low bush buried in snow, a little green showing on its flanks.
function bush(seed){
  const rng=random(seed),m=new Mesher()
  const blobs=2+Math.floor(rng()*3)
  for(let k=0;k<blobs;k++){
    const a=rng()*TAU,r=k?.45+rng()*.45:0,s=.5+rng()*.45
    const green=lerp3([.09,.14,.09],[.18,.2,.12],rng())
    const tone=t=>t>.55?snowWhite:t>.35?lerp3(green,snowWhite,.4):green
    ellipsoid(m,scaled(Math.cos(a)*r,s*.4,Math.sin(a)*r,s,s*.72,s*(.85+rng()*.3)),8,5,tone,1,.22,rng)
  }
  return m.geometry()
}
// ------------------------------------------------------------ buildings
const logWall=[.42,.27,.16],stoneBase=[.45,.44,.43],eaves=[.23,.15,.1],trim=[.88,.87,.83],
  redWall=[.55,.13,.1],doorWood=[.28,.17,.1],windowGlow=[1,.76,.4],frameDark=[.2,.13,.08]
// Gable roof over a w (along the ridge) by dep footprint whose walls are h
// high. The upper face of each slab is snow; ridge along local x.
function roof(m,cx,cz,w,dep,h,pitch,over,yaw=0,thick=.32){
  const run=dep/2+over,len=run/Math.cos(pitch)
  const ridge=h+dep/2*Math.tan(pitch)+thick*.5
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const side of [-1,1]){
    // Slab centre in roof space, then turned by yaw about the footprint.
    const lz=side*run/2,ly=ridge-run*Math.tan(pitch)/2
    box(m,frame(cx+lz*s,ly,cz+lz*c,yaw,side*pitch),w/2+over*.6,thick/2,len/2,eaves,0,snowWhite)
  }
  return ridge
}
function gable(m,cx,cz,w,dep,h,pitch,colour,yaw=0){
  const c=Math.cos(yaw),s=Math.sin(yaw),peak=h+dep/2*Math.tan(pitch)
  const at=(x,y,z)=>new V(cx+x*c+z*s,y,cz-x*s+z*c)
  for(const side of [-1,1]){
    const x=side*w/2
    const a=m.v(at(x,h,-dep/2),colour,1),b=m.v(at(x,h,dep/2),colour,1),p=m.v(at(x,peak,0),colour,1)
    if(side>0)m.idx.push(a,p,b);else m.idx.push(a,b,p)
  }
}
// A lit window on the face of a wall: dark frame, warm glowing pane.
function windowLit(m,x,y,z,w,h,face=1,frameColour=frameDark,axis='z'){
  if(axis==='z'){
    box(m,frame(x,y,z+face*.03),w/2+.08,h/2+.08,.04,frameColour,0)
    box(m,frame(x,y,z+face*.07),w/2,h/2,.02,windowGlow,GLOW)
    box(m,frame(x,y,z+face*.1),.035,h/2,.02,frameColour,0)
  }else{
    box(m,frame(x+face*.03,y,z),.04,h/2+.08,w/2+.08,frameColour,0)
    box(m,frame(x+face*.07,y,z),.02,h/2,w/2,windowGlow,GLOW)
    box(m,frame(x+face*.1,y,z),.02,h/2,.035,frameColour,0)
  }
}
function door(m,x,z,w=1,h=2.05,colour=doorWood){
  box(m,frame(x,h/2,z+.04),w/2+.07,h/2+.06,.04,frameDark,0)
  box(m,frame(x,h/2,z+.08),w/2,h/2,.03,colour,0)
}
function chimney(m,x,y,z,h){
  box(m,frame(x,y+h/2,z),.38,h/2,.38,stoneBase,0,snowWhite)
  box(m,frame(x,y+h+.08,z),.46,.08,.46,[.3,.29,.28],0,snowWhite)
}
// Twinkling eave lights along the front of a roof.
function eaveLights(m,x0,x1,y,z,count){
  for(let k=0;k<count;k++){
    const t=k/(count-1),c=lightColours[k%lightColours.length]
    ellipsoid(m,scaled(x0+(x1-x0)*t,y-.08*Math.sin(t*Math.PI*4)**2,z,.06,.07,.06),4,3,()=>c,TWINKLE)
  }
}
function woodpile(m,x,z,w){
  box(m,frame(x,.45,z),w/2,.45,.4,[.42,.3,.2],0,snowWhite)
  box(m,frame(x,.92,z),w/2+.1,.05,.5,eaves,0,snowWhite)
}
// Snow banked against the walls, round the whole footprint.
function drifts(m,w,dep,rng){
  for(const [x,z,sx,sz] of [[0,dep/2+.25,w/2,.5],[0,-dep/2-.25,w/2,.5],[w/2+.25,0,.5,dep/2],[-w/2-.25,0,.5,dep/2]])
    ellipsoid(m,scaled(x,0,z,sx+.3,.35+rng()*.2,sz+.3),10,4,()=>snowWhite,0,.08,rng)
}
// Six cabins. The front (+z) faces the road; footprints stay within
// about 9 by 7 m to fit the pads in winter-sites.js.
function cabin(variant){
  const m=new Mesher(),rng=random(4100+variant*37)
  if(variant===0){
    // Log cabin with a stone footing, porch light and eave lights.
    const w=7.2,dep=5.6,h=2.7
    box(m,frame(0,.25,0),w/2+.06,.3,dep/2+.06,stoneBase,0)
    box(m,frame(0,h/2+.1,0),w/2,h/2,dep/2,logWall,1)
    gable(m,0,0,w,dep,h+.1,.62,logWall)
    const ridge=roof(m,0,0,w,dep,h+.1,.62,.65)
    chimney(m,2.2,ridge-1.4,-.6,1.9)
    door(m,-1.4,dep/2)
    windowLit(m,1.2,1.5,dep/2,1.2,.95)
    windowLit(m,w/2,1.5,0,1.1,.9,1,frameDark,'x')
    windowLit(m,-w/2,1.5,0,1.1,.9,-1,frameDark,'x')
    box(m,frame(-1.4,2.4,dep/2+.2),.09,.09,.09,windowGlow,GLOW)
    eaveLights(m,-w/2-.3,w/2+.3,h+.05,dep/2+.62,18)
    woodpile(m,-w/2-.8,-.6,2.4)
    drifts(m,w,dep,rng)
  }else if(variant===1){
    // A-frame chalet: the roof reaches the ground; glass gable to the road.
    const w=6.6,dep=8,pitch=1.02,h=.4
    box(m,frame(0,.2,0),w/2-.1,.2,dep/2-.1,stoneBase,0)
    roof(m,0,0,dep,w,h,pitch,.35,Math.PI/2,.34)
    const peak=h+w/2*Math.tan(pitch)
    // Front and back gables, the front one mostly glass.
    gable(m,0,0,dep,w,h,pitch,logWall,Math.PI/2)
    const tri=(y0,y1,half,z,colour,mask)=>{
      const a=m.v(new V(-half,y0,z),colour,mask),b=m.v(new V(half,y0,z),colour,mask),c=m.v(new V(0,y1,z),colour,mask)
      m.idx.push(a,b,c)
    }
    tri(.9,peak-1.2,(peak-1.2-.9)/Math.tan(pitch),dep/2+.05,windowGlow,GLOW)
    box(m,frame(0,1.85,dep/2+.08),.06,.95,.04,frameDark,0)
    box(m,frame(0,2.8,dep/2+.08),1.6,.05,.04,frameDark,0)
    door(m,1.5,dep/2,.9,1.9)
    box(m,frame(0,.32,dep/2+1.1),w/2-.2,.12,1.1,eaves,0,snowWhite)
    for(const x of [-w/2+.4,w/2-.4])box(m,frame(x,.75,dep/2+2.1),.05,.45,.05,eaves,0)
    box(m,frame(0,1.18,dep/2+2.1),w/2-.4,.04,.04,eaves,0)
    drifts(m,w*.8,dep,rng)
  }else if(variant===2){
    // Two-storey chalet: stone ground floor, timber upper floor and
    // balcony, wide snowy eaves and lights along them.
    const w=8.2,dep=6.4,h1=2.6,h2=2.4
    box(m,frame(0,h1/2,0),w/2,h1/2,dep/2,stoneBase,0)
    box(m,frame(0,h1+h2/2,0),w/2,h2/2,dep/2,logWall,1)
    gable(m,0,0,w,dep,h1+h2,.5,logWall)
    roof(m,0,0,w,dep,h1+h2,.5,1.05)
    chimney(m,-2.4,h1+h2+.6,.4,1.6)
    door(m,0,dep/2)
    for(const x of [-2.4,2.4])windowLit(m,x,1.45,dep/2,1.1,1)
    for(const x of [-2.6,-.9,.9,2.6])windowLit(m,x,h1+1.2,dep/2,.9,1.05)
    windowLit(m,w/2,h1+1.2,0,1.2,1,1,frameDark,'x')
    // Balcony across the front of the upper floor.
    box(m,frame(0,h1+.06,dep/2+.62),w/2+.2,.08,.62,eaves,0,snowWhite)
    for(let k=0;k<=8;k++)box(m,frame(-w/2+k*w/8,h1+.55,dep/2+1.18),.05,.45,.05,eaves,0)
    box(m,frame(0,h1+1.02,dep/2+1.18),w/2+.1,.06,.06,eaves,0,snowWhite)
    eaveLights(m,-w/2-.6,w/2+.6,h1+h2-.15,dep/2+1.05,24)
    drifts(m,w,dep,rng)
  }else if(variant===3){
    // Red Nordic cottage with white corners and window frames.
    const w=7,dep=5.4,h=2.6
    box(m,frame(0,.2,0),w/2+.05,.22,dep/2+.05,stoneBase,0)
    box(m,frame(0,h/2+.15,0),w/2,h/2,dep/2,redWall,1)
    gable(m,0,0,w,dep,h+.15,.72,redWall)
    for(const sx of [-1,1])for(const sz of [-1,1])box(m,frame(sx*w/2,h/2+.15,sz*dep/2),.1,h/2,.1,trim,0)
    const ridge=roof(m,0,0,w,dep,h+.15,.72,.55)
    chimney(m,-1.8,ridge-1.3,.5,1.7)
    door(m,0,dep/2,1,2.05,[.85,.84,.8])
    for(const x of [-2.1,2.1])windowLit(m,x,1.5,dep/2,1,1.05,1,trim)
    windowLit(m,w/2,1.5,0,1,1.05,1,trim,'x')
    windowLit(m,-w/2,1.5,0,1,1.05,-1,trim,'x')
    drifts(m,w,dep,rng)
  }else if(variant===4){
    // A small log hut (a sauna) with a stovepipe and a woodpile.
    const w=4.4,dep=3.8,h=2.3
    box(m,frame(0,h/2,0),w/2,h/2,dep/2,logWall,1)
    gable(m,0,0,w,dep,h,.5,logWall)
    roof(m,0,0,w,dep,h,.5,.5)
    cylinder(m,frame(1.1,h+.3,-.5),.13,1.5,6,[.15,.15,.16],0)
    door(m,-.8,dep/2,.8,1.8)
    windowLit(m,1,1.45,dep/2,.6,.5)
    woodpile(m,w/2+.75,0,2.8)
    drifts(m,w,dep,rng)
  }else{
    // Barn: tall red-brown walls, big double doors with white braces.
    const w=9,dep=7,h=3.6
    box(m,frame(0,h/2,0),w/2,h/2,dep/2,[.45,.15,.1],1)
    gable(m,0,0,w,dep,h,.78,[.45,.15,.1])
    roof(m,0,0,w,dep,h,.78,.5)
    box(m,frame(0,1.5,dep/2+.05),1.6,1.5,.05,[.3,.12,.08],0)
    for(const s of [-1,1])box(m,frame(0,1.5,dep/2+.11,0,0,s*.75),.07,1.95,.03,trim,0)
    box(m,frame(0,1.5,dep/2+.11),1.6,.07,.03,trim,0)
    box(m,frame(0,h+.9,dep/2+.05),.6,.55,.05,[.3,.12,.08],0)
    windowLit(m,-3.2,2.3,dep/2,.7,.6,1,trim)
    drifts(m,w,dep,rng)
  }
  return m.geometry()
}
// Igloo: a dome of blocks (flat-shaded courses with staggered joints) and
// a low arched entrance tunnel along +z. Snow blocks are plain colour; ice
// blocks (mask 1) take the clear-ice shading of the ice material.
function igloo(variant,ice=false){
  const m=new Mesher(),R=2.3,courses=7,seg=18,body=ice?1:0
  const block=(i,j)=>{
    const k=((i+(j+(i%2)*.5))|0)%2
    if(ice)return k?[.6,.8,.9]:[.52,.73,.86]
    return k?[.92,.95,.98]:[.84,.89,.94]
  }
  const cap=ice?[.6,.8,.9]:[.92,.95,.98]
  const ring=[]
  for(let i=0;i<=courses;i++){
    const phi=i/courses*Math.PI/2*.96,row=[]
    for(let j=0;j<seg;j++){
      const a=(j+(i%2)*.5)/seg*TAU
      row.push(new V(Math.cos(a)*Math.cos(phi)*R,Math.sin(phi)*R*.92,Math.sin(a)*Math.cos(phi)*R))
    }
    ring.push(row)
  }
  for(let i=0;i<courses;i++)for(let j=0;j<seg;j++){
    const c=block(i,j),k=(j+1)%seg
    const a=m.v(ring[i][j],c,body),b=m.v(ring[i+1][j],c,body),d=m.v(ring[i+1][k],c,body),e=m.v(ring[i][k],c,body)
    m.quad(a,b,d,e)
  }
  const top=m.v(new V(0,R*.93,0),cap,body)
  for(let j=0;j<seg;j++){
    const a=m.v(ring[courses][j],cap,body),b=m.v(ring[courses][(j+1)%seg],cap,body)
    m.idx.push(a,top,b)
  }
  // Entrance tunnel: a half tube from the dome wall out to the doorway.
  const tube=10,r=.85,z0=R*.72,z1=R+1.25,arc=[]
  for(const z of [z0,z1]){
    const row=[]
    for(let j=0;j<=tube;j++){
      const a=j/tube*Math.PI
      const c=ice?(j%3?[.58,.78,.89]:[.5,.71,.85]):(j%3?[.9,.93,.97]:[.82,.87,.92])
      row.push(m.v(new V(Math.cos(a)*r,Math.sin(a)*r*1.05,z),c,body))
    }
    arc.push(row)
  }
  for(let j=0;j<tube;j++)m.quad(arc[0][j],arc[0][j+1],arc[1][j+1],arc[1][j])
  // The dark doorway, and in one variant a lantern glowing inside it.
  const door=[]
  for(let j=0;j<=tube;j++){
    const a=j/tube*Math.PI
    door.push(m.v(new V(Math.cos(a)*r*.82,Math.sin(a)*r*.86,z1-.05),variant?[.5,.33,.16]:[.05,.06,.08],variant?GLOW:0))
  }
  const sill=m.v(new V(0,0,z1-.05),variant?[.62,.42,.2]:[.05,.06,.08],variant?GLOW:0)
  for(let j=0;j<tube;j++)m.idx.push(sill,door[j+1],door[j])
  if(variant)box(m,frame(.9,.25,z1+.5),.18,.25,.18,[1,.72,.35],GLOW,[.2,.2,.2])
  // Packed snow round the foot.
  ellipsoid(m,scaled(0,0,0,R+.45,.35,R+.45),seg,4,()=>[.9,.93,.97],0)
  return m.geometry()
}
// Snowman: three balls, coal eyes and buttons, a carrot, scarf and hat.
function snowman(variant){
  const m=new Mesher(),rng=random(910+variant)
  const balls=[[.62,.55],[.45,1.45],[.32,2.12]]
  for(const [r,y] of balls)ellipsoid(m,scaled(0,y,0,r,r*.95,r),12,7,()=>[.94,.95,.97],0,.03,rng)
  for(const x of [-.11,.11])box(m,frame(x,2.2,.28),.035,.035,.03,[.05,.05,.05],0)
  box(m,frame(0,2.12,.42,0,Math.PI/2),.045,.2,.045,[.95,.45,.1],0)
  for(const y of [1.3,1.5,1.7])box(m,frame(0,y,.43),.04,.04,.03,[.05,.05,.05],0)
  const scarf=variant?[.2,.35,.75]:[.8,.1,.1]
  cylinder(m,frame(0,1.82,0),.34,.13,12,scarf,0)
  box(m,frame(.2,1.6,.3,0,0,.15),.08,.25,.03,scarf,0)
  if(variant===0){
    cylinder(m,frame(0,2.38,0),.36,.05,12,[.08,.08,.09],0)
    cylinder(m,frame(0,2.42,0),.22,.38,12,[.08,.08,.09],0)
  }else{
    cylinder(m,frame(0,2.37,0),.26,.14,10,[.75,.1,.12],0)
    ellipsoid(m,scaled(0,2.6,0,.1,.1,.1),6,4,()=>[.96,.96,.96],0)
  }
  for(const s of [-1,1])box(m,frame(s*.75,1.6,0,0,0,s*.5),.55,.03,.03,[.3,.2,.12],0)
  return m.geometry()
}

// ------------------------------------------------------------- castles
function cone(m,mat,r,h,seg,c,mask=0){
  const base=[]
  for(let i=0;i<seg;i++){
    const a=i/seg*TAU
    base.push(m.v(new V(Math.cos(a)*r,0,Math.sin(a)*r).applyMatrix4(mat),c,mask))
  }
  const tip=m.v(new V(0,h,0).applyMatrix4(mat),c,mask)
  for(let i=0;i<seg;i++)m.idx.push(base[i],tip,base[(i+1)%seg])
}
// A castle with its gate on +z (toward the road). variant 0 is the large
// plan, 1 the small fort. style ice: clear ice walls (mask 1) and tall ice
// spires; stone: grey walls under slate roofs. Both have lit windows and
// flags on the spires.
function castle(style,variant){
  const m=new Mesher(),ice=style==='ice',big=variant===0
  const wall=ice?[.62,.8,.9]:[.5,.49,.47],wallMask=ice?1:0
  const roofTone=ice?[.42,.64,.8]:[.2,.22,.27]
  const flagTone=ice?[.15,.35,.85]:[.7,.08,.08]
  const glow=ice?[.8,.92,1]:[1,.74,.38]
  const S=big?34:24,H=big?7.5:5.5,th=1.6
  const merlons=(x0,z0,x1,z1,y)=>{
    const len=Math.hypot(x1-x0,z1-z0),n=Math.floor(len/1.6)
    const yaw=Math.atan2(x1-x0,z1-z0)
    for(let k=0;k<n;k++){
      const t=(k+.5)/n
      box(m,frame(x0+(x1-x0)*t,y+.38,z0+(z1-z0)*t,yaw),.24,.38,.36,wall,wallMask)
    }
  }
  const windowOn=(x,y,z,a,w,h)=>{
    // A lit slit on a round tower, facing out along angle a.
    box(m,frame(x+Math.cos(a)*.04,y,z+Math.sin(a)*.04,Math.PI/2-a),w/2,h/2,.08,glow,GLOW)
  }
  const flag=(x,y,z)=>{
    cylinder(m,frame(x,y,z),.05,2.2,4,[.2,.2,.22],0)
    box(m,frame(x+.62,y+1.75,z),.6,.36,.03,flagTone,0)
  }
  const tower=(x,z,r,h,spire,windows=3,battlement=!ice)=>{
    const seg=big?16:14
    cylinder(m,frame(x,0,z),r,h,seg,wall,wallMask)
    let top=h
    if(battlement){
      // A corbelled parapet ring under the roof.
      cylinder(m,frame(x,h,z),r+.35,.9,seg,wall,wallMask)
      for(let k=0;k<seg;k+=2){
        const a=k/seg*TAU
        box(m,frame(x+Math.cos(a)*(r+.2),h+1.25,z+Math.sin(a)*(r+.2),Math.PI/2-a),.3,.35,.18,wall,wallMask)
      }
      top=h+.9
    }
    cone(m,frame(x,top,z),r+(battlement?.5:.25),spire,seg,roofTone,ice?1:0)
    flag(x,top+spire-.2,z)
    for(let k=0;k<windows;k++){
      const a=k/windows*TAU+.4,y=h*(.45+.3*(k%2))
      windowOn(x+Math.cos(a)*r,y,z+Math.sin(a)*r,a,.45,1.1)
    }
  }
  const half=S/2
  // Curtain walls, with a walk of merlons along the outer edge.
  for(const [x,z,hx,hz] of [[0,half,half,th/2],[0,-half,half,th/2],[half,0,th/2,half],[-half,0,th/2,half]])
    box(m,frame(x,H/2,z),hx,H/2,hz,wall,wallMask)
  merlons(-half,half+th/2-.3,half,half+th/2-.3,H)
  merlons(-half,-half-th/2+.3,half,-half-th/2+.3,H)
  merlons(half+th/2-.3,-half,half+th/2-.3,half,H)
  merlons(-half-th/2+.3,-half,-half-th/2+.3,half,H)
  // The gate: a dark arch between two towers, with lanterns.
  const gw=big?4.4:3.4,gh=big?5:4
  box(m,frame(0,gh/2,half+th/2+.04),gw/2,gh/2,.05,[.05,.06,.08],0)
  for(let k=-2;k<=2;k++)box(m,frame(k*gw/5,gh/2,half+th/2+.1),.06,gh/2,.04,ice?[.4,.55,.65]:[.15,.14,.13],0)
  box(m,frame(0,gh*.55,half+th/2+.12),gw/2,.07,.04,ice?[.4,.55,.65]:[.15,.14,.13],0)
  for(const sx of [-1,1]){
    tower(sx*(gw/2+(big?2.6:2)),half+.4,big?2.4:1.9,big?11:8.5,big?5:4,2)
    box(m,frame(sx*(gw/2+.5),gh+.5,half+th/2+.2),.18,.25,.18,glow,GLOW)
  }
  // Corner towers.
  const cr=big?3.2:2.4,ch=big?13:9.5,cs=ice?(big?9:6.5):(big?6:4.5)
  for(const sx of [-1,1])for(const sz of [-1,1])tower(sx*half,sz*half,cr,ch,cs,3)
  // The keep at the back of the courtyard, with towers at its corners and
  // a tall central tower.
  const kw=big?13:8,kd=big?11:7,kh=big?15:11,kz=-half*(big?.35:.3)
  box(m,frame(0,kh/2,kz),kw/2,kh/2,kd/2,wall,wallMask)
  for(let i=0;i<(big?4:3);i++){
    const x=-kw/2+kw*(i+.5)/(big?4:3)
    for(const y of big?[5,10]:[6])box(m,frame(x,y,kz+kd/2+.05),.45,.8,.06,glow,GLOW)
    for(const y of big?[5,10]:[6])box(m,frame(x,y,kz-kd/2-.05),.45,.8,.06,glow,GLOW)
  }
  if(!ice){
    // A pitched slate roof on the stone keep.
    const p=.55,run=kd/2+.5
    for(const side of [-1,1])box(m,frame(0,kh+run*Math.tan(p)/2,kz+side*run/2,0,side*p),kw/2+.4,.18,run/Math.cos(p)/2,roofTone,0)
    gable(m,0,kz,kw,kd,kh,p,wall)
  }else merlons(-kw/2,kz+kd/2-.3,kw/2,kz+kd/2-.3,kh)
  const kr=big?1.7:1.5
  for(const sx of [-1,1])for(const sz of big?[-1,1]:[1])
    tower(sx*kw/2,kz+sz*kd/2,kr,kh+(big?6:4),ice?(big?8:6):5,2,false)
  tower(0,kz,big?2.3:1.8,kh+(big?13:8),ice?(big?11:8):7,4)
  return m.geometry()
}
// ------------------------------------------------------------ materials
const vertex=/*glsl*/`
attribute vec4 tone;
attribute vec4 tint;
uniform float reach;
varying vec3 P,N;
varying vec3 C;
varying float Y,G,M;
void main(){
  mat4 world=modelMatrix*instanceMatrix;
  vec3 origin=world[3].xyz;
  // Grow in from the edge of the streamed window instead of popping.
  float k=1.-smoothstep(reach*.84,reach,distance(origin,cameraPosition));
  vec4 w=world*vec4(position*k,1.);
  P=w.xyz;
  N=normalize(transpose(inverse(mat3(world)))*normal);
  G=tone.a>1.5?tone.a-1.:0.;
  M=tone.a>1.5?0.:tone.a;
  C=tone.a>1.5?tone.rgb:mix(tone.rgb,tone.rgb*tint.rgb,tone.a);
  Y=position.y;
  gl_Position=projectionMatrix*(viewMatrix*w);
}`
const fragment=common+/*glsl*/`
varying vec3 P,N;
varying vec3 C;
varying float Y,G,M;
void main(){
  vec3 n=normalize(N);
  vec3 v=normalize(cameraPosition-P);
  if(dot(n,v)<-.1)n=-n;
  if(G>.5){
    // Lit windows, lanterns, the star; Christmas lights twinkle.
    float twinkle=G>1.5?.45+.55*smoothstep(-.3,.6,sin(clock*2.6+dot(floor(P*3.),vec3(1.7,3.1,2.3)))):1.;
    gl_FragColor=vec4(aerial(C*(1.15+.9*dusk+.6*rainCloud)*twinkle,P),1.);
    return;
  }
  vec3 c=C;
  vec4 f=texture2D(fields,P.xz*.31+P.y*.17);
  #if KIND==1
    // Timber walls (the tinted parts): a dark seam between logs or boards.
    c*=.9+.14*f.r;
    c*=mix(1.,mix(.78,1.,smoothstep(-.4,.5,sin(Y*19.6))),M);
  #elif KIND==2
    // Rock: snow settles on every face that points up.
    c*=.84+.3*f.g;
    float lie=smoothstep(.42,.7,n.y+.3*(f.r-.5));
    c=mix(c,vec3(.88,.91,.95),lie);
  #else
    c*=.92+.14*f.g;
  #endif
  float sh=surfaceLight(P,n);
  float nl=max(0.,dot(n,sun));
  #if KIND==3
    if(M>.5){
      // Clear ice: a pale blue body lit through its thin edges, the sky in
      // its glancing faces, sharp sun glints, and snow on every top face.
      float fres=pow(1.-abs(dot(n,v)),3.);
      vec3 r=reflect(-v,n);
      vec3 sky=fogTint(normalize(vec3(r.x,abs(r.y)+.08,r.z)));
      vec3 body=c*(ambientLight(n,P)*1.05+keyLight*(.18+.45*nl)*sh);
      body+=vec3(.2,.5,.65)*keyLight*pow(sat(dot(-v,sun)),3.)*.55;
      body*=.9+.18*f.r;
      vec3 ice=mix(body,sky*1.05,.12+.55*fres);
      ice+=keyLight*sh*pow(sat(dot(r,sun)),70.)*.9;
      #ifdef GLOWIN
        // A lamp inside an ice igloo shows through the blocks.
        ice+=vec3(1.,.62,.3)*(.06+.22*dusk+.12*rainCloud)*(1.-fres)*smoothstep(2.2,.3,Y);
      #endif
      float lie=smoothstep(.72,.9,n.y+.2*(f.g-.5));
      vec3 cap=vec3(.89,.92,.96)*(ambientLight(n,P)+keyLight*(nl*sh+.05));
      gl_FragColor=vec4(aerial(mix(ice,cap,lie),P),1.);
      return;
    }
  #endif
  vec3 col=c*(ambientLight(n,P)+keyLight*(nl*sh+.05));
  gl_FragColor=vec4(aerial(col,P),1.);
}`
function material(u,kind,reach,defines={}){
  return new T.ShaderMaterial({
    name:'Col Blanc / '+['trees','timber','rock','ice'][kind],
    defines:{KIND:kind,...defines},
    uniforms:{...u,reach:{value:reach}},
    vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide
  })
}
// Lakes: clear ice spreading in from the shore, dusted with snow and
// crazed with cracks; the larger lakes keep a dark, open middle that
// mirrors the sky and the peaks.
const lakeVertex=/*glsl*/`
attribute vec2 shore;
varying vec3 P;
varying vec2 S;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  P=w.xyz;
  S=shore;
  gl_Position=projectionMatrix*(viewMatrix*w);
}`
const lakeFragment=common+skyFunctions+/*glsl*/`
varying vec3 P;
varying vec2 S;
void main(){
  vec3 ray=P-cameraPosition;
  float dist=length(ray);
  vec3 d=ray/dist;
  vec4 f=texture2D(fields,P.xz*.017);
  vec4 g=texture2D(fields,P.xz*.093);
  vec4 h=texture2D(fields,P.xz*.41);
  // Ice from the shore inwards; S.y is where the open water begins.
  float edge=S.x+.12*(f.r-.5)+.05*(g.g-.5);
  float ice=smoothstep(S.y-.03,S.y+.03,edge);
  // One sky lookup serves both: rippled on open water, still on the ice.
  float epoch=clock/2048.;
  vec2 rip=(texture2D(onda,P.xz/11.+vec2(30.,-52.)*epoch).ba-.5)*.16*(1.-ice);
  vec3 wn=normalize(vec3(rip.x,1.,rip.y));
  vec3 ray2=reflect(d,wn);
  vec3 sky=atmosphere(vec3(ray2.x,abs(ray2.y),ray2.z));
  float grazing=1.-clamp(-dot(d,wn),0.,1.);
  float fres=.022+.978*grazing*grazing*grazing*grazing*grazing;
  vec3 water=mix(vec3(.02,.06,.08),sky,.12+.82*sqrt(fres));
  water+=keyLight*pow(max(0.,dot(ray2,sun)),420.)*1.6*(1.-rainCloud);
  vec3 up=vec3(0.,1.,0.);
  float sh=surfaceLight(P,up);
  // Polished blue-green ice, with drifted snow only in patches and in a
  // band along the shore, so the lakes read clearly against the snow.
  vec3 clear=mix(vec3(.16,.3,.38),vec3(.3,.46,.54),g.r*.7+h.g*.3);
  float dust=smoothstep(.66,.78,f.g*.7+g.b*.3)+smoothstep(.9,1.08,S.x);
  dust=clamp(dust,0.,1.);
  float crack=1.-smoothstep(.0,.016,abs(g.a-.5));
  crack=max(crack,1.-smoothstep(.0,.01,abs(h.r-.5)));
  clear=mix(clear,vec3(.75,.84,.9),crack*.55);
  vec3 ref=reflect(d,up);
  vec3 glaze=sky;
  vec3 iceLit=clear*(ambientLight(up,P)*.9+keyLight*(.05+sun.y*.6)*sh);
  iceLit=mix(iceLit,glaze,(.2+.55*fres)*(1.-dust));
  iceLit+=keyLight*sh*pow(max(0.,dot(ref,sun)),90.)*.5*(1.-dust);
  vec3 drift=vec3(.9,.93,.96)*(ambientLight(up,P)+keyLight*(.06+sun.y*.9)*sh);
  iceLit=mix(iceLit,drift,dust);
  vec3 col=mix(water,iceLit,ice);
  gl_FragColor=vec4(aerial(col,P),1.);
}`

// ------------------------------------------------------------- layout
const woodTints=[[1,1,1],[1.12,1.04,.95],[.86,.82,.8],[1.05,.9,.82],[.78,.74,.72]]
export class Winter extends ChunkScenery{
  constructor(u){
    super('Col Blanc • winter')
    const near=AHEAD*CHUNK-40
    const plain=material(u,0,near),small=material(u,0,760),timber=material(u,1,near),
      rock=material(u,2,near),ice=material(u,3,near),iceLit=material(u,3,near,{GLOWIN:1})
    this.materials=[plain,small,timber,rock,ice,iceLit]
    const kind=(name,variants,build,perChunk,opts={})=>this.kind(name,variants,build,perChunk,{mat:plain,...opts})
    this.kinds={
      xmas:kind('Christmas decorations',1,()=>decorations(7717),4),
      bush:kind('Snowy bush',3,i=>bush(131+i*17),24,{mat:small,ahead:9}),
      snowman:kind('Snowman',2,i=>snowman(i),3,{mat:small,ahead:8}),
      igloo:kind('Igloo',2,i=>igloo(i),8),
      iceIgloo:kind('Ice igloo',2,i=>igloo(i,true),8,{mat:iceLit}),
      cabin:kind('Cabin',6,i=>cabin(i),12,{mat:timber}),
      iceCastle:kind('Ice castle',2,i=>castle('ice',i),1,{mat:ice}),
      stoneCastle:kind('Stone castle',1,()=>castle('stone',0),1,{mat:rock})
    }
    this.lakeMeshes(u)
    // Footprints for the HUD map (Chart reads villages.plots and .lakes).
    this.plots=[...homes.map(h=>({d:h.d,l:h.l-Math.sign(h.l)*h.depth/2,depth:h.depth,width:h.w})),
      ...castles.map(c=>({d:c.d,l:c.l-Math.sign(c.l)*c.r*.6,depth:c.r*1.2,width:c.r*1.2}))]
  }
  update(d,time=0,force=false){
    this.stream(d,force)
  }
  // One chunk of road: snowy bushes, the Christmas trees' trimmings and
  // snowmen, plus its cabins, igloos and castles. The trees and rocks are
  // the forest's (winter-grove.js).
  sow(index){
    const d0=index*CHUNK,rng=random(index*7919+0x2c1b)
    const out={}
    for(const name in this.kinds)out[name]=[]
    if(d0>LENGTH+1500||d0+CHUNK< -1500)return out
    const p=new V(),q=new T.Quaternion(),e=new T.Euler(),s=new V(),mat=new T.Matrix4()
    const put=(name,variant,d,l,yaw,scale,stretch,tint,sink=.12,tilt=0)=>{
      sidePoint(d,l,0,p)
      p.y=terrainHeight(d,l)-sink*scale
      q.setFromEuler(e.set(tilt,yaw,tilt*.6,'YXZ'))
      mat.compose(p,q,s.set(scale,scale*stretch,scale))
      out[name].push({variant,l,m:mat.toArray(),t:tint})
    }
    const clear=(d,l,margin)=>Math.abs(l)>margin&&padAt(d,l)<.04&&lakeAt(d,l)>1.15
    const clump=(d,l,scale)=>{
      const {x,z}=sidePoint(d,l,0,p)
      return smooth(-.42,.5,noise(x*scale+31.7,z*scale-12.2))
    }
    for(let k=0;k<24;k++){
      const d=d0+rng()*CHUNK,l=(rng()<.5?-1:1)*(6.4+Math.pow(rng(),1.5)*160),r=rng()
      if(!clear(d,l,6.4)||r>.35+.65*clump(d,l,.016))continue
      put('bush',Math.floor(rng()*3),d,l,rng()*TAU,.5+rng()*.85,.8+rng()*.35,tintFor(rng,.2),.18)
    }
    // Trimmings for the Christmas trees, on the same frame as their fir.
    for(const t of xmasIn(index)){
      sidePoint(t.d,t.l,0,p)
      p.y=t.y
      mat.compose(p,q.setFromEuler(e.set(0,t.yaw,0)),s.set(t.girth,t.scale,t.girth))
      out.xmas.push({variant:0,l:t.l,m:mat.toArray(),t:[1,1,1,0]})
    }
    for(const h of homes){
      if(Math.floor(h.d/CHUNK)!==index)continue
      // Face the road: local +Z points at the centre line.
      const at=sidePoint(h.d,h.l),road=roadPoint(h.d,0)
      const yaw=Math.atan2(road.x-at.x,road.z-at.z)+h.turn
      const ground=Math.min(terrainHeight(h.d,h.l),terrainHeight(h.d+h.w*.4,h.l),terrainHeight(h.d-h.w*.4,h.l))
      at.y=ground-.15
      const flip=h.seed<.5?-1:1
      mat.compose(at,q.setFromEuler(e.set(0,yaw,0)),s.set(flip,1,1))
      out.cabin.push({variant:h.variant,l:h.l,m:mat.toArray(),t:woodTints[h.tint]})
      // A snowman in some front yards, nearer the road than the door.
      if(h.seed>.62){
        const d=h.d+(h.seed-.8)*12,l=h.l-h.side*(h.depth/2+3.2)
        if(Math.abs(l)>7.5&&lakeAt(d,l)>1.15)put('snowman',h.seed>.81?1:0,d,l,yaw+(h.seed-.8)*2,.9+h.seed*.2,1,[1,1,1,0],.12)
      }
    }
    for(const g of igloos){
      if(Math.floor(g.d/CHUNK)!==index)continue
      const ground=Math.min(terrainHeight(g.d,g.l),terrainHeight(g.d+2,g.l),terrainHeight(g.d-2,g.l))
      sidePoint(g.d,g.l,0,p)
      p.y=ground-.22
      // The doorway turns roughly toward the road.
      const road=roadPoint(g.d,0),yaw=Math.atan2(road.x-p.x,road.z-p.z)+(g.yaw-Math.PI)*.28
      const k=g.r/2.3
      mat.compose(p,q.setFromEuler(e.set(0,yaw,0)),s.set(k,k,k))
      out[g.ice?'iceIgloo':'igloo'].push({variant:g.variant,l:g.l,m:mat.toArray(),t:[1,1,1,0]})
    }
    for(const c of castles){
      if(Math.floor(c.d/CHUNK)!==index)continue
      const at=sidePoint(c.d,c.l),road=roadPoint(c.d,0)
      const yaw=Math.atan2(road.x-at.x,road.z-at.z)
      let ground=Infinity
      for(const [dd,ll] of [[0,0],[c.r*.6,0],[-c.r*.6,0],[0,c.r*.6],[0,-c.r*.6]])ground=Math.min(ground,terrainHeight(c.d+dd,c.l+ll))
      at.y=ground-.3
      mat.compose(at,q.setFromEuler(e.set(0,yaw,0)),s.set(1,1,1))
      const name=c.style==='ice'?'iceCastle':'stoneCastle'
      out[name].push({variant:c.style==='ice'?c.variant:0,l:c.l,m:mat.toArray(),t:[1,1,1,0]})
    }
    return out
  }
  // One flat sheet per lake at its waterline. It reaches a little past the
  // shore so the snowy bank closes over its edge.
  lakeMeshes(u){
    const mat=new T.ShaderMaterial({name:'Col Blanc / lakes',uniforms:{...u},vertexShader:lakeVertex,fragmentShader:lakeFragment})
    const rings=12,spokes=56,reachOut=1.2
    this.lakes=[]
    const p=new V()
    for(const k of lakes){
      const pos=[],shore=[],idx=[]
      // Small lakes freeze over; big ones keep open water in the middle.
      const open=k.near?(k.rd>70?.62:-1):.42+.2*((k.d*7.31)%1)
      const radiusAt=th=>1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2])
      pos.push(...sidePoint(k.d,k.l,0,p).setY(k.level).toArray());shore.push(0,open)
      for(let i=1;i<=rings;i++){
        const rho=i/rings*reachOut
        for(let j=0;j<spokes;j++){
          const th=j/spokes*TAU,R=radiusAt(th)*rho
          sidePoint(k.d+Math.cos(th)*R*k.rd,k.l+Math.sin(th)*R*k.rl,0,p)
          pos.push(p.x,k.level,p.z);shore.push(rho,open)
        }
      }
      const at=(i,j)=>1+(i-1)*spokes+(j%spokes)
      for(let j=0;j<spokes;j++)idx.push(0,at(1,j+1),at(1,j))
      for(let i=1;i<rings;i++)for(let j=0;j<spokes;j++){
        const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j)
        idx.push(a,b,c,a,c,d)
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      g.setAttribute('shore',new T.Float32BufferAttribute(shore,2))
      g.setIndex(idx)
      g.computeBoundingSphere()
      const mesh=new T.Mesh(g,mat)
      mesh.name='Lake at '+Math.round(k.d)
      mesh.layers.set(5)
      this.root.add(mesh)
      // The waterline (r = 1) for the HUD map.
      const ring=[]
      for(let j=0;j<spokes;j++){
        const th=j/spokes*TAU,R=radiusAt(th)
        sidePoint(k.d+Math.cos(th)*R*k.rd,k.l+Math.sin(th)*R*k.rl,0,p)
        ring.push(p.x,p.z)
      }
      this.lakes.push(ring)
    }
  }
}
