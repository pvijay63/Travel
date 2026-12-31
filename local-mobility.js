// Offline place suggestions for the most-used city stops. Coordinates are approximate
// station/neighborhood reference points, not entrances or live device locations.
export const hyderabadPlaces = [
  {label:'Jawaharlal Nehru Technological University Hyderabad, Kukatpally, Hyderabad, Telangana, India',aliases:['JNTU','JNTUH','JNTU Kukatpally'],lat:17.49665,lon:78.39252,kind:'University'},
  {label:'JNTU College Metro Station, Kukatpally, Hyderabad, Telangana, India',aliases:['JNTU Metro','JNTUH Metro'],lat:17.498653,lon:78.388793,kind:'Metro station'},
  {label:'Uppal Metro Station, Hyderabad, Telangana, India',lat:17.40016,lon:78.56018,kind:'Metro station'},
  {label:'Uppal, Hyderabad, Telangana, India',lat:17.40181,lon:78.56019,kind:'Neighborhood'},
  {label:'Nagole Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Habsiguda Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Ameerpet Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'HITEC City Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Raidurg Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Secunderabad Railway Station, Hyderabad, Telangana, India',kind:'Railway station'},
  {label:'LB Nagar Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Miyapur Metro Station, Hyderabad, Telangana, India',kind:'Metro station'},
  {label:'Kukatpally, Hyderabad, Telangana, India',kind:'Neighborhood'},
  {label:'Gachibowli, Hyderabad, Telangana, India',kind:'Neighborhood'},
  {label:'Dilsukhnagar, Hyderabad, Telangana, India',kind:'Neighborhood'},
  {label:'Charminar, Hyderabad, Telangana, India',kind:'Landmark'},
  {label:'Rajiv Gandhi International Airport, Hyderabad, Telangana, India',kind:'Airport'}
].map(p=>({...p,city:'Hyderabad',country:'IN'}));
export function kmBetween(a,b){
  if(!a||!b||![a.lat,a.lon,b.lat,b.lon].every(Number.isFinite))return null;
  const rad=n=>n*Math.PI/180;
  const h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function estimatedRoadKm(a,b){
  const km=kmBetween(a,b);
  return km===null?null:Math.max(1,Math.round(km*1.3*10)/10);
}
// Planning assumptions only. These are NOT provider tariffs or fetched quotes.
// They exclude surge, tolls, booking charges and waiting time.
const budgets={Bike:[20,35,7,12],Auto:[30,50,12,20],Car:[45,80,16,26]};
export function planningRange(mode,km){
  if(!budgets[mode]||!Number.isFinite(km)||km<=0)return null;
  const [lo,hi,rateLo,rateHi]=budgets[mode];
  return [Math.ceil((lo+km*rateLo)/5)*5,Math.ceil((hi+km*rateHi)/5)*5];
}
export const indiaProviders=[
  {id:'rapido-bike',provider:'Rapido',mode:'Bike',url:'https://rapido.bike/'},
  {id:'uber-bike',provider:'Uber Moto',mode:'Bike',url:'https://www.uber.com/in/en/ride/'},
  {id:'ola-bike',provider:'Ola Bike',mode:'Bike',url:'https://www.olacabs.com/'},
  {id:'rapido-auto',provider:'Rapido',mode:'Auto',url:'https://rapido.bike/'},
  {id:'uber-auto',provider:'Uber Auto',mode:'Auto',url:'https://www.uber.com/in/en/ride/'},
  {id:'ola-auto',provider:'Ola Auto',mode:'Auto',url:'https://www.olacabs.com/'},
  {id:'rapido-car',provider:'Rapido Cab',mode:'Car',url:'https://rapido.bike/'},
  {id:'uber-car',provider:'Uber',mode:'Car',url:'https://www.uber.com/in/en/ride/'},
  {id:'ola-car',provider:'Ola',mode:'Car',url:'https://www.olacabs.com/'},
  {id:'hopr',provider:'Hopr',mode:'Shared van',url:'https://hopr.mobi/',shared:true},
  {id:'blabla',provider:'BlaBlaCar',mode:'Shared van',url:'https://www.blablacar.in/',shared:true}
];
export function sortQuotes(providers,quotes){
  const has=p=>Object.hasOwn(quotes,p.id)&&Number.isFinite(quotes[p.id])&&quotes[p.id]>0;
  return [...providers].sort((a,b)=>(has(a)?quotes[a.id]:Infinity)-(has(b)?quotes[b.id]:Infinity)||0);
}
