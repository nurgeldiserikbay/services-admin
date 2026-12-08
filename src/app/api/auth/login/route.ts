import {NextRequest,NextResponse} from 'next/server';
import {
 ADMIN_LOGIN_COOKIE,ADMIN_LOGIN_EMAIL,openAdminLoginState,sealAdminLoginState,
 startAdminEmailOtp,trustedAdminNetworkProof,verifyAdminEmailOtp,
} from '@/lib/admin-login.server';
import {adminMfaCookieDirective,prepareAdminMfaCookie} from '@/lib/admin-mfa-session.server';
import {openAdminSession} from '@/lib/admin-session.server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;

const HEADERS={
 'Cache-Control':'private, no-store, max-age=0',
 'Pragma':'no-cache',
 'X-Robots-Tag':'noindex, nofollow, noarchive',
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'Vary':'Cookie, Origin, Sec-Fetch-Site',
} as const;
const STATE_TTL=5*60*1000;
const COOKIE={httpOnly:true,secure:true,sameSite:'strict',path:'/'} as const;

function reply(status:number,body:Record<string,string>){
 return NextResponse.json(body,{status,headers:HEADERS});
}
const notFound=()=>reply(404,{code:'NOT_FOUND'});
const restart=()=>{
 const response=reply(409,{code:'LOGIN_RESTART'});
 response.cookies.set(ADMIN_LOGIN_COOKIE,'',{...COOKIE,maxAge:0});
 return response;
};

/**
 * One endpoint, three steps (email -> email code -> authenticator code).
 * Pre-authentication, so it is guarded by exact same-origin JSON requests and
 * SameSite=Strict cookies. Every secret stays in encrypted HttpOnly cookies;
 * the browser only ever learns which step comes next.
 */
export async function POST(request:NextRequest):Promise<NextResponse>{
 if(process.env.SERVICES_ADMIN_ENABLE_MODERATION_BFF!=='enabled'||
    process.env.SERVICES_ADMIN_ENABLE_LOGIN!=='enabled')return notFound();
 const origin=request.headers.get('origin');
 const site=request.headers.get('sec-fetch-site');
 if(!origin||origin!==request.nextUrl.origin||
    (site!==null&&site!=='same-origin')||request.nextUrl.search||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))
  return notFound();
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||Number(length)>512))return reply(400,{code:'INVALID'});
 let body:Record<string,unknown>;
 try{
  const text=await request.text();
  if(text.length>512)return reply(400,{code:'INVALID'});
  const parsed:unknown=JSON.parse(text);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return reply(400,{code:'INVALID'});
  body=parsed as Record<string,unknown>;
 }catch{return reply(400,{code:'INVALID'});}
 const keys=Object.keys(body).sort().join(',');
 const now=Date.now();

 if(body.step==='email'&&keys==='email,locale,step'){
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const locale=body.locale==='kk'?'kk':'ru';
  if(!ADMIN_LOGIN_EMAIL.test(email)||email.length>254)return reply(400,{code:'INVALID_EMAIL'});
  const proof=trustedAdminNetworkProof(request.headers.get('x-services-network-proof'),now);
  if(!proof)return reply(503,{code:'UNAVAILABLE'});
  const challengeId=await startAdminEmailOtp(email,proof,locale);
  if(!challengeId)return reply(503,{code:'UNAVAILABLE'});
  const response=reply(200,{next:'code'});
  response.cookies.set(ADMIN_LOGIN_COOKIE,
   sealAdminLoginState({step:'code',challengeId,expiresAt:now+STATE_TTL},now),{...COOKIE,maxAge:300});
  return response;
 }

 const state=openAdminLoginState(request.cookies.get(ADMIN_LOGIN_COOKIE)?.value,now);
 if(body.step==='code'&&keys==='code,step'){
  if(state?.step!=='code')return restart();
  if(typeof body.code!=='string'||!/^[0-9]{6}$/.test(body.code))return reply(400,{code:'INVALID_CODE'});
  const accountToken=await verifyAdminEmailOtp(state.challengeId,body.code);
  // A wrong code keeps the challenge; the backend counts and limits attempts.
  if(!accountToken)return reply(401,{code:'WRONG_CODE'});
  const response=reply(200,{next:'totp'});
  response.cookies.set(ADMIN_LOGIN_COOKIE,
   sealAdminLoginState({step:'totp',accountToken,expiresAt:now+STATE_TTL},now),{...COOKIE,maxAge:300});
  return response;
 }

 if(body.step==='totp'&&keys==='code,step'){
  if(state?.step!=='totp')return restart();
  if(typeof body.code!=='string'||!/^[0-9]{6}$/.test(body.code))return reply(400,{code:'INVALID_CODE'});
  const prepared=await prepareAdminMfaCookie(state.accountToken,body.code);
  const directive=prepared?adminMfaCookieDirective(prepared):null;
  // Not staff, authenticator not activated, wrong or reused code, or locked:
  // all look the same to the browser.
  if(!directive||!openAdminSession(directive.value))return reply(401,{code:'WRONG_CODE'});
  const response=reply(200,{next:'/moderation'});
  response.cookies.set(directive.name,directive.value,directive.options);
  response.cookies.set(ADMIN_LOGIN_COOKIE,'',{...COOKIE,maxAge:0});
  return response;
 }
 return reply(400,{code:'INVALID'});
}
