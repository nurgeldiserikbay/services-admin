'use client';

import {useState} from 'react';
import type {ModerationQueueItem} from '@/lib/admin-backend.server';

const KINDS={professional:'Маман / Мастер',organization:'Компания',review:'Пікір / Отзыв',affiliation:'Байланыс / Связь',offer:'Қызмет / Услуга'} as const;
const STATES={triage:'Алғашқы тексеру',in_review:'Қаралуда',decision:'Шешім',appeal:'Шағым'} as const;

/**
 * Shared queue: open cases nobody holds yet. "Take" asks the backend to give
 * this moderator the case; it then appears in the cases list below.
 * Receives only case metadata and a CSRF form token, never a bearer.
 */
export function OpenCaseQueue({items,csrf}:{items:readonly ModerationQueueItem[];csrf:string|null}){
 const [busy,setBusy]=useState<string|null>(null);
 const [message,setMessage]=useState<string|null>(null);
 const free=items.filter(item=>item.assignee==='none');
 const mine=items.filter(item=>item.assignee==='me').length;
 async function take(id:string){
  if(!csrf||busy)return;
  setBusy(id);setMessage(null);
  try{
   const response=await fetch(`/api/moderation/cases/${id}/claim`,{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{Accept:'application/json','X-Services-Admin-CSRF':csrf},
   });
   if(response.status===200){window.location.reload();return;}
   setMessage(response.status===409?'Бұл істі басқа модератор алды. / Этот кейс уже взял другой модератор.'
    :'Алу мүмкін болмады, қайта көріңіз. / Не удалось взять кейс, попробуйте ещё раз.');
  }catch{setMessage('Алу мүмкін болмады. / Не удалось взять кейс.');}
  setBusy(null);
 }
 return <section aria-labelledby="open-queue-heading" style={{marginBottom:32}}>
  <h2 id="open-queue-heading">Бос істер / Свободные кейсы ({free.length})</h2>
  <p>Сізде: {mine} · Барлық ашық: {items.length} / У вас: {mine} · Всего открытых: {items.length}</p>
  {free.length===0?<p>Бос іс жоқ. / Свободных кейсов нет.</p>:
  <ul style={{listStyle:'none',padding:0,display:'grid',gap:8}}>
   {free.map(item=><li key={item.id} style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',padding:'10px 12px',border:'1px solid #dfe9eb',borderRadius:10,background:'white'}}>
    <strong>{KINDS[item.subjectKind]}</strong>
    <span>{STATES[item.state]}</span>
    <time dateTime={item.createdAt}>{item.createdAt.slice(0,16).replace('T',' ')} UTC</time>
    <code style={{fontSize:12,color:'#607585'}}>{item.id.slice(0,8)}</code>
    {csrf&&<button type="button" disabled={busy!==null} onClick={()=>take(item.id)}
     style={{marginLeft:'auto',padding:'6px 14px',borderRadius:8,cursor:busy?'wait':'pointer'}}>
     {busy===item.id?'…':'Алу / Взять'}
    </button>}
   </li>)}
  </ul>}
  {message&&<p role="alert">{message}</p>}
 </section>;
}
