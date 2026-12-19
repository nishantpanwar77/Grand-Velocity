// Shared kit for the open-road maps (Mesa Seca, Col Blanc): small mesh
// builders for code-made scenery, and the instanced, chunk-streamed
// layout both maps use. Nothing here knows about a particular map.
import * as T from 'three'
import {CHUNK} from './route.js'

export const V=T.Vector3,TAU=Math.PI*2

// ---------------------------------------------------------------- meshes
// Vertex colour carries a fourth channel: 1 where the instance tint
// applies (adobe walls, plant skin), 0 for fixed colours such as timber.
export class Mesher{
  pos=[];col=[];idx=[]
  v(p,c,mask=1){
    this.pos.push(p.x,p.y,p.z)
    this.col.push(c[0],c[1],c[2],mask)
    return this.pos.length/3-1
  }
  quad(a,b,c,d){this.idx.push(a,b,c,a,c,d)}
  geometry(flat=false){
    let g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    g.setAttribute('tone',new T.Float32BufferAttribute(this.col,4))
    g.setIndex(this.idx)
    if(flat)g=g.toNonIndexed()
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}
const corners=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
const faces=[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]
const turn=new T.Quaternion(),euler=new T.Euler()
export function frame(x,y,z,yaw=0,pitch=0,roll=0){
  turn.setFromEuler(euler.set(pitch,yaw,roll,'YXZ'))
  return new T.Matrix4().compose(new V(x,y,z),turn,new V(1,1,1))
}
// A box from its centre and half sizes. top colours the upper face.
export function box(m,mat,hx,hy,hz,c,mask=0,top=c){
  const p=corners.map(([x,y,z])=>new V(x*hx,y*hy,z*hz).applyMatrix4(mat))
  faces.forEach((f,i)=>{
    const colour=i===4?top:c
    const k=f.map(j=>m.v(p[j],colour,mask))
    m.quad(k[0],k[1],k[2],k[3])
  })
}
export function cylinder(m,mat,r,h,seg,c,mask=0,top=c){
  const base=m.pos.length/3
  for(let i=0;i<seg;i++){
    const a=i/seg*TAU
    m.v(new V(Math.cos(a)*r,0,Math.sin(a)*r).applyMatrix4(mat),c,mask)
    m.v(new V(Math.cos(a)*r,h,Math.sin(a)*r).applyMatrix4(mat),c,mask)
  }
  for(let i=0;i<seg;i++){
    const j=(i+1)%seg
    m.quad(base+2*i,base+2*i+1,base+2*j+1,base+2*j)
  }
  const centre=m.v(new V(0,h,0).applyMatrix4(mat),top,mask)
  const rim=[]
  for(let i=0;i<seg;i++){
    const a=i/seg*TAU
    rim.push(m.v(new V(Math.cos(a)*r,h,Math.sin(a)*r).applyMatrix4(mat),top,mask))
  }
  for(let i=0;i<seg;i++)m.idx.push(centre,rim[(i+1)%seg],rim[i])
}
// Ellipsoid around the origin of mat, radii folded into mat. jitter
// roughens the surface (scrub, stones).
export function ellipsoid(m,mat,seg,rings,colour,mask=1,jitter=0,rng=Math.random){
  const base=m.pos.length/3
  const at=(x,y,z,t)=>{
    const k=1+jitter*(rng()-.5)
    return m.v(new V(x*k,y*k,z*k).applyMatrix4(mat),colour(t),mask)
  }
  const bottom=at(0,-1,0,0)
  for(let i=1;i<rings;i++){
    const phi=-Math.PI/2+i*Math.PI/rings,y=Math.sin(phi),r=Math.cos(phi)
    for(let j=0;j<seg;j++){
      const a=j/seg*TAU
      at(r*Math.cos(a),y,r*Math.sin(a),i/rings)
    }
  }
  const top=at(0,1,0,1)
  const ring=i=>base+1+(i-1)*seg
  for(let j=0;j<seg;j++){
    const k=(j+1)%seg
    m.idx.push(bottom,ring(1)+j,ring(1)+k)
    for(let i=1;i<rings-1;i++)m.quad(ring(i)+j,ring(i+1)+j,ring(i+1)+k,ring(i)+k)
    m.idx.push(top,ring(rings-1)+k,ring(rings-1)+j)
  }
}
// A ribbed stem along a centre line, closed by a dome. side is any
// direction perpendicular to the whole path (the stem's bending plane).
export function stem(m,pts,radii,side,ribs,depth,radial,skin,dome=true){
  const n=pts.length,T0=new V(),B=new V(),N=new V(),dir=new V()
  const start=m.pos.length/3
  const ring=(p,r,t,fade=1)=>{
    for(let j=0;j<radial;j++){
      const a=j/radial*TAU,crest=Math.cos(ribs*a)
      dir.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B,Math.sin(a))
      m.v(p.clone().addScaledVector(dir,r*(1+depth*fade*crest)),skin(t,ribs?.5+.5*crest*fade:.45),1)
    }
  }
  for(let i=0;i<n;i++){
    T0.subVectors(pts[Math.min(i+1,n-1)],pts[Math.max(i-1,0)]).normalize()
    B.copy(side).addScaledVector(T0,-side.dot(T0)).normalize()
    N.crossVectors(B,T0)
    ring(pts[i],radii[i],i/(n-1))
  }
  let rings=n
  if(dome){
    const end=pts[n-1],r=radii[n-1]
    for(let k=1;k<=3;k++){
      const phi=k/4*Math.PI/2
      ring(end.clone().addScaledVector(T0,r*Math.sin(phi)*.9),r*Math.cos(phi),1,1-k/4)
      rings++
    }
    const tip=m.v(end.clone().addScaledVector(T0,r*.9),skin(1,.5),1)
    const last=start+(rings-1)*radial
    for(let j=0;j<radial;j++)m.idx.push(last+j,last+(j+1)%radial,tip)
  }
  for(let i=0;i<rings-1;i++)for(let j=0;j<radial;j++){
    const a=start+i*radial+j,b=start+i*radial+(j+1)%radial
    m.quad(a,b,b+radial,a+radial)
  }
}
export const lerp3=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
// ------------------------------------------------------------ layout
// Each kind: per-chunk generator data plus one or two instanced meshes.
// Near meshes cast shadows and appear in reflections (layer 0); far
// meshes are drawn by the main camera only (layer 7).
export const AHEAD=18,REAR=7,WINDOW=AHEAD+REAR+1
export function instanced(geo,mat,capacity,layer){
  geo.setAttribute('tint',new T.InstancedBufferAttribute(new Float32Array(capacity*4),4))
  const mesh=new T.InstancedMesh(geo,mat,capacity)
  mesh.count=0
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.layers.set(layer)
  return mesh
}
export const tintFor=(rng,spread,base=[1,1,1])=>{
  const k=1+(rng()-.5)*spread
  return [base[0]*k*(1+(rng()-.5)*spread*.4),base[1]*k,base[2]*k*(1+(rng()-.5)*spread*.4)]
}

// Streams instanced kinds with the road. A subclass fills this.kinds
// through kind() and implements sow(index): one chunk's placements, as
// {name:[{variant,l,m:matrix array,t:tint}]}. Chunks are cached and
// rebuilt into the instance buffers whenever the car enters a new chunk.
export class ChunkScenery{
  constructor(name){
    this.root=new T.Group()
    this.root.name=name
    this.kinds={}
    this.chunks=new Map()
    this.at=undefined
  }
  // Near meshes cast shadows and appear in reflections (layer 0); the
  // optional far LOD is drawn by the main camera only (layer 7).
  kind(name,variants,build,perChunk,{lodFar=null,mat,farMat=mat,ahead=AHEAD,nearChunks=3,farBeyond=150}){
    const capacity=perChunk*WINDOW
    const k={name,ahead,nearChunks,farBeyond,variants:[]}
    for(let i=0;i<variants;i++){
      const near=instanced(build(i,true),mat,capacity,0)
      near.name=name+' '+i
      this.root.add(near)
      let farMesh=null
      if(lodFar){
        farMesh=instanced(lodFar(i),farMat,capacity,7)
        farMesh.name=name+' '+i+' far'
        this.root.add(farMesh)
      }
      k.variants.push({near,far:farMesh})
    }
    return k
  }
  chunk(index){
    let c=this.chunks.get(index)
    if(!c){c=this.sow(index);this.chunks.set(index,c)}
    return c
  }
  stream(d,force=false){
    const at=Math.floor(d/CHUNK)
    if(at===this.at&&!force)return
    this.at=at
    for(const k of this.chunks.keys())if(k<at-REAR-2||k>at+AHEAD+2)this.chunks.delete(k)
    for(const name in this.kinds){
      const kind=this.kinds[name]
      const fill=kind.variants.map(()=>({near:0,far:0}))
      for(let j=at-REAR;j<=at+kind.ahead;j++){
        for(const item of this.chunk(j)[name]??[]){
          const v=kind.variants[item.variant],f=fill[item.variant]
          const useFar=v.far&&(Math.abs(j-at)>kind.nearChunks||Math.abs(item.l)>kind.farBeyond)
          const mesh=useFar?v.far:v.near,slot=useFar?f.far++:f.near++
          if(slot>=mesh.instanceMatrix.count)continue
          mesh.instanceMatrix.array.set(item.m,slot*16)
          mesh.geometry.attributes.tint.array.set(item.t,slot*4)
        }
      }
      kind.variants.forEach((v,i)=>{
        for(const [mesh,n] of [[v.near,fill[i].near],[v.far,fill[i].far]]){
          if(!mesh)continue
          mesh.count=Math.min(n,mesh.instanceMatrix.count)
          mesh.instanceMatrix.clearUpdateRanges()
          mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
          mesh.instanceMatrix.needsUpdate=true
          const tint=mesh.geometry.attributes.tint
          tint.clearUpdateRanges()
          tint.addUpdateRange(0,mesh.count*4)
          tint.needsUpdate=true
        }
      })
    }
  }
}
