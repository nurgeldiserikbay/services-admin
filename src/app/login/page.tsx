import {cookies,headers} from 'next/headers';
import {notFound,redirect} from 'next/navigation';
import {AdminLoginForm} from '@/components/AdminLoginForm';
import {ADMIN_SESSION_COOKIE,openAdminSession,readUniqueAdminCookie} from '@/lib/admin-session.server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;

/** Sign-in screen. Holds no credentials; every step runs in /api/auth/login. */
export default async function AdminLoginPage(){
 if(process.env.SERVICES_ADMIN_ENABLE_MODERATION_BFF!=='enabled'||
    process.env.SERVICES_ADMIN_ENABLE_LOGIN!=='enabled')notFound();
 const requestHeaders=await headers();
 const store=await cookies();
 const sealed=readUniqueAdminCookie(requestHeaders.get('cookie'),store.get(ADMIN_SESSION_COOKIE)?.value);
 if(openAdminSession(sealed))redirect('/moderation');
 return <main className="page">
  <section className="panel" aria-labelledby="login-heading">
   <div className="brand">Services <span>Admin</span></div>
   <h1 id="login-heading">Кіру / Вход</h1>
   <AdminLoginForm/>
  </section>
 </main>;
}
