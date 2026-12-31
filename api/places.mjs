import {queryContext,photonRequest,photonPlace,overpassRequest,overpassPlace,mergePlaces} from '../place-search.js';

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
  const url=photonRequest(ctx,process.env.PHOTON_BASE||undefined);
  const cached=cache.get(url);if(cached&&Date.now()-cached.time<300000)return reply(cached.body);
  history=history.filter(t=>Date.now()-t<600000);
  if(!process.env.PHOTON_BASE&&(history.length>=25||Date.now()-last<1200))return reply({error:'Preview search rate limit. Try again shortly.'},429);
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
  if(!available)return reply({error:'Place providers are temporarily unavailable.'},503);
  const body={items:mergePlaces(remote,[],ctx),provider:'OpenStreetMap'};
  cache.set(url,{body,time:Date.now()});if(cache.size>80)cache.delete(cache.keys().next().value);
  return reply(body);
}
