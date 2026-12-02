import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validOfferReviewAdvanceBody,submitOfferReviewAdvance} from '../src/lib/moderation-decision-transport.mjs';
const caseId='11111111-1111-4111-8111-111111111111',offerId='22222222-2222-4222-8222-222222222222';
const body={offer_id:offerId,offer_revision:7,state:'in_review'};
const input={origin:'https://backend.example',bearer:'A'.repeat(43),caseId,body};
const receipt={case_id:caseId,...body};
function response(value=receipt,headers={},status=200){return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'private, no-store',...headers}});}
test('review advance validates exact body and permitted states',()=>{
 assert.equal(validOfferReviewAdvanceBody(body),true);
 assert.equal(validOfferReviewAdvanceBody({...body,state:'decision'}),true);
 for(const invalid of [null,[],{}, {...body,state:'closed'},{...body,state:'triage'},{...body,offer_revision:0},{...body,offer_revision:2147483647},{...body,offer_revision:'7'},{...body,offer_id:'invalid'},{...body,decision:'APPROVE'}])assert.equal(validOfferReviewAdvanceBody(invalid),false);
});
test('review advance binds request to case, revision, target and server bearer',async()=>{
 assert.equal(await submitOfferReviewAdvance({...input,transport:async(url,options)=>{
  assert.equal(url,input.origin+'/v1/admin/moderation/cases/'+caseId+'/offer-advance');
  assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer '+input.bearer);
  assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
  assert.deepEqual(JSON.parse(options.body),body);assert.ok(options.signal);
  return response();
 }}),'advanced');
});
test('review advance rejects mismatched receipts and unsafe response metadata',async()=>{
 for(const value of [{...receipt,case_id:offerId},{...receipt,offer_id:caseId},{...receipt,offer_revision:8},{...receipt,state:'decision'},{...receipt,extra:true}]){
  assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>response(value)}),'unavailable');
 }
 for(const headers of [{'cache-control':'public, no-store'},{'cache-control':'private'},{'content-type':'text/html'},{'content-range':'bytes 0-100/100'},{'content-length':'9999'},{'content-length':'1'}]){
  assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>response(receipt,headers)}),'unavailable');
 }
 assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>response(receipt,{},206)}),'unavailable');
});
test('review advance handles conflict, backend error and invalid input without forwarding',async()=>{
 assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>response({}, {},409)}),'conflict');
 assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>response({}, {},503)}),'unavailable');
 assert.equal(await submitOfferReviewAdvance({...input,transport:async()=>{throw Error('network');}}),'unavailable');
 let calls=0;const transport=async()=>{calls++;return response();};
 for(const patch of [{caseId:'invalid'},{bearer:'invalid'},{origin:'http://backend.example'},{body:{...body,state:'closed'}}])assert.equal(await submitOfferReviewAdvance({...input,...patch,transport}),'unavailable');
 assert.equal(calls,0);
});
