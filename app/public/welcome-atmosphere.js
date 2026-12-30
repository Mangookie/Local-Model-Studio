/* Decorative empty-chat scene. Does not read or change conversation contents. */
(() => {
  'use strict';
  if (window.StudioWelcomeAtmosphere) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const accent = '#d7a68b';
  const rgbPalettes = {
    winter: ['#ebc4a4','#b4c8dd','#d6e1ea'],
    spring: ['#eac0b4','#b4c9ad','#e6d3ac'],
    summer: ['#efc69b','#aacdd3','#ddcda0'],
    autumn: ['#e2af81','#c88475','#e6bd84'],
    newyear: ['#ebc4a4','#b6cba8','#ecb7a7'],
    hearts: ['#edc0b9','#d5a5a9','#e9c2a4'],
    fireworks: ['#eac7a0','#bcd0dd','#eac3b6'],
    roses: ['#e5a5a3','#bacba9','#e4c4a9'],
    sparkle: ['#e6cc91','#c0d0a6','#e4af99']
  };
  function seasonKey(now = new Date()) {
    const m=now.getMonth()+1,d=now.getDate();
    let key=m===12||m<=2?'winter':m<=5?'spring':m<=8?'summer':'autumn';
    if(m===12&&d>=21||m===1&&d<=9)key='newyear';
    else if(m===2&&d===3||m===6&&d===19||m===2&&d===14)key='hearts';
    else if(m===2&&d===23||m===5&&d===9)key='fireworks';
    else if(m===3&&d===8)key='roses';
    else if(m===3&&d===1)key='sparkle';
    return key;
  }
  function palette(){return rgbPalettes[seasonKey()]}
  const pts=Array.from({length:104},(_,i)=>{
    const y=1-2*(i+.5)/104, r=Math.sqrt(1-y*y), a=i*Math.PI*(3-Math.sqrt(5));
    return {x:r*Math.cos(a),y,z:r*Math.sin(a),phase:i*1.73};
  });
  const positions=[
    [7,2],[18,1],[32,3],[53,0],[72,2],[90,1],[98,23],[99,66],[88,97],[66,99],[36,98],[13,99],[1,73],[2,34]
  ];
  let scene=null,leaving=null,scheduled=false,observer,ambient=null,ambientTimer=0;
  function fitCanvas(s) {
    const r=s.canvas.getBoundingClientRect(),size=Math.round(r.width);
    if(!size)return;
    const dpr=Math.min(2,window.devicePixelRatio||1),px=Math.round(size*dpr);
    if(s.canvas.width!==px||s.canvas.height!==px){s.canvas.width=px;s.canvas.height=px;s.size=size;s.dpr=dpr}
  }
  function draw(s, time) {
    fitCanvas(s);
    if(!s.size||!s.ctx)return;
    const ctx=s.ctx,size=s.size,h=size/2,r=size*.39;
    ctx.setTransform(s.dpr,0,0,s.dpr,0,0);
    ctx.clearRect(0,0,size,size);
    const staticFrame=motion.matches;
    const t=staticFrame?0:time/1000;
    s.px+=(s.tx-s.px)*.055;s.py+=(s.ty-s.py)*.055;
    const a=staticFrame?.3:t*.16+s.px*.27,b=staticFrame?.16:.23+s.py*.23;
    const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
    const light=document.documentElement.classList.contains('light');
    const colors=s.colors;
    const core=ctx.createRadialGradient(h,h,0,h,h,r*.9);
    core.addColorStop(0,light?'rgba(181,113,69,.15)':'rgba(224,160,103,.18)');
    core.addColorStop(.52,light?'rgba(181,113,69,.04)':'rgba(224,160,103,.05)');
    core.addColorStop(1,'rgba(200,140,100,0)');
    ctx.fillStyle=core;ctx.fillRect(0,0,size,size);
    const projected=pts.map((p,i)=>{
      const x=p.x*ca+p.z*sa,z=p.z*ca-p.x*sa,y=p.y*cb-z*sb,depth=p.y*sb+z*cb;
      return {x,y,z:depth,p,i};
    }).sort((u,v)=>u.z-v.z);
    for(const p of projected){
      const scale=1+p.z*.08,xx=h+r*p.x*scale,yy=h+r*p.y*scale;
      const shimmer=staticFrame?.83:.79+.21*Math.sin(t*.8+p.p.phase);
      const front=(p.z+1)/2;
      ctx.globalAlpha=(light?.56:.4)+(light?.31:.53)*front*shimmer;
      ctx.fillStyle=p.i%13===0?(light?'#805d49':colors[(p.i>>>2)%colors.length]):(light?'#99745f':accent);
      ctx.beginPath();ctx.arc(xx,yy,(.64+front*.66)*(p.i%19===0?1.18:1),0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=light?.84:.88;
    ctx.fillStyle=light?'#b17850':'#edc49f';
    for(let i=0;i<9;i++){
      const angle=i*2.39996+(staticFrame?0:t*.22),rad=r*.13*Math.sqrt(i+1);
      const strength=staticFrame?1:.8+.2*Math.sin(t*1.4+i);
      ctx.globalAlpha=(light?.62:.87)*strength;
      ctx.beginPath();ctx.arc(h+Math.cos(angle)*rad,h+Math.sin(angle)*rad,1.05,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  function run(s,ts) {
    if(scene!==s){s.raf=0;return;} if(document.hidden||motion.matches){pause(s);if(!document.hidden)draw(s,0);return;}
    if(ts-s.last>=32){s.last=ts;draw(s,ts)}
    s.raf=requestAnimationFrame(t=>run(s,t));
  }
  function setColors(s){s.colors=palette()}
  // The border scene has an independent life cycle: it remains on every chat,
  // even when the decorative empty-chat sphere disappears.
  function syncAmbient(){
    if(!ambient)return;
    const layer=ambient.layer,key=seasonKey();
    if(layer.dataset.season!==key){
      layer.dataset.season=key;
      const colors=rgbPalettes[key];
      [...layer.children].forEach((point,i)=>point.style.setProperty('--welcome-glint',colors[i%colors.length]));
    }
    const moving=!document.hidden&&!motion.matches&&!document.documentElement.classList.contains('motion-off');
    layer.classList.toggle('is-moving',moving);
    if(document.hidden&&ambientTimer){clearInterval(ambientTimer);ambientTimer=0}
    else if(!document.hidden&&!ambientTimer)ambientTimer=setInterval(()=>{if(ambient?.layer.isConnected)syncAmbient();else stopAmbient()},60000);
  }
  function stopAmbient(){
    if(ambientTimer)clearInterval(ambientTimer);
    ambientTimer=0;ambient?.layer.remove();ambient=null;
  }
  function refreshAmbient(composer){
    if(!composer){stopAmbient();return}
    if(ambient?.composer===composer&&ambient.layer.isConnected){syncAmbient();return}
    stopAmbient();
    const layer=document.createElement('div');layer.className='studio-welcome-ambient is-active';layer.setAttribute('aria-hidden','true');
    positions.forEach(([x,y],i)=>{
      const point=document.createElement('i');
      point.style.left=(x<3?1:x>97?99:x)+'%';
      point.style.top=(y<=3?4:y>=97?96:y)+'%';
      point.style.setProperty('--welcome-delay',(-(i*1.53))+'s');
      point.style.setProperty('--welcome-duration',(6+(i%5)*1.25)+'s');
      point.style.setProperty('--welcome-size',(4+(i%4)*1.1)+'px');
      const edge=y<=3||y>=97;
      point.style.setProperty('--welcome-dx',(edge?(i%2?9:-9):(x<3?2:-2))+'px');
      point.style.setProperty('--welcome-dy',(edge?(y<=3?2:-2):(i%2?8:-8))+'px');
      layer.append(point);
    });
    composer.append(layer);ambient={composer,layer};syncAmbient();
  }
  function pause(s) {
    if(s.raf)cancelAnimationFrame(s.raf);s.raf=0;
    if(s.timer)clearInterval(s.timer);s.timer=0;

  }
  function resume(s) {
    pause(s);
    if(document.hidden)return;
    setColors(s);draw(s,0);
    if(motion.matches)return;

    s.last=0;s.raf=requestAnimationFrame(t=>run(s,t));
    s.timer=setInterval(()=>{if(scene===s&&!document.hidden){setColors(s)}},11000);
  }
  function stop(s) {
    pause(s);
    s.canvas.remove();
    if(scene===s)scene=null;
  }
  function makeGhost(s) {
    if(motion.matches||document.hidden||!s.canvas.isConnected)return;
    leaving?.remove();
    const layer=document.createElement('div');layer.className='studio-welcome-exit';layer.setAttribute('aria-hidden','true');
    for(const original of [s.canvas]){
      const r=original.getBoundingClientRect();if(!r.width||!r.height)continue;
      const copy=original.cloneNode(true);
      if(original===s.canvas){const ctx=copy.getContext('2d');ctx?.drawImage(original,0,0)}
      Object.assign(copy.style,{position:'absolute',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0',maxWidth:'none'});
      layer.append(copy);
    }
    document.body.append(layer);leaving=layer;
    setTimeout(()=>{layer.remove();if(leaving===layer)leaving=null},240);
  }
  function beforeRender(log,c) {
    if(scene?.log===log&&c?.messages?.length){
      makeGhost(scene);
      stop(scene);
    }
    schedule();
  }
  function mount(main,log,empty,composer) {
    const heading=empty.querySelector('h2');
    if(!heading)return;
    const canvas=document.createElement('canvas');
    canvas.className='studio-welcome-sphere';
    canvas.setAttribute('aria-hidden','true');
    heading.before(canvas);
    const s={main,log,empty,composer,canvas,ctx:canvas.getContext('2d'),colors:palette(),size:0,dpr:1,px:0,py:0,tx:0,ty:0};
    scene=s;setColors(s);resume(s);
  }
  function refresh(){
    scheduled=false;
    const main=document.querySelector('.chat-main'),log=main?.querySelector('.conversation-log[data-messages="0"]'),empty=log?.querySelector('.chat-empty'),composer=main?.querySelector('.chat-composer');
    refreshAmbient(main&&composer&&main.getClientRects().length?composer:null);
    const valid=!!(main&&log&&empty&&composer&&main.getClientRects().length);
    if(!valid){if(scene)stop(scene);return}
    if(scene?.empty===empty&&scene.composer===composer){setColors(scene);if(motion.matches)draw(scene,0);return}
    if(scene)stop(scene);
    mount(main,log,empty,composer);
  }
  function schedule(){if(!scheduled){scheduled=true;queueMicrotask(refresh)}}
  const relevant=' .chat-main,.conversation-log,.chat-empty,.chat-composer'.trim();
  function observe(records){
    for(const record of records){
      if(record.type==='attributes'){schedule();return}
      if(record.target.nodeType===1&&record.target.matches('.conversation-log,.chat-main')||
        [...record.addedNodes,...record.removedNodes].some(n=>n.nodeType===1&&(n.matches(relevant)||n.querySelector(relevant)))){
        schedule();return;
      }
    }
  }
  function onPointer(e) {
    if(!scene||motion.matches||document.hidden||e.pointerType==='touch')return;
    if(!scene.main.contains(e.target)){scene.tx=scene.ty=0;return}
    const r=scene.canvas.getBoundingClientRect();
    scene.tx=Math.max(-1,Math.min(1,(e.clientX-r.left-r.width/2)/180));
    scene.ty=Math.max(-1,Math.min(1,(e.clientY-r.top-r.height/2)/180));
  }
  function boot(){
    if(observer)return;
    observer=new MutationObserver(observe);
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-messages']});
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','lang']});
    document.addEventListener('pointermove',onPointer,{passive:true});
    document.addEventListener('visibilitychange',()=>{if(scene)document.hidden?pause(scene):resume(scene);syncAmbient();if(!document.hidden)schedule()});
    const onMotion=()=>{if(scene)resume(scene);syncAmbient()};
    if(motion.addEventListener)motion.addEventListener('change',onMotion);else motion.addListener(onMotion);
    window.addEventListener('resize',()=>{if(scene&&motion.matches)draw(scene,0)},{passive:true});
    schedule();
  }
  window.StudioWelcomeAtmosphere=Object.freeze({beforeRender,refresh:schedule});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();