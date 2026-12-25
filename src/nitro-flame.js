// Blue nitrous flames out of the exhaust tips while NOS fires.
//
// Tip positions were measured from orthographic rear views of every model
// (exit plane = rear-most point of each tip's rim). glTF cars use the model's
// own frame (+X = car's left, rear = -Z); the Strada hosts use the Motor frame
// (+X = car's right, rear = +Z). side:true tips exit through the sills; rise tilts the flame up
// for an upswept motorcycle silencer (height gained per metre back).
import * as T from 'three'

export const EXHAUSTS={
  'svj':{r:0.055,tips:[[0.28,0.57,-2.169],[-0.28,0.57,-2.169]]},
  'svj-roadster':{r:0.05,tips:[[0.285,0.55,-2.287],[-0.285,0.55,-2.296]]},
  'aventador-ks':{r:0.04,tips:[[-0.09,0.28,-2.224],[0,0.28,-2.218],[0.09,0.28,-2.188]]},
  'huracan-performante':{r:0.05,tips:[[0.355,0.53,-2.098],[-0.355,0.53,-2.098]]},
  'urus-venatus':{r:0.04,tips:[[0.06,0.27,-2.368],[-0.06,0.27,-2.367]]},
  'fenomeno':{r:0.04,tips:[[0.125,0.76,-2.33],[-0.125,0.76,-2.33],[0.24,0.76,-2.328],[-0.24,0.76,-2.328]]},
  'mclaren-p1':{r:0.05,tips:[[0.05,0.575,-2.114],[-0.05,0.575,-2.114]]},
  'mclaren-p1-gtr':{r:0.055,tips:[[0.08,0.53,-2.166],[-0.08,0.53,-2.167]]},
  'mclaren-570s':{r:0.05,tips:[[0.63,0.33,-2.027],[-0.63,0.33,-2.03]]},
  'mclaren-w1':{r:0.05,tips:[[0.1,0.59,-2.106],[-0.1,0.59,-2.106]]},
  'agera-r':{r:0.065,tips:[[0,0.29,-2.098]]},
  'gtr-lb':{r:0.05,tips:[[0.575,0.24,-2.304],[-0.575,0.24,-2.306],[0.72,0.24,-2.239],[-0.72,0.24,-2.245]]},
  'corvette-zr1':{r:0.045,tips:[[0.055,0.25,-2.163],[-0.055,0.25,-2.164],[0.165,0.25,-2.166],[-0.165,0.25,-2.168]]},
  'hellcat':{r:0.06,tips:[[0.53,0.25,-2.455],[-0.53,0.25,-2.455]]},
  'challenger-classic':{r:0.045,tips:[[0.45,0.22,-2.3],[-0.45,0.22,-2.3]]},
  'gt3rs':{r:0.05,tips:[[0.06,0.22,-2.337],[-0.06,0.22,-2.337]]},
  '911-gt3r':{r:0.05,tips:[[0.06,0.33,-2.358],[-0.06,0.33,-2.358]]},
  'bmw-m4':{r:0.04,tips:[[0.485,0.33,-2.507],[-0.485,0.33,-2.507],[0.57,0.33,-2.498],[-0.57,0.33,-2.498]]},
  'audi-r26':{r:0.05,tips:[[0,0.52,-2.397]]},
  'dacia':{r:0.035,tips:[[0.48,0.26,-2.122]]},
  'rickshaw':{r:0.05,tips:[[0.6,0.55,-1.29],[-0.6,0.55,-1.294],[0.6,0.37,-1.355],[-0.6,0.37,-1.355]]},
  'strada0':{r:0.04,tips:[[0.59,0.215,2.249],[-0.59,0.215,2.249],[0.5,0.215,2.262],[-0.5,0.215,2.262]]},
  'strada1':{r:0.065,tips:[[0.478,0.477,2.368],[-0.478,0.477,2.368]]},
  'strada2':{r:0.04,tips:[[0.567,0.19,2.185],[-0.567,0.19,2.185],[0.46,0.19,2.19],[-0.46,0.19,2.19]]},
  'amg-gt3':{r:0.045,side:true,tips:[[1.006,0.22,-0.23],[-1.006,0.22,-0.23]]},
  'zonda-cinque':{r:0.03,tips:[[0.044,0.587,-2.035],[-0.044,0.587,-2.035],[0.044,0.505,-2.055],[-0.044,0.505,-2.055]]},
  'huayra':{r:0.033,tips:[[0.047,0.75,-2.09],[-0.047,0.75,-2.09],[0.046,0.656,-2.11],[-0.046,0.656,-2.11]]},
  'chiron-ss':{r:0.045,tips:[[0.456,0.364,-2.44],[-0.456,0.364,-2.44],[0.46,0.254,-2.44],[-0.46,0.254,-2.44]]},
  'bolide':{r:0.055,tips:[[0.107,0.67,-2.12],[-0.107,0.67,-2.12],[0.108,0.543,-2.06],[-0.108,0.543,-2.06]]},
  'sf90':{r:0.055,tips:[[0.24,0.617,-2.03],[-0.24,0.617,-2.03]]},
  'lykan':{r:0.045,tips:[[0.093,0.361,-2.13],[-0.093,0.361,-2.13]]},
  'lykan-halloween':{r:0.045,tips:[[0.094,0.376,-2.105],[-0.094,0.376,-2.105]]},
  'viper-acr':{r:0.045,side:true,tips:[[0.89,0.2,-0.69],[-0.89,0.2,-0.69]]},
  'bmw-m8':{r:0.05,tips:[[0.375,0.25,-2.5],[-0.375,0.25,-2.5],[0.552,0.245,-2.48],[-0.552,0.245,-2.48]]},
  'supra-adro':{r:0.055,tips:[[0.55,0.251,-2.1],[-0.55,0.251,-2.1]]},
  'ferrari-sf26':{r:0.045,tips:[[0,0.565,-1.95]]},
  'corvette-stingray':{r:0.045,tips:[[0.058,0.35,-2.17],[-0.058,0.35,-2.17],[0.175,0.35,-2.175],[-0.175,0.35,-2.175]]},
  'corvette-harlow':{r:0.04,tips:[[0.685,0.275,-2.1],[-0.685,0.275,-2.1],[0.8,0.27,-2.03],[-0.8,0.27,-2.03]]},
  // The GTE models have no pipes: the real cars exit through the sills ahead of the rear wheels.
  'vantage-gte':{r:0.05,side:true,tips:[[1.0,0.15,-0.94],[-1.0,0.15,-0.94]]},
  'm8-gte':{r:0.05,side:true,tips:[[0.985,0.15,-0.97],[-0.985,0.15,-0.97]]},
  'chiron-ss-yellow':{r:0.04,tips:[[0.435,0.415,-2.45],[-0.435,0.415,-2.45],[0.435,0.32,-2.45],[-0.435,0.32,-2.45]]},
  'shelby-super-snake':{r:0.05,tips:[[0.62,0.32,-2.33],[-0.62,0.32,-2.33]]},
  // Motorcycles: the Brutale's model has its stacked silencers on both sides, the Streetfighter's belly
  // silencer has an outlet each side of the tyre, the others have one silencer on the right.
  'brutale-1000':{r:0.03,rise:0.2,tips:[[0.165,0.73,-0.65],[-0.165,0.73,-0.65],[0.205,0.66,-0.63],[-0.205,0.66,-0.63]]},
  'streetfighter-v4s':{r:0.03,tips:[[0.105,0.21,-0.37],[-0.105,0.21,-0.37]]},
  'ninja-zx6r':{r:0.035,rise:0.35,tips:[[-0.22,0.5,-0.83]]},
  's1000rr':{r:0.035,rise:0.3,tips:[[-0.24,0.59,-0.8]]},
  'cbr650r':{r:0.03,rise:0.15,tips:[[-0.16,0.28,-0.46]]},
}

const vertexShader=/*glsl*/`
  attribute vec3 origin;
  attribute vec3 axis;
  attribute vec4 shape; // corner.xy, kind (0 flame, 1 mouth glow, 2 plume glow), seed
  attribute float radius;
  uniform float time,push;
  varying vec2 vUv;
  varying float vKind,vSeed,vLen;
  void main(){
    vec2 corner=shape.xy;
    float kind=shape.z,seed=shape.w;
    vKind=kind;vSeed=seed;vUv=corner;
    // Each tip flickers on its own; a fresh shot stretches the flame.
    float flicker=.82+.1*sin(time*41.+seed*17.)+.08*sin(time*67.+seed*5.)+.06*sin(time*23.+seed*3.);
    float len=(.22+.78*push)*flicker*(.55+radius*4.);
    vLen=len;
    vec3 o=(modelMatrix*vec4(origin,1.)).xyz;
    vec3 a=normalize(mat3(modelMatrix)*axis);
    if(kind<.5){
      // Axial billboard: spans the flame axis and turns about it to face the eye.
      vec3 mid=o+a*len*.5;
      vec3 view=normalize(cameraPosition-mid);
      vec3 side=cross(a,view);
      float s=length(side);
      side=s>1e-4?side/s:normalize(cross(a,vec3(0.,1.,0.)));
      float hw=radius*(1.55+.35*push);
      vec3 p=o+a*(corner.y*len-radius*.4)+side*corner.x*hw;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }else{
      // Camera-facing glows: one at the mouth, one larger and dimmer down the plume.
      float along=kind<1.5?radius*.5:len*.32;
      float size=kind<1.5?radius*(1.9+.6*push):radius*(2.6+1.4*push);
      vec4 mv=viewMatrix*vec4(o+a*along,1.);
      mv.xyz+=normalize(-mv.xyz)*.06; // keep the glow in front of the bumper around the pipe
      mv.xy+=corner*size;
      gl_Position=projectionMatrix*mv;
    }
  }
`
const fragmentShader=/*glsl*/`
  uniform float time,push;
  varying vec2 vUv;
  varying float vKind,vSeed,vLen;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  void main(){
    vec3 deep=vec3(.06,.22,1.),blue=vec3(.22,.55,1.),hot=vec3(.82,.93,1.);
    vec3 c;
    if(vKind<.5){
      float v=clamp(vUv.y,0.,1.),u=abs(vUv.x);
      // Turbulent edge travelling out of the pipe.
      float n=noise(vec2(v*7.-time*26.+vSeed*9.,vUv.x*2.5+vSeed))*.6+noise(vec2(v*15.-time*41.,vUv.x*5.-vSeed))*.4;
      float width=mix(.42,.9,smoothstep(0.,.16,v))*pow(max(0.,1.-v),.6)*(.78+.42*n);
      float body=1.-smoothstep(width*.45,width,u);
      float core=(1.-smoothstep(0.,width*.42,u))*(1.-smoothstep(.06,.62,v));
      // Shock diamonds: bright knots marching down the jet.
      float knots=.78+.22*cos(v*26.-time*9.+vSeed*4.);
      c=deep*body*(1.-v*.55)*1.05+blue*body*core*knots*.9+hot*core*core*knots*.95;
      c*=smoothstep(0.,.05,v+.02);
    }else{
      float d=length(vUv);
      float g=exp(-d*d*(vKind<1.5?5.5:3.6));
      float ring=vKind<1.5?exp(-d*d*22.):0.;
      c=(vKind<1.5?blue*.95:deep*.55)*g+hot*ring*.9;
      c*=1.-smoothstep(.8,1.,d);
    }
    c*=push;
    if(max(c.b,c.g)<.004)discard;
    gl_FragColor=vec4(c,1.);
  }
`

/** One draw call with every flame of a car. parent frame: the car body. */
export class NitroFlame extends T.Mesh{
  constructor(spec,frame){
    const origin=[],axis=[],shape=[],radius=[],index=[]
    let seed=0
    for(const tip of spec.tips){
      const [x,y,z]=tip
      // Rear tips blow straight back (glTF -Z, Strada +Z); sill exits blow out and back.
      const back=frame==='strada'?1:-1
      const dir=spec.side?new T.Vector3(Math.sign(x),0,back*.45).normalize():new T.Vector3(0,spec.rise??-.04,back).normalize()
      const quad=(kind,s)=>{
        const base=origin.length/3
        for(const [cx,cy] of kind?[[-1,-1],[1,-1],[1,1],[-1,1]]:[[-1,0],[1,0],[1,1],[-1,1]]){
          origin.push(x,y,z);axis.push(dir.x,dir.y,dir.z);shape.push(cx,cy,kind,s);radius.push(spec.r)
        }
        index.push(base,base+1,base+2,base,base+2,base+3)
      }
      seed+=1.37
      quad(0,seed);quad(2,seed);quad(1,seed)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(origin,3))
    g.setAttribute('origin',new T.Float32BufferAttribute(origin,3))
    g.setAttribute('axis',new T.Float32BufferAttribute(axis,3))
    g.setAttribute('shape',new T.Float32BufferAttribute(shape,4))
    g.setAttribute('radius',new T.Float32BufferAttribute(radius,1))
    g.setIndex(index)
    const m=new T.ShaderMaterial({
      uniforms:{time:{value:0},push:{value:0}},vertexShader,fragmentShader,
      transparent:true,depthWrite:false,side:T.DoubleSide,
      // Add light, keep the surface tag already in the target's alpha.
      blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,
    })
    super(g,m)
    this.name='Nitro flames'
    this.frustumCulled=false
    this.renderOrder=20
    this.visible=false
    this.layers.set(2)
  }
  update(push,time){
    const p=Math.max(0,Math.min(1,push||0))
    this.visible=p>.015
    this.material.uniforms.push.value=p
    this.material.uniforms.time.value=time%1000
  }
}

/** Flames for a car: glTF skins by manifest id, Strada hosts by host id. */
export function flameFor(key,frame){
  const spec=EXHAUSTS[key]
  return spec?new NitroFlame(spec,frame):null
}
