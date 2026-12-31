import {ready,authClient,identifier} from './auth.js';
import {config} from './config.js';
const el=id=>document.getElementById(id);
let signup=false, pendingPhone='';
function mode(isSignup) {
  signup=isSignup;
  el('nameField').hidden=!signup;el('name').required=signup;
  el('heading').textContent=signup?'Create your account':'Welcome back';
  el('submit').textContent=signup?'Create account':'Log in';
  el('login').setAttribute('aria-pressed',String(!signup));el('signup').setAttribute('aria-pressed',String(signup));
  el('password').autocomplete=signup?'new-password':'current-password';
  el('password').minLength=signup?8:1;
  el('verify').hidden=true;el('account').hidden=false;
  el('status').textContent=ready?'':'Account service is awaiting configuration.';
  el('submit').disabled=!ready;
  for(const id of ['identifier','name','password'])el(id).disabled=!ready;
}
function proceed(){sessionStorage.removeItem('travelPreview');location.replace('/dashboard.html')}
el('login').onclick=()=>mode(false);
el('signup').onclick=()=>mode(true);
el('google').disabled=!config.review&&(!ready||!config.google);
el('google').title=config.google?'':'Google sign-in requires provider setup';
let googlePopup=null, googleSubscription=null, googleTimeout=null;
function stopGoogleWatch(){
  googleSubscription?.unsubscribe();googleSubscription=null;
  clearTimeout(googleTimeout);googleTimeout=null;
  el('google').disabled=!config.review&&(!ready||!config.google);
}
el('google').onclick=async()=>{
  if(config.review&&!config.google){el('googleReviewDialog').showModal();return}
  if(!ready||!config.google)return;
  stopGoogleWatch();
  const width=520,height=650;
  const left=Math.max(0,screenX+(outerWidth-width)/2);
  const top=Math.max(0,screenY+(outerHeight-height)/2);
  googlePopup=window.open('/oauth-popup.html?start=1','transportGoogleAuth','popup,width='+width+',height='+height+',left='+left+',top='+top);
  if(!googlePopup){el('status').textContent='Allow popups for this site to open the Google account chooser.';return}
  el('status').textContent='Choose your Google account in the sign-in window.';
  try{
    const c=await authClient();
    let checking=false;
    async function finish(){
      if(checking)return;checking=true;
      try{
        const {data,error}=await c.auth.getUser();
        if(!error&&data.user){stopGoogleWatch();try{googlePopup?.close()}catch{}proceed()}
      }finally{checking=false}
    }
    const {data}=c.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_IN'&&session)setTimeout(finish,0);
    });
    googleSubscription=data.subscription;
    googleTimeout=setTimeout(()=>{stopGoogleWatch();el('status').textContent='Google sign-in did not finish. You can try again.'},300000);
    // A shared Supabase session is validated by getUser; no tokens are sent through postMessage.
    await finish();
  }catch{
    stopGoogleWatch();try{googlePopup?.close()}catch{}
    el('status').textContent='Unable to start Google sign-in. Please try again.';
  }
};
el('closeGoogleReview').onclick=()=>el('googleReviewDialog').close();
el('account').onsubmit=async e=>{
 e.preventDefault();el('submit').disabled=true;
 try{
 const who=identifier(el('identifier').value),password=el('password').value,c=await authClient();
 const name=el('name').value.trim();
 if(signup&&!name)throw new Error('Enter your name.');
 const result=signup?await c.auth.signUp({...who,password,options:{data:{name},emailRedirectTo:location.origin+'/dashboard.html'}}):await c.auth.signInWithPassword({...who,password});
 if(result.error)throw result.error;
 el('password').value='';
 if(result.data.session){proceed();return}
 if(who.phone){pendingPhone=who.phone;el('account').hidden=true;el('verify').hidden=false;el('status').textContent='Enter the code sent to your mobile number.'}
 else el('status').textContent='Check your email for a confirmation link, then log in.';
 }catch(error){el('status').textContent=error.message}finally{el('submit').disabled=!ready}
};
el('verify').onsubmit=async e=>{e.preventDefault();try{const c=await authClient();const {error}=await c.auth.verifyOtp({phone:pendingPhone,token:el('otp').value.trim(),type:'sms'});if(error)throw error;proceed()}catch(error){el('status').textContent=error.message}};
el("previewLink").hidden=!config.review;
mode(false);
if(ready){try{const c=await authClient();const {data}=await c.auth.getUser();if(data.user)proceed()}catch{el('status').textContent='Account service unavailable. Try again shortly.'}}
