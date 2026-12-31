import {queryContext,photonRequest,photonPlace,overpassRequest,overpassPlace,mergePlaces,matchSeeds} from '../place-search.js';

import {placeCatalog} from '../place-catalog.js';
import {config} from '../config.js';

let directoryCache=null;
async function getDirectory(){
  if(directoryCache&&Date.now()-directoryCache.time<300000)return directoryCache.items;
  if(!config.url||!config.key)return placeCatalog;
  try{
    const endpoint=new URL('/rest/v1/place_directory',config.url);
    endpoint.search=new URLSearchParams({select:'id,label,title,address,city,country,kind,lat,lon,aliases,source,source_url',country:'eq.IN',city:'eq.Hyderabad',limit:'250'});
    const r=await fetch(endpoint,{headers:{apikey:config.key,Accept:'application/json'},signal:AbortSignal.timeout(2500)});
    if(!r.ok)throw Error('Directory status '+r.status);
    const items=await r.json();
    if(!Array.isArray(items)||!items.length)return placeCatalog;
    directoryCache={items,time:Date.now()};return items;
  }catch(e){console.warn('Place directory unavailable:',e.message);return placeCatalog}
}

// Bounded preview service. Dedicated Photon/Overpass hosts can be configured
// via server-side environment variables. Never proxy arbitrary client URLs.
// This is a best-effort per-instance throttle, not a production distributed limiter.
let history=[],last=0;
const cache=new Map();
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const headers={'User-Agent':'SmartTransportation/1.0 (occasional place search preview; https://smart-transportation-gps-review.vercel.app)','Accept':'application/json'};
export async function GET(request){
  const p=new URL(request.url).searchParams,q=(p.get('q')||'').trim(),country=p.get('country')||'auto';
  if(q.length<3||q.length>100||!(country==='auto'||/^[A-Z]{2}$/.test(country)))return reply({error:'Enter a valid place name.'},400);
  const ctx=queryContext(q,{country,metro:(p.get('metro')||'').slice(0,80),local:p.get('local')==='1',gps:p.get('nearHyderabad')==='1'?{latitude:17.385,longitude:78.4867}:null});
  const saved=matchSeeds(q,ctx.country,await getDirectory());
  const directoryReply=(message)=>reply({items:saved,provider:'Saved directory',liveAvailable:false,message});
  // Known local aliases should not depend on public API capacity or latency.
  if(saved.length&&/^(?:kphb|k p h b|kukatpally housing board)(?: colony)?(?: metro(?: station)?)?(?: hyderabad)?$/i.test(q))
    return directoryReply('Saved mapped places. Select the correct neighborhood or station.');
  const url=photonRequest(ctx,process.env.PHOTON_BASE||undefined);
  const cached=cache.get(url);if(cached&&Date.now()-cached.time<300000)return reply(cached.body);
  history=history.filter(t=>Date.now()-t<600000);
  if(!process.env.PHOTON_BASE&&(history.length>=25||Date.now()-last<1200))return saved.length?directoryReply('Saved places shown; live search is temporarily rate limited.'):reply({error:'Preview search rate limit. Try again shortly.'},429);
  history.push(Date.now());last=Date.now();
  let remote=[],available=false;
  try{
    const response=await fetch(url,{headers,signal:AbortSignal.timeout(7000)});
    if(!response.ok)throw Error('Photon status '+response.status);
    const data=await response.json();remote=(data.features||[]).map(photonPlace).filter(Boolean);available=true;
  }catch(e){console.warn('Place provider response:',e.message)}
  if((!remote.length||ctx.category&&remote.length<8)&&ctx.city==='Hyderabad'){
    const endpoint=overpassRequest(ctx,process.env.OVERPASS_BASE||undefined);
    if(endpoint){
      try{
        const response=await fetch(endpoint,{headers,signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error('Overpass status '+response.status);
        const result=await response.json();let items=(result.elements||[]).map(overpassPlace).filter(Boolean);
        remote=[...remote,...items];available=true;
      }catch(e){console.warn('Mapped place provider response:',e.message)}
    }
  }
  if(!available)return saved.length?directoryReply('Saved places shown; live search temporarily unavailable.'):reply({error:'Place providers are temporarily unavailable.'},503);
  const body={items:mergePlaces(remote,saved,ctx),provider:'OpenStreetMap',liveAvailable:true};
  cache.set(url,{body,time:Date.now()});if(cache.size>80)cache.delete(cache.keys().next().value);
  return reply(body);
}
