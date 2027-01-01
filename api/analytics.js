import { acceptedEvent, excluded, sameOrigin } from '../lib/analytics-core.mjs';
import { store, configured } from '../lib/analytics-store.mjs';

export function eventHandler({db=store,env=process.env,now=()=>new Date()}={}) {
  return async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST')return res.status(405).json({ok:false});
    if(!sameOrigin(req))return res.status(403).json({ok:false});
    if(excluded(req,env.HARVEST_ADMIN_SECRET)||req.headers.dnt==='1'||req.headers['sec-gpc']==='1'||
      /bot|crawler|spider|headless|preview/i.test(req.headers['user-agent']||''))return res.status(200).json({ok:true,excluded:true});
    if(!configured(env))return res.status(503).json({ok:false,unconfigured:true});
    if(Number(req.headers['content-length'])>2048)return res.status(413).json({ok:false});
    let data;
    try {data=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return res.status(400).json({ok:false});}
    const event=acceptedEvent(data,now());
    if(!event)return res.status(400).json({ok:false});
    try{await db.record(event);return res.status(200).json({ok:true});}
    catch{return res.status(503).json({ok:false});}
  };
}
export default eventHandler();
