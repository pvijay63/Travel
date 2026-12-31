// Device-provided coordinates stay in memory and are requested only on user action.
export function locationBlockReason(context=globalThis){
  if(context.isSecureContext===false)return 'GPS requires a secure HTTPS page or localhost. Open the HTTPS preview directly in your browser.';
  const policy=context.document?.permissionsPolicy||context.document?.featurePolicy;
  if(policy?.allowsFeature&& !policy.allowsFeature('geolocation'))return 'This embedded preview blocks GPS. Open the HTTPS preview in a separate browser tab.';
  return '';
}
export function readDeviceLocation(geolocation=globalThis.navigator?.geolocation,context=globalThis){
  const blocked=locationBlockReason(context);
  if(blocked)return Promise.reject(new Error(blocked));
  if(!geolocation)return Promise.reject(new Error('Location is unavailable in this browser. Enter a pickup address instead.'));
  return new Promise((resolve,reject)=>{
    geolocation.getCurrentPosition(position=>{
      const {latitude,longitude,accuracy}=position.coords;
      if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||!Number.isFinite(accuracy)||accuracy<0){
        reject(new Error('The device returned an invalid location. Try again.'));return;
      }
      resolve({latitude,longitude,accuracy,timestamp:position.timestamp});
    },error=>{
      const messages={
        1:context.window&&context.window.top!==context.window.self?'GPS may be blocked by the embedded preview. Open the HTTPS preview in a separate tab and allow Location.':'Location access was denied. Click the site settings icon beside the address bar, allow Location, check device location settings, then retry. You can also enter an address.',
        2:'Your device could not determine its location. Enable location services and try again.',
        3:'Location request timed out. Move to an area with better signal and refresh.'
      };
      reject(new Error(messages[error.code]||'Location could not be retrieved. Enter a pickup address instead.'));
    },{enableHighAccuracy:true,timeout:20000,maximumAge:0});
  });
}
export function locationAccuracyText(location){
  if(!location)return '';
  const radius=location.accuracy>=1000?(location.accuracy/1000).toFixed(1)+' km':Math.max(1,Math.round(location.accuracy))+' m';
  return (location.sample?'Sample pickup (not your GPS)':'Current device location')+' · Approx. ±'+radius+' accuracy'+(location.accuracy>100?' · Low precision; refresh or enter a precise pickup address.':'');
}
export function coordinateEndpoint(place){
  if(!place||!Number.isFinite(place.lat)||!Number.isFinite(place.lon)||Math.abs(place.lat)>90||Math.abs(place.lon)>180)return null;
  return {lat:place.lat,lng:place.lon};
}
export function endpointText(endpoint){
  return typeof endpoint==='string'?endpoint:endpoint&&Number.isFinite(endpoint.lat)&&Number.isFinite(endpoint.lng)?endpoint.lat+','+endpoint.lng:'';
}

export function sampleDeviceLocation(){return {latitude:17.3850,longitude:78.4867,accuracy:25,timestamp:Date.now(),sample:true};}
