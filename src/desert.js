// Mesa Seca scenery: cacti, desert scrub, rocks, sand houses, windmills and
// the red mesas on the horizon. Everything is built here from code; no
// model files. Plants and houses stream with the road in 80 m chunks and
// are drawn as instances. Each chunk is seeded by its index, so a stretch
// of road always looks the same, but cacti and houses fall at random
// along it. House sites come from desert-sites.js, shared with the terrain.
import * as T from 'three'
import {common} from './light.js'
import {CHUNK,LENGTH,sidePoint,roadPoint,terrainHeight,altitude,random,noise,smooth,stageAt,clamp} from './route.js'
import {homes,hamlets,padAt} from './desert-sites.js'

import {V,TAU,Mesher,frame,box,cylinder,ellipsoid,stem,lerp3,AHEAD,instanced,tintFor,ChunkScenery} from './scenery-kit.js'

// ---------------------------------------------------------------- plants
// Five shapes: two, three, one and four arms, and a young armless stem.
const saguaroArms=[2,3,1,4,0]
function saguaro(seed,lod,shape){
  const rng=random(seed),m=new Mesher()
  const arms=saguaroArms[shape]
  const H=arms?5.4+rng()*2.6:3.1+rng()*1.1,R=arms?.29+rng()*.06:.25
  const radial=lod?24:8,ribs=lod?12:0,depth=lod?.075:0
  const groove=[.1,.17,.085],crest=[.27,.385,.2],bark=[.33,.3,.21]
  const skin=y=>(t,c)=>{
    const g=lerp3(groove,crest,c)
    return y(t)<.55?lerp3(bark,g,smooth(.05,.55,y(t))):g
  }
  const steps=lod?10:4,trunk=[],tr=[]
  for(let i=0;i<=steps;i++){
    const t=i/steps
    trunk.push(new V(0,-.35+(H-R-(-.35))*t,0))
    tr.push(R*(1.04-.1*t+.05*Math.sin(t*5.3)))
  }
  stem(m,trunk,tr,new V(1,0,0),ribs,depth,radial,skin(t=>-.35+(H-R+.35)*t))
  const phase=rng()*TAU
  for(let k=0;k<arms;k++){
    const a=phase+k*TAU/arms+(rng()-.5)*.7
    const o=new V(Math.cos(a),0,Math.sin(a)),side=new V(-o.z,0,o.x)
    const y0=H*(.34+rng()*.28),out=R+.32+rng()*.38,bend=.32+rng()*.18
    const top=Math.min(H*.92,y0+bend+.9+rng()*1.9),ra=R*(.6+rng()*.14)
    const pts=[],rs=[]
    const s1=lod?3:2,s2=lod?6:3,s3=lod?4:2
    for(let i=0;i<=s1;i++){
      const x=R*.4+(out-R*.4)*i/s1
      pts.push(o.clone().multiplyScalar(x).setY(y0));rs.push(ra*(1.08-.08*i/s1))
    }
    for(let i=1;i<=s2;i++){
      const q=i/s2*Math.PI/2
      pts.push(o.clone().multiplyScalar(out+bend*Math.sin(q)).setY(y0+bend*(1-Math.cos(q))));rs.push(ra)
    }
    for(let i=1;i<=s3;i++){
      pts.push(o.clone().multiplyScalar(out+bend).setY(y0+bend+(top-y0-bend)*i/s3));rs.push(ra*(1-.06*i/s3))
    }
    stem(m,pts,rs,side,ribs,depth,radial,skin(t=>y0+(top-y0)*t))
  }
  return m.geometry()
}
function organPipe(seed,lod){
  const rng=random(seed),m=new Mesher()
  const count=5+Math.floor(rng()*5)
  const radial=lod?16:6,ribs=lod?8:0,depth=lod?.09:0
  const groove=[.09,.15,.09],crest=[.25,.35,.2],tip=[.32,.3,.2]
  const skin=(t,c)=>lerp3(lerp3(groove,crest,c),tip,smooth(.86,1,t)*.5)
  for(let k=0;k<count;k++){
    const a=k/count*TAU+rng()*.5,o=new V(Math.cos(a),0,Math.sin(a)),side=new V(-o.z,0,o.x)
    const spread=.16+rng()*.55,H=1.7+rng()*2.2,r=.095+rng()*.04
    const pts=[],rs=[],steps=lod?8:3
    for(let i=0;i<=steps;i++){
      const t=i/steps
      pts.push(o.clone().multiplyScalar(.08+spread*smooth(0,.45,t)).setY(-.25+(H+.25)*t))
      rs.push(r*(1.1-.12*t))
    }
    stem(m,pts,rs,side,ribs,depth,radial,skin)
  }
  return m.geometry()
}
function barrel(seed){
  const rng=random(seed),m=new Mesher()
  const H=.45+rng()*.55,R=.26+rng()*.16
  const groove=[.13,.22,.1],crest=[.5,.43,.22],crown=[.86,.6,.14]
  const pts=[],rs=[]
  for(let i=0;i<=7;i++){
    const t=i/7
    pts.push(new V(0,-.12+(H-R*.4+.12)*t,0))
    rs.push(R*(.82+.22*Math.sin(Math.PI*(.18+.7*t))))
  }
  stem(m,pts,rs,new V(1,0,0),18,.13,54,(t,c)=>t>=1?lerp3(lerp3(groove,crest,c),crown,.75):lerp3(groove,crest,c))
  return m.geometry()
}
function pricklyPear(seed){
  const rng=random(seed),m=new Mesher()
  const pad=[.3,.43,.24],edge=[.42,.42,.27],fruit=[.52,.07,.21]
  const grow=(base,yaw,lean,size,level)=>{
    const w=(.26+rng()*.12)*size,h=(.36+rng()*.14)*size
    const mat=frame(base.x,base.y,base.z,yaw,0,lean)
    const centre=new V(0,h*.92,0).applyMatrix4(mat)
    const shape=new T.Matrix4().compose(centre,new T.Quaternion().setFromEuler(new T.Euler(0,yaw,lean,'YXZ')),new V(w,h,.055*size))
    ellipsoid(m,shape,10,6,t=>lerp3(pad,edge,Math.abs(t-.5)*1.4),1)
    if(level>=2)return
    const kids=level===0?2+Math.floor(rng()*2):Math.floor(rng()*2.6)
    for(let k=0;k<kids;k++){
      const s=(rng()-.5)*1.5
      const tipPoint=new V(Math.sin(s)*w*.85,h*.92+Math.cos(s)*h*.85,0).applyMatrix4(mat)
      grow(tipPoint,yaw+(rng()-.5)*1.4,lean+s*.8+(rng()-.5)*.4,size*.92,level+1)
    }
    if(rng()<.55)for(let f=0;f<3;f++){
      const q=(f-1)*.45
      const p=new V(Math.sin(q)*w*.8,h*.92+Math.cos(q)*h*.95,0).applyMatrix4(mat)
      ellipsoid(m,new T.Matrix4().compose(p,new T.Quaternion(),new V(.045,.06,.045)),6,4,()=>fruit,0)
    }
  }
  const stems=1+Math.floor(rng()*2)
  for(let k=0;k<stems;k++)grow(new V((rng()-.5)*.5,-.05,(rng()-.5)*.5),rng()*TAU,(rng()-.5)*.5,1,0)
  return m.geometry()
}
function shrub(seed){
  const rng=random(seed),m=new Mesher()
  const leaf=[.31,.33,.2],dry=[.44,.39,.27]
  const blobs=4+Math.floor(rng()*4)
  for(let k=0;k<blobs;k++){
    const a=rng()*TAU,r=rng()*.45
    const s=.28+rng()*.3
    const mat=new T.Matrix4().compose(new V(Math.cos(a)*r,s*.55+rng()*.15,Math.sin(a)*r),new T.Quaternion(),new V(s*1.15,s*.85,s*1.15))
    const tone=lerp3(leaf,dry,rng())
    ellipsoid(m,mat,6,4,t=>lerp3(tone,tone.map(v=>v*.62),1-t),1,.34,rng)
  }
  return m.geometry()
}
function stone(seed){
  const rng=random(seed),m=new Mesher()
  const a=[.5,.35,.25],b=[.6,.47,.35]
  ellipsoid(m,new T.Matrix4().makeScale(1,.62,.86),8,5,()=>lerp3(a,b,rng()),1,.42,rng)
  return m.geometry(true)
}

// --------------------------------------------------------- sand houses
// Pueblo-style adobe: thick rendered walls with a parapet round a flat
// roof, projecting timber vigas, small deep windows with painted frames,
// a heavy door, often a ramada porch, a ladder and a round chimney.
const wall=[.71,.54,.39],roofTone=[.57,.45,.34],timber=[.27,.19,.12],door=[.21,.14,.09],
  glass=[.035,.04,.05],clay=[.55,.28,.16],iron=[.3,.29,.28]
const trims=[[.13,.39,.41],[.12,.22,.45],[.48,.17,.1],[.27,.19,.12]]
function block(m,x,z,w,dep,h,y=0,parapet=.38){
  // Walls run 1.6 m below ground so the house sits into any slope.
  box(m,frame(x,y+(h-1.6)/2,z),w/2,(h+1.6)/2,dep/2,wall,1,roofTone)
  const t=.24,ph=parapet/2
  box(m,frame(x,y+h+ph,z-dep/2+t/2),w/2,ph,t/2,wall,1)
  box(m,frame(x,y+h+ph,z+dep/2-t/2),w/2,ph,t/2,wall,1)
  box(m,frame(x-w/2+t/2,y+h+ph,z),t/2,ph,dep/2-t,wall,1)
  box(m,frame(x+w/2-t/2,y+h+ph,z),t/2,ph,dep/2-t,wall,1)
}
function vigas(m,x,z,w,h,count,y=0){
  for(let i=0;i<count;i++){
    const px=x-w/2+.45+(w-.9)*i/Math.max(1,count-1)
    cylinder(m,frame(px,y+h-.42,z,0,Math.PI/2),.085,.55,6,timber)
  }
}
function opening(m,x,y,z,w,h,trim,face=1){
  // Recessed dark pane, a painted frame and a timber lintel above.
  box(m,frame(x,y,z+face*.02),w/2,h/2,.03,glass)
  box(m,frame(x,y+h/2+.06,z+face*.05),w/2+.07,.06,.05,trim)
  box(m,frame(x,y-h/2-.06,z+face*.05),w/2+.07,.05,.06,trim)
  box(m,frame(x-w/2-.05,y,z+face*.05),.05,h/2,.04,trim)
  box(m,frame(x+w/2+.05,y,z+face*.05),.05,h/2,.04,trim)
  box(m,frame(x,y+h/2+.2,z+face*.09),w/2+.28,.09,.08,timber)
}
function doorway(m,x,z,trim,painted){
  box(m,frame(x,1.03,z+.03),.46,1.03,.04,painted?trim:door)
  box(m,frame(x,2.16,z+.09),.72,.1,.1,timber)
  box(m,frame(x+.3,1.0,z+.08),.025,.025,.025,iron)
}
function chimney(m,x,y,z){
  cylinder(m,frame(x,y,z),.26,.95,10,wall,1,[.2,.17,.15])
}
function ladder(m,x,y,z,rise){
  const lean=.32
  for(const s of [-.24,.24])box(m,frame(x+s,y+rise/2,z+Math.sin(lean)*rise/2,0,-lean),.035,rise/2+.25,.035,timber)
  for(let k=.35;k<rise;k+=.38)box(m,frame(x,y+k,z+Math.sin(lean)*(rise-k)*.96+.02,0,-lean),.26,.022,.022,timber)
}
function ramada(m,x,z,w,dep,h){
  for(const sx of [-1,1])for(const sz of [1]){
    box(m,frame(x+sx*(w/2-.15),h/2-.4,z+sz*dep),.08,(h+.8)/2,.08,timber)
  }
  box(m,frame(x,h+.05,z+dep*.5),w/2+.15,.07,dep/2+.12,timber)
  for(let i=0;i<9;i++)box(m,frame(x-w/2+w*i/8,h+.14,z+dep*.5),.04,.035,dep/2+.1,[.4,.31,.2])
}
function olla(m,x,z,r){
  ellipsoid(m,frame(x,r*.9,z).multiply(new T.Matrix4().makeScale(r,r*.95,r)),10,6,()=>clay,0)
}
function house(variant){
  const rng=random(4091+variant*977),m=new Mesher()
  const trim=trims[variant%trims.length],painted=variant%2===0
  const W=[6.4,8.2,7.4,9.6,4.4,7.0][variant],D=[5.2,5.6,6.2,5.0,3.8,6.0][variant]
  const H=[2.9,3.0,3.1,2.8,2.5,3.2][variant]
  block(m,0,0,W,D,H)
  vigas(m,0,D/2,W,H,Math.round(W/1.35))
  const front=D/2
  if(variant===4){
    doorway(m,0,front,trim,true)
    cylinder(m,frame(W/2+.7,0,front-.4),.38,1.05,12,iron,0,[.06,.07,.08])
  }else{
    doorway(m,-W*.18,front,trim,painted)
    opening(m,W*.2,1.55,front,.78,.82,trim)
    if(W>7)opening(m,-W*.4,1.55,front,.66,.72,trim)
    box(m,frame(W/2+.001,1.55,-D*.15,Math.PI/2),.36,.38,.03,glass)
  }
  if(variant===1){
    // An L-shaped wing to one side.
    block(m,W/2+1.6,-1.2,3.4,4.2,2.7)
    opening(m,W/2+1.6,1.5,.9,.7,.7,trim)
    ramada(m,-W*.12,front,W*.62,2.3,2.35)
  }
  if(variant===2||variant===5){
    // Stepped second storey toward the back with its own vigas and window.
    const w2=W*.56,d2=D*.55,x2=variant===2?W*.16:-W*.1,z2=-D*.2
    block(m,x2,z2,w2,d2,2.5,H)
    vigas(m,x2,z2+d2/2,w2,2.5,Math.round(w2/1.3),H)
    opening(m,x2,H+1.3,z2+d2/2,.66,.66,trim)
    // Up to the top floor: leaning on its front wall, standing on the roof.
    ladder(m,x2+w2*(variant===2?-.28:.28),H,z2+d2/2+.03,2.55)
    ladder(m,W*.38,0,front+.05,H+.2)
  }
  if(variant===3){
    // Long house with a portal along the front.
    ramada(m,0,front,W*.92,2.1,2.3)
    opening(m,-W*.08,1.55,front,.7,.8,trim)
  }
  if(variant===5){
    // Water tank on a timber stand at the side.
    for(const sx of [-1,1])for(const sz of [-1,1])box(m,frame(-W/2-2+sx*.7,1.1,sz*.7),.07,1.1+.8,.07,timber)
    cylinder(m,frame(-W/2-2,2.2,0),1.05,1.5,16,[.43,.45,.46],0,[.36,.38,.39])
  }
  chimney(m,W*(rng()<.5?.32:-.3),H,-D*.28)
  if(variant!==4){
    olla(m,-W*.18+.85,front+.45,.24)
    if(rng()<.6)olla(m,-W*.18+1.25,front+.3,.17)
  }
  return m.geometry()
}

// ------------------------------------------------- windmill and tank
function windTower(){
  const m=new Mesher(),steel=[.36,.36,.35]
  const H=9.2,base=1.3,top=.32
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const a=new V(sx*base,-.5,sz*base),b=new V(sx*top,H,sz*top)
    const mid=a.clone().add(b).multiplyScalar(.5),len=a.distanceTo(b)
    const q=new T.Quaternion().setFromUnitVectors(new V(0,1,0),b.clone().sub(a).normalize())
    const mat=new T.Matrix4().compose(mid,q,new V(1,1,1))
    box(m,mat,.05,len/2,.05,steel)
  }
  for(let k=1;k<5;k++){
    const y=k*H/5,r=base+(top-base)*(y+.5)/(H+.5)
    for(const [x,z,w,d] of [[0,r,r,.03],[0,-r,r,.03],[r,0,.03,r],[-r,0,.03,r]])box(m,frame(x,y,z),w,.03,d,steel)
  }
  box(m,frame(0,H+.1,0),.42,.12,.42,steel)
  box(m,frame(0,H+.55,-.25),.16,.2,.55,[.3,.3,.3])
  // Tail vane, the trademark of a ranch windmill.
  box(m,frame(0,H+.55,-1.6),.03,.55,.9,[.62,.6,.55])
  box(m,frame(0,H+.55,-.9),.04,.04,.7,steel)
  // Galvanised stock tank at its foot.
  cylinder(m,frame(2.6,-.3,1.4),1.9,1.05,24,[.42,.44,.45],0,[.18,.22,.24])
  return m.geometry()
}
function windFan(){
  const m=new Mesher(),blade=[.68,.66,.6]
  const n=16
  for(let i=0;i<n;i++){
    const a=i/n*TAU
    const mat=frame(Math.cos(a)*1.05,Math.sin(a)*1.05,0,0,0,a).multiply(new T.Matrix4().makeRotationX(.42))
    box(m,mat,.62,.12,.012,blade)
  }
  cylinder(m,frame(0,0,-.1,0,Math.PI/2),.22,.3,10,[.25,.25,.25])
  return m.geometry()
}

// ------------------------------------------------------------ mesas
// Flat-topped mesas, narrower buttes and spires, with a talus apron, a
// banded cliff and a pale cap rock. Unit radius and height.
const profiles=[
  [[1.42,-.35],[1.3,0],[1.1,.2],[1.02,.29],[.98,.55],[1,.6],[.97,.85],[1.01,.89],[.97,.96],[.92,1],[0,1]],
  [[1.45,-.35],[1.28,0],[.95,.3],[.74,.4],[.7,.62],[.72,.66],[.67,.9],[.7,.93],[.63,.99],[.58,1],[0,1]],
  [[1.35,-.35],[1.12,0],[.66,.28],[.45,.38],[.4,.66],[.42,.7],[.35,.92],[.38,.95],[.3,1],[.25,1.01],[0,1.01]]
]
function mesa(seed,type){
  const rng=random(seed),m=new Mesher()
  const seg=26,prof=profiles[type]
  const harm=[1,2,3,5,8].map(k=>[k,rng()*TAU,(.14+rng()*.1)/k**.7])
  const phase=rng()*6
  const outline=a=>1+harm.reduce((s,[k,p,w])=>s+w*Math.cos(k*a+p),0)
  const colour=y=>{
    if(y<.18)return [.6,.41,.29]
    if(y>.86)return y>.97?[.62,.49,.36]:[.72,.56,.41]
    const band=.5+.5*Math.sin(y*38+phase)
    return lerp3([.6,.31,.19],[.72,.45,.3],band*band)
  }
  const rings=prof.map(([r,y],i)=>{
    const row=[]
    for(let j=0;j<seg;j++){
      const a=j/seg*TAU,groove=y>.25&&y<.95?1+.05*Math.cos(11*a+i):1
      const rr=r*outline(a)*groove*(r>0?1+(rng()-.5)*.05:0)
      row.push(m.v(new V(Math.cos(a)*rr,y,Math.sin(a)*rr),colour(y),1))
    }
    return row
  })
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<seg;j++){
    const k=(j+1)%seg
    m.quad(rings[i][j],rings[i+1][j],rings[i+1][k],rings[i][k])
  }
  return m.geometry(true)
}

// ---------------------------------------------------------- material
const vertex=/*glsl*/`
attribute vec4 tone;
attribute vec4 tint;
uniform float reach;
varying vec3 P,N;
varying vec3 C;
varying float Y;
void main(){
  mat4 world=modelMatrix*instanceMatrix;
  vec3 origin=world[3].xyz;
  // Grow in from the edge of the streamed window instead of popping.
  float k=1.-smoothstep(reach*.84,reach,distance(origin,cameraPosition));
  vec4 w=world*vec4(position*k,1.);
  P=w.xyz;
  N=normalize(transpose(inverse(mat3(world)))*normal);
  C=mix(tone.rgb,tone.rgb*tint.rgb,tone.a);
  Y=position.y;
  gl_Position=projectionMatrix*(viewMatrix*w);
}`
const fragment=common+/*glsl*/`
varying vec3 P,N;
varying vec3 C;
varying float Y;
void main(){
  vec3 n=normalize(N);
  vec3 v=normalize(cameraPosition-P);
  if(dot(n,v)<-.1)n=-n;
  vec3 c=C;
  vec4 f=texture2D(fields,P.xz*.31+P.y*.17);
  #if KIND==3
    // Mesas: strata follow the world height; lighter haze than the
    // ground so the far rock keeps its colour.
    c*=.86+.22*f.g;
    c*=.95+.08*sin(P.y*.9+f.r*2.);
  #elif KIND==1
    // Hand-rendered adobe: blotchy plaster, a splash line of dirt at the
    // foot of each wall and soft sun-bleaching higher up.
    c*=.9+.17*f.r+.08*f.b;
    c*=mix(.8,1.,smoothstep(-.15,.75,Y));
    c*=1.+.06*smoothstep(1.4,3.,Y);
  #elif KIND==2
    // Strata in the cliffs follow the world height, not the model.
    c*=.86+.22*f.g;
    c*=.95+.08*sin(P.y*.9+f.r*2.);
  #else
    c*=.92+.14*f.g;
  #endif
  float sh=surfaceLight(P,n);
  float nl=max(0.,dot(n,sun));
  #if KIND==3
    // Far rock against the sun still glows with light bounced off the
    // desert floor instead of going flat grey.
    vec3 col=c*(ambientLight(n,P)*1.3+vec3(.2,.1,.04)*(1.-n.y)+keyLight*(nl*.95+.1));
  #else
    vec3 col=c*(ambientLight(n,P)+keyLight*(nl*sh+.05));
  #endif
  #if KIND==0
    // A faint waxy sheen on cactus skin.
    col+=keyLight*sh*.06*pow(max(0.,dot(n,normalize(sun+v))),22.);
  #endif
  #if KIND==3
    vec3 ray=P-cameraPosition;
    float dist=length(ray);
    col=mix(col,fogTint(ray/dist),1.-exp(-dist*.00034));
    gl_FragColor=vec4(col,1.);
  #else
    gl_FragColor=vec4(aerial(col,P),1.);
  #endif
}`
function material(u,kind,reach){
  return new T.ShaderMaterial({
    name:'Mesa Seca / '+['plants','adobe','rock','mesas'][kind],
    defines:{KIND:kind},
    uniforms:{...u,reach:{value:reach}},
    vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide
  })
}

const adobeTints=[[1,1,1],[1.05,.95,.88],[.95,.92,.87],[1.07,1,.85],[.9,.83,.77]]

// Near meshes cast shadows and appear in reflections (layer 0); far
// meshes are drawn by the main camera only (layer 7).
export class Desert extends ChunkScenery{
  constructor(u){
    super('Mesa Seca • desert')
    const plants=material(u,0,AHEAD*CHUNK-40),small=material(u,0,700),adobe=material(u,1,AHEAD*CHUNK-40),
      rock=material(u,2,700),far=material(u,3,1e7)
    this.materials=[plants,small,adobe,rock,far]
    const kind=(name,variants,build,perChunk,opts={})=>this.kind(name,variants,build,perChunk,{mat:plants,...opts})
    this.kinds={
      saguaro:kind('Saguaro',5,(i,lod)=>saguaro(811+i*131,lod,i),26,{lodFar:i=>saguaro(811+i*131,false,i)}),
      organ:kind('Organ pipe',3,(i,lod)=>organPipe(1907+i*61,lod),8,{lodFar:i=>organPipe(1907+i*61,false)}),
      barrel:kind('Barrel cactus',2,i=>barrel(311+i*17),9,{mat:small,ahead:8}),
      pear:kind('Prickly pear',3,i=>pricklyPear(5113+i*29),9,{mat:small,ahead:8}),
      shrub:kind('Desert scrub',3,i=>shrub(77+i*13),44,{mat:small,ahead:8}),
      rock:kind('Rock',3,i=>stone(9001+i*7),16,{mat:rock,ahead:8}),
      house:kind('Sand house',6,i=>house(i),8,{mat:adobe})
    }
    this.mesas()
    this.windmills()
    // Footprints for the HUD map (Chart reads villages.plots).
    this.plots=homes.map(h=>({d:h.d,l:h.l-Math.sign(h.l)*h.depth/2,depth:h.depth,width:h.w}))
  }
  // One chunk of road: random cacti, scrub and rocks, plus its houses.
  sow(index){
    const d0=index*CHUNK,rng=random(index*7919+0x51ed)
    const out={}
    for(const name in this.kinds)out[name]=[]
    if(d0>LENGTH+1500||d0+CHUNK< -1500)return out
    const sec=stageAt(clamp(d0,0,LENGTH-1))
    const p=new V(),q=new T.Quaternion(),e=new T.Euler(),s=new V(),mat=new T.Matrix4()
    const put=(name,variant,d,l,yaw,scale,stretch,tint,sink=.12,tilt=0)=>{
      sidePoint(d,l,0,p)
      p.y=terrainHeight(d,l)-sink*scale
      q.setFromEuler(e.set(tilt,yaw,tilt*.6,'YXZ'))
      mat.compose(p,q,s.set(scale,scale*stretch,scale))
      out[name].push({variant,l,m:mat.toArray(),t:tint})
    }
    // Plants keep off the shoulder and away from house yards. Clumps
    // follow broad noise so the flats alternate between thick stands
    // and bare sand.
    const clear=(d,l,margin)=>Math.abs(l)>margin&&padAt(d,l)<.04
    const clump=(d,l,scale)=>{
      const {x,z}=sidePoint(d,l,0,p)
      return smooth(-.45,.55,noise(x*scale+31.7,z*scale-12.2))
    }
    const thick=[1,1.25,.85,.95,1.2,1.05][sec]
    const pick=(n,margin,reach,power=1)=>{
      const list=[]
      for(let k=0;k<n;k++){
        const d=d0+rng()*CHUNK,side=rng()<.5?-1:1
        const l=side*(margin+Math.pow(rng(),power)*(reach-margin))
        list.push([d,l,rng()])
      }
      return list
    }
    for(const [d,l,r] of pick(Math.round((14+rng()*9)*thick),7.6,455)){
      if(!clear(d,l,7.6)||r>.25+.75*clump(d,l,.0061))continue
      const scale=.78+rng()*.48
      put('saguaro',Math.floor(rng()*5),d,l,rng()*TAU,scale,.9+rng()*.25,tintFor(rng,.22),.1,(rng()-.5)*.05)
    }
    for(const [d,l,r] of pick(Math.round((4+rng()*4)*thick),8,240)){
      if(!clear(d,l,8)||r>.3+.7*clump(d,l,.009))continue
      put('organ',Math.floor(rng()*3),d,l,rng()*TAU,.8+rng()*.45,.9+rng()*.3,tintFor(rng,.2))
    }
    for(const [d,l] of pick(4+Math.floor(rng()*5),6.4,70,1.3)){
      if(!clear(d,l,6.4))continue
      put('barrel',Math.floor(rng()*2),d,l,rng()*TAU,.8+rng()*.5,.85+rng()*.35,tintFor(rng,.2),.06)
    }
    for(const [d,l] of pick(4+Math.floor(rng()*5),6.6,90,1.3)){
      if(!clear(d,l,6.6))continue
      put('pear',Math.floor(rng()*3),d,l,rng()*TAU,.85+rng()*.55,.9+rng()*.2,tintFor(rng,.18),.04)
    }
    for(const [d,l,r] of pick(Math.round((28+rng()*16)*thick),5.9,170,1.45)){
      if(!clear(d,l,5.9)||r>.4+.6*clump(d,l,.017))continue
      const dead=rng()<.22
      put('shrub',Math.floor(rng()*3),d,l,rng()*TAU,.55+rng()*.8,.75+rng()*.4,dead?[1.25,1.05,.8]:tintFor(rng,.25),.15)
    }
    for(const [d,l] of pick(5+Math.floor(rng()*7),6.2,190,1.2)){
      if(!clear(d,l,6.2))continue
      const n=1+Math.floor(rng()*3),size=.35+rng()**2*1.9
      for(let k=0;k<n;k++){
        const dd=d+(rng()-.5)*size*3,ll=l+(rng()-.5)*size*3
        if(!clear(dd,ll,6.2))continue
        put('rock',Math.floor(rng()*3),dd,ll,rng()*TAU,size*(.5+rng()*.7),.8+rng()*.5,tintFor(rng,.2),.3,(rng()-.5)*.3)
      }
    }
    for(const h of homes){
      if(Math.floor(h.d/CHUNK)!==index)continue
      // Face the road: local +Z points at the centre line.
      const at=sidePoint(h.d,h.l),road=roadPoint(h.d,0)
      const yaw=Math.atan2(road.x-at.x,road.z-at.z)+h.turn
      const ground=Math.min(terrainHeight(h.d,h.l),terrainHeight(h.d+h.w*.4,h.l),terrainHeight(h.d-h.w*.4,h.l))
      at.y=ground-.18
      const flip=h.seed<.5?-1:1
      mat.compose(at,q.setFromEuler(e.set(0,yaw,0)),s.set(flip,1,1))
      out.house.push({variant:h.variant,l:h.l,m:mat.toArray(),t:adobeTints[h.tint]})
    }
    return out
  }
  update(d,time=0,force=false){
    this.spin(time)
    this.stream(d,force)
  }
  // Red rock on the horizon, fixed for the whole route.
  mesas(){
    const rng=random(0x77aa11),list=[]
    for(let d=-1300;d<LENGTH+1600;d+=240+rng()*480){
      const side=rng()<.5?-1:1,type=rng()<.5?0:rng()<.62?1:2
      const r=[140+rng()*200,75+rng()*100,36+rng()*44][type]
      const h=[85+rng()*90,120+rng()*110,105+rng()*85][type]
      const l=side*(660+r+rng()*1400)
      list.push({d,l,r,h,type,variant:Math.floor(rng()*2),yaw:rng()*TAU})
    }
    const geos=[0,1,2].flatMap(type=>[0,1].map(v=>({type,v,geo:mesa(3301+type*97+v*13,type)})))
    const p=new V(),q=new T.Quaternion(),s=new V(),mat=new T.Matrix4()
    const far=this.materials[4]
    for(const g of geos){
      const mine=list.filter(x=>x.type===g.type&&x.variant===g.v)
      const mesh=instanced(g.geo,far,Math.max(1,mine.length),7)
      mine.forEach((x,i)=>{
        sidePoint(x.d,x.l,0,p)
        p.y=altitude(x.d)-22
        mat.compose(p,q.setFromAxisAngle(new V(0,1,0),x.yaw),s.set(x.r,x.h+22,x.r))
        mesh.setMatrixAt(i,mat)
        mesh.geometry.attributes.tint.array.set(tintFor(rng,.16),i*4)
      })
      mesh.count=mine.length
      mesh.name='Mesa '+g.type+'.'+g.v
      this.root.add(mesh)
    }
  }
  // One ranch windmill and stock tank at each named hamlet.
  windmills(){
    const rng=random(0x6a17),sites=[]
    for(const h of hamlets){
      for(let tries=0;tries<24;tries++){
        const side=rng()<.5?-1:1,d=h.d+(rng()-.5)*120,l=side*(24+rng()*34)
        if(padAt(d,l)>0||padAt(d+6,l)>0||padAt(d-6,l)>0)continue
        sites.push({d,l,yaw:rng()*TAU,speed:1.4+rng()*1.2,phase:rng()*TAU})
        break
      }
    }
    const adobe=this.materials[2]
    this.towers=instanced(windTower(),adobe,sites.length,0)
    this.fans=instanced(windFan(),adobe,sites.length,0)
    this.towers.name='Windmill';this.fans.name='Windmill fan'
    const mat=new T.Matrix4(),q=new T.Quaternion(),p=new V()
    this.mills=sites.map((x,i)=>{
      sidePoint(x.d,x.l,0,p)
      p.y=terrainHeight(x.d,x.l)
      mat.compose(p,q.setFromAxisAngle(new V(0,1,0),x.yaw),new V(1,1,1))
      this.towers.setMatrixAt(i,mat)
      this.towers.geometry.attributes.tint.array.set([1,1,1,0],i*4)
      this.fans.geometry.attributes.tint.array.set([1,1,1,0],i*4)
      return {...x,base:p.clone()}
    })
    this.towers.count=this.fans.count=sites.length
    this.root.add(this.towers,this.fans)
  }
  spin(time){
    if(!this.mills?.length)return
    const mat=new T.Matrix4(),q=new T.Quaternion(),spin=new T.Quaternion(),p=new V()
    this.mills.forEach((x,i)=>{
      q.setFromAxisAngle(new V(0,1,0),x.yaw)
      spin.setFromAxisAngle(new V(0,0,1),x.phase+time*x.speed)
      p.set(0,9.75,.42).applyQuaternion(q).add(x.base)
      mat.compose(p,q.clone().multiply(spin),new V(1,1,1))
      this.fans.setMatrixAt(i,mat)
    })
    this.fans.instanceMatrix.needsUpdate=true
  }
}
