/* Foreground, one-turn input for the persistent local agent. No device opens until a user clicks.
   The caller receives draft text or a downscaled JPEG, never a MediaStream. */
(()=>{
'use strict';
const MAX_AUDIO=12*1024*1024,MAX_JPEG=5*1024*1024,MAX_EDGE=1536,MAX_RECORD_MS=90000;
const activeJobs=new Set(['queued','running','cancelling']);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const tr=(ru,en)=>(window.StudioI18n?.language||document.documentElement.lang||'ru')==='en'?en:ru;
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const svgPaths={record:'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3m-7 9v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',camera:'M3 6h4l2-3h6l2 3h4v15H3zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8',screen:'M2 3h20v14H2zm10 14v4m-5 0h10',stop:'M6 6h12v12H6z',capture:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m4-8h10v8H7z'};
function glyph(type){const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(s.namespaceURI,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.65');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');p.setAttribute('d',svgPaths[type]);s.append(p);return s}
const makeButton=(type,text,fn)=>{const b=make('button','ghost agent-dialog-media-button');b.type='button';b.dataset.media=type;b.append(glyph(type),make('span','agent-dialog-media-label',text));b.setAttribute('aria-label',text);b.title=text;b.addEventListener('click',()=>void fn());return b};
function setLabel(b,icon,text){b.replaceChildren(glyph(icon),make('span','agent-dialog-media-label',text));b.setAttribute('aria-label',text);b.title=text}
function stopTracks(stream){for(const t of stream?.getTracks?.()||[])try{t.stop()}catch{}}
function dataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(Error(tr('Не удалось подготовить запись.','Unable to prepare recording.')));reader.readAsDataURL(blob)})}
function delay(ms,signal){return new Promise((resolve,reject)=>{if(signal.aborted)return reject(new DOMException('Aborted','AbortError'));const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))};const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);signal.addEventListener('abort',abort,{once:true})})}
const duration=ms=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function mount({host,api,raw,toast,onText,onImage,onStatus,alive=()=>host?.isConnected}={}){
 if(!host||typeof api!=='function'||typeof onText!=='function'||typeof onImage!=='function')throw Error('Missing agent input callbacks');
 const root=make('section','agent-dialog-media');root.setAttribute('aria-label',tr('Микрофон, камера и экран','Microphone, camera and screen'));
 const toolbar=make('div','agent-dialog-media-tools'),status=make('p','agent-dialog-media-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const preview=make('div','agent-dialog-media-preview');preview.hidden=true;
 const video=make('video','agent-dialog-media-video');video.autoplay=true;video.playsInline=true;video.muted=true;video.controls=false;video.setAttribute('aria-label',tr('Локальный предпросмотр','Local preview'));
 const previewTop=make('div','agent-dialog-media-preview-top'),previewLabel=make('strong','agent-dialog-media-preview-label'),live=make('span','agent-dialog-media-live',tr('Активно','Live'));previewTop.append(previewLabel,live);
 const previewHint=make('small','agent-dialog-media-hint',tr('Снимок попадёт в черновик. Отправьте сообщение самостоятельно.','A snapshot is added to your draft. Send the message yourself.'));
 const previewActions=make('div','agent-dialog-media-preview-actions');
 let disposed=false,externalBusy=false,epoch=0,mode='idle',pendingKind='',stream=null,rec=null,chunks=[],rawBytes=0,recordTimer=0,tickTimer=0,startTime=0,wanted=false,jobToken=null,observer=null;
 const mic=makeButton('record',tr('Голос','Voice'),()=>recordVoice()),cam=makeButton('camera',tr('Камера','Camera'),()=>openCamera()),screen=makeButton('screen',tr('Экран','Screen'),()=>openScreen());
 const close=makeButton('stop',tr('Выключить','Turn off'),()=>stop()),snap=makeButton('capture',tr('Добавить снимок','Attach snapshot'),()=>capture()),cancel=makeButton('stop',tr('Отменить','Cancel'),()=>stop());cancel.hidden=true;
 toolbar.append(mic,cam,screen,cancel);previewActions.append(snap,close);preview.append(previewTop,video,previewHint,previewActions);root.append(toolbar,preview,status);host.append(root);
 function mounted(){try{return !disposed&&root.isConnected&&alive()!==false}catch{return false}}
 function foreground(){return mounted()&&!document.hidden&&document.hasFocus()}
 function active(e){return e===epoch&&foreground()&&!externalBusy}
 function notify(message,error=false){status.textContent=message||'';status.classList.toggle('is-error',error);root.dataset.state=mode;try{onStatus?.({state:mode,message:message||'',error})}catch{}if(error&&typeof toast==='function')try{toast(message,true)}catch{}}
 function render(){if(disposed)return;const loading=mode==='requesting'||mode==='snapshot',asr=mode==='transcribing',recording=mode==='recording',capturing=mode==='camera'||mode==='screen';
  mic.disabled=externalBusy||loading||asr||capturing;cam.disabled=externalBusy||loading||asr||recording;screen.disabled=externalBusy||loading||asr||recording;
  setLabel(mic,recording?'stop':'record',recording?tr('Завершить','Finish'):tr('Голос','Voice'));mic.setAttribute('aria-pressed',String(recording));cam.setAttribute('aria-pressed',String(mode==='camera'));screen.setAttribute('aria-pressed',String(mode==='screen'));
  cancel.hidden=!(loading||asr||recording);cancel.disabled=false;preview.hidden=!capturing&&mode!=='snapshot';snap.disabled=externalBusy||mode==='snapshot'||!capturing||!video.videoWidth||!video.videoHeight;close.disabled=false;
  root.dataset.state=mode;
 }
 function watch(){if(observer||disposed||typeof MutationObserver!=='function')return;observer=new MutationObserver(()=>{if(!mounted())stop({quiet:true})});observer.observe(document.documentElement,{childList:true,subtree:true})}
 function unwatch(){observer?.disconnect();observer=null}
 function stopTimers(){clearTimeout(recordTimer);clearInterval(tickTimer);recordTimer=tickTimer=0}
 function cancelJob(token){if(token?.id&&validId(token.id)&&!token.cancelled){token.cancelled=true;void Promise.resolve(api('/jobs/'+encodeURIComponent(token.id),{method:'DELETE'})).catch(()=>{})}}
 function stop({quiet=false}={}){
  const wasActive=mode!=='idle';++epoch;pendingKind='';wanted=false;stopTimers();
  const stoppedRec=rec;rec=null;try{if(stoppedRec?.state!=='inactive')stoppedRec?.stop()}catch{}
  chunks=[];rawBytes=0;const old=stream;stream=null;stopTracks(old);try{video.pause();video.srcObject=null}catch{}
  if(jobToken){const token=jobToken;jobToken=null;token.controller.abort();cancelJob(token)}
  mode='idle';unwatch();render();if(!disposed&&!quiet&&wasActive)notify(tr('Камера, экран и микрофон выключены.','Camera, screen and microphone are off.'));else if(!disposed&&wasActive)notify('',false)
 }
 function denied(message,e){if(e!==epoch||disposed)return;stop({quiet:true});notify(message,true)}
 function bindEnded(s,e){for(const t of s?.getTracks?.()||[])t.addEventListener?.('ended',()=>{if(stream!==s||e!==epoch)return;stop();notify(tr('Доступ к устройству завершён.','Device access ended.'))},{once:true})}
 function canRequest(){return foreground()&&!externalBusy&&!['requesting','snapshot','recording','transcribing'].includes(mode)}
 async function openVideo(kind){
  if(!canRequest())return;if(mode===kind){stop();return}
  const md=navigator.mediaDevices;if(!window.isSecureContext||!(kind==='screen'?md?.getDisplayMedia:md?.getUserMedia)){notify(kind==='screen'?tr('Показ экрана недоступен в этом браузере или без HTTPS.','Screen sharing is unavailable in this browser or without HTTPS.'):tr('Камера недоступна без HTTPS или разрешений.','Camera unavailable without HTTPS or permission.'),true);return}
  stop({quiet:true});const e=++epoch;pendingKind=kind;mode='requesting';watch();render();notify(kind==='screen'?tr('Выберите экран, приложение или вкладку. Звук не записывается.','Choose a screen, application or tab. Audio is not captured.'):tr('Разрешите камеру для предпросмотра.','Allow camera for a preview.'));
  try{
   const s=kind==='screen'?await md.getDisplayMedia({video:true,audio:false}):await md.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'environment'},audio:false});
   // The chooser may temporarily blur the page before it grants permission.
   // Wait one task for focus to return; do not attach streams outside foreground.
   if(e!==epoch||!mounted()||document.hidden||externalBusy){stopTracks(s);return}
   if(!document.hasFocus())await new Promise(r=>setTimeout(r,150));
   if(!active(e)){stopTracks(s);if(e===epoch)stop();return}
   pendingKind='';stream=s;mode=kind;bindEnded(s,e);video.srcObject=s;previewLabel.textContent=kind==='screen'?tr('Предпросмотр экрана','Screen preview'):tr('Предпросмотр камеры','Camera preview');render();notify(tr('Локальный предпросмотр. Снимок ещё не добавлен.','Local preview. No snapshot attached yet.'));await video.play().catch(()=>{});if(active(e))render()
  }catch{denied(kind==='screen'?tr('Показ экрана отменён или разрешение отклонено.','Screen sharing cancelled or permission denied.'):tr('Камера недоступна или разрешение отклонено.','Camera unavailable or permission denied.'),e)}
 }
 const openCamera=()=>openVideo('camera'),openScreen=()=>openVideo('screen');
 async function capture(){
  if(!foreground()||externalBusy||!['camera','screen'].includes(mode)||!stream||!video.videoWidth||!video.videoHeight)return;
  const e=epoch,kind=mode;mode='snapshot';render();notify(tr('Готовим снимок локально…','Preparing snapshot locally…'));
  try{
   const ratio=Math.min(1,MAX_EDGE/Math.max(video.videoWidth,video.videoHeight)),canvas=make('canvas');canvas.width=Math.max(1,Math.floor(video.videoWidth*ratio));canvas.height=Math.max(1,Math.floor(video.videoHeight*ratio));const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error();
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(video,0,0,canvas.width,canvas.height);
   // No frame is retained in the capture device while encoding.
   const old=stream;stream=null;stopTracks(old);video.pause();video.srcObject=null;
   let blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.84));if(!blob||blob.size>MAX_JPEG)blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.58));canvas.width=canvas.height=1;
   if(!blob||blob.size>MAX_JPEG||blob.type!=='image/jpeg')throw Error();
   const data=await dataURL(blob),match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/i.exec(data);if(!match)throw Error();
   if(!active(e))return;const payload={base64:match[1],name:kind==='screen'?'screen-snapshot.jpg':'camera-snapshot.jpg'};stop({quiet:true});onImage(payload);notify(tr('Снимок добавлен к черновику. Устройство выключено.','Snapshot attached to draft. Device stopped.'))
  }catch{denied(tr('Не удалось подготовить снимок.','Unable to prepare snapshot.'),e)}
 }
 async function transcribe(parts,mime,e){
  if(!active(e)||!parts.length)return;mode='transcribing';const token={controller:new AbortController(),id:null,cancelled:false};jobToken=token;render();notify(tr('Распознаём голос локально…','Transcribing voice locally…'));
  try{
   const type=String(mime||'').split(';')[0].trim().toLowerCase(),extensions={'audio/webm':'webm','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/ogg':'ogg','audio/wav':'wav','audio/x-wav':'wav'};if(!Object.hasOwn(extensions,type))throw Error('Unsupported recording MIME');const blob=new Blob(parts,{type}),extension=extensions[type];parts.length=0;if(!blob.size||blob.size>MAX_AUDIO)throw Error(tr('Запись пуста или слишком велика.','Recording is empty or too large.'));
   const file=await dataURL(blob);if(!active(e)||jobToken!==token)return;
   // Do not abort this POST: a late response is the only safe receipt to cancel.
   let job=await api('/audio/transcriptions',{method:'POST',body:JSON.stringify({file,extension,language:'auto',ephemeralInput:true,historyScope:'chat',clientRequestId:crypto.randomUUID?.()||('agent-voice-'+Date.now()+'-'+Math.random().toString(36).slice(2))})});
   if(!validId(job?.id))throw Error(tr('Studio не подтвердила задачу распознавания.','Studio did not acknowledge transcription.'));
   token.id=job.id;if(!active(e)||jobToken!==token){if(activeJobs.has(job.state))cancelJob(token);return}
   const timeout=setTimeout(()=>{if(jobToken===token){stop({quiet:true});notify(tr('Истекло время распознавания.','Transcription timed out.'),true)}},180000);
   try{while(activeJobs.has(job.state)){await delay(850,token.controller.signal);if(!active(e)||jobToken!==token)return;job=await api('/jobs/'+encodeURIComponent(token.id),{signal:token.controller.signal})}}finally{clearTimeout(timeout)}
   if(!active(e)||jobToken!==token)return;token.id=null;const text=String(job?.result?.text||'').trim();if(job.state!=='done'||!text)throw Error(tr('Речь не распознана.','Speech not recognized.'));
   stop({quiet:true});onText(text.slice(0,4000));notify(tr('Речь добавлена в черновик. Отправьте сообщение самостоятельно.','Voice transcription added to draft. Send the message yourself.'))
  }catch(err){if(!active(e)||jobToken!==token||err?.name==='AbortError')return;stop({quiet:true});notify(tr('Не удалось распознать речь локально.','Could not transcribe voice locally.'),true)}
 }
 function finishRecording(){
  if(mode!=='recording'||!rec||!foreground())return;wanted=true;stopTimers();try{rec.stop()}catch{stop();return};const old=stream;stream=null;stopTracks(old);mode='transcribing';render();notify(tr('Подготавливаем запись…','Preparing recording…'))
 }
 async function recordVoice(){
  if(mode==='recording'){finishRecording();return}if(!canRequest())return;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){notify(tr('Микрофон недоступен без HTTPS или поддержки браузера.','Microphone requires HTTPS and browser support.'),true);return}
  stop({quiet:true});const e=++epoch;pendingKind='voice';mode='requesting';watch();render();notify(tr('Разрешите микрофон для одной записи.','Allow microphone for one recording.'));
  try{
   const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
   if(e!==epoch||!mounted()||document.hidden||externalBusy){stopTracks(s);return}
   if(!document.hasFocus())await new Promise(r=>setTimeout(r,150));
   if(!active(e)){stopTracks(s);if(e===epoch)stop();return}
   stream=s;pendingKind='';bindEnded(s,e);const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported?.(t)),record=new MediaRecorder(s,mime?{mimeType:mime,audioBitsPerSecond:64000}:undefined);
   rec=record;chunks=[];rawBytes=0;wanted=false;mode='recording';startTime=Date.now();
   record.ondataavailable=ev=>{if(e!==epoch||rec!==record||!ev.data?.size)return;rawBytes+=ev.data.size;if(rawBytes>MAX_AUDIO){stop({quiet:true});notify(tr('Запись превысила лимит 12 МиБ.','Recording exceeded 12 MiB.'),true);return}chunks.push(ev.data)};
   record.onerror=()=>{if(rec===record)denied(tr('Ошибка записи микрофона.','Microphone recording failed.'),e)};
   record.onstop=()=>{if(e!==epoch||rec!==record)return;const ok=wanted&&foreground(),parts=chunks.splice(0),type=record.mimeType||mime||'audio/webm';rec=null;rawBytes=0;wanted=false;stopTimers();const old=stream;stream=null;stopTracks(old);if(!ok){stop();return}void transcribe(parts,type,e)};
   record.start(300);recordTimer=setTimeout(()=>{if(rec===record)finishRecording()},MAX_RECORD_MS);tickTimer=setInterval(()=>{if(rec===record&&mode==='recording')notify(tr('Запись ','Recording ')+duration(Date.now()-startTime)+' / 1:30')},500);render();notify(tr('Запись 0:00 / 1:30 · нажмите завершение.','Recording 0:00 / 1:30 · press Finish.'))
  }catch{denied(tr('Микрофон недоступен или разрешение отклонено.','Microphone unavailable or permission denied.'),e)}
 }
 function onBlur(){if(mode!=='idle'&&mode!=='requesting')stop()}
 function onVisibility(){if(document.hidden)stop()}
 function onPageHide(){stop({quiet:true})}
 function setBusy(value){externalBusy=!!value;if(externalBusy&&mode!=='idle')stop();render()}
 function dispose(){if(disposed)return;stop({quiet:true});disposed=true;root.remove();window.removeEventListener('blur',onBlur);window.removeEventListener('pagehide',onPageHide);document.removeEventListener('visibilitychange',onVisibility);video.removeEventListener('loadedmetadata',render)}
 window.addEventListener('blur',onBlur);window.addEventListener('pagehide',onPageHide);document.addEventListener('visibilitychange',onVisibility);video.addEventListener('loadedmetadata',render);render();
 return {dispose,setBusy,openCamera,openScreen,recordVoice,stop};
}
window.StudioAgentDialogMedia=Object.freeze({mount});
})();
