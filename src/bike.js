// How a motorcycle answers its rider (chassis.js uses this for a garage entry with bike:true).
//
// A car in this game steers through the slip of its tyres, so it can drift. A bike's tyres simply
// grip, wet or dry: it goes where it points. The rider asks for a turn rate, the bike takes it up
// within about a tenth of a second, and both wheels roll along their own line. Brakes and throttle
// stop just short of locking or spinning a wheel. Only an impact can push a bike sideways, for a
// moment, and only a wreck lets go of the road; then the car's tyres take over.
import {clamp,curve,smooth,widthAhead} from './route.js'

const {abs,exp,max,min,sign,sin}=Math

export const BIKE={
  input:28,     // 1/s: how fast the steering follows a key, a stick or a finger
  turn:30,      // 1/s: how fast the bike takes up the turn rate asked for...
  twist:60,     // rad/s²: ...at most
  across:11,    // m/s: sideways speed with full steering, at speed
  settle:5,     // 1/s: how fast it lines up with the road again while steering
  release:11,   // 1/s: the same with the steering let go, so it stops where the rider lets go
  hold:3.3,     // sideways grip, in multiples of the car model's: about 4.6 g
  tip:11,       // m/s²: how far full steering throws the bike over, as sideways acceleration
  rear:.46,     // the handbrake control is a bike's rear brake: this much of the pedal, never locked
  edge:.985,    // the share of a wheel's grip that braking and throttle may use
  gaze:12,      // 1/s: how fast the rider's head tilts after the bike
  trail:12,     // 1/s: how fast the chase camera catches up sideways
}
// Tyres that are pushed sideways faster than SKID (m/s, an impact) scrub that speed off at SCRUB
// (m/s²) until they bite again. Riding alone never gets near it.
const SKID=1.5,SCRUB=24,BITE=90
// Below this the rider turns the bars and paddles, above it he steers by leaning (m/s).
const WALK=[.5,2.5]
// The rider leaves GAP metres to the rail beside him. Steering toward it he eases off over the EASE before
// that, and closer still he steers away by himself, by up to AWAY of full steering. He sees a tunnel or a
// bridge that narrows the road AHEAD seconds before he gets there.
const GAP=.08,EASE=.35,AWAY=.3,AHEAD=.5

export const walking=speed=>1-smooth(WALK[0],WALK[1],speed)

/** the fastest turn the bike makes at this speed (rad/s): its steering lock, then its tyres */
export function mostTurn(speed,grip,cfg){
  return min(speed*.887*cfg.lock/cfg.wb,BIKE.hold*grip/max(4,speed))
}
/** the turn rate full steering asks for (rad/s) */
export function fullTurn(speed,most){
  return min(most,BIKE.settle*BIKE.across/(speed+8))
}
/** how firmly the bike lines itself up with the road again (1/s); steer is the steering, -1 to 1 */
export function lineUp(speed,steer){
  return clamp(speed*.6,.06,BIKE.release+(BIKE.settle-BIKE.release)*min(1,abs(steer)))
}
/** the steering that counts (-1 to 1): nobody rides into the rail beside him, so it fades in time to stop short of it */
export function steering(s,speed){
  const side=sign(abs(s.angle)>.05?s.angle:s.l)
  if(!side||s.vel<1)return s.angle
  const room=widthAhead(s.d,side,s.rails,AHEAD*speed)-s.car.edge-.6*abs(sin(s.yaw))-side*s.l
  const stop=side*s.lat*(1/lineUp(speed,0)+1/BIKE.turn)
  const free=(room-GAP-stop)/EASE
  return free<0?side*max(-AWAY,free):s.angle*min(1,free)
}
/** the turn rate (rad/s) that turns a bike at walking pace: by its bars, or by paddling it round toward the road */
export function paddle(s,cfg,gas,course){
  return s.vel*Math.tan(s.angle*cfg.lock)/cfg.wb-gas*clamp(course,-1,1)*1.4
}
/** one step of the turn rate r toward the one asked for */
export function stepTurn(r,target,dt){
  return r+clamp((target-r)*(1-exp(-BIKE.turn*dt)),-BIKE.twist*dt,BIKE.twist*dt)
}
/** the sideways speed after this step: the tyres bring it to `line`, where both wheels roll freely */
export function stepSide(v,line,dt){
  const push=(abs(line-v)<SKID?BITE:SCRUB)*dt
  return v+clamp(line-v,-push,push)
}
/** what the lean answers to (m/s² sideways, + = right): the bend at this speed, and the rider's steering */
export function leanPull(s){
  return curve(s.d)*s.vel*s.vel+(s.vel>0?BIKE.tip*(s.ride.steer??0):0)
}
