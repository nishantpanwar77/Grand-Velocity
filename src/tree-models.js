// Colline Verdi's model trees: the glTF trees in public/models/trees (made
// from objects/ by tools/model/process-tree.mjs), standing where
// hills-trees.js puts them. Each tree is one instanced mesh per material:
// bark on layer 0 (shadow, mirror and probe passes, like any scenery) and
// leaf cutouts on layer 5. Leaf cards would cast solid rectangles through
// the shadow pass's shared depth material, so their shadows come from
// alpha-tested copies on layer 11 that the renderer draws into the sun's
// map on their own (castShadows).
//
// Lighting matches the rest of the valley: sky ambient, the shadowed sun,
// haze. Leaves get wrapped light, sun shining through, a darker heart to
// the crown, and a little wind.
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {common} from './light.js'
import {sidePoint} from './route.js'
import {ChunkScenery} from './scenery-kit.js'
import {treeIds,treeKinds,modelTreesIn} from './hills-trees.js'

const BASE='./models/trees/'
// Trees stream 960 m ahead and grow in over the last stretch.
const AHEAD_CHUNKS=12
// The anime tree's painted cards are a flat neon green, and the old tree
// is in full autumn colour: bring both nearer the valley's summer greens.
const leafTone={'anime-tree':[.5,.6,.36],'old-tree':[.9,.82,.72]}

const vertex=/*glsl*/`
attribute vec4 tint;
uniform float reach,clock,crown;
varying vec3 P,N,C;
varying vec2 vUv;
varying float heart;
void main(){
  mat4 world=modelMatrix*instanceMatrix;
  vec3 origin=world[3].xyz;
  float k=1.-smoothstep(reach*.84,reach,distance(origin,cameraPosition));
  vec3 p=position;
  // The crown leans with the wind; leaves flutter on their own.
  float phase=dot(origin,vec3(.13,0.,.17));
  float h=max(0.,p.y);
  p.xz+=vec2(sin(clock*1.21+phase),cos(clock*.97+phase*1.3))*.00042*h*h;
  #ifdef LEAF
    p+=normal*sin(clock*4.3+dot(position,vec3(3.1,2.3,1.7)))*.025;
  #endif
  heart=clamp(length(position.xz)/max(.1,crown),0.,1.);
  vec4 w=world*vec4(p*k,1.);
  P=w.xyz;
  N=normalize(mat3(world)*normal);
  C=tint.rgb;
  vUv=uv;
  gl_Position=projectionMatrix*(viewMatrix*w);
}`
const fragment=common+/*glsl*/`
uniform sampler2D map;
uniform vec3 colour;
varying vec3 P,N,C;
varying vec2 vUv;
varying float heart;
void main(){
  vec4 t=texture2D(map,vUv);
  #ifdef LEAF
    if(t.a<.5)discard;
  #endif
  vec3 n=normalize(N);
  vec3 v=normalize(cameraPosition-P);
  if(dot(n,v)<0.)n=-n;
  vec3 base=t.rgb*colour*C;
  float sh=surfaceLight(P,n);
  #ifdef LEAF
    // Wrapped light on the cards, the sun shining through from behind,
    // and a darker heart where the crown shades itself.
    float wrap=sat((dot(n,sun)+.5)/1.5);
    float through=pow(sat(dot(-v,sun)),5.)*.55+.2*sat(dot(-n,sun));
    float inner=mix(.55,1.,smoothstep(.15,.95,heart));
    vec3 col=base*(ambientLight(n,P)*inner+keyLight*(wrap*.8*inner+through)*sh);
  #else
    vec3 col=base*(ambientLight(n,P)+keyLight*(max(0.,dot(n,sun))+.05)*sh);
  #endif
  gl_FragColor=vec4(aerial(col,P),1.);
}`
const depthFragment=/*glsl*/`
uniform sampler2D map;
varying vec2 vUv;
void main(){
  if(texture2D(map,vUv).a<.5)discard;
  gl_FragColor=vec4(1.);
}`

// glTF quantizes attributes and carries the dequantization in the node
// transform. Bake it into plain float attributes.
function bake(mesh){
  const g=new T.BufferGeometry()
  for(const name of ['position','normal','uv']){
    const a=mesh.geometry.attributes[name]
    if(!a)continue
    const out=new Float32Array(a.count*a.itemSize)
    for(let i=0;i<a.count;i++)for(let c=0;c<a.itemSize;c++)out[i*a.itemSize+c]=a.getComponent(i,c)
    g.setAttribute(name,new T.BufferAttribute(out,a.itemSize))
  }
  g.setIndex(mesh.geometry.index?.clone()??null)
  g.applyMatrix4(mesh.matrixWorld)
  return g
}
function merge(list){
  if(list.length===1)return list[0]
  let vertices=0,indices=0
  for(const g of list){vertices+=g.attributes.position.count;indices+=g.index.count}
  const out=new T.BufferGeometry()
  for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
    const a=new Float32Array(vertices*size)
    let o=0
    for(const g of list){a.set(g.attributes[name].array,o);o+=g.attributes[name].array.length}
    out.setAttribute(name,new T.BufferAttribute(a,size))
  }
  const index=new Uint32Array(indices)
  let o=0,base=0
  for(const g of list){
    for(let i=0;i<g.index.count;i++)index[o++]=g.index.getX(i)+base
    base+=g.attributes.position.count
  }
  out.setIndex(new T.BufferAttribute(index,1))
  return out
}

export class TreeModels extends ChunkScenery{
  constructor(u,models){
    super('Colline Verdi • model trees')
    this.parts={}
    this.casters=[]
    const reach=AHEAD_CHUNKS*80-40
    for(const id of treeIds){
      const gltf=models[id]
      gltf.scene.updateMatrixWorld(true)
      // One geometry per material: the bark, then each leaf texture.
      const byMaterial=new Map()
      gltf.scene.traverse(o=>{
        if(!o.isMesh)return
        const list=byMaterial.get(o.material)??[]
        list.push(bake(o))
        byMaterial.set(o.material,list)
      })
      this.parts[id]=[]
      let i=0
      for(const [source,list] of byMaterial){
        const leaf=source.name==='leaf'
        const geometry=merge(list)
        const map=source.map
        map.anisotropy=4
        const uniforms={...u,map:{value:map},reach:{value:reach},crown:{value:treeKinds[id].radius},
          colour:{value:new T.Color(...source.color.toArray()).multiply(new T.Color(...(leaf&&leafTone[id]||[1,1,1])))}}
        const mat=new T.ShaderMaterial({name:`Colline Verdi / ${id} ${source.name}`,defines:leaf?{LEAF:1}:{},
          uniforms,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide})
        const name=`${id} ${source.name} ${i++}`
        const kind=this.kind(name,1,()=>geometry,8,{mat,ahead:AHEAD_CHUNKS})
        this.kinds[name]=kind
        this.parts[id].push(name)
        if(leaf){
          const near=kind.variants[0].near
          near.layers.set(5)
          const depth=new T.ShaderMaterial({name:`Colline Verdi / ${id} leaf shadow`,defines:{LEAF:1},
            uniforms:{reach:uniforms.reach,clock:u.clock,crown:uniforms.crown,map:uniforms.map},
            vertexShader:vertex,fragmentShader:depthFragment,side:T.DoubleSide,colorWrite:false})
          const caster=new T.InstancedMesh(geometry,depth,near.instanceMatrix.count)
          caster.instanceMatrix=near.instanceMatrix
          caster.count=0
          caster.frustumCulled=false
          caster.layers.set(11)
          caster.name=name+' shadow'
          this.root.add(caster)
          this.casters.push([caster,near])
        }
      }
    }
  }
  update(d,time=0,force=false){
    this.stream(d,force)
    for(const [caster,near] of this.casters)caster.count=near.count
  }
  sow(index){
    const out={}
    for(const name in this.kinds)out[name]=[]
    const p=new T.Vector3(),q=new T.Quaternion(),e=new T.Euler(),s=new T.Vector3(),m=new T.Matrix4()
    for(const t of modelTreesIn(index)){
      sidePoint(t.d,t.l,0,p)
      p.y=t.y
      m.compose(p,q.setFromEuler(e.set(0,t.yaw,0)),s.setScalar(t.scale))
      const item={variant:0,l:t.l,m:m.toArray(),t:[...t.tint,0]}
      for(const name of this.parts[t.id])out[name].push(item)
    }
    return out
  }
}

export async function loadTreeModels(u){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const models={}
  await Promise.all(treeIds.map(async id=>{models[id]=await loader.loadAsync(BASE+id+'.glb')}))
  return new TreeModels(u,models)
}
