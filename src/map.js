// Which world this page builds. The route, terrain and scenery are made once
// at load, so changing maps saves the choice and reloads the page.
//
// Read order: ?map=desert in the address, then the saved choice. The scenery
// worker cannot see either, so the page passes the id in the worker's name.
export const maps=[
  {id:'sera',name:'Passo Sera',label:'Alpine pass',detail:'Lakes, forests, villages and tunnels over a mountain pass.'},
  {id:'desert',name:'Mesa Seca',label:'Desert highway',detail:'A long, empty desert road past cacti, sand houses and red mesas.'},
  {id:'winter',name:'Col Blanc',label:'Winter road',detail:'A snowy mountain road past Christmas trees, frozen lakes, cabins and igloos.'},
  {id:'hills',name:'Colline Verdi',label:'Green hills',detail:'A winding road over rolling green hills, past forested hilltops and lakes.'}
]
const storeKey='grand-velocity-map'
const known=id=>maps.some(m=>m.id===id)
function detect(){
  const g=globalThis
  // Inside the landscape worker: see Landscape in landscape.js.
  if(typeof g.WorkerGlobalScope!=='undefined'&&typeof g.name==='string'&&g.name.startsWith('gv-map:')){
    const id=g.name.slice(7)
    return known(id)?id:'sera'
  }
  try{
    // Private drives run on Passo Sera; an invite link always opens it.
    if((g.location?.hash??'').includes('join='))return 'sera'
    const params=new URLSearchParams(g.location?.search??'')
    const asked=params.get('map')
    if(known(asked))return asked
    // Automated runs (?test=1) stay on the default map unless told otherwise.
    if(params.get('test')==='1')return 'sera'
    const saved=g.localStorage?.getItem(storeKey)
    if(known(saved))return saved
  }catch{}
  return 'sera'
}
export const mapId=detect()
export const desert=mapId==='desert'
export const winter=mapId==='winter'
export const hills=mapId==='hills'
// The pass is the only map with Strada's landmarks: tunnels, bridges,
// villages, the lake and the forest. The others are open roads.
export const alpine=mapId==='sera'
export const mapIndex=maps.findIndex(m=>m.id===mapId)
export const currentMap=maps[mapIndex]
export const workerName='gv-map:'+mapId
// Personal bests are kept per map in the saved preferences.
export const bestKey={sera:'best',desert:'bestDesert',winter:'bestWinter',hills:'bestHills'}[mapId]

export function chooseMap(id){
  if(!known(id)||id===mapId)return false
  try{localStorage.setItem(storeKey,id)}catch{}
  const url=new URL(location.href)
  // An explicit ?map= would override the saved choice after the reload.
  if(url.searchParams.has('map')){
    url.searchParams.set('map',id)
    location.replace(url.href)
  }else location.reload()
  return true
}
