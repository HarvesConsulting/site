export default function handler(req,res) {
  if (!['GET','HEAD'].includes(req.method)) return res.status(405).end();
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Location','https://pesticides2.vercel.app/');
  return res.status(302).end();
}
