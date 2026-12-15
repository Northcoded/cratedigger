'use strict';
const store=()=>import('./radar/lib/store.mjs');
const key=n=>String(n||'').normalize('NFKC').trim().toLowerCase();
const fonts=['system-ui','Georgia','monospace'],effects=['none','photocopy','analogue','chrome','holographic','film','print','psychedelic'];
function validate(x){
 if(!x||typeof x!=='object')throw Error('Identity required');
 const out={};for(const k of ['accent','background','foreground']){if(typeof x[k]!=='string'||!/^#[0-9a-f]{6}$/i.test(x[k]))throw Error('Invalid '+k);out[k]=x[k];}
 if(!fonts.includes(x.font)||!effects.includes(x.effect))throw Error('Invalid design token');
 return {...out,font:x.font,effect:x.effect};
}
async function list(){const S=await store();return S.getKv('music:artist-identities:v1',{});}
async function change(b){
 const name=key(b.name);if(!name||name.length>300||['__proto__','constructor','prototype'].includes(name))throw Error('Invalid artist');
 const S=await store(),data=Object.assign(Object.create(null),S.getKv('music:artist-identities:v1',{}));
 if(b.action==='reset')delete data[name];else if(b.action==='approve'){if(!Object.hasOwn(data,name)&&Object.keys(data).length>=2000)throw Error('Identity limit reached');data[name]={...validate(b.identity),updatedAt:Date.now()};}else throw Error('Invalid action');
 S.setKv('music:artist-identities:v1',data);return {identities:data};
}
module.exports={list,change,validate};