// The motorcycle rider: one character model (public/models/cars/rider-deadpool.glb) posed on every bike.
//
// The source has no skeleton; it stands in an A-pose. tools/model/process-rider.mjs gives every vertex
// weights for the simple skeleton below (rest joints measured on the model, metres, feet at y = 0, facing
// +Z, +X = the rider's left), and the pose is baked on the CPU once per bike: the hips sit on the seat, the
// torso pitches forward by the bike's lean (or until the hands reach the grips with the elbows bent), the
// neck and head take back most of that pitch so he looks up the road, the palms rest on the grips with the
// fingers over the bars, and the legs fold so the feet rest on the pegs (two-bone IK for arms and legs).
// The pose is static: the rider leans with the bike as one piece. Shared by the game (glb-car.js), the
// pipeline and the preview.
import * as T from 'three'

export const RIDER_FILE='rider-deadpool.glb'

// Rest joints of the rider file (left side; the right mirrors x).
export const REST={
  hip:[0,.95,.02],hipL:[.095,.94,.02],kneeL:[.11,.52,.04],ankleL:[.12,.1,-.01],toeL:[.12,.03,.17],
  chest:[0,1.32,.03],neckBase:[0,1.5,.03],neck:[0,1.6,.04],head:[0,1.75,.06],top:[0,1.88,.06],
  shoulderL:[.175,1.53,.02],elbowL:[.4,1.25,0],wristL:[.515,1.04,.02],handL:[.56,.9,.03],
}
const mirror=([x,y,z])=>[-x,y,z]
// Bones: [name, start joint, end joint, parent]. Weights index this list.
export const BONES=[
  ['pelvis','hip','chest',-1],['chest','chest','neckBase',0],['neck','neckBase','neck',1],['head','neck','top',2],
  ['upperL','shoulderL','elbowL',1],['forearmL','elbowL','wristL',4],['handL','wristL','handL',5],
  ['upperR','shoulderR','elbowR',1],['forearmR','elbowR','wristR',7],['handR','wristR','handR',8],
  ['thighL','hipL','kneeL',0],['shinL','kneeL','ankleL',10],['footL','ankleL','toeL',11],
  ['thighR','hipR','kneeR',0],['shinR','kneeR','ankleR',13],['footR','ankleR','toeR',14],
]
export function restJoints(){
  const j={}
  for(const [k,v] of Object.entries(REST)){
    j[k]=new T.Vector3(...v)
    if(k.endsWith('L'))j[k.slice(0,-1)+'R']=new T.Vector3(...mirror(v))
  }
  return j
}

const V=(a)=>new T.Vector3(...a)
// Rotation taking frame (dir a, bend pole p) to frame (dir b, bend pole q).
function frameTurn(a,p,b,q){
  const f=(d,pole)=>{
    const x=d.clone().normalize(),z=new T.Vector3().crossVectors(x,pole).normalize(),y=new T.Vector3().crossVectors(z,x)
    return new T.Matrix4().makeBasis(x,y,z)
  }
  const A=f(a,p),B=f(b,q)
  return new T.Quaternion().setFromRotationMatrix(B.multiply(A.transpose()))
}
// Two-bone IK: elbow/knee position for a chain root→target with lengths l1, l2 bending toward pole.
function solve(root,target,l1,l2,pole){
  const d=target.clone().sub(root),L=Math.min(d.length(),(l1+l2)*.999),u=d.normalize()
  const a=(l1*l1-l2*l2+L*L)/(2*L),h=Math.sqrt(Math.max(0,l1*l1-a*a))
  const side=pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize()
  return {mid:root.clone().addScaledVector(u,a).addScaledVector(side,h),end:root.clone().addScaledVector(u,L)}
}

// How a hand holds a grip (rider units, scaled by fit.scale): the palm centre rests on the top and back of
// the grip, the hand points forward and down over the bar (the fingers drape over its front: there are no
// finger bones), palm down and back, thumb inboard. PALM is how far the palm centre lies from the wrist.
const HAND_DIR=new T.Vector3(0,-.84,1).normalize()
const HAND_PALM=new T.Vector3(0,-1,0).projectOnPlane(HAND_DIR).normalize()
const PALM=.065,ON_GRIP=new T.Vector3(0,.03,-.015)
const pitch=a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),a)

/** The driver camera on a bike: behind and above the grips, where the bars, the dash and his gloves show along
 *  the bottom and a sport bike's screen stays below the road ahead. (From his real eyes, right above the bars,
 *  he would see none of the bike without looking down.) */
export function saddleView(fit){
  const [,y,z]=fit.grip
  return [0,+Math.max(y+.39,1.27).toFixed(3),+(z-.67).toFixed(3)]
}

/**
 * Pose for one bike. fit (final bike space, metres; grip and peg on the left, +X):
 *   seat: hip-joint centre, grip: left grip centre, peg: left footpeg, scale: rider size (1 = 1.88 m),
 *   lean: torso pitch forward from upright in degrees (left out, it is solved so the shoulder lies
 *   reach × arm length from the wrist), knee: how far the knees open (default .25)
 * Returns per-bone rest→pose matrices, the posed joints, the lean (radians) and the eye point.
 */
export function riderPose(fit){
  const s=fit.scale??1,rest=restJoints(),J={}
  for(const k in rest)J[k]=rest[k].clone().multiplyScalar(s)
  const seat=V(fit.seat),grip=V(fit.grip),peg=V(fit.peg)
  const gripR=V(mirror(fit.grip)),pegR=V(mirror(fit.peg))
  // wrist: back along the hand from the palm resting on the grip; ankle: above and behind the peg (ball of the foot on it)
  const wristAt=g=>g.clone().addScaledVector(ON_GRIP,s).addScaledVector(HAND_DIR,-PALM*s)
  const ankleAt=p=>p.clone().add(new T.Vector3(0,.07*s,-.06*s))
  const len=(a,b)=>J[a].distanceTo(J[b])
  const arm=len('shoulderL','elbowL')+len('elbowL','wristL')
  const torsoAt=lean=>{
    const q=pitch(lean)
    return v=>v.clone().sub(J.hip).applyQuaternion(q).add(seat)
  }
  let lean=fit.lean!=null?fit.lean*Math.PI/180:null
  if(lean==null){
    // pitch forward until the grip is reach × arm length from the shoulder
    const want=(fit.reach??.9)*arm
    let lo=0,hi=1.25
    for(let i=0;i<40;i++){const m=(lo+hi)/2,d=torsoAt(m)(J.shoulderL).distanceTo(wristAt(grip));if(d>want)lo=m;else hi=m}
    lean=(lo+hi)/2
  }
  const torso=torsoAt(lean)
  const P={},Q={}
  for(const k of ['hip','chest','neckBase','shoulderL','shoulderR','hipL','hipR'])P[k]=torso(J[k])
  Q.pelvis=Q.chest=pitch(lean)
  // He looks up the road: the head keeps a quarter of the torso pitch (14° at most) and the neck bends back
  // through half of the difference, so no single joint folds far.
  const headPitch=Math.min(lean*.25,14*Math.PI/180)
  Q.neck=pitch((lean+headPitch)/2);Q.head=pitch(headPitch)
  P.neck=J.neck.clone().sub(J.neckBase).applyQuaternion(Q.neck).add(P.neckBase)
  for(const k of ['head','top'])P[k]=J[k].clone().sub(J.neck).applyQuaternion(Q.head).add(P.neck)
  const limb=(a,b,c,d,target,restPole,pole,qa,qb)=>{
    const l1=len(a,b),l2=len(b,c)
    const {mid,end}=solve(P[a],target,l1,l2,pole)
    P[b]=mid;P[c]=end
    const r1=J[b].clone().sub(J[a]),r2=J[c].clone().sub(J[b])
    Q[qa]=frameTurn(r1,restPole,mid.clone().sub(P[a]),pole)
    Q[qb]=frameTurn(r2,restPole,end.clone().sub(mid),pole)
  }
  for(const [side,g,p] of [['L',grip,peg],['R',gripR,pegR]]){
    const out=side==='L'?1:-1
    // elbows bent out and down, knees forward and a little out
    limb('shoulder'+side,'elbow'+side,'wrist'+side,'hand'+side,wristAt(g),new T.Vector3(0,0,-1),new T.Vector3(out*.8,-.6,-.25).normalize(),
      'upper'+side,'forearm'+side)
    // the hand turns from the A-pose (palm toward the thigh) onto the grip
    Q['hand'+side]=frameTurn(J['hand'+side].clone().sub(J['wrist'+side]),new T.Vector3(-out,0,0),HAND_DIR,HAND_PALM)
    P['hand'+side]=J['hand'+side].clone().sub(J['wrist'+side]).applyQuaternion(Q['hand'+side]).add(P['wrist'+side])
    limb('hip'+side,'knee'+side,'ankle'+side,'toe'+side,ankleAt(p),new T.Vector3(0,0,1),new T.Vector3(out*(fit.knee??.25),.35,1).normalize(),
      'thigh'+side,'shin'+side)
    // feet point forward and a little down on the pegs
    const fq=frameTurn(J['toe'+side].clone().sub(J['ankle'+side]),new T.Vector3(0,1,0),new T.Vector3(out*.15,-.35,1),new T.Vector3(0,1,0))
    Q['foot'+side]=fq
    P['toe'+side]=J['toe'+side].clone().sub(J['ankle'+side]).applyQuaternion(fq).add(P['ankle'+side])
  }
  // rest → pose matrix per bone: p' = P[start] + Q (v·s − J[start])
  const mats=BONES.map(([name,start])=>{
    const m=new T.Matrix4().makeRotationFromQuaternion(Q[name])
    const t=P[start].clone().sub(J[start].clone().applyQuaternion(Q[name]))
    m.setPosition(t)
    return m.multiply(new T.Matrix4().makeScale(s,s,s))
  })
  const eye=P.head.clone().add(new T.Vector3(0,.02*s,.1*s).applyQuaternion(Q.head))
  return {mats,joints:P,lean,eye:[0,+eye.y.toFixed(3),+eye.z.toFixed(3)]}
}

// How far each bone goes with the turning bars, from nothing at the elbow to all of it at the wrist (v in the
// rest pose); null for the bones that stay with the bike.
const REST_JOINTS=restJoints()
const WITH_BARS=BONES.map(([name,start,end])=>{
  if(name.startsWith('hand'))return ()=>1
  if(!name.startsWith('forearm'))return null
  const from=REST_JOINTS[start],along=REST_JOINTS[end].clone().sub(from),n=along.lengthSq()
  return v=>Math.min(1,Math.max(0,((v.x-from.x)*along.x+(v.y-from.y)*along.y+(v.z-from.z)*along.z)/n))
})
/** CPU skinning: a posed copy of a rider geometry (skinIndex / skinWeight from the rider file). Positions and
 *  normals first go through `world` (the node's matrix; the file's positions are quantized, so they are read as
 *  numbers here and never written back into the source format), then each vertex is blended from up to four bone
 *  matrices by its weights. The `limb` attribute tells the shader (glb-car.js) what the pose cannot: x is the
 *  vertex's share of forearm and hand, all he sees of himself from the saddle, and y how far it turns with the bars. */
export function poseGeometry(geo,mats,world=new T.Matrix4()){
  const P=geo.attributes.position,N=geo.attributes.normal,I=geo.attributes.skinIndex,W=geo.attributes.skinWeight
  const out=new T.BufferGeometry()
  for(const k in geo.attributes)if(!['position','normal','skinIndex','skinWeight'].includes(k))out.setAttribute(k,geo.attributes[k])
  if(geo.index)out.setIndex(geo.index)
  const pos=new Float32Array(P.count*3),nor=new Float32Array(P.count*3),limb=new Float32Array(P.count*2)
  const v=new T.Vector3(),n=new T.Vector3(),acc=new T.Vector3(),accN=new T.Vector3(),tmp=new T.Vector3()
  const normalMats=mats.map(m=>new T.Matrix3().getNormalMatrix(m)),worldN=new T.Matrix3().getNormalMatrix(world)
  for(let i=0;i<P.count;i++){
    v.fromBufferAttribute(P,i).applyMatrix4(world);if(N)n.fromBufferAttribute(N,i).applyMatrix3(worldN)
    acc.set(0,0,0);accN.set(0,0,0)
    let sum=0,arm=0,turn=0
    for(let k=0;k<4;k++){
      const w=W?W.getComponent(i,k):k===0?1:0;if(!w)continue
      const b=I?I.getComponent(i,k):0
      if(WITH_BARS[b]){arm+=w;turn+=w*WITH_BARS[b](v)}
      acc.addScaledVector(tmp.copy(v).applyMatrix4(mats[b]),w);sum+=w
      if(N)accN.addScaledVector(tmp.copy(n).applyMatrix3(normalMats[b]),w)
    }
    if(sum>0){acc.multiplyScalar(1/sum);limb[i*2]=arm/sum;limb[i*2+1]=turn/sum}else{acc.copy(v);accN.copy(n)}
    acc.toArray(pos,i*3);if(N)accN.normalize().toArray(nor,i*3)
  }
  out.setAttribute('position',new T.BufferAttribute(pos,3))
  if(N)out.setAttribute('normal',new T.BufferAttribute(nor,3))
  out.setAttribute('limb',new T.BufferAttribute(limb,2))
  out.computeBoundingBox();out.computeBoundingSphere()
  return out
}

/** the rider posed for one bike: a group of meshes (geometry baked, materials as in the file) */
export function poseRider(template,fit){
  const {mats}=riderPose(fit),g=new T.Group()
  g.name='Rider'
  template.updateMatrixWorld(true)
  template.traverse(o=>{
    if(!o.isMesh)return
    const m=new T.Mesh(poseGeometry(o.geometry,mats,o.matrixWorld),o.material)
    m.name='Rider '+o.name
    g.add(m)
  })
  return g
}
