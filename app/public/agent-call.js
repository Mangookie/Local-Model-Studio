/* Local, explicit turn-taking call. The caller owns dialog history.
   No device is opened until a user starts a call or explicitly chooses video. */
(()=>{
'use strict';
const t=(ru,en)=>(window.StudioI18n?.language||document.documentElement.lang||'ru')==='en'?en:ru;
const el=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label!==undefined)n.textContent=label;return n};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,jobActive=new Set(['queued','running','cancelling']);
const MAX_AUDIO=12*1024*1024,MAX_JPEG=5*1024*1024,MAX_TURN=20000,MIN_VOICE=420,SILENCE=950;
const icons={phone:'M5 3l4 4-2 3a14 14 0 0 0 7 7l3-2 4 4-2 2C10 22 2 14 3 5z',end:'M3 16v-3c0-6 18-6 18 0v3h-5v-4h-8v4z',mic:'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3m-7 9v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',mute:'M3 3l18 18M9 10V5a3 3 0 0 1 6 0v7m-10-1v1a7 7 0 0 0 11 6M12 19v3m-4 0h8',cam:'M3 6h12v12H3zm12 4 6-4v12l-6-4',screen:'M2 3h20v14H2zm10 14v4m-5 0h10',snap:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m4-8h10v8H7z',record:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8',finish:'M6 6h12v12H6z'};
function icon(name){const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(s.namespaceURI,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.65');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');p.setAttribute('d',icons[name]);s.append(p);return s}
function label(b,name,caption){b.replaceChildren(icon(name),el('span','',caption));b.title=caption;b.setAttribute('aria-label',caption)}
function button(name,caption,fn){const b=el('button','ghost agent-call-button');b.type='button';b.dataset.call=name;label(b,name,caption);b.addEventListener('click',()=>void fn());return b}
function stopTracks(s){for(const tr of s?.getTracks?.()||[])try{tr.stop()}catch{}}
function audioFormat(mime){const type=String(mime||'').split(';')[0].trim().toLowerCase();const types={'audio/webm':'webm','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/ogg':'ogg','audio/wav':'wav','audio/x-wav':'wav'};return Object.hasOwn(types,type)?{type,extension:types[type]}:null}
function dataURL(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result||''));r.onerror=()=>reject(Error('read'));r.readAsDataURL(blob)})}
function sleep(ms,signal){return new Promise((resolve,reject)=>{if(signal.aborted)return reject(new DOMException('Aborted','AbortError'));const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))};const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);signal.addEventListener('abort',abort,{once:true})})}
const isScreen=s=>/(?:\b(?:look|see|check|show|read|recognize)\b.{0,50}\b(?:screen|monitor|display)\b|\bwhat(?:'s| is)\s+(?:on|displayed on|visible on|written on)\b.{0,35}\b(?:screen|monitor|display)\b|(?:посмотри|глянь|покажи|прочита[йть]|распозна[йть]|разгляд[иеть]|проверь|что\s+(?:видно|видишь|написано|находится|там|сейчас)?\s*на).{0,55}(?:экран|монитор|диспле))/iu.test(s);
const isCamera=s=>/(?:\b(?:look|see|check|show|read|recognize)\b.{0,50}\b(?:camera|webcam)\b|\bwhat(?:'s| is)\s+(?:in front of|visible through|visible on)\b.{0,35}\b(?:camera|webcam)\b|(?:посмотри|глянь|покажи|прочита[йть]|распозна[йть]|разгляд[иеть]|проверь|что\s+(?:видно|видишь|написано|находится|там|сейчас)?\s*(?:на|перед|через)).{0,55}(?:камер|вебкам))/iu.test(s);
// Match only a complete short parting utterance. ASR may repeat fillers or insert
// commas, dashes, ellipses and segment line breaks; arbitrary request text is never stripped.
function isFarewell(value){
 const raw=String(value||'').normalize('NFKC').trim().toLowerCase().replace(/ё/g,'е');
 if(!raw||raw.length>160||/[?"«»“”„‘’<>()[\]{}\x60]/u.test(raw))return false;
 const text=raw.replace(/[,.!…;:–—-]+/gu,' ').replace(/\s+/gu,' ').trim();
 return /^(?:(?:ну|все|вот и все|на сегодня все|на этом все|ладно|хорошо|окей|давай|спасибо(?: тебе| вам)?|большое спасибо(?: тебе| вам)?|спасибо большое|well|alright|all right|okay|ok|thanks|thank you|that's all|that is all|for today)\s+){0,12}(?:пока(?: пока){0,4}|покеда|до свидания|до скорого(?: свидания)?|до встречи|до связи|увидимся|услышимся|счастливо|bye(?: bye){0,4}|goodbye(?: goodbye)?|good bye|see you(?: later| soon)?|talk to you later|take care)(?:\s+(?:пока(?: пока){0,3}|давай|спасибо(?: тебе| вам)?|большое спасибо|спасибо большое|bye(?: bye)?|thanks|thank you)){0,4}$/iu.test(text)
}
// Visual questions can refer to the current source without naming a camera or
// screen. Do not treat unrelated questions or quoted words as capture requests.
function visualRequestKind(value){
 const raw=String(value||'').normalize('NFKC').trim();if(!raw||raw.length>500||/[«»“”"\n\r]/u.test(raw))return '';
 const q=raw.toLowerCase().replace(/ё/g,'е').replace(/[,!.?…]+/gu,' ').replace(/\bplease\b/giu,' ').replace(/(?:^|\s)пожалуйста(?=\s|$)/giu,' ').replace(/\s+/gu,' ').trim();
 const directScreen=/^(?:(?:ты|сейчас)\s+)*(?:видишь(?: ли)?(?: ты)?|видно ли(?: тебе)?)\s+(?:(?:мой|этот|текущий)\s+)?(?:экран|монитор|дисплей)(?:\s+сейчас)?$/iu.test(q);
 const directCamera=/^(?:(?:ты|сейчас)\s+)*(?:видишь(?: ли)?(?: ты)?|видно ли(?: тебе)?)\s+(?:(?:через|на)\s+)(?:камеру|камере|вебкамеру|вебкамере)(?:\s+сейчас)?$/iu.test(q);
 const explanation=/^(?:как (?:включить|подключить|показать|открыть|настроить)|почему (?:нельзя|не работает)|(?:расскажи|объясни) как|how (?:to|do i|can i)|(?:explain|tell me) how)/iu.test(q);
 if(explanation)return '';
 const screen=directScreen||isScreen(raw),camera=directCamera||isCamera(raw);if(screen&&camera)return 'ambiguous';if(screen)return 'screen';if(camera)return 'camera';
 const currentRu=/^(?:(?:ну|а|теперь|тогда|давай|слушай|ладно)\s+){0,4}(?:(?:(?:скажи|расскажи|покажи|опиши|объясни|назови)(?:\s+мне)?\s+(?:то\s+)?)?что(?:\s+(?:ты|сейчас|здесь|там|тут)){0,4}\s+(?:видишь|видно)(?:\s+(?:ты|сейчас|перед собой|здесь|там|тут|на данный момент))?|что (?:у тебя перед глазами|перед тобой|в поле зрения)|что (?:здесь|тут|там) написано|прочитай (?:это|текст|надпись|что написано)|(?:посмотри|глянь|взгляни)(?:\s+(?:сюда|туда|вот сюда|на это|на то что перед тобой|еще раз))?|опиши (?:то что видишь|кадр|то что перед тобой))(?:\s+и\s+(?:скажи|расскажи|объясни|назови|проверь|прочитай|опиши)(?:\s+.{1,120})?)?$/iu;
 const currentEn=/^(?:(?:now|well|okay)\s+){0,3}(?:(?:(?:show|tell|describe)(?:\s+me)?\s+)?what (?:do you|can you|you) see(?: now| in front of you| here)?|what is in front of you|what(?:'s| is) written (?:here|there)|read (?:this|the text)|look(?: here| there| at this)?|take a look)(?: and (?:tell|describe|explain|read|check)(?: .{1,120})?)?$/iu;
 return currentRu.test(q)||currentEn.test(q)?'current':'';
}
function frameEdge(kind,text){
 const detail=/(?:\b(?:read|text|code|formula|digit|number|small|label|error|line|table|address|link|caption|detail|fine|zoom|letter|symbol|ocr)\b|прочит|текст|код|формул|цифр|числ|мелк|ошиб|строк|таблиц|надпис|адрес|ссыл|символ|букв|детал|подроб|написан|приблиз|увелич|разбери|распозна)/iu;
 if(detail.test(text))return 1536;
 const broad=/(?:\b(?:what(?:'s| is| do you)?|what can you)\b.{0,50}\b(?:see|visible)\b|\b(?:look|show)\b.{0,40}\b(?:screen|camera|monitor|display|webcam)\b[.!?]?$|что.{0,45}вид|общий вид|посмотр[иите]{1,4}\s+(?:на\s+)?(?:камеру|экран|монитор)[.!?]?$)/iu;
 return broad.test(text)?(kind==='screen'?1280:768):1536
}
function mount({host,api,raw,toast,onTurn,onStatus,alive=()=>host?.isConnected,getVoice,getAvatar,renderAvatar,backgroundStart=false}={}){
 if(!host||typeof api!=='function'||typeof raw!=='function'||typeof onTurn!=='function')throw Error('Missing agent call callbacks');
 const root=el('section','agent-call');root.setAttribute('aria-label',t('Голосовой звонок агенту','Voice call to agent'));
 const startBtn=button('phone',t('Позвонить','Call'),()=>start());startBtn.classList.add('agent-call-start');
 const panel=el('section','agent-call-panel');panel.hidden=true;
 const top=el('div','agent-call-heading'),orb=el('div','agent-call-orb'),avatarHost=el('span','agent-call-avatar'),head=el('div','agent-call-heading-text'),title=el('strong','',t('Звонок с агентом','Agent call')),status=el('span','agent-call-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');head.append(title,status);orb.append(avatarHost);orb.setAttribute('aria-hidden','true');top.append(orb,head);
 const controls=el('div','agent-call-controls');
 const inputMeter=el('div','agent-call-input-meter');inputMeter.setAttribute('aria-label',t('Уровень микрофона','Microphone level'));const inputFill=el('span','agent-call-input-fill');inputMeter.append(inputFill);
 const muteBtn=button('mic',t('Микрофон','Microphone'),()=>toggleMute()),cam=button('cam',t('Камера','Camera'),()=>openVideo('camera')),screen=button('screen',t('Экран','Screen'),()=>openVideo('screen')),end=button('end',t('Завершить','End call'),()=>stop());end.classList.add('agent-call-end');const manualBtn=button('record',t('Записать вручную','Record manually'),()=>manualRecord());manualBtn.classList.add('agent-call-manual');const interruptBtn=button('finish',t('Прервать ответ','Interrupt reply'),()=>interruptReply());interruptBtn.dataset.call='interrupt';interruptBtn.classList.add('agent-call-interrupt');interruptBtn.setAttribute('aria-keyshortcuts','Escape');interruptBtn.title=t('Прервать ответ (Esc)','Interrupt reply (Esc)');controls.append(muteBtn,manualBtn,cam,screen,interruptBtn,end);
 const preview=el('div','agent-call-preview');preview.hidden=true;
 const video=el('video','agent-call-video');video.muted=true;video.autoplay=true;video.playsInline=true;const sourceLabel=el('strong','agent-call-source'),snap=button('snap',t('Снимок к следующей реплике','Attach next turn snapshot'),()=>queueSnapshot());snap.disabled=true;
 const observeBtn=button('snap',t('Наблюдать','Observe'),()=>toggleObserve());observeBtn.dataset.call='observe';observeBtn.setAttribute('aria-pressed','false');const observeStatus=el('small','agent-call-observe-status');observeStatus.hidden=true;const hint=el('small','agent-call-hint',t('Источник виден только вам. Кадр передаётся по запросу или кнопке снимка.','The source is local. A frame is sent only on request or snapshot button.'));preview.append(sourceLabel,video,hint,snap,observeBtn,observeStatus);
 const foot=el('small','agent-call-hint',t('Реплики отправляются после паузы. Звонок продолжается при переключении вкладок; завершите его или выключите микрофон вручную.','Turns are sent after a pause. The call stays active when switching tabs; end the call or mute the microphone manually.'));
 const audio=el('audio','agent-call-audio');audio.preload='auto';panel.append(top,inputMeter,controls,preview,foot,audio);root.append(startBtn,panel);host.append(root);
 let disposed=false,running=false,muted=false,busy=false,state='idle',session=0,mic=null,context=null,meter=null,source=null,raf=0,rafMode='',requesting='',videoStream=null,videoKind='',pendingImage=null,rec=null,chunks=[],bytes=0,startAt=0,lastVoice=0,voiced=0,lastFrame=0,token=null,observer=null,playURL='',waitingTimer=0,awaitingReply=false,softPaused=false,manual=false,noiseFloor=.002,listenAt=0,inputSeen=false,inputWarned=false,toneContext=null,toneGeneration=0,recordLimit=0,voiceMin=Infinity,voiceMax=0,backgroundPaused=false,observing=false,observeTimer=0,observeEpoch=0,observeBusy=false,latestObserved=null;
 function mounted(){try{return !disposed&&root.isConnected&&alive()!==false}catch{return false}}
 function foreground(){return mounted()}
 const active=()=>running&&mounted();
 const liveSource=()=>!!videoStream&&videoStream.getTracks?.().some(tr=>tr.readyState==='live');
 const valid=e=>running&&session===e&&foreground();
 let avatarSerial=0,lastAvatarAction='';
 function genericAvatar(target){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');svg.classList.add('agent-call-generic-avatar');for(const [tag,attrs] of [['path',{d:'M8 11a8 8 0 0 1 16 0v9a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5z',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linejoin':'round'}],['path',{d:'M16 3v3M5 15h3m16 0h3',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round'}],['circle',{cx:'12.5',cy:'15',r:'1.3',fill:'currentColor'}],['circle',{cx:'19.5',cy:'15',r:'1.3',fill:'currentColor'}],['path',{d:'M13 20h6',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round'}]]){const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n)}target.replaceChildren(svg)}
 function avatarAction(s){return ['recording','listening'].includes(s)?'recording':s==='transcribing'?'thinking':s==='waiting'?'working':s==='speaking'?'speaking':'idle'}
 function updateAvatar(force=false){const act=avatarAction(state);if(!force&&act===lastAvatarAction)return;lastAvatarAction=act;const serial=++avatarSerial,stage=el('span','agent-call-avatar-stage');let profile=null;try{profile=typeof getAvatar==='function'?getAvatar():window.StudioPersonas?.getActive?.()?.profile}catch{}if(!profile){genericAvatar(stage);avatarHost.replaceChildren(stage);return}const renderer=typeof renderAvatar==='function'?renderAvatar:window.StudioPersonas?.renderAvatar;if(typeof renderer!=='function'){genericAvatar(stage);avatarHost.replaceChildren(stage);return}if(!avatarHost.firstChild){const fallback=el('span','agent-call-avatar-stage');genericAvatar(fallback);avatarHost.append(fallback)}Promise.resolve().then(()=>renderer(stage,profile,act)).then(()=>{if(!disposed&&serial===avatarSerial){if(!stage.childNodes.length)genericAvatar(stage);avatarHost.replaceChildren(stage)}}).catch(()=>{if(!disposed&&serial===avatarSerial){genericAvatar(stage);avatarHost.replaceChildren(stage)}})}
 const personaAvatarChange=()=>updateAvatar(true);

 function say(s,msg,error=false){if(s!=='waiting')delete root.dataset.phase;state=s;updateAvatar();status.textContent=msg;status.classList.toggle('is-error',error);root.dataset.state=s;root.dataset.active=String(running);try{onStatus?.({state:s,message:msg,error,active:running,muted})}catch{}if(error&&typeof toast==='function')try{toast(msg,true)}catch{}render()}
 function render(){if(disposed)return;startBtn.hidden=running;startBtn.disabled=busy;panel.hidden=!running;muteBtn.disabled=!running||!!requesting;label(muteBtn,muted?'mute':'mic',muted?t('Включить микрофон','Unmute'):t('Выключить микрофон','Mute'));muteBtn.setAttribute('aria-pressed',String(muted));cam.setAttribute('aria-pressed',String(videoKind==='camera'));screen.setAttribute('aria-pressed',String(videoKind==='screen'));cam.disabled=screen.disabled=!running||!!requesting;preview.hidden=!videoStream;snap.disabled=!videoStream||!video.videoWidth||!video.videoHeight;snap.setAttribute('aria-pressed',String(!!pendingImage));root.dataset.muted=String(muted);manualBtn.disabled=!running||muted||busy||!!requesting||!['listening','recording'].includes(state);label(manualBtn,rec?'finish':'record',rec?t('Закончить реплику','Finish turn'):t('Записать вручную','Record manually'));manualBtn.setAttribute('aria-pressed',String(!!rec));inputMeter.hidden=muted||!['listening','recording'].includes(state);interruptBtn.disabled=!running||state!=='speaking';interruptBtn.setAttribute('aria-disabled',String(interruptBtn.disabled));observeBtn.disabled=!liveSource()||!video.videoWidth;observeBtn.setAttribute('aria-pressed',String(observing));label(observeBtn,'snap',observing?t('Остановить наблюдение','Stop observing'):t('Наблюдать','Observe'));observeStatus.hidden=!observing;root.dataset.observing=String(observing)}
 function cleanRecorder(){clearTimeout(recordLimit);recordLimit=0;const z=rec;rec=null;chunks=[];bytes=0;manual=false;try{if(z&&z.state!=='inactive')z.stop()}catch{}}
 function cancelSample(){if(!raf)return;if(rafMode==='frame')cancelAnimationFrame(raf);else clearTimeout(raf);raf=0;rafMode=''}
 function queueSample(){cancelSample();const run=()=>{raf=0;rafMode='';sample()};if(document.hidden||!document.hasFocus()){rafMode='timer';raf=setTimeout(run,16)}else{rafMode='frame';raf=requestAnimationFrame(run)}}
 function pauseCapture(release=false){cancelSample();cleanRecorder();if(mic){for(const tr of mic.getTracks?.()||[])tr.enabled=false;if(release){const old=mic;mic=null;stopTracks(old)}}if(release){try{source?.disconnect()}catch{}source=null;meter=null}}
 function closeVideo(){stopObserve();const old=videoStream;videoStream=null;videoKind='';pendingImage=null;stopTracks(old);video.pause();video.srcObject=null;render()}
 function clearPlayback(){audio.pause();audio.removeAttribute('src');audio.load();if(playURL)URL.revokeObjectURL(playURL);playURL=''}
 function cancelJob(z){if(z?.id&&uuid.test(z.id)&&!z.cancelled){z.cancelled=true;void Promise.resolve().then(()=>api('/jobs/'+z.id,{method:'DELETE'})).catch(()=>{})}}
 function cancelToken(){const old=token;token=null;if(old){old.controller.abort();cancelJob(old)}}
 async function resumeAudioContext(c,limit=450){if(!c)return false;let timer;try{const ok=await Promise.race([Promise.resolve(c.resume()).then(()=>true).catch(()=>false),new Promise(r=>timer=setTimeout(()=>r(false),limit))]);return ok&&c.state!=='suspended'}catch{return false}finally{clearTimeout(timer)}}
 function stopCue(){toneGeneration++;if(toneContext){const c=toneContext;toneContext=null;void Promise.resolve(c.close()).catch(()=>{})}}
 async function playCue(kind){
  if(!foreground())return;stopCue();const generation=toneGeneration;const A=window.AudioContext||window.webkitAudioContext;if(!A)return;
  // Quiet, non-musical sine UI signals. Capture is paused by the caller.
  const cues={dial:[[425,.23,0],[425,.23,.37]],connect:[[580,.10,0]],end:[[300,.12,0]],mute:[[360,.08,0]],unmute:[[520,.08,0]]};
  const notes=cues[kind];if(!notes)return;let c;try{c=new A();if(!c.createOscillator||!c.createGain){void Promise.resolve(c.close()).catch(()=>{});return}toneContext=c;if(!await resumeAudioContext(c,300))return;if(generation!==toneGeneration||!foreground())return;const base=c.currentTime+.012;for(const [freq,duration,offset] of notes){const o=c.createOscillator(),gain=c.createGain();o.type='sine';o.frequency.setValueAtTime(freq,base+offset);gain.gain.setValueAtTime(0,base+offset);const peak=kind==='dial'?.09:.035;gain.gain.linearRampToValueAtTime(peak,base+offset+.014);if(kind==='dial')gain.gain.setValueAtTime(peak,base+offset+duration-.035);gain.gain.exponentialRampToValueAtTime(.0001,base+offset+duration);o.connect(gain);gain.connect(c.destination);o.start(base+offset);o.stop(base+offset+duration+.01)}const total=Math.max(...notes.map(n=>n[1]+n[2]))*1000;await new Promise(r=>setTimeout(r,total+180))}catch{}finally{if(toneContext===c){toneContext=null;void Promise.resolve(c?.close()).catch(()=>{})}}
 }
 function stop({silent=false}={}){const was=running;stopCue();running=false;session++;requesting='';muted=false;softPaused=false;backgroundPaused=false;clearTimeout(waitingTimer);waitingTimer=0;awaitingReply=false;cancelToken();pauseCapture(true);closeVideo();clearPlayback();if(context){const c=context;context=null;void Promise.resolve(c.close()).catch(()=>{})}observer?.disconnect();observer=null;root.style.removeProperty('--agent-call-level');if(was&&!silent){say('idle',t('Звонок завершён.','Call ended.'));if(foreground())void playCue('end')}else{state='idle';render()}}
 function watch(){if(observer)return;observer=new MutationObserver(()=>{if(!mounted())stop({silent:true})});observer.observe(document.documentElement,{childList:true,subtree:true})}
 async function acquireMic(e,initial=false){
  if(!valid(e)||muted)return false;
  if(mic){for(const tr of mic.getTracks())tr.enabled=true;return true}
  requesting='mic';say('requesting',t('Разрешите микрофон для звонка.','Allow microphone for this call.'));
  try{
   const s=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(!document.hasFocus()&&!document.hidden)await new Promise(r=>setTimeout(r,150));
   if(!valid(e)||muted){stopTracks(s);return false}
   mic=s;if(typeof s.getAudioTracks==='function'&&!s.getAudioTracks().length)throw new DOMException('No input','NotFoundError');for(const tr of s.getTracks())tr.enabled=false;if(!context){const A=window.AudioContext||window.webkitAudioContext;try{context=new A()}catch{context=null}}
   const analyserReady=await resumeAudioContext(context);if(!valid(e)){stopTracks(s);return false}
   if(analyserReady){try{source=context.createMediaStreamSource(s);meter=context.createAnalyser();meter.fftSize=1024;source.connect(meter)}catch{meter=null}}
   for(const tr of s.getTracks())tr.addEventListener?.('ended',()=>{if(mic===s&&running){pauseCapture(true);muted=true;say('muted',t('Микрофон отключён. Включите его снова.','Microphone ended. Unmute to reconnect.'),true)}},{once:true});
   return true;
  }catch(err){if(running&&session===e){pauseCapture(true);muted=true;const why=err?.name==='NotFoundError'?t('Микрофон не найден. Подключите устройство ввода.','No microphone found. Connect an input device.'):err?.name==='NotReadableError'?t('Микрофон занят или недоступен. Проверьте устройство ввода Windows.','Microphone busy or unavailable. Check Windows input device.'):t('Нет доступа к микрофону. Проверьте разрешение в браузере.','Microphone access denied. Check browser permission.');if(initial){stop({silent:true});say('idle',why,true)}else say('muted',why,true)}return false}
  finally{if(session===e){requesting='';render()}}
 }
 async function start(){
  if(running||busy||!mounted()||(!backgroundStart&&(document.hidden||!document.hasFocus())))return false;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!(window.AudioContext||window.webkitAudioContext)){say('idle',t('Звонок требует HTTPS, микрофона и поддержки браузера.','Calling requires HTTPS, microphone and browser support.'),true);return false}
  running=true;muted=false;const e=++session;watch();try{const A=window.AudioContext||window.webkitAudioContext;context=new A();void resumeAudioContext(context)}catch{context=null}requesting='dial';say('requesting',t('Соединяюсь…','Connecting…'));await playCue('dial');if(!valid(e)){if(running)stop();return false}requesting='';if(await acquireMic(e,true)){await playCue('connect');if(valid(e))resumeListening();return valid(e)}return false
 }
 async function toggleMute(){if(!running||requesting)return;const e=session;muted=!muted;if(muted){pauseCapture(true);if(state==='listening'||state==='recording'||state==='requesting')say('muted',t('Микрофон выключен.','Microphone muted.'));else render();if(state!=='speaking')await playCue('mute');return}
  if(['waiting','transcribing','speaking','preparing'].includes(state)||busy){render();if(state!=='speaking')await playCue('unmute');return}
  await playCue('unmute');if(valid(e)&&!muted&&await acquireMic(e))resumeListening()
 } function resumeListening(message='',error=false){if(!running)return;if(!foreground()){stop({silent:true});return}if(busy){state='waiting';render();return}if(muted){say('muted',t('Микрофон выключен.','Microphone muted.'));return}if(requesting)return;
  if(!mic){const e=session;void acquireMic(e).then(ok=>{if(ok&&valid(e))resumeListening(message,error)});return}
  for(const tr of mic.getTracks())tr.enabled=true;cancelSample();lastFrame=0;listenAt=performance.now();inputSeen=false;inputWarned=false;noiseFloor=.002;say('listening',message||(meter?t('Слушаю вас…','Listening…'):t('Автоопределение речи недоступно. Нажмите «Записать вручную».','Automatic speech detection unavailable. Use Record manually.')),error);sample()
 }
 function manualRecord(){if(!running||muted||busy||requesting||!foreground()||!mic)return;if(rec&&state==='recording'){if(performance.now()-startAt<250){status.textContent=t('Продолжайте говорить хотя бы четверть секунды.','Speak for at least a quarter of a second.');return}finishRecording();return}if(state==='listening'){beginRecording(performance.now(),true)}}
 function sample(){if(!running||muted||busy||requesting||!meter||!foreground()||!['listening','recording'].includes(state)){if(running&&!foreground())stop({silent:true});return}
  let energy=0,now=performance.now(),dt=Math.min(100,lastFrame?now-lastFrame:16);lastFrame=now;
  if(typeof meter.getFloatTimeDomainData==='function'){const data=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(data);for(const x of data)energy+=x*x;energy/=data.length}else{const data=new Uint8Array(meter.fftSize);meter.getByteTimeDomainData(data);for(const v of data){const x=(v-128)/128;energy+=x*x}energy/=data.length}
  const rms=Math.sqrt(energy),threshold=Math.max(.009,Math.min(.045,noiseFloor*2.7+.004));root.style.setProperty('--agent-call-level',String(Math.min(1,rms*8)));inputFill.style.setProperty('--agent-input-level',String(Math.min(1,rms/.12)));
  if(rms>.0015)inputSeen=true;
  if(!rec&&rms<threshold)noiseFloor=noiseFloor*.985+Math.min(.018,rms)*.015;
  if(rms>threshold){if(!rec)beginRecording(now);if(rec){voiced+=dt;lastVoice=now;voiceMin=Math.min(voiceMin,rms);voiceMax=Math.max(voiceMax,rms)}}
  if(rec&&!manual&&now-startAt>2200&&voiced>1900&&voiceMax-voiceMin<Math.max(.003,voiceMax*.18)){noiseFloor=Math.min(.016,Math.max(noiseFloor,voiceMax*.9));cleanRecorder();say('listening',t('Постоянный фоновый шум пропущен.','Steady background noise ignored.'))}if(rec&&(now-startAt>=MAX_TURN||(!manual&&now-lastVoice>=SILENCE))){if(manual||voiced>=MIN_VOICE)finishRecording();else{cleanRecorder();say('listening',t('Слушаю вас…','Listening…'))}}
  if(state==='listening'&&!inputWarned&&now-listenAt>6000){inputWarned=true;status.textContent=inputSeen?t('Если тихая речь не обнаруживается, нажмите «Записать вручную».','If quiet speech is not detected, use Record manually.'):t('Нет сигнала микрофона. Проверьте доступ и устройство ввода; попробуйте ручную запись.','No microphone signal. Check permission and input device, or try manual recording.')}
  if(['listening','recording'].includes(state))queueSample()
 } function beginRecording(now,manualTurn=false){if(rec||!mic)return;const e=session;try{const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported?.(x));const r=new MediaRecorder(mic,mime?{mimeType:mime,audioBitsPerSecond:64000}:undefined);rec=r;chunks=[];bytes=0;manual=manualTurn;startAt=lastVoice=now;voiced=0;voiceMin=Infinity;voiceMax=0;r.ondataavailable=ev=>{if(!valid(e)||rec!==r||!ev.data?.size)return;bytes+=ev.data.size;if(bytes>MAX_AUDIO){cleanRecorder();say('listening',t('Реплика слишком длинная.','Turn too long.'),true);return}chunks.push(ev.data)};r.onerror=()=>{if(rec===r){cleanRecorder();say('listening',t('Не удалось записать реплику.','Unable to record turn.'),true)}};r.onstop=()=>{if(!valid(e)||rec!==r)return;const parts=chunks.splice(0);clearTimeout(recordLimit);recordLimit=0;rec=null;bytes=0;manual=false;for(const tr of mic?.getTracks?.()||[])tr.enabled=false;void sendRecording(parts,r.mimeType||mime||'audio/webm',e)};r.start(250);recordLimit=setTimeout(()=>{if(rec===r){if(manual||voiced>=MIN_VOICE)finishRecording();else{cleanRecorder();say('listening',t('Слушаю вас…','Listening…'))}}},MAX_TURN);say('recording',manualTurn?t('Запись вручную. Нажмите «Закончить реплику».','Manual recording. Press Finish turn.'):t('Говорите…','Speak…'))}catch{say('listening',t('Не удалось начать запись.','Unable to start recording.'),true)}}
 function finishRecording(){if(!rec)return;clearTimeout(recordLimit);recordLimit=0;cancelSample();say('transcribing',t('Распознаю речь локально…','Recognizing speech locally…'));try{rec.stop()}catch{cleanRecorder();resumeListening()}}
 async function runJob(route,payload,z,e){
  if(!valid(e)||token!==z)throw new DOMException('Aborted','AbortError');
  let job=await api(route,{method:'POST',body:JSON.stringify({...payload,clientRequestId:crypto.randomUUID?.()||('call-'+Date.now()),historyScope:'chat'})});
  if(!uuid.test(String(job?.id||'')))throw Error('missing job acknowledgement');z.id=job.id;
  if(!valid(e)||token!==z){if(jobActive.has(job.state))cancelJob(z);throw new DOMException('Aborted','AbortError')}
  while(jobActive.has(job.state)){await sleep(850,z.controller.signal);if(!valid(e)||token!==z)throw new DOMException('Aborted','AbortError');job=await api('/jobs/'+z.id,{signal:z.controller.signal})}
  z.id=null;if(job.state!=='done')throw Error('local job failed');return job
 }
 function makeToken(){cancelToken();const z={controller:new AbortController(),id:null,cancelled:false};token=z;return z}
 async function sendRecording(parts,mime,e){
  if(!valid(e)||!parts.length){if(valid(e))resumeListening(t('Микрофон не передал аудиоданные. Проверьте устройство ввода.','No audio data from microphone. Check input device.'),true);return}
  const z=makeToken();const timer=setTimeout(()=>{if(token===z){cancelToken();say('listening',t('Распознавание заняло слишком много времени.','Transcription timed out.'),true);resumeListening()}},180000);
  try{const format=audioFormat(mime);if(!format)throw Error('audio format');const blob=new Blob(parts,{type:format.type});parts.length=0;if(!blob.size||blob.size>MAX_AUDIO)throw Error('audio bounds');const file=await dataURL(blob);if(!valid(e)||token!==z)return;
   const job=await runJob('/audio/transcriptions',{file,extension:format.extension,language:'auto',ephemeralInput:true,safeMode:true,callProfile:true},z,e);
   if(!valid(e)||token!==z)return;
   const text=String(job.result?.text||'').trim().slice(0,4000);if(!text){token=null;resumeListening(t('Речь не распознана. Попробуйте говорить ближе к микрофону или записать вручную.','Speech not recognized. Try speaking closer to the microphone or record manually.'),true);return}
   token=null;if(isFarewell(text)){stop();return}const view=visualRequestKind(text),wanted=view==='current'?videoKind:view,selected=pendingImage;pendingImage=null;render();let image=selected;
   if(view==='ambiguous'){resumeListening(t('Уточните, что посмотреть: экран или камеру.','Choose which source to inspect: screen or camera.'),true);return}
   if(view==='current'&&!wanted&&!selected){resumeListening(t('Сначала выберите камеру или экран, чтобы я мог посмотреть.','Select camera or screen first so I can look.'),true);return}
   if(wanted){if(videoKind!==wanted||!liveSource()){resumeListening(wanted==='screen'?t('Чтобы увидеть экран, сначала нажмите «Экран».','Select Screen first.'):t('Чтобы увидеть камеру, сначала нажмите «Камера».','Select Camera first.'),true);return}
    const edge=frameEdge(wanted,text);image=await requestedFrame(e,wanted,edge);if(!image){if(valid(e))resumeListening(t('Источник выбран, но не удалось получить актуальный кадр. Проверьте предпросмотр или переподключите источник и повторите вопрос.','The source is selected, but no current frame was captured. Check the preview or reconnect the source and repeat the question.'),true);return}
   }

   if(!valid(e))return;
   awaitingReply=true;say('waiting',t('Агент отвечает…','Agent is responding…'));clearTimeout(waitingTimer);waitingTimer=setTimeout(()=>{if(valid(e)&&state==='waiting'){awaitingReply=false;resumeListening(t('Ответ не пришёл вовремя. Попробуйте снова.','Reply timed out. Please try again.'),true)}},300000);
   let outcome;try{outcome=await onTurn({text,...(image?{image}:{})})}catch{outcome=false}
   if(valid(e)&&state==='waiting'&&outcome===false){clearTimeout(waitingTimer);waitingTimer=0;awaitingReply=false;say('listening',t('Реплику не удалось отправить.','Turn could not be sent.'),true);resumeListening()}
  }catch(err){if(valid(e)&&token===z){cancelToken();resumeListening(t('Не удалось распознать речь. Проверьте выбранный микрофон или попробуйте записать вручную.','Speech recognition failed. Check your microphone or try manual recording.'),true)}}
  finally{clearTimeout(timer)}
 }
 async function openVideo(kind,providedStream=null){
  if(!running||!foreground()){stopTracks(providedStream);return}if(videoKind===kind){stopTracks(providedStream);closeVideo();return}if(requesting){stopTracks(providedStream);return}
  if(!providedStream&&!(kind==='screen'?navigator.mediaDevices?.getDisplayMedia:navigator.mediaDevices?.getUserMedia)){say(state,t('Источник недоступен в этом браузере.','Source unavailable in this browser.'),true);return}
  const e=session,previous=state;requesting='video';softPaused=['listening','recording'].includes(previous);if(softPaused)pauseCapture(true);closeVideo();render();
  try{const s=providedStream||(kind==='screen'?await navigator.mediaDevices.getDisplayMedia({video:true,audio:false}):await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'environment'},audio:false}));
   if(!document.hasFocus()&&!document.hidden)await new Promise(r=>setTimeout(r,150));
   if(!active()||session!==e){stopTracks(s);return}videoStream=s;videoKind=kind;sourceLabel.textContent=kind==='screen'?t('Предпросмотр экрана','Screen preview'):t('Предпросмотр камеры','Camera preview');video.srcObject=s;
   for(const tr of s.getTracks())tr.addEventListener?.('ended',()=>{if(videoStream===s){closeVideo();}},{once:true});
   render();void video.play().catch(()=>{}); // Preview playback may await a frame indefinitely; keep source toggles responsive.
  }catch(err){if(!document.hasFocus()&&!document.hidden)await new Promise(r=>setTimeout(r,150));if(valid(e)){const feature=kind==='camera'?'camera':'display-capture',allowed=(document.permissionsPolicy||document.featurePolicy)?.allowsFeature?.(feature);const why=allowed===false?t('Доступ запрещён политикой страницы. Проверьте конфигурацию Studio.','Access is blocked by page policy. Check Studio configuration.'):err?.name==='NotFoundError'?t('Устройство не найдено. Проверьте подключение камеры.','Device not found. Check the camera connection.'):err?.name==='NotReadableError'?t('Устройство занято или заблокировано настройками Windows.','Device is busy or blocked by Windows settings.'):err?.name==='NotAllowedError'?t('Разрешение отклонено браузером или системой. Проверьте доступ к '+(kind==='camera'?'камере.':'показу экрана.'),'Permission denied by browser or system. Check media access.'):err?.name==='AbortError'?t('Выбор источника отменён.','Source selection cancelled.'):t('Не удалось подключить источник. Проверьте разрешения и устройство.','Unable to connect the source. Check permissions and device.');say(state,why,true)}}
  finally{if(session===e){requesting='';render();if(softPaused&&running){softPaused=false;if(foreground())resumeListening()}}}
 }
 async function captureFrame(e,maxEdge=1536,{localObservation=false}={}){
  const permitted=()=>localObservation?active()&&session===e&&liveSource():valid(e);if(!permitted()||!videoStream||!video.videoWidth||!video.videoHeight)return null;const kind=videoKind,ratio=Math.min(1,maxEdge/Math.max(video.videoWidth,video.videoHeight)),canvas=el('canvas');canvas.width=Math.max(1,Math.floor(video.videoWidth*ratio));canvas.height=Math.max(1,Math.floor(video.videoHeight*ratio));const ctx=canvas.getContext('2d',{alpha:false});
  try{ctx.drawImage(video,0,0,canvas.width,canvas.height);let blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.84));if(!blob||blob.size>MAX_JPEG)blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.58));if(!blob||blob.size>MAX_JPEG)throw Error('bounds');const val=await dataURL(blob),match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/i.exec(val);return permitted()&&match?{base64:match[1],name:kind+'-snapshot.jpg'}:null}catch{if(valid(e))say(state,t('Не удалось получить снимок.','Snapshot failed.'),true);return null}finally{canvas.width=canvas.height=1}
 }
 // A newly selected source can have a live track before video metadata or
 // its first decoded frame is ready. Allow a short bounded retry, never send
 // a text-only request in place of a requested image.
 async function requestedFrame(e,kind,edge){
  for(let n=0;n<3;n++){if(!valid(e)||!liveSource()||videoKind!==kind)return null;const frame=await captureFrame(e,edge);if(frame&&valid(e)&&videoKind===kind)return frame;if(n<2)await new Promise(r=>setTimeout(r,140))}
  const latest=latestObserved;return valid(e)&&liveSource()&&videoKind===kind&&latest?.kind===kind&&latest.edge>=edge&&Date.now()-latest.at<2500?latest.frame:null;
 }
 function stopObserve(){observing=false;observeEpoch++;clearInterval(observeTimer);observeTimer=0;observeBusy=false;latestObserved=null;observeStatus.hidden=true;observeStatus.textContent=''}
 async function sampleObservation(generation){if(!observing||generation!==observeEpoch||observeBusy||!active()||!liveSource())return;observeBusy=true;const kind=videoKind,e=session,edge=kind==='screen'?1280:768;try{const frame=await captureFrame(e,edge,{localObservation:true});if(observing&&generation===observeEpoch&&frame&&videoKind===kind){latestObserved={frame,kind,edge,at:Date.now()};observeStatus.textContent=t('Наблюдение активно · локальный кадр ','Observing · local frame ')+new Date(latestObserved.at).toLocaleTimeString();}}finally{if(generation===observeEpoch)observeBusy=false}}
 function toggleObserve(){if(!active()||!foreground()||!liveSource())return;if(observing){stopObserve();render();return}observing=true;latestObserved=null;const generation=++observeEpoch;observeStatus.textContent=t('Наблюдение активно. Кадр обновляется локально примерно каждые 2 секунды, пока браузер позволяет; отправляется только по запросу.','Observing. The local frame updates approximately every 2 seconds when the browser allows; sent only on request.');render();void sampleObservation(generation);observeTimer=setInterval(()=>void sampleObservation(generation),2000)}
 async function queueSnapshot(){if(!foreground()||!running)return;const e=session;if(pendingImage){pendingImage=null;render();say(state,t('Снимок удалён.','Snapshot removed.'));return}const image=await captureFrame(e);if(image&&valid(e)){pendingImage=image;render();say(state,t('Снимок добавится к следующей реплике.','Snapshot will be attached to the next turn.'))}}
 function normalizeReply(message){return String(typeof message==='string'?message:message?.text||message?.content||'').replace(/!\[[^\]]*\]\([^)]+\)/g,' ').replace(/\[[^\]]+\]\([^)]+\)/g,s=>s.slice(1,s.indexOf(']'))).replace(/[\x60#*_<>]/g,' ').replace(/\(\s*(?:голос|voice)\s*:[^()\r\n]{1,80}\)/giu,' ').replace(/\s+/g,' ').trim().slice(0,1500)}
 async function playReply(message){
  if(!running||!foreground()||!['waiting','speaking'].includes(state))return false;
  const e=session;clearTimeout(waitingTimer);waitingTimer=0;awaitingReply=false;pauseCapture(false);clearPlayback();const original=String(typeof message==='string'?message:message?.text||message?.content||'');if(!original.trim()){resumeListening();return false}
  const z=makeToken();say('speaking',t('Агент говорит…','Agent is speaking…'));const timer=setTimeout(()=>{if(token===z){cancelToken();clearPlayback();resumeListening()}},180000);
  try{let v=typeof getVoice==='function'?getVoice():null;v=typeof v==='string'?{voice:v}:v||{};const candidate=String(v.voiceId||v.voice||'');const voice=candidate&&candidate!=='windows'&&/^[a-z0-9_]{1,60}$/i.test(candidate)?candidate:'';const engine=v.speechEngine==='custom'?'custom':['regular','natural'].includes(v.speechEngine)?'natural':'fast';
   const language=['ru','en','auto'].includes(v.language)?v.language:'auto';const text=(window.StudioSpeechNormalization?.normalize(original,language)||normalizeReply(message)).trim().slice(0,1500);if(!text){resumeListening();return false}let j;
   try{j=await runJob('/audio/speech',{prompt:engine==='natural'&&voice?'(voice: '+voice+') '+text:text,voice,language,speechEngine:engine,safeMode:true,...(engine==='custom'?{historyScope:'chat'}:{})},z,e)}catch(error){if(engine!=='natural'||!valid(e)||token!==z||z.controller.signal.aborted||z.id)throw error;say('speaking',t('Выбранный естественный голос недоступен. Озвучиваю доступным голосом Windows.','Selected natural voice unavailable. Using an available Windows voice.'));j=await runJob('/audio/speech',{prompt:text,voice:'',language,speechEngine:'fast',safeMode:true},z,e)}
   if(engine==='custom'&&(j.result?.fallbackReason||j.result?.speech?.engine!=='chatterbox-onnx'||j.result?.speech?.voiceId!==voice))throw Error('personal voice unavailable');
   if(j.result?.fallbackReason&&valid(e))say('speaking',String(j.result.fallbackReason).slice(0,200));
   const file=String(j.result?.file||'');if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.wav$/i.test(file))throw Error('missing audio');
   const response=await raw('/files/'+file,{signal:z.controller.signal});if(!response.ok)throw Error('audio download');const blob=await response.blob();if(!blob.size||blob.size>32*1024*1024)throw Error('audio bound');
   if(!valid(e)||token!==z)return false;playURL=URL.createObjectURL(blob);audio.src=playURL;
   await new Promise((resolve,reject)=>{const cleanup=()=>{audio.removeEventListener('ended',ended);audio.removeEventListener('error',fail);z.controller.signal.removeEventListener('abort',abort)};const ended=()=>{cleanup();resolve()};const fail=()=>{cleanup();reject(Error('playback'))};const abort=()=>{cleanup();reject(new DOMException('Aborted','AbortError'))};audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',fail,{once:true});z.controller.signal.addEventListener('abort',abort,{once:true});audio.play().catch(fail)});
   if(valid(e)&&token===z){token=null;clearPlayback();await new Promise(r=>setTimeout(r,250));if(valid(e))resumeListening();return true}
  }catch{if(valid(e)&&token===z){cancelToken();clearPlayback();say('listening',t('Ответ получен, но озвучка недоступна.','Reply received but voice playback failed.'),true);resumeListening()}}finally{clearTimeout(timer)}
  return false
 }
 // Playback and synthesis can be stopped without ending the conversation.
 // Do not open the microphone while audio plays: echoCancellation is a request,
 // not a guarantee of reliable acoustic echo suppression on this device.
 function interruptReply(){if(!running||state!=='speaking'||!foreground())return false;const e=session;clearTimeout(waitingTimer);waitingTimer=0;awaitingReply=false;cancelToken();clearPlayback();pauseCapture(false);say('preparing',t('Ответ прерван. Возвращаю микрофон…','Reply interrupted. Resuming microphone…'));setTimeout(()=>{if(valid(e)&&state==='preparing')resumeListening()},300);return true}
 function interruptKey(event){if(event.key!=='Escape'||event.defaultPrevented||event.repeat||document.querySelector('dialog[open]'))return;if(interruptReply()){event.preventDefault();event.stopPropagation()}}
 function setPhase(phase){if(!running||state!=='waiting'||!awaitingReply)return false;const phases={vision:t('Смотрю изображение…','Looking at the image…'),thinking:t('Думаю…','Thinking…'),writing:t('Формирую ответ…','Preparing a reply…')};if(!Object.hasOwn(phases,phase))return false;root.dataset.phase=phase;status.textContent=phases[phase];return true}
 function setBusy(value){busy=!!value;if(!running){render();return}if(busy&&['listening','recording'].includes(state)){pauseCapture(false);say('waiting',t('Агент занят…','Agent is busy…'))}else if(!busy&&state==='waiting'&&!awaitingReply){resumeListening()}else render()}
 // An explicitly started call remains active while the user switches tabs or apps.
 // Timers and media capture may be throttled by the browser/operating system.
 function blur(){if(running){if(raf)queueSample();render()}}
 function regainFocus(){if(running){if(raf)queueSample();render()}}
 function visibility(){if(running){if(raf)queueSample();render()}}
 function pagehide(){stop({silent:true})}
 function dispose(){if(disposed)return;++avatarSerial;window.removeEventListener('studio:persona-change',personaAvatarChange);stopCue();stop({silent:true});disposed=true;window.removeEventListener('blur',blur);window.removeEventListener('focus',regainFocus);window.removeEventListener('pagehide',pagehide);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',interruptKey,true);video.removeEventListener('loadedmetadata',render);root.remove()}
 window.addEventListener('studio:persona-change',personaAvatarChange);updateAvatar(true);window.addEventListener('blur',blur);window.addEventListener('focus',regainFocus);window.addEventListener('pagehide',pagehide);document.addEventListener('visibilitychange',visibility);document.addEventListener('keydown',interruptKey,true);video.addEventListener('loadedmetadata',render);render();
 return {start,stop,dispose,setBusy,setPhase,playReply,interruptReply,active,readyForReply:()=>foreground(),moveTo:host=>{if(host&&root.parentElement!==host)host.append(root)},element:root,openCamera:()=>openVideo('camera'),openScreen:stream=>openVideo('screen',stream),toggleMute};
}
window.StudioAgentCall=Object.freeze({mount,isFarewell,visualRequestKind});
})();