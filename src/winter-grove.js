// Col Blanc's forest, in the same records as the pass (scatter.js): the
// realistic firs, cypresses, birches, oaks and maples of Strada's forest,
// its tree-line crowns for distant woods, angular rocks and shrubs. The
// shaders (vegetation.js) lay snow on them when the winter map is active.
//
// Woods follow a broad noise field, so the valley alternates between dense
// forest and open snowfields. Glades along the road (glade) clear one side,
// now and then both, for a few hundred metres so the snowy hills show.
// Trees keep off the lakes, yards, castles and the decorated Christmas
// trees (winter-trees.js), which get their own fir.
import {Matrix4,Quaternion,Euler,Vector3 as V} from 'three'
import {CHUNK,TAU,random,noise,smooth,sidePoint,roadPoint,heading,terrainHeight,altitude,lakeAt} from './route.js'
import {padAt,castles} from './winter-sites.js'
import {xmasIn} from './winter-trees.js'
import {signPocket} from './sign-sites.js'

const STRIDE=20
const crown=[[17.37,19.37],[18.54,19.09],[16.42,22.58],[11.125,22.224],[3.957,16.827]]
const heights=[17.37,17.39,20.26,20.5,14.92]
const at=new V()

// 1 where a glade opens this side of the road to the snowy hills: about 45%
// of the road has one open side, a tenth both, in runs of 200-700 m.
export function glade(d,side){
  return smooth(.1,.34,.65*noise(d*.0028+side*13.7,side*5.3)+.65*noise(d*.0017+40.1,2.2))
}

// ground(d,l,h): a point on the streamed terrain triangulation (scatter.js).
export function winterGrove(index,ground){
  const start=index*CHUNK,end=start+CHUNK
  const rng=random(index*359+0x5ee7),u=(a,b)=>a+(b-a)*rng()
  const records=new Float32Array(3600*STRIDE)
  let n=0
  const mat=new Matrix4(),q=new Quaternion(),e=new Euler(),dims=new V()
  function put(id,p,x,y,z,rot,bri=1,tint=1,tilt=0,roll=0,attr=0){
    if(n>=records.length)return false
    q.setFromEuler(e.set(tilt,rot,roll,'YXZ'))
    mat.compose(p,q,dims.set(x,y,z))
    mat.toArray(records,n)
    records[n+3]=attr
    records[n+16]=bri*tint
    records[n+17]=bri*(1.025-tint*.025)
    records[n+18]=bri*(1.18-.18*tint)
    records[n+19]=id
    n+=STRIDE
    return true
  }
  // The tree-line crown that stands in for the tree beyond the detail range.
  function proxy(id,p,d,girth,scale,a,b,hue,phase,far){
    const [w,H]=crown[id]
    const view=roadPoint(d-60,1.3)
    const viewYaw=Math.atan2(view.x-p.x,view.z-p.z)
    const tile=(Math.round((viewYaw-a)*4/TAU)+32)%4+4*id
    if(!put(17,p,girth*w,scale*H,scale,0,b*.941,hue,0,0,phase))return
    records[n-STRIDE+7]=tile
    records[n-STRIDE+11]=far?1:0
    records[n-STRIDE+15]=d
  }
  // Broad woods: 0 on an open snowfield, 1 in dense forest. Firs take over
  // with height; the broadleaves keep to the valley floor.
  const wood=(d,l)=>{
    const {x,z}=sidePoint(d,l,0,at)
    return smooth(-.32,.42,noise(x*.0047+11.3,z*.0047-7.1)+.35*noise(x*.019,z*.019+3.3))
  }
  const species=(rise)=>{
    const r=rng()
    if(rise>60||r<.5)return 3
    return r<.6?4:r<.76?2:r<.88?0:1
  }
  const steep=(d,l)=>Math.abs(terrainHeight(d,l+3)-terrainHeight(d,l-3))/6
  const local=xmasIn(index).concat(xmasIn(index-1),xmasIn(index+1))
  const open=(d,l,r)=>lakeAt(d,l)>1.12+r/30&&padAt(d,l)<.02&&!local.some(t=>Math.hypot(t.d-d,t.l-l)<r+4.5)
  // A meadow between the road and each castle, widening back along the
  // approach, so the towers come into view well before the gate.
  const vista=(d,l)=>castles.some(c=>{
    if(Math.sign(l)!==Math.sign(c.l)||Math.abs(l)>Math.abs(c.l))return false
    const near=Math.abs(l)/Math.abs(c.l)
    return d<c.d+c.r+12&&d>c.d-c.r-12-90*(1-near)
  })
  function tree(d,l,id,h,a,far=false){
    const scale=h/heights[id]
    const girth=scale*u(.886,1.136)
    const b=u(.72,1.02)*(id===3||id===4?.9:1)
    // Winter leaves: a little paler and cooler than the pass in summer.
    const hue=u(.93,1.06)
    const phase=u(-3.7,3.7)
    if(!open(d,l,girth*3)||vista(d,l))return
    const p=ground(d,l,far?-.688:-.471)
    if(!far){
      if(signPocket(d,l,1.33*girth,.88*girth)>.01)return
      const r=(id===2?.729:id===0||id===1?.977:.393)*girth
      const floor=Math.min(ground(d,l-r).y,ground(d,l+r).y,ground(d-r,l).y,ground(d+r,l).y)
      p.y=Math.max(p.y-1.6,Math.min(p.y,floor+.008))
      put(id,p,girth,scale,girth,a,b,hue,0,0,phase)
    }
    proxy(id,p,d,girth,scale,a,b,hue,phase,far)
  }
  function rock(d,l,w,h,depth,b){
    if(!open(d,l,w))return
    const base=ground(d,l,-h*.45)
    put(5+Math.floor(rng()*4),base,w,h,depth,-heading(d)+u(-.4,.4),b,u(.93,1.09),u(-.2,.25),u(-.25,.13))
  }
  for(const s of [-1,1]){
    // The roadside rows: full trees, close enough to show every branch.
    // A glade leaves only the odd lone tree.
    for(let d=start+rng()*3;d<end;d+=u(2.2,4.6)){
      const g=1-.93*glade(d,s)
      const l=s*u(6.4,9.6),w=wood(d,l)
      if(rng()<(.2+.55*w)*g)tree(d,l,species(0),u(11.5,19.5),u(0,TAU))
      const l2=s*u(10.6,18),w2=wood(d,l2)
      if(rng()<(.22+.5*w2)*g)tree(d,l2,species(0),u(12,21.5),u(0,TAU))
    }
    // The woods beyond: tree-line crowns only, thinning on steep walls
    // and toward the bare upper slopes.
    for(let j=0;j<150;j++){
      const d=u(start,end),l=s*(18+Math.pow(rng(),1.3)*104)
      if(rng()>(.1+.9*wood(d,l))*(1-.95*glade(d,s)))continue
      const rise=terrainHeight(d,l)-altitude(d)
      tree(d,l,species(rise),u(12.5,22.5),u(0,TAU),true)
    }
    for(let j=0;j<130;j++){
      const d=u(start,end),l=s*(122+Math.pow(rng(),1.15)*330)
      if(rng()>(.06+.8*wood(d,l))*(1-.85*glade(d,s)))continue
      const rise=terrainHeight(d,l)-altitude(d)
      if(rise>125&&rng()<.8||steep(d,l)>1.05)continue
      tree(d,l,species(rise),u(13,23),u(0,TAU),true)
    }
    // Angular rocks along the shoulder and scattered boulders farther out.
    for(let d=start+rng()*6;d<end;d+=u(4.5,10)){
      if(rng()<.42){
        const w=u(.6,2),h=u(.5,1.7)+w*.4
        rock(d,s*(u(5.3,6.6)+w*.6),w,h,u(1.4,3.2),u(.75,1.15))
      }
      if(rng()<.16){
        const w=u(1.8,4.2)
        rock(d,s*u(9,40),w,u(1.6,4)+w*.3,u(2.4,5.5),u(.75,1.1))
      }
    }
    // Low shrubs poke through the snow on the verge.
    for(let j=0;j<16;j++){
      const d=u(start,end),l=s*u(5.4,9.5)
      if(rng()>.25+.5*wood(d,l)||!open(d,l,1))continue
      const h=u(.75,1.6),p=ground(d,l,-h*.129),w=h*u(1.01,1.44)
      put(14,p,w,h,w,u(0,TAU),u(.7,1.05),u(.92,1.05),u(-.2,.2),u(-.2,.2))
    }
  }
  // The Christmas trees' own firs, exactly where winter.js hangs the lights.
  for(const t of xmasIn(index)){
    const p=sidePoint(t.d,t.l,0,new V())
    p.y=t.y
    put(3,p,t.girth,t.scale,t.girth,t.yaw,.92,1,0,0,0)
    proxy(3,p,t.d,t.girth,t.scale,t.yaw,.92,1,0,false)
  }
  return records.slice(0,n)
}
