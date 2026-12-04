'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {ReviewModerationReason} from '@/lib/moderation-decision-transport.mjs';
import type {AdminReviewItem} from '@/lib/admin-backend.server';
const hideReasons={PERSONAL_DATA:'Жеке деректер / Персональные данные',ABUSE:'Қорлау / Оскорбления',SPAM:'Спам',UNVERIFIED_EXPERIENCE:'Расталмаған тәжірибе / Неподтверждённый опыт',IRRELEVANT_CONTENT:'Қатысы жоқ мазмұн / Нерелевантный контент'} as const;
type HideReason=keyof typeof hideReasons;
type Action='START_REVIEW'|'PUBLISH'|'HIDE';
const states={SUBMITTED:'Жіберілді / Отправлен',UNDER_REVIEW:'Тексерілуде / На проверке',PUBLISHED:'Жарияланды / Опубликован',HIDDEN:'Жасырылды / Скрыт'};
function ReviewRow({item,csrf}:{item:AdminReviewItem;csrf:string|null}){
 const router=useRouter(),locked=useRef(false);
 const [hideReason,setHideReason]=useState<HideReason|''>('');
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const actions:Action[]=item.status==='SUBMITTED'?['START_REVIEW']:item.status==='UNDER_REVIEW'?['PUBLISH','HIDE']:item.status==='PUBLISHED'?['HIDE']:[];
 const labels={START_REVIEW:'Тексеруді бастау / Начать проверку',PUBLISH:'Жариялау / Опубликовать',HIDE:'Жасыру / Скрыть'};
 async function submit(action:Action){
  if(!csrf||!item.canModerate||locked.current||!actions.includes(action)||(action==='HIDE'&&!hideReason))return;
  const reason:ReviewModerationReason|undefined=action==='PUBLISH'?'POLICY_COMPLIANT':action==='HIDE'?hideReason||undefined:undefined;
  locked.current=true;setBusy(true);
  try{
   const response=await fetch('/api/moderation/reviews/'+encodeURIComponent(item.id)+'/decision',{method:'POST',headers:{'Content-Type':'application/json','x-services-admin-csrf':csrf},body:JSON.stringify({action,expected_state:item.status,...(reason?{reason_code:reason}:{})}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   const payload=await response.json();
   setMessage(response.status===200&&payload?.code==='DECIDED'?'Сақталды / Сохранено':'Күйді жаңартыңыз / Обновите состояние');
  }catch{setMessage('Нәтиже белгісіз / Результат неизвестен');}
  finally{router.refresh();}
 }
 return <article style={{border:'1px solid #8885',borderRadius:12,padding:16,overflowWrap:'anywhere'}}>
  <p><strong>{item.rating}/5</strong> · {item.target==='professional'?'Маман / Специалист':'Компания'} · {states[item.status]}</p>
  <time dateTime={item.createdAt}>{item.createdAt.slice(0,10)}</time>
  <p style={{whiteSpace:'pre-wrap'}}>{item.comment??'Мәтін жоқ / Нет текста'}</p>
  {item.reportCounts!==undefined&&<section aria-label="Шағымдар / Жалобы">
   <h3>Шағымдар / Жалобы</h3>
   {item.reportCounts.length===0?<p>Шағымдар жоқ / Нет жалоб</p>:<ul>{item.reportCounts.map(row=><li key={row.reasonCode}>{hideReasons[row.reasonCode]}: <strong>{row.count}</strong></li>)}</ul>}
   <p>Шағымдар бұзушылықты автоматты түрде дәлелдемейді / Жалобы не доказывают нарушение автоматически</p>
  </section>}
  {csrf&&item.canModerate&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{actions.includes('HIDE')&&<label>Жасыру себебі / Причина скрытия <select value={hideReason} disabled={busy} onChange={e=>{const value=e.target.value;setHideReason(Object.hasOwn(hideReasons,value)?value as HideReason:'');}}><option value="">Таңдаңыз / Выберите</option>{Object.entries(hideReasons).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>}{actions.map(action=><button key={action} type="button" disabled={busy||(action==='HIDE'&&!hideReason)} onClick={()=>void submit(action)}>{labels[action]}</button>)}</div>}
  {message&&<p role="status">{message}</p>}
 </article>;
}
export function AdminReviewQueue({items,csrf}:{items:AdminReviewItem[];csrf:string|null}){
 const [reportedOnly,setReportedOnly]=useState(false);
 const hasSummary=items.length>0&&items.every(item=>item.reportCounts!==undefined);
 const visible=reportedOnly&&hasSummary?items.filter(item=>(item.reportCounts?.length??0)>0):items;
 return <section aria-labelledby="review-queue-heading" style={{marginTop:24}}>
  <h2 id="review-queue-heading">Пікірлер / Отзывы</h2>
  <p>Рұқсат етілген соңғы 20 пікір / До 20 доступных отзывов</p>
  {hasSummary&&<label><input type="checkbox" checked={reportedOnly} onChange={e=>setReportedOnly(e.target.checked)}/> Шағымы бар пікірлер ғана / Только отзывы с жалобами</label>}
  {visible.length===0?<p>Пікірлер жоқ / Нет отзывов</p>:<div style={{display:'grid',gap:12}}>{visible.map(item=><ReviewRow key={item.id+':'+item.status} item={item} csrf={csrf}/>)}</div>}
 </section>;
}
