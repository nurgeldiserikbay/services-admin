import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validReviewModerationBody,submitReviewModeration} from '../src/lib/moderation-decision-transport.mjs';
const id='11111111-1111-4111-8111-111111111111';
const body={action:'START_REVIEW',expected_state:'SUBMITTED'};
const input={origin:'https://backend.example',bearer:'a'.repeat(42)+'A',reviewId:id,body};
const response=(value,headers={})=>new Response(value,{status:200,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store',...headers}});
test('review moderation accepts only allowed transitions and exact input',()=>{
 assert.equal(validReviewModerationBody(body),true);
 for(const invalid of [null,[],{...body,actor_id:id},{action:'REMOVE',expected_state:'HIDDEN'},{action:'PUBLISH',expected_state:'SUBMITTED'},{action:'__proto__',expected_state:'SUBMITTED'}])
  assert.equal(validReviewModerationBody(invalid),false);
});
test('review moderation sends only scoped server request and validates receipt',async()=>{
 const result=await submitReviewModeration({...input,transport:async(url,options)=>{
  assert.equal(url,input.origin+'/v1/admin/moderation/reviews/'+id+'/decision');
  assert.equal(options.headers.Authorization,'Bearer '+input.bearer);
  assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
  assert.deepEqual(JSON.parse(options.body),body);
  return response(JSON.stringify({id,status:'UNDER_REVIEW'}));
 }});
 assert.equal(result,'decided');
});
test('review moderation rejects bad receipts, cacheable replies and unsafe origins',async()=>{
 for(const raw of [JSON.stringify({id,status:'PUBLISHED'}),JSON.stringify({id,status:'UNDER_REVIEW',secret:'x'}),'{"id":"'+id+'","status":"HIDDEN","status":"UNDER_REVIEW"}','x'.repeat(513)])
  assert.equal(await submitReviewModeration({...input,transport:async()=>response(raw)}),'unavailable');
 assert.equal(await submitReviewModeration({...input,transport:async()=>response(JSON.stringify({id,status:'UNDER_REVIEW'}),{'Cache-Control':'public, no-store'})}),'unavailable');
 assert.equal(await submitReviewModeration({...input,transport:async()=>new Response(null,{status:409})}),'conflict');
 for(const origin of ['http://backend.example','https://user@backend.example','https://backend.example/path'])
  assert.equal(await submitReviewModeration({...input,origin,transport:async()=>assert.fail('no request')}),'unavailable');
});
