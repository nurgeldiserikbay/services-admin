import 'server-only';

/**
 * Server-side transport for future authenticated admin BFF handlers.
 * This module deliberately does not obtain or persist admin credentials.
 * Never pass the bearer proof to a browser component.
 */
const TOKEN=/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

export function adminBackendOrigin(raw:unknown):string|null{
  if(typeof raw!=='string'||raw.length>256)return null;
  try{
    const url=new URL(raw);
    if(url.username||url.password||url.search||url.hash||
       (url.pathname!==''&&url.pathname!=='/')||
       (url.href!==raw&&url.href!==raw+'/'))return null;
    const local=url.hostname==='localhost'||url.hostname==='127.0.0.1'||url.hostname==='[::1]';
    if(url.protocol!=='https:'&&
       !(local&&process.env.NODE_ENV!=='production'&&url.protocol==='http:'))return null;
    return url.origin;
  }catch{return null;}
}

export type ModerationCase=Readonly<{id:string;subjectKind:'professional'|'organization'|'review'|'affiliation'|'offer';state:'triage'|'in_review'|'decision'|'appeal'|'closed';createdAt:string}>;

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS=new Set(['professional','organization','review','affiliation','offer']);
const STATES=new Set(['triage','in_review','decision','appeal','closed']);

/** Never forward an unvalidated backend payload to a browser-facing BFF. */
export function validateModerationPayload(payload:unknown):{items:ModerationCase[]}|null{
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||
     Object.getPrototypeOf(payload)!==Object.prototype||
     Object.keys(payload).length!==1||!Object.hasOwn(payload,'items'))return null;
  const rawItems=(payload as Record<string,unknown>).items;
  if(!Array.isArray(rawItems)||rawItems.length>50)return null;
  const items:ModerationCase[]=[];
  const seen=new Set<string>();
  for(const item of rawItems){
    if(!item||typeof item!=='object'||Array.isArray(item)||
       Object.getPrototypeOf(item)!==Object.prototype||
       Object.keys(item).length!==4||
       !['id','subjectKind','state','createdAt'].every(key=>Object.hasOwn(item,key)))
      return null;
    const row=item as Record<string,unknown>;
    if(typeof row.id!=='string'||!UUID.test(row.id)||seen.has(row.id.toLowerCase())||
       typeof row.subjectKind!=='string'||!KINDS.has(row.subjectKind)||
       typeof row.state!=='string'||!STATES.has(row.state)||
       typeof row.createdAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.createdAt)||
       !Number.isFinite(Date.parse(row.createdAt))||
       new Date(row.createdAt).toISOString()!==row.createdAt)return null;
    seen.add(row.id.toLowerCase());
    items.push({id:row.id,subjectKind:row.subjectKind as ModerationCase['subjectKind'],
      state:row.state as ModerationCase['state'],createdAt:row.createdAt});
  }
  return {items};
}

export async function fetchAdminModerationCases(
  bearer:unknown,
):Promise<{items:ModerationCase[]}|null>{
  const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
  if(!origin||typeof bearer!=='string'||!TOKEN.test(bearer))return null;
  try{
    const response=await fetch(origin+'/v1/admin/moderation/cases',{
      method:'GET',
      headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},
      cache:'no-store',
      credentials:'omit',
      redirect:'error',
      signal:AbortSignal.timeout(5000),
    });
    // Rejected upstream responses must not leave their bodies unread.
    const deny=()=>{
      // Best-effort cancellation must not delay rejection indefinitely.
      if(response.body){
        try{void response.body.cancel().catch(()=>{});}catch{/* stream may already be closed */}
      }
      return null;
    };
    // A partial (206) or otherwise non-200 success is not a complete queue snapshot.
    if(response.status!==200||response.headers.has('content-range'))return deny();
    // Privileged data must never be accepted from an upstream cacheable response.
    const cacheControl=response.headers.get('cache-control')??'';
    if(!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cacheControl)||
       /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cacheControl))return deny();
    const contentType=response.headers.get('content-type')??'';
    if(!/^application\/json(?:\s*;|\s*$)/i.test(contentType))return deny();
    const length=response.headers.get('content-length');
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>32_768))return deny();
    if(!response.body)return null;
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];
    let total=0;
    let complete=false;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done){complete=true;break;}
        if(!(value instanceof Uint8Array))return null;
        total+=value.byteLength;
        if(total>32_768)return null;
        chunks.push(value);
      }
    }finally{
      if(!complete){
        try{void reader.cancel().catch(()=>{});}catch{/* upstream may already be closed */}
      }
      reader.releaseLock();
    }
    // A declared length must match the complete stream, not merely stay below the cap.
    // Reject truncated and overlong privileged snapshots alike.
    if(length!==null&&Number(length)!==total)return null;
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    // Disallow a UTF-8 BOM: privileged JSON must be an unambiguous UTF-8 document.
    // TextDecoder normally strips BOMs, which could conceal an upstream mismatch.
    if(bytes.length>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)
      return null;
    const payload:unknown=JSON.parse(body);
    return validateModerationPayload(payload);
  }catch{return null;}
}


/**
 * Revoke a backend admin session before deleting the browser cookie.
 * Only HTTP 200 is a confirmed revocation; failures must not be reported
 * as a successful server logout.
 */
export async function revokeAdminBackendSession(bearer:unknown):Promise<boolean>{
 const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
 if(!origin||typeof bearer!=='string'||!TOKEN.test(bearer))return false;
 try{
  const response=await fetch(origin+'/v1/admin/session/logout',{
   method:'POST',
   headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},
   cache:'no-store',credentials:'omit',redirect:'error',
   signal:AbortSignal.timeout(5000),
  });
  const cacheControl=response.headers.get('cache-control')??'';
  const contentType=response.headers.get('content-type')??'';
  const length=response.headers.get('content-length');
  // A status-only acknowledgement does not prove the backend revoked the
  // requested session. Require its exact, non-cacheable success contract.
  if(response.status!==200||response.headers.has('content-range')||
     (!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cacheControl)||
      /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cacheControl))||
     !/^application\/json(?:\s*;|\s*$)/i.test(contentType)||
     (length!==null&&(!/^\d+$/.test(length)||Number(length)>128))){
   if(response.body){
    try{void response.body.cancel().catch(()=>{});}catch{/* already closed */}
   }
   return false;
  }
  if(!response.body)return false;
  const reader=response.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0,complete=false;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done){complete=true;break;}
    if(!(value instanceof Uint8Array)||total+value.byteLength>128)return false;
    total+=value.byteLength;
    chunks.push(value);
   }
  }finally{
   if(!complete){
    try{void reader.cancel().catch(()=>{});}catch{/* stream may already be closed */}
   }
   reader.releaseLock();
  }
  // Do not accept a revocation acknowledgement with a misleading wire length.
  if(length!==null&&Number(length)!==total)return false;
  const bytes=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(total>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)return false;
  // Match the entire wire representation, not just JSON.parse's last
  // duplicate property: {"status":"failed","status":"revoked"} must fail.
  const acknowledgement=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  return /^\s*\{\s*"status"\s*:\s*"revoked"\s*\}\s*$/.test(acknowledgement);
 }catch{return false;}
}


export type OfferReviewDetail=Readonly<{case_id:string;offer_id:string;offer_revision:number;current_revision:number;title:string;price_label:string|null;delivery_mode:'online';status:'DRAFT'|'PAUSED';state:'triage'|'in_review'|'decision'}>;
export function validateOfferReviewDetail(payload:unknown,caseId:string):OfferReviewDetail|null{
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.getPrototypeOf(payload)!==Object.prototype)return null;
 const row=payload as Record<string,unknown>;
 if(Object.keys(row).sort().join(',')!=='case_id,current_revision,delivery_mode,offer_id,offer_revision,price_label,state,status,title'||
 row.case_id!==caseId.toLowerCase()||typeof row.offer_id!=='string'||!UUID.test(row.offer_id)||
 typeof row.offer_revision!=='number'||!Number.isSafeInteger(row.offer_revision)||row.offer_revision<1||row.offer_revision>=2147483647||row.current_revision!==row.offer_revision||
 typeof row.title!=='string'||row.title.trim().length<3||row.title.length>200||
 !(row.price_label===null||typeof row.price_label==='string'&&row.price_label.length<=160)||
 row.delivery_mode!=='online'||(row.status!=='DRAFT'&&row.status!=='PAUSED')||
 (row.state!=='triage'&&row.state!=='in_review'&&row.state!=='decision'))return null;
 return row as OfferReviewDetail;
}

export async function fetchAdminOfferDetail(
  bearer:unknown,caseId:string,
):Promise<OfferReviewDetail|null>{
  const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
  if(!UUID.test(caseId)||!origin||typeof bearer!=='string'||!TOKEN.test(bearer))return null;
  try{
    const response=await fetch(origin+'/v1/admin/moderation/cases/'+caseId.toLowerCase()+'/offer-detail',{
      method:'GET',
      headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},
      cache:'no-store',
      credentials:'omit',
      redirect:'error',
      signal:AbortSignal.timeout(5000),
    });
    // Rejected upstream responses must not leave their bodies unread.
    const deny=()=>{
      // Best-effort cancellation must not delay rejection indefinitely.
      if(response.body){
        try{void response.body.cancel().catch(()=>{});}catch{/* stream may already be closed */}
      }
      return null;
    };
    // A partial (206) or otherwise non-200 success is not a complete queue snapshot.
    if(response.status!==200||response.headers.has('content-range'))return deny();
    // Privileged data must never be accepted from an upstream cacheable response.
    const cacheControl=response.headers.get('cache-control')??'';
    if(!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cacheControl)||
       /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cacheControl))return deny();
    const contentType=response.headers.get('content-type')??'';
    if(!/^application\/json(?:\s*;|\s*$)/i.test(contentType))return deny();
    const length=response.headers.get('content-length');
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>4096))return deny();
    if(!response.body)return null;
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];
    let total=0;
    let complete=false;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done){complete=true;break;}
        if(!(value instanceof Uint8Array))return null;
        total+=value.byteLength;
        if(total>4096)return null;
        chunks.push(value);
      }
    }finally{
      if(!complete){
        try{void reader.cancel().catch(()=>{});}catch{/* upstream may already be closed */}
      }
      reader.releaseLock();
    }
    // A declared length must match the complete stream, not merely stay below the cap.
    // Reject truncated and overlong privileged snapshots alike.
    if(length!==null&&Number(length)!==total)return null;
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    // Disallow a UTF-8 BOM: privileged JSON must be an unambiguous UTF-8 document.
    // TextDecoder normally strips BOMs, which could conceal an upstream mismatch.
    if(bytes.length>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)
      return null;
    const payload:unknown=JSON.parse(body);
    return validateOfferReviewDetail(payload,caseId);
  }catch{return null;}
}


export type AdminReviewItem=Readonly<{id:string;status:'SUBMITTED'|'UNDER_REVIEW'|'PUBLISHED'|'HIDDEN';rating:number;comment:string|null;target:'professional'|'organization';createdAt:string;canModerate:boolean}>;
export function validateAdminReviewQueue(payload:unknown):{items:AdminReviewItem[]}|null{
 if(!payload||typeof payload!=='object'||Object.getPrototypeOf(payload)!==Object.prototype||Object.keys(payload).join(',')!=='items')return null;
 const raw=(payload as {items:unknown}).items;
 if(!Array.isArray(raw)||raw.length>20)return null;
 const seen=new Set<string>();const items:AdminReviewItem[]=[];
 for(const item of raw){
  if(!item||typeof item!=='object'||Object.getPrototypeOf(item)!==Object.prototype||
   Object.keys(item).sort().join(',')!=='canModerate,comment,createdAt,id,rating,status,target'||
   typeof item.id!=='string'||!UUID.test(item.id)||seen.has(item.id.toLowerCase())||
   !['SUBMITTED','UNDER_REVIEW','PUBLISHED','HIDDEN'].includes(item.status)||
   !Number.isInteger(item.rating)||item.rating<1||item.rating>5||
   !(item.comment===null||typeof item.comment==='string'&&item.comment.length<=3000)||
   !['professional','organization'].includes(item.target)||
   typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))||new Date(item.createdAt).toISOString()!==item.createdAt||
   typeof item.canModerate!=='boolean'||item.status==='HIDDEN'&&item.canModerate)return null;
  seen.add(item.id.toLowerCase());items.push(item as AdminReviewItem);
 }
 return {items};
}

export async function fetchAdminReviewQueue(
  bearer:unknown,
):Promise<{items:AdminReviewItem[]}|null>{
  const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
  if(!origin||typeof bearer!=='string'||!TOKEN.test(bearer))return null;
  try{
    const response=await fetch(origin+'/v1/admin/moderation/reviews',{
      method:'GET',
      headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},
      cache:'no-store',
      credentials:'omit',
      redirect:'error',
      signal:AbortSignal.timeout(5000),
    });
    // Rejected upstream responses must not leave their bodies unread.
    const deny=()=>{
      // Best-effort cancellation must not delay rejection indefinitely.
      if(response.body){
        try{void response.body.cancel().catch(()=>{});}catch{/* stream may already be closed */}
      }
      return null;
    };
    // A partial (206) or otherwise non-200 success is not a complete queue snapshot.
    if(response.status!==200||response.headers.has('content-range'))return deny();
    // Privileged data must never be accepted from an upstream cacheable response.
    const cacheControl=response.headers.get('cache-control')??'';
    if(!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cacheControl)||
       /(?:^|,)\s*(?:public|s-maxage\s*=)/i.test(cacheControl))return deny();
    const contentType=response.headers.get('content-type')??'';
    if(!/^application\/json(?:\s*;|\s*$)/i.test(contentType))return deny();
    const length=response.headers.get('content-length');
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>400000))return deny();
    if(!response.body)return null;
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];
    let total=0;
    let complete=false;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done){complete=true;break;}
        if(!(value instanceof Uint8Array))return null;
        total+=value.byteLength;
        if(total>400000)return null;
        chunks.push(value);
      }
    }finally{
      if(!complete){
        try{void reader.cancel().catch(()=>{});}catch{/* upstream may already be closed */}
      }
      reader.releaseLock();
    }
    // A declared length must match the complete stream, not merely stay below the cap.
    // Reject truncated and overlong privileged snapshots alike.
    if(length!==null&&Number(length)!==total)return null;
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    // Disallow a UTF-8 BOM: privileged JSON must be an unambiguous UTF-8 document.
    // TextDecoder normally strips BOMs, which could conceal an upstream mismatch.
    if(bytes.length>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)
      return null;
    const payload:unknown=JSON.parse(body);
    return validateAdminReviewQueue(payload);
  }catch{return null;}
}

export type ModerationQueueItem=Readonly<{id:string;subjectKind:ModerationCase['subjectKind'];state:'triage'|'in_review'|'decision'|'appeal';createdAt:string;assignee:'me'|'other'|'none'}>;
const QUEUE_STATES=new Set(['triage','in_review','decision','appeal']);
const ASSIGNEES=new Set(['me','other','none']);

/** Strict shape check of the backend queue snapshot; anything else is dropped. */
export function validateModerationQueue(payload:unknown):{items:ModerationQueueItem[]}|null{
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||
    Object.keys(payload).length!==1||!Object.hasOwn(payload,'items'))return null;
 const raw=(payload as {items:unknown}).items;
 if(!Array.isArray(raw)||raw.length>100)return null;
 const seen=new Set<string>();
 const items:ModerationQueueItem[]=[];
 for(const item of raw){
  if(!item||typeof item!=='object'||Array.isArray(item)||
     Object.keys(item).sort().join(',')!=='assignee,createdAt,id,state,subjectKind')return null;
  const row=item as Record<string,unknown>;
  if(typeof row.id!=='string'||!UUID.test(row.id)||seen.has(row.id.toLowerCase())||
     typeof row.subjectKind!=='string'||!KINDS.has(row.subjectKind)||
     typeof row.state!=='string'||!QUEUE_STATES.has(row.state)||
     typeof row.assignee!=='string'||!ASSIGNEES.has(row.assignee)||
     typeof row.createdAt!=='string'||!Number.isFinite(Date.parse(row.createdAt))||
     new Date(row.createdAt).toISOString()!==row.createdAt)return null;
  seen.add(row.id.toLowerCase());
  items.push({id:row.id,subjectKind:row.subjectKind as ModerationQueueItem['subjectKind'],
   state:row.state as ModerationQueueItem['state'],createdAt:row.createdAt,
   assignee:row.assignee as ModerationQueueItem['assignee']});
 }
 return {items};
}

async function privateAdminCall(bearer:unknown,path:string,method:'GET'|'POST',max:number):Promise<{status:number;body:unknown}|null>{
 const origin=adminBackendOrigin(process.env.SERVICES_BACKEND_INTERNAL_ORIGIN);
 if(!origin||typeof bearer!=='string'||!TOKEN.test(bearer))return null;
 try{
  const response=await fetch(origin+path,{
   method,headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},
   cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
  });
  const cache=response.headers.get('cache-control')??'';
  if(response.status!==200||!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache)||
     !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type')??'')){
   try{void response.body?.cancel().catch(()=>{});}catch{/* closed */}
   return {status:response.status,body:null};
  }
  const text=await response.text();
  if(text.length>max)return null;
  return {status:200,body:JSON.parse(text)};
 }catch{return null;}
}

/** Open cases (oldest first) with whether nobody, the caller or someone else holds each. */
export async function fetchAdminModerationQueue(bearer:unknown):Promise<{items:ModerationQueueItem[]}|null>{
 const result=await privateAdminCall(bearer,'/v1/admin/moderation/queue','GET',32_768);
 return result?.status===200?validateModerationQueue(result.body):null;
}

/** Take an open case. 'taken' = it is now the caller's; 'conflict' = someone else holds it. */
export async function claimAdminModerationCase(bearer:unknown,caseId:string):Promise<'taken'|'conflict'|'unavailable'>{
 if(!UUID.test(caseId))return 'unavailable';
 const result=await privateAdminCall(bearer,'/v1/admin/moderation/cases/'+caseId.toLowerCase()+'/claim','POST',256);
 if(result?.status===409)return 'conflict';
 const body=result?.body as Record<string,unknown>|null|undefined;
 return result?.status===200&&body&&Object.keys(body).sort().join(',')==='assignee,id'&&
  body.assignee==='me'&&typeof body.id==='string'&&body.id.toLowerCase()===caseId.toLowerCase()?'taken':'unavailable';
}
