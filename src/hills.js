// Colline Verdi's lakes: open summer water in the hollows between the
// fields. Each lake is one flat sheet at its waterline (route.js places
// and shapes them). It reaches a little past the shore so the grassy
// bank closes over its edge. The trees, verges and boulders are Strada's
// forest, planted by hills-grove.js.
import * as T from 'three'
import {common,skyFunctions} from './light.js'
import {sidePoint,lakes,TAU} from './route.js'

const lakeVertex=/*glsl*/`
attribute float shore;
varying vec3 P;
varying float S;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  P=w.xyz;
  S=shore;
  gl_Position=projectionMatrix*(viewMatrix*w);
}`
const lakeFragment=common+skyFunctions+/*glsl*/`
varying vec3 P;
varying float S;
void main(){
  vec3 ray=P-cameraPosition;
  float dist=length(ray);
  vec3 d=ray/dist;
  // Two wind-driven ripple layers, calmer toward the sheltered shore.
  float epoch=clock/2048.;
  float calm=1.-.55*smoothstep(.7,1.,S);
  vec2 rip=(texture2D(onda,P.xz/9.+vec2(30.,-52.)*epoch).ba-.5)*.18
          +(texture2D(onda,P.xz/23.+vec2(-17.,41.)*epoch).ba-.5)*.1;
  rip*=calm*(1.-smoothstep(60.,400.,dist)*.6);
  vec3 wn=normalize(vec3(rip.x,1.,rip.y));
  vec3 r=reflect(d,wn);
  vec3 sky=atmosphere(vec3(r.x,abs(r.y)+.01,r.z));
  // The grassy banks and woods darken the reflection along the shore.
  vec3 up=vec3(0.,1.,0.);
  vec3 bank=vec3(.07,.13,.05)*(ambientLight(up,P)+keyLight*.25);
  sky=mix(sky,bank,smoothstep(.62,1.02,S)*.7);
  float grazing=1.-clamp(-dot(d,wn),0.,1.);
  float fres=.022+.978*grazing*grazing*grazing*grazing*grazing;
  // Deep water is a dark green-blue; the shallows show the weedy bed.
  float shallow=smoothstep(.74,1.02,S);
  vec3 body=mix(vec3(.02,.07,.075),vec3(.1,.15,.08),shallow);
  float sh=surfaceLight(P,up);
  body*=ambientLight(up,P)*.95+keyLight*(.05+.2*sun.y)*sh;
  vec3 col=mix(body,sky,.1+.84*sqrt(fres));
  col+=keyLight*sh*pow(max(0.,dot(r,sun)),420.)*1.7*(1.-rainCloud);
  gl_FragColor=vec4(aerial(col,P),1.);
}`

export class Hills{
  constructor(u){
    this.root=new T.Group()
    this.root.name='Colline Verdi • lakes'
    this.lakeMeshes(u)
    // Colline Verdi has no buildings; the HUD map shows only its lakes.
    this.plots=[]
  }
  update(){}
  lakeMeshes(u){
    const mat=new T.ShaderMaterial({name:'Colline Verdi / lakes',uniforms:{...u},vertexShader:lakeVertex,fragmentShader:lakeFragment})
    const rings=12,spokes=56,reachOut=1.2
    this.lakes=[]
    const p=new T.Vector3()
    for(const k of lakes){
      const pos=[],shore=[],idx=[]
      const radiusAt=th=>1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2])
      pos.push(...sidePoint(k.d,k.l,0,p).setY(k.level).toArray());shore.push(0)
      for(let i=1;i<=rings;i++){
        const rho=i/rings*reachOut
        for(let j=0;j<spokes;j++){
          const th=j/spokes*TAU,R=radiusAt(th)*rho
          sidePoint(k.d+Math.cos(th)*R*k.rd,k.l+Math.sin(th)*R*k.rl,0,p)
          pos.push(p.x,k.level,p.z);shore.push(rho)
        }
      }
      const at=(i,j)=>1+(i-1)*spokes+(j%spokes)
      for(let j=0;j<spokes;j++)idx.push(0,at(1,j+1),at(1,j))
      for(let i=1;i<rings;i++)for(let j=0;j<spokes;j++){
        const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j)
        idx.push(a,b,c,a,c,d)
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      g.setAttribute('shore',new T.Float32BufferAttribute(shore,1))
      g.setIndex(idx)
      g.computeBoundingSphere()
      const mesh=new T.Mesh(g,mat)
      mesh.name='Lake at '+Math.round(k.d)
      mesh.layers.set(5)
      this.root.add(mesh)
      // The waterline (r = 1) for the HUD map.
      const ring=[]
      for(let j=0;j<spokes;j++){
        const th=j/spokes*TAU,R=radiusAt(th)
        sidePoint(k.d+Math.cos(th)*R*k.rd,k.l+Math.sin(th)*R*k.rl,0,p)
        ring.push(p.x,p.z)
      }
      this.lakes.push(ring)
    }
  }
}
