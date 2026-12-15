'use strict';
// Music's same-origin bridge to the private Chameleon service.
const base=process.env.CHAMELEON_URL||'';
const token=process.env.CHAMELEON_API_TOKEN||'';
const enabled=()=>Boolean(base&&token);
async function request(path,{method='GET',data,screenshot=false}={}){
 if(!enabled())return {status:503,data:{error:'Chameleon is not configured. Set CHAMELEON_URL and CHAMELEON_API_TOKEN in Music.'}};
 let url;
 try{url=new URL(path,base.endsWith('/')?base:base+'/');if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Bad worker URL');}catch{return {status:503,data:{error:'Invalid Chameleon URL'}}}
 try{
  const resp=await fetch(url,{method,headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(screenshot?15000:20000),redirect:'error'});
  if(screenshot){
   if(!resp.ok)return {status:resp.status,data:{error:'Screenshot unavailable'}};
   const limit=4*1024*1024;const size=Number(resp.headers.get('content-length')||0);
   if(size>limit)return {status:413,data:{error:'Screenshot too large'}};
   const buf=Buffer.from(await resp.arrayBuffer());if(buf.length>limit)return {status:413,data:{error:'Screenshot too large'}};
   return {status:200,buffer:buf};
  }
  const raw=await resp.text();
  if(raw.length>100000)return {status:502,data:{error:'Oversized worker response'}};
  let result;try{result=JSON.parse(raw)}catch{return {status:502,data:{error:'Invalid worker response'}}}
  return {status:resp.status,data:result};
 }catch(e){return {status:502,data:{error:'Chameleon unavailable: '+String(e.message||e).slice(0,160)}}}
}
const validID=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id||'');
module.exports={request,validID,enabled};
