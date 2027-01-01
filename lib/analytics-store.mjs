// The website uses a dedicated analytics project, never the SmartIrrigation database.
const collectionName = 'harvest_website_analytics_v1';
let cached;
export function configured(env=process.env) {
  return env.HARVEST_ANALYTICS_ENABLED==='1' &&
    Boolean(env.HARVEST_ANALYTICS_PROJECT_ID && env.HARVEST_FIREBASE_SERVICE_ACCOUNT) &&
    typeof env.HARVEST_ADMIN_SECRET==='string' && env.HARVEST_ADMIN_SECRET.length>=32;
}
async function open() {
  if(!configured()) throw new Error('Analytics not configured');
  if(!cached) cached=(async()=>{
    const sa=JSON.parse(process.env.HARVEST_FIREBASE_SERVICE_ACCOUNT);
    if(sa.type!=='service_account'||sa.project_id!==process.env.HARVEST_ANALYTICS_PROJECT_ID||!sa.private_key||!sa.client_email) throw new Error('Dedicated analytics credentials required');
    const { initializeApp, getApps, cert }=await import('firebase-admin/app');
    const { getFirestore, FieldValue }=await import('firebase-admin/firestore');
    const app=getApps().find(x=>x.name==='harvest-website-analytics')||initializeApp({
      credential:cert(sa),projectId:sa.project_id
    },'harvest-website-analytics');
    return {collection:getFirestore(app).collection(collectionName),FieldValue};
  })();
  try{return await cached;}catch(error){cached=undefined;throw error;}
}
export const store={
  async record({id,day,source,event,page,visitorKey,persistent}){
    const {collection,FieldValue}=await open();
    const update={day,source,visitorKey,persistent,events:{[event]:FieldValue.increment(1)}};
    if(event==='page_view')update.pages={[page]:FieldValue.increment(1)};
    await collection.doc(id).set(update,{merge:true});
  },
  async read({start,end}){
    const {collection}=await open();
    const result=await collection.where('day','>=',start).where('day','<=',end).limit(10001).get();
    if(result.size>10000)throw new Error('Period too large');
    return result.docs.map(d=>d.data());
  }
};
