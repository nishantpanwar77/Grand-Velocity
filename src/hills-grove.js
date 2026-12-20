// Colline Verdi's trees, in the same records as the pass (scatter.js): the
// firs, cypresses, birches, oaks and maples of Strada's forest, with its
// tree-line crowns for the distant woods.
//
// The fields stay open. Woods gather on the hilltops (route.js, hilltop)
// and on the high slopes, with a dark fir crown on each summit and
// broadleaves on its flanks. Near the road there are only lone field
// trees, the odd copse and a hedgerow now and then, so the rolling grass
// shows on both sides. Tall grass and wildflowers line the verge.
import {Matrix4,Quaternion,Euler,Vector3 as V} from 'three'
import {CHUNK,TAU,random,noise,smooth,sidePoint,roadPoint,heading,terrainHeight,altitude,lakeAt,hilltop} from './route.js'
import {signPocket} from './sign-sites.js'
import {copse,treeClearance} from './hills-trees.js'
export {copse}

const STRIDE=20
const crown=[[17.37,19.37],[18.54,19.09],[16.42,22.58],[11.125,22.224],[3.957,16.827]]
const heights=[17.37,17.39,20.26,20.5,14.92]
const at=new V()

// ground(d,l,h): a point on the streamed terrain triangulation (scatter.js).
export function hillsGrove(index,ground){
  const start=index*CHUNK,end=start+CHUNK
  const rng=random(index*359+0x4a11),u=(a,b)=>a+(b-a)*rng()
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
  // 0 on the open fields, 1 in the hilltop woods.
  const wood=(d,l)=>{
    const {x,z}=sidePoint(d,l,0,at)
    const rise=terrainHeight(d,l)-altitude(d)
    return Math.max(hilltop(x,z)*smooth(14,46,rise),smooth(58,96,rise))
  }
  // Firs and cypresses crown the summits; broadleaves keep to the flanks
  // and stand alone in the fields.
  const species=(w)=>{
    const r=rng()
    if(w>.6)return r<.62?3:r<.74?4:r<.88?2:0
    return r<.32?2:r<.56?0:r<.76?1:r<.9?3:4
  }
  const steep=(d,l)=>Math.abs(terrainHeight(d,l+3)-terrainHeight(d,l-3))/6
  // Clear of the lakes and of the model trees' crowns (hills-trees.js).
  const open=(d,l,r)=>lakeAt(d,l)>1.12+r/30&&(Math.abs(l)>80||treeClearance(d,l)>r*.6)
  function tree(d,l,id,h,a,far=false){
    const scale=h/heights[id]
    const girth=scale*u(.886,1.136)
    const b=u(.74,1.04)*(id===3||id===4?.9:1)
    // Summer leaves: a touch brighter and warmer than the pass.
    const hue=u(.97,1.1)
    const phase=u(-3.7,3.7)
    if(!open(d,l,girth*3))return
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
  for(const s of [-1,1]){
    // Near the road the model trees (hills-trees.js) stand in the copses
    // and fields; Strada's trees thicken the copses behind them and run
    // up into the woods.
    for(let d=start+rng()*4;d<end;d+=u(3,6.5)){
      const c=copse(d,s)
      const l=s*u(9.5,14),w=wood(d,l)
      if(rng()<.01+.2*c+.5*w)tree(d,l,species(w),u(10.5,18),u(0,TAU))
      const l2=s*u(16,32),w2=wood(d,l2)
      if(rng()<.015+.32*c+.55*w2)tree(d,l2,species(w2),u(11,20),u(0,TAU))
    }
    // The woods beyond: tree-line crowns on the hilltops and high slopes,
    // with a scatter of lone trees across the fields between them.
    for(let j=0;j<150;j++){
      const d=u(start,end),l=s*(26+Math.pow(rng(),1.2)*110)
      const w=wood(d,l)
      if(rng()>.025+.95*w)continue
      tree(d,l,species(w),u(12,21),u(0,TAU),true)
    }
    for(let j=0;j<170;j++){
      const d=u(start,end),l=s*(132+Math.pow(rng(),1.1)*320)
      const w=wood(d,l)
      if(rng()>.02+.92*w||steep(d,l)>.9)continue
      tree(d,l,species(w),u(13,23),u(0,TAU),true)
    }
    // A few field boulders, half sunk in the grass.
    for(let d=start+rng()*20;d<end;d+=u(30,70)){
      if(rng()>.3)continue
      const l=s*u(9,40),w0=u(.9,2.4)
      if(!open(d,l,w0))continue
      const base=ground(d,l,-w0*.5)
      put(5+Math.floor(rng()*4),base,w0,w0*u(.6,.9),w0*u(1.1,1.6),-heading(d)+u(-.4,.4),u(.8,1.05),u(.95,1.08),u(-.2,.2),u(-.2,.2))
    }
    // Low shrubs along the hedgerows.
    for(let j=0;j<12;j++){
      const d=u(start,end),l=s*u(6,11)
      if(rng()>.08+.7*copse(d,s)||!open(d,l,1))continue
      const h=u(.75,1.5),p=ground(d,l,-h*.129),w=h*u(1.01,1.44)
      put(14,p,w,h,w,u(0,TAU),u(.78,1.08),u(.95,1.1),u(-.2,.2),u(-.2,.2))
    }
  }
  // Tall grass and wildflowers line both verges. A separate seed keeps
  // the trees above invariant.
  const blades=random(index*557+0x61e5)
  for(const s of [-1,1]){
    for(let i=0;i<240;i++){
      const d=start+CHUNK*(i+blades())/240
      const a=4.82+.18*blades()+blades()**2*3.4
      const l=s*a
      const bunch=noise(d*.297,s*28.76+a*.956)
      if(blades()>.86+bunch*.2)continue
      if(signPocket(d,l,.5,.4)>.01||!open(d,l,.6))continue
      const width=.45+blades()*.55,height=(.16+blades()*.32)*(.92+.18*bunch)
      const plant=ground(d,l,-.018-height*.071)
      const flowers=noise(d*.18,l*.47)>.05?blades():0
      put(23,plant,width,height,width,blades()*TAU,.74+.44*blades(),.92+.3*blades(),0,0,flowers)
    }
  }
  return records.slice(0,n)
}
