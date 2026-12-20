// A continuous, low frequency copy of the actual mountain rather than
// another camera-facing skyline. Neighbouring road sections share rows.
// Only elevation is stored; the route table provides x, z and heading.
import * as T from 'three'
import {binary} from './asset.js'
import {sidePoint,LENGTH,clamp,terrainHeight,widenRise} from './route.js'
import {alpine,winter,hills} from './map.js'
import {common} from './light.js'
import {alpineSurface} from './alpine.js'

export const pitch=10
export const lo=-1590,hi=LENGTH+1590
// The pass ends at the lake on the left. The open roads' valleys run on both sides.
// 16-bit indices hold 24 columns; Col Blanc spends them evenly out to its
// lakes and walls rather than close to the road. Colline Verdi's lakes
// and hilltops need the same spacing.
const winterSide=[468,420,372,326,282,240,200,160,120,80,40,4.54]
export const offsets=winter||hills?[...winterSide.map(v=>-v),...winterSide.slice().reverse()]:!alpine?[-468,-331,-202,-167,-121,-88,-66,-46.6,-32,-20.64,-11.02,-4.54,4.54,11.02,20.64,32,46.6,66,88,121,167,202,331,468]:
  [-182,-150.5,-121,-97,-79.7,-59.7,-46.6,-32,-20.64,-11.02,-4.54,4.54,11.02,16.58,25.9,32,46.6,66,88,121,167,202,331,468]
const columns=offsets.length
const rows=1+(hi-lo)/pitch
export const total=rows*columns
const step=(columns-1)*6

// Also used on the outer edge of the detailed terrain, before dissolving
// it into the permanent surface. At this distance tree crowns, not grass
// blades, carry most of the contrast. All fields are fixed to the valley.
export const highland=/*glsl*/`
uniform sampler2D groves;
uniform vec2 terrainReach;
uniform float odometer;
vec3 desertHighland(vec3 p,vec3 n){
  // Far desert: sand flats speckled with scrub, red rock on the slopes.
  vec4 field=texture2D(fields,p.xz*.00564);
  vec4 fold=texture2D(schist,vec2(p.z*.0074,p.y*.01+p.x*.0031));
  float steep=smoothstep(.2,.55,1.-n.y+.2*(field.b-.5));
  vec3 sand=mix(vec3(.65,.51,.35),vec3(.76,.61,.43),field.r);
  vec3 rock=mix(vec3(.5,.31,.21),vec3(.64,.44,.31),fold.b);
  vec3 cover=mix(sand,rock,steep);
  float scrub=smoothstep(.6,.8,field.g)*(1.-steep);
  cover=mix(cover,cover*vec3(.62,.66,.52),scrub*.5);
  float sunlit=sat(dot(n,sun));
  return cover*(bounce*(.65+.37*n.y)+keyLight*(.084+sunlit));
}
vec3 winterHighland(vec3 p,vec3 n){
  // Far winter slopes: snowfields broken by dark fir stands, and grey rock
  // where the mountain walls get too steep to hold snow.
  vec4 field=texture2D(fields,p.xz*.00564);
  vec4 fold=texture2D(schist,vec2(p.z*.0074,p.y*.01+p.x*.0031));
  float steep=smoothstep(.3,.62,1.-n.y+.22*(field.b-.5));
  vec3 snowy=firn(field.r,.62+.3*n.y);
  vec3 rock=vec3(.3,.31,.33)*(.65+.7*fold.b);
  float firs=smoothstep(.52,.72,field.g*.7+fold.r*.3)*(1.-steep)*(1.-smoothstep(270.,350.,p.y));
  vec3 cover=mix(snowy,vec3(.09,.13,.11)*(.8+.4*field.a),firs*.75);
  cover=mix(cover,rock,steep);
  float sunlit=sat(dot(n,sun));
  return cover*(bounce*(.7+.36*n.y)+keyLight*(.08+sunlit));
}
vec3 hillsHighland(vec3 p,vec3 n){
  // Far fields: bright grass in long swathes, darker where the slope turns
  // from the sun, and woods gathered on the crowns of the hills.
  vec4 field=texture2D(fields,p.xz*.00564);
  vec4 broad=texture2D(fields,p.xz*.0019+.37);
  vec3 grass=mix(vec3(.2,.35,.09),vec3(.34,.5,.14),field.r*.6+broad.g*.4);
  grass*=.9+.2*field.a;
  float crown=smoothstep(.5,.7,broad.r*.6+field.g*.25+.15*smoothstep(150.,260.,p.y));
  vec3 cover=mix(grass,vec3(.07,.12,.06)*(.8+.4*field.b),crown*.85);
  float sunlit=sat(dot(n,sun));
  return cover*(bounce*(.66+.36*n.y)+keyLight*(.08+sunlit));
}
vec3 alpineHighland(vec3 p,vec3 n){
  vec2 slope=vec2(-p.z+p.x*.362,p.y-p.x*.797)*.00186;
  vec3 stand=texture2D(groves,slope,-.39).rgb;
  vec4 field=texture2D(fields,p.xz*.00564);
  vec4 fold=texture2D(schist,vec2(p.z*.0074,p.y*.01+p.x*.0031));
  float meadow=smoothstep(.424,.816,field.r+stand.y*.135);
  float escarpment=smoothstep(.174,.54,1.-n.y+.207*(field.b-.5));
  vec3 pine=mix(vec3(.146,.186,.158),vec3(.341,.356,.173),stand.g);
  pine=mix(pine,vec3(.376,.354,.153),.64*meadow);
  pine*=.363+.641*stand.r+.453*stand.b+.282*field.g;
  vec3 shale=vec3(.439,.43,.421)*(.281+fold.b*1.29);
  vec3 cover=mix(pine,shale,escarpment);
  float line=highPass(p);
  if(line>.045)cover=mix(cover,firn(fold.b,.66),snowDepth(p,n,line,fold.b,.053));
  float key=sat(dot(n,sun))*(.124+.819*smoothstep(.196,.819,field.g));
  return cover*(bounce*(.65+.37*n.y)+keyLight*(.084+key));
}
vec3 highlandColour(vec3 p,vec3 n){
  vec3 c;
  if(winter>.5)c=winterHighland(p,n);
  else if(hills>.5)c=hillsHighland(p,n);
  else if(desert>.5)c=desertHighland(p,n);
  else c=alpineHighland(p,n);
  return c;
}
`
const vertex=/*glsl*/`
  uniform vec2 terrainReach;
  uniform float odometer;
  varying vec3 P,N;
  varying float station;
  attribute float survey;
  void main(){
    float along=survey-odometer;
    float fade=abs(along)/(along<0.?terrainReach.y:terrainReach.x);
    vec3 p=position;
    // The overlap is buried inside the surveyed hill. At the approach
    // end, well beyond the marked road, let the last ridge meet the sea.
    float inside=smoothstep(.685,.875,fade);
    float terminal=1.-smoothstep(1340.,1585.,max(-survey,survey-24000.));
    p.y=mix(-9.,p.y-.528,inside*terminal);
    P=p;N=normal;station=abs(along);
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(p-cameraPosition),1.);
  }
`
const fragment=common+alpineSurface+/*glsl*/`
  uniform sampler2D schist;
  varying vec3 P,N;
  varying float station;
`+highland+/*glsl*/`
  void main(){
    if(P.y<.3)discard;
    vec3 v=P-cameraPosition;
    float dist=length(v);
    vec3 ground=highlandColour(P,normalize(N));
    float layer=smoothstep(.851,1.,dist/sight);
    float fog=1.-exp(-dist*(.00082+forest*.00197+rainCloud*.00581));
    fog+=layer*(1.-fog)*.56;
    vec3 c=mix(ground,fogTint(v/dist),fog);
    float tail=smoothstep(2980.,3690.,station);
    if(tail>0.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<tail)discard;
    gl_FragColor=vec4(c,1.);
  }
`
export function crinaleMaterial(u){
  return new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:u,side:T.DoubleSide})
}
export class Crinale{
  constructor(u,elev){
    if(elev.length!==total||total>65535)throw Error('Missing mountain survey')
    const pos=new Float32Array(3*total),station=new Float32Array(total)
    const idx=new Uint16Array((rows-1)*step)
    const p=new T.Vector3()
    for(let i=0,k=0,j=0;i<rows;i++){
      const d=lo+i*pitch
      for(const x of offsets){
        sidePoint(d,x,0,p)
        // The pass survey was taken beside the two-lane road. The terrain
        // keeps that shape and tilts with the widened verge (widenRise).
        const tilt=alpine?widenRise(d,x,elev[k]/32):0
        pos[3*k]=p.x;pos[3*k+1]=elev[k]/32+tilt;pos[3*k+2]=p.z
        station[k]=d
        if(i>0&&k%columns){
          const a=k-columns-1
          idx[j++]=a;idx[j++]=a+1;idx[j++]=k-1
          idx[j++]=a+1;idx[j++]=k;idx[j++]=k-1
        }
        k++
      }
    }
    const geo=this.geometry=new T.BufferGeometry()
    geo.setIndex(new T.BufferAttribute(idx,1))
    geo.setAttribute('position',new T.BufferAttribute(pos,3))
    geo.setAttribute('survey',new T.BufferAttribute(station,1))
    geo.computeVertexNormals()
    const root=this.root=new T.Mesh(geo,crinaleMaterial(u))
    root.name='Crinale • distant terrain'
    root.layers.set(7)
    root.frustumCulled=false
    root.renderOrder=9
    this.reach=u.terrainReach.value
  }
  update(d,view,around){
    this.reach.set(view.ahead,view.back)
    const start=clamp(Math.floor((d+(around?-3710:.65*view.ahead)-lo)/pitch),0,rows-1)
    const end=clamp(Math.ceil((d+3710-lo)/pitch),0,rows-1)
    this.geometry.setDrawRange(start*step,(end-start)*step)
  }
}
// The pass reads surveyed elevations. The open roads sample their own terrain
// at the same stations, in the survey file's 1/32 m steps.
function desertSurvey(){
  const elev=new Int16Array(total)
  for(let i=0,k=0;i<rows;i++){
    const d=lo+i*pitch
    for(const x of offsets)elev[k++]=Math.round(terrainHeight(d,x)*32)
  }
  return elev
}
export async function loadCrinale(u){
  if(!alpine)return new Crinale(u,desertSurvey())
  const res=await binary('./models/crinale.bin')
  if(!res.ok)throw Error('Missing ridge elevations')
  return new Crinale(u,new Int16Array(await res.arrayBuffer()))
}
