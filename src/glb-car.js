// Grand Velocity glTF cars inside Strada.
//
// A glTF car is a "skin" laid over a hidden Strada Motor of its host car.
// The host keeps doing everything the rest of the game expects from the
// player car (damage mesh, collision shell, lamp state, wheel kinematics);
// the skin copies its body pitch, roll and heave, wheel spin, steering and
// suspension travel each frame and draws the glTF model instead.
//
// glTF materials are redrawn with Strada's own lighting: shadow-mapped sun,
// sky bounce, the reflection probe around the player and aerial haze, in the
// same display-referred colour space as the hand-built cars. The alpha
// channel carries Strada's surface tag (0.04 marks the player car body for
// the motion and anti-aliasing passes).
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {RIDER_FILE,poseRider} from './rider.js'

const BASE='./models/cars/'
let listing=null
/** cars.json as a Map of model id → manifest entry */
export function carManifest(){
  listing??=fetch(BASE+'cars.json').then(r=>r.ok?r.json():[]).catch(()=>[])
    .then(list=>new Map((Array.isArray(list)?list:[]).filter(c=>c?.id&&c.file).map(c=>[c.id,c])))
  return listing
}
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const scenes=new Map()
function scene(file){
  let p=scenes.get(file)
  if(!p){
    p=loader.loadAsync(BASE+file).then(g=>g.scene)
    p.catch(()=>scenes.delete(file))
    scenes.set(file,p)
  }
  return p
}
// A motorcycle's rider: one character file shared by every bike (rider.js poses it per bike).
const BAR_SHARE=.6,BAR_LOCK=.4 // a bike's bar angle: share of the host car's front-wheel angle, and its lock (rad)
const VIEW_ROLL=.5 // share of the bike's lean that tilts the horizon from the saddle, hood and bumper cameras
const riders=new WeakMap() // bike template → rider template
const posed=new Map() // bike id → posed rider meshes, baked once and shared by the skin and its reflection
function riderParts(info,template){
  let parts=posed.get(info.id)
  if(!parts){
    parts=poseRider(template,info.bike.rider).children.map(m=>({geometry:m.geometry,material:m.material,name:m.name}))
    posed.set(info.id,parts)
  }
  return parts
}
/** the full model and the light one used for the puddle reflection */
export async function loadCar(id){
  const info=(await carManifest()).get(id)
  if(!info)throw Error('Car '+id+' is missing from cars.json')
  const [full,far,rider]=await Promise.all([scene(info.file),info.far?scene(info.far).catch(()=>null):null,
    info.bike?.rider?scene(RIDER_FILE).catch(()=>null):null])
  if(rider)for(const t of [full,far])if(t)riders.set(t,rider)
  return {info,full,far:far||full}
}

const vertexShader=/*glsl*/`
varying vec3 vWorld,vNormal;
varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vTint;
#endif
uniform mat3 mapTransform;
#ifdef RIDER
attribute vec2 limb; // rider.js: x forearm and hand, y how far it goes with the bars
uniform vec3 riderSeat,barHead,barAxis;
uniform float barTurn,gloves;
varying float vSeen;
vec3 withBars(vec3 v,float a){
  float c=cos(a);
  return v*c+cross(barAxis,v)*sin(a)+barAxis*(dot(barAxis,v)*(1.-c));
}
#endif
void main(){
  vec3 at=position,facing=normal;
#ifdef RIDER
  vSeen=1.;
  // From the saddle a rider sees only his own forearms and gloves; his elbows drop out of the frame, where
  // the sleeves end. The driver and hood cameras sit within a metre or so of the seat, every chase and
  // garage camera much further out.
  if(distance(cameraPosition,(modelMatrix*vec4(riderSeat,1.)).xyz)<1.4){
    float elbow=limb.x*(1.-limb.y);
    vSeen=limb.x*gloves;
    at+=vec3(sign(at.x)*.06,-.33,-.1)*elbow;
  }
  float turn=barTurn*limb.y;
  at=withBars(at-barHead,turn)+barHead;
  facing=withBars(facing,turn);
#endif
  vec4 w=modelMatrix*vec4(at,1.);
  vWorld=w.xyz;
  vNormal=mat3(modelMatrix)*facing;
  vUv=(mapTransform*vec3(uv,1.)).xy;
#ifdef USE_COLOR
  vTint=pow(max(color.rgb,vec3(0.)),vec3(.4545));
#endif
  gl_Position=projectionMatrix*(viewMatrix*w);
}`

const fragmentShader=/*glsl*/`
uniform samplerCube probe;
uniform vec3 tunnelHue;
uniform float odometer;
uniform sampler2D map,mrMap,normalMap,emitMap;
uniform vec3 tint,emit,paintRGB,rimRGB;
uniform vec2 normalScale;
uniform float alpha,cutoff,rough,metal,emitGain,surfaceTag,paintMix,finish,rimMix,clearcoat,brake;
varying vec3 vWorld,vNormal;
varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vTint;
#endif
#ifdef RIDER
varying float vSeen;
#endif
float pow5(float t){float q=t*t;return q*q*t;}
#ifdef USE_NORMAL
vec3 bumped(vec3 P,vec3 N,vec3 m,float face){
  vec3 q0=dFdx(P),q1=dFdy(P);
  vec2 st0=dFdx(vUv),st1=dFdy(vUv);
  vec3 q1perp=cross(q1,N),q0perp=cross(N,q0);
  vec3 Tn=q1perp*st0.x+q0perp*st1.x;
  vec3 Bn=q1perp*st0.y+q0perp*st1.y;
  float det=max(dot(Tn,Tn),dot(Bn,Bn));
  float s=det==0.?0.:face*inversesqrt(det);
  return normalize(Tn*(m.x*s)+Bn*(m.y*s)+N*m.z);
}
#endif
void main(){
#ifdef RIDER
  if(vSeen<.95)discard; // a clean cut below the elbow
#endif
  vec3 P=vWorld,V=normalize(cameraPosition-P);
  vec3 N=normalize(vNormal);
  float face=gl_FrontFacing?1.:-1.;
  N*=face;
  vec3 base=tint;
  float a=alpha;
#ifdef USE_MAP
  vec4 tex=texture2D(map,vUv);
  base*=tex.rgb;a*=tex.a;
#endif
#ifdef USE_COLOR
  base*=vTint;
#endif
#ifdef ALPHA_MASK
  if(a<cutoff)discard;
#endif
  float r=rough,mt=metal;
#ifdef USE_MR
  vec4 q=texture2D(mrMap,vUv);
  r*=q.g;mt*=q.b;
#endif
  float coatLayer=clearcoat,satin=0.,nacre=0.;
#ifdef PAINT
  // Custom paint replaces the authored colour with the chosen swatch and
  // a Strada finish: gloss, satin or pearl.
  satin=float(finish==1.)*paintMix;
  nacre=float(finish==2.)*paintMix;
  base=mix(base,paintRGB,paintMix);
  r=mix(r,mix(.06,.4,satin),paintMix);
  mt=mix(mt,.18+.3*nacre,paintMix);
  coatLayer=max(coatLayer,paintMix);
#endif
#ifdef RIM
  base=mix(base,rimRGB,rimMix);
  r=mix(r,.26,rimMix);mt=mix(mt,.9,rimMix);
#endif
#ifdef USE_NORMAL
  vec3 m=texture2D(normalMap,vUv).xyz*2.-1.;
  m.xy*=normalScale;
  N=bumped(P,N,m,face);
#endif
  r=clamp(r,.02,1.);mt=clamp(mt,0.,1.);
  if(dot(N,V)<0.)N=normalize(N-V*(dot(N,V)*1.02));
  float shade=surfaceLight(P,N);
  vec3 H=normalize(V+sun);
  float nv=sat(dot(N,V)),nl=max(0.,dot(N,sun)),ndh=sat(dot(N,H));
  float f=pow5(1.-nv);
  vec3 R=reflect(-V,N);
  vec3 env=textureLod(probe,R,mix(.1,6.2,r*r)+3.26*satin*.5).rgb;
  vec3 reflection=max(vec3(0.),(env-.227)*1.266+.217)*(1.09+.227*f);
  float spec=mix(.04,.62,mt);
  float coat=mix(spec,1.-.88*r,f)*(1.-.55*r*r);
  // A clear lacquer reflects independently of the pigment below it.
  if(coatLayer>.01){
    float paintSpec=.306-.158*satin+.031*nacre;
    coat=mix(coat,mix(paintSpec,1.-satin*.79,f),coatLayer);
  }
  if(nacre>.0)base+=mix(vec3(.016,.004,-.011),vec3(.049,.109,.19),pow(1.-nv,1.56))*(.673+nl*.327)*nacre;
  vec3 ambient=ambientLight(N,P)*(1.-.081*forest);
  vec3 lit=base*(ambient+keyLight*nl*shade)*(1.-.86*mt);
  if(coatLayer>.01)lit*=mix(1.,.673+.246*nv+.148*nl,coatLayer);
  vec3 metallic=mix(vec3(1.),base*1.35+.04,mt*(1.-f));
#ifdef GLASS
  float cover=clamp(a+.55*f,0.,.96);
  vec3 color=lit*(1.-coat)*cover+reflection*coat*.92;
  color+=keyLight*shade*pow(ndh,900.)*3.2;
#else
  vec3 color=lit*(1.-.59*coat)+reflection*metallic*coat;
  float sharp=exp2(mix(11.2,3.4,sqrt(r)));
  float hl=pow(ndh,sharp)*mix(4.6,.28,sqrt(r))+pow(ndh,38.)*(.23+.872*satin)*(1.-r);
  color+=keyLight*shade*max(spec,coat*.6)*hl*mix(vec3(1.),base*1.4+.1,mt);
#endif
  if(under>.01){
    float station=odometer+dot(P-playerPos,playerDir);
    float beam=.5-.5*cos(station*.7853981634);
    float up=sat(N.y*.59+.35);
    color+=tunnelHue*under*base*(.285+.456*beam)*(.37+.72*up);
  }
  float tag=surfaceTag;
#ifdef GLOW
  vec3 glow=emit;
#ifdef USE_EMISSIVE
  glow*=texture2D(emitMap,vUv).rgb;
#endif
  color+=glow*emitGain;
#ifdef TAIL
  if(brake>.1&&surfaceTag<.39)tag+=.116;
#endif
#endif
  color=aerial(color,P);
#if defined(GLASS)||defined(BLEND)
  float cover2=clamp(a,0.,1.);
#ifdef GLASS
  cover2=clamp(a+.55*f,0.,.96);
#else
  color*=cover2;
#endif
  gl_FragColor=vec4(color,cover2);
#else
  gl_FragColor=vec4(color,tag);
#endif
}`

const coded=c=>new T.Color().copy(c).convertLinearToSRGB()
const NO_EMISSIVE=m=>!m.emissive||m.emissive.r+m.emissive.g+m.emissive.b<.02

const peaks=new WeakMap()
// Brightest lit level of a lamp texture: the 90th percentile of the texels
// that are lit at all. Lamps with a dim texture then glow as much as bright ones.
function texturePeak(tex){
  const img=tex?.image
  if(!img?.width||typeof document==='undefined')return 1
  let p=peaks.get(img)
  if(p===undefined){
    p=1
    try{
      const S=64,cv=document.createElement('canvas');cv.width=cv.height=S
      const cx=cv.getContext('2d',{willReadFrequently:true})
      cx.drawImage(img,0,0,S,S)
      const d=cx.getImageData(0,0,S,S).data,lit=[]
      for(let i=0;i<d.length;i+=4){const v=Math.max(d[i],d[i+1],d[i+2]);if(v>30)lit.push(v)}
      if(lit.length){lit.sort((a,b)=>a-b);p=lit[Math.floor(lit.length*.9)]/255}
    }catch{}
    peaks.set(img,p)
  }
  return p
}

function raw(tex){
  // Strada works on display-coded colour: sample the stored sRGB bytes as is.
  if(tex&&!tex.userData.strada){
    tex.userData.strada=true
    tex.colorSpace=T.NoColorSpace
    tex.anisotropy=4
    tex.needsUpdate=true
  }
  return tex
}

const keepAlpha={blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,
  blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor}

function roleOf(info,mat){
  const M=info.materials||{},n=mat.name
  if(M.paint?.includes(n))return 'paint'
  if(M.head?.includes(n))return 'head'
  if(M.tail?.includes(n))return 'tail'
  if(M.rim?.includes(n))return 'rim'
  if(M.glass?.includes(n)||mat.transmission>0)return 'glass'
  return 'plain'
}

export class Skin extends T.Group{
  constructor(info,template,u,lib,{mirror=false,variant=null}={}){
    super()
    this.name='Skin '+info.id
    this.info=info
    this.mirror=mirror
    this.svj=info.id==='svj'
    this.headBase=.32
    const shared=this.params={
      paintRGB:{value:new T.Color(1,1,1)},paintMix:{value:0},finish:{value:0},
      rimRGB:{value:new T.Color()},rimMix:{value:0},brake:{value:0},
      surfaceTag:{value:mirror?.78:.04},
    }
    this.lib=lib;this.u=u
    this.lamps=[]
    this.tilt=new T.Group()
    const body=new T.Group();body.rotation.y=Math.PI
    this.tilt.add(body)
    this.add(this.tilt)
    const model=template.clone(true)
    body.add(model)
    this.body=body
    // Redraw every glTF material with Strada's lighting, wheels included,
    // before the wheels are lifted out of the model below.
    const swapped=new Map()
    model.traverse(o=>{
      if(!o.isMesh)return
      o.castShadow=o.receiveShadow=false
      if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals()
      const swap=mat=>{
        let out=swapped.get(mat)
        if(!out){out=this.material(mat,roleOf(info,mat));swapped.set(mat,out)}
        return out
      }
      o.material=Array.isArray(o.material)?o.material.map(swap):swap(o.material)
    })
    // Wheels leave the sprung body and follow the host's unsprung wheels.
    const axle=new T.Group();axle.rotation.y=Math.PI
    this.add(axle)
    const car=model.getObjectByName('car')||model
    this.wheels=['rl','rr','fl','fr'].map(id=>{
      const w=car.getObjectByName('wheel_'+id),h=car.getObjectByName('hub_'+id),anchor=w||h
      if(!anchor)return null
      const pivot=new T.Group()
      pivot.position.copy(anchor.position)
      const y=anchor.position.y
      if(w){w.position.set(0,0,0);pivot.add(w)}
      if(h){h.position.sub(pivot.position);pivot.add(h)}
      axle.add(pivot)
      const r=info.wheels?.find(x=>x.id===id)?.r||y||.34
      return {pivot,spin:w,r,y}
    })
    if(info.bike)this.motorcycle(info.bike,car,axle,riders.get(template))
    if(!mirror){
      if(this.svj)this.addTailBlades(car)
      else if(!this.lamps.some(l=>l.role==='tail')&&info.tailPoints?.length)this.addTailPoints(car,info.tailPoints)
      this.addBlob(info)
    }
    this.layer(mirror?8:2)
  }
  // A motorcycle banks into turns as one piece, rolling on its round tyre crowns, so both tyres stay
  // on the road; the fork, bars and front wheel turn about the raked steering head; it carries the
  // shared rider, posed for this bike (rider.js). The host car's physics stay underneath.
  motorcycle(bike,car,axle,riderTemplate){
    const bank=this.bank=new T.Group()
    bank.add(this.tilt,axle)
    this.add(bank)
    // Tyre marks and spray (contact-trails.js) come from two wheels in line, +z to the rear.
    this.wheelbase={single:true,front:-this.info.wheelbase/2,rear:this.info.wheelbase/2}
    if(bike.steer){
      const p=new T.Vector3(...bike.steer.p)
      this.steerAxis=new T.Vector3(...bike.steer.axis)
      const head=(node,parent)=>{
        const g=new T.Group();g.position.copy(p);parent.add(g)
        if(node){node.position.sub(p);g.add(node)}
        return g
      }
      this.bars=head(car.getObjectByName('steer'),car)
      const front=this.wheels[2]
      if(front){this.fork=head(front.pivot,axle);front.y=front.pivot.position.y}
    }
    if(riderTemplate&&bike.rider){
      const g=new T.Group(),mats=new Map()
      // the puddle reflection always shows all of him
      const rider={riderSeat:{value:this.mirror?new T.Vector3(0,1e4,0):new T.Vector3(...bike.rider.seat)},
        barHead:{value:new T.Vector3(...bike.steer?.p??[0,1,0])},barAxis:{value:this.steerAxis??new T.Vector3(0,1,0)},
        barTurn:this.barTurn={value:0},gloves:this.gloves={value:1}}
      g.name='Rider'
      for(const part of riderParts(this.info,riderTemplate)){
        let m=mats.get(part.material)
        if(!m){
          m=this.material(part.material,'plain')
          m.defines.RIDER=1
          Object.assign(m.uniforms,rider)
          mats.set(part.material,m)
        }
        const mesh=new T.Mesh(part.geometry,m)
        mesh.name=part.name
        g.add(mesh)
      }
      this.body.add(g)
      this.rider=g
    }
    // The driver, hood and bumper cameras are carried by the bike as it banks (renderer.js reads their places
    // from info every frame): this skin keeps its own copy of the entry, with the upright places set aside.
    if(!this.mirror){
      this.mounts=['eye','hood','bumper'].filter(k=>this.info[k]).map(k=>[k,this.info[k]])
      this.info={...this.info}
      for(const [k,at] of this.mounts)this.info[k]=at.slice()
    }
  }
  layer(n){this.traverse(o=>o.layers.set(n))}
  material(src,role){
    const mirror=this.mirror
    const defines={}
    const glass=role==='glass'
    const blend=!glass&&src.transparent
    const map=raw(src.map)
    if(map){defines.USE_MAP=1;map.updateMatrix()}
    const mr=!mirror&&(src.roughnessMap||src.metalnessMap)
    if(mr)defines.USE_MR=1
    if(!mirror&&src.normalMap)defines.USE_NORMAL=1
    if(src.alphaTest>0)defines.ALPHA_MASK=1
    if(glass)defines.GLASS=1
    else if(blend)defines.BLEND=1
    if(role==='paint')defines.PAINT=1
    if(role==='rim')defines.RIM=1
    let emit=coded(src.emissive||new T.Color(0,0,0)),emitMap=raw(src.emissiveMap),gain=(src.emissiveIntensity??1)*.62
    let lamp=0
    if(role==='head'){
      lamp=1
      if(NO_EMISSIVE(src)){emit=new T.Color(1,.96,.88);emitMap=emitMap||map;this.headBase=.1}
    }else if(role==='tail'){
      lamp=2
      if(NO_EMISSIVE(src)){emit=new T.Color(1,.06,.03);emitMap=emitMap||map}
      else emit.multiply(new T.Color(1,.07,.04)).multiplyScalar(1/Math.max(emit.r,.05))
      emit.multiplyScalar(Math.min(4,Math.max(.25,1/Math.max(texturePeak(emitMap),.05))))
    }
    if(emitMap)defines.USE_EMISSIVE=1
    if(lamp||emitMap||!NO_EMISSIVE(src))defines.GLOW=1
    if(lamp===2)defines.TAIL=1
    const uniforms={...this.u,...this.params,
      map:{value:map},mrMap:{value:src.roughnessMap||src.metalnessMap||null},normalMap:{value:src.normalMap||null},
      emitMap:{value:emitMap},mapTransform:{value:map?map.matrix.clone():new T.Matrix3()},
      tint:{value:coded(src.color||new T.Color(1,1,1))},emit:{value:emit},emitGain:{value:lamp?0:gain},
      normalScale:{value:src.normalScale?src.normalScale.clone():new T.Vector2(1,1)},
      alpha:{value:glass?Math.min(src.opacity??1,.3):src.opacity??1},cutoff:{value:src.alphaTest||.5},
      rough:{value:glass?.05:src.roughness??.6},metal:{value:glass?0:src.metalness??0},
      clearcoat:{value:src.clearcoat??0},
    }
    if(glass)uniforms.tint.value.multiplyScalar(.35)
    const m=new T.ShaderMaterial({name:src.name,vertexShader,fragmentShader:this.lib+fragmentShader,uniforms,defines,
      side:T.DoubleSide,vertexColors:!!src.vertexColors,
      transparent:glass||blend,depthWrite:!(glass||blend),...(glass||blend?keepAlpha:{})})
    if(role==='paint')this.paintOriginal??=coded(src.color||new T.Color(1,1,1))
    if(lamp)this.lamps.push({role:lamp===1?'head':'tail',u:uniforms.emitGain})
    return m
  }
  lampMaterial(role,emit,base){
    const m=this.material(new T.MeshStandardMaterial({color:base,emissive:emit,roughness:.3,name:role}),role==='reverse'?'plain':role)
    if(role==='reverse')this.lamps.push({role:'reverse',u:m.uniforms.emitGain})
    m.uniforms.emitGain.value=0
    m.defines.GLOW=1
    if(role==='tail')m.defines.TAIL=1
    return m
  }
  // Slim LED blades on the SVJ's rear fender edges, a centre rain light and
  // reversing lamps, ray-cast against the open, intercooled tail.
  addTailBlades(car){
    const g=new T.Group(),up=new T.Vector3(0,1,0)
    const red=this.lampMaterial('tail',new T.Color(1,.04,.02),new T.Color(.13,0,0))
    const white=this.lampMaterial('reverse',new T.Color(1,1,1),new T.Color(.13,.13,.13))
    const seg=(a,b,th)=>{
      const d=b.clone().sub(a),L=d.length()
      const m=new T.Mesh(new T.BoxGeometry(th,L,th*.7),red)
      m.position.copy(a).add(b).multiplyScalar(.5)
      m.quaternion.setFromUnitVectors(up,d.normalize())
      g.add(m)
    }
    const V=(x,y,z)=>new T.Vector3(x,y,z)
    for(const s of [-1,1]){
      seg(V(s*.885,.57,-1.955),V(s*.885,.752,-1.958),.024)
      seg(V(s*.896,.752,-1.962),V(s*.795,.752,-2.),.022)
      const rev=new T.Mesh(new T.BoxGeometry(.09,.028,.016),white);rev.position.set(s*.4,.4,-2.262);g.add(rev)
    }
    const rain=new T.Mesh(new T.BoxGeometry(.17,.034,.016),red);rain.position.set(0,.4,-2.232);g.add(rain)
    car.add(g)
  }
  addTailPoints(car,points){
    const red=this.lampMaterial('tail',new T.Color(1,.04,.02),new T.Color(.13,0,0))
    for(const [x,y,z] of points){
      const m=new T.Mesh(new T.BoxGeometry(.16,.05,.02),red)
      m.position.set(x,y,z-.005)
      car.add(m)
    }
  }
  // Soft contact shadow; the sun shadow map does not include the player car.
  // A rounded rectangle the size of the car's footprint, light at the
  // edges, so it follows the body's length instead of spreading as a disc.
  addBlob(info){
    const W=64,H=160,c=document.createElement('canvas');c.width=W;c.height=H
    const g=c.getContext('2d'),img=g.createImageData(W,H)
    const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
    for(let i=0;i<img.data.length;i+=4){
      const y=(i/4/W)|0,x=(i/4)%W
      const u=Math.abs((x+.5)/W*2-1),v=Math.abs((y+.5)/H*2-1)
      const d=Math.pow(Math.pow(u,4)+Math.pow(v,4),.25)
      const dark=.27*(1-ease((d-.5)/.5))
      const k=(1-dark)*255
      img.data[i]=img.data[i+1]=img.data[i+2]=k;img.data[i+3]=255
    }
    g.putImageData(img,0,0)
    const tex=new T.CanvasTexture(c)
    // a motorcycle's shadow is narrow: about its tyres and engine, not its handlebar width
    const blob=new T.Mesh(new T.PlaneGeometry(info.bike?info.bike.shadow??.42:info.width*1.02,info.length*1.01),new T.MeshBasicMaterial({map:tex,
      transparent:true,depthWrite:false,blending:T.CustomBlending,blendEquation:T.AddEquation,
      blendSrc:T.ZeroFactor,blendDst:T.SrcColorFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))
    blob.rotation.x=-Math.PI/2;blob.position.y=.025;blob.renderOrder=-41
    blob.name='Contact shadow'
    this.blob=blob
    this.add(blob)
  }
  /** order: [livery 0 factory / 1 custom / 2 twin stripe, finish, rims 0 factory / 1 silver / 2 bronze / 3 graphite] */
  setDesign(order,tint){
    const p=this.params
    p.paintMix.value=order[0]>=1?1:0
    p.finish.value=order[1]||0
    p.paintRGB.value.copy(tint)
    p.rimMix.value=order[2]?1:0
    p.rimRGB.value.set([0,'#a9adb2','#6e4f26','#1c1e21'][order[2]||0]).convertLinearToSRGB()
    this.stripes(this.svj&&order[0]===2)
  }
  stripes(on){
    if(!on){if(this.stripeSet)this.stripeSet.visible=false;return}
    if(!this.stripeSet){
      const mat=this.material(new T.MeshStandardMaterial({color:0xf2f2ee,roughness:.25,metalness:.1,name:'stripe'}),'plain')
      mat.polygonOffset=true;mat.polygonOffsetFactor=-4
      const g=new T.Group(),pts=[[2.55,.62],[2.,.83],[1.2,.96],[.65,1.02],[.35,1.08]]
      for(const s of [-1,1])for(let i=0;i<pts.length-1;i++){
        const [z0,y0]=pts[i],[z1,y1]=pts[i+1],len=Math.hypot(z1-z0,y1-y0)
        const m=new T.Mesh(new T.PlaneGeometry(.16,len),mat)
        m.position.set(s*.14,(y0+y1)/2+.008,(z0+z1)/2)
        m.rotation.x=-Math.atan2(z1-z0,y1-y0)
        g.add(m)
      }
      this.stripeSet=g
      this.body.add(g)
      this.layer(this.mirror?8:2)
    }
    this.stripeSet.visible=true
  }
  /** a motorcycle's bank (host.lean, + = right, from lean.js), pitch, steering and contact shadow */
  lean(host){
    const crown=this.info.bike.crown||0,lean=host.lean||0,phi=-lean
    this.bank.rotation.z=phi
    this.bank.position.set(crown*Math.sin(phi),crown*(1-Math.cos(phi)),0)
    // the bank replaces the car's body roll; pitch still comes from the host's suspension
    this.tilt.rotation.set(host.shell.rotation.x,0,0)
    const fl=host.rims[2],fr=host.rims[3]
    if(this.steerAxis&&fl&&fr){
      // the host steers a longer wheelbase: the bike turns the same circle with less lock
      const turn=Math.max(-BAR_LOCK,Math.min(BAR_LOCK,(fl.rotation.y+fr.rotation.y)*.5*BAR_SHARE))
      this.bars.quaternion.setFromAxisAngle(this.steerAxis,turn)
      this.fork?.quaternion.copy(this.bars.quaternion)
      if(this.barTurn)this.barTurn.value=turn // his hands go with the bars
    }
    if(this.blob){
      // under the leaning bike and rider: toward the inside of the turn and wider
      const k=Math.sin(lean)
      this.blob.position.x=.4*k
      this.blob.scale.x=1+1.4*Math.abs(k)
    }
    // The cameras on the bike swing about the tyre crown with it (model space: +X is the bike's left). The
    // horizon tilts by a part of the lean, as a rider holds his head between the bike's lean and level.
    this.viewRoll=-(host.gaze||0)*VIEW_ROLL
    const c=Math.cos(phi),s=Math.sin(phi)
    for(const [k,[x,y,z]] of this.mounts??[]){
      const at=this.info[k]
      at[0]=x*c+(y-crown)*s
      at[1]=crown-x*s+(y-crown)*c
      at[2]=z
    }
  }
  /** copy the hidden host's pose: body motion, wheels and lamps; gloves: show a rider's own hands to him */
  follow(host,gloves=true){
    const shell=host.shell,bike=this.bank
    if(this.gloves)this.gloves.value=gloves?1:0
    if(bike)this.lean(host)
    else this.tilt.rotation.copy(shell.rotation)
    this.tilt.position.y=shell.position.y
    for(let i=0;i<4;i++){
      const w=this.wheels[i],rim=host.rims[i]
      if(!w||!rim)continue
      const hub=rim.userData
      w.pivot.position.y=w.y+rim.position.y-hub.radius
      w.pivot.rotation.y=i>1&&!bike?rim.rotation.y:0
      if(w.spin)w.spin.rotation.x=-rim.rotation.x*hub.radius/w.r
    }
    const hp=host.params,brake=hp.brake.value,lamps=hp.lamps.value,reverse=hp.reverse.value
    this.params.brake.value=brake
    for(const l of this.lamps){
      l.u.value=l.role==='head'?this.headBase+lamps*1.35:
        l.role==='tail'?.16+lamps*.42+brake*2.2:reverse*1.6
    }
  }
}

/** hide (or show again) everything the host Motor draws itself */
export function cloak(motor,hidden){
  for(const c of motor.children)if(c!==motor.skin)c.visible=!hidden
}
