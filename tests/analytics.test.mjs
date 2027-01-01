import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { acceptedEvent, aggregate, dayKey, periodRange, makeSession, validSession } from '../lib/analytics-core.mjs';
import { eventHandler } from '../api/analytics.js';
import { adminHandler } from '../api/admin-analytics.js';

const env={HARVEST_ANALYTICS_ENABLED:'1',HARVEST_ANALYTICS_PROJECT_ID:'example-test',HARVEST_FIREBASE_SERVICE_ACCOUNT:'mock-only',HARVEST_ADMIN_SECRET:'this-is-a-mock-secret-for-unit-tests-only'};
const now=()=>new Date('2027-01-01T12:00:00Z');
const request=(method,body,query={},cookies='')=>({method,body,query,headers:{host:'example.test',origin:'https://example.test','sec-fetch-site':'same-origin','user-agent':'Mobile Safari',cookie:cookies}});
function response(){return{headers:{},statusCode:0,setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(d){this.data=d;return this;}}}
function mockStore(){
 const rows=new Map();
 return {rows,reads:0,async record(r){let a=rows.get(r.id);if(!a){a={day:r.day,source:r.source,visitorKey:r.visitorKey,persistent:r.persistent,events:{},pages:{}};rows.set(r.id,a);}
 a.events[r.event]=(a.events[r.event]||0)+1;if(r.event==='page_view')a.pages[r.page]=(a.pages[r.page]||0)+1;},
 async read(range){this.reads++;return [...rows.values()].filter(a=>a.day>=range.start&&a.day<=range.end);}};
}
const visitor='0123456789abcdef0123456789abcdef', second='1234567890abcdef1234567890abcdef';
const event=(source,event,visitorId=visitor,persistent=true)=>({source,event,page:'uk_home',visitor:visitorId,persistent});
async function send(handler,r){const res=response();await handler(r,res);return res;}

test('Kyiv day and period boundaries',()=>{
 assert.equal(dayKey(new Date('2026-12-31T22:10:00Z')),'2027-01-01');
 assert.deepEqual(periodRange(7,now()),{start:'2026-12-26',end:'2027-01-01',days:7});
 assert.equal(periodRange(365),null);
});
test('accepted events use only allowlisted data; ID hashed and no raw personal fields',()=>{
 const normalized=acceptedEvent({...event('tiktok','page_view'),email:'not retained'},now());
 assert.equal(normalized.day,'2027-01-01');assert.notEqual(normalized.visitorKey,visitor);
 assert.equal(normalized.email,undefined);assert.equal(acceptedEvent(event('invalid','page_view'),now()),null);
 assert.equal(acceptedEvent(event('tiktok','inquiry_submitted'),now()),null);
});
test('ingestion, admin auth, filtering, unique browsers and administrator exclusion',async()=>{
 const db=mockStore(),ingest=eventHandler({db,env,now}),admin=adminHandler({db,env,now});
 let r=await send(admin,request('GET',null,{period:7}));assert.equal(r.statusCode,401);assert.equal(db.reads,0);
 r=await send(admin,request('POST',{action:'login',secret:'wrong'}));assert.equal(r.statusCode,401);
 const badOrigin=request('POST',{action:'login',secret:env.HARVEST_ADMIN_SECRET});badOrigin.headers.origin='https://foreign.test';
 assert.equal((await send(admin,badOrigin)).statusCode,403);
 r=await send(admin,request('POST',{action:'login',secret:env.HARVEST_ADMIN_SECRET}));assert.equal(r.statusCode,200);
 const cookie=r.headers['Set-Cookie'].map(x=>x.split(';')[0]).join('; ');
 assert.match(r.headers['Set-Cookie'][0],/HttpOnly; Secure; SameSite=Strict/);
 for(const payload of [event('tiktok','page_view'),event('tiktok','page_view'),event('tiktok','frai_click'),event('tiktok','inquiry_form_click'),event('instagram','page_view'),event('instagram','crop_protection_click'),event('tiktok','page_view',second,false)])
 assert.equal((await send(ingest,request('POST',payload))).statusCode,200);
 assert.equal((await send(ingest,request('POST',event('tiktok','page_view'),{},cookie))).data.excluded,true);
 assert.equal((await send(ingest,request('POST',event('tiktok','page_view'),{},'harvest_internal=1'))).data.excluded,true);
 const dnt=request('POST',event('tiktok','page_view'));dnt.headers.dnt='1';
 assert.equal((await send(ingest,dnt)).data.excluded,true);
 const foreign=request('POST',event('tiktok','page_view'));foreign.headers.origin='https://other.test';
 assert.equal((await send(ingest,foreign)).statusCode,403);
 assert.equal((await send(ingest,request('POST',event('tiktok','fake')))).statusCode,400);
 r=await send(admin,request('GET',null,{period:7,source:'all'},cookie));assert.equal(r.statusCode,200);
 assert.equal(r.data.totals.views,4);assert.equal(r.data.totals.visitors,1);
 assert.equal(r.data.totals.programClicks,2);assert.equal(r.data.totals.formClicks,1);assert.equal(r.data.totals.programVisitors,1);
 assert.equal(r.data.daily.length,7);assert.equal(r.data.daily.at(-1).views,4);
 r=await send(admin,request('GET',null,{period:7,source:'tiktok'},cookie));assert.equal(r.data.totals.views,3);assert.equal(r.data.totals.programClicks,1);assert.equal(r.data.totals.formClicks,1);
 assert.equal(r.data.channels.find(c=>c.source==='instagram').views,1);
 assert.equal(r.headers['Cache-Control'],'private, no-store');
});
test('unconfigured and expired credentials fail closed; no database access',async()=>{
 const db=mockStore(),ingest=eventHandler({db,env:{},now}),admin=adminHandler({db,env:{},now});
 assert.equal((await send(ingest,request('POST',event('tiktok','page_view')))).statusCode,503);
 assert.equal((await send(admin,request('GET',null))).statusCode,503);
 assert.equal(db.rows.size,0);assert.equal(db.reads,0);
 const signed=makeSession(env.HARVEST_ADMIN_SECRET,now().getTime());
 assert.equal(validSession(request('GET',null,{},'harvest_admin='+signed),env.HARVEST_ADMIN_SECRET,now().getTime()+9*3600000),false);
 assert.equal(validSession(request('GET',null,{},'harvest_admin='+signed+'x'),env.HARVEST_ADMIN_SECRET,now().getTime()),false);
});
test('browser attribution and clicks preserve native navigation; all public content pages instrumented',async()=>{
 const script=fs.readFileSync(new URL('../public/analytics.js',import.meta.url),'utf8');
 const sent=[],handlers={};
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)}};
 const sessionStorage=storage(),localStorage=storage();
 const run=(href,ref='',ua='Safari')=>{
  const location=new URL(href);
  vm.runInNewContext(script,{URL,URLSearchParams,Blob,location,crypto:webcrypto,sessionStorage,localStorage,
   document:{referrer:ref,addEventListener:(type,handler)=>{handlers[type]=handler;}},
   navigator:{userAgent:ua,sendBeacon:(url,blob)=>{sent.push({url,blob});return true;}}});
 };
 run('https://example.test/?utm_source=tiktok','');
 const link={href:'https://fertilizer-calculator-swart.vercel.app/',dataset:{event:'frai_click'}};
 handlers.click({type:'click',target:{closest:()=>link}});
 assert.equal(link.href,'https://fertilizer-calculator-swart.vercel.app/');
 run('https://example.test/programs','https://example.test/');
 const form={href:'https://harvest-ovochi.knowingiris5.chatgpt.site/contact',dataset:{}};
 handlers.click({type:'click',target:{closest:()=>form}});
 const records=await Promise.all(sent.map(async v=>JSON.parse(await v.blob.text())));
 assert.deepEqual(records.map(r=>[r.source,r.event,r.page]),[['tiktok','page_view','uk_home'],['tiktok','frai_click','uk_home'],['tiktok','page_view','uk_programs'],['tiktok','inquiry_form_click','uk_programs']]);
 assert.equal(new Set(records.map(r=>r.visitor)).size,1);
 run('https://example.test/en?utm_source=instagram');assert.equal(JSON.parse(await sent.at(-1).blob.text()).source,'instagram');
 const paths=['index','en','author','contact','programs','services','smart-irrigation',...['author','contact','programs','services','smart-irrigation'].map(p=>'en/'+p)];
 for(const path of paths)assert.match(fs.readFileSync(new URL('../public/'+path+'.html',import.meta.url),'utf8'),/src="\/analytics\.js\?v=1"/);
 assert.doesNotMatch(fs.readFileSync(new URL('../public/admin.html',import.meta.url),'utf8'),/src="\/analytics\.js/);
 assert.doesNotMatch(fs.readFileSync(new URL('../public/tiktok-test.html',import.meta.url),'utf8'),/src="\/analytics\.js/);
});
