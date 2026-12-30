/* Apply local appearance before CSS arrives: no network or data access. */
(()=>{const root=document.documentElement;let mode='auto';try{const saved=localStorage.getItem('localAITheme');if(['auto','light','dark'].includes(saved))mode=saved;localStorage.removeItem('localAIMotion')}catch{}
try{root.dataset.boot=(sessionStorage.getItem('localAIKey')||localStorage.getItem('studioRememberedLoginV1')==='1')?'recovering':'ready'}catch{root.dataset.boot='ready'};const light=mode==='light'||(mode==='auto'&&matchMedia('(prefers-color-scheme: light)').matches),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
root.classList.toggle('light',light);root.dataset.theme=mode;root.dataset.resolvedTheme=light?'light':'dark';root.classList.toggle('motion-off',reduced);root.dataset.motion=reduced?'reduced':'on';const meta=document.getElementById('theme-color');if(meta)meta.content=light?'#f5eee5':'#211c19';
})();
