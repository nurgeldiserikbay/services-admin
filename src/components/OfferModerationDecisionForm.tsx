'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {OfferReviewDetail} from '@/lib/admin-backend.server';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function OfferModerationDecisionForm({caseId,csrf,detail}:{caseId:string;csrf:string;detail?:OfferReviewDetail|null}){
 const router=useRouter();const sending=useRef(false);
 const offer=detail?.offer_id??'',version=String(detail?.offer_revision??'');
 const [decision,setDecision]=useState<'APPROVE'|'REJECT'>('REJECT');
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 const [message,setMessage]=useState('');
 const v=Number(version);
 const valid=detail?.case_id===caseId&&detail.state==='decision'&&detail.current_revision===detail.offer_revision&&UUID.test(offer)&&/^[1-9][0-9]{0,9}$/.test(version)&&Number.isSafeInteger(v)&&v<=2147483646;
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!valid||!confirmed||sending.current||done)return;
  sending.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/moderation/cases/'+caseId+'/offer-decision',{
    method:'POST',headers:{'Content-Type':'application/json','x-services-admin-csrf':csrf},
    credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
    body:JSON.stringify({offer_id:offer.toLowerCase(),offer_revision:v,decision}),
   });
   if(response.status===200){const receipt:unknown=await response.json();if(!receipt||typeof receipt!=='object'||Object.keys(receipt).length!==1||!('code' in receipt)||receipt.code!=='DECIDED')throw Error('Unconfirmed decision');setDone(true);setMessage('Шешім тіркелді.');router.refresh();}
   else if(response.status===409){setDone(true);setMessage('Іс күйі немесе қызмет нұсқасы өзгерген. Бетті жаңартыңыз.');}
   else throw Error('Unconfirmed decision');
  }catch{setDone(true);setMessage('Нәтиже белгісіз. Қайта жібермей, бетті жаңартыңыз.');}
  finally{sending.current=false;setBusy(false);}
 }
 return <form onSubmit={submit}>
  {detail?<dl>
   <dt>Қызмет</dt><dd>{detail.title}</dd>
   <dt>Бағасы</dt><dd>{detail.price_label??'Көрсетілмеген'}</dd>
   <dt>Қызмет UUID-і</dt><dd><code>{offer}</code></dd>
   <dt>Нұсқасы</dt><dd>{version}</dd>
  </dl>:<p role="status">Қызметтің расталған деректері қолжетімсіз. Шешім қабылдау бұғатталған.</p>}
  <label>Шешім <select value={decision} disabled={busy||done} onChange={e=>{setDecision(e.target.value as 'APPROVE'|'REJECT');setConfirmed(false);}}>
   <option value="REJECT">Бас тарту</option><option value="APPROVE">Мақұлдау</option>
  </select></label>
  <label><input type="checkbox" checked={confirmed} disabled={busy||done} onChange={e=>setConfirmed(e.target.checked)}/> Қызмет мен шешімді тексердім</label>
  <button type="submit" disabled={!valid||!confirmed||busy||done}>{busy?'Жіберілуде…':'Шешімді тіркеу'}</button>
  <p role="status" aria-live="polite">{message}</p>
 </form>;
}
