import {config} from './config.js';
import {endpointText} from './device-location.js';
import {bindEmbedded,showEmbedded,resetEmbedded} from './embedded-map.js';

let loader, map, trafficLayer, pickupMarker, pickupCircle, lineObjects=[], requestVersion=0;
const tokens = new Map();
const $ = id => document.getElementById(id);
const status = msg => { $('mapStatus').textContent=msg; };
function loadGoogle(){
  if (!config.mapsKey) return Promise.reject(new Error('Google Maps API key is not configured.'));
  if (!loader) loader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(config.mapsKey)+'&v=weekly&loading=async&callback=transportMapsReady';
    window.transportMapsReady=()=>resolve(window.google.maps);
    script.onerror=()=>reject(new Error('Google Maps could not load.'));
    document.head.append(script);
  });
  return loader;
}
export async function suggestGoogle(id,input,country,focus=null){
  const maps=await loadGoogle();
  const {AutocompleteSuggestion,AutocompleteSessionToken}=await maps.importLibrary('places');
  if(!tokens.has(id))tokens.set(id,new AutocompleteSessionToken());
  const request={input,sessionToken:tokens.get(id)};
  if(country!=='auto')request.includedRegionCodes=[country.toLowerCase()];
  if(focus)request.locationBias={center:focus,radius:25000};
  const {suggestions}=await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
  return suggestions.filter(s=>s.placePrediction).map(s=>{
    const p=s.placePrediction;
    return {label:p.text.toString(),country:country==='auto'?'':country,kind:'Google Places',placeId:p.placeId,prediction:p};
  });
}
export async function resolveGoogle(id,p){
  if(!p.prediction)return p;
  tokens.delete(id);
  const place=p.prediction.toPlace();
  await place.fetchFields({fields:['formattedAddress','location','addressComponents']});
  const comp=type=>place.addressComponents?.find(c=>c.types.includes(type));
  return {...p,label:place.formattedAddress||p.label,city:comp('locality')?.longText||comp('postal_town')?.longText||'',country:comp('country')?.shortText||p.country,lat:place.location.lat(),lon:place.location.lng()};
}
async function initMap(){
  const maps=await loadGoogle();
  const {Map:GoogleMap,TrafficLayer}=await maps.importLibrary('maps');
  if(!map){
    $('worldMap').replaceChildren();
    map=new GoogleMap($('worldMap'),{center:{lat:15,lng:15},zoom:2,mapTypeId:'hybrid',mapTypeControl:true,streetViewControl:false});
    trafficLayer=new TrafficLayer();
    trafficLayer.setMap($('trafficToggle').checked?map:null);
  }
  return maps;
}
function clearRoutes(){
  lineObjects.forEach(line=>line.setMap(null));lineObjects=[];
  $('routeChoices').replaceChildren();
}
function duration(ms){
  if(!Number.isFinite(ms))return 'Unavailable';
  const minutes=Math.max(1,Math.round(ms/60000));
  return minutes>=60?Math.floor(minutes/60)+' h '+minutes%60+' min':minutes+' min';
}
function routeLabel(r,mode){
  const distance=Number.isFinite(r.distanceMeters)?(r.distanceMeters/1000).toFixed(1)+' km':'Distance unavailable';
  const eta=duration(r.durationMillis);
  const delay=mode==='DRIVING'&&Number.isFinite(r.staticDurationMillis)&&Number.isFinite(r.durationMillis)?Math.max(0,Math.round((r.durationMillis-r.staticDurationMillis)/60000)):null;
  return distance+' · '+eta+(delay===null?'':delay?' · +'+delay+' min traffic estimate':' · No additional traffic delay estimated');
}
const colors=['#2563eb','#64748b','#7c3aed','#0f766e'];
function clearPickup(){
  pickupMarker?.setMap(null);pickupCircle?.setMap(null);pickupMarker=null;pickupCircle=null;
}
function setMapLink(origin,destination){
  const link=$('googleDirections');
  const from=endpointText(origin),to=endpointText(destination);
  if(!from||!to){link.removeAttribute('href');link.setAttribute('aria-disabled','true');return}
  link.removeAttribute('aria-disabled');
  const params=new URLSearchParams({api:'1',origin:from,destination:to,travelmode:$('mapMode').value.toLowerCase()});
  link.href='https://www.google.com/maps/dir/?'+params.toString();
}
export function updateMapLink(origin,destination){
  requestVersion++;clearRoutes();clearPickup();if(!config.mapsKey)resetEmbedded();setMapLink(origin,destination);
  status('Pickup or destination updated. Select Find map routes to calculate directions.');
}
export async function showRoutes(origin,destination,pickup=null){
  const version=++requestVersion;
  clearRoutes();clearPickup();setMapLink(origin,destination);
  if(!origin||!destination){status('Enter a pickup and destination.');return}
  const mode=$('mapMode').value;
  if(!config.mapsKey)return showEmbedded(origin,destination,pickup);
  status('Finding available routes…');
  try{
    const maps=await initMap();
    if(version!==requestVersion)return;
    if(pickup&&typeof origin==='object'){
      pickupMarker=new maps.Marker({position:origin,map,title:pickup.sample?'Sample GPS pickup':'Your device location',icon:{path:maps.SymbolPath.CIRCLE,scale:8,fillColor:'#1675e0',fillOpacity:1,strokeColor:'#fff',strokeWeight:2}});
      pickupCircle=new maps.Circle({map,center:origin,radius:Math.max(1,pickup.accuracy),strokeColor:'#1675e0',strokeOpacity:.7,strokeWeight:1,fillColor:'#1675e0',fillOpacity:.12});
    }
    const {Route}=await maps.importLibrary('routes');
    const request={origin,destination,travelMode:mode,computeAlternativeRoutes:true,fields:['path','description','distanceMeters','durationMillis','staticDurationMillis','routeLabels']};
    if(mode==='DRIVING')request.routingPreference='TRAFFIC_AWARE';
    const result=await Route.computeRoutes(request);
    if(version!==requestVersion)return;
    const routes=result.routes||[];
    if(!routes.length){status('No route found for this mode. Try a different mode or open Google Maps.');return}
    routes.sort((a,b)=>(a.durationMillis??Infinity)-(b.durationMillis??Infinity));
    const bounds=new maps.LatLngBounds();
    routes.forEach((r,i)=>{
      const path=r.path||[];
      path.forEach(p=>bounds.extend(p));
      const line=new maps.Polyline({path,map,strokeColor:colors[i%colors.length],strokeOpacity:i===0?1:.55,strokeWeight:i===0?7:4,zIndex:i===0?10:1});
      lineObjects.push(line);
      const button=document.createElement('button');button.type='button';button.className='map-choice';
      button.setAttribute('aria-pressed',String(i===0));
      const title=document.createElement('strong');title.textContent=(i===0?'Fastest available':'Alternative '+i)+(r.description?' · '+r.description:'');
      const detail=document.createElement('span');detail.textContent=routeLabel(r,mode);button.append(title,detail);
      button.onclick=()=>{
        lineObjects.forEach((p,j)=>p.setOptions({strokeOpacity:i===j?1:.4,strokeWeight:i===j?7:4,zIndex:i===j?10:1}));
        $('routeChoices').querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
        const selected=new maps.LatLngBounds();path.forEach(p=>selected.extend(p));if(!selected.isEmpty())map.fitBounds(selected,55);
      };
      $('routeChoices').append(button);
    });
    if(!bounds.isEmpty())map.fitBounds(bounds,55);
    status(routes.length+' route'+(routes.length===1?'':'s')+' returned by Google Maps. '+(mode==='DRIVING'?'Traffic-aware estimate as of '+new Date().toLocaleTimeString()+'.':'Traffic delay is not estimated for this mode.'));
  }catch(e){if(version===requestVersion)status('Live routing unavailable for this request. Open Google Maps or try another mode.')}
}
export function bindMap(getEndpoints){
  $('showMap').onclick=()=>showRoutes(...getEndpoints());
  $('mapMode').onchange=()=>showRoutes(...getEndpoints());
  $('trafficToggle').onchange=()=>{if(map)trafficLayer.setMap($('trafficToggle').checked?map:null)};
  $('worldView').onclick=async()=>{try{await initMap();map.setCenter({lat:15,lng:15});map.setZoom(2);map.setMapTypeId('hybrid')}catch{status('World satellite view requires a Google Maps API key. Open Google Maps to explore the world.')}};
  if(config.mapsKey){$('flatView').hidden=true;$('tiltView').hidden=true;initMap().catch(()=>status('Google Maps could not load. Check the API configuration.'));}else bindEmbedded();
  updateMapLink(...getEndpoints());
}
