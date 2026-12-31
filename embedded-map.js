// Open map renderer. Route and geocoding requests are made only on user action.
import {config} from './config.js';
import {hyderabadPlaces} from './local-mobility.js';
const $=id=>document.getElementById(id);
const empty=()=>({type:'FeatureCollection',features:[]});
const palette=['#1769d3','#8b5ac6','#d97706'];
let map, ready, loader, routeAbort, revision=0, lastRequest=0, pins=[], routes=[], selected=0, fallbackPoints=[], raster, rasterLayer, rasterLoader, rasterVersion=0, mapFailed=false;
const routeCache=new Map(), placeCache=new Map();
const valid=xy=>Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite)&&Math.abs(xy[0])<=180&&Math.abs(xy[1])<=90;
const status=msg=>$('mapStatus').textContent=msg;
const normalize=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function coordinate(value){const xy=[value?.lng,value?.lat];return valid(xy)?xy:null}
export function routeURL(a,b,mode,base='https://routing.openstreetmap.de'){
  if(!valid(a)||!valid(b))throw Error('Invalid route endpoints');
  const profiles={DRIVING:['car','driving'],WALKING:['foot','foot'],BICYCLING:['bike','cycling']};
  const p=profiles[mode];if(!p)throw Error('Public transit routing requires a transit provider.');
  return base.replace(/\/$/,'')+'/routed-'+p[0]+'/route/v1/'+p[1]+'/'+a.join(',')+';'+b.join(',')+'?alternatives=true&overview=full&geometries=geojson&steps=false';
}
export function parseRoutes(result){
  return (result?.routes||[]).filter(r=>r.geometry?.type==='LineString'&&r.geometry.coordinates?.length>1&&r.geometry.coordinates.every(valid)&&Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.duration)&&r.duration>=0).sort((a,b)=>a.duration-b.duration).slice(0,3);
}
function library(){
  if(window.maplibregl)return Promise.resolve(window.maplibregl);
  if(!loader)loader=(async()=>{
    for(const base of ['https://cdn.jsdelivr.net/npm/maplibre-gl@5.14.0/dist/','https://unpkg.com/maplibre-gl@5.14.0/dist/']){
      try{
        return await new Promise((resolve,reject)=>{
          const css=document.createElement('link');css.rel='stylesheet';css.href=base+'maplibre-gl.css';document.head.append(css);
          const script=document.createElement('script');script.src=base+'maplibre-gl.js';
          const timer=setTimeout(()=>{script.remove();css.remove();reject(Error('Map renderer timed out'))},8000);
          script.onload=()=>{clearTimeout(timer);window.maplibregl?resolve(window.maplibregl):reject(Error('Map renderer unavailable'))};
          script.onerror=()=>{clearTimeout(timer);script.remove();css.remove();reject(Error('Map renderer unavailable'))};document.head.append(script);
        });
      }catch{}
    }
    throw Error('3D renderer could not load');
  })().catch(e=>{loader=null;throw e});
  return loader;
}
export function initEmbedded(){
  if(ready)return ready;
  ready=(async()=>{
    const lib=await library();
    const host=$('worldMap');if(raster){raster.remove();raster=null;rasterLayer=null}rasterVersion++;host.replaceChildren();host.classList.add('embedded-map');
    map=new lib.Map({container:host,style:'https://tiles.openfreemap.org/styles/liberty',center:[78.4867,17.385],zoom:2,pitch:0,bearing:0,maxPitch:70,scrollZoom:false,attributionControl:true});
    map.addControl(new lib.NavigationControl({visualizePitch:true}),'top-right');
    map.addControl(new lib.ScaleControl({unit:'metric'}),'bottom-left');
    map.addControl(new lib.FullscreenControl(),'top-right');
    await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Map tiles or WebGL unavailable')),22000);map.once('load',()=>{clearTimeout(t);resolve()});});
    map.setProjection({type:'globe'});
    // Liberty includes 3D buildings; use existing extrusion, or add one if style changes.
    const style=map.getStyle();
    if(!style.layers.some(l=>l.type==='fill-extrusion'&&l['source-layer']==='building')){
      const source=Object.entries(style.sources).find(([,s])=>s.type==='vector')?.[0];
      const labels=style.layers.find(l=>l.type==='symbol'&&l.layout?.['text-field'])?.id;
      if(source)map.addLayer({id:'transport-buildings',type:'fill-extrusion',source,'source-layer':'building',minzoom:14,paint:{'fill-extrusion-color':'#a8b2b4','fill-extrusion-height':['coalesce',['get','render_height'],0],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':0.8}},labels);
    }
    map.addSource('transport-routes',{type:'geojson',data:empty()});
    map.addLayer({id:'route-outline',type:'line',source:'transport-routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff','line-width':['case',['get','active'],9,6],'line-opacity':0.85}});
    map.addLayer({id:'route-line',type:'line',source:'transport-routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['case',['get','active'],6,3],'line-opacity':['case',['get','active'],1,0.65]}});
    map.on('click','route-line',e=>{const i=e.features?.[0]?.properties?.index;if(Number.isInteger(i))chooseRoute(i)});
    map.on('mouseenter','route-line',()=>map.getCanvas().style.cursor='pointer');
    map.on('mouseleave','route-line',()=>map.getCanvas().style.cursor='');
    map.resize();mapFailed=false;
    return map;
  })().catch(e=>{if(map){map.remove();map=null}ready=null;mapFailed=true;console.warn('3D map initialization:',e.message);fallbackMap(fallbackPoints);throw e});
  return ready;
}
function rasterLibrary(){
  if(window.L)return Promise.resolve(window.L);
  if(!rasterLoader)rasterLoader=new Promise((resolve,reject)=>{
    const base='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
    const css=document.createElement('link');css.rel='stylesheet';css.href=base+'leaflet.css';document.head.append(css);
    const script=document.createElement('script');script.src=base+'leaflet.js';const timer=setTimeout(()=>reject(Error('2D map loading timed out')),12000);
    script.onload=()=>{clearTimeout(timer);window.L?resolve(window.L):reject(Error('2D map unavailable'))};
    script.onerror=()=>{clearTimeout(timer);reject(Error('2D map unavailable'))};document.head.append(script);
  }).catch(e=>{rasterLoader=null;throw e});
  return rasterLoader;
}
async function fallbackMap(points=[]){
  const version=++rasterVersion,host=$('worldMap');
  $('flatView').setAttribute('aria-pressed','true');$('tiltView').setAttribute('aria-pressed','false');$('worldView').setAttribute('aria-pressed','false');
  try{
    const L=await rasterLibrary();if(version!==rasterVersion||map)return;
    if(!raster){
      host.replaceChildren();host.classList.add('embedded-map');
      const node=document.createElement('div');node.className='raster-map';host.append(node);
      const note=document.createElement('div');note.className='map-fallback-note';note.textContent='2D map · 3D requires WebGL. Route lines and distance remain available.';host.append(note);
      raster=L.map(node,{scrollWheelZoom:false,worldCopyJump:true}).setView([17.385,78.4867],3);
      L.tileLayer(config.rasterTiles||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',updateWhenIdle:true,keepBuffer:1}).addTo(raster);
      rasterLayer=L.layerGroup().addTo(raster);
      L.control.scale({imperial:false}).addTo(raster);
    }
    rasterLayer.clearLayers();
    const latLng=xy=>[xy[1],xy[0]];
    if(points.length){
      L.circleMarker(latLng(points[0]),{radius:8,color:'#fff',weight:3,fillColor:'#1769d3',fillOpacity:1}).bindTooltip('Pickup A').addTo(rasterLayer);
      L.circleMarker(latLng(points[1]),{radius:8,color:'#fff',weight:3,fillColor:'#be355a',fillOpacity:1}).bindTooltip('Destination B').addTo(rasterLayer);
      const order=routes.map((r,i)=>({r,i})).sort((a,b)=>Number(a.i===selected)-Number(b.i===selected));
      order.forEach(({r,i})=>L.polyline(r.geometry.coordinates.map(latLng),{color:palette[i],weight:i===selected?6:4,opacity:i===selected?1:.65}).on('click',()=>chooseRoute(i)).addTo(rasterLayer));
      raster.fitBounds((routes[selected]?.geometry.coordinates||points).map(latLng),{padding:[45,45],maxZoom:16});
    } else raster.setView([15,15],2);
    raster.invalidateSize();
  }catch(e){if(version===rasterVersion){host.textContent='2D map could not load. Route details are still available below.';console.warn(e.message)}}
}
function clearVisual(){pins.forEach(p=>p.remove());pins=[];routes=[];selected=0;fallbackPoints=[];rasterLayer?.clearLayers();map?.getSource('transport-routes')?.setData(empty());$('routeChoices').replaceChildren()}
export function resetEmbedded(){revision++;routeAbort?.abort();clearVisual()}
function view(type){
  if(!map){fallbackMap(type==='world'?[]:fallbackPoints);return;}
  const flat=type==='2d';$('flatView').setAttribute('aria-pressed',String(flat));$('tiltView').setAttribute('aria-pressed',String(type==='3d'));$('worldView').setAttribute('aria-pressed',String(type==='world'));
  map.setProjection({type:type==='world'?'globe':'mercator'});
  const options=type==='world'?{center:[15,15],zoom:1.5,pitch:0,bearing:0}:flat?{pitch:0,bearing:0}:{pitch:56,bearing:-24};
  map.easeTo({...options,duration:600});
}
export function bindEmbedded(){
  $('trafficToggle').checked=false;$('trafficToggle').disabled=true;
  $('trafficToggle').title='Live traffic requires a traffic data provider';
  for(const [id,type] of [['worldView','world'],['flatView','2d'],['tiltView','3d']])$(id).onclick=()=>{if(!map&&type!=='3d'){fallbackMap(type==='world'?[]:fallbackPoints);return}initEmbedded().then(()=>view(type)).catch(()=>{fallbackMap(fallbackPoints);status('3D unavailable; using embedded 2D fallback.')})};
  initEmbedded().catch(()=>status('3D unavailable; using embedded 2D fallback.'));
}
async function json(url,signal){
  const timeout=AbortSignal.timeout(16000);
  const response=await fetch(url,{signal:signal?AbortSignal.any([signal,timeout]):timeout,referrerPolicy:'strict-origin-when-cross-origin'});
  if(!response.ok)throw Error('Map service unavailable');
  return response.json();
}
async function candidates(value,signal){
  const xy=coordinate(value);if(xy)return [{xy,label:'Selected coordinates'}];
  const q=String(value).trim(),country=$('country').value;
  const key=country+'|'+normalize(q);
  if(placeCache.has(key))return placeCache.get(key);
  const seed=hyderabadPlaces.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&normalize(p.label)===normalize(q)).map(p=>({xy:[p.lon,p.lat],label:p.label}));
  if(seed.length)return seed;
  if(!config.placesDemo&&!config.review)return [];
  const params=new URLSearchParams({q,limit:'5',lang:'en'});if(country!=='auto')params.set('countrycode',country);
  const data=await json('https://photon.komoot.io/api/?'+params,signal);
  const found=(data.features||[]).filter(f=>valid(f.geometry?.coordinates)).map(f=>({xy:f.geometry.coordinates,label:[f.properties?.name,f.properties?.street,f.properties?.city,f.properties?.state,f.properties?.country].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ')})).filter(f=>f.label);
  if(found.length&&placeCache.size<30)placeCache.set(key,found);
  return found;
}
function confirmPlace(options,field,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error('Cancelled'));return}
    status('Select the matching '+field+' from the resolved places.');
    const list=$('routeChoices'),wrap=document.createElement('div'),heading=document.createElement('p');heading.textContent='Confirm '+field+' on the map:';wrap.append(heading);
    if(!options.length){reject(Error('No matching '+field+'. Select a place suggestion or enter a more specific address.'));return}
    options.forEach(item=>{const b=document.createElement('button');b.type='button';b.className='map-choice';b.textContent=item.label;b.onclick=()=>{wrap.remove();resolve(item.xy)};wrap.append(b)});
    list.append(wrap);signal.addEventListener('abort',()=>{wrap.remove();reject(Error('Cancelled'))},{once:true});
  });
}
function marker(xy,text,color){
  const node=document.createElement('div');node.className='route-pin';node.style.background=color;node.textContent=text==='Pickup'?'A':'B';node.title=text;
  pins.push(new window.maplibregl.Marker({element:node,anchor:'center'}).setLngLat(xy).addTo(map));
}
function fit(points,pitch){
  const bounds=new window.maplibregl.LngLatBounds();points.forEach(p=>bounds.extend(p));
  map.fitBounds(bounds,{padding:65,maxZoom:17,duration:800,pitch,bearing:pitch?-24:0});
}
function chooseRoute(i){
  if(!routes[i])return;selected=i;
  const f=routes.map((r,j)=>({type:'Feature',geometry:r.geometry,properties:{active:j===i,index:j,color:palette[j]}})).sort((a,b)=>Number(a.properties.active)-Number(b.properties.active));
  map?.getSource('transport-routes')?.setData({type:'FeatureCollection',features:f});
  $('routeChoices').querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  if(map)fit(routes[i].geometry.coordinates,map.getPitch());else fallbackMap(fallbackPoints);
}
function label(r){const m=Math.max(1,Math.round(r.duration/60));return (r.distance/1000).toFixed(1)+' km · '+(m>=60?Math.floor(m/60)+' h '+m%60+' min':m+' min')}
export async function showEmbedded(origin,destination,pickup){
  resetEmbedded();const version=revision;routeAbort=new AbortController();const signal=routeAbort.signal;
  if(!origin||!destination){status('Enter a pickup and destination.');return}
  status('Loading the interactive map…');
  try{
    if(!mapFailed)await initEmbedded().catch(()=>null);if(version!==revision)return;
    const a=coordinate(origin)||await confirmPlace(await candidates(origin,signal),'pickup',signal);
    if(version!==revision)return;
    const b=coordinate(destination)||await confirmPlace(await candidates(destination,signal),'destination',signal);
    if(version!==revision)return;
    fallbackPoints=[a,b];
    if(map){marker(a,'Pickup','#1769d3');marker(b,'Destination','#be355a');map.setProjection({type:'mercator'});view('3d');fit([a,b],56)}else fallbackMap(fallbackPoints);
    const mode=$('mapMode').value;
    if(mode==='TRANSIT'){status('Pickup and destination shown. Public transit directions require a transit routing provider.');return}
    if(!config.placesDemo&&!config.review&&!config.routeBase){status('Pickup and destination shown. Configure a routing service to calculate roads.');return}
    status('Finding road routes…');
    const url=routeURL(a,b,mode,config.routeBase||undefined);
    let result=routeCache.get(url);
    if(!result){const pause=Math.max(0,1100-(Date.now()-lastRequest));if(pause)await new Promise(r=>setTimeout(r,pause));if(version!==revision)return;lastRequest=Date.now();result=parseRoutes(await json(url,signal));if(result.length&&routeCache.size<30)routeCache.set(url,result)}
    if(version!==revision)return;routes=result;
    if(!routes.length){status('No road route found for this mode. Pickup and destination are visible.');return}
    routes.forEach((r,i)=>{const btn=document.createElement('button');btn.type='button';btn.className='map-choice';const name=document.createElement('strong');name.textContent=i?'Alternative '+i:'Fastest returned route';const info=document.createElement('span');info.textContent=label(r);btn.append(name,info);btn.onclick=()=>chooseRoute(i);$('routeChoices').append(btn)});
    chooseRoute(0);
    status(routes.length+' road route'+(routes.length===1?'':'s')+' · OSRM estimated travel time, not live traffic.'+(!map?' 3D unavailable; embedded 2D map used.':'')+(pickup?' GPS accuracy: ±'+Math.round(pickup.accuracy)+' m.':''));
  }catch(e){if(version===revision&&!signal.aborted)status(e.message?.startsWith('No matching')?e.message:'Map or route service unavailable. No unverified route has been drawn. Try again or select a more precise place.')}
}
