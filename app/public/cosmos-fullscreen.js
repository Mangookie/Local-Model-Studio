/* One scene, one canvas: a reversible, viewport-sized view of the existing cosmos. */
(function(root){
  'use strict';
  const DURATION=480, TAP_MS=430, TAU=Math.PI*2;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const ease=t=>t*t*(3-2*t);
  function seed(i){return ((i*16807+93241)%104729)/104729}
  const stars=Array.from({length:104},(_,i)=>({x:seed(i*7+1),y:seed(i*7+2),r:.34+seed(i*7+3)*1.1,t:seed(i*7+4)*TAU,c:i%8}));
  const worlds=[{x:.08,y:.64,r:9,phase:0,ratio:.55},{x:.87,y:.14,r:13,phase:2.1,ratio:.67},{x:.91,y:.75,r:8,phase:4.7,ratio:.48},{x:.39,y:.075,r:6,phase:1.9,ratio:.75}];
  function create(host,{refresh=()=>{},readPreference=()=>false,writePreference=()=>{}}={}){
    let mode='closed',dialog=null,frame=null,placeholder=null,timer=0,paintFrame=0,lastTap=null,started=0,fromProgress=0,decorations=[],disposed=false,restoreAttempted=false;
    const reduced=()=>root.matchMedia?.('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('motion-off');
    // Keep instructions available to assistive technology without visual UI.
    const labels=()=>{if(dialog)dialog.setAttribute('aria-label',document.documentElement.lang?.toLowerCase().startsWith('en')?'Cosmos. Double-click empty space or press Escape to return.':'Вселенная. Дважды нажмите на пустое место или Escape, чтобы вернуться.');};
    function progress(now=performance.now()){
      if(mode==='closed')return 0;
      if(mode==='open')return 1;
      const t=ease(clamp((now-started)/(reduced()?1:DURATION),0,1));
      return mode==='opening'?fromProgress+(1-fromProgress)*t:fromProgress*(1-t);
    }
    const bounds=(r)=>({top:r.top,left:r.left,right:Math.max(0,innerWidth-r.right),bottom:Math.max(0,innerHeight-r.bottom)});
    function rectStyle(r){
      for(const side of ['top','right','bottom','left'])frame.style.setProperty(side,r[side]+'px');
    }
    function clearTiming(){clearTimeout(timer);cancelAnimationFrame(paintFrame);timer=paintFrame=0}
    function finalRefresh(){if(!disposed&&host.isConnected)refresh()}
    function restore(focus=true){
      clearTiming();mode='closed';lastTap=null;decorations=[];
      if(placeholder?.isConnected){placeholder.replaceWith(host)}else if(host.isConnected){host.remove()}
      placeholder=null;
      dialog?.remove();dialog=frame=null;
      root.removeEventListener('studio:languagechange',labels);
      document.documentElement.classList.remove('studio-cosmos-open');
      if(focus&&host.isConnected)host.focus({preventScroll:true});finalRefresh();
    }
    function remember(value){try{writePreference(value)}catch{}}
    function restorePreference(){
      if(restoreAttempted||disposed)return;restoreAttempted=true;
      try{if(readPreference()===true)open({restoring:true})}catch{}
    }
    function close(){
      if(disposed||mode==='closed'||mode==='closing')return;
      remember(false);fromProgress=progress();mode='closing';started=performance.now();lastTap=null;clearTiming();
      if(!placeholder?.isConnected||reduced()){restore();return}
      dialog.classList.remove('is-expanded','is-restored');dialog.classList.add('is-closing');
      rectStyle(bounds(placeholder.getBoundingClientRect()));
      timer=setTimeout(()=>restore(),DURATION+45);
    }
    function open({restoring=false}={}){
      if(disposed||mode!=='closed'||!host.isConnected)return false;
      const rect=host.getBoundingClientRect();if(rect.width<2||rect.height<2)return false;
      restoreAttempted=true;mode='opening';fromProgress=0;started=performance.now();lastTap=null;
      placeholder=document.createElement('div');placeholder.className=host.className+' studio-cosmos-placeholder';placeholder.setAttribute('aria-hidden','true');host.before(placeholder);
      dialog=document.createElement('dialog');dialog.className='studio-cosmos-fullscreen';if(restoring)dialog.classList.add('is-restored');
      frame=document.createElement('div');frame.className='studio-cosmos-frame';
      dialog.append(frame);document.body.append(dialog);rectStyle(bounds(rect));frame.append(host);
      labels();root.addEventListener('studio:languagechange',labels);
      dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
      dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close()}});
      document.documentElement.classList.add('studio-cosmos-open');
      try{dialog.showModal()}catch{dialog.setAttribute('open','')}
      host.focus({preventScroll:true});
      const expand=()=>{
        if(mode!=='opening')return;started=performance.now();dialog.classList.add('is-expanded');rectStyle({top:0,right:0,bottom:0,left:0});
        const finish=()=>{if(mode!=='opening')return;mode='open';finalRefresh()};
        if(restoring||reduced())finish();else timer=setTimeout(finish,DURATION+35);
      };
      if(!restoring)remember(true);
      if(restoring||reduced())expand();
      else paintFrame=requestAnimationFrame(()=>{paintFrame=requestAnimationFrame(expand)});
      return true;
    }
    // Called only for an un-dragged release whose start/end hit empty space.
    function backgroundTap(x,y){
      if(mode==='opening'||mode==='closing')return true;
      const now=performance.now();
      if(lastTap&&now-lastTap.at<=TAP_MS&&Math.hypot(x-lastTap.x,y-lastTap.y)<=72){lastTap=null;if(mode==='closed')open();else close();return true}
      lastTap={x,y,at:now};return true;
    }
    function resetTap(){lastTap=null}
    function draw(ctx,{width,height,elapsed,palette,centerX,centerY,radius,sun,light=false,detailScale=1}){
      decorations=[];
      const amount=progress();if(amount<=0||width<2||height<2||!palette?.length)return;
      const count=Math.max(32,Math.round((width<520?56:stars.length)*detailScale)), color=(i,a)=>'rgba('+palette[i%palette.length].join(',')+','+a+')';
      ctx.save();
      // Batch dots by color and a small set of opacity levels; a twinkle is
      // still continuous in position, but no longer creates a fill call per star.
      const starAlpha=[.66,.77,.88,1],starBuckets=Array.from({length:palette.length*starAlpha.length},()=>[]);
      const exclusion=radius*.82,exclusion2=exclusion*exclusion;
      for(let i=0;i<count;i++){
        const s=stars[i],x=s.x*width,y=s.y*height;
        if((x-centerX)*(x-centerX)+(y-centerY)*(y-centerY)<exclusion2)continue;
        const twinkle=.82+.18*Math.sin(elapsed*.38+s.t),level=clamp(Math.round((twinkle-.66)/.34*3),0,3);
        starBuckets[(s.c%palette.length)*4+level].push(x,y,s.r);
        if(i%17===0){ctx.strokeStyle=color(s.c,.27*amount);ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);ctx.stroke()}
      }
      for(let k=0;k<starBuckets.length;k++){
        const dots=starBuckets[k];if(!dots.length)continue;
        ctx.fillStyle=color(Math.floor(k/4),(light?.22:.35)*amount*starAlpha[k%4]);ctx.beginPath();
        for(let j=0;j<dots.length;j+=3){ctx.moveTo(dots[j]+dots[j+2],dots[j+1]);ctx.arc(dots[j],dots[j+1],dots[j+2],0,TAU)}ctx.fill();
      }
      const limit=width<520?3:worlds.length;
      for(let i=0;i<limit;i++){
        const q=worlds[i],t=q.phase+elapsed*(.085-i*.012),r=q.r*(width<520?.72:1);
        const x=width*q.x+Math.cos(t)*r*.8,y=height*q.y+Math.sin(t)*r*.55;
        if(Math.hypot(x-centerX,y-centerY)<radius+r*2||sun&&Math.hypot(x-sun.x,y-sun.y)<sun.r+r*2)continue;
        const c=(i*2+2)%palette.length;
        ctx.lineWidth=.6;ctx.strokeStyle=color(c,.12*amount);
        ctx.beginPath();ctx.ellipse(x,y,r*2.35,r*q.ratio*2.35,q.phase,0,TAU);ctx.stroke();
        const glow=ctx.createRadialGradient(x,y,0,x,y,r*2.2);glow.addColorStop(0,color(c,.10*amount));glow.addColorStop(1,color(c,0));
        ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,r*2.2,0,TAU);ctx.fill();
        // Preserve five depth bands; adapt only decorative particle density.
        const depthBuckets=Array.from({length:5},()=>[]);
        const pointCount=Math.max(30,Math.round(68*detailScale));
        for(let j=0;j<pointCount;j++){
          const v=1-2*(j+.5)/pointCount,a=j*Math.PI*(3-Math.sqrt(5))+t*.4,rr=Math.sqrt(1-v*v),depth=Math.sin(a)*rr;
          const level=clamp(Math.floor((depth+1)*2.5),0,4);
          depthBuckets[level].push(x+Math.cos(a)*rr*r,y+v*r,.42+(depth+1)*.27);
        }
        for(let k=0;k<depthBuckets.length;k++){
          const dots=depthBuckets[k];if(!dots.length)continue;
          ctx.fillStyle=color(c,(light?.44:.64)*amount*(.17+.83*(k+.5)/5));ctx.beginPath();
          for(let j=0;j<dots.length;j+=3){ctx.moveTo(dots[j]+dots[j+2],dots[j+1]);ctx.arc(dots[j],dots[j+1],dots[j+2],0,TAU)}ctx.fill();
        }
        decorations.push({x,y,r:Math.max(12,r+3)});
      }
      ctx.restore();
    }
    function decorativeHit(x,y){return decorations.some(p=>Math.hypot(x-p.x,y-p.y)<=p.r)}
    function dispose(){if(disposed)return;disposed=true;if(mode!=='closed')restore(false);clearTiming()}
    return {open,close,restorePreference,backgroundTap,resetTap,draw,decorativeHit,progress,isExpanded:()=>mode!=='closed',dispose};
  }
  root.StudioCosmosFullscreen={create};
})(typeof window==='undefined'?globalThis:window);

