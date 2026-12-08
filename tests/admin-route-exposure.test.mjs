import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

// Temporary deny-by-default release gate. Update this allowlist only after
// a reviewed, authenticated admin BFF + MFA + CSRF integration is tested.
const root=fileURLToPath(new URL('../src/app/',import.meta.url));
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
 const path=join(dir,entry.name);
 return entry.isDirectory()?walk(path):[path];
});

test('no privileged admin HTTP route is accidentally mounted',()=>{
 const routes=walk(root)
  .filter(path=>/^(route|page)\.(tsx?|jsx?)$/.test(path.split(/[\\/]/).at(-1)))
  .map(path=>relative(root,path).replaceAll('\\','/')).sort();
 assert.deepEqual(routes,[
  'api/auth/login/route.ts',
  'api/auth/logout/route.ts',
  'api/health/route.ts',
  'api/moderation/cases/[id]/claim/route.ts',
  'api/moderation/cases/[id]/decision/route.ts',
  'api/moderation/cases/[id]/offer-advance/route.ts',
  'api/moderation/cases/[id]/offer-decision/route.ts',
  'api/moderation/cases/route.ts',
  'api/moderation/reviews/[id]/decision/route.ts',
  'login/page.tsx',
  'moderation/page.tsx',
  'page.tsx',
 ],
  'A new admin page/API route requires an explicit security review and allowlist update');
});

test('privileged routes stay explicitly disabled without an approved BFF rollout',()=>{
 for(const route of [
  'api/auth/login/route.ts',
  'api/auth/logout/route.ts',
  'api/moderation/cases/[id]/claim/route.ts',
  'api/moderation/cases/route.ts',
  'api/moderation/cases/[id]/decision/route.ts',
  'api/moderation/cases/[id]/offer-advance/route.ts',
  'api/moderation/cases/[id]/offer-decision/route.ts',
  'api/moderation/reviews/[id]/decision/route.ts',
  'login/page.tsx',
  'moderation/page.tsx',
 ]){
  const source=readFileSync(join(root,route),'utf8');
  assert.match(source,/SERVICES_ADMIN_ENABLE_MODERATION_BFF/);
  assert.match(source,/!==\s*'enabled'/);
  assert.match(source,/openAdminSession/);
  assert.doesNotMatch(source,/NEXT_PUBLIC_SERVICES_ADMIN_ENABLE_MODERATION_BFF/);
 }
});

test('the only unauthenticated API endpoint remains a minimal liveness probe',()=>{
 const source=readFileSync(join(root,'api/health/route.ts'),'utf8');
 assert.match(source,/export function GET\(\)/);
 assert.match(source,/export function HEAD\(\)/);
 assert.doesNotMatch(source,/DATABASE_URL|REDIS_URL|adminBearer|Authorization|process\.env|fetch\s*\(/i);
});


test('private moderation API denies cross-origin requests even without fetch metadata',()=>{
 const source=readFileSync(join(root,'api/moderation/cases/route.ts'),'utf8');
 assert.match(source,/request\.headers\.get\('origin'\)/);
 assert.match(source,/origin!==null&&origin!==request\.nextUrl\.origin/);
 assert.match(source,/site!==null&&site!=='same-origin'&&site!=='none'/);
 assert.match(source,/'Vary':'Cookie, Origin, Sec-Fetch-Site'/);
});

test('offer advance remains independently gated and requires session and CSRF',()=>{
 const source=readFileSync(join(root,'api/moderation/cases/[id]/offer-advance/route.ts'),'utf8');
 assert.match(source,/SERVICES_ADMIN_ENABLE_OFFER_MODERATION_ADVANCE!=='enabled'/);
 assert.match(source,/origin!==request\.nextUrl\.origin/);
 assert.match(source,/verifyModerationCsrf\(sealed,/);
 assert.match(source,/bytes>256/);
 assert.match(source,/fetchAdminModerationCases\(bearer\)/);
 assert.match(source,/submitOfferReviewAdvance\(/);
});

test('review decision stays default-off with cookie, CSRF, strict origin and bounded payload',()=>{
 const source=readFileSync(join(root,'api/moderation/reviews/[id]/decision/route.ts'),'utf8');
 assert.match(source,/SERVICES_ADMIN_ENABLE_REVIEW_MODERATION_DECISIONS!=='enabled'/);
 assert.match(source,/origin!==request\.nextUrl\.origin/);
 assert.match(source,/readUniqueAdminCookie/);
 assert.match(source,/verifyModerationCsrf\(sealed,/);
 assert.match(source,/bytes>256/);
 assert.match(source,/Number\(length\)!==bytes/);
 assert.match(source,/validReviewModerationBody\(body\)/);
 assert.match(source,/submitReviewModeration\(/);
 assert.doesNotMatch(source,/export (?:async )?function GET/);
});

test('review reason strict mode and UI preserve mandatory hide selection',()=>{
 const source=readFileSync(join(root,'api/moderation/reviews/[id]/decision/route.ts'),'utf8');
 assert.match(source,/SERVICES_ADMIN_REQUIRE_REVIEW_MODERATION_REASON==='enabled'/);
 assert.ok(source.includes('new Set(keys).size!==keys.length'));
 const component=readFileSync(new URL('../src/components/AdminReviewQueue.tsx',import.meta.url),'utf8');
 assert.ok(component.includes("action==='HIDE'&&!hideReason"));
 assert.ok(component.includes("action==='PUBLISH'?'POLICY_COMPLIANT'"));
 assert.ok(component.includes('reason_code:reason'));
});

test('admin login is pre-auth but strictly same-origin, JSON-only and keeps secrets in sealed cookies',()=>{
 const source=readFileSync(join(root,'api/auth/login/route.ts'),'utf8');
 assert.match(source,/SERVICES_ADMIN_ENABLE_LOGIN!=='enabled'/);
 assert.match(source,/!origin\|\|origin!==request\.nextUrl\.origin/);
 assert.match(source,/site!==null&&site!=='same-origin'/);
 assert.match(source,/application\\\/json/);
 assert.match(source,/Number\(length\)>512/);
 assert.match(source,/trustedAdminNetworkProof\(request\.headers\.get\('x-services-network-proof'\)/);
 assert.match(source,/sealAdminLoginState\(/);
 assert.match(source,/httpOnly:true,secure:true,sameSite:'strict'/);
 // The browser only learns the next step, never a challenge id or token.
 assert.doesNotMatch(source,/reply\(200,\{[^}]*(?:challenge|token|session)/i);
 assert.doesNotMatch(source,/NEXT_PUBLIC_/);
});

test('taking a case needs the admin session, CSRF and an exact same-origin POST',()=>{
 const source=readFileSync(join(root,'api/moderation/cases/[id]/claim/route.ts'),'utf8');
 assert.match(source,/!origin\|\|origin!==request\.nextUrl\.origin/);
 assert.match(source,/verifyModerationCsrf\(sealed,request\.headers\.get\('x-services-admin-csrf'\)\)/);
 assert.match(source,/claimAdminModerationCase\(bearer,id\)/);
});
