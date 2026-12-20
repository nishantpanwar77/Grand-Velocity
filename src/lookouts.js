import {stageAt,sections,lakes,LENGTH} from './route.js'
import {desert,winter,hills} from './map.js'
import {desertLookouts} from './desert-sites.js'
import {winterLookouts} from './winter-sites.js'

// Each station gives the driver a short approach to the subject. World
// distance is always metres, including when the HUD displays miles.
// Colline Verdi: the first lake beside the road in each section, the hill
// station at the top of the climb, and the run down to the finish.
function hillsLookouts(){
  const out=[]
  for(const s of sections){
    const k=lakes.find(k=>k.near&&k.d>s.start+150&&k.d<Math.min(s.start+4000,LENGTH-400))
    if(k)out.push([Math.max(60,Math.round(k.d-160)),s.name+' lake','The water opens on the '+(k.l<0?'left':'right')+', below the fields.'])
  }
  out.push([18300,'Cima Verde','The road tops out among the hilltop woods of the hill station.'])
  out.push([23700,'Riva Verde','The last S-bends roll down through the fields to the finish.'])
  return out.sort((a,b)=>a[0]-b[0])
}
export const lookouts=(hills?hillsLookouts():winter?winterLookouts:desert?desertLookouts:[
  [2226,'Lakeside village','Follow the waterfront past the bell tower and stone houses.'],
  [2984,'Island fortress','Look left across the water from the viaduct to Rocca dell’Airone.'],
  [4068,'Forest falls','The cascade drops into the creek on the right, beyond the timber rail.'],
  [8180,'San Luca square','Pass the church and fountain in the old centre of San Luca.'],
  [8708,'Old harbour','Look toward the boats and the vaulted boatyard on the left.'],
  [14068,'High viaduct','Drive out of the trees onto the long crossing above Val di Rocca.'],
  [17168,'Gondola line','Watch the cabins cross above the snowy pass.'],
  [18160,'Observatory','Look left at the moving telescope inside the zinc dome.'],
  [20813,'Sunset crossing','Take the elevated curve along Costa d’Oro toward the coast.'],
  [23910,'Punta Stella','Roll into the final bend beside the lighthouse and its turning beacon.']
]).map(([d,name,description])=>({d,name,description,section:sections[stageAt(d)].name}))
