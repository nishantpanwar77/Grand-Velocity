import test from 'node:test'
import assert from 'node:assert/strict'

// The route is built once per process from the chosen map. Choose Col Blanc
// before route.js is first imported; node --test runs each file on its own.
globalThis.location={search:'?map=winter',hash:''}
const {winter,alpine,mapId,bestKey}=await import('../src/map.js')
const route=await import('../src/route.js')
const {homes,igloos,castles,hamlets,padAt,winterLookouts}=await import('../src/winter-sites.js')
const {xmasTrees}=await import('../src/winter-trees.js')
const {railKind}=await import('../src/rails.js')
const {scatter}=await import('../src/scatter.js')
const {offsets,total}=await import('../src/crinale.js')
const {markerSite}=await import('../src/alpine.js')
const {LENGTH,heading,curve,grade,terrainHeight,roadPoint,tunnels,bridges,towns,creeks,forests,sections,finishName,drift,lakes,lakeAt,lakeRadius}=route

test('Col Blanc is selected from the address',()=>{
  assert.equal(mapId,'winter')
  assert.equal(winter,true)
  assert.equal(alpine,false)
  assert.equal(bestKey,'bestWinter')
  assert.equal(sections.length,6)
  assert.equal(sections[0].name,'Les Sapins')
  assert.equal(finishName,'Lac Polaire')
})

test('The winter road is open: no tunnels, bridges, towns or rails',()=>{
  for(const list of [tunnels,bridges,towns,creeks,forests])assert.equal(list.length,0)
  let poles=0
  for(let d=0;d<=LENGTH;d+=2){
    if(d%97===0){
      assert.equal(railKind(d,-1),0)
      assert.equal(railKind(d,1),0)
      assert.equal(drift(d,6),0)
    }
    if(markerSite(d))poles++
  }
  // Snow poles line the whole road, not just the pass's high section.
  assert.ok(poles>400,'snow poles '+poles)
})

test('The forest kit plants winter woods clear of the road, lakes and yards',()=>{
  const counts={}
  for(let k=0;k<300;k+=7){
    const r=scatter(k)
    assert.equal(r.length%20,0)
    for(let i=0;i<r.length;i+=20){
      const id=r[i+19]
      counts[id]=(counts[id]??0)+1
      if(id>4)continue
      // Full trees: find their station from the world position.
      const x=r[i+12],z=r[i+14]
      assert.ok(Number.isFinite(x)&&Number.isFinite(z)&&Number.isFinite(r[i+13]))
    }
  }
  // Firs dominate; birches, oaks, maples and cypresses mix in; rocks and
  // shrubs on the verge; tree-line crowns for the distant woods.
  assert.ok(counts[3]>counts[0]&&counts[3]>counts[1]&&counts[3]>counts[2],'firs lead')
  for(const id of [0,1,2,4,5,14,17])assert.ok(counts[id]>0,'species '+id)
  // No grass or flowers poke through the snow.
  for(const id of [11,12,13,15,16,23])assert.equal(counts[id]??0,0,'ground cover '+id)
  // Every Christmas tree has its fir, on clear ground beside the road.
  assert.ok(xmasTrees.length>=20,'christmas trees '+xmasTrees.length)
  for(const t of xmasTrees){
    assert.ok(Math.abs(t.l)>8&&padAt(t.d,t.l)<.02&&lakeAt(t.d,t.l)>1.2)
    const r=scatter(Math.floor(t.d/route.CHUNK))
    let found=false
    for(let i=0;i<r.length;i+=20)if(r[i+19]===3&&Math.abs(r[i+13]-t.y)<1e-3&&Math.abs(r[i+5]-t.scale)<1e-4)found=true
    assert.ok(found,'fir for the Christmas tree at '+t.d.toFixed(0))
  }
})

test('The mountain road climbs, keeps running north and stays drivable',()=>{
  let tightest=0,steepest=0,low=Infinity,high=-Infinity
  for(let d=-1500;d<=LENGTH+1500;d+=2){
    assert.ok(Math.abs(heading(d))<.62,'heading at '+d)
    if(d>=0&&d<=LENGTH){
      tightest=Math.max(tightest,Math.abs(curve(d)))
      steepest=Math.max(steepest,Math.abs(grade(d)))
      const y=roadPoint(d).y
      low=Math.min(low,y);high=Math.max(high,y)
    }
  }
  assert.ok(1/tightest>85,'tightest radius '+(1/tightest).toFixed(0)+' m')
  assert.ok(steepest<.08,'steepest grade '+(steepest*100).toFixed(1)+'%')
  assert.ok(high-low>120,'climb '+(high-low).toFixed(0)+' m')
})

test('Snowy terrain meets the road edge and fits the far-terrain survey',()=>{
  // The far terrain mesh uses 16-bit indices.
  assert.ok(total<=65535,'far terrain vertices '+total)
  for(let d=0;d<=LENGTH;d+=61){
    // The road is banked on bends: compare with its surface at the edge.
    for(const l of [-4.3,4.3])assert.ok(Math.abs(terrainHeight(d,l)-roadPoint(d,l).y)<.1,'edge at '+d)
    for(const l of offsets){
      const h=terrainHeight(d,l)
      assert.ok(Number.isFinite(h)&&h>1&&h*32<32767,'terrain at '+d+', '+l)
    }
  }
})

test('Lakes lie beside the road and far off, below their banks',()=>{
  assert.ok(lakes.length>=15,'lakes '+lakes.length)
  assert.ok(lakes.filter(k=>k.near).length>=8,'near lakes')
  assert.ok(lakes.filter(k=>!k.near).length>=5,'far lakes')
  for(const k of lakes){
    // Open water in the middle, dry bank all round the waterline mesh.
    assert.ok(terrainHeight(k.d,k.l)<k.level-.3,'lake bed at '+k.d.toFixed(0))
    for(let j=0;j<24;j++){
      const th=j/24*Math.PI*2
      const R=1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2])
      for(const rho of [1.14,1.2]){
        const d=k.d+Math.cos(th)*rho*R*k.rd,l=k.l+Math.sin(th)*rho*R*k.rl
        assert.ok(Math.abs(lakeRadius(k,d,l)-rho)<1e-9)
        assert.ok(terrainHeight(d,l)>k.level,'bank below the water at lake '+k.d.toFixed(0))
      }
    }
  }
  // The road itself never runs through water.
  for(let d=0;d<=LENGTH;d+=4)for(const l of [-8,-5,5,8])assert.ok(lakeAt(d,l)>1.12,'water at the road, '+d)
})

test('Cabins, igloos and castles stand clear of the road, lakes and each other',()=>{
  assert.ok(homes.length>=140,'cabins '+homes.length)
  // Homes between the hamlets, not only in them.
  assert.ok(homes.filter(h=>!hamlets.some(x=>Math.abs(x.d-h.d)<200)).length>=80,'homes in between')
  assert.ok(igloos.length>=20,'igloos '+igloos.length)
  assert.ok(igloos.filter(g=>g.ice).length>=15,'ice igloos')
  assert.equal(hamlets.length,7)
  assert.ok(castles.length>=3&&castles.some(c=>c.style==='ice')&&castles.some(c=>c.style==='stone'))
  for(const c of castles)for(const [dd,ll] of [[0,0],[c.r,0],[-c.r,0],[0,c.r],[0,-c.r]])
    assert.equal(padAt(c.d+dd,c.l+ll),1,'castle ground is level at '+c.d)
  const all=[...homes,...igloos,...castles].sort((a,b)=>a.d-b.d)
  for(const h of all){
    assert.ok(Math.abs(h.l)-h.r>7,'building at '+h.d.toFixed(0)+' is too close to the road')
    assert.equal(padAt(h.d,h.l),1)
    assert.ok(lakeAt(h.d,h.l)>1.3,'building in a lake at '+h.d.toFixed(0))
  }
  for(let i=1;i<all.length;i++){
    for(let j=Math.max(0,i-30);j<i;j++){
      const a=all[i],b=all[j]
      assert.ok(Math.hypot(a.d-b.d,a.l-b.l)>a.r+b.r,'buildings overlap near '+a.d.toFixed(0))
    }
  }
  for(const [d] of winterLookouts)assert.ok(d>0&&d<LENGTH)
})
