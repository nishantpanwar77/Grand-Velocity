// Mesa Seca homesteads. Sand houses stand in a few named hamlets and as
// random single farms between them. The list is fixed by its seed, so the
// terrain worker, the scenery and the HUD map all agree on every house.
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
  {d:2160,name:'Rancho Alegre',detail:'A ranch house and its sheds sit back from the road among saguaros.'},
  {d:6420,name:'Casas del Pozo',detail:'Sand houses gather round the old well on both sides of the road.'},
  {d:8760,name:'Los Adobes',detail:'The largest settlement on the road: flat roofs, timber beams and blue doors.'},
  {d:11480,name:'Adobe row',detail:'A short row of houses faces the highway before the red rock flats.'},
  {d:14820,name:'San Isidro',detail:'A farming hamlet on the high plain, with mesas behind it.'},
  {d:18940,name:'Agua Dulce',detail:'Two-storey adobes and a water tank beside a long sweeping bend.'},
  {d:22620,name:'La Posada',detail:'The last houses before the finish at Pozo Viejo.'}
]

export const homes=[]
function cluster(rng,d0,count,spread,both){
  let placed=0,guard=0
  const taken=[]
  while(placed<count&&guard++<count*12){
    const side=both?(rng()<.5?-1:1):(taken[0]?.side??(rng()<.5?-1:1))
    const w=5.2+rng()*4.2, depth=4.4+rng()*2.8
    const back=rng()<.3&&count>3
    const l=side*(back?40+rng()*22:15.5+rng()*12)
    const d=d0+(rng()*2-1)*spread
    const r=.5*Math.hypot(w,depth)
    if(taken.some(h=>Math.hypot(h.d-d,h.l-l)<h.r+r+3.6))continue
    const home={d,l,side,w,depth,r,variant:Math.floor(rng()*6),turn:(rng()-.5)*.22,tint:Math.floor(rng()*5),seed:rng()}
    taken.push(home);homes.push(home)
    placed++
  }
}
{
  const rng=rand(0x2d7a51)
  for(const h of hamlets)cluster(rng,h.d,5+Math.floor(rng()*4),70,true)
  // Isolated farms: one or two houses in roughly one chunk out of ten,
  // never close to a named hamlet or the start and finish.
  for(let d=420;d<LENGTH-260;d+=CHUNK){
    if(hamlets.some(h=>Math.abs(h.d-d)<260))continue
    if(rng()>.105)continue
    cluster(rng,d+rng()*CHUNK,rng()<.35?2:1,18,false)
  }
  homes.sort((a,b)=>a.d-b.d)
}

// Each chunk lists the homes whose yard reaches into it.
const yard=9
const buckets=new Map()
for(const h of homes){
  const a=Math.floor((h.d-h.r-yard)/CHUNK),b=Math.floor((h.d+h.r+yard)/CHUNK)
  for(let k=a;k<=b;k++){
    if(!buckets.has(k))buckets.set(k,[])
    buckets.get(k).push(h)
  }
}
export function homesNear(d){
  return buckets.get(Math.floor(d/CHUNK))??[]
}
// 1 on a house pad, fading to 0 at the edge of its yard. The terrain uses
// this to level the dunes under each house; scenery keeps plants off it.
export function padAt(d,l){
  const list=buckets.get(Math.floor(d/CHUNK))
  if(!list)return 0
  let pad=0
  for(const h of list){
    const dist=Math.hypot(d-h.d,l-h.l)-h.r
    if(dist<yard){
      const f=Math.min(1,Math.max(0,(yard-dist)/yard))
      pad=Math.max(pad,f*f*(3-2*f))
    }
  }
  return pad
}

// Scenic starts for the route menu: one per hamlet, then the finish.
export const desertLookouts=[
  ...hamlets.map(h=>[Math.max(60,h.d-170),h.name,h.detail]),
  [23880,'Pozo Viejo','The last straight runs to the old well and the finish line.']
]
