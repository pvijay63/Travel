import {config} from './config.js';
import {authClient} from './auth.js';
const reviewAccess=config.review&&sessionStorage.getItem('travelPreview')==='1';
if(reviewAccess){document.querySelector('a[href="/dashboard.html"]').href='/dashboard.html?preview=1';}
else {
  try {
    const client=await authClient();
    const {data,error}=await client.auth.getUser();
    if(error||!data.user)throw new Error('Authentication required');
    sessionStorage.setItem('tripScope',data.user.id);
    async function pulse(){if(!document.hidden)await client.rpc('touch_transport_activity')}
    pulse();setInterval(pulse,60000);
  }catch{location.replace('/')}
}
