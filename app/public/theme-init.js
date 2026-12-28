/* Apply local appearance before CSS arrives: no network or data access. */
(()=>{const root=document.documentElement;let mode='auto';try{const saved=localStorage.getItem('localAITheme');if(['auto','light','dark'].includes(saved))mode=saved;localStorage.removeItem('localAIMotion')}catch{}
try{root.dataset.boot=sessionStorage.getItem('localAIKey')?'recovering':'ready'}catch{root.dataset.boot='ready'};const light=mode==='light'||(mode==='auto'&&matchMedia('(prefers-color-scheme: light)').matches),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
root.classList.toggle('light',light);root.dataset.theme=mode;root.dataset.resolvedTheme=light?'light':'dark';root.classList.toggle('motion-off',reduced);root.dataset.motion=reduced?'reduced':'on';const meta=document.getElementById('theme-color');if(meta)meta.content=light?'#f5eee5':'#211c19';
})();
/* Sidebar disclosure state is local to this browser, shared by desktop and touch. */
(() => {
  const storageKey='localAINavCollapsedGroupsV1';
  const groupIds={ 'РАБОТА':'work', 'МЕДИА':'media', 'СИСТЕМА':'system' };
  const displayNames={work:'Работа',media:'Медиа',system:'Система'};
  function readState(){
    try{
      const data=JSON.parse(localStorage.getItem(storageKey)||'["media"]');
      const state=new Set(Array.isArray(data)?data.filter(id=>Object.values(groupIds).includes(id)):[]);
      // Apply the requested default once to earlier browser profiles as well.
      // Subsequent manual choices stay persistent.
      if(localStorage.getItem('localAIMediaDefaultV2')!=='1'){
        state.add('media');localStorage.setItem('localAIMediaDefaultV2','1');
        localStorage.setItem(storageKey,JSON.stringify([...state]));
      }
      return state;
    }catch{return new Set(['media'])}
  }
  function setup(){
    const nav=document.getElementById('nav');
    if(!nav||nav.dataset.disclosuresReady==='true')return;
    nav.dataset.disclosuresReady='true';
    let collapsed=readState();
    const rows=[];
    for(const group of nav.querySelectorAll('.nav-group')){
      const label=group.querySelector(':scope > span');
      const id=groupIds[label?.textContent?.trim().toUpperCase()];
      if(!id)continue;
      const title=displayNames[id];
      const button=document.createElement('button');
      button.type='button';
      button.className='studio-nav-group-toggle';
      button.setAttribute('aria-controls','studio-nav-panel-'+id);
      button.id='studio-nav-group-'+id;
      const name=document.createElement('span');
      name.className='studio-nav-group-title';
      name.textContent=title;
      const current=document.createElement('span');
      current.className='studio-nav-group-current';
      current.setAttribute('aria-hidden','true');
      const chevron=document.createElementNS('http://www.w3.org/2000/svg','svg');
      chevron.setAttribute('viewBox','0 0 16 16');
      chevron.setAttribute('fill','none');
      chevron.setAttribute('stroke','currentColor');
      chevron.setAttribute('stroke-width','1.65');
      chevron.setAttribute('aria-hidden','true');
      chevron.classList.add('studio-nav-group-chevron');
      const p=document.createElementNS('http://www.w3.org/2000/svg','path');
      p.setAttribute('d','m4 6 4 4 4-4');
      p.setAttribute('stroke-linecap','round');
      p.setAttribute('stroke-linejoin','round');
      chevron.append(p);button.append(name,current,chevron);
      const panel=document.createElement('div'),links=document.createElement('div');
      panel.className='studio-nav-group-panel';panel.id='studio-nav-panel-'+id;
      panel.setAttribute('role','group');panel.setAttribute('aria-labelledby',button.id);
      links.className='studio-nav-group-links';
      for(const link of [...group.querySelectorAll(':scope > button[data-page]')])links.append(link);
      group.classList.add('studio-nav-group');group.dataset.navGroup=id;
      label.replaceWith(button);panel.append(links);group.append(panel);
      rows.push({id,title,group,button,panel,current});
      button.addEventListener('click',()=>{
        if(collapsed.has(id))collapsed.delete(id);else collapsed.add(id);
        apply();
        try{localStorage.setItem(storageKey,JSON.stringify([...collapsed]))}catch{}
      });
    }
    function syncCurrent(){
      for(const row of rows){
        const active=row.panel.querySelector('button[aria-current="page"]');
        const text=active?.querySelector('.nav-label')?.textContent?.trim()||'';
        row.group.classList.toggle('contains-current-page',!!text);
        row.current.textContent=text;
        row.button.setAttribute('aria-label',row.title+(collapsed.has(row.id)&&text?', текущий раздел: '+text:''));
        row.button.title=collapsed.has(row.id)&&text?row.title+' · '+text:row.title;
      }
    }
    function apply(){
      for(const row of rows){
        const closed=collapsed.has(row.id);
        // Keep keyboard focus usable if another tab collapses a focused group.
        if(closed&&row.panel.contains(document.activeElement))row.button.focus({preventScroll:true});
        row.group.classList.toggle('is-collapsed',closed);
        row.button.setAttribute('aria-expanded',String(!closed));
        row.panel.inert=closed;
        row.panel.setAttribute('aria-hidden',String(closed));
      }
      syncCurrent();
    }
    apply();
    new MutationObserver(syncCurrent).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
    window.addEventListener('storage',event=>{
      if(event.key===storageKey||event.key===null){collapsed=readState();apply()}
    });
    const mobile=document.getElementById('mobile-nav-toggle');
    mobile?.addEventListener('click',event=>{
      // The app normally focuses the current page on keyboard opening. When
      // that page is inside a collapsed panel, focus its disclosure instead.
      if(event.detail!==0)return;
      queueMicrotask(()=>{
        if(mobile.getAttribute('aria-expanded')!=='true')return;
        const row=rows.find(r=>r.group.classList.contains('contains-current-page')&&collapsed.has(r.id));
        row?.button.focus({preventScroll:true});
      });
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
