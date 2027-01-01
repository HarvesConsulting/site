(() => {
  // Keep native links and the TikTok browser's navigation behavior intact.
  if(navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true)return;
  const sources=['tiktok','instagram','facebook','youtube','telegram','google','direct','other'];
  const aliases={tt:'tiktok',ig:'instagram',fb:'facebook',yt:'youtube',tg:'telegram'};
  const params=new URLSearchParams(location.search);
  const tagged=(params.get('utm_source')||'').trim().toLowerCase();
  let source=aliases[tagged]||tagged;
  if(!sources.includes(source)){
    if(/TikTok|musical_ly|BytedanceWebview|trill/i.test(navigator.userAgent))source='tiktok';
    else if(/Instagram/i.test(navigator.userAgent))source='instagram';
    else if(/FBAN|FBAV/i.test(navigator.userAgent))source='facebook';
    else {
      let ref;
      try{ref=new URL(document.referrer);}catch{}
      if(ref&&ref.origin!==location.origin){
        source=sources.find(s=>!['direct','other'].includes(s)&&ref.hostname.toLowerCase().split('.').some(part=>part===s))||'other';
        if(ref.hostname==='t.co')source='other';
        if(ref.hostname==='t.me')source='telegram';
        if(ref.hostname==='youtu.be')source='youtube';
      }else{
        try{source=sessionStorage.getItem('harvest_traffic_source')||'direct';}catch{source='direct';}
        if(!sources.includes(source))source='direct';
      }
    }
  }
  try{sessionStorage.setItem('harvest_traffic_source',source);}catch{}
  const path=location.pathname.replace(/\.html$/,'').replace(/\/$/,'');
  const english=path==='/en'||path.startsWith('/en/');
  const name=path.replace(/^\/en(?=\/|$)/,'').replace(/^\//,'')||'home';
  const page=(english?'en_':'uk_')+(name==='index'?'home':name);
  if(!['home','services','smart-irrigation','programs','author','contact'].includes(name==='index'?'home':name))return;
  let visitor,persistent=false;
  const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  try{
    visitor=localStorage.getItem('harvest_visitor_v1');
    if(!/^[a-f0-9]{32}$/.test(visitor||'')){visitor=id();localStorage.setItem('harvest_visitor_v1',visitor);}
    persistent=localStorage.getItem('harvest_visitor_v1')===visitor;
  }catch{try{visitor=id();}catch{return;}}
  const events=['crop_protection_click','frai_click','disease_forecaster_click','irrigation_app_click','consultation_click','irrigation_click','inquiry_form_click','phone_click','email_click','instagram_click','catalog_download'];
  function send(event){
    const data=JSON.stringify({source,event,page,visitor,persistent});
    try {
      if(navigator.sendBeacon?.('/api/analytics',new Blob([data],{type:'application/json'})))return;
      fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:data,credentials:'same-origin',keepalive:true}).catch(()=>{});
    }catch{}
  }
  function eventFor(link){
    if(events.includes(link.dataset.event))return link.dataset.event;
    const url=new URL(link.href,location.href);
    if(url.origin==='https://harvest-ovochi.knowingiris5.chatgpt.site'&&/\/(en\/)?contact\/?$/.test(url.pathname))return 'inquiry_form_click';
    if(url.protocol==='mailto:')return 'email_click';
    if(url.protocol==='tel:')return 'phone_click';
    if(url.origin===location.origin&&/\/(en\/)?contact\/?$/.test(url.pathname))return 'consultation_click';
    return null;
  }
  function click(e){
    if(e.type==='auxclick'&&e.button!==1)return;
    const link=e.target.closest?.('a[href]');
    if(!link)return;
    const event=eventFor(link);if(event)send(event);
  }
  document.addEventListener('click',click);
  document.addEventListener('auxclick',click);
  send('page_view');
})();
