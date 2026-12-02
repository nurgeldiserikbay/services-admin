import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {validOfferModerationDecisionBody,submitOfferModerationDecision} from '../src/lib/moderation-decision-transport.mjs';

const caseId=randomUUID(),offerId=randomUUID();
const bearer=randomBytes(32).toString('base64url');
const body={offer_id:offerId,offer_revision:2,decision:'APPROVE'};
const receipt={case_id:caseId,offer_id:offerId,offer_revision:2,decision:'APPROVE'};
const response=(data,status=200,cache='private, no-store')=>new Response(JSON.stringify(data),{
 status,headers:{'Content-Type':'application/json','Cache-Control':cache},
});
test('decision transport sends server-only bearer and checks exact receipt',async()=>{
 assert.equal(await submitOfferModerationDecision({origin:'https://backend.example.test',bearer,caseId,body,
  transport:async(url,options)=>{
   assert.equal(url,'https://backend.example.test/v1/admin/moderation/cases/'+caseId+'/offer-decision');
   assert.equal(options.method,'POST');
   assert.equal(options.headers.Authorization,'Bearer '+bearer);
   assert.equal(options.credentials,'omit');
   assert.equal(options.redirect,'error');
   assert.equal(options.body,JSON.stringify(body));
   return response(receipt);
  },
 }),'decided');
 assert.equal(await submitOfferModerationDecision({origin:'https://backend.example.test',bearer,caseId,body,
  transport:async()=>response({},409)}),'conflict');
 for(const invalid of [{...receipt,offer_revision:3},{...receipt,decision:'REJECT'},{...receipt,extra:'leak'}]){
  assert.equal(await submitOfferModerationDecision({origin:'https://backend.example.test',bearer,caseId,body,
   transport:async()=>response(invalid)}),'unavailable');
 }
 assert.equal(await submitOfferModerationDecision({origin:'https://backend.example.test',bearer,caseId,body,
  transport:async()=>response(receipt,200,'public, no-store')}),'unavailable');
});
test('decision validator fails closed on malformed bodies',()=>{
 assert.equal(validOfferModerationDecisionBody(body),true);
 for(const bad of [null,[],{}, {...body,extra:true},{...body,offer_revision:0},
  {...body,offer_revision:2.5},{...body,decision:'ALLOW'},
  {...body,offer_id:'invalid'},Object.assign(Object.create(null),body)]){
  assert.equal(validOfferModerationDecisionBody(bad),false);
 }
});
test('default-off BFF uses signed session CSRF and strict same-origin preflight',()=>{
 const route=readFileSync(new URL('../src/app/api/moderation/cases/[id]/offer-decision/route.ts',import.meta.url),'utf8');
 const csrf=readFileSync(new URL('../src/lib/admin-moderation-csrf.server.ts',import.meta.url),'utf8');
 const page=readFileSync(new URL('../src/app/moderation/page.tsx',import.meta.url),'utf8');
 const form=readFileSync(new URL('../src/components/OfferModerationDecisionForm.tsx',import.meta.url),'utf8');
 assert.match(route,/SERVICES_ADMIN_ENABLE_OFFER_MODERATION_DECISIONS/);
 assert.match(route,/SERVICES_ADMIN_ENABLE_MODERATION_BFF/);
 assert.match(route,/origin!==request\.nextUrl\.origin/);
 assert.match(route,/verifyModerationCsrf\(sealed,/);
 assert.match(route,/fetchAdminModerationCases\(bearer\)/);
 assert.match(route,/bytes>256/);
 assert.match(csrf,/createHmac/);
 assert.match(csrf,/timingSafeEqual/);
 assert.match(page,/moderationCsrfToken\(sealed\)/);
 assert.match(form,/confirmed/);
 assert.doesNotMatch(form,/localStorage|sessionStorage|Authorization/);
});

test('offer decision UI locks ambiguous results and checks acknowledgement',()=>{
 const form=readFileSync(new URL('../src/components/OfferModerationDecisionForm.tsx',import.meta.url),'utf8');
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(form,/receipt\.code!=='DECIDED'/);
 assert.match(form,/catch\{setDone\(true\)/);
 assert.match(queue,/item\.subjectKind==='offer'&&offerDecisionCsrf/);
 assert.match(queue,/OfferModerationDecisionForm key=\{[^\n]+?\} caseId=\{item\.id\} csrf=\{offerDecisionCsrf\} detail=\{offerDetails\[item\.id\]\?\?null\}/);
 assert.match(form,/detail\?\.case_id===caseId&&detail\.state==='decision'&&detail\.current_revision===detail\.offer_revision/);
});
test('offer decision transport rejects wrong case and wrong offer',async()=>{
 for(const invalid of [{...receipt,case_id:randomUUID()},{...receipt,offer_id:randomUUID()}]){
  assert.equal(await submitOfferModerationDecision({origin:'https://backend.example.test',bearer,caseId,body,transport:async()=>response(invalid)}),'unavailable');
 }
});
