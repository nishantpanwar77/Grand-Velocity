// Col Blanc settlements: snow-roofed cabins in a few named hamlets and
// between them, igloo camps of snow and ice, and four castles. The lists are
// fixed by their seed, so the terrain worker, the scenery and the HUD map
// all agree on every building.
//
// Coordinates are route stations: d along the road (m), l across it (m,
// positive is the right-hand side).
const LENGTH=24000, CHUNK=80

function rand(seed){
  let x=seed|0
  return ()=>{
    x=x+0x6d2b79f5|0
    let t=Math.imul(x^x>>>15,1|x)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}

// Named hamlets. Each one is a scenic start in the route menu.
export const hamlets=[
  {d:1960,name:'Chalets du Lac',detail:'Log cabins under the firs, a short walk from the first frozen lake.'},
  {d:5320,name:'Hameau des Pins',detail:'A handful of cabins in a clearing of tall snowy pines.'},
  {d:8640,name:'Saint Nicolas',detail:'The Christmas village: decorated trees, lit windows and snowmen by the road.'},
  {d:12060,name:'Les Granges',detail:'Barns and red cottages on the open slopes below Pic Blanc.'},
  {d:15380,name:'Refuge du Pic',detail:'The highest houses on the road, buried to the eaves in snow.'},
  {d:20420,name:'Les Etoiles',detail:'Chalets above the lakes where the road starts down to the finish.'},
  {d:22940,name:'Bout du Monde',detail:'The last cabins before the finish at Lac Polaire.'}
]
// Igloo camps: one named camp, then small ones scattered on the snowfields.
export const campSites=[
  {d:17640,name:'Camp des Igloos',detail:'A camp of snow-block igloos in the hollow of Combe des Ours.'}
]

// Castles stand back from the road on levelled ground. style ice: walls of
// clear ice blocks with tall spires; stone: grey walls and slate roofs.
export const castles=[
  {d:3700,l:-86,r:27,yard:16,style:'ice',variant:0,name:'Chateau de Glace',detail:'An ice palace of blue-white towers above the first frozen lakes.'},
  {d:10350,l:92,r:27,yard:16,style:'stone',variant:0,name:'Chateau des Neiges',detail:'An old stone castle under deep snow, its windows lit for the season.'},
  {d:16650,l:74,r:19,yard:14,style:'ice',variant:1,name:'Fort de Givre',detail:'A small fort of frost and ice guarding the way down to the igloo camp.'},
  {d:21650,l:-90,r:27,yard:16,style:'ice',variant:0,name:'Palais des Etoiles',detail:'The great ice palace of the starlit lakes, ringed by ice igloos.'}
]
export const homes=[]
export const igloos=[]
function free(list,d,l,r,gap){
  return !list.some(h=>Math.hypot(h.d-d,h.l-l)<h.r+r+gap)
}
const clear=(d,l,r,gap)=>free(homes,d,l,r,gap)&&free(castles,d,l,r,gap+4)&&free(igloos,d,l,r,gap)
function cluster(rng,d0,count,spread,both){
  let placed=0,guard=0
  const taken=[]
  while(placed<count&&guard++<count*12){
    const side=both?(rng()<.5?-1:1):(taken[0]?.side??(rng()<.5?-1:1))
    const w=6+rng()*3.4, depth=5+rng()*2.6
    const back=rng()<.3&&count>3
    const l=side*(back?40+rng()*22:16+rng()*12)
    const d=d0+(rng()*2-1)*spread
    const r=.5*Math.hypot(w,depth)
    if(!clear(d,l,r,4))continue
    const home={d,l,side,w,depth,r,yard:9,variant:Math.floor(rng()*6),turn:(rng()-.5)*.22,tint:Math.floor(rng()*5),seed:rng()}
    taken.push(home);homes.push(home)
    placed++
  }
}
// ice is the share of igloos built of clear ice instead of snow blocks.
function camp(rng,d0,count,spread,reach,ice=.35,l0=null){
  const side=rng()<.5?-1:1
  l0??=side*(18+rng()*reach)
  let placed=0,guard=0
  while(placed<count&&guard++<count*14){
    const r=2.3+rng()*1.1
    const d=d0+(rng()*2-1)*spread,l=l0+(rng()*2-1)*spread*.8
    if(Math.abs(l)<13)continue
    if(!free(igloos,d,l,r,2.2)||!free(homes,d,l,r,6)||!free(castles,d,l,r,3))continue
    igloos.push({d,l,r,yard:7,variant:Math.floor(rng()*2),ice:rng()<ice,yaw:rng()*Math.PI*2,seed:rng()})
    placed++
  }
}
{
  const rng=rand(0x51a7e2)
  for(const h of hamlets)cluster(rng,h.d,5+Math.floor(rng()*4),70,true)
  // Homes between the hamlets: a cabin or a small group in roughly one
  // chunk out of four, never close to a named hamlet or a castle.
  for(let d=420;d<LENGTH-260;d+=CHUNK){
    if(hamlets.some(h=>Math.abs(h.d-d)<260)||castles.some(c=>Math.abs(c.d-d)<150))continue
    if(rng()>.26)continue
    const n=rng()<.45?1:rng()<.6?2:3
    cluster(rng,d+rng()*CHUNK,n,n>1?30:18,n>2)
  }
  for(const c of campSites)camp(rng,c.d,9,30,14,.45)
  // Ice igloos gather round the foot of each ice castle.
  for(const c of castles)if(c.style==='ice'){
    const l0=c.l-Math.sign(c.l)*(c.r+c.yard*.4)
    camp(rng,c.d,5,c.r+6,0,.8,l0)
  }
  for(let d=600;d<LENGTH-300;d+=CHUNK){
    if(hamlets.some(h=>Math.abs(h.d-d)<200)||campSites.some(c=>Math.abs(c.d-d)<300))continue
    if(rng()>.1)continue
    camp(rng,d+rng()*CHUNK,1+Math.floor(rng()*3),9,46)
  }
  homes.sort((a,b)=>a.d-b.d)
  igloos.sort((a,b)=>a.d-b.d)
}

// Each chunk lists the buildings whose yard reaches into it.
const buckets=new Map()
for(const h of [...homes,...igloos,...castles]){
  const a=Math.floor((h.d-h.r-h.yard)/CHUNK),b=Math.floor((h.d+h.r+h.yard)/CHUNK)
  for(let k=a;k<=b;k++){
    if(!buckets.has(k))buckets.set(k,[])
    buckets.get(k).push(h)
  }
}
// 1 on a building pad, fading to 0 at the edge of its yard. The terrain
// levels the snow under each one; the scenery keeps trees off it.
export function padAt(d,l){
  const list=buckets.get(Math.floor(d/CHUNK))
  if(!list)return 0
  let pad=0
  for(const h of list){
    const dist=Math.hypot(d-h.d,l-h.l)-h.r
    if(dist<h.yard){
      const f=Math.min(1,Math.max(0,(h.yard-dist)/h.yard))
      pad=Math.max(pad,f*f*(3-2*f))
    }
  }
  return pad
}

// Scenic starts for the route menu: hamlets, castles, the igloo camp, the finish.
export const winterLookouts=[
  ...[...hamlets,...campSites,...castles].sort((a,b)=>a.d-b.d).map(h=>[Math.max(60,h.d-170),h.name,h.detail]),
  [23880,'Lac Polaire','The last straight runs along the frozen lake to the finish line.']
]
