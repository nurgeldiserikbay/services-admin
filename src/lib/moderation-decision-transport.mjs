// Server-only caller must provide backend-issued privileged admin bearer.
// Never return untrusted upstream bodies or error messages to browser UI.
const TOKEN=/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DECISIONS=new Set(['APPROVE','REJECT']);
export function validModerationDecisionBody(body){
 return !!body&&typeof body==='object'&&!Array.isArray(body)&&
  Object.getPrototypeOf(body)===Object.prototype&&
  Object.keys(body).sort().join(',')==='decision,profile_id,profile_version'&&
  typeof body.profile_id==='string'&&UUID.test(body.profile_id)&&
  Number.isInteger(body.profile_version)&&body.profile_version>=1&&body.profile_version<=2147483646&&
  DECISIONS.has(body.decision);
}
export async function submitModerationDecision({origin,bearer,caseId,body,transport=fetch}){
 if(typeof origin!=='string'||!/^https:\/\/[^/]+$/.test(origin)||
    typeof bearer!=='string'||!TOKEN.test(bearer)||
    typeof caseId!=='string'||!UUID.test(caseId)||!validModerationDecisionBody(body))
  return 'unavailable';
 const payload={profile_id:body.profile_id.toLowerCase(),profile_version:body.profile_version,decision:body.decision};
 try{
  const response=await transport(origin+'/v1/admin/moderation/cases/'+caseId.toLowerCase()+'/decision',{
   method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control')??'')||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(response.headers.get('cache-control')??'')){
   if(response.body)void response.body.cancel().catch(()=>{});
   return 'unavailable';
  }
  const length=response.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))return 'unavailable';
  if(!response.body)return 'unavailable';
  const reader=response.body.getReader();
  let text='',bytes=0,complete=false;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try{
   while(true){
    const {done,value}=await reader.read();if(done){complete=true;break;}
    if(!(value instanceof Uint8Array))return 'unavailable';
    bytes+=value.byteLength;if(bytes>512)return 'unavailable';
    text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
  }finally{
   if(!complete)await reader.cancel().catch(()=>{});
   reader.releaseLock();
  }
  if(length!==null&&Number(length)!==bytes)return 'unavailable';
  const receipt=JSON.parse(text);
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||
    Object.keys(receipt).sort().join(',')!=='case_id,decision,profile_id,profile_version'||
    receipt.case_id!==caseId.toLowerCase()||receipt.profile_id!==payload.profile_id||
    receipt.profile_version!==payload.profile_version||receipt.decision!==payload.decision)
   return 'unavailable';
  return 'decided';
 }catch{return 'unavailable';}
}

export function validOfferModerationDecisionBody(body){
 return !!body&&typeof body==='object'&&!Array.isArray(body)&&
  Object.getPrototypeOf(body)===Object.prototype&&
  Object.keys(body).sort().join(',')==='decision,offer_id,offer_revision'&&
  typeof body.offer_id==='string'&&UUID.test(body.offer_id)&&
  Number.isInteger(body.offer_revision)&&body.offer_revision>=1&&body.offer_revision<=2147483646&&
  DECISIONS.has(body.decision);
}
export async function submitOfferModerationDecision({origin,bearer,caseId,body,transport=fetch}){
 if(typeof origin!=='string'||!/^https:\/\/[^/]+$/.test(origin)||
    typeof bearer!=='string'||!TOKEN.test(bearer)||
    typeof caseId!=='string'||!UUID.test(caseId)||!validOfferModerationDecisionBody(body))
  return 'unavailable';
 const payload={offer_id:body.offer_id.toLowerCase(),offer_revision:body.offer_revision,decision:body.decision};
 try{
  const response=await transport(origin+'/v1/admin/moderation/cases/'+caseId.toLowerCase()+'/offer-decision',{
   method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control')??'')||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(response.headers.get('cache-control')??'')){
   if(response.body)void response.body.cancel().catch(()=>{});
   return 'unavailable';
  }
  const length=response.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))return 'unavailable';
  if(!response.body)return 'unavailable';
  const reader=response.body.getReader();
  let text='',bytes=0,complete=false;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try{
   while(true){
    const {done,value}=await reader.read();if(done){complete=true;break;}
    if(!(value instanceof Uint8Array))return 'unavailable';
    bytes+=value.byteLength;if(bytes>512)return 'unavailable';
    text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
  }finally{
   if(!complete)await reader.cancel().catch(()=>{});
   reader.releaseLock();
  }
  if(length!==null&&Number(length)!==bytes)return 'unavailable';
  const receipt=JSON.parse(text);
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||
    Object.keys(receipt).sort().join(',')!=='case_id,decision,offer_id,offer_revision'||
    receipt.case_id!==caseId.toLowerCase()||receipt.offer_id!==payload.offer_id||
    receipt.offer_revision!==payload.offer_revision||receipt.decision!==payload.decision)
   return 'unavailable';
  return 'decided';
 }catch{return 'unavailable';}
}

export function validOfferReviewAdvanceBody(body){
 return !!body&&typeof body==='object'&&!Array.isArray(body)&&
  Object.getPrototypeOf(body)===Object.prototype&&
  Object.keys(body).sort().join(',')==='offer_id,offer_revision,state'&&
  typeof body.offer_id==='string'&&UUID.test(body.offer_id)&&
  Number.isInteger(body.offer_revision)&&body.offer_revision>=1&&body.offer_revision<=2147483646&&
  ['in_review','decision'].includes(body.state);
}
export async function submitOfferReviewAdvance({origin,bearer,caseId,body,transport=fetch}){
 if(typeof origin!=='string'||!/^https:\/\/[^/]+$/.test(origin)||
    typeof bearer!=='string'||!TOKEN.test(bearer)||
    typeof caseId!=='string'||!UUID.test(caseId)||!validOfferReviewAdvanceBody(body))
  return 'unavailable';
 const payload={offer_id:body.offer_id.toLowerCase(),offer_revision:body.offer_revision,state:body.state};
 try{
  const response=await transport(origin+'/v1/admin/moderation/cases/'+caseId.toLowerCase()+'/offer-advance',{
   method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
  });
  if(response.status===409){if(response.body)void response.body.cancel().catch(()=>{});return 'conflict';}
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control')??'')||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(response.headers.get('cache-control')??'')){
   if(response.body)void response.body.cancel().catch(()=>{});
   return 'unavailable';
  }
  const length=response.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))return 'unavailable';
  if(!response.body)return 'unavailable';
  const reader=response.body.getReader();
  let text='',bytes=0,complete=false;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try{
   while(true){
    const {done,value}=await reader.read();if(done){complete=true;break;}
    if(!(value instanceof Uint8Array))return 'unavailable';
    bytes+=value.byteLength;if(bytes>512)return 'unavailable';
    text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
  }finally{
   if(!complete)await reader.cancel().catch(()=>{});
   reader.releaseLock();
  }
  if(length!==null&&Number(length)!==bytes)return 'unavailable';
  const receipt=JSON.parse(text);
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||
    Object.keys(receipt).sort().join(',')!=='case_id,offer_id,offer_revision,state'||
    receipt.case_id!==caseId.toLowerCase()||receipt.offer_id!==payload.offer_id||
    receipt.offer_revision!==payload.offer_revision||receipt.state!==payload.state)
   return 'unavailable';
  return 'advanced';
 }catch{return 'unavailable';}
}


const REVIEW_TRANSITIONS=Object.freeze({START_REVIEW:{SUBMITTED:'UNDER_REVIEW'},PUBLISH:{UNDER_REVIEW:'PUBLISHED'},HIDE:{UNDER_REVIEW:'HIDDEN',PUBLISHED:'HIDDEN'}});
export function validReviewModerationBody(body){
 return !!body&&typeof body==='object'&&Object.getPrototypeOf(body)===Object.prototype&&
  Reflect.ownKeys(body).length===Object.keys(body).length&&['action,expected_state','action,expected_state,reason_code'].includes(Object.keys(body).sort().join(','))&&
  Object.values(Object.getOwnPropertyDescriptors(body)).every(d=>Object.hasOwn(d,'value'))&&
  typeof body.action==='string'&&Object.hasOwn(REVIEW_TRANSITIONS,body.action)&&
  typeof body.expected_state==='string'&&Object.hasOwn(REVIEW_TRANSITIONS[body.action],body.expected_state)&&
  (!Object.hasOwn(body,'reason_code')||(body.action==='PUBLISH'&&body.reason_code==='POLICY_COMPLIANT')||(body.action==='HIDE'&&['PERSONAL_DATA','ABUSE','SPAM','UNVERIFIED_EXPERIENCE','IRRELEVANT_CONTENT'].includes(body.reason_code)));
}
export async function submitReviewModeration({origin,bearer,reviewId,body,transport=fetch}){
 if(typeof origin!=='string'||typeof bearer!=='string'||!TOKEN.test(bearer)||
    typeof reviewId!=='string'||!UUID.test(reviewId)||!validReviewModerationBody(body))return 'unavailable';
 try{
  const url=new URL(origin);
  if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password)return 'unavailable';
  const payload={action:body.action,expected_state:body.expected_state,...(Object.hasOwn(body,'reason_code')?{reason_code:body.reason_code}:{})};
  const expected=REVIEW_TRANSITIONS[payload.action][payload.expected_state];
  const response=await transport(origin+'/v1/admin/moderation/reviews/'+reviewId.toLowerCase()+'/decision',{
   method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
  });
  const deny=(result='unavailable')=>{if(response.body)void response.body.cancel().catch(()=>{});return result;};
  if(response.status===409)return deny('conflict');
  if(response.status!==200||response.headers.has('content-range')||
   !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')||
   !/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control')??'')||
   /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(response.headers.get('cache-control')??''))return deny();
  const length=response.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>512))return deny();
  if(!response.body)return 'unavailable';
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  let text='',bytes=0,complete=false;
  try{
   while(true){const {done,value}=await reader.read();if(done){complete=true;break;}
    if(!(value instanceof Uint8Array))return 'unavailable';
    bytes+=value.byteLength;if(bytes>512)return 'unavailable';
    text+=decoder.decode(value,{stream:true});}
   text+=decoder.decode();
  }finally{if(!complete)void reader.cancel().catch(()=>{});reader.releaseLock();}
  if(length!==null&&Number(length)!==bytes)return 'unavailable';
  // Exact receipt wire shape, including duplicate-key rejection.
  const pattern=/^\s*\{\s*"id"\s*:\s*"([a-f0-9-]+)"\s*,\s*"status"\s*:\s*"([A-Z_]+)"\s*\}\s*$/;
  const receipt=pattern.exec(text);
  return receipt&&receipt[1]===reviewId.toLowerCase()&&receipt[2]===expected?'decided':'unavailable';
 }catch{return 'unavailable';}
}
