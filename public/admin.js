(() => {
 const $=id=>document.getElementById(id);
 const fmt=n=>new Intl.NumberFormat('uk-UA').format(Number(n)||0);
 const sources={all:'Усі джерела',tiktok:'TikTok',instagram:'Instagram',facebook:'Facebook',youtube:'YouTube',telegram:'Telegram',google:'Google',direct:'Прямі переходи',other:'Інші'};
 const programs={crop_protection_click:'Crop Protection',frai_click:'Frai · калькулятор добрив',disease_forecaster_click:'Tomato Disease Forecaster',irrigation_app_click:'Розумний полив'};
 const contacts={inquiry_form_click:'Перехід до форми заявки',consultation_click:'Консультації',irrigation_click:'Обладнання SmartIrrigation',phone_click:'Телефон',email_click:'Email',instagram_click:'Instagram',catalog_download:'PDF-каталог'};
 const pages={home:'Головна',services:'Послуги','smart-irrigation':'Розумний полив',programs:'Програми',author:'Про агронома',contact:'Контакти'};
 function row(body,values,selected=false){const tr=document.createElement('tr');if(selected)tr.className='selected';for(const v of values){const td=document.createElement('td');td.textContent=v;tr.append(td);}body.append(tr);}
 function table(id,rows){const target=$(id);target.replaceChildren();for(const r of rows)row(target,r);}
 function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
 function buildLink(){const url=new URL('/',location.origin);url.searchParams.set('utm_source',$('link-source').value);url.searchParams.set('utm_medium','bio');url.searchParams.set('utm_campaign','organic');$('bio-link').value=url.href;}
 $('link-source').addEventListener('change',buildLink);buildLink();
 $('copy-link').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('bio-link').value);$('copy-status').textContent='Посилання скопійовано.';}catch{$('bio-link').select();$('copy-status').textContent='Скопіюй виділене посилання вручну.';}});
 function render(data){
  const {totals:t,range,source,channels,daily}=data;
  $('range-heading').textContent=sources[source]+' · '+range.start+' — '+range.end;
  $('views').textContent=fmt(t.views);$('visitors').textContent=fmt(t.visitors);
  $('program-clicks').textContent=fmt(t.programClicks);$('form-clicks').textContent=fmt(t.formClicks);$('contact-clicks').textContent=fmt(t.contactClicks);
  $('conversion').textContent=t.visitors?new Intl.NumberFormat('uk-UA',{style:'percent',maximumFractionDigits:1}).format(t.programVisitors/t.visitors):'—';
  $('total-label').textContent=fmt(t.views)+' переглядів';
  const trend=$('trend');trend.replaceChildren();const max=Math.max(1,...daily.map(x=>x.views));
  for(const d of daily){const bar=document.createElement('div');bar.className='trend-bar';bar.style.height=Math.max(1,Math.round(d.views/max*150))+'px';bar.title=d.day+': '+fmt(d.views);trend.append(bar);}
  trend.setAttribute('aria-label',daily.map(d=>d.day+': '+fmt(d.views)).join('; '));
  table('days',[...daily].reverse().map(d=>[d.day,fmt(d.views),fmt(d.visitors),fmt(d.programClicks),fmt(d.formClicks)]));
  const body=$('channels');body.replaceChildren();for(const r of channels)row(body,[sources[r.source],fmt(r.views),fmt(r.visitors),fmt(r.programClicks),fmt(r.contactClicks),fmt(r.formClicks)],r.source===source);
  table('programs',Object.entries(programs).map(([k,v])=>[v,fmt(t.events[k])]));
  table('contacts',Object.entries(contacts).map(([k,v])=>[v,fmt(t.events[k])]));
  table('pages',Object.entries(t.pages).sort((a,b)=>b[1]-a[1]).map(([key,value])=>[pages[key.slice(3)]||key,key.startsWith('en_')?'EN':'UA',fmt(value)]));
  $('login').hidden=true;$('data').hidden=false;$('logout').hidden=false;
 }
 let seq=0;
 async function load(){
  const token=++seq;$('refresh').disabled=true;status('Завантажуємо статистику…');
  try{
   const p=new URLSearchParams({period:$('period').value,source:$('source').value});
   const r=await fetch('/api/admin-analytics?'+p,{cache:'no-store'});
   if(token!==seq)return;
   if(r.status===401){$('data').hidden=true;$('logout').hidden=true;$('login').hidden=false;status('Увійди, щоб переглянути статистику.');return;}
   const data=await r.json();
   if(token!==seq)return;
   if(!r.ok){
     if(data.error==='unconfigured'){status('Аналітика ще не підключена. Потрібні захищені налаштування сервера у Vercel.',true);}
     else{status('Не вдалося отримати дані. Спробуй коротший період або перевір підключення окремого сховища.',true);}
     return;
   }
   render(data);
   status('Оновлено: '+new Intl.DateTimeFormat('uk-UA',{timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date()));
  }catch{if(token===seq)status('Не вдалося з’єднатися із сервером. Спробуй ще раз.',true);}
  finally{if(token===seq)$('refresh').disabled=false;}
 }
 $('login-form').addEventListener('submit',async e=>{
  e.preventDefault();$('login-button').disabled=true;status('Перевіряємо ключ…');
  const secret=$('secret').value;$('secret').value='';
  try{
   const r=await fetch('/api/admin-analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login',secret})});
   if(r.ok){$('login').hidden=true;$('logout').hidden=false;await load();}
   else status(r.status===401?'Неправильний ключ адміністратора.':'Вхід наразі недоступний. Перевір налаштування сервера.',true);
  }catch{status('Не вдалося увійти. Спробуй ще раз.',true);}
  finally{$('login-button').disabled=false;}
 });
 $('logout').addEventListener('click',async()=>{
  ++seq;
  try{const r=await fetch('/api/admin-analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});if(!r.ok)throw Error();$('data').hidden=true;$('logout').hidden=true;$('login').hidden=false;status('Вийдено. Твої відвідування в цьому браузері, як і раніше, виключені.');}catch{status('Не вдалося вийти. Спробуй ще раз.',true);}
 });
 $('period').addEventListener('change',load);$('source').addEventListener('change',load);$('refresh').addEventListener('click',load);load();
})();
