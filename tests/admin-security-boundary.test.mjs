import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const config=readFileSync(new URL('../next.config.ts',import.meta.url),'utf8');
const page=readFileSync(new URL('../src/app/page.tsx',import.meta.url),'utf8');
const layout=readFileSync(new URL('../src/app/layout.tsx',import.meta.url),'utf8');

test('admin security headers apply to all paths and deny caching/indexing',()=>{
 assert.match(config,/source:\s*['"]\/:path\*['"]/);
 for(const header of ['Cache-Control','X-Robots-Tag','X-Content-Type-Options','Referrer-Policy','X-Frame-Options','Content-Security-Policy']){
  assert.ok(config.includes("key: '"+header+"'"),'missing '+header);
 }
 assert.match(config,/value:\s*'no-store'/);
 assert.match(config,/value:\s*'nosniff'/);
 assert.match(config,/value:\s*'DENY'/);
 assert.match(config,/frame-ancestors 'none'/);
 assert.match(config,/object-src 'none'/);
 assert.match(config,/base-uri 'none'/);
});

test('unimplemented admin UI stays non-indexed and fail-closed',()=>{
 assert.match(layout,/robots:\s*\{index:\s*false/);
 assert.match(page,/force-dynamic/);
 assert.match(page,/Restricted workspace/);
 assert.match(page,/Доступ к данным и операциям не предоставляется/);
 assert.doesNotMatch(page,/localStorage|sessionStorage|dangerouslySetInnerHTML/);
});

test('moderation workspace uses a page heading and server-only authorization gate',()=>{
 const moderation=readFileSync(new URL('../src/app/moderation/page.tsx',import.meta.url),'utf8');
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(queue,/<h1 id="moderation-heading">/);
 assert.match(queue,/aria-labelledby="moderation-heading"/);
 assert.match(moderation,/SERVICES_ADMIN_ENABLE_MODERATION_BFF/);
 assert.match(moderation,/openAdminSession/);
 assert.match(moderation,/fetchAdminModerationCases\(bearer\)/);
 assert.match(moderation,/if\(!result&&!reviewQueue\)notFound\(\)/);
 assert.match(moderation,/if\(!bearer\)notFound\(\)/);
 assert.match(moderation,/SERVICES_ADMIN_ENABLE_REVIEW_QUEUE==='enabled'\?await fetchAdminReviewQueue\(bearer\):null/);
 assert.match(moderation,/reviewQueue&&<AdminReviewQueue items=\{reviewQueue.items\}/);
 assert.doesNotMatch(moderation,/localStorage|sessionStorage|dangerouslySetInnerHTML/);
});

test('moderation loading and error states do not disclose privileged diagnostics',()=>{
 const loading=readFileSync(new URL('../src/app/moderation/loading.tsx',import.meta.url),'utf8');
 const error=readFileSync(new URL('../src/app/moderation/error.tsx',import.meta.url),'utf8');
 assert.match(loading,/role="status"/);
 assert.match(loading,/aria-live="polite"/);
 assert.match(loading,/aria-busy="true"/);
 assert.match(loading,/<h1>/);
 assert.match(error,/^'use client';/);
 assert.match(error,/role="alert"/);
 assert.match(error,/<h1>/);
 assert.match(error,/onClick=\{reset\}/);
 assert.doesNotMatch(loading+'\n'+error,/error\.message|error\.stack|error\.digest|process\.env|Authorization|Bearer|localStorage|sessionStorage|dangerouslySetInnerHTML/);
});

test('moderation filters remain local to already authorized items',()=>{
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(queue,/^'use client';/);
 assert.match(queue,/items\.filter\(/);
 assert.match(queue,/item\.subjectKind===kind/);
 assert.match(queue,/item\.state===state/);
 assert.match(queue,/visible\.map\(/);
 assert.match(queue,/aria-label="Жазба түрі бойынша сүзгі"/);
 assert.match(queue,/aria-label="Жазба күйі бойынша сүзгі"/);
 assert.doesNotMatch(queue,/fetch\(|localStorage|sessionStorage|Authorization|Bearer|dangerouslySetInnerHTML/);
});

test('moderation filter reset and result announcements stay scoped to the current page',()=>{
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(queue,/setQuery\(''\);setKind\('all'\);setState\('all'\);setOrder\('newest'\)/);
 assert.match(queue,/Сүзгілерді тазалау/);
 assert.match(queue,/aria-live="polite"/);
 assert.match(queue,/aria-atomic="true"/);
 assert.match(queue,/visible\.length} \/ \{items\.length}/);
 assert.doesNotMatch(queue,/totalCount|globalCount|fetch\(/);
});

test('moderation date ordering only sorts the already authorized page',()=>{
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(queue,/items\.filter\(/);
 assert.match(queue,/\.sort\(\(a,b\)=>/);
 assert.match(queue,/Date\.parse\(a\.createdAt\)-Date\.parse\(b\.createdAt\)/);
 assert.match(queue,/a\.id\.localeCompare\(b\.id\)/);
 assert.match(queue,/Тіркелген уақыты бойынша сұрыптау/);
 assert.match(queue,/setOrder\('newest'\)/);
 assert.doesNotMatch(queue,/fetch\(|sortBy.*api|localStorage/);
});

test('scrollable moderation table is keyboard focusable with a visible focus ring',()=>{
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../src/components/ModerationQueue.module.css',import.meta.url),'utf8');
 assert.match(queue,/role="region" aria-label="Модерация жазбалары кестесі" tabIndex=\{0\}/);
 assert.match(css,/\.scroll:focus-visible\{/);
 assert.match(css,/outline:3px solid/);
});

test('case ID search only filters the current authorized page and bounds input',()=>{
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(queue,/type="search"/);
 assert.match(queue,/maxLength=\{36\}/);
 assert.match(queue,/autoComplete="off"/);
 assert.match(queue,/query\.trim\(\)\.toLowerCase\(\)/);
 assert.match(queue,/item\.id\.toLowerCase\(\)\.includes\(normalizedQuery\)/);
 assert.match(queue,/setQuery\(''\)/);
 assert.doesNotMatch(queue,/fetch\(|localStorage|sessionStorage/);
});

test('privileged backend transport is restricted to server modules',()=>{
 const transport=readFileSync(new URL('../src/lib/admin-backend.server.ts',import.meta.url),'utf8');
 const session=readFileSync(new URL('../src/lib/admin-session.server.ts',import.meta.url),'utf8');
 const queue=readFileSync(new URL('../src/components/ModerationQueue.tsx',import.meta.url),'utf8');
 assert.match(transport,/^import 'server-only';/);
 assert.match(session,/^import 'server-only';/);
 assert.match(queue,/import type \{ModerationCase,OfferReviewDetail\} from '@\/lib\/admin-backend\.server'/);
 assert.doesNotMatch(queue,/import \{(?:fetchAdminModerationCases|revokeAdminBackendSession)/);
});

test('logout requires exact bounded backend revocation acknowledgement',()=>{
 const transport=readFileSync(new URL('../src/lib/admin-backend.server.ts',import.meta.url),'utf8');
 const revoke=transport.slice(transport.indexOf('export async function revokeAdminBackendSession'),transport.indexOf('export type OfferReviewDetail'));
 assert.match(revoke,/response\.status!==200/);
 assert.match(revoke,/content-type/);
 assert.match(revoke,/Number\(length\)>128/);
 assert.match(revoke,/total\+value\.byteLength>128/);
 assert.match(revoke,/const acknowledgement=new TextDecoder/);
 assert.match(revoke,/acknowledgement\);/);
 assert.doesNotMatch(revoke,/JSON\.parse\(/);
 assert.doesNotMatch(revoke,/return response\.status===200&&/);
});
