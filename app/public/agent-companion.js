/* Living visual shell for the authenticated local Agent. Only the explicit
   interaction panel may acquire a microphone or camera. No per-frame JS. */
(function(root){
  'use strict';
  const KEY='studioAgentCompanionV1',MIN_Y=.08,MAX_Y=.94,SVG='http://www.w3.org/2000/svg',CHAT_DOUBLE_MS=330;
  const ACTIONS={idle:['Ready','Готов'],thinking:['Thinking','Обдумывает'],working:['Working','Выполняет'],success:['Done','Готово'],error:['Needs attention','Требует внимания'],recording:['Recording','Записывает'],writing:['Writing','Пишет'],speaking:['Speaking','Говорит']};
  const ACTION_MENU=[
    {id:'chat',en:'Agent conversation',ru:'Диалог агента',icon:['M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z','M7 9h10','M7 13h6']},
    {id:'call',en:'Voice conversation',ru:'Голосовой разговор',icon:['M7 3h3l2 5-3 2a14 14 0 0 0 5 5l2-3 5 2v3a3 3 0 0 1-3.4 3C10 19 5 14 4 6.4A3 3 0 0 1 7 3z']},
    {id:'camera',en:'Show camera',ru:'Показать камеру',icon:['M5 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z','M17 10l4-3v10l-4-3']},
    {id:'screen',en:'Share screen',ru:'Показать экран',icon:['M3 4h18v13H3z','M8 21h8M12 17v4']},
    {id:'settings',en:'Memory and settings',ru:'Память и настройки',icon:['M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3z','M12 7v14']}
  ];
  const ONBOARD_MENU=[{id:'agent',en:'Configure agent',ru:'Настроить агента',icon:['M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z']},{id:'personas',en:'Configure character',ru:'Настроить персонажа',icon:['M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z','M9 11h.1','M15 11h.1','M9 15q3 3 6 0']},{id:'guide',en:'User guide',ru:'Руководство',icon:['M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3z','M12 7v14']}];
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls});
  const svg=(tag,attrs={})=>{const n=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
  const en=()=>document.documentElement.lang?.toLowerCase().startsWith('en');
  const tr=(ru,eng)=>en()?eng:ru;
  function read(){
    try{const p=JSON.parse(localStorage.getItem(KEY)||'null');if(p?.version===1&&['left','right'].includes(p.dock)&&Number.isFinite(p.y))return {dock:p.dock,y:clamp(p.y,MIN_Y,MAX_Y),position:['left','right','center','custom'].includes(p.position)?p.position:'custom',hidden:p.visibilitySource==='settings'&&p.hidden===true,visibilityExplicit:p.visibilitySource==='settings',explicit:true}}catch{}
    return {dock:'left',y:.28,position:'left',hidden:false,visibilityExplicit:false,explicit:false};
  }
  function save(p){p.explicit=true;try{localStorage.setItem(KEY,JSON.stringify({version:1,dock:p.dock,y:p.y,position:p.position,hidden:p.hidden,...(p.visibilityExplicit?{visibilitySource:'settings'}:{})}))}catch{}}
  function viewport(){const v=root.visualViewport;return {x:v?.offsetLeft||0,y:v?.offsetTop||0,w:v?.width||innerWidth,h:v?.height||innerHeight}}
  const hitSelector='button,a[href],input,textarea,select,[role="button"],[role="menuitem"],[role="menu"],[contenteditable="true"],.chat-composer,.agent-dlg-composer,.agent-dlg-chat-header,.agent-dlg-head,.agent-dlg-welcome-message,.agent-dlg-bubble,.agent-dlg-memory,.particle-globe,.chat-message,.conversation-message,.message-bubble,.context-menu,.dropdown-menu,.popover,summary,video,canvas';
  const textSelector='h1,h2,h3,h4,p,label,pre,td,th,li,small,strong,span';
  const modalSelector='dialog[open],[aria-modal="true"],.studio-cosmos-fullscreen[open]';
  const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
  const rect=(x,y,size,pad=3)=>({x,y,left:x-pad,top:y-pad,right:x+size+pad,bottom:y+size+pad});
  const corridor=(a,b)=>({left:Math.min(a.left,b.left),top:Math.min(a.top,b.top),right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)});
  const inflate=(r,p)=>({left:r.left-p,top:r.top-p,right:r.right+p,bottom:r.bottom+p});
  const point=(r,a,c)=>[c+Math.cos(a)*r,c+Math.sin(a)*r];
  function wedge(inner,outer,start,end){
    const c=outer,p=point(outer,start,c),q=point(outer,end,c),a=point(inner,start,c),b=point(inner,end,c);
    return 'M'+p.join(' ')+'A'+outer+' '+outer+' 0 0 1 '+q.join(' ')+'L'+b.join(' ')+'A'+inner+' '+inner+' 0 0 0 '+a.join(' ')+'Z';
  }
  let active=null;
  function mount(shell,context={}){
    if(!shell?.isConnected)return null;if(active?.root.isConnected){active.refresh();return active;}
    const state=read(),box=el('div','studio-agent-companion'),button=el('button','agent-companion-avatar-button'),art=el('span','agent-companion-art'),badge=el('span','agent-companion-activity'),menu=svg('svg',{class:'agent-companion-ring',role:'menu','aria-label':tr('Действия агента','Agent actions')});
    button.type='button';button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');art.setAttribute('aria-hidden','true');badge.setAttribute('aria-hidden','true');badge.hidden=true;menu.setAttribute('hidden','');menu.setAttribute('aria-hidden','true');button.append(art,badge);box.append(menu,button);document.body.append(box);
    let disposed=false,drag=null,suppressClickUntil=0,layoutTimer=0,scrollTimer=0,roamTimer=0,interaction=null,legacyInteraction=null,compactInteraction=null,chatClickTimer=0,pointerReleaseTimer=0,ringRadius=0,action='idle',activityKind='idle',onboarding=true,lastProfile=null,modal=false,hovered=false,pointerHeld=false,keyboardMode=false,lastPointer=null,current=null,menuOpen=false,menuOrigin=null,motionUntil=0,heading={x:-.55,y:.835},curveAnimation=null,geometryCache=null,geometryDirty=true,geometryAt=0,ringTimer=0,flightTimer=0,flightSerial=0,ringPending=false,basePreference=null,flightCount=0,repositionRequested=false,dropLanding=false,placementHoldUntil=0,settleTimer=0;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)'),fallback=()=>({id:'studio-agent-default',name:tr('Агент','Agent'),builtin:'pixelCat',visible:true,assets:{}});
    const motionOff=()=>reduced.matches||document.documentElement.classList.contains('motion-off');
    const activityGlyph={thinking:'…',working:'↻',writing:'✎',speaking:'♪',success:'✓',error:'!',recording:'◉'};
    function makeFallback(){art.replaceChildren();const face=el('span','agent-companion-fallback');face.append(el('i','agent-companion-eye'),el('i','agent-companion-eye'));art.append(face);}
    function makeQuestion(){if(art.dataset.mark==='studio-question-v1')return;art.dataset.mark='studio-question-v1';const q=svg('svg',{viewBox:'0 0 16 16',class:'agent-companion-question','aria-hidden':'true'}),rows=['0001111111100000','0011111111110000','0011000011110000','0000000011110000','0000000111100000','0000001111000000','0000011110000000','0000011100000000','0000011100000000','0000000000000000','0000011100000000','0000011100000000'];for(let y=0;y<rows.length;y++)for(let x=0;x<16;x++)if(rows[y][x]==='1')q.append(svg('rect',{x,y:y+2,width:1,height:1,class:x<7?'question-light':'question-main'}));art.replaceChildren(q)}
    function updateActivity(){const actual=root.StudioAgentActivity?.getKind?.();if(Object.hasOwn(ACTIONS,actual))activityKind=actual;else activityKind=action;box.dataset.action=action;box.dataset.activity=activityKind;badge.hidden=!activityGlyph[activityKind];badge.textContent=activityGlyph[activityKind]||'';labels()}
    function labels(){const status=(ACTIONS[activityKind]||ACTIONS.idle)[en()?0:1];button.setAttribute('aria-label',tr('Агент','Agent')+'. '+status+'. '+tr('Открыть действия','Open actions'));button.title=status+' · '+tr('Действия агента','Agent actions');menu.setAttribute('aria-label',tr('Действия агента','Agent actions'));for(const n of menu.querySelectorAll('[data-action]')){const a=[...ACTION_MENU,...ONBOARD_MENU].find(x=>x.id===n.dataset.action);if(a){n.setAttribute('aria-label',en()?a.en:a.ru);n.querySelector('title').textContent=en()?a.en:a.ru}}}
    function paint(){
      if(disposed)return;const personas=root.StudioPersonas,selected=personas?.getActive?.(),p=selected?.profile;
      action=Object.hasOwn(ACTIONS,selected?.action)?selected.action:'idle';const unset=!p||p.id==='default'&&p.builtin==='orbit'&&!p.visible&&!p.design&&!Object.keys(p.assets||{}).length;onboarding=unset;box.dataset.onboarding=String(unset);
      lastProfile=unset?fallback():p;
      // Browser-local screen placement and visibility are never taken from the shared persona profile.
      updateActivity();
      if(unset)makeQuestion();else if(personas?.renderAvatar){try{Promise.resolve(personas.renderAvatar(art,lastProfile,action,context)).catch(makeFallback)}catch{makeFallback()}}else makeFallback();scheduleLayout();
    }
    function fullSize(v=viewport()){const mobile=v.w<=760,preference=Number(lastProfile?.size);return Number.isFinite(preference)?clamp(preference,48,mobile?Math.min(76,Math.max(48,Math.floor(v.w*.20))):112):mobile?48:58}
    function minSize(v,preferred=fullSize(v)){return Math.min(preferred,Math.max(v.w<=760?46:54,Math.round(preferred*.84)))}
    const visiblePreference=()=>!state.hidden;
    const isModal=()=>[...document.querySelectorAll(modalSelector)].some(n=>!box.contains(n)&&!n.hidden&&n.getBoundingClientRect().width>0);
    // Cache immutable viewport geometry. Mouse moves only update the pointer
    // exclusion rectangle; streamed tokens do not force synchronous DOM scans.
    function blockers(v,size,withPointer=true,allowDecoration=false){
      const now=performance.now(),key=[Math.round(v.x),Math.round(v.y),Math.round(v.w),Math.round(v.h),size].join(':');
      if(!geometryCache||geometryCache.key!==key||geometryDirty&&now-geometryAt>=320){
        const controls=[],text=[],decoration=[];let crowded=false;
        for(const node of document.querySelectorAll(hitSelector+','+textSelector)){
          if(box.contains(node)||node.closest('[hidden],.hidden,.agent-companion-panel,.studio-companion-panel'))continue;
          const message=node.closest('.conversation-message,.chat-message,.message-bubble');if(message&&message!==node)continue;
          const r=node.getBoundingClientRect();if(r.width<2||r.height<2||r.bottom<v.y||r.top>v.y+v.h||r.right<v.x||r.left>v.x+v.w)continue;
          const edge=r.left<=v.x+size+24||r.right>=v.x+v.w-size-24;
          if(controls.length+text.length>450&&!edge){crowded=true;continue}
          if(getComputedStyle(node).visibility==='hidden')continue;
          if(node.matches('.particle-globe,canvas'))decoration.push(r);else if(node.matches(hitSelector))controls.push(r);
          else if(node.childElementCount===0&&node.textContent?.trim())text.push(r);
        }
        geometryCache={key,controls,text,decoration,crowded};geometryAt=now;geometryDirty=false;
      }
      const controls=allowDecoration?geometryCache.controls.slice():[...geometryCache.controls,...geometryCache.decoration],focused=document.activeElement;
      if(focused&&focused!==document.body&&!box.contains(focused)&&focused.matches?.(hitSelector)){const r=focused.getBoundingClientRect();if(r.width&&r.height)controls.push(inflate(r,10))}
      if(withPointer&&lastPointer&&!lastPointer.inside&&now-lastPointer.at<1100){const {x,y}=lastPointer;controls.push({left:x-38,top:y-38,right:x+38,bottom:y+38})}
      return {controls,text:geometryCache.text,crowded:geometryCache.crowded};
    }
    function collision(r,b){let control=0,text=0;for(const c of b.controls)control+=overlap(r,c);for(const t of b.text)text+=overlap(r,t);return {control,text}}
    function safe(r,b){const c=collision(r,b);return c.control<=1&&c.text<=1}
    function inView(p,v,size){return p&&p.x>=v.x+5&&p.y>=v.y+5&&p.x+size<=v.x+v.w-5&&p.y+size<=v.y+v.h-5}
    function candidates(v,size,base,interior=false){
      const pad=8,top=v.y+pad,bottom=Math.max(top,v.y+v.h-size-pad),rows=[clamp(base?.y??(v.y+v.h*state.y-size/2),top,bottom)];
      const step=Math.max(40,size*.82);for(let d=1;d<=9;d++)rows.push(clamp(rows[0]-d*step,top,bottom),clamp(rows[0]+d*step,top,bottom));rows.push(top,bottom);
      const points=[];for(const dock of [state.dock,state.dock==='right'?'left':'right'])for(const yy of new Set(rows)){const xx=dock==='right'?v.x+v.w-size-pad:v.x+pad;points.push({...rect(xx,yy,size),dock})}
      if(interior)for(const fx of [.16,.27,.39,.51,.63,.76,.87])for(const fy of [.12,.21,.33,.46,.60,.75]){const xx=clamp(v.x+v.w*fx-size/2,v.x+pad,v.x+v.w-size-pad),yy=clamp(v.y+v.h*fy-size/2,top,bottom);points.push({...rect(xx,yy,size),dock:fx<.5?'left':'right',interior:true})}
      return points;
    }
    function actualPosition(){
      if(!current)return null;
      if(performance.now()<motionUntil&&!box.hidden){const r=box.getBoundingClientRect();if(r.width>1&&r.height>1)return {x:r.left,y:r.top,size:r.width,dock:current.dock}}
      return {...current};
    }
    function lineHits(a,b,r,pad){
      // Liang–Barsky style slab intersection in center coordinates.
      let lo=0,hi=1;
      for(const [x,dx,min,max] of [[a.x,b.x-a.x,r.left-pad,r.right+pad],[a.y,b.y-a.y,r.top-pad,r.bottom+pad]]){
        if(Math.abs(dx)<1e-8){if(x<=min||x>=max)return false;continue}
        let t1=(min-x)/dx,t2=(max-x)/dx;if(t1>t2)[t1,t2]=[t2,t1];lo=Math.max(lo,t1);hi=Math.min(hi,t2);if(lo>=hi)return false;
      }
      return hi>0&&lo<1;
    }
    function clearFlight(from,to,b){
      if(!from||!to)return false;
      const a={x:from.x+from.size/2,y:from.y+from.size/2},q={x:to.x+to.size/2,y:to.y+to.size/2},pad=Math.max(from.size,to.size)/2+3;
      return !b.controls.some(r=>lineHits(a,q,r,pad))&&!b.text.some(r=>lineHits(a,q,r,pad));
    }
    function localCandidates(v,size,base){
      const pts=[],seen=new Set(),add=(x,y)=>{x=clamp(x,v.x+8,v.x+v.w-size-8);y=clamp(y,v.y+8,v.y+v.h-size-8);const k=Math.round(x)+':'+Math.round(y);if(!seen.has(k)){seen.add(k);pts.push({...rect(x,y,size),dock:x+size/2<v.x+v.w/2?'left':'right',interior:true})}};
      if(base){const cx=base.x+(base.size-size)/2,cy=base.y+(base.size-size)/2;for(const d of [16,30,52,84,120,168,230,285])for(const a of [0,Math.PI/4,Math.PI/2,Math.PI*3/4,Math.PI,Math.PI*5/4,Math.PI*3/2,Math.PI*7/4])add(cx+Math.cos(a)*d,cy+Math.sin(a)*d)}
      return pts;
    }
    function flightRoute(from,dest,b,v){
      if(!from)return null;
      if(clearFlight(from,dest,b))return [dest];
      // A short, bounded search for an elbow/midpoint. The ring does not jump
      // to a disconnected area just because the other end would be empty.
      const size=dest.size,center={x:(from.x+dest.x)/2,y:(from.y+dest.y)/2,size},nodes=[...localCandidates(v,size,from),...localCandidates(v,size,dest),...localCandidates(v,size,center),...candidates(v,size,from,true)].map(p=>({...p,size})).filter(p=>safe(rect(p.x,p.y,size),b));
      const first=nodes.filter(p=>clearFlight(from,p,b)).sort((a,q)=>Math.hypot(a.x-dest.x,a.y-dest.y)-Math.hypot(q.x-dest.x,q.y-dest.y)).slice(0,24);
      let best=null,score=Infinity;for(const p of first){if(clearFlight(p,dest,b)){const cost=Math.hypot(p.x-from.x,p.y-from.y)+Math.hypot(dest.x-p.x,dest.y-p.y);if(cost<score){score=cost;best=[p,dest]}}}
      if(best)return best;
      const last=nodes.filter(p=>clearFlight(p,dest,b)).sort((a,q)=>Math.hypot(a.x-from.x,a.y-from.y)-Math.hypot(q.x-from.x,q.y-from.y)).slice(0,24);
      for(const p of first)for(const q of last)if(clearFlight(p,q,b)){const cost=Math.hypot(p.x-from.x,p.y-from.y)+Math.hypot(q.x-p.x,q.y-p.y)+Math.hypot(dest.x-q.x,dest.y-q.y);if(cost<score){score=cost;best=[p,q,dest]}}
      return best;
    }
    function stopFlight(){flightSerial++;clearTimeout(flightTimer);flightTimer=0;ringPending=false;box.classList.remove('is-travelling');}
    function followFlight(route,b,done,deliberate=false){
      stopFlight();const serial=flightSerial;
      const next=i=>{
        if(disposed||serial!==flightSerial)return;
        if(i>=route.length){box.classList.remove('is-travelling');done?.();return}
        box.classList.add('is-travelling');const p=route[i],duration=setPosition(p,p.size,b,true,{deliberate,quick:true});
        flightTimer=setTimeout(()=>next(i+1),duration?duration+35:30);
      };
      next(0);
    }
    function choose(v,size,b,base=null,roam=false,preferDock=false){
      const start=base?rect(base.x,base.y,size):null;let best=null,score=Infinity;
      const interior=!b.crowded&&v.w>=320,goals=[[.29,.22],[.43,.16],[.24,.40],[.53,.28],[.32,.52],[.68,.20]],goal=goals[Math.floor(flightCount/4)%goals.length],gx=v.x+v.w*goal[0],gy=v.y+v.h*goal[1],goalDistance=base?Math.hypot(base.x+base.size/2-gx,base.y+base.size/2-gy):0;
      for(const p of [...candidates(v,size,base,interior),...(base?localCandidates(v,size,base):[])]){
        if(!safe(p,b))continue;
        const cx=p.x+size/2,cy=p.y+size/2,fx=(cx-v.x)/v.w,fy=(cy-v.y)/v.h,preference=fx*24+fy*19;
        const distance=start?Math.hypot(p.x-start.x,p.y-start.y):preferDock?Math.abs(cy-(v.y+v.h*state.y)):Math.hypot(cx-(v.x+v.w*.34),cy-(v.y+v.h*.24));
        if(roam){if(!start||distance<12||distance>Math.max(285,size*4.4)||!clearFlight(base,{...p,size},b))continue;
          const dx=(p.x-start.x)/distance,dy=(p.y-start.y)/distance,alignment=dx*heading.x+dy*heading.y,progress=goalDistance>Math.max(120,size*2)?clamp((goalDistance-Math.hypot(cx-gx,cy-gy))/distance,-1,1):0,cost=Math.abs(distance-size*2.15)+(1-alignment)*20-progress*65+preference+(p.interior?-18:0)+Math.random()*14;if(cost<score){score=cost;best=p}
        }else{const cost=preferDock?distance+(p.dock===state.dock?0:80)+(p.interior?80:0):distance+preference*.45+(p.interior?0:18);if(cost<score){score=cost;best=p}}
      }return best;
    }
    // When the whole viewport is occupied, keep a small reachable character at
    // the least obstructive edge instead of losing the user's assistant.
    function edgePerch(v,size,b,base){
      const points=candidates(v,size,base,false);let best=null,score=Infinity;
      for(const candidate of points){const p={...candidate,x:clamp(candidate.x,v.x+12,v.x+v.w-size-20),y:clamp(candidate.y,v.y+10,v.y+v.h-size-20)},c=collision(rect(p.x,p.y,size,0),b),distance=base?Math.hypot(p.x-base.x,p.y-base.y):Math.abs(p.y+size/2-(v.y+v.h*state.y));
        const cost=c.control*16+c.text*3+distance*.8+(p.dock===state.dock?0:12);
        if(cost<score){score=cost;best=p}
      }
      return best;
    }
    function flightFrames(from,dest,b,v){
      const x0=from.x+from.size/2,y0=from.y+from.size/2,x1=dest.x+dest.size/2,y1=dest.y+dest.size/2,dx=x1-x0,dy=y1-y0,d=Math.hypot(dx,dy);if(d<12)return null;
      const nx=-dy/d,ny=dx/d,side=heading.x*nx+heading.y*ny,desired=clamp(side*d*.45+Math.sin(flightCount*1.7)*d*.12,-25,25);
      // Validate every swept segment, including the changing avatar footprint.
      // The browser interpolates the keyframes; there is no per-frame JS loop.
      for(const bend of [desired,desired*.5,0]){const frames=[];let prior=from,ok=true;
        for(let i=0;i<=12;i++){const t=i/12,arc=4*t*(1-t)*bend,size=from.size+(dest.size-from.size)*t,p={x:x0+dx*t+nx*arc-size/2,y:y0+dy*t+ny*arc-size/2,size};if(!inView(p,v,size)||i&&!clearFlight(prior,p,b)){ok=false;break}frames.push({offset:t,transform:'translate3d('+p.x+'px,'+p.y+'px,0)',width:size+'px',height:size+'px'});prior=p}
        if(ok)return frames;
      }return null;
    }
    function cancelCurve(from){if(!curveAnimation)return;box.classList.add('is-redocking');curveAnimation.cancel();curveAnimation=null;box.classList.remove('is-curved-flight');if(from){box.style.setProperty('--agent-x',from.x+'px');box.style.setProperty('--agent-y',from.y+'px');box.style.setProperty('--agent-size',from.size+'px');box.getBoundingClientRect()}}
    function setPosition(p,size,b,animate=true,options={}){
      const from=actualPosition(),v=viewport(),dest={x:p.x,y:p.y,size,dock:p.dock||state.dock};
      cancelCurve(from);const valid=from&&inView(from,v,from.size)&&inView(dest,v,size);
      const glide=animate&&!motionOff()&&valid&&(clearFlight(from,dest,b)||options.deliberate===true);
      const distance=from?Math.hypot(dest.x-from.x,dest.y-from.y):0;
      const duration=glide?Math.round(options.escape?clamp(250+distance*1.65,280,720):options.roam?clamp(480+distance*3.25,680,1480):clamp((options.quick?490:660)+distance*(options.quick?2.1:4.7),options.quick?380:720,options.quick?1120:1750)):0;
      const frames=glide&&options.roam&&typeof box.animate==='function'?flightFrames(from,dest,b,v):null;
      clearTimeout(settleTimer);box.classList.toggle('is-redocking',!glide);box.classList.toggle('is-curved-flight',!!frames);box.classList.toggle('is-flying',glide);box.classList.toggle('is-escaping',glide&&options.escape===true);if(glide)settleTimer=setTimeout(()=>{box.classList.remove('is-flying','is-escaping');box.style.setProperty('--agent-bank','0deg')},duration+25);
      box.style.setProperty('--agent-flight-ms',duration+'ms');box.style.setProperty('--agent-size',size+'px');box.style.setProperty('--agent-x',p.x+'px');box.style.setProperty('--agent-y',p.y+'px');
      box.style.setProperty('--agent-bank',glide&&from?clamp((p.x-from.x)/24,-5,5)+'deg':'0deg');box.dataset.dock=dest.dock;current=dest;motionUntil=glide?performance.now()+duration+20:0;
      if(frames){try{box.getBoundingClientRect();const a=box.animate(frames,{duration,easing:'cubic-bezier(.36,.15,.3,.96)'});curveAnimation=a;a.onfinish=()=>{if(curveAnimation===a){curveAnimation=null;box.classList.remove('is-curved-flight')}}}catch{box.classList.remove('is-curved-flight')}}
      if(!glide){if(!options.quiet)box.classList.add('is-arriving');box.getBoundingClientRect();requestAnimationFrame(()=>{box.classList.remove('is-redocking');if(!options.quiet)setTimeout(()=>box.classList.remove('is-arriving'),240)})}
      return duration;
    }
    function freezeFlight(){
      if(!current||menuOpen||interaction?.isOpen?.()||drag)return;
      if(performance.now()>=motionUntil&&!box.classList.contains('is-travelling'))return;
      const p=actualPosition();if(!p)return;stopFlight();clearTimeout(settleTimer);box.classList.remove('is-arriving');setPosition(p,p.size,{controls:[],text:[]},false,{quiet:true});
    }
    function pointerGap(p,x,y){return Math.hypot(Math.max(p.x-x,0,x-p.x-p.size),Math.max(p.y-y,0,y-p.y-p.size))}
    function clearPointerRelease(){clearTimeout(pointerReleaseTimer);pointerReleaseTimer=0}
    function approach(e,force=false,previous=null){
      if(menuOpen||menu.classList.contains('is-closing')||(box.classList.contains('is-escaping')&&box.dataset.perched!=='true')||interaction?.isOpen?.()||drag||box.hidden||!current||e.pointerType==='touch'&&!force)return;
      const p=actualPosition(),now=performance.now();if(!p)return;
      const gap=pointerGap(p,e.clientX,e.clientY),swept=previous&&now-previous.at<240&&lineHits({x:previous.x,y:previous.y},{x:e.clientX,y:e.clientY},rect(p.x,p.y,p.size,0),44);
      const near=force||gap<=(pointerHeld?76:48)||swept;
      if(near){
        clearPointerRelease();pointerHeld=true;placementHoldUntil=Math.max(placementHoldUntil,now+420);freezeFlight();
        // A fast move may cross the approach zone and end beyond it. Hold briefly,
        // then resume without waiting for another mousemove or snapping to a dock.
        if(!force&&gap>76)pointerReleaseTimer=setTimeout(()=>{pointerReleaseTimer=0;if(!menuOpen&&!interaction?.isOpen?.()&&!hovered&&lastPointer&&actualPosition()&&pointerGap(actualPosition(),lastPointer.x,lastPointer.y)>76){pointerHeld=false;scheduleLayout()}},230);
      }else if(pointerHeld){clearPointerRelease();pointerHeld=false;scheduleLayout()}
    }
    function clearChatClick(){clearTimeout(chatClickTimer);chatClickTimer=0;menu.querySelector('[data-action=chat]')?.classList.remove('is-waiting-click')}
    function restoreOrigin(){const origin=menuOrigin;menuOrigin=null;if(origin){const actual=actualPosition();if(actual&&Math.hypot(actual.x-origin.x,actual.y-origin.y)<3&&Math.abs(actual.size-origin.size)<2){scheduleLayout();return}const v=viewport(),b=blockers(v,origin.size,false,true);if(inView(origin,v,origin.size)&&safe(rect(origin.x,origin.y,origin.size),b)){const route=flightRoute(actualPosition(),origin,b,v);if(route){followFlight(route,b,()=>scheduleLayout());return}}}scheduleLayout()}
    function closeRing(restore=true,focus=false,keepOrigin=false){
      clearChatClick();if(!menuOpen)return;stopFlight();menuOpen=false;menu.setAttribute('aria-hidden','true');for(const n of menu.querySelectorAll('[role=menuitem]'))n.setAttribute('tabindex','-1');menu.classList.add('is-closing');clearTimeout(ringTimer);const finish=()=>{if(!menuOpen){menu.setAttribute('hidden','');menu.classList.remove('is-closing');box.classList.remove('is-ring-open');if(restore){pointerHeld=false;hovered=button.matches(':hover');restoreOrigin()}}};if(motionOff())finish();else ringTimer=setTimeout(finish,180);button.setAttribute('aria-expanded','false');if(!restore&&!keepOrigin)menuOrigin=null;if(focus)button.focus({preventScroll:true});if(restore)scheduleLayout();
    }
    function closePanel(restore=true){if(interaction?.isOpen?.())interaction.close(restore);button.setAttribute('aria-expanded',String(menuOpen))}
    function panel(){if(!legacyInteraction&&root.StudioCompanionInteraction?.create)legacyInteraction=root.StudioCompanionInteraction.create({anchor:button,context,onOpen:()=>{box.classList.add('is-open');button.setAttribute('aria-expanded','true')},onClose:()=>{pointerHeld=false;hovered=button.matches(':hover');box.classList.remove('is-open');button.setAttribute('aria-expanded','false');if(menuOrigin)restoreOrigin();scheduleLayout()}});interaction=legacyInteraction;return interaction}
    function compactPanel(){
      if(compactInteraction){interaction=compactInteraction;return compactInteraction}
      const card=el('section','agent-companion-dialog'),header=el('header','agent-companion-dialog-header'),title=el('span','agent-companion-dialog-title'),actions=el('div','agent-companion-dialog-actions'),expand=el('button','agent-companion-dialog-control'),dismiss=el('button','agent-companion-dialog-control'),host=el('div','agent-companion-dialog-body');
      card.hidden=true;card.inert=true;card.setAttribute('role','region');expand.type=dismiss.type='button';expand.textContent='↗';dismiss.textContent='×';actions.append(expand,dismiss);header.append(title,actions);card.append(header,host);box.append(card);
      let opened=false,mounted=null,generation=0;
      function compactLabels(){title.textContent=tr('Диалог с агентом','Agent conversation');card.setAttribute('aria-label',title.textContent);expand.setAttribute('aria-label',tr('Открыть полный диалог','Open full conversation'));expand.title=expand.getAttribute('aria-label');dismiss.setAttribute('aria-label',tr('Закрыть диалог','Close conversation'));dismiss.title=dismiss.getAttribute('aria-label')}
      function placePanel(){
        if(!opened||box.hidden)return;const v=viewport(),pad=10,gap=12;let r=box.getBoundingClientRect();
        const maxW=Math.max(140,v.w-2*pad),idealW=Math.min(370,maxW),idealH=Math.max(130,Math.min(440,v.h-2*pad,Math.max(240,v.h*.63)));
        const rs=v.x+v.w-r.right-pad-gap,ls=r.left-v.x-pad-gap;let bs=v.y+v.h-r.bottom-pad-gap,as=r.top-v.y-pad-gap;
        let w=idealW,h=idealH,x,y,side;
        if(Math.max(rs,ls)>=Math.min(270,idealW)){
          const right=rs>=ls;w=Math.min(idealW,right?rs:ls);side=right?'right':'left';x=right?r.right+gap:r.left-gap-w;y=clamp(r.top+r.height/2-h*.38,v.y+pad,v.y+v.h-h-pad);
        }else{
          const below=bs>=as,minimumH=Math.min(310,idealH),keyboard=innerWidth<=760&&innerHeight-v.h>90;side=below?'below':'above';if(!keyboard&&Math.max(bs,as)<minimumH&&v.h>=minimumH+r.height+2*pad+gap){const py=below?Math.min(r.top,v.y+v.h-pad-gap-minimumH-r.height):Math.max(r.top,v.y+pad+gap+minimumH);setPosition({x:r.left,y:py,dock:current?.dock||state.dock},r.width,{controls:[],text:[]},false,{quiet:true});r=box.getBoundingClientRect();bs=v.y+v.h-r.bottom-pad-gap;as=r.top-v.y-pad-gap}const avail=below?bs:as;h=Math.min(idealH,Math.max(130,avail));h=Math.min(h,v.h-2*pad);w=idealW;x=clamp(r.left+r.width/2-w/2,v.x+pad,v.x+v.w-w-pad);y=below?r.bottom+gap:r.top-gap-h;
          y=clamp(y,v.y+pad,v.y+v.h-h-pad);
        }
        x=clamp(x,v.x+pad,v.x+v.w-w-pad);y=clamp(y,v.y+pad,v.y+v.h-h-pad);
        card.dataset.side=side;card.style.setProperty('--compact-left',Math.round(x-r.left)+'px');card.style.setProperty('--compact-top',Math.round(y-r.top)+'px');card.style.setProperty('--compact-width',Math.round(w)+'px');card.style.setProperty('--compact-height',Math.round(h)+'px');card.style.setProperty('--compact-arrow-x',Math.round(clamp(r.left+r.width/2-x,15,w-15))+'px');card.style.setProperty('--compact-arrow-y',Math.round(clamp(r.top+r.height/2-y,15,h-15))+'px');
      }
      function close(restore=true){
        if(!opened)return;opened=false;generation++;try{mounted?.dispose?.()}catch{}mounted=null;host.replaceChildren();window.StudioModalMotion.conceal(card,()=>card.hidden=true);pointerHeld=false;hovered=button.matches(':hover');box.classList.remove('is-open');button.setAttribute('aria-expanded',String(menuOpen));if(restore&&menuOrigin)restoreOrigin();else if(!restore)menuOrigin=null;scheduleLayout();
      }
      function expandFull(){close(false);if(typeof context.openAgentDialog==='function')context.openAgentDialog('chat');else context.go?.('agent')}
      function openMode(mode='chat',keyboard=false){
        if(opened){placePanel();return}opened=true;const serial=++generation;window.StudioModalMotion.reveal(card,()=>card.hidden=false);compactLabels();box.classList.add('is-open');button.setAttribute('aria-expanded','true');placePanel();
        try{
          const result=context.mountAgentDialog(host,{compact:true,onExpand:expandFull});
          Promise.resolve(result).then(instance=>{
            if(!opened||disposed||serial!==generation){instance?.dispose?.();return}
            mounted=instance||null;mounted?.openMode?.(mode);placePanel();
            if(keyboard)host.querySelector('textarea,[contenteditable=true],input')?.focus({preventScroll:true});
          }).catch(()=>{if(opened&&serial===generation){close(false);context.openAgentDialog?.('chat')}});
        }catch{close(false);context.openAgentDialog?.('chat')}
      }
      expand.addEventListener('click',()=>{const nested=host.querySelector('.agent-dlg-expand');if(nested)nested.click();else expandFull()});dismiss.addEventListener('click',()=>{close();button.focus({preventScroll:true})});
      compactInteraction={root:card,isOpen:()=>opened,openMode,open:()=>openMode(),close,place:placePanel,refresh:()=>{compactLabels();if(mounted?.refresh)mounted.refresh();else mounted?.update?.();placePanel()},dispose:()=>{close(false);card.remove()}};
      interaction=compactInteraction;return compactInteraction;
    }
    function activate(mode,full=false,keyboard=false){
      clearChatClick();if(onboarding){closeRing(true);context.go?.(mode);return}
      if(mode==='chat'&&!full&&typeof context.mountAgentDialog==='function'){closeRing(false,false,true);compactPanel().openMode('chat',keyboard);return}
      if(typeof context.openAgentDialog==='function'){closeRing(false);closePanel(false);context.openAgentDialog(mode);return}
      closeRing(false,false,true);const p=panel();if(p){if(p.openMode)p.openMode(mode);else p.open()}else context.go?.('agent');
    }
    function chatClick(e){
      if(onboarding||typeof context.mountAgentDialog!=='function'){activate('chat');return}
      if(e.detail===0){activate('chat',false,true);return}
      if(chatClickTimer||e.detail>=2){activate('chat',true);return}
      menu.querySelector('[data-action=chat]')?.classList.add('is-waiting-click');
      chatClickTimer=setTimeout(()=>{chatClickTimer=0;if(menuOpen&&!disposed)activate('chat')},CHAT_DOUBLE_MS);
    }
    function buildRing(size){
      const inner=size/2+6,outer=inner+(innerWidth<=760?44:46),diameter=outer*2;menu.replaceChildren();menu.setAttribute('viewBox','0 0 '+diameter+' '+diameter);menu.style.width=diameter+'px';menu.style.height=diameter+'px';
      const actions=onboarding?ONBOARD_MENU:ACTION_MENU,step=Math.PI*2/actions.length;
      for(let i=0;i<actions.length;i++){
        const a=actions[i],middle=-Math.PI/2+i*step,gap=.035,start=middle-step/2+gap,end=middle+step/2-gap;
        const group=svg('g',{class:'agent-ring-sector',role:'menuitem',tabindex:i===0?0:-1,'data-action':a.id,'aria-label':en()?a.en:a.ru});
        const title=svg('title');title.textContent=en()?a.en:a.ru;group.append(title,svg('path',{class:'agent-ring-slice',d:wedge(inner,outer,start,end)}));
        const [ix,iy]=point((inner+outer)/2,middle,outer),icon=svg('g',{class:'agent-ring-icon',transform:'translate('+ix+' '+iy+') scale(1.12) translate(-12 -12)'});
        for(const d of a.icon)icon.append(svg('path',{d}));if(a.dots)for(const x of [5,12,19])icon.append(svg('circle',{cx:x,cy:12,r:1.55,class:'agent-ring-dot'}));group.append(icon);
        group.addEventListener('click',e=>{e.stopPropagation();if(a.id==='chat')chatClick(e);else activate(a.id)});group.addEventListener('dblclick',e=>{if(a.id==='chat'&&menuOpen&&typeof context.mountAgentDialog==='function'){e.preventDefault();e.stopPropagation();activate('chat',true)}});group.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(a.id,false,true)}else if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key)){e.preventDefault();const list=[...menu.querySelectorAll('[role=menuitem]')],next=(i+(['ArrowRight','ArrowDown'].includes(e.key)?1:list.length-1))%list.length;list.forEach((n,j)=>n.setAttribute('tabindex',j===next?0:-1));list[next].focus()}});
        menu.append(group);
      }return outer;
    }
    function openRing(keyboard=false){
      if(menuOpen||!current||modal||!visiblePreference())return;if(interaction?.isOpen?.()){closePanel();return}
      const v=viewport(),from=actualPosition();if(!from)return;const size=from.size,outer=buildRing(size);ringRadius=outer;if(v.w<outer*2+12||v.h<outer*2+12)return;
      menuOrigin={...from};const minX=v.x+outer+7,maxX=v.x+v.w-outer-7,minY=v.y+outer+7,maxY=v.y+v.h-outer-7,preferredX=clamp(from.x+size/2,minX,maxX),preferredY=clamp(from.y+size/2,minY,maxY);
      // A deliberately opened menu is a temporary overlay. Never hunt for a
      // distant empty seat: keep it under the pointer unless the viewport edge
      // requires the smallest possible adjustment.
      const geometry=blockers(v,size,false,true),target={x:preferredX-size/2,y:preferredY-size/2,size,dock:from.dock};
      menuOpen=true;clearTimeout(ringTimer);menu.classList.remove('is-closing');menu.setAttribute('hidden','');menu.setAttribute('aria-hidden','true');button.setAttribute('aria-expanded','true');
      const reveal=()=>{if(!menuOpen||disposed)return;ringPending=false;menu.classList.remove('is-closing');menu.removeAttribute('hidden');menu.setAttribute('aria-hidden','false');box.classList.add('is-ring-open');if(keyboard)menu.querySelector('[role=menuitem]')?.focus();scheduleLayout()};
      if(motionOff()||Math.hypot(target.x-from.x,target.y-from.y)<3){stopFlight();setPosition(target,size,geometry,false,{quiet:true});reveal();return}
      followFlight([target],geometry,reveal,true);ringPending=true;
    }
    function place(roam=false){
      layoutTimer=0;if(disposed||drag)return;const v=viewport(),paused=document.hidden||motionOff(),keyboard=innerWidth<=760&&innerHeight-v.h>90;
      modal=isModal();const shellHidden=shell.hidden||shell.classList.contains('hidden')||!shell.isConnected,panelOpen=!!interaction?.isOpen?.();box.classList.toggle('is-paused',paused);
      box.hidden=shellHidden||modal||!!(document.fullscreenElement||document.webkitFullscreenElement)||!visiblePreference()||keyboard&&!panelOpen||document.hidden||v.w<240||v.h<200&&!panelOpen;
      if(box.hidden){closeRing(false);closePanel(false);return}
      if(panelOpen){const r=box.getBoundingClientRect();if(interaction===compactInteraction){if(!keyboard&&(r.left<v.x+3||r.right>v.x+v.w-3||r.top<v.y+3||r.bottom>v.y+v.h-3)){const p={x:clamp(r.left,v.x+5,v.x+v.w-r.width-5),y:clamp(r.top,v.y+5,v.y+v.h-r.height-5),size:r.width,dock:current?.dock||state.dock};setPosition(p,p.size,{controls:[],text:[]},false,{quiet:true})}interaction.place?.();return}if(!keyboard&&(r.left<v.x-2||r.right>v.x+v.w+2))closePanel();else{interaction.place?.();return}}
      if(menuOpen){if(ringPending)return;if(v.w<ringRadius*2+12||v.h<ringRadius*2+12){closeRing(true);return}const p=actualPosition();if(p){const x=clamp(p.x+p.size/2,v.x+ringRadius+7,v.x+v.w-ringRadius-7)-p.size/2,y=clamp(p.y+p.size/2,v.y+ringRadius+7,v.y+v.h-ringRadius-7)-p.size/2;if(Math.hypot(x-p.x,y-p.y)>1)setPosition({...p,x,y},p.size,{controls:[],text:[]},false,{quiet:true})}return}
      if(menu.classList.contains('is-closing'))return;
      if(box.classList.contains('is-escaping')&&performance.now()<motionUntil)return;
      if(!roam&&box.classList.contains('is-travelling')&&!menuOpen&&performance.now()<motionUntil)return;
      if(roam&&(paused||box.dataset.perched==='true'&&!geometryDirty||performance.now()<placementHoldUntil||hovered||pointerHeld||keyboardMode&&button.matches(':focus-visible')||performance.now()<motionUntil||geometryDirty&&performance.now()-geometryAt<320||box.classList.contains('is-travelling')))return;
            const preferred=fullSize(v),changedBase=basePreference!==preferred;basePreference=preferred;
      const b=blockers(v,preferred,!pointerHeld&&!hovered&&!dropLanding,shell.dataset.page==='home');let size=preferred;
      if(dropLanding){
        dropLanding=false;repositionRequested=false;const from=actualPosition();if(!from)return;
        // A release is a new committed physical position, not the old dock.
        // Keep a free drop; otherwise fly to the nearest usable landing.
        if(inView(from,v,from.size)&&safe(rect(from.x,from.y,from.size),b)){armRoam();return}
        let landing=choose(v,from.size,b,from,false),landingSize=from.size;
        for(const s of [Math.max(minSize(v,preferred),Math.round(from.size*.90)),minSize(v,preferred)])if(!landing&&s<landingSize){landingSize=s;landing=choose(v,s,b,from,false)}
        if(landing){const target={...landing,size:landingSize},footprint=rect(from.x,from.y,from.size),escape={...b,controls:b.controls.filter(r=>overlap(footprint,r)<=1),text:b.text.filter(r=>overlap(footprint,r)<=1)};
          if(clearFlight(from,target,escape)){setPosition(target,landingSize,escape,true,{deliberate:true,escape:true});return}
          const route=flightRoute(from,target,escape,v);if(route){followFlight(route,escape,()=>scheduleLayout(),true);return}
          // If the user drops inside a large occupied area, still glide out
          // instead of jumping to a distant dock. Pointer events stay off.
          setPosition(target,landingSize,b,true,{deliberate:true,escape:true});return
        }
      }
      if(!repositionRequested&&(pointerHeld||hovered||keyboardMode&&button.matches(':focus-visible'))){const p=actualPosition();if(p&&inView(p,v,p.size)&&(box.dataset.perched==='true'||safe(rect(p.x,p.y,p.size),b))){freezeFlight();return}}
      if(!repositionRequested&&box.dataset.perched!=='true'&&current&&inView(current,v,current.size)&&safe(rect(current.x,current.y,current.size),b)){
        if(roam){
          const mobile=v.w<=760,cap=mobile?Math.min(76,Math.max(48,Math.floor(v.w*.20))):112,variation=[1,1.08,1.12,1.07,1,.95,.90,.96][flightCount++%8];
          const targetSize=clamp(Math.round(preferred*variation),minSize(v,preferred),cap),base=actualPosition()||current;
          const sizes=[targetSize,current.size,minSize(v,preferred)];
          for(const nextSize of new Set(sizes)){
            const next=choose(v,nextSize,b,base,true);
            if(next){const dx=next.x+nextSize/2-base.x-base.size/2,dy=next.y+nextSize/2-base.y-base.size/2,d=Math.hypot(dx,dy);setPosition(next,nextSize,b,true,{roam:true});if(d>4)heading={x:dx/d,y:dy/d};return}
          }
          // No safe travel path: remain alive with a bounded in-place resize.
          const centered={x:base.x+(base.size-targetSize)/2,y:base.y+(base.size-targetSize)/2,size:targetSize,dock:base.dock};
          if(inView(centered,v,targetSize)&&safe(rect(centered.x,centered.y,targetSize),b)&&clearFlight(base,centered,b))setPosition(centered,targetSize,b,true,{roam:true});
        }else if(changedBase&&current.size!==preferred&&safe(rect(current.x,current.y,preferred),b)&&inView(current,v,preferred))setPosition(current,preferred,b,true);
        else if(performance.now()<motionUntil){const a=box.getBoundingClientRect();if(!inView({x:a.left,y:a.top},v,a.width)||!clearFlight({x:a.left,y:a.top,size:a.width},current,b)){freezeFlight();scheduleLayout()}}
        return;
      }
      const from=actualPosition(),base=!repositionRequested&&from&&inView(from,v,from.size)?from:null;const wasRequested=repositionRequested;repositionRequested=false;if(wasRequested)placementHoldUntil=performance.now()+3200;
      // When content appears underneath, shrink in place if that suffices.
      if(!wasRequested&&base&&!safe(rect(base.x,base.y,base.size),b)){for(const s of [Math.max(minSize(v,preferred),Math.round(base.size*.90)),minSize(v,preferred)]){if(s>=base.size)continue;const p={x:base.x+(base.size-s)/2,y:base.y+(base.size-s)/2,size:s,dock:base.dock};if(inView(p,v,s)&&safe(rect(p.x,p.y,s),b)){setPosition(p,s,b,true,{deliberate:true,escape:true});return}}}
      let best=choose(v,size,b,base,false,wasRequested);
      for(const smaller of new Set([Math.max(minSize(v,preferred),Math.min(preferred,76)),minSize(v,preferred)]))if(!best&&smaller<size){size=smaller;best=choose(v,size,b,base,false,wasRequested)}
      if(!best){
        size=Math.min(preferred,44);
        best=choose(v,size,b,base,false,wasRequested)||edgePerch(v,size,b,base);
        if(best){const already=box.dataset.perched==='true';box.dataset.perched='true';
          if(!already||!current||Math.hypot(current.x-best.x,current.y-best.y)>2||current.size!==size)setPosition(best,size,b,true,{deliberate:true,escape:true});
          return}
      }
      delete box.dataset.perched;
      const target={...best,size};if(from&&inView(from,v,from.size)){
        if(clearFlight(from,target,b)){setPosition(target,size,b,true,{escape:!safe(rect(from.x,from.y,from.size),b)});return}
        // If a new control appears under the character, allow only the short
        // escape away from that already overlapping control, not new obstacles.
        const footprint=rect(from.x,from.y,from.size),escape={...b,controls:b.controls.filter(r=>overlap(footprint,r)<=1),text:b.text.filter(r=>overlap(footprint,r)<=1)};
        if(clearFlight(from,target,escape)){setPosition(target,size,escape,true,{deliberate:true,escape:true});return}
        const route=flightRoute(from,target,escape,v);if(route){followFlight(route,escape,()=>scheduleLayout(),true);return}
        if(!wasRequested){setPosition(target,size,b,true,{deliberate:true,escape:true});return}
      }
      // A resized viewport or changed layout with no viable corridor must
      // not leave the avatar outside the screen or covering a new control.
      setPosition(target,size,b,false);
    }
    function scheduleLayout(){if(disposed||layoutTimer)return;layoutTimer=setTimeout(()=>place(false),85)}
    function armRoam(){clearTimeout(roamTimer);if(disposed||document.hidden||motionOff())return;roamTimer=setTimeout(()=>{if(!disposed){place(true);armRoam()}},Math.max(160,Math.min(1650,motionUntil-performance.now()+45))+70+Math.random()*120)}
    function setVisible(visible,focus=false){if(disposed||typeof visible!=='boolean')return;state.hidden=!visible;state.visibilityExplicit=true;save(state);if(!visible){closeRing(false);closePanel()}scheduleLayout();root.dispatchEvent(new CustomEvent('studio:companion-visibility-change',{detail:{visible}}));if(visible&&focus)button.focus({preventScroll:true})}
    function setPlacement(position){if(disposed||!['left','right','center','custom'].includes(position))return;if(position==='left'||position==='right'){state.dock=position;state.y=.23}else if(position==='center')state.y=.5;state.position=position;save(state);repositionRequested=true;scheduleLayout()}
    button.addEventListener('click',e=>{if(performance.now()<suppressClickUntil||modal)return;if(menuOpen)closeRing(true,e.detail===0);else openRing(e.detail===0)});
    button.addEventListener('dragstart',e=>e.preventDefault());button.addEventListener('pointerenter',e=>{hovered=e.pointerType!=='touch';approach(e,true)});button.addEventListener('pointerleave',()=>{hovered=false});
    button.addEventListener('pointerdown',e=>{if(e.button!==0||e.isPrimary===false||menuOpen)return;approach(e,true);const r=box.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:r.left-e.clientX,dy:r.top-e.clientY,size:r.width,moved:false};try{button.setPointerCapture(e.pointerId)}catch{}});
    function move(e){if(!drag||drag.id!==e.pointerId)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;if(!drag.moved){menuOrigin=null;stopFlight();clearTimeout(settleTimer);cancelCurve(actualPosition());closePanel();closeRing(false);motionUntil=0;box.classList.remove('is-flying','is-escaping','is-arriving','is-redocking');drag.moved=true;box.classList.add('is-dragging')}e.preventDefault();const v=viewport(),size=drag.size;drag.left=clamp(e.clientX+drag.dx,v.x+5,v.x+v.w-size-5);drag.top=clamp(e.clientY+drag.dy,v.y+5,v.y+v.h-size-5);box.style.setProperty('--agent-x',drag.left+'px');box.style.setProperty('--agent-y',drag.top+'px')}
    function release(e,cancel=false){if(!drag||drag.id!==e.pointerId)return;const d=drag;drag=null;if(!d.moved){box.classList.remove('is-dragging');if(e.pointerType==='touch'){pointerHeld=false;hovered=false}return}
      suppressClickUntil=performance.now()+360;const v=viewport(),x=clamp(!cancel&&Number.isFinite(e.clientX)?e.clientX+d.dx:d.left,v.x+5,v.x+v.w-d.size-5),y=clamp(!cancel&&Number.isFinite(e.clientY)?e.clientY+d.dy:d.top,v.y+5,v.y+v.h-d.size-5),cx=x+d.size/2,cy=y+d.size/2,dock=cx<v.x+v.w/2?'left':'right';
      // Finalize the actual pointer-up position while transitions are still
      // disabled. Any subsequent flight begins exactly here.
      stopFlight();clearTimeout(settleTimer);cancelCurve();box.style.setProperty('--agent-x',x+'px');box.style.setProperty('--agent-y',y+'px');box.style.setProperty('--agent-size',d.size+'px');box.style.setProperty('--agent-flight-ms','0ms');box.dataset.dock=dock;current={x,y,size:d.size,dock};motionUntil=0;box.getBoundingClientRect();box.classList.remove('is-dragging','is-redocking','is-flying','is-escaping');pointerHeld=false;hovered=false;lastPointer=null;
      if(!cancel){state.dock=dock;state.y=clamp((cy-v.y)/v.h,MIN_Y,MAX_Y);state.position='custom';save(state)}dropLanding=true;repositionRequested=false;geometryDirty=true;clearTimeout(layoutTimer);layoutTimer=0;scheduleLayout()}
    const up=e=>release(e),cancel=e=>release(e,true);button.addEventListener('lostpointercapture',cancel);
    const cursor=e=>{if(e.pointerType==='touch'||drag)return;const now=performance.now(),inside=box.contains(e.target),previous=lastPointer,p=actualPosition();const urgent=p&&(pointerGap(p,e.clientX,e.clientY)<100||previous&&lineHits({x:previous.x,y:previous.y},{x:e.clientX,y:e.clientY},rect(p.x,p.y,p.size,0),55));if(previous&&now-previous.at<45&&inside===previous.inside&&!pointerHeld&&!urgent)return;lastPointer={x:e.clientX,y:e.clientY,at:now,inside};approach(e,inside,previous);if(!inside&&!pointerHeld&&current&&e.target?.closest?.(hitSelector)&&Math.hypot(e.clientX-current.x-current.size/2,e.clientY-current.y-current.size/2)<100)scheduleLayout()};
    const cursorExit=e=>{if(!e.relatedTarget){clearPointerRelease();hovered=false;pointerHeld=false;lastPointer=null;scheduleLayout()}};
    const outside=e=>{keyboardMode=false;box.dataset.keyboardFocus='false';if(e.pointerType==='touch'&&!box.contains(e.target)){pointerHeld=false;hovered=false}if(menuOpen&&!box.contains(e.target))closeRing(true);if(!box.contains(e.target))scheduleLayout()};
    const key=e=>{if(e.key==='Tab'||box.contains(e.target)&&['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape'].includes(e.key)){keyboardMode=true;box.dataset.keyboardFocus='true'}if(menuOpen&&e.key==='Escape'){e.preventDefault();closeRing(true,true)}else if(compactInteraction?.isOpen?.()&&e.key==='Escape'&&box.contains(e.target)){e.preventDefault();closePanel();button.focus({preventScroll:true})}};
    root.addEventListener('pointermove',move,{passive:false});root.addEventListener('pointerup',up);root.addEventListener('pointercancel',cancel);document.addEventListener('pointermove',cursor,{capture:true,passive:true});document.addEventListener('pointerout',cursorExit,{capture:true,passive:true});document.addEventListener('pointerdown',outside,{capture:true,passive:true});document.addEventListener('keydown',key,true);
    const pageObserver=new MutationObserver(records=>{geometryDirty=true;if(records.some(r=>r.attributeName==='data-page')){closeRing(false);if(!compactInteraction?.isOpen?.()||shell.dataset.page==='agent')closePanel(false);stopFlight();geometryCache=null}scheduleLayout()});pageObserver.observe(shell,{attributes:true,attributeFilter:['class','hidden','data-page']});
    const menuObserver=new MutationObserver(()=>{geometryDirty=true;scheduleLayout()});menuObserver.observe(shell,{subtree:true,attributes:true,attributeFilter:['aria-expanded','aria-modal']});
    const workspace=document.querySelector('#workspace'),contentObserver=new MutationObserver(records=>{geometryDirty=true;const streaming=records.every(r=>(r.target.nodeType===1?r.target:r.target.parentElement)?.closest?.('.chat-live-answer'));if(!layoutTimer&&(!streaming||performance.now()-geometryAt>650))layoutTimer=setTimeout(()=>place(false),streaming?220:120)});if(workspace)contentObserver.observe(workspace,{subtree:true,childList:true,characterData:true});
    const overlayObserver=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('dialog,[aria-modal="true"]')||n.querySelector?.('dialog,[aria-modal="true"]'))))){geometryDirty=true;scheduleLayout()}});overlayObserver.observe(document.body,{childList:true});
    const exportPosition=()=>{const p=menuOrigin||actualPosition();if(!p||box.hidden||box.dataset.perched==='true'||!visiblePreference())return;const v=viewport(),w=Math.max(1,v.w-p.size-16),h=Math.max(1,v.h-p.size-16);document.dispatchEvent(new CustomEvent('studio:companion-native-position',{detail:{x:clamp((p.x-v.x-8)/w,0,1),y:clamp((p.y-v.y-8)/h,0,1)}}))};
    const importPosition=e=>{const p=e.detail;if(document.hidden||drag||menuOpen||interaction?.isOpen?.()||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return;const v=viewport(),size=fullSize(v),dest={x:v.x+8+p.x*Math.max(0,v.w-size-16),y:v.y+8+p.y*Math.max(0,v.h-size-16),dock:p.x<.5?'left':'right'};if(!visiblePreference())return;stopFlight();clearTimeout(settleTimer);cancelCurve();placementHoldUntil=performance.now()+4500;state.dock=dest.dock;state.y=clamp((dest.y+size/2-v.y)/v.h,MIN_Y,MAX_Y);state.position='custom';save(state);current=null;dropLanding=true;setPosition(dest,size,{controls:[],text:[]},false,{quiet:true});geometryDirty=true;scheduleLayout()};
    document.addEventListener('studio:companion-external-position',importPosition);
    const localStorageChanged=e=>{if(e.key!==KEY||!e.newValue||disposed)return;const next=read();Object.assign(state,next);repositionRequested=true;geometryDirty=true;if(!visiblePreference()){closeRing(false);closePanel()}scheduleLayout();root.dispatchEvent(new CustomEvent('studio:companion-visibility-change',{detail:{visible:visiblePreference()}}))};
    root.addEventListener('storage',localStorageChanged);
    const visibility=()=>{if(document.hidden){exportPosition();freezeFlight();pointerHeld=false;hovered=false;lastPointer=null;clearTimeout(roamTimer);if(drag)release({pointerId:drag.id},true);closeRing(false);closePanel();box.hidden=true}else armRoam();scheduleLayout()};
    const resize=()=>{geometryDirty=true;scheduleLayout()},scroll=()=>{geometryDirty=true;scheduleLayout();clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{scrollTimer=0;geometryDirty=true;scheduleLayout()},340)},language=()=>{labels();compactInteraction?.refresh?.();scheduleLayout()},motion=()=>{if(motionOff())freezeFlight();delete art.dataset.mark;paint();armRoam();scheduleLayout()};
    document.addEventListener('visibilitychange',visibility);document.addEventListener('fullscreenchange',resize);document.addEventListener('webkitfullscreenchange',resize);root.addEventListener('resize',resize,{passive:true});root.visualViewport?.addEventListener('resize',resize,{passive:true});root.visualViewport?.addEventListener('scroll',scroll,{passive:true});document.addEventListener('scroll',scroll,{capture:true,passive:true});root.addEventListener('studio:persona-change',paint);root.addEventListener('studio:companion-activity',updateActivity);root.addEventListener('studio:languagechange',language);reduced.addEventListener?.('change',motion);
    function dispose(){if(disposed)return;disposed=true;clearTimeout(layoutTimer);clearTimeout(scrollTimer);clearTimeout(roamTimer);clearTimeout(ringTimer);clearTimeout(settleTimer);clearChatClick();clearPointerRelease();cancelCurve();stopFlight();legacyInteraction?.dispose?.();compactInteraction?.dispose?.();pageObserver.disconnect();menuObserver.disconnect();contentObserver.disconnect();overlayObserver.disconnect();root.removeEventListener('pointermove',move);root.removeEventListener('pointerup',up);root.removeEventListener('pointercancel',cancel);document.removeEventListener('pointermove',cursor,true);document.removeEventListener('pointerout',cursorExit,true);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('fullscreenchange',resize);document.removeEventListener('webkitfullscreenchange',resize);document.removeEventListener('studio:companion-external-position',importPosition);root.removeEventListener('storage',localStorageChanged);root.removeEventListener('resize',resize);root.visualViewport?.removeEventListener('resize',resize);root.visualViewport?.removeEventListener('scroll',scroll);document.removeEventListener('scroll',scroll,true);root.removeEventListener('studio:persona-change',paint);root.removeEventListener('studio:companion-activity',updateActivity);root.removeEventListener('studio:languagechange',language);reduced.removeEventListener?.('change',motion);box.remove();if(active?.root===box)active=null;}
    active={root:box,refresh:paint,hide:()=>setVisible(false),show:()=>setVisible(true),setVisible,setPlacement,getPlacement:()=>state.position,isVisible:visiblePreference,dispose,isOpen:()=>!!interaction?.isOpen?.(),isRingOpen:()=>menuOpen};
    paint();place(false);armRoam();document.dispatchEvent(new CustomEvent('studio:companion-native-position',{detail:{ready:true}}));try{Promise.resolve(root.StudioPersonas?.initialize?.(context)).then(()=>{if(!disposed)paint()}).catch(()=>{})}catch{}return active;
  }
  root.StudioAgentCompanion={mount,clearSession:()=>active?.dispose(),refresh:()=>active?.refresh(),setVisible:v=>active?.setVisible(v),setPlacement:p=>active?.setPlacement(p),getPlacement:()=>active?.getPlacement()||read().position,isVisible:()=>active?.isVisible(),getVisible:()=>active?.isVisible()};
})(window);
