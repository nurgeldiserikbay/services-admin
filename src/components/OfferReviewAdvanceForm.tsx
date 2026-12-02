'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import type {OfferReviewDetail} from '@/lib/admin-backend.server';

export function OfferReviewAdvanceForm({caseId,csrf,detail,state}:{caseId:string;csrf:string;detail:OfferReviewDetail|null;state:'triage'|'in_review'}){
 const router=useRouter(),sending=useRef(false);
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[message,setMessage]=useState('');
 const target=state==='triage'?'in_review':'decision';
 const label=state==='triage'?'Тексеруді бастау':'Шешім қабылдауға өткізу';
 const valid=!!detail&&detail.case_id===caseId&&detail.state===state&&detail.current_revision===detail.offer_revision;
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!detail||!valid||!confirmed||sending.current||locked)return;
  sending.current=true;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/moderation/cases/'+caseId+'/offer-advance',{
    method:'POST',headers:{'Content-Type':'application/json','x-services-admin-csrf':csrf},
    body:JSON.stringify({offer_id:detail.offer_id,offer_revision:detail.offer_revision,state:target}),
    credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   });
   if(response.status===200){
    const receipt:unknown=await response.json();
    if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||Object.keys(receipt).length!==1||!('code' in receipt)||receipt.code!=='ADVANCED')throw Error('Unconfirmed transition');
    setLocked(true);setMessage('Модерация кезеңі жаңартылды.');router.refresh();
   }else if(response.status===409){setLocked(true);setMessage('Күйі немесе нұсқасы өзгерді. Бетті жаңартыңыз.');}
   else throw Error('Unconfirmed transition');
  }catch{setLocked(true);setMessage('Нәтиже белгісіз. Қайта жібермей, бетті жаңартыңыз.');}
  finally{sending.current=false;setBusy(false);}
 }
 return <form onSubmit={submit}>
  {valid&&detail?<dl><dt>Қызмет</dt><dd>{detail.title}</dd><dt>Бағасы</dt><dd>{detail.price_label??'Көрсетілмеген'}</dd><dt>Нұсқасы</dt><dd>{detail.offer_revision}</dd></dl>:<p>Расталған деректер қолжетімсіз.</p>}
  <label><input type="checkbox" checked={confirmed} disabled={!valid||busy||locked} onChange={e=>setConfirmed(e.target.checked)}/> Кезеңді өзгертуді растаймын</label>
  <button type="submit" disabled={!valid||!confirmed||busy||locked}>{busy?'Жіберілуде…':label}</button>
  {locked&&<button type="button" onClick={()=>window.location.reload()}>Жаңарту</button>}
  <p role="status" aria-live="polite">{message}</p>
 </form>;
}
