'use client';

import {useState,type FormEvent} from 'react';

type Step='email'|'code'|'totp';
const TEXT:Record<Step,{label:string;hint:string;button:string}>={
 email:{label:'Жұмыс email / Рабочий email',hint:'Біз бір реттік код жібереміз. / Мы отправим одноразовый код.',button:'Код жіберу / Получить код'},
 code:{label:'Поштадағы код / Код из письма',hint:'6 цифр, 5 минут жарамды. / 6 цифр, действует 5 минут.',button:'Растау / Подтвердить'},
 totp:{label:'Аутентификатор коды / Код из приложения-аутентификатора',hint:'Google Authenticator, 1Password, Aegis…',button:'Кіру / Войти'},
};
const ERRORS:Record<string,string>={
 INVALID_EMAIL:'Email дұрыс емес. / Проверьте email.',
 INVALID_CODE:'6 цифр енгізіңіз. / Введите 6 цифр.',
 WRONG_CODE:'Код қате немесе ескірген. / Код неверный или устарел.',
 LOGIN_RESTART:'Уақыт өтті, қайта бастаңыз. / Время вышло, начните заново.',
 UNAVAILABLE:'Код жіберілмеді, кейінірек көріңіз. / Не удалось отправить код, попробуйте позже.',
};

/** No token ever reaches this component; the server keeps state in HttpOnly cookies. */
export function AdminLoginForm(){
 const [step,setStep]=useState<Step>('email');
 const [value,setValue]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  setBusy(true);setError(null);
  try{
   const payload=step==='email'?{step,email:value,locale:'ru'}:{step,code:value.replace(/\s/g,'')};
   const response=await fetch('/api/auth/login',{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify(payload),
   });
   const body=await response.json().catch(()=>({})) as {next?:string;code?:string};
   if(response.status===200&&body.next==='code'){setStep('code');setValue('');}
   else if(response.status===200&&body.next==='totp'){setStep('totp');setValue('');}
   else if(response.status===200&&body.next==='/moderation'){window.location.replace('/moderation');return;}
   else{
    if(body.code==='LOGIN_RESTART'){setStep('email');setValue('');}
    setError(ERRORS[body.code??'']??ERRORS.UNAVAILABLE);
   }
  }catch{setError(ERRORS.UNAVAILABLE);}
  setBusy(false);
 }
 const text=TEXT[step];
 return <form onSubmit={submit} noValidate style={{display:'grid',gap:12,marginTop:16}}>
  <label htmlFor="admin-login-input">{text.label}</label>
  <input id="admin-login-input" key={step} autoFocus
   type={step==='email'?'email':'text'}
   inputMode={step==='email'?'email':'numeric'}
   autoComplete={step==='email'?'username':'one-time-code'}
   maxLength={step==='email'?254:7} required value={value}
   onChange={event=>setValue(event.target.value)}
   aria-describedby="admin-login-hint"
   style={{padding:'10px 12px',borderRadius:10,border:'1px solid #c9ced6',fontSize:16}}/>
  <small id="admin-login-hint" style={{marginTop:0,borderTop:0,paddingTop:0}}>{text.hint}</small>
  <button type="submit" disabled={busy||!value.trim()}
   style={{padding:'10px 16px',borderRadius:10,cursor:busy?'wait':'pointer'}}>
   {busy?'…':text.button}
  </button>
  {error&&<p role="alert">{error}</p>}
 </form>;
}
