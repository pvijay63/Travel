import {config} from './config.js';
import {authClient,ready} from './auth.js';
const el=id=>document.getElementById(id);
const preview=new URLSearchParams(location.search).get('preview');
let client;
el('exit').onclick=async()=>{if(client){const {error}=await client.auth.signOut();if(error){el('status').textContent=error.message;return}}sessionStorage.removeItem('tripScope');sessionStorage.removeItem('travelPreview');location.replace('/')};
if(config.review&&(preview==='1'||preview==='admin')){
 sessionStorage.setItem('travelPreview','1');sessionStorage.setItem('tripScope','preview');
 const admin=preview==='admin';
 el('kind').textContent='Interactive preview';el('welcome').textContent=admin?'Admin dashboard':'Traveler dashboard';
 el('status').textContent=admin?'Live counts appear here after an authorized admin signs in.':'Try the trip planner with sample fares.';
 el('metrics').hidden=!admin;el('journey').hidden=false;el('switchPreview').hidden=false;
 if(admin){el('switchPreview').href='/dashboard.html?preview=1';el('switchPreview').textContent='View traveler dashboard preview'}
}else if(!ready){location.replace('/')}else{
 try{
 client=await authClient();
 const {data,error}=await client.auth.getUser();
 if(error||!data.user){location.replace('/')}else{
 const u=data.user;sessionStorage.removeItem('travelPreview');sessionStorage.setItem('tripScope',u.id);
 const roleResult=await client.rpc('transport_is_admin');
 const admin=!roleResult.error&&roleResult.data===true;
 el('kind').textContent=admin?'Admin dashboard':'Traveler dashboard';
 el('welcome').textContent='Welcome, '+(u.user_metadata?.name||u.user_metadata?.full_name||'traveler');
 el('displayName').value=u.user_metadata?.name||u.user_metadata?.full_name||'';
 el('identity').value=u.email||u.phone;el('profile').hidden=false;el('journey').hidden=false;el('exit').textContent='Log out';
 el('edit').onsubmit=async e=>{e.preventDefault();const name=el('displayName').value.trim();if(!name)return;const {error}=await client.auth.updateUser({data:{name}});el('status').textContent=error?error.message:'Profile saved.';if(!error)el('welcome').textContent='Welcome, '+name};
 async function refresh(){if(document.hidden)return;const pulse=await client.rpc('touch_transport_activity');if(pulse.error){el('status').textContent='Activity reporting is unavailable.';return}
 if(admin){el('metrics').hidden=false;const {data,error}=await client.rpc('transport_admin_counts');if(error){el('status').textContent='Unable to load admin counts.';return}for(const k of ['registered','active','monthly'])el(k).textContent=data[k]}}
 await refresh();setInterval(refresh,60000);
 }
 }catch{el('status').textContent='Unable to load your account. Return to login and try again.'}
}
