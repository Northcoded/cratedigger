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
  // A whole page in the colours of one real picture (the artist page, 2026-12-21): the most present strong colour
  // in it picks the hue; the page's own light or dark stays, so text keeps its contrast. A picture with no real
  // colour in it (black and white) gives a plain neutral page.
  function hueOf(img){
    const c=document.createElement('canvas');c.width=c.height=48;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,48,48);
    const px=x.getImageData(0,0,48,48).data,bins=Array.from({length:12},()=>({w:0,sx:0,sy:0,s:0}));let n=0,vivid=0;
    for(let i=0;i<px.length;i+=4){
      if(px[i+3]<200)continue;n++;
      const r=px[i]/255,g=px[i+1]/255,b=px[i+2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
      if(d<.08||l<.12||l>.9)continue;const s=d/(1-Math.abs(2*l-1));if(s<.25)continue;
      let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360;vivid++;
      const k=bins[Math.floor(h/30)%12],w=s*(1-Math.abs(l-.5));k.w+=w;k.s+=s*w;k.sx+=Math.cos(h*Math.PI/180)*w;k.sy+=Math.sin(h*Math.PI/180)*w;
    }
    if(!n||vivid/n<.06)return{grey:true};
    const k=bins.reduce((a,b)=>b.w>a.w?b:a);
    return{h:Math.round((Math.atan2(k.sy,k.sx)*180/Math.PI+360)%360),s:Math.round(100*k.s/k.w)};
  }
  const lum=c=>{const m=/#([0-9a-f]{6})/i.exec(c||'');if(!m)return 1;const v=parseInt(m[1],16);return((v>>16)*.299+((v>>8)&255)*.587+(v&255)*.114)/255;};
  function varsFor(p,dark){
    if(p.grey)return dark?{'--bg':'#0b0b0c','--side':'#0b0b0c','--panel':'#161618','--hover':'#1f1f22','--line':'#303034','--accent':'#ececec','--accent-soft':'#262628','--on-accent':'#0b0b0c','--artist-glow':'#222225'}
      :{'--bg':'#f4f4f3','--side':'#ebebea','--panel':'#fbfbfa','--hover':'#e6e6e4','--line':'#d6d6d3','--accent':'#333333','--accent-soft':'#e3e3e1','--on-accent':'#ffffff','--artist-glow':'#d9d9d6'};
    const h=p.h,s=p.s,soft=Math.min(s*.45,30),acc=Math.max(40,Math.min(s,80));
    const v=dark?{'--bg':`hsl(${h} ${soft}% 9%)`,'--side':`hsl(${h} ${soft}% 9%)`,'--panel':`hsl(${h} ${soft*.9}% 14%)`,'--hover':`hsl(${h} ${soft*.9}% 18%)`,'--accent':`hsl(${h} ${acc}% 76%)`,'--artist-glow':`hsl(${h} ${Math.min(s*.6,42)}% 22%)`,'--text':'#f4f3f1','--muted':'#c2bfc4','--faint':'#aaa7ae'}
      :{'--bg':`hsl(${h} ${soft}% 95%)`,'--side':`hsl(${h} ${soft}% 91%)`,'--panel':`hsl(${h} ${soft}% 98%)`,'--hover':`hsl(${h} ${soft}% 89%)`,'--accent':`hsl(${h} ${acc}% 30%)`,'--artist-glow':`hsl(${h} ${soft}% 86%)`};
    v['--accent-soft']=`color-mix(in srgb,${v['--accent']} 18%,${v['--bg']})`;v['--line']=`color-mix(in srgb,${v['--accent']} ${dark?22:20}%,${v['--bg']})`;v['--on-accent']=dark?v['--bg']:'#ffffff';
    return v;
  }
  let painted=null;   // {src, els:[...], keys:[...]}
  function unpaint(){if(!painted)return;for(const e of painted.els)for(const k of painted.keys)e.style.removeProperty(k);delete document.documentElement.dataset.artPalette;painted=null;}
  function pagePalette(){
    const root=document.querySelector('.ap[data-art-palette]'),src=root&&root.dataset.artPalette;
    if(!src){unpaint();return;}
    const main=root.closest('.main')||root.parentElement;
    if(painted&&painted.src===src&&painted.els[1]===main)return;
    unpaint();painted={src,els:[document.documentElement,main],keys:[]};const mine=painted;
    const img=new Image();img.decoding='async';
    img.onload=()=>{
      if(painted!==mine||!root.isConnected)return;let p;try{p=hueOf(img);}catch{return;}
      const dark=root.matches('[data-artist-signature]')||lum(getComputedStyle(main).getPropertyValue('--bg').trim())<.4;
      const v=varsFor(p,dark);mine.keys=Object.keys(v);
      for(const e of mine.els)for(const k of mine.keys)e.style.setProperty(k,v[k]);
      document.documentElement.dataset.artPalette=p.grey?'grey':String(p.h);
    };
    img.src=src;
  }
  let queued=false;function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;scan();pagePalette();});}
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
  window.MusicArtworkColour={sample,apply,hueOf,varsFor};schedule();
})();
