// Where Colline Verdi's model trees stand: the user's tree models from
// objects/ (processed by tools/model/process-tree.mjs into
// public/models/trees and drawn by tree-models.js).
//
// They are the trees nearest the road: lindens along the hedgerows and
// copses, lone lindens and big old trees out in the fields, the odd
// banyan as a landmark, and anime trees by the lake shores. Strada's own
// forest (hills-grove.js) fills the hilltop woods behind them and keeps
// clear of every one of these trunks.
import {CHUNK,random,noise,smooth,terrainHeight,lakeAt,lakes,lateral,TAU} from './route.js'
import {signPocket} from './sign-sites.js'

// Crown radius and height at scale 1, from public/models/trees/trees.json.
export const treeKinds={
  linden:{radius:7.32,height:18.5},
  'old-tree':{radius:12.7,height:13},
  banyan:{radius:8.44,height:15},
  'anime-tree':{radius:4.12,height:11.5}
}
export const treeIds=Object.keys(treeKinds)

// 1 where a copse or hedgerow comes down to this side of the road. Most
// of the road is open grass on both sides.
export function copse(d,side){
  return smooth(.22,.5,.7*noise(d*.0031+side*9.1,side*3.7)+.5*noise(d*.0012+17.3,1.9))
}

const cache=new Map()
// Every model tree whose trunk lies in chunk index: {id,d,l,y,yaw,scale,radius}.
// l is a layout offset (route.js); the crown never reaches the asphalt.
export function modelTreesIn(index){
  let list=cache.get(index)
  if(list)return list
  list=[]
  const start=index*CHUNK,rng=random(index*7307+0x3a1f),u=(a,b)=>a+(b-a)*rng()
  const pick=weights=>{
    let r=rng()*weights.reduce((s,[,w])=>s+w,0)
    for(const [id,w] of weights){if((r-=w)<=0)return id}
    return weights[0][0]
  }
  function plant(id,d,l,scale){
    const k=treeKinds[id],radius=k.radius*scale
    // Keep the crown off the four lanes (true metres beyond the edge line).
    if(lateral(Math.abs(l))-radius*.85<8.6)return false
    if(lakeAt(d,l)<1.3)return false
    for(const [dd,ll] of [[radius*.6,0],[-radius*.6,0],[0,radius*.6],[0,-radius*.6]])if(lakeAt(d+dd,l+ll)<1.08)return false
    if(signPocket(d,l,radius,radius)>.01)return false
    // Crowns may touch, not merge. Only this chunk's trees are checked, so
    // the placement never depends on which chunks were asked for first
    // (the forest worker and the page must agree); trunks keep off the
    // chunk ends instead.
    if(d-start<radius*.35||start+CHUNK-d<radius*.35)return false
    for(const t of list)if(Math.hypot(t.d-d,t.l-l)<(t.radius+radius)*.62)return false
    const slope=Math.abs(terrainHeight(d,l+2)-terrainHeight(d,l-2))/4+Math.abs(terrainHeight(d+2,l)-terrainHeight(d-2,l))/4
    if(slope>.55)return false
    let y=Infinity
    for(const [dd,ll] of [[0,0],[1.2,0],[-1.2,0],[0,1.2],[0,-1.2]])y=Math.min(y,terrainHeight(d+dd,l+ll))
    list.push({id,d,l,y:y-.25,yaw:u(0,TAU),scale,radius,tint:[u(.9,1.08),u(.92,1.08),u(.9,1.04)]})
    return true
  }
  for(const s of [-1,1]){
    // Hedgerows and copses: lindens, with the odd anime tree among them.
    for(let d=start+u(0,12);d<start+CHUNK;d+=u(13,21)){
      if(rng()>copse(d,s)*1.2)continue
      const id=rng()<.8?'linden':'anime-tree'
      plant(id,d,s*u(id==='linden'?12:9,id==='linden'?17:13),u(.82,1.1))
    }
    // Lone field trees.
    if(rng()<.55){
      const id=pick([['linden',.42],['old-tree',.34],['anime-tree',.24]])
      plant(id,start+u(0,CHUNK),s*u(id==='old-tree'?17:13,58),u(.85,1.12))
    }
  }
  // A banyan now and then, well out in the grass.
  if(rng()<.14){
    const s=rng()<.5?-1:1
    plant('banyan',start+u(0,CHUNK),s*u(18,52),u(.9,1.15))
  }
  // Anime trees and lindens along the lake shores, mostly on the far bank.
  for(const k of lakes){
    if(!k.near||k.d<start-k.rd*2||k.d>start+CHUNK+k.rd*2)continue
    const shore=random(Math.round(k.d)*13+index)
    for(let j=0;j<7;j++){
      const th=shore()*TAU,rho=1.32+shore()*.35
      const d=k.d+Math.cos(th)*rho*k.rd,l=k.l+Math.sin(th)*rho*k.rl
      if(Math.floor(d/CHUNK)!==index||Math.abs(l)<Math.abs(k.l)-k.rl*.4&&shore()<.6)continue
      plant(shore()<.6?'anime-tree':'linden',d,l,.8+shore()*.3)
    }
  }
  list.sort((a,b)=>a.d-b.d)
  cache.set(index,list)
  return list
}
// Distance from (d,l) to the nearest model tree's crown edge, in metres.
export function treeClearance(d,l){
  const i=Math.floor(d/CHUNK)
  let best=Infinity
  for(let j=i-1;j<=i+1;j++)for(const t of modelTreesIn(j))best=Math.min(best,Math.hypot(t.d-d,t.l-l)-t.radius*.7)
  return best
}
