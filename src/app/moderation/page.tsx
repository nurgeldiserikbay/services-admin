import {cookies,headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {ModerationQueue} from '@/components/ModerationQueue';
import {AdminLogoutButton} from '@/components/AdminLogoutButton';
import {moderationCsrfToken} from '@/lib/admin-moderation-csrf.server';
import {ADMIN_SESSION_COOKIE,openAdminSession,readUniqueAdminCookie} from '@/lib/admin-session.server';
import {fetchAdminModerationCases} from '@/lib/admin-backend.server';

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
 if(!bearer)notFound();
 const result=await fetchAdminModerationCases(bearer);
 if(!result)notFound();
 return <main style={{minHeight:'100vh',padding:'clamp(16px,4vw,48px)'}}>
   <div style={{display:'flex',justifyContent:'flex-end',marginBottom:16}}><AdminLogoutButton/></div>
   <ModerationQueue items={result.items} decisionCsrf={process.env.SERVICES_ADMIN_ENABLE_MODERATION_DECISIONS==='enabled'?moderationCsrfToken(sealed):null} offerDecisionCsrf={process.env.SERVICES_ADMIN_ENABLE_OFFER_MODERATION_DECISIONS==='enabled'?moderationCsrfToken(sealed):null}/>
 </main>;
}
