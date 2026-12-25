// The garage: Strada's three hand-built cars followed by the Grand Velocity
// glTF cars. A glTF car drives on one of the Strada cars as its "host": the
// host supplies the per-car tables (collision shell, ride patches, brake
// sets, shift feel, engine voice) while the car's own power, weight, top
// speed, grip, gearing and drivetrain replace the host's numbers. A motorcycle
// also brings its own collision outline, wheels and handling (bike.js).
import {lineup} from './motor.js'
import {setup} from './chassis.js'
import {garageCars} from './garage-cars.js'
import {designOptions,designFor} from './livery.js'

export const STRADA=lineup.length

// Default paint index into motor.js colours for each glTF car.
const tints={
  svj:2,'svj-roadster':0,'aventador-ks':5,'huracan-performante':3,'urus-venatus':2,fenomeno:5,
  'mclaren-p1':1,'mclaren-p1-gtr':4,'mclaren-570s':6,'mclaren-w1':0,'agera-r':4,
  gt3rs:4,'911-gt3r':4,'amg-gt3':0,'bmw-m4':6,'gtr-lb':5,'corvette-zr1':2,hellcat:1,
  'challenger-classic':7,'audi-r26':5,dacia:4,rickshaw:2,
  'zonda-cinque':4,huayra:1,'chiron-ss':5,bolide:6,sf90:1,lykan:1,'lykan-halloween':4,
  'viper-acr':0,'bmw-m8':0,'supra-adro':3,'ferrari-sf26':1,
  'corvette-stingray':7,'corvette-harlow':4,'vantage-gte':3,'m8-gte':4,
  'chiron-ss-yellow':3,'shelby-super-snake':6,
  'brutale-1000':1,'streetfighter-v4s':1,'ninja-zx6r':4,s1000rr:2,cbr650r:5,
}

// Strada 0: twin-turbo flat six, 2025 road car. 1: atmospheric V10
// supercar. 2: 1982 turbo coupé with a slow, period chassis.
function hostFor(c){
  if(c.category==='Classic'||c.category==='Novelty')return 2
  if(['v12','v10','f1'].includes(c.engine)||c.category==='Hypercar')return 1
  return 0
}

// A motorcycle's own outline for collisions, nose first, with the rider's elbows: (forward, right) in metres.
const BIKE_EDGE=.5
function bikeHull(wheelbase){
  const n=wheelbase/2+.31,w=BIKE_EDGE
  return [[n,-.16],[n,.16],[n-.42,w],[.42-n,w],[-n,.16],[-n,-.16],[.42-n,-w],[n-.42,-w]]
}

// On the road a motorcycle's weight includes its rider. The garage lists the bike alone.
const RIDER_KG=80

function entry(c,i){
  const host=hostFor(c)
  const base=setup[host]
  const cfg={...base,
    wb:c.wheelbase||base.wb,front:c.front,height:c.cgHeight,inertia:c.inertia,drive:c.drive,
    redline:c.redline,gears:c.gears,corner:c.corner,aero:c.aero,delivery:c.delivery,lock:c.lock,
    boost:c.turbo?.985:.97,bike:!!c.bike,hull:c.bike?bikeHull(c.wheelbase):null}
  const spec={name:c.name,year:c.year,type:c.type,power:c.power,weight:c.weight,speed:c.speed,
    curb:c.bike?c.weight-RIDER_KG:c.weight,
    grip:c.grip,edge:c.bike?BIKE_EDGE:lineup[host].edge,tint:c.model==='svj'?[3,2,1][i]??2:tints[c.model]??0}
  return {slot:STRADA+i,glb:true,host,model:c.model,brand:c.brand,category:c.category,short:c.short,
    engine:c.engine,idle:c.idle,bike:!!c.bike,variant:c.model==='svj'?i:null,spec,cfg}
}

export const garage=[
  ...lineup.map((c,i)=>({slot:i,glb:false,host:i,brand:'Strada',category:['Sports','Supercar','Classic'][i],
    short:c.name,spec:c,cfg:null})),
  ...garageCars.map(entry),
]

export const carName=slot=>garage[slot]?.spec.name??lineup[0].name
// The physics override handed to Drive.select. Strada's own cars need none.
export const tuneFor=slot=>garage[slot]?.glb?{slot,spec:garage[slot].spec,cfg:garage[slot].cfg}:null
export const hostOf=slot=>garage[slot]?.host??0

// Workshop choices. Strada's cars keep their painted liveries; a glTF car
// shows its factory colours or a custom swatch (the SVJ adds twin stripes).
// Finish and wheel choices are shared: Gloss/Satin/Pearl and
// Factory/Silver/Bronze/Graphite.
export function optionsFor(slot){
  const c=garage[slot]
  if(!c?.glb)return designOptions
  return [c.model==='svj'?['Factory','Custom paint','Twin stripe']:['Factory','Custom paint'],designOptions[1],designOptions[2]]
}
// The SVJ's own body texture is bare carbon, so its three builds start in
// paint: Alpine green, Giallo on graphite wheels, Vermilion with stripes.
const svjDress=[[1,0,0],[1,0,3],[2,0,0]]
export function defaultDesign(slot){
  const c=garage[slot]
  if(c?.model==='svj'&&c.variant!=null)return [...svjDress[c.variant]]
  return designFor()
}
export function designOf(slot,saved){
  const order=designFor(saved??defaultDesign(slot)),options=optionsFor(slot)
  return order.map((v,i)=>v<options[i].length?v:0)
}
