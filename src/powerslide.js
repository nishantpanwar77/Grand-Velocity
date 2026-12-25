// Drifting at speed, for cars only (chassis.js uses this; a motorcycle never slides, see bike.js).
//
// Left to its tyres alone, a car that lets go at speed is flung across the road by the grip it still has,
// or spins. Here the driver holds the drift instead: his steering sets how far the tail hangs out, the car
// goes on following the road and moves over gently to the side he steers to, the front wheels countersteer
// by themselves and most of the speed stays. The handbrake starts a drift in any handling mode; in Drift
// mode steering is enough. It lasts while he steers: he lets go and the car straightens up. A bend that is
// too tight for the speed still carries the car wide. At low speed the tyres alone decide, as ever.
import {clamp,curve,mix,smooth,widthAhead} from './route.js'

const {abs,asin,cos,exp,max,min,sign,sin}=Math

export const SLIDE={
  // m/s: below the first the tyres alone decide, above the second the driver does
  from:[9,13],loose:[2.5,6], // ...with the handbrake, and in Drift mode
  slow:.7,fast:.46, // rad: how far the tail hangs out with full steering, at 20 m/s and at 85 (40° and 26°)
  hand:.1,          // rad: ...and this much further with the handbrake held
  across:4.6,       // m/s: sideways over the road with full steering
  path:3.5,         // 1/s: how fast the car takes that up
  swing:4.6,        // 1/s: how fast the tail goes to its angle...
  rate:2.5,         // rad/s: ...at most
  body:14,          // 1/s: how fast the body takes up a turn rate
  corner:1.5,       // the bend it holds, as sideways acceleration in multiples of its grip
  scrub:3,          // m/s² lost to the sliding tyres, times the sine of the angle
}
// He keeps GAP metres between the car's corners and the rails, closes the last metres at NEAR (1/s)
// and looks AHEAD seconds down the road for a tunnel or a bridge that narrows it.
const GAP=.3,NEAR=2.2,AHEAD=.9

/** how much of the car's motion is a held drift, 0 to 1: one step on from s.drift */
export function drifting(s,{on,turn,loose,speed,beta},dt){
  const ask=s.hand>.35||loose&&abs(turn)>.3&&abs(s.angle)>.4
  const keep=s.drift>.05&&(abs(turn)>.2||abs(beta)>.07)
  const to=on&&(ask||keep)?smooth(...loose?SLIDE.loose:SLIDE.from,speed):0
  const next=s.drift+(to-s.drift)*(1-exp(-(to>s.drift?10:9)*dt))
  return to||next>.002?next:0
}

/**
 * A held drift at this speed (m/s) along its path. beta: the path's angle to the car (rad, + = the car moves to
 * its right), course: the path's angle to the road, grip, pull, brake and drag in m/s².
 * Returns the acceleration along the car and to its right, and the turn rate the body goes for (rad/s).
 */
export function slide(s,cfg,{speed,beta,course,grip,pull,brake,drag,gas}){
  const steer=s.angle,dir=sign(steer),share=min(1,abs(steer)*1.1)
  const full=share*(mix(SLIDE.slow,SLIDE.fast,smooth(20,85,speed))+SLIDE.hand*s.hand)
  // The nose points to the side he steers to and the tail swings out to the other: neither may reach a rail.
  const room=side=>widthAhead(s.d,side,s.rails,AHEAD*speed)-s.car.edge-side*s.l-GAP
  const nose=room(dir||1),tail=room(-dir||-1)
  const angle=min(full,asin(clamp(min(nose/cfg.nose,tail/cfg.tail),.1,1)))
  const over=dir*min(min(SLIDE.across,.35*speed)*share,NEAR*(nose-cfg.nose*sin(full)))
  // Follow the road, and move over it.
  const k=curve(s.d+.05*speed),most=SLIDE.corner*grip
  const wanted=speed*speed*cos(course)*k/max(.8,1-k*s.l)+
    clamp(SLIDE.path*(over-speed*sin(course)),-.9*grip,.9*grip)
  const inward=clamp(wanted,-most,most)
  const c=cos(beta),n=sin(beta)
  const lost=drag+min(brake,.8*grip)+s.hand*(5-3*min(1,2*abs(n)))+
    SLIDE.scrub*abs(n)*(1.6-.6*gas)+min(5,.35*(abs(wanted)-abs(inward)))
  const along=min(pull,.85*grip)*c-lost
  return {
    ahead:along*c-inward*n,
    aside:along*n+inward*c,
    turn:inward/max(6,speed)-clamp(SLIDE.swing*(-dir*angle-beta),-SLIDE.rate,SLIDE.rate),
  }
}
