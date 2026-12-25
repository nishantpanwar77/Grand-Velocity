// Motorcycle lean. A bike stays upright through a turn only by banking until
// gravity balances the cornering force: tan(lean) = lateral acceleration / g.
// The lean is purely what the rider and the cameras see. The chassis hands it
// the acceleration of the bend plus the rider's own steering (bike.js), so the
// bike drops over the moment he steers and stands up when he lets go. It is
// capped at the angle a road tyre still grips, faded out at walking pace and
// eased in over a tenth of a second. Positive lean is to the right.
const {atan,exp,max,min}=Math

export const LEAN_MAX=.75 // rad, 43°
const GRAVITY=9.81
// Below FADE_FROM m/s a bike stands upright; full lean is reached FADE_SPAN m/s later.
const FADE_FROM=1.5,FADE_SPAN=5
export const LEAN_RATE=12 // 1/s: under 0.1 s to cover two thirds of a change

export function leanTarget(ay,speed){
  const fade=min(1,max(0,(Math.abs(speed)-FADE_FROM)/FADE_SPAN))
  return min(LEAN_MAX,max(-LEAN_MAX,atan(ay/GRAVITY)))*fade
}

/** one step toward the target lean (dt in s); stable for any dt */
export function stepLean(lean,ay,speed,dt,rate=LEAN_RATE){
  return lean+(leanTarget(ay,speed)-lean)*(1-exp(-rate*dt))
}
