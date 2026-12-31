import {config} from './config.js';
export const ready = Boolean(config.url && config.key);
let client;
export async function authClient() {
  if (!ready) throw new Error('Account registration is awaiting the Supabase connection.');
  if (!client) {
    const {createClient} = await import('https://esm.sh/@supabase/supabase-js@2.49.8');
    client = createClient(config.url, config.key);
  }
  return client;
}
export function identifier(value) {
  const text = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return {email:text};
  let phone = text.replace(/[\s()-]/g,'');
  if (/^[6-9]\d{9}$/.test(phone)) phone = '+91'+phone;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Enter an email or a mobile number with its country code.');
  if (!config.phone) throw new Error('Mobile sign-in is awaiting the SMS provider connection.');
  return {phone};
}
