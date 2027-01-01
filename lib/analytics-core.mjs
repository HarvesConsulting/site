import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const SOURCES = ['tiktok','instagram','facebook','youtube','telegram','google','direct','other'];
export const PROGRAMS = ['crop_protection_click','frai_click','disease_forecaster_click','irrigation_app_click'];
export const CONTACTS = ['consultation_click','irrigation_click','inquiry_form_click','phone_click','email_click','instagram_click','catalog_download'];
export const EVENTS = ['page_view',...PROGRAMS,...CONTACTS];
export const PAGES = ['home','services','smart-irrigation','programs','author','contact'].flatMap(p=>['uk_'+p,'en_'+p]);
const fmt = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'});
export function dayKey(date = new Date()) {
  const parts = Object.fromEntries(fmt.formatToParts(date).map(({type,value})=>[type,value]));
  return [parts.year,parts.month,parts.day].join('-');
}
export function periodRange(period, now = new Date()) {
  const days = Number(period);
  if (![1,7,30,90].includes(days)) return null;
  const end = dayKey(now);
  const start = new Date(end+'T00:00:00Z');
  start.setUTCDate(start.getUTCDate()-days+1);
  return {start:start.toISOString().slice(0,10),end,days};
}
export function cookie(req,name) {
  const item = String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));
  return item?.slice(name.length+1)||'';
}
export function sameOrigin(req) {
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (!host || req.headers['sec-fetch-site']==='cross-site') return false;
  return origin===('https://'+host) || (!origin && req.headers['sec-fetch-site']==='same-origin');
}
export function secureEqual(a,b) {
  const h=x=>createHash('sha256').update(String(x)).digest();
  return timingSafeEqual(h(a),h(b));
}
const sign = (value,secret)=>createHmac('sha256',secret).update('harvest-admin-v1:'+value).digest('base64url');
export function makeSession(secret, now=Date.now()) {
  const expires = String(Math.floor(now/1000)+8*3600);
  return expires+'.'+sign(expires,secret);
}
export function validSession(req,secret,now=Date.now()) {
  if (typeof secret!=='string'||secret.length<32) return false;
  const [expires,sig,...rest] = cookie(req,'harvest_admin').split('.');
  if(rest.length || !/^\d{10}$/.test(expires||'') || !sig || Number(expires)<=Math.floor(now/1000)) return false;
  return secureEqual(sig,sign(expires,secret));
}
export function excluded(req,secret) {
  return cookie(req,'harvest_internal')==='1'||validSession(req,secret);
}
export function acceptedEvent(body,now=new Date()) {
  if(!body || typeof body!=='object'|| Array.isArray(body)) return null;
  const {source,event,page,visitor,persistent}=body;
  if(!SOURCES.includes(source)||!EVENTS.includes(event)||!PAGES.includes(page)||
    typeof visitor!=='string'||!/^([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(visitor)||typeof persistent!=='boolean') return null;
  const visitorKey=createHash('sha256').update(visitor).digest('hex');
  const day=dayKey(now);
  return {id:day+'_'+source+'_'+visitorKey, day,source,event,page,visitorKey,persistent};
}
const count=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?Math.floor(n):0;
function bucket(){ return {visitors:new Set(), engaged:new Set(), events:Object.fromEntries(EVENTS.map(e=>[e,0])),pages:{}} }
function add(b,r) {
  const v=typeof r.visitorKey==='string'&&r.persistent===true?r.visitorKey:null;
  const events=Object.fromEntries(EVENTS.map(e=>[e,count(r.events?.[e])]));
  for(const e of EVENTS)b.events[e]+=events[e];
  if(v&&events.page_view)b.visitors.add(v);
  if(v&&PROGRAMS.some(e=>events[e]>0))b.engaged.add(v);
  for(const p of PAGES)b.pages[p]=(b.pages[p]||0)+count(r.pages?.[p]);
}
function finish(b) {
  const sum=ids=>ids.reduce((n,k)=>n+b.events[k],0);
  const programClicks=sum(PROGRAMS);
  return {views:b.events.page_view,visitors:b.visitors.size,programVisitors:[...b.engaged].filter(v=>b.visitors.has(v)).length,programClicks,
    contactClicks:sum(CONTACTS.filter(e=>e!=='inquiry_form_click')),formClicks:b.events.inquiry_form_click,
    events:b.events,pages:b.pages};
}
export function aggregate(rows,range,source='all') {
  const combined=bucket(),channels=Object.fromEntries(SOURCES.map(s=>[s,bucket()])),daily={};
  for(let d=new Date(range.start+'T00:00:00Z');d.toISOString().slice(0,10)<=range.end;d.setUTCDate(d.getUTCDate()+1)){
    daily[d.toISOString().slice(0,10)]=bucket();
  }
  for(const row of rows){
    if(!SOURCES.includes(row.source)||!daily[row.day])continue;
    add(channels[row.source],row);
    if(source==='all'||source===row.source){add(combined,row);add(daily[row.day],row);}
  }
  return {range,source,totals:finish(combined),channels:SOURCES.map(s=>({source:s,...finish(channels[s])})),
    daily:Object.entries(daily).map(([day,b])=>({day,...finish(b)}))};
}
