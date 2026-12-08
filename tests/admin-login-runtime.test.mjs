import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync(new URL('../src/lib/admin-login.server.ts',import.meta.url),'utf8')
 .replace(/^import 'server-only';\s*/,'')
 .replace(/import \{adminBackendOrigin\} from '\.\/admin-backend\.server';/,
  "const adminBackendOrigin=(raw:unknown)=>typeof raw==='string'?raw:null;");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const login=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const now=1_800_000_000_000;
const challengeId='3f0c2b9e-1d2a-4c5b-8e7f-0a1b2c3d4e5f';
const accountToken='A'.repeat(42)+'E';

function withEnv(values,run){
 const saved={};
 for(const key of Object.keys(values)){saved[key]=process.env[key];process.env[key]=values[key];}
 return Promise.resolve().then(run).finally(()=>{
  for(const [key,value] of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value;
 });
}

test('login state is sealed, step-typed, short-lived and never readable in the cookie',()=>withEnv({SERVICES_ADMIN_COOKIE_KEY:randomBytes(32).toString('base64')},()=>{
 assert.match(login.ADMIN_LOGIN_COOKIE,/^__Host-/);
 const code=login.sealAdminLoginState({step:'code',challengeId,expiresAt:now+60_000},now);
 assert.ok(!code.includes(challengeId));
 assert.deepEqual(login.openAdminLoginState(code,now),{step:'code',challengeId,expiresAt:now+60_000});
 assert.equal(login.openAdminLoginState(code,now+60_000),null,'expired');
 const totp=login.sealAdminLoginState({step:'totp',accountToken,expiresAt:now+300_000},now);
 assert.ok(!totp.includes(accountToken));
 assert.equal(login.openAdminLoginState(totp,now).accountToken,accountToken);
 assert.equal(login.openAdminLoginState(totp.slice(0,-2)+'AA',now),null,'tampered');
 assert.throws(()=>login.sealAdminLoginState({step:'totp',accountToken,expiresAt:now+301_000},now));
 assert.throws(()=>login.sealAdminLoginState({step:'code',challengeId:'nope',expiresAt:now+1000},now));
}));

test('login state cannot be replayed as the admin session cookie key domain',()=>withEnv({SERVICES_ADMIN_COOKIE_KEY:randomBytes(32).toString('base64')},async()=>{
 const sessionSource=readFileSync(new URL('../src/lib/admin-session.server.ts',import.meta.url),'utf8').replace(/^import 'server-only';\s*/,'');
 const sessionJs=ts.transpileModule(sessionSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const session=await import('data:text/javascript;base64,'+Buffer.from(sessionJs).toString('base64'));
 const sealed=login.sealAdminLoginState({step:'totp',accountToken,expiresAt:Date.now()+60_000});
 assert.equal(session.openAdminSession(sealed),null);
 assert.equal(login.openAdminLoginState(session.sealAdminSession(accountToken,Date.now()+60_000)),null);
}));

test('only a fresh ingress-signed network proof is accepted',()=>{
 const key=randomBytes(32);
 const sign=(ts,k=key)=>{
  const digest='a'.repeat(64);
  return `v1.${digest}.${ts}.`+createHmac('sha256',k).update('services-otp-network:v1\n'+digest+'\n'+ts).digest('hex');
 };
 return withEnv({ACCOUNT_NETWORK_ATTESTATION_KEY:key.toString('base64')},()=>{
  assert.equal(login.trustedAdminNetworkProof(sign(now),now),sign(now));
  assert.equal(login.trustedAdminNetworkProof(sign(now-31_000),now),null);
  assert.equal(login.trustedAdminNetworkProof(sign(now,randomBytes(32)),now),null);
  assert.equal(login.trustedAdminNetworkProof(null,now),null);
 });
});

test('email code start and verify send exact private requests and return nothing on failure',async()=>{
 const calls=[];
 const originalFetch=globalThis.fetch;
 const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'private, no-store'}});
 let next=[];
 globalThis.fetch=async(url,init)=>{calls.push({url,init});return next.shift();};
 try{
  await withEnv({SERVICES_BACKEND_INTERNAL_ORIGIN:'https://api.internal',ACCOUNT_LOGIN_BFF_KEY:randomBytes(32).toString('base64'),
   ADMIN_MFA_BFF_KEY:randomBytes(32).toString('base64'),SERVICES_ADMIN_COOKIE_KEY:randomBytes(32).toString('base64')},async()=>{
   next=[json(201,{challenge_id:challengeId.toUpperCase(),expires_in_seconds:300})];
   assert.equal(await login.startAdminEmailOtp('staff@example.kz','proof','ru'),challengeId);
   assert.equal(calls[0].url,'https://api.internal/v1/auth/private/account/challenges');
   assert.deepEqual(JSON.parse(calls[0].init.body),{channel:'EMAIL',contact:'staff@example.kz',purpose:'SIGN_IN',locale:'ru'});
   assert.equal(calls[0].init.headers['X-Services-Network-Proof'],'proof');
   next=[json(503,{})];
   assert.equal(await login.startAdminEmailOtp('staff@example.kz','proof','ru'),null);
   assert.equal(await login.startAdminEmailOtp('not-an-email','proof','ru'),null);
   next=[json(200,{session_token:accountToken,expires_in_seconds:3600})];
   assert.equal(await login.verifyAdminEmailOtp(challengeId,'123456'),accountToken);
   assert.deepEqual(JSON.parse(calls.at(-1).init.body),{challenge_id:challengeId,channel:'EMAIL',code:'123456'});
   next=[json(401,{})];
   assert.equal(await login.verifyAdminEmailOtp(challengeId,'123456'),null);
   next=[json(200,{session_token:accountToken,expires_in_seconds:3600,extra:1})];
   assert.equal(await login.verifyAdminEmailOtp(challengeId,'123456'),null);
  });
  // The login key must not double as another admin secret.
  const shared=randomBytes(32).toString('base64');
  await withEnv({SERVICES_BACKEND_INTERNAL_ORIGIN:'https://api.internal',ACCOUNT_LOGIN_BFF_KEY:shared,ADMIN_MFA_BFF_KEY:shared},async()=>{
   const before=calls.length;
   assert.equal(await login.startAdminEmailOtp('staff@example.kz','proof','ru'),null);
   assert.equal(calls.length,before);
  });
 }finally{globalThis.fetch=originalFetch;}
});
