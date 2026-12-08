import {cookies,headers} from 'next/headers';
import {notFound,redirect} from 'next/navigation';
import {AdminReviewQueue} from '@/components/AdminReviewQueue';
import {ModerationQueue} from '@/components/ModerationQueue';
import {OpenCaseQueue} from '@/components/OpenCaseQueue';
import {AdminLogoutButton} from '@/components/AdminLogoutButton';
import {moderationCsrfToken} from '@/lib/admin-moderation-csrf.server';
import {ADMIN_SESSION_COOKIE,openAdminSession,readUniqueAdminCookie} from '@/lib/admin-session.server';
import {fetchAdminModerationCases,fetchAdminModerationQueue,fetchAdminOfferDetail,fetchAdminReviewQueue,type OfferReviewDetail} from '@/lib/admin-backend.server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;

/**
 * Private server-rendered workspace. Authentication is server-only:
 * no bearer is passed into HTML, client props, or browser-side fetches.
 * Backend independently enforces current MFA, session and scope grants.
 */
export default async function ModerationPage(){
 if(process.env.SERVICES_ADMIN_ENABLE_MODERATION_BFF!=='enabled')notFound();
 const requestHeaders=await headers();
 const site=requestHeaders.get('sec-fetch-site');
 // Browser document navigations do not require an Origin header. Reject
 // origin-bearing requests rather than trusting proxy-controlled host values.
 if(requestHeaders.has('origin')||
    (site!==null&&site!=='same-origin'&&site!=='none'))notFound();
 const store=await cookies();
 const sealed=readUniqueAdminCookie(requestHeaders.get('cookie'),store.get(ADMIN_SESSION_COOKIE)?.value);
 const bearer=openAdminSession(sealed);
 // Signed out (or the 15-minute session ended): go to sign-in when it is enabled.
 if(!bearer&&process.env.SERVICES_ADMIN_ENABLE_LOGIN==='enabled')redirect('/login');
 if(!bearer)notFound();
 const result=await fetchAdminModerationCases(bearer);
 // Shared queue is shown only to staff holding the queue grant.
 const openQueue=await fetchAdminModerationQueue(bearer);
 const reviewQueue=process.env.SERVICES_ADMIN_ENABLE_REVIEW_QUEUE==='enabled'?await fetchAdminReviewQueue(bearer):null;
 if(!result&&!reviewQueue)notFound();
 const offerDecisionEnabled=process.env.SERVICES_ADMIN_ENABLE_OFFER_MODERATION_DECISIONS==='enabled';
 const offerAdvanceEnabled=process.env.SERVICES_ADMIN_ENABLE_OFFER_MODERATION_ADVANCE==='enabled';
 const offerDetails:Record<string,OfferReviewDetail>={};
 if((offerDecisionEnabled||offerAdvanceEnabled)&&process.env.SERVICES_ADMIN_ENABLE_OFFER_MODERATION_DETAIL==='enabled'){
  const cases=(result?.items??[]).filter(item=>item.subjectKind==='offer'&&((offerDecisionEnabled&&item.state==='decision')||(offerAdvanceEnabled&&(item.state==='triage'||item.state==='in_review'))));
  // Bounded concurrent server-only requests; an unavailable detail never enables a decision.
  for(let offset=0;offset<cases.length;offset+=5){
   await Promise.all(cases.slice(offset,offset+5).map(async item=>{
    const detail=await fetchAdminOfferDetail(bearer,item.id);
    if(detail?.state===item.state)offerDetails[item.id]=detail;
   }));
  }
 }
 return <main style={{minHeight:'100vh',padding:'clamp(16px,4vw,48px)'}}>
   <div style={{display:'flex',justifyContent:'flex-end',marginBottom:16}}><AdminLogoutButton/></div>
   {openQueue&&<OpenCaseQueue items={openQueue.items} csrf={moderationCsrfToken(sealed)}/>}
   {!result&&reviewQueue&&<h1>Пікірлер модерациясы / Модерация отзывов</h1>}
   {result&&<ModerationQueue items={result.items} decisionCsrf={process.env.SERVICES_ADMIN_ENABLE_MODERATION_DECISIONS==='enabled'?moderationCsrfToken(sealed):null} offerDecisionCsrf={offerDecisionEnabled?moderationCsrfToken(sealed):null} offerAdvanceCsrf={offerAdvanceEnabled?moderationCsrfToken(sealed):null} offerDetails={offerDetails}/>}
   {reviewQueue&&<AdminReviewQueue items={reviewQueue.items} csrf={process.env.SERVICES_ADMIN_ENABLE_REVIEW_MODERATION_DECISIONS==='enabled'?moderationCsrfToken(sealed):null}/>}
 </main>;
}
