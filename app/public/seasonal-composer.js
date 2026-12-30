/* Seasonal decoration of composer rim only. No input interception, storage or capture. */
(()=>{
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const SEASONS=['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter'];
const seasonForDate=d=>SEASONS[d.getMonth()]||'winter';
const COLORS={
 winter:{dark:['#e8f4ff','#c6dfef','#90b1ce'],light:['#f9fdff','#d0e6f4','#85a8c0']},
 autumn:{dark:['#dca95e','#d0834e','#b6684b','#dcc07b','#ac744c'],light:['#c48b43','#b55730','#da8842','#a66a3b','#beaa60']},
 summer:{dark:['#71977c','#a0bd88','#5e9975','#c1cc90'],light:['#487655','#789d5f','#3d8060','#a0ab60']},
 spring:{dark:['#ebbbba','#d5a5c7','#f2d9cb','#9daf8b','#e2c39a'],light:['#d58d9b','#b47daa','#d5a490','#7a9569','#b99963']}
};
const rnd=(r,a,b)=>a+(b-a)*r();
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
const approach=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const edgeWeight=(x,w)=>smooth(Math.min(x,w-x)/clamp(w*.07,22,58));
const ground=23;
function model(width,season,random=Math.random,height=season==='winter'?(width<440?42:60):28){
 const w=Math.max(1,width),cells=Math.max(3,Math.min(150,Math.ceil(w/8))),dx=w/cells;
  // Winter's independent vertical terrain scale. Broad, coherent irregular ridges
 // have flat troughs, several distinct high mountains, and local drift capacity.
 const winter=season==='winter',snowGround=height-5,maxPeak=Math.min(40,snowGround-11),terrainPhase=random()*6.28,secondaryPhase=random()*6.28;
 const ridge=Array.from({length:cells},(_,i)=>{const x=(i+.5)*dx;const wave=.52*Math.sin(x/35+terrainPhase)+.28*Math.sin(x/76+secondaryPhase)+.19*Math.sin(x/14.5+terrainPhase*.71);return Math.pow(.5+.5*Math.tanh(wave*2.7),1.25)});
 const capacity=ridge.map(r=>1.2+(maxPeak-1.2)*Math.pow(r,1.15));
 const snow=ridge.map((r,i)=>winter?Math.max(.15,.55+capacity[i]*(.23+.46*r)+rnd(random,-.5,.5)):0);
 const capAt=i=>capacity[i]||maxPeak;
 function depositAt(index,mass){
  let total=0;const radius=3;
  for(let k=-radius;k<=radius;k++){const q=index+k;if(q>=0&&q<cells)total+=(1-Math.abs(k)/(radius+1))*Math.max(0,1-snow[q]/Math.max(1,capAt(q)))}
  if(total<=0)return;
  for(let k=-radius;k<=radius;k++){const q=index+k;if(q>=0&&q<cells){const weight=(1-Math.abs(k)/(radius+1))*Math.max(0,1-snow[q]/Math.max(1,capAt(q)));snow[q]+=Math.max(0,Math.min(capAt(q)-snow[q],mass*weight/total))}}
 }
 const surface=snow.slice(),grassCount=Math.min(160,Math.ceil(w/4.5)),bloomCount=Math.min(30,Math.ceil(w/27));
 const grass=Array.from({length:grassCount},(_,i)=>{const height=rnd(random,3.8,11.5);return {x:(i+.5)*w/grassCount,height,visualHeight:height,target:rnd(random,6.5,13),lean:rnd(random,-.7,.7),visualLean:0,shade:Math.floor(random()*4),phase:random()*6.28,cut:0}});
 const blooms=Array.from({length:bloomCount},(_,i)=>({x:clamp((i+.5)*w/bloomCount+rnd(random,-7,7),3,w-3),height:rnd(random,4,9),phase:random()*6.28,shade:Math.floor(random()*3),size:rnd(random,1.6,2.4),bend:0,visualBend:0}));
 const leaves=[],air=[];let spawnClock=0,t=0;
 function leaf(x,settled=false){return {x,y:settled?rnd(random,21.2,23.5):rnd(random,-3,1),vx:rnd(random,-9,9),vy:rnd(random,6,12),rot:rnd(random,-Math.PI,Math.PI),spin:rnd(random,-1.7,1.7),size:rnd(random,3.3,5.1),shade:Math.floor(random()*5),phase:random()*6.28,settled,age:0,life:0,landY:ground-rnd(random,0,1.5)}}
 if(season==='autumn')for(let i=0;i<Math.min(36,Math.max(7,Math.ceil(w/29)));i++)leaves.push(leaf(rnd(random,3,w-3),true));
 if(season==='spring')for(let i=0;i<Math.min(14,Math.max(4,Math.ceil(w/65)));i++)leaves.push(leaf(rnd(random,3,w-3),true));
 function flake(x,y,velocity=0,lift=false){if(air.length>=44)return;air.push({x,y,vx:velocity+rnd(random,-5,5),vy:lift?rnd(random,-16,-7):rnd(random,5,11),size:rnd(random,1.8,3.9),age:0,phase:random()*6.28,rot:random()*6.28,spin:rnd(random,-1.6,1.6),settle:0,alpha:0})}
 function sweep(x,direction=1,strength=1){
  const dir=direction<0?-1:1,range=clamp(22+strength*10,22,45);
  if(season==='winter'){
   const pushed=new Float32Array(cells);
   for(let i=0;i<cells;i++){const pos=(i+.5)*dx,k=smooth(1-Math.abs(pos-x)/range);if(!k)continue;const amount=snow[i]*clamp(k*.57*strength,0,.84);snow[i]-=amount;if(amount<.025)continue;
    const target=i+dir*range/dx*.82,center=Math.round(target);
    let total=0;for(let j=center-3;j<=center+3;j++){if(j<0||j>=cells)continue;total+=Math.max(0,1-Math.abs(j-target)/3.6)}
    if(total)for(let j=center-3;j<=center+3;j++){if(j<0||j>=cells)continue;pushed[j]+=amount*.65*Math.max(0,1-Math.abs(j-target)/3.6)/total}
    if(amount>.27&&random()<.34)flake(pos,snowGround-surface[i]-rnd(random,.2,2.4),dir*rnd(random,15,30),true);
   }
   for(let i=0;i<cells;i++)snow[i]=Math.min(maxPeak,snow[i]+pushed[i]);
  }else if(season==='summer'){for(const b of grass){const k=smooth(1-Math.abs(b.x-x)/range);if(k>0){b.height=Math.min(b.height,approach(b.height,1.7+(1-k)*1.8,5,k*strength));b.cut=Math.max(b.cut,.45+k);b.lean=dir*(.25+.65*k);if(k>.65&&random()<.12)flake(b.x,ground-b.visualHeight,dir*rnd(random,10,26),true)}}}
  else {for(const p of leaves){const k=smooth(1-Math.abs(p.x-x)/range);if(k>0){p.settled=false;p.vx=approach(p.vx,dir*(13+25*k),5,k*strength);p.vy=Math.min(p.vy,-9-16*k);p.spin=approach(p.spin,dir*(1.4+k),5,k);p.age=0}}if(season==='spring')for(const b of blooms){const k=smooth(1-Math.abs(b.x-x)/range);if(k)b.bend=dir*.9*k;}}
 }
 function tick(dt){
  dt=clamp(dt,0,.1);t+=dt;spawnClock+=dt;
  const interval=season==='winter'?clamp(75/w,.13,.55):season==='autumn'?clamp(340/w,.45,1.6):season==='spring'?clamp(400/w,.75,2):Infinity;
  if(spawnClock>=interval){spawnClock-=interval;if(season==='winter'){let x=rnd(random,2,w-2);if(random()<.66){for(let j=0;j<4;j++){const q=rnd(random,2,w-2);if(ridge[clamp(Math.floor(q/dx),0,cells-1)]>ridge[clamp(Math.floor(x/dx),0,cells-1)])x=q}}flake(x,-3);}else if(leaves.length<Math.min(48,Math.max(14,Math.ceil(w/16))))leaves.push(leaf(rnd(random,3,w-3)));}
  if(season==='winter'){
   for(let i=air.length-1;i>=0;i--){const p=air[i];p.age+=dt;p.alpha=approach(p.alpha,1,7,dt);if(p.settle){p.settle+=dt;if(p.settle>.3)air.splice(i,1);continue}
    p.x+=(p.vx+3.5*Math.sin(t*1.35+p.phase))*dt;p.y+=p.vy*dt;p.rot+=p.spin*dt;p.vx*=Math.exp(-1.25*dt);p.vy=approach(p.vy,15,1.6,dt);
    const j=clamp(Math.floor(p.x/dx),0,cells-1);if(p.y>=snowGround-surface[j]&&p.vy>0){depositAt(j,1.5+p.size*.85);p.y=snowGround-surface[j];p.settle=.001}
    else if(p.x<-7||p.x>w+7||p.age>9)air.splice(i,1);
   }
   const next=snow.slice();for(let i=0;i<cells-1;i++){const diff=snow[i]-snow[i+1],slope=Math.max(0,Math.abs(diff)-Math.min(5.5,dx*.66));const transfer=Math.sign(diff)*(Math.abs(diff)*.045+slope*.58)*dt;next[i]-=transfer;next[i+1]+=transfer}
   for(let i=0;i<cells;i++){snow[i]=Math.max(0,Math.min(maxPeak,next[i]+(.02+.075*ridge[i])*dt*Math.max(0,1-next[i]/Math.max(1,capAt(i)))-Math.max(0,next[i]-capAt(i))*dt*(.023+.042*(1-ridge[i]))));const target=(snow[i]*.66+(snow[i-1]??snow[i])*.17+(snow[i+1]??snow[i])*.17);surface[i]=approach(surface[i],target,22,dt)}
  }else if(season==='summer'){
   for(const b of grass){b.cut=Math.max(0,b.cut-dt);if(!b.cut)b.height=Math.min(b.target,b.height+dt*.75);b.lean*=Math.exp(-1.7*dt);b.visualHeight=approach(b.visualHeight,b.height,26,dt);b.visualLean=approach(b.visualLean,b.lean,15,dt)}
   for(let i=air.length-1;i>=0;i--){const p=air[i];p.age+=dt;p.x+=p.vx*dt;p.vy+=dt*36;p.y+=p.vy*dt;p.rot+=p.spin*dt;p.vx*=Math.exp(-1.8*dt);if(p.age>.85||p.y>ground+3||p.x<-5||p.x>w+5)air.splice(i,1)}
  }else{
   for(let i=leaves.length-1;i>=0;i--){const p=leaves[i];p.life+=dt;if(p.settled){p.y=approach(p.y,p.landY,8,dt);p.spin*=Math.exp(-5*dt);p.rot+=p.spin*dt;continue}
    p.age+=dt;p.vy=Math.min(18,p.vy+dt*22);p.x+=(p.vx+4*Math.sin(t*1.55+p.phase))*dt;p.y+=p.vy*dt;p.rot+=p.spin*dt;p.vx*=Math.exp(-.65*dt);
    if(p.y>=p.landY&&p.vy>0){p.settled=true;p.vy=0;p.vx=0;p.spin*=.3}if(p.x<-8||p.x>w+8||p.age>12)leaves.splice(i,1);
   }
   if(season==='spring')for(const b of blooms){b.bend*=Math.exp(-1.9*dt);b.visualBend=approach(b.visualBend,b.bend,14,dt)}
  }
 }
 return {w,cells,dx,season,height,snowGround,maxPeak,capacity,safeScale:1,targetScale:1,snow,surface,grass,blooms,leaves,air,sweep,tick,get time(){return t}};
}
function leafPath(ctx,p,petal,color){
 const s=p.size;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.fillStyle=color;ctx.beginPath();
 if(petal){ctx.moveTo(-s*.92,0);ctx.bezierCurveTo(-s*.3,-s*.95,s*.95,-s*.85,s*.97,-.12);ctx.bezierCurveTo(s*.84,s*.85,-s*.28,s*.66,-s*.92,0)}
 else{ctx.moveTo(-s,0);ctx.bezierCurveTo(-s*.55,-s*.8,-s*.12,-s*.83,s*.02,-s*.59);ctx.lineTo(s*.28,-s*.62);ctx.quadraticCurveTo(s*.68,-s*.44,s*.99,-.12);ctx.quadraticCurveTo(s*.61,s*.54,s*.2,s*.64);ctx.lineTo(s*.05,s*.5);ctx.quadraticCurveTo(-s*.48,s*.78,-s,0)}
 ctx.closePath();ctx.fill();ctx.strokeStyle=petal?'rgba(255,244,238,.32)':'rgba(98,58,32,.48)';ctx.lineWidth=.48;ctx.beginPath();ctx.moveTo(-s*1.08,.2);ctx.quadraticCurveTo(-s*.2,-s*.09,s*.72,-s*.12);
 if(!petal){for(const k of [-.42,.02,.43]){ctx.moveTo(k*s,0);ctx.lineTo((k+.22)*s,-s*.36);ctx.moveTo(k*s,0);ctx.lineTo((k+.18)*s,s*.34)}}ctx.stroke();ctx.restore();
}
function flakePath(ctx,p,color){
 const s=p.size;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.strokeStyle=color;ctx.lineCap='round';ctx.lineWidth=.64;
 ctx.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3,dx=Math.cos(a),dy=Math.sin(a),px=-dy,py=dx;ctx.moveTo(0,0);ctx.lineTo(dx*s,dy*s);
  const x=dx*s*.56,y=dy*s*.56;ctx.moveTo(x,y);ctx.lineTo(dx*s*.82+px*s*.28,dy*s*.82+py*s*.28);ctx.moveTo(x,y);ctx.lineTo(dx*s*.82-px*s*.28,dy*s*.82-py*s*.28)}
 ctx.stroke();ctx.restore();
}
function render(ctx,m,light){
 const c=COLORS[m.season][light?'light':'dark'],w=m.w;ctx.clearRect(0,0,w,m.height);
 const edge=x=>edgeWeight(x,w),airFade=p=>edge(p.x)*smooth((p.y+1)/6);
 if(m.season==='winter'){
  const ground=m.snowGround,scale=clamp(m.safeScale,0,1),dx=m.dx,shape=i=>ground-m.surface[i]*edge((i+.5)*dx)*scale;
  ctx.beginPath();ctx.moveTo(0,ground);ctx.quadraticCurveTo(dx*.2,ground,dx*.5,(ground+shape(0))/2);
  for(let i=0;i<m.cells;i++){const x=(i+.5)*dx,y=shape(i),ny=i+1<m.cells?shape(i+1):ground;ctx.quadraticCurveTo(x,y,Math.min(w,x+dx/2),(y+ny)/2)}
  ctx.quadraticCurveTo(w,ground,w,ground);ctx.quadraticCurveTo(w*.65,ground+1.5,w*.5,ground+1.3);ctx.quadraticCurveTo(w*.25,ground+1.1,0,ground);ctx.closePath();
  const g=ctx.createLinearGradient(0,ground-m.maxPeak*scale,0,ground+1);g.addColorStop(0,c[0]);g.addColorStop(.55,c[0]);g.addColorStop(.9,c[1]);g.addColorStop(1,c[2]);ctx.fillStyle=g;ctx.globalAlpha=.88;ctx.fill();ctx.globalAlpha=1;
  ctx.fillStyle=light?'#fafdff':'#f6fbff';for(let i=1;i<m.cells;i+=3){const x=(i+.5)*dx,h=m.surface[i]*edge(x)*scale;if(h>1){ctx.globalAlpha=.65*edge(x)*smooth(h/3);ctx.beginPath();ctx.arc(x,ground-h+.4,.62,0,6.283);ctx.fill()}}
  for(const p of m.air){ctx.globalAlpha=.83*p.alpha*airFade(p)*(p.settle?1-smooth(p.settle/.3):1);flakePath(ctx,{...p,y:ground-(ground-p.y)*scale,size:p.size*Math.max(.45,Math.sqrt(scale))},light?c[2]:c[0])}ctx.globalAlpha=1;
 }else if(m.season==='summer'){
  for(const b of m.grass){const x=b.x,k=edge(x),h=b.visualHeight*k,wind=(Math.sin(m.time*1.45+b.phase)*1.3+b.visualLean*h*.42)*k;ctx.fillStyle=c[b.shade];ctx.globalAlpha=.83*k;ctx.beginPath();ctx.moveTo(x-1.05,ground+.3);ctx.quadraticCurveTo(x+wind*.3,ground-h*.7,x+wind,ground-h);ctx.quadraticCurveTo(x+wind*.9+1.05,ground-h*.55,x+1.15,ground+.3);ctx.closePath();ctx.fill()}
  const g=ctx.createLinearGradient(0,0,w,0),fade=Math.min(.45,clamp(w*.07,22,58)/w);g.addColorStop(0,'transparent');g.addColorStop(fade,c[0]);g.addColorStop(1-fade,c[0]);g.addColorStop(1,'transparent');ctx.strokeStyle=g;ctx.globalAlpha=.43;ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(0,ground);ctx.lineTo(w,ground);ctx.stroke();ctx.globalAlpha=1;
  for(const p of m.air){ctx.globalAlpha=(1-smooth(p.age/.85))*edge(p.x)*smooth(p.age/.08);ctx.strokeStyle=c[3];ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo(p.x+Math.cos(p.rot)*2,p.y-1,p.x+Math.cos(p.rot)*3,p.y+Math.sin(p.rot)*3);ctx.stroke()}ctx.globalAlpha=1;
 }else if(m.season==='autumn'){
  for(const p of m.leaves){ctx.globalAlpha=.9*edge(p.x)*(p.settled?1:smooth((p.y+1)/6))*smooth(Math.max(.12,p.life)/.22);leafPath(ctx,p,false,c[p.shade])}ctx.globalAlpha=1;
 }else{
  for(const b of m.blooms){const x=b.x,k=edge(x),h=b.height*k,wind=(Math.sin(m.time*1.25+b.phase)*.7+b.visualBend*b.height*.8)*k,y=ground-h;ctx.globalAlpha=.9*k;ctx.strokeStyle=c[3];ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(x,ground+.6);ctx.quadraticCurveTo(x+wind*.1,y+2,x+wind,y);ctx.stroke();ctx.fillStyle=c[b.shade];for(let j=0;j<5;j++){const a=j*Math.PI*2/5+b.phase;ctx.beginPath();ctx.ellipse(x+wind+Math.cos(a)*b.size*.66*k,y+Math.sin(a)*b.size*.66*k,b.size*.72*k,b.size*.46*k,a,0,6.283);ctx.fill()}ctx.fillStyle=c[4];ctx.beginPath();ctx.arc(x+wind,y,.73*k,0,6.283);ctx.fill()}
  for(const p of m.leaves){ctx.globalAlpha=.75*edge(p.x)*(p.settled?1:smooth((p.y+1)/6))*smooth(Math.max(.12,p.life)/.22);leafPath(ctx,{...p,size:p.size*.65},true,c[p.shade%3])}ctx.globalAlpha=1;
 }
 // The transparent endpoint mask also softens tiny clipped fragments while sweeping.
 const fade=Math.min(.45,clamp(w*.07,22,58)/w),mask=ctx.createLinearGradient(0,0,w,0);
 mask.addColorStop(0,'rgba(0,0,0,0)');mask.addColorStop(fade*.45,'rgba(0,0,0,.4)');mask.addColorStop(fade,'#000');mask.addColorStop(1-fade,'#000');mask.addColorStop(1-fade*.45,'rgba(0,0,0,.4)');mask.addColorStop(1,'rgba(0,0,0,0)');
 ctx.globalCompositeOperation='destination-in';ctx.fillStyle=mask;ctx.fillRect(0,0,w,m.height);ctx.globalCompositeOperation='source-over';
}
const mounted=new Map(),mq=window.matchMedia('(prefers-reduced-motion: reduce)');
let frame=0,last=0,scanFrame=0,currentSeason=seasonForDate(new Date()),light=document.documentElement.dataset.resolvedTheme==='light'||document.documentElement.classList.contains('light');
function motionOff(){const h=document.documentElement;return mq.matches||h.classList.contains('motion-off')||['off','reduced'].includes(h.dataset.motion)}
function isVisible(el){if(!el.isConnected||el.hidden||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();return r.width>60&&r.height>12&&r.bottom>0&&r.top<window.innerHeight&&r.right>0&&r.left<window.innerWidth}
function paint(entry){if(!entry.model||!entry.ctx)return;entry.ctx.setTransform(entry.dpr,0,0,entry.dpr,0,0);render(entry.ctx,entry.model,light)}
function size(entry){entry.canvas.dataset.season=currentSeason;const r=entry.canvas.getBoundingClientRect(),width=Math.round(r.width),height=Math.round(r.height);if(width<20)return;const dpr=Math.min(1.75,Math.max(1,window.devicePixelRatio||1));if(!entry.model||entry.model.w!==width||entry.model.height!==height||entry.model.season!==currentSeason||entry.dpr!==dpr){entry.canvas.width=Math.round(width*dpr);entry.canvas.height=Math.round(height*dpr);entry.dpr=dpr;entry.model=model(width,currentSeason,Math.random,height);entry.brush=[];entry.pointer=null;entry.canvas.dataset.season=currentSeason;entry.clearanceAt=-Infinity;}updateClearance(entry);paint(entry)}
function updateClearance(e,ts=performance.now()){
 const m=e.model;if(!m||m.season!=='winter'||ts-(e.clearanceAt??-Infinity)<250)return;e.clearanceAt=ts;
 const canvas=e.canvas.getBoundingClientRect(),base=canvas.top+m.snowGround,scope=e.host.closest('.chat-main')||e.host.parentElement;let gap=m.snowGround;
 if(scope){const nodes=scope.querySelectorAll('.conversation-message,.agent-dlg-turn,.agent-dlg-call-notice,.agent-dlg-speaking-player,.agent-call-panel:not([hidden]),.chat-empty h2,.chat-empty p,.agent-dlg-welcome-message,.chat-busy-banner');for(const n of nodes){if(e.host.contains(n)||!n.getClientRects().length)continue;const r=n.getBoundingClientRect();if(r.right<=canvas.left||r.left>=canvas.right||r.top>=base||r.bottom<=base-m.snowGround)continue;gap=Math.min(gap,Math.max(1,base-r.bottom-3))}}
 m.targetScale=clamp(gap/m.snowGround,0,1);if(m.safeScale>m.targetScale)m.safeScale=m.targetScale;
}
function active(){return !document.hidden&&!motionOff()&&[...mounted.values()].some(e=>e.visible&&e.model)}
function start(){if(!frame&&active()){last=0;frame=requestAnimationFrame(loop)}}
function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=0}
function applyBrush(e,dt){
 let budget=Math.max(2,Math.min(16,Math.ceil(dt*480)));const m=e.model;
 while(e.brush?.length&&budget--){const point=e.brush.shift();m.sweep(point.x,point.dir,point.strength)}
}
function loop(ts){frame=0;if(!active()){last=0;return}const busy=[...mounted.values()].some(e=>e.brush?.length||e.brushUntil>ts);if(!last||ts-last>=(busy?15:27)){const dt=last?Math.min(.08,(ts-last)/1000):.027;last=ts;for(const e of mounted.values())if(e.visible&&e.model){updateClearance(e,ts);e.model.safeScale=approach(e.model.safeScale,e.model.targetScale,10,dt);applyBrush(e,dt);e.model.tick(dt);paint(e)}}frame=requestAnimationFrame(loop)}
const resize=new ResizeObserver(entries=>{for(const r of entries){const e=mounted.get(r.target);if(e&&e.visible)size(e)}start()});
const intersect=new IntersectionObserver(entries=>{for(const r of entries){const e=mounted.get(r.target);if(e){e.visible=r.isIntersecting&&isVisible(e.host);if(e.visible)size(e);else{e.pointer=null;e.brush=[];e.brushUntil=0}}}if(active())start();else stop()});
function mount(host){if(mounted.has(host))return;const canvas=document.createElement('canvas');canvas.className='studio-seasonal-rim';canvas.setAttribute('aria-hidden','true');canvas.setAttribute('role','presentation');const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return;host.append(canvas);const e={host,canvas,ctx,visible:isVisible(host),model:null,pointer:null,brush:[],brushUntil:0,clearanceAt:0,dpr:1};mounted.set(host,e);resize.observe(host);intersect.observe(host);if(e.visible)size(e)}
function unmount(host,e){resize.unobserve(host);intersect.unobserve(host);e.canvas.remove();mounted.delete(host)}
function scan(){scanFrame=0;for(const [host,e] of mounted){if(!host.isConnected||!host.matches('.chat-composer'))unmount(host,e);else if(!e.canvas.isConnected){unmount(host,e);mount(host)}else {const visible=isVisible(host);if(visible&&!e.visible){e.visible=true;size(e)}else if(!visible){e.visible=false;e.pointer=null;e.brush=[];e.brushUntil=0}}}for(const host of document.querySelectorAll('.chat-composer'))if(isVisible(host))mount(host);if(active())start();else stop()}
function scheduleScan(){if(!scanFrame)scanFrame=requestAnimationFrame(scan)}
function refresh(){const next=seasonForDate(new Date());currentSeason=next;light=document.documentElement.dataset.resolvedTheme==='light'||document.documentElement.classList.contains('light');for(const e of mounted.values())if(e.visible){size(e);e.pointer=null;e.brush=[];e.brushUntil=0;}if(active())start();else stop();scheduleScan()}
function pointer(event){
 if(document.hidden||motionOff()||event.pointerType==='touch')return;
 for(const e of mounted.values()){
  if(!e.visible||!e.model)continue;const r=e.canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;
  if(x<-2||x>r.width+2||y<0||y>r.height-1){e.pointer=null;continue}
  const prev=e.pointer;e.pointer={x,y};const dx=prev?x-prev.x:0,dy=prev?y-prev.y:0;
  if(prev&&Math.abs(dx)+Math.abs(dy)<2)continue;
  const delta=dx||((x<e.model.w/2)?-1:1),speed=clamp(Math.abs(dx)+Math.abs(dy),3,30);const strength=prev?clamp(speed/13,.55,1.22):.7;
  if(prev&&Math.abs(dx)>6){const n=Math.min(28,Math.ceil(Math.abs(dx)/7));for(let i=1;i<=n;i++)e.brush.push({x:prev.x+dx*i/n,dir:delta,strength:strength*.8})}
  else e.brush.push({x,dir:delta,strength});if(e.brush.length>64)e.brush.splice(0,e.brush.length-64);e.brushUntil=performance.now()+400;start();
 }
}
const changes=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'&&[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('.chat-composer')||n.querySelector?.('.chat-composer')))||r.type==='attributes'&&(r.target===document.documentElement||r.target.matches?.('.chat-composer')||r.target.querySelector?.('.chat-composer'))))scheduleScan()});
changes.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-motion','data-resolved-theme','hidden']});
const theme=new MutationObserver(refresh);theme.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-motion','data-resolved-theme']});
window.addEventListener('pointermove',pointer,{passive:true});window.addEventListener('pointerout',e=>{if(!e.relatedTarget)for(const m of mounted.values())m.pointer=null},{passive:true});document.addEventListener('visibilitychange',refresh);window.addEventListener('studio-calendar-change',refresh);window.addEventListener('resize',scheduleScan,{passive:true});mq.addEventListener('change',refresh);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan,{once:true});else scan();
window.StudioSeasonalComposer=Object.freeze({seasonForDate,createModel:model,render});
})();
