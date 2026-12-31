// Shared POI search model. Photon indexes OSM addresses and mapped businesses;
// coverage varies by region. No fabricated POI coordinates are used.
export const HYDERABAD={lat:17.385,lng:78.4867,bbox:[78.20,17.18,78.75,17.65]};
export const normalizePlace=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function inHyderabad(lat,lng){const [w,s,e,n]=HYDERABAD.bbox;return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=s&&lat<=n&&lng>=w&&lng<=e}
const categories=[
 [/^(?:medical (?:shops?|stores?)|chemist(?:s)?|pharmac(?:y|ies)|drugstores?)$/i,'Pharmacy',['amenity:pharmacy']],
 [/^(?:schools?)$/i,'School',['amenity:school']],
 [/^(?:colleges?|clgs?|universit(?:y|ies))$/i,'College / university',['amenity:college','amenity:university']],
 [/^(?:theat(?:er|re)s?|cinemas?|multiplex(?:es)?)$/i,'Cinema / theatre',['amenity:cinema','amenity:theatre']],
 [/^(?:malls?|shopping malls?|shopping cent(?:er|re)s?)$/i,'Shopping mall',['shop:mall']],
 [/^(?:restaurants?|restarents?|dining|food outlets?)$/i,'Restaurant',['amenity:restaurant','amenity:fast_food']],
 [/^(?:cafes?|coffee shops?)$/i,'Café',['amenity:cafe']],
 [/^(?:hostels?|pgs?|paying guests?)$/i,'Hostel / guest house',['tourism:hostel','tourism:guest_house']],
 [/^(?:lodges?|hotels?|guest houses?)$/i,'Hotel / lodge',['tourism:hotel','tourism:guest_house','tourism:motel']],
 [/^(?:companies|company|offices?|it parks?|business parks?)$/i,'Office / company',['office','landuse:commercial']],
 [/^(?:stores?|shops?|supermarkets?|grocery stores?)$/i,'Store / shop',['shop']],
 [/^(?:hospitals?|clinics?)$/i,'Hospital / clinic',['amenity:hospital','amenity:clinic','healthcare:clinic']],
 [/^(?:metro stations?|railway stations?)$/i,'Station',['railway:station','railway:halt']]
];
export function queryContext(query,{country='auto',metro='',local=false,gps=null,other=null,otherText=''}={}){
  const q=String(query||'').trim();
  const normalized=normalizePlace(q);
  const explicitHyderabad=/\b(hyderabad|secunderabad|hyderbad)\b/.test(normalized);
  const metroHyderabad=/\b(hyderabad|secunderabad|hyderbad)\b/.test(normalizePlace(metro));
  const indiaAllowed=country==='auto'||country==='IN';
  const knownAlias=/\b(kphb|k p h b|kukatpally housing board)\b/.test(normalized);
  const otherHyderabad=/\b(hyderabad|secunderabad|hyderbad|kphb|kukatpally)\b/.test(normalizePlace(otherText));
  // Use city centre, not raw GPS coordinates, for nearby autocomplete.
  const localBias=indiaAllowed&&(explicitHyderabad||metroHyderabad||knownAlias||otherHyderabad||inHyderabad(gps?.latitude,gps?.longitude)||inHyderabad(other?.lat,other?.lon)||normalizePlace(other?.city)==='hyderabad');
  let focus=localBias?{lat:HYDERABAD.lat,lng:HYDERABAD.lng}:null;
  if(!focus&&country==='auto'&&Number.isFinite(other?.lat)&&Number.isFinite(other?.lon)){
    focus={lat:Math.round(other.lat*10)/10,lng:Math.round(other.lon*10)/10};
  }
  const restrict=indiaAllowed&&(explicitHyderabad||(local&&metroHyderabad));
  const withoutCity=normalized.replace(/\b(hyderabad|hyderbad)\b/g,' ').replace(/\s+/g,' ').trim();
  let category=null,area='';
  // e.g. medical shops in Kukatpally; "malls Hyderabad"; "schools near JNTU".
  const parts=withoutCity.split(/\s+(?:in|near|around|at)\s+/);
  const type=(parts[0]||'').replace(/\s+(?:in|near|around|at)$/,'').trim();
  let found=categories.find(([regex])=>regex.test(type));
  if(found){category={label:found[1],tags:found[2]};area=parts.slice(1).join(' ').trim();}
  else{
    const words=type.split(' ');
    for(let n=Math.min(3,words.length-1);n>=1;n--){
      found=categories.find(([regex])=>regex.test(words.slice(0,n).join(' ')));
      if(found){category={label:found[1],tags:found[2]};area=words.slice(n).join(' ');break;}
    }
  }
  // A city-only search remains a regular named-place lookup.
  let term=restrict&&withoutCity?withoutCity:q;
  // Fix common search aliases without claiming new locations.
  term=term.replace(/\bjntu\s+h\b/gi,'JNTU').replace(/\bhyderbad\b/gi,'Hyderabad');
  const effectiveCountry=restrict&&country==='auto'?'IN':country;
  return {query:q,term,focus,restrict,country:effectiveCountry,category,area,city:localBias?'Hyderabad':'',local,knownAlias:indiaAllowed&&knownAlias};
}
export function photonRequest(ctx,base='https://photon.komoot.io'){
  const params=new URLSearchParams({q:ctx.term,limit:'14',lang:'en'});
  if(ctx.country!=='auto')params.set('countrycode',ctx.country);
  if(ctx.focus){params.set('lat',String(ctx.focus.lat));params.set('lon',String(ctx.focus.lng));params.set('location_bias_scale','0.25')}
  if(ctx.restrict)params.set('bbox',HYDERABAD.bbox.join(','));
  if(ctx.category&&(ctx.city||ctx.area)){
    params.set('q',ctx.area||ctx.city);
    for(const tag of ctx.category.tags)params.append('osm_tag',tag);
    if(ctx.city&&!ctx.area)params.set('bbox',HYDERABAD.bbox.join(','));
  }
  return base.replace(/\/$/,'')+'/api/?'+params.toString();
}
const displayKinds={pharmacy:'Pharmacy',school:'School',college:'College',university:'University',cinema:'Cinema',theatre:'Theatre',mall:'Shopping mall',restaurant:'Restaurant',fast_food:'Fast food',cafe:'Café',hostel:'Hostel',guest_house:'Guest house',hotel:'Hotel',motel:'Motel',hospital:'Hospital',clinic:'Clinic',supermarket:'Supermarket',convenience:'Convenience store',station:'Station',suburb:'Neighborhood',neighbourhood:'Neighborhood',office:'Office',commercial:'Commercial area'};
export function photonPlace(f){
  const p=f?.properties||{},c=f?.geometry?.coordinates;
  if(!Array.isArray(c)||c.length<2||!c.slice(0,2).every(Number.isFinite)||Math.abs(c[0])>180||Math.abs(c[1])>90)return null;
  const country=String(p.countrycode||'').toUpperCase();
  const city=country==='IN'&&inHyderabad(c[1],c[0])?'Hyderabad':p.city||p.locality||p.district||p.county||'';
  const title=p.name||[p.housenumber,p.street].filter(Boolean).join(' ')||p.locality||p.district;
  if(!title)return null;
  const address=[p.housenumber&&p.name?[p.housenumber,p.street].filter(Boolean).join(' '):p.street,p.district,p.locality,city,p.state,p.country].filter(Boolean).filter((v,i,a)=>normalizePlace(v)!==normalizePlace(title)&&a.findIndex(x=>normalizePlace(x)===normalizePlace(v))===i).join(', ');
  const kind=displayKinds[p.osm_value]||(p.osm_key==='shop'?'Shop':p.osm_key==='office'?'Office / company':String(p.osm_value||p.type||'Place').replace(/_/g,' '));
  return {label:[title,address].filter(Boolean).join(', '),title,address,city,country,kind,lat:c[1],lon:c[0],source:'OpenStreetMap',id:p.osm_id?String(p.osm_type||'')+p.osm_id:null};
}
const alias=s=>normalizePlace(s).replace(/\bk p h b\b/g,'kphb').replace(/\bkukatpally housing board\b/g,'kphb').replace(/\bmedical (shops?|stores?)\b/g,'pharmacy').replace(/\bathmakur\b/g,'atmakur').replace(/\bsecanderabad\b/g,'secunderabad').replace(/\bhyderbad\b/g,'hyderabad');
export function matchSeeds(query,country,places){
  const term=alias(query),words=term.split(' ').filter(w=>w.length>=2);
  if(!words.length)return [];
  const ctx=queryContext(query,{country});
  const score=p=>{
    const title=alias(p.title||p.label.split(',')[0]),aliases=(p.aliases||[]).map(alias);
    if(title===term)return 120;
    if(aliases.includes(term))return 115;
    if(title.startsWith(term))return 90;
    if(aliases.some(a=>a.startsWith(term)))return 80;
    return 0;
  };
  return places.filter(p=>{
    if(country!=='auto'&&country!==p.country)return false;
    const hay=alias([p.label,p.kind,...(p.aliases||[])].join(' '));
    if(ctx.category){
      const type=normalizePlace(p.kind);
      const kinds={'Pharmacy':/pharm/,'School':/school/,'College / university':/college|university/,'Cinema / theatre':/cinema|theatre/,'Shopping mall':/mall/,'Restaurant':/restaurant|fast food/,'Café':/café|cafe/,'Hostel / guest house':/hostel|guest house/,'Hotel / lodge':/hotel|lodge|guest house|motel/,'Office / company':/office|company|commercial/,'Store / shop':/shop|store|supermarket/,'Hospital / clinic':/hospital|clinic/,'Station':/station/};
      return kinds[ctx.category.label]?.test(type)&&(!ctx.city||p.city===ctx.city)&&(!ctx.area||hay.includes(alias(ctx.area)));
    }
    return words.every(w=>hay.includes(w));
  }).sort((a,b)=>score(b)-score(a)||Number(Number.isFinite(b.lat))-Number(Number.isFinite(a.lat))).slice(0,12).map(p=>({...p,title:p.title||p.label.split(',')[0],address:p.address||p.label.split(',').slice(1).join(',').trim(),source:p.source||'Saved place'}));
}
export function mergePlaces(remote,seeds,ctx){
  const seen=new Set(),out=[];
  // Prefer live coordinates and preserve distinct branches at different locations.
  for(const p of [...remote,...seeds]){
    if(!p||!p.label||(ctx.country!=='auto'&&p.country&&p.country!==ctx.country))continue;
    if(ctx.restrict&&Number.isFinite(p.lat)&&!inHyderabad(p.lat,p.lon))continue;
    const key=p.id?'id:'+p.id:normalizePlace(p.label);
    const repeated=seen.has(key)||out.some(x=>normalizePlace(x.label)===normalizePlace(p.label)||
      (normalizePlace(x.title||x.label.split(',')[0])===normalizePlace(p.title||p.label.split(',')[0])&&x.city===p.city&&
      ((!Number.isFinite(p.lat)||!Number.isFinite(x.lat))||Math.abs(x.lat-p.lat)<.001&&Math.abs(x.lon-p.lon)<.001)));
    if(repeated)continue;seen.add(key);out.push(p);
  }
  const term=normalizePlace(ctx.term).replace(/\b(hyderabad|hyderbad)\b/g,' ').replace(/\s+/g,' ').trim();
  const score=p=>{
    const title=normalizePlace(p.title||p.label.split(',')[0]);
    const aliases=(p.aliases||[]).map(normalizePlace);
    if(!term||ctx.category)return 0;
    if(aliases.includes(term))return 110;
    if(title===term)return 100;
    if(title.startsWith(term+' '))return 80;
    if(title.includes(term))return 60;
    if(term.split(' ').every(w=>title.includes(w)))return 40;
    return 0;
  };
  return out.sort((a,b)=>score(b)-score(a)).slice(0,12);
}

// Bounded OpenStreetMap named-place lookup for occasional preview searches when
// geocoding is unavailable. User input is normalized before entering query syntax.
export function overpassRequest(ctx,base='https://overpass-api.de/api/interpreter'){
  if(ctx.city!=='Hyderabad')return null;
  const [w,s,e,n]=HYDERABAD.bbox;
  const box='('+[s,w,n,e].join(',')+')';
  const clean=normalizePlace(ctx.term).replace(/\b(hyderabad|hyderbad)\b/g,' ').replace(/\s+/g,' ').trim();
  if(!ctx.category&&clean.length<3)return null;
  let selectors=[];
  if(ctx.category){
    selectors=ctx.category.tags.map(tag=>{const [key,value]=tag.split(':');return 'nwr["'+key+'"'+(value?'="'+value+'"':'')+']["name"]'+(ctx.area?'(around.focus:3500)':'')+box+';'});
  }else{
    // Match each typed word in a name; punctuation is stripped, no injected QL.
    const words=clean.split(' ').filter(w=>w.length>=2).slice(0,5);
    if(!words.length)return null;
    const clauses=words.map(w=>'["name"~"'+w+'",i]').join('');
    selectors=['nwr'+clauses+box+';'];
  }
  const area=normalizePlace(ctx.area);
  const focus=ctx.category&&area?'nwr["place"~"suburb|quarter|neighbourhood|locality|town|village"]["name"~"^'+area+'$",i]'+box+'->.focus;':'';
  const data='[out:json][timeout:8];'+focus+'('+selectors.join('')+');out center 35;';
  return base+'?'+new URLSearchParams({data});
}
export function overpassPlace(element){
  const t=element?.tags||{};
  if(!t.name)return null;
  const lat=element.lat??element.center?.lat,lon=element.lon??element.center?.lon;
  if(!inHyderabad(lat,lon))return null;
  const key=['amenity','shop','tourism','office','railway','leisure','place','healthcare','building','landuse'].find(k=>t[k]);
  const p=photonPlace({properties:{name:t.name,osm_key:key,osm_value:t[key],osm_type:element.type,osm_id:element.id,
    street:t['addr:street'],housenumber:t['addr:housenumber'],district:t['addr:suburb']||t['addr:neighbourhood'],locality:t['addr:locality'],city:'Hyderabad',state:'Telangana',country:'India',countrycode:'IN'},geometry:{coordinates:[lon,lat]}});
  return p?{...p,source:'OpenStreetMap map data'}:null;
}
