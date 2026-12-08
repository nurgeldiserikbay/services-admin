import 'server-only';
import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {adminBackendOrigin} from './admin-backend.server';

/**
 * Admin sign-in, server side only:
 *  1. email  -> backend sends a one-time code to that address
 *  2. code   -> backend verifies it and returns a fresh account session
 *  3. TOTP   -> backend exchanges account session + authenticator code
 *               for a 15-minute admin session (see admin-mfa-session.server)
 * Between steps the challenge id / account session live only inside an
 * encrypted, HttpOnly, 5-minute __Host- cookie. Nothing reaches the browser.
 */
export const ADMIN_LOGIN_COOKIE='__Host-services-admin-login';
const AAD=Buffer.from('services-admin-login-state:v1','utf8');
const MAX_TTL=5*60*1000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN=/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const KEY=/^[A-Za-z0-9+/]{43}=$/;
export const ADMIN_LOGIN_EMAIL=/^[^\s@\x00-\x1f\x7f]{1,64}@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]{2,}$/;

export type AdminLoginState=
 |Readonly<{step:'code';challengeId:string;expiresAt:number}>
 |Readonly<{step:'totp';accountToken:string;expiresAt:number}>;

function secretKey(name:string):Buffer|null{
 const raw=process.env[name];
 if(typeof raw!=='string'||!KEY.test(raw))return null;
 const key=Buffer.from(raw,'base64');
 return key.length===32&&key.toString('base64')===raw?key:null;
}

/** Login state uses a key derived from the cookie key, never the key itself. */
function stateKey():Buffer|null{
 const key=secretKey('SERVICES_ADMIN_COOKIE_KEY');
 return key?createHmac('sha256',key).update('services-admin-login-state-key:v1').digest():null;
}

export function sealAdminLoginState(state:AdminLoginState,now=Date.now()):string{
 const key=stateKey();
 if(!key||!Number.isSafeInteger(state.expiresAt)||state.expiresAt<=now||state.expiresAt>now+MAX_TTL||
    (state.step==='code'?!UUID.test(state.challengeId):!TOKEN.test(state.accountToken)))
  throw new Error('admin_login_unavailable');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(AAD);
 const data=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),data.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
}

export function openAdminLoginState(cookie:unknown,now=Date.now()):AdminLoginState|null{
 const key=stateKey();
 if(!key||typeof cookie!=='string'||cookie.length>512)return null;
 const parts=cookie.split('.');
 if(parts.length!==4||parts[0]!=='v1'||!/^[A-Za-z0-9_-]{16}$/.test(parts[1])||
    !/^[A-Za-z0-9_-]{1,400}$/.test(parts[2])||!/^[A-Za-z0-9_-]{22}$/.test(parts[3]))return null;
 try{
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(parts[1],'base64url'));
  decipher.setAAD(AAD);decipher.setAuthTag(Buffer.from(parts[3],'base64url'));
  const value=JSON.parse(Buffer.concat([decipher.update(Buffer.from(parts[2],'base64url')),decipher.final()]).toString('utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value)||
     !Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now||value.expiresAt>now+MAX_TTL)return null;
  if(value.step==='code'&&Object.keys(value).length===3&&typeof value.challengeId==='string'&&UUID.test(value.challengeId))
   return {step:'code',challengeId:value.challengeId,expiresAt:value.expiresAt};
  if(value.step==='totp'&&Object.keys(value).length===3&&typeof value.accountToken==='string'&&TOKEN.test(value.accountToken))
   return {step:'totp',accountToken:value.accountToken,expiresAt:value.expiresAt};
  return null;
 }catch{return null;}
}

/**
 * The ingress strips any client-sent x-services-network-proof and signs the
 * real client network; re-check that signature before spending an OTP.
 */
export function trustedAdminNetworkProof(value:string|null,now=Date.now()):string|null{
 const key=secretKey('ACCOUNT_NETWORK_ATTESTATION_KEY');
 if(!key)return null;
 const match=/^v1\.([0-9a-f]{64})\.([0-9]{10,13})\.([0-9a-f]{64})$/.exec(value??'');
 if(!match||Math.abs(now-Number(match[2]))>30_000)return null;
 const expected=createHmac('sha256',key).update('services-otp-network:v1\n').update(match[1])
  .update('\n').update(match[2]).digest();
 return timingSafeEqual(expected,Buffer.from(match[3],'hex'))?value:null;
}

async function boundedJson(response:Response,max:number):Promise<unknown>{
 const cache=response.headers.get('cache-control')??'';
 const type=response.headers.get('content-type')??'';
 if(!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type)||!response.body){
  try{void response.body?.cancel().catch(()=>{});}catch{/* closed */}
  return null;
 }
 const text=await response.text();
 if(text.length>max)return null;
 return JSON.parse(text);
}

function loginBackend():{origin:string;key:string}|null{
 const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
 const key=process.env.ACCOUNT_LOGIN_BFF_KEY;
 if(!origin||typeof key!=='string'||!secretKey('ACCOUNT_LOGIN_BFF_KEY')||
    [process.env.ADMIN_MFA_BFF_KEY,process.env.SERVICES_ADMIN_COOKIE_KEY].includes(key))return null;
 return {origin,key};
}

/** Step 1. Returns the challenge id, or null when the code could not be sent. */
export async function startAdminEmailOtp(email:string,networkProof:string,locale:'ru'|'kk'):Promise<string|null>{
 const backend=loginBackend();
 if(!backend||!ADMIN_LOGIN_EMAIL.test(email)||email.length>254)return null;
 try{
  const response=await fetch(backend.origin+'/v1/auth/private/account/challenges',{
   method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10_000),
   headers:{'Content-Type':'application/json',Accept:'application/json',
    'X-Services-Account-Login-Key':backend.key,'X-Services-Network-Proof':networkProof},
   body:JSON.stringify({channel:'EMAIL',contact:email,purpose:'SIGN_IN',locale}),
  });
  if(response.status!==201){try{void response.body?.cancel().catch(()=>{});}catch{/* closed */}return null;}
  const body=await boundedJson(response,512) as Record<string,unknown>|null;
  if(!body||typeof body!=='object'||Object.keys(body).sort().join(',')!=='challenge_id,expires_in_seconds'||
     typeof body.challenge_id!=='string'||!UUID.test(body.challenge_id))return null;
  return body.challenge_id.toLowerCase();
 }catch{return null;}
}

/** Step 2. Returns a fresh account session token, or null for a wrong code. */
export async function verifyAdminEmailOtp(challengeId:string,code:string):Promise<string|null>{
 const backend=loginBackend();
 if(!backend||!UUID.test(challengeId)||!/^[0-9]{6}$/.test(code))return null;
 try{
  const response=await fetch(backend.origin+'/v1/auth/private/account/verify',{
   method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5_000),
   headers:{'Content-Type':'application/json',Accept:'application/json','X-Services-Account-Login-Key':backend.key},
   body:JSON.stringify({challenge_id:challengeId,channel:'EMAIL',code}),
  });
  if(response.status!==200){try{void response.body?.cancel().catch(()=>{});}catch{/* closed */}return null;}
  const body=await boundedJson(response,512) as Record<string,unknown>|null;
  if(!body||typeof body!=='object'||Object.keys(body).sort().join(',')!=='expires_in_seconds,session_token'||
     typeof body.session_token!=='string'||!TOKEN.test(body.session_token))return null;
  return body.session_token;
 }catch{return null;}
}
