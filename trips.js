import {authClient} from './auth.js';
export async function loadTrips(){
  const c=await authClient();
  const {data,error}=await c.from('transport_saved_trips').select('origin,destination').order('created_at',{ascending:false});
  if(error)throw error;
  return data.map(t=>[t.origin,t.destination]);
}
export async function saveTrip(origin,destination){
  const c=await authClient();
  const {error}=await c.from('transport_saved_trips').insert({origin,destination});
  if(error&&error.code!=='23505')throw error;
}
export async function removeTrip(origin,destination){
  const c=await authClient();
  const {error}=await c.from('transport_saved_trips').delete().eq('origin',origin).eq('destination',destination);
  if(error)throw error;
}
