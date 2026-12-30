/* Sidebar disclosure state is browser-local. Page buttons remain the original
   elements so navigation, translation, and active state stay in one place. */
(() => {
  'use strict';
  const storageKey='localAINavCollapsedGroupsV1';
  const keys=['work','media','system'];
  const groupKey={chat:'work',image:'media',personas:'system'};
  const headingKey={'РАБОТА':'work','WORK':'work','WORKSPACE':'work','МЕДИА':'media','MEDIA':'media','СИСТЕМА':'system','SYSTEM':'system'};
  function readState(){
    try{
      const saved=localStorage.getItem(storageKey);
      if(saved!==null){
        const data=JSON.parse(saved);
        if(Array.isArray(data))return new Set(data.filter(id=>keys.includes(id)));
      }
    }catch{}
    return new Set(['media']);
  }
  function writeState(state){
    try{localStorage.setItem(storageKey,JSON.stringify(keys.filter(id=>state.has(id))))}catch{}
  }
  function setup(){
    const nav=document.getElementById('nav');
    if(!nav||nav.dataset.disclosuresReady==='true')return;
    const rows=[];let collapsed=readState();
    for(const group of nav.querySelectorAll(':scope > .nav-group')){
      const label=group.querySelector(':scope > span');
      const pageButtons=[...group.querySelectorAll(':scope > button[data-page]')];
      const id=pageButtons.map(b=>groupKey[b.dataset.page]).find(Boolean)||headingKey[label?.textContent?.trim().toUpperCase()];
      if(!id||!label||rows.some(row=>row.id===id)||!pageButtons.length)continue;
      const button=document.createElement('button');
      button.type='button';button.className='studio-nav-group-toggle';button.id='studio-nav-group-'+id;
      button.setAttribute('aria-controls','studio-nav-panel-'+id);
      const current=document.createElement('span');current.className='studio-nav-group-current';current.setAttribute('aria-hidden','true');
      const chevron=document.createElementNS('http://www.w3.org/2000/svg','svg');
      chevron.setAttribute('viewBox','0 0 16 16');chevron.setAttribute('fill','none');chevron.setAttribute('stroke','currentColor');chevron.setAttribute('stroke-width','1.65');chevron.setAttribute('aria-hidden','true');chevron.classList.add('studio-nav-group-chevron');
      const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d','m4 6 4 4 4-4');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');chevron.append(p);
      const panel=document.createElement('div'),links=document.createElement('div');
      panel.className='studio-nav-group-panel';panel.id='studio-nav-panel-'+id;panel.setAttribute('role','group');panel.setAttribute('aria-labelledby',button.id);
      links.className='studio-nav-group-links';
      // Move, don't replace, the original heading node recorded by StudioI18n.
      label.replaceWith(button);label.classList.add('studio-nav-group-title');button.append(label,current,chevron);
      for(const pageButton of pageButtons)links.append(pageButton);
      panel.append(links);group.append(panel);group.classList.add('studio-nav-group');group.dataset.navGroup=id;
      const row={id,group,button,panel,label,current,pageButtons,tabIndex:new WeakMap()};rows.push(row);
      button.addEventListener('click',()=>{
        if(collapsed.has(id))collapsed.delete(id);else collapsed.add(id);
        apply();writeState(collapsed);
      });
    }
    if(!rows.length)return;
    nav.dataset.disclosuresReady='true';
    function syncCurrent(){
      const english=document.documentElement.lang==='en';
      for(const row of rows){
        const active=row.panel.querySelector('button[aria-current="page"]');
        const text=active?.querySelector('.nav-label')?.textContent?.trim()||'';
        const title=row.label.textContent.trim();
        const show=collapsed.has(row.id)&&!!text;
        row.group.classList.toggle('contains-current-page',!!text);
        row.current.textContent=text;
        row.button.setAttribute('aria-label',title+(show?(english?', current page: ':', текущий раздел: ')+text:''));
        row.button.title=show?title+' · '+text:title;
      }
    }
    function apply(){
      for(const row of rows){
        const closed=collapsed.has(row.id);
        // Move focus before applying inert, including changes from another tab.
        if(closed&&row.panel.contains(document.activeElement))row.button.focus({preventScroll:true});
        row.group.classList.toggle('is-collapsed',closed);
        row.button.setAttribute('aria-expanded',String(!closed));
        row.panel.setAttribute('aria-hidden',String(closed));
        if('inert' in row.panel)row.panel.inert=closed;
        else for(const link of row.pageButtons){
          // Older engines get the same keyboard exclusions while CSS animates.
          if(closed&&!row.tabIndex.has(link)){row.tabIndex.set(link,link.getAttribute('tabindex'));link.setAttribute('tabindex','-1')}
          else if(!closed&&row.tabIndex.has(link)){const prior=row.tabIndex.get(link);if(prior===null)link.removeAttribute('tabindex');else link.setAttribute('tabindex',prior);row.tabIndex.delete(link)}
        }
      }
      syncCurrent();
    }
    apply();writeState(collapsed);
    new MutationObserver(syncCurrent).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
    document.addEventListener('studio:languagechange',syncCurrent);
    window.addEventListener('storage',event=>{
      if(event.key===storageKey||event.key===null){collapsed=readState();apply()}
    });
    const mobile=document.getElementById('mobile-nav-toggle');
    mobile?.addEventListener('click',event=>{
      // A keyboard-opened mobile menu should focus the disclosure when its
      // active page is intentionally unavailable inside a collapsed panel.
      if(event.detail!==0)return;
      queueMicrotask(()=>{
        if(mobile.getAttribute('aria-expanded')!=='true')return;
        syncCurrent();
        rows.find(r=>r.group.classList.contains('contains-current-page')&&collapsed.has(r.id))?.button.focus({preventScroll:true});
      });
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
