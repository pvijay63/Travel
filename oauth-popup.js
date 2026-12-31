import {config} from './config.js';
const status=document.getElementById('status');
const closeButton=document.getElementById('close');
closeButton.onclick=()=>window.close();
try{
  if(!config.url||!config.key||!config.google)throw new Error('Google sign-in is awaiting provider configuration.');
  const params=new URLSearchParams(location.search);
  const hash=new URLSearchParams(location.hash.slice(1));
  if(params.has('error')||hash.has('error'))throw new Error('Google sign-in was cancelled or could not be completed.');
  const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2.49.8');
  const client=createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true}});
  if(params.get('start')==='1'){
    const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{
      redirectTo:location.origin+'/oauth-popup.html',
      queryParams:{prompt:'select_account'}
    }});
    if(error)throw error;
    if(!data.url)throw new Error('Google did not provide an authorization URL.');
  }else{
    const {data,error}=await client.auth.getUser();
    if(error||!data.user)throw new Error('Google sign-in could not be verified. Close this window and try again.');
    status.textContent='Signed in successfully. Returning to Smart Transportation…';
    // The parent observes the shared authenticated Supabase session and validates the account.
    // If the browser has severed the opener, the popup can serve as the signed-in dashboard.
    setTimeout(()=>{
      if(window.opener)window.close();
      else location.replace('/dashboard.html');
    },500);
  }
}catch(error){
  status.textContent=error.message||'Google sign-in could not be completed.';
  closeButton.hidden=false;
}
