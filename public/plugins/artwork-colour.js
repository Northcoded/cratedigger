/* Local artwork colour extraction. Never changes the global brand palette. */
(() => {
  const cache=new Map(), pending=new WeakMap();
  const fallback='#c5a044';
  function sample(img){
    const key=img.currentSrc||img.src;if(!key)return fallback;
    if(cache.has(key))return cache.get(key);
    let result=fallback;
    try{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=32;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,32,32);
      const data=ctx.getImageData(0,0,32,32).data,bins=new Map();
      for(let i=0;i<data.length;i+=4){
        const [r,g,b,a]=data.subarray(i,i+4),max=Math.max(r,g,b),min=Math.min(r,g,b);
        if(a<200||max<45||min>225||max-min<28)continue;
        const k=[r,g,b].map(v=>Math.floor(v/48)).join(':');
        const v=bins.get(k)||[0,0,0,0,0];v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;v[4]+=(max-min)/255;bins.set(k,v);
      }
      const best=[...bins.values()].sort((a,b)=>(b[3]+b[4])-(a[3]+a[4]))[0];
      if(best)result='#'+best.slice(0,3).map(v=>Math.round(v/best[3]).toString(16).padStart(2,'0')).join('');
    }catch{return fallback;}
    if(cache.size>=160)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
  }
  function apply(root,img){
    if(!root||!img)return;const key=img.currentSrc||img.src;
    if(pending.get(root)===key)return;pending.set(root,key);
    const paint=()=>{if(root.isConnected&&root.contains(img)&&pending.get(root)===key)root.style.setProperty('--art-accent',sample(img));};
    if(img.complete&&img.naturalWidth)paint();else img.addEventListener('load',paint,{once:true});
  }
  function scan(){
    document.querySelectorAll('.dig-feature,.mp-hero,.ap:not([data-artist-signature])').forEach(root=>{
      const img=root.querySelector('.dig-cover img,.ap-tphoto,.ap-cut,.ap-cover img,img');if(img)apply(root,img);
    });
  }
  let queued=false;function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;scan();});}
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
  window.MusicArtworkColour={sample,apply};schedule();
})();
