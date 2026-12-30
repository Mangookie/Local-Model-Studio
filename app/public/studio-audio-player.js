/* Shared Studio audio player. The native media element remains the playback source. */
(function(){
 const make=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e};
 const tr=(ru,en)=>document.documentElement.lang.startsWith('en')?en:ru;
 const time=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'0:00';
 function create(audio){
  const wrap=make('div','studio-audio-player'),play=make('button','studio-audio-play'),seek=make('input','studio-audio-seek'),clock=make('span','studio-audio-time'),speaker=make('button','studio-audio-volume');
  audio.controls=false;audio.hidden=true;play.type=speaker.type='button';seek.type='range';seek.min='0';seek.max='1';seek.step='.01';seek.value='0';seek.setAttribute('aria-label',tr('Позиция воспроизведения','Playback position'));
  function glyph(button,d,label){if(button.getAttribute('aria-label')===label)return;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','line-icon');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');p.setAttribute('d',d);svg.append(p);button.replaceChildren(svg);button.title=label;button.setAttribute('aria-label',label)}
  function sync(){const d=Number.isFinite(audio.duration)?audio.duration:0,v=Math.max(0,Math.min(d,audio.currentTime||0));seek.max=d||1;seek.disabled=!d;seek.value=v;seek.style.setProperty('--audio-progress',(d?v/d*100:0)+'%');clock.textContent=time(audio.currentTime)+' / '+time(d);seek.setAttribute('aria-valuetext',clock.textContent);clock.title=clock.textContent;play.disabled=!!audio.error;glyph(play,audio.paused?'M9 5l11 7-11 7z':'M9 5v14M15 5v14',audio.paused?tr('Воспроизвести','Play'):tr('Пауза','Pause'));glyph(speaker,audio.muted?'M3 9v6h4l5 4V5L7 9H3 M16 9l5 6M21 9l-5 6':'M3 9v6h4l5 4V5L7 9H3 M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',audio.muted?tr('Включить звук','Unmute'):tr('Выключить звук','Mute'));if(audio.error)clock.title=clock.textContent=tr('Аудио недоступно','Audio unavailable')}
  for(const event of ['loadedmetadata','durationchange','timeupdate','play','pause','ended','volumechange','emptied','loadstart','error'])audio.addEventListener(event,sync);
  play.addEventListener('click',()=>{if(!audio.paused){audio.pause();return}if(audio.ended)audio.currentTime=0;void audio.play().catch(()=>{clock.textContent=tr('Не удалось воспроизвести','Could not play audio')})});
  speaker.addEventListener('click',()=>{audio.muted=!audio.muted});seek.addEventListener('input',()=>{if(Number.isFinite(audio.duration)){audio.currentTime=Number(seek.value);sync()}});
  seek.addEventListener('keydown',e=>{if(!Number.isFinite(audio.duration)||seek.disabled)return;let v=audio.currentTime;if(['ArrowLeft','ArrowDown'].includes(e.key))v-=5;else if(['ArrowRight','ArrowUp'].includes(e.key))v+=5;else if(e.key==='Home')v=0;else if(e.key==='End')v=audio.duration;else return;e.preventDefault();audio.currentTime=Math.max(0,Math.min(audio.duration,v));sync()});
  wrap.append(audio,play,seek,clock,speaker);sync();return wrap
 }
 globalThis.StudioAudioPlayer={create};
})();
