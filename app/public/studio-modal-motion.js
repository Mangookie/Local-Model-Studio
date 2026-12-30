/* Shared visual lifecycle. Native dialogs close synchronously (focus, actions,
   cancellation and cleanup stay native), only the painted shell may linger. */
(() => {
 'use strict';
 const duration=190, pending=new WeakMap(), hiding=new WeakMap();
 const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('motion-off')||['off','reduced'].includes(document.documentElement.dataset.motion);
 function remove(node,{after}={}){
   if(!node)return;
   if(pending.has(node))return;
   const finish=()=>{pending.delete(node);if(node instanceof HTMLDialogElement&&node.open||node.hasAttribute('popover')&&node.matches(':popover-open')){delete node.dataset.studioModalExiting;return}try{after?.()}finally{node.remove()}};
   if(!node.isConnected||reduce()||document.hidden){finish();return}
   if(node instanceof HTMLDialogElement||node.hasAttribute('popover')){
     // Do not defer logical closure, close events, focus, cancellation or data actions.
     if(node instanceof HTMLDialogElement&&node.open)node.close();else if(node.hasAttribute('popover')&&node.matches(':popover-open'))node.hidePopover();
     node.dataset.studioModalExiting='';
     // Chrome animates display and overlay as discrete transitions, retaining the
     // closed shell in top layer only until opacity is fully gone.
     const animation=node.getAnimations().filter(a=>['opacity','scale','--studio-modal-alpha','--studio-modal-scale'].includes(a.transitionProperty));
     if(!animation.length&&getComputedStyle(node).display==='none'){finish();return}
     const timer=setTimeout(finish,duration+230);pending.set(node,timer);if(animation.length)Promise.allSettled(animation.map(a=>a.finished)).then(()=>{if(pending.has(node)){clearTimeout(timer);finish()}});return;
   }
   // Explicit temporary popovers that are removed rather than hidden.
   node.dataset.studioModalExiting='';node.inert=true;node.setAttribute('aria-hidden','true');
   const state=getComputedStyle(node);
   if(state.display==='none'){finish();return}
   const animation=node.animate([{opacity:state.opacity,scale:'1',translate:'0 0'},{opacity:0,scale:'.985',translate:'0 4px'}],{duration,easing:'ease-in',fill:'forwards'});
   const timer=setTimeout(finish,duration+45);pending.set(node,timer);
   animation.finished.then(()=>{if(pending.has(node)){clearTimeout(timer);finish()}},()=>{});
 }
 function enter(node){
   if(!node)return;
   delete node.dataset.studioModalExiting;
   if(reduce())return;
   node.animate([{opacity:0,scale:'.985',translate:'0 4px'},{opacity:1,scale:'1',translate:'0 0'}],{duration,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 // Hidden-class panels cannot depend on the UA's display transition when a
 // legacy utility has !important display:none. Keep their paint box explicitly,
 // while hidden/inert/ARIA immediately reflect the logical close.
 function reveal(node,show){
   if(!node)return;
   const prior=hiding.get(node);if(prior){hiding.delete(node);clearTimeout(prior.timer);prior.animation.cancel()}
   node.classList.remove('studio-modal-hiding');node.style.removeProperty('--studio-modal-display');node.inert=false;show?.();
 }
 function conceal(node,hide){
   if(!node)return;
   if(hiding.has(node)){hide?.();return}
   const computed=getComputedStyle(node),display=computed.display,opacity=computed.opacity;
   node.inert=true;
   if(reduce()||document.hidden||display==='none'){hide?.();node.classList.remove('studio-modal-hiding');node.style.removeProperty('--studio-modal-display');return;}
   node.style.setProperty('--studio-modal-display',display);node.classList.add('studio-modal-hiding');
   hide?.();
   const animation=node.animate([{opacity,scale:'1',translate:'0 0'},{opacity:0,scale:'.985',translate:'0 4px'}],{duration,easing:'ease-in',fill:'forwards'});
   const finish=()=>{if(hiding.get(node)?.animation!==animation)return;hiding.delete(node);clearTimeout(timer);node.classList.remove('studio-modal-hiding');node.style.removeProperty('--studio-modal-display');animation.cancel()};
   const timer=setTimeout(finish,duration+90);hiding.set(node,{timer,animation});animation.finished.then(finish,()=>{});
 }
 window.StudioModalMotion=Object.freeze({remove,enter,reveal,conceal,duration});
})();
