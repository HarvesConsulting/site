import { aggregate, makeSession, validSession, secureEqual, sameOrigin, periodRange, SOURCES } from '../lib/analytics-core.mjs';
import { store, configured } from '../lib/analytics-store.mjs';

const flags='; Path=/; HttpOnly; Secure; SameSite=Strict';
export function adminHandler({db=store,env=process.env,now=()=>new Date()}={}) {
  return async (req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    res.setHeader('X-Content-Type-Options','nosniff');
    const secret=env.HARVEST_ADMIN_SECRET;
    if(typeof secret!=='string'||secret.length<32)return res.status(503).json({error:'unconfigured'});
    if(req.method==='POST'){
      if(!sameOrigin(req))return res.status(403).json({error:'origin'});
      if(Number(req.headers['content-length'])>2048)return res.status(413).json({error:'body'});
      let body;
      try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return res.status(400).json({error:'body'});}
      if(body?.action==='logout'){
        res.setHeader('Set-Cookie','harvest_admin=; Max-Age=0'+flags);
        return res.status(200).json({ok:true});
      }
      if(body?.action!=='login'||typeof body.secret!=='string'||body.secret.length>512||!secureEqual(body.secret,secret))
        return res.status(401).json({error:'unauthorized'});
      res.setHeader('Set-Cookie',['harvest_admin='+makeSession(secret,now().getTime())+'; Max-Age=28800'+flags,
        'harvest_internal=1; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Lax']);
      return res.status(200).json({ok:true});
    }
    if(req.method!=='GET') return res.status(405).json({error:'method'});
    if(!validSession(req,secret,now().getTime()))return res.status(401).json({error:'unauthorized'});
    if(!configured(env))return res.status(503).json({error:'unconfigured'});
    const range=periodRange(req.query?.period||'30',now()), source=req.query?.source||'all';
    if(!range||(source!=='all'&&!SOURCES.includes(source)))return res.status(400).json({error:'invalid_filter'});
    try {return res.status(200).json(aggregate(await db.read(range),range,source));}
    catch{return res.status(503).json({error:'storage_unavailable'});}
  };
}
export default adminHandler();
