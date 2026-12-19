// Col Blanc's decorated Christmas trees. Each one is the forest's own fir
// (planted by the scenery worker, winter-grove.js) dressed with baubles,
// lights and a star (winter.js). Both sides read this one list, so the
// decorations always sit on their tree.
import {CHUNK,LENGTH,random,terrainHeight,lakeAt} from './route.js'
import {hamlets,padAt} from './winter-sites.js'

// The fir model is 20.5 m tall. Its crown, measured from the model: radius
// of the outer sprays (m) at each metre of height from the ground.
export const firHeight=20.5
export const firCrown=[0,0,3.5,3.2,3.6,3.4,3.6,3.4,3.1,3.2,3.1,2.8,2.7,2.6,2.1,2.2,1.7,1.7,1.3,.8,.8]
export function crownRadius(y){
  const i=Math.max(2,Math.min(firCrown.length-2,Math.floor(y))),f=Math.min(1,Math.max(0,y-i))
  return firCrown[i]*(1-f)+firCrown[i+1]*f
}

// {d, l, y (base), scale (height / 20.5), girth (crown width scale), yaw}
export const xmasTrees=[]
{
  const rng=random(0x7ae5)
  const add=(d,l,height,fullness)=>{
    const scale=height/firHeight
    xmasTrees.push({d,l,y:terrainHeight(d,l)-.25,scale,girth:scale*fullness,yaw:rng()*Math.PI*2})
  }
  const open=(d,l)=>padAt(d,l)<.02&&lakeAt(d,l)>1.2
  // A big tree in every hamlet, a pair at the start line and the finish.
  for(const h of hamlets){
    for(let tries=0;tries<30;tries++){
      const side=rng()<.5?-1:1,d=h.d+(rng()-.5)*60,l=side*(10.5+rng()*5)
      if(!open(d,l))continue
      add(d,l,10.5+rng()*1.5,1.45)
      break
    }
  }
  for(const d of [34,LENGTH+18])for(const side of [-1,1])add(d,side*9.8,7.8,1.4)
  // Now and then a decorated tree stands beside the road.
  for(let k=0;k*CHUNK<LENGTH;k++){
    const r=random(k*4241+0x1d)
    if(r()>.3)continue
    const d=k*CHUNK+r()*CHUNK,l=(r()<.5?-1:1)*(8.6+r()*5)
    if(open(d,l)&&!xmasTrees.some(t=>Math.abs(t.d-d)<30))add(d,l,6.8+r()*2.6,1.35)
  }
  xmasTrees.sort((a,b)=>a.d-b.d)
}
export function xmasIn(index){
  return xmasTrees.filter(t=>Math.floor(t.d/CHUNK)===index)
}
