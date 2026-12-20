// Landscape only. On phones and tablets the first touch asks for fullscreen and locks the screen to
// landscape (Android Chrome, Samsung Internet, iPadOS when installed). Where the browser will not lock
// (iPhone Safari, a narrow desktop window), a portrait viewport shows a rotate prompt over the game and
// the drive pauses until the view is wide again.

const portrait=matchMedia('(orientation: portrait)')
const coarse=matchMedia('(pointer:coarse)')

export async function lockLandscape(){
  const el=document.documentElement
  try{
    if(!document.fullscreenElement){
      if(el.requestFullscreen)await el.requestFullscreen({navigationUI:'hide'})
      else el.webkitRequestFullscreen?.()
    }
  }catch{/* refused: the rotate prompt still covers portrait */}
  try{await screen.orientation?.lock?.('landscape')}catch{/* not supported here */}
}

function prompt(){
  const box=document.createElement('div')
  box.id='rotate'
  box.setAttribute('role','alertdialog')
  box.setAttribute('aria-labelledby','rotateTitle')
  box.hidden=true
  box.innerHTML=`
    <svg class="rotatePhone" viewBox="0 0 120 120" aria-hidden="true">
      <g class="phone"><rect x="38" y="16" width="44" height="88" rx="7" fill="none" stroke="currentColor" stroke-width="3.4"/><path d="M54 24h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></g>
      <path class="arrow" d="M96 44a40 40 0 0 1 0 32m0 0l-7-3m7 3l3-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <h2 id="rotateTitle"></h2>
    <p id="rotateText"></p>`
  document.body.appendChild(box)
  return box
}

/** onPortrait runs when the view turns portrait, so the caller can pause the drive */
export function installLandscape(onPortrait){
  const box=prompt()
  const title=box.querySelector('#rotateTitle'),text=box.querySelector('#rotateText')
  const apply=()=>{
    const on=portrait.matches
    if(on===!box.hidden)return
    box.hidden=!on
    if(!on)return
    const touch=coarse.matches
    title.textContent=touch?'Turn your device':'Make the window wider'
    text.textContent=touch?'The road is laid out for a landscape screen. Rotate to keep driving.':
      'The road is laid out for a landscape screen. Widen the browser window, or go fullscreen with F.'
    onPortrait?.()
  }
  portrait.addEventListener?.('change',apply)
  addEventListener('resize',apply)
  apply()
  // Fullscreen and orientation lock need a user gesture: take the first touch
  if(coarse.matches){
    // A first tap on the fullscreen button is left to the button itself.
    const first=e=>{removeEventListener('pointerdown',first,true);if(!e.target?.closest?.('[data-do="full"]'))lockLandscape()}
    addEventListener('pointerdown',first,true)
  }
  return ()=>portrait.matches
}
