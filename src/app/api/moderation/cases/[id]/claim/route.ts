import {NextRequest,NextResponse} from 'next/server';
import {ADMIN_SESSION_COOKIE,openAdminSession,readUniqueAdminCookie} from '@/lib/admin-session.server';
import {verifyModerationCsrf} from '@/lib/admin-moderation-csrf.server';
import {claimAdminModerationCase} from '@/lib/admin-backend.server';
export const runtime='nodejs';export const dynamic='force-dynamic';export const revalidate=0;
const HEADERS={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Cookie, Origin, Sec-Fetch-Site'} as const;
const reply=(status:number,code:string)=>NextResponse.json({code},{status,headers:HEADERS});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Take an open case from the shared queue. Backend checks role, queue grant and MFA. */
export async function POST(request:NextRequest,context:{params:Promise<{id:string}>}){
 if(process.env.SERVICES_ADMIN_ENABLE_MODERATION_BFF!=='enabled')return reply(404,'NOT_FOUND');
 const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
 if(!origin||origin!==request.nextUrl.origin||
    (site!==null&&site!=='same-origin'&&site!=='none'))return reply(404,'NOT_FOUND');
 const sealed=readUniqueAdminCookie(request.headers.get('cookie'),request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
 const bearer=openAdminSession(sealed);
 if(!bearer||!verifyModerationCsrf(sealed,request.headers.get('x-services-admin-csrf')))return reply(404,'NOT_FOUND');
 const {id}=await context.params;
 if(!UUID.test(id)||new URL(request.url).search)return reply(400,'INVALID_REQUEST');
 const result=await claimAdminModerationCase(bearer,id);
 return result==='taken'?reply(200,'TAKEN'):result==='conflict'?reply(409,'CONFLICT'):reply(503,'UNAVAILABLE');
}
