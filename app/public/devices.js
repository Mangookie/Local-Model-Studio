/* Device access UI: server-generated keys are displayed only in the creation result. */
(()=>{
'use strict';
const kinds={desktop:'Настольный ПК',laptop:'Ноутбук',phone:'Телефон',tablet:'Планшет',other:'Другое устройство','browser-companion':'Браузерный / настольный компаньон'};
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node};
const button=(text,cls='ghost')=>{const b=el('button',text,cls);b.type='button';return b};
const iconPaths={desktop:'M3 4h18v12H3z M9 20h6 M12 16v4',laptop:'M4 5h16v12H4z M2 20h20l-2-3H4z',phone:'M7 2h10v20H7z M10 18h4',tablet:'M4 3h16v18H4z M10 18h4',other:'M4 4h16v16H4z M8 8h8v8H8z'};
function symbol(kind){const img=document.createElementNS('http://www.w3.org/2000/svg','svg');img.setAttribute('viewBox','0 0 24 24');img.setAttribute('aria-hidden','true');img.setAttribute('fill','none');img.setAttribute('stroke','currentColor');img.setAttribute('stroke-width','1.65');img.setAttribute('stroke-linecap','round');img.setAttribute('stroke-linejoin','round');const p=document.createElementNS(img.namespaceURI,'path');p.setAttribute('d',iconPaths[kind]||iconPaths.other);img.append(p);return img}
const fmt=n=>n===null||typeof n!=='number'?'Ещё не подключалось':new Date(n).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'});
function field(label,control){const wrap=el('label',undefined,'sd-field');wrap.append(el('span',label),control);return wrap}
function typePicker(value='laptop'){const select=el('select');for(const [id,title] of Object.entries(kinds)){const opt=el('option',title);opt.value=id;select.append(opt)}select.value=value;return select}
function nameInput(value=''){const input=el('input');input.type='text';input.required=true;input.maxLength=60;input.autocomplete='off';input.placeholder=(globalThis.StudioI18n?.t('Например, мой ноутбук')??'Например, мой ноутбук');input.value=value;return input}
function makeForm(name='',kind='laptop',action='Создать ключ'){
 const form=el('form',undefined,'sd-form'),nameBox=nameInput(name),type=typePicker(kind),submit=el('button',action);submit.type='submit';form.append(field((globalThis.StudioI18n?.t('Название устройства')??'Название устройства'),nameBox),field((globalThis.StudioI18n?.t('Тип')??'Тип'),type),submit);return {form,nameBox,type,submit}
}
function deviceCard(device){
 const row=el('article',undefined,'sd-device'),image=el('div',undefined,'sd-icon');image.append(symbol(device.kind));const info=el('div',undefined,'sd-info');info.append(el('strong',device.name),el('span',kinds[device.kind]||kinds.other,'sd-muted'),el('small','Последнее обращение: '+fmt(device.lastSeenAt),'sd-muted'));const status=el('span',device.active?'Подключалось':'Ожидает входа','sd-status');status.dataset.active=String(device.active);row.append(image,info,status);return row
}
// Non-extractable AES key and authenticated ciphertext stay in IndexedDB.
// This protects casual storage inspection, not compromised same-origin code.
const companionVault={
 available:()=>isSecureContext&&!!globalThis.crypto?.subtle&&!!globalThis.indexedDB,
 async db(){if(!this.available())throw Error('Storage unavailable');return new Promise((resolve,reject)=>{const r=indexedDB.open('studio-companion-vault-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('secrets');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Storage blocked'))})},
 async op(mode,operation){const db=await this.db();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('secrets',mode),r=operation(tx.objectStore('secrets'));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Storage aborted'))})}finally{db.close()}},
 async put(id,raw){if(!/^[a-f0-9]{64}$/.test(raw))throw Error('Invalid key');const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),additionalData=new TextEncoder().encode(id),plain=new TextEncoder().encode(raw);try{const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,plain);await this.op('readwrite',s=>s.put({key,iv,ciphertext},id))}finally{plain.fill(0)}},
 async has(id){try{const r=await this.op('readonly',s=>s.get(id));return !!r?.key&&!r.key.extractable&&r.key.algorithm.name==='AES-GCM'&&r.iv?.length===12&&r.ciphertext?.byteLength===80}catch{return false}},
 async get(id){const r=await this.op('readonly',s=>s.get(id));if(!r?.key||r.key.extractable)throw Error('Key not stored');const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:new TextEncoder().encode(id)},r.key,r.ciphertext));try{const key=new TextDecoder().decode(plain);if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid key');return key}finally{plain.fill(0)}},
 async remove(id){if(id)await this.op('readwrite',s=>s.delete(id))}
};
const tr=(ru,en)=>document.documentElement.lang==='ru'?ru:en;
function ownCompanionCard({api,toast,confirmAction}){
 const card=el('section',undefined,'sd-card sd-own-companion'),title=el('h3',tr('Ключ компаньона на этом устройстве','Companion key on this device')),status=el('p',tr('Проверяем ключ…','Checking key…'),'sd-muted'),controls=el('div',undefined,'sd-actions'),notice=el('p',tr('Только для расширения Chrome и настольного компаньона. Не даёт доступа к файлам, рабочему пространству или управлению ПК. Общий диалог включается отдельно. Ключ хранится зашифрованным только в этом браузере.','For Chrome and the desktop companion only. No workspace, files or PC control access. Shared dialog is separately enabled. Encrypted in this browser only.'),'sd-notice');status.setAttribute('role','status');card.append(title,notice,status,controls);
 let state=null,hasLocal=false,busy=false,epoch=0;
 const err=e=>e?.status===429?tr('Слишком много попыток. Подождите минуту.','Too many requests. Wait a minute.'):e?.status===409?tr('Ключ уже изменился или достигнут лимит. Обновите список устройств.','Key changed or the device limit was reached. Refresh Devices.'):e?.status===403?tr('Войдите в Studio на этом устройстве.','Sign in to Studio on this device.'):tr('Не удалось выполнить действие. Проверьте соединение и хранилище браузера.','Could not complete the action. Check connection and browser storage.');
 const active=()=>card.isConnected;
 function draw(){if(!active())return;controls.replaceChildren();if(!companionVault.available()){status.textContent=tr('Нужен безопасный HTTPS-адрес Studio и доступ к хранилищу браузера.','Use Studio over HTTPS and enable browser storage.');return}
 if(!state?.device){status.textContent=tr('На этом браузере отдельного ключа пока нет.','This browser does not have a companion key yet.');const create=button(tr('Создать ключ расширения','Create extension key'));create.dataset.action='create';create.disabled=busy;create.onclick=()=>void issue(false);controls.append(create);return}
 status.textContent=hasLocal?tr('Ключ активен · доступен только в этом браузере','Key active · available only in this browser'):tr('Ключ активен, но локальная копия отсутствует. Создайте новый: старый перестанет работать.','Key active, but its local copy is missing. Rotate it to disable the old key.');
 if(hasLocal){const copy=button(tr('Копировать ключ','Copy key')),show=button(tr('Показать ключ','Show key'));copy.dataset.action='copy';show.dataset.action='show';copy.disabled=show.disabled=busy;copy.onclick=async()=>{if(busy)return;let raw='';try{raw=await companionVault.get(state.device.id);if(!active())return;await navigator.clipboard.writeText(raw);toast(tr('Ключ расширения скопирован.','Extension key copied.'))}catch{toast(tr('Не удалось скопировать. Используйте кнопку «Показать ключ».','Copy failed. Use Show key.'),true)}finally{raw=''}};show.onclick=()=>void reveal();controls.append(copy,show)}
 const rotate=button(tr('Заменить ключ','Rotate key')),revoke=button(tr('Отозвать','Revoke'),'danger');rotate.dataset.action='rotate';revoke.dataset.action='revoke';rotate.disabled=revoke.disabled=busy;rotate.onclick=async()=>{if(await confirmAction(tr('Заменить ключ компаньона?','Rotate companion key?'),tr('Только текущий ключ этого браузера перестанет работать. В расширении потребуется вставить новый.','Only the current key of this browser will stop working. Paste the new key into the extension.')))void issue(true)};revoke.onclick=async()=>{if(await confirmAction(tr('Отозвать ключ компаньона?','Revoke companion key?'),tr('Расширение на этом устройстве отключится. Другие устройства не изменятся.','This device extension will disconnect. Other devices are unaffected.')))void remove()};const share=button(state.device.sharedAgent?tr('Отключить общий диалог','Disable shared agent'):tr('Разрешить общий диалог','Allow shared agent'));share.dataset.action='shared-agent';share.disabled=busy;share.onclick=()=>void changeShared(!state.device.sharedAgent);controls.append(share,rotate,revoke);status.textContent+=' · '+(state.device.sharedAgent?tr('Общий диалог включён','Shared agent enabled'):tr('Общий диалог отключён','Shared agent disabled'))
 }
 async function load(){const stamp=++epoch;try{const next=await api('/device-companion-key');const local=next.device?await companionVault.has(next.device.id):false;if(stamp!==epoch||!active())return;state=next;hasLocal=local;draw()}catch(e){if(stamp===epoch&&active()){status.textContent=err(e);controls.replaceChildren();const retry=button(tr('Повторить','Retry'));retry.onclick=()=>void load();controls.append(retry)}}}
 async function changeShared(enable){if(busy||!active())return;if(enable&&!await confirmAction(tr('Разрешить общий диалог?','Allow shared agent?'),tr('Этот ключ сможет читать активный диалог агента, менять его настройки и вести звонки только этого устройства. Файлы, управление ПК и звонки других устройств недоступны. Доступ можно отозвать без смены ключа.','This key can read the active agent dialog, change its settings and use calls on this device only. Files, PC control and other device calls stay unavailable. You can revoke access without rotating the key.')))return;busy=true;draw();try{await api('/device-companion-key',{method:'PATCH',body:JSON.stringify({sharedAgent:enable})});if(active())toast(enable?tr('Общий диалог разрешён.','Shared agent enabled.'):tr('Общий диалог отключён.','Shared agent disabled.'))}catch(e){if(active())toast(err(e),true)}finally{busy=false;if(active())await load()}}
 async function issue(rotate){if(busy||!active())return;busy=true;draw();const old=state?.device?.id;let result,raw='';try{const db=await companionVault.db();db.close();const sharedAgent=rotate?state?.device?.sharedAgent===true:await confirmAction(tr('Сразу разрешить общий диалог?','Enable shared agent now?'),tr('Это разрешит расширению читать активный диалог агента и использовать звонки этого устройства. Выбор «Нет» создаст обычный отдельный ключ.','This permits the extension to read the active agent dialog and use calls on this device. Choosing No creates a limited key.'));result=await api('/device-companion-key',{method:'POST',body:JSON.stringify({rotate,sharedAgent})});raw=result.key;delete result.key;await companionVault.put(result.device.id,raw);if(old&&old!==result.device.id)await companionVault.remove(old).catch(()=>{});if(active())toast(tr('Ключ создан и сохранён в этом браузере.','Key created and saved in this browser.'))}catch(e){if(active())toast(err(e),true)}finally{raw='';busy=false;if(active())await load()}}
 async function remove(){if(busy||!active())return;busy=true;draw();const old=state?.device?.id;try{await api('/device-companion-key',{method:'DELETE'});await companionVault.remove(old).catch(()=>{});if(active())toast(tr('Ключ компаньона отозван.','Companion key revoked.'))}catch(e){if(active())toast(err(e),true)}finally{busy=false;if(active())await load()}}
 async function reveal(){if(busy||!active()||!state?.device)return;let raw='';try{raw=await companionVault.get(state.device.id);if(!active()||document.hidden)return;const dialog=el('dialog',undefined,'secret-vault-dialog own-companion-reveal'),heading=el('h2',tr('Ключ расширения','Extension key')),input=el('input');input.type='text';input.readOnly=true;input.autocomplete='off';input.spellcheck=false;input.value=raw;input.setAttribute('aria-label',heading.textContent);const actions=el('div',undefined,'sd-actions'),copy=button(tr('Копировать','Copy')),close=button(tr('Закрыть','Close'));actions.append(copy,close);dialog.append(heading,el('p',tr('Не публикуйте ключ. Он скрывается через 15 секунд.','Do not share this key. It is hidden after 15 seconds.'),'sd-muted'),input,actions);let timer;const cleanup=()=>{clearTimeout(timer);raw='';input.value='';document.removeEventListener('visibilitychange',hide);window.StudioModalMotion.remove(dialog)};const hide=()=>{if(document.hidden)dialog.close()};copy.onclick=async()=>{try{await navigator.clipboard.writeText(raw);toast(tr('Ключ расширения скопирован.','Extension key copied.'));dialog.close()}catch{input.focus();input.select()}};close.onclick=()=>dialog.close();dialog.addEventListener('close',cleanup,{once:true});document.addEventListener('visibilitychange',hide);document.body.append(dialog);dialog.showModal();timer=setTimeout(()=>dialog.close(),15000)}catch{raw='';toast(tr('Ключ недоступен. Замените его в этом браузере.','Key unavailable. Rotate it in this browser.'),true)}}
 return {card,load};
}

function render(workspace,{api,toast,confirmAction,go,openSecretPanel}){
 const root=el('section',undefined,'sd-root'),hero=el('div',undefined,'sd-hero'),intro=el('div');intro.append(el('span',(globalThis.StudioI18n?.t('ДОСТУП / МОИ УСТРОЙСТВА')??'ДОСТУП / МОИ УСТРОЙСТВА'),'section-kicker'),el('h2',(globalThis.StudioI18n?.t('Studio на всех твоих устройствах')??'Studio на всех твоих устройствах')),el('p','Подключай свои компьютеры и телефоны с отдельными ключами. Вычисления остаются на сервере, а рабочее пространство доступно через Studio.','sd-muted'));const refresh=button((globalThis.StudioI18n?.t('Обновить')??'Обновить'),'ghost sd-refresh');hero.append(intro,refresh);root.append(hero);
 const grid=el('div',undefined,'sd-grid'),list=el('section',undefined,'sd-card'),setup=el('section',undefined,'sd-card');list.append(el('h3',(globalThis.StudioI18n?.t('Устройства')??'Устройства')));setup.append(el('h3',(globalThis.StudioI18n?.t('Как подключиться')??'Как подключиться')),el('p','1. Создай отдельный ключ на серверном компьютере.','sd-muted'),el('p','2. На другом устройстве открой тот же приватный HTTPS-адрес Studio через настроенную сеть.','sd-muted'),el('p','3. Вставь ключ устройства в обычную форму входа.','sd-muted'));
 if(location.protocol==='https:'){const addr=el('code',location.origin,'sd-address');setup.append(el('span',(globalThis.StudioI18n?.t('Текущий адрес')??'Текущий адрес'),'sd-muted'),addr);const copyAddress=button((globalThis.StudioI18n?.t('Скопировать адрес')??'Скопировать адрес'));copyAddress.onclick=async()=>{try{await navigator.clipboard.writeText(location.origin);toast((globalThis.StudioI18n?.t('Адрес скопирован')??'Адрес скопирован'))}catch{toast('Выдели и скопируй адрес вручную.',true)}};setup.append(copyAddress)}
 else{setup.append(el('p','Локальный адрес 127.0.0.1 доступен только на серверном компьютере. Для других устройств сначала отдельно настрой приватный HTTPS (например, через Tailscale). Studio не открывает сетевые порты автоматически.','sd-notice'))}
 setup.append(el('p','Для расширения Chrome или настольного персонажа создайте тип «Браузерный / настольный компаньон»: этот ключ разрешает только отдельный диалог, явно переданное вложение и согласованные события планировщика. Он не даёт доступ к общим файлам, истории и настройкам.','sd-notice'));
 setup.append(el('p','Ключ обычного устройства предоставляет доступ на чтение и изменение общего рабочего пространства, файлов и истории. Он не даёт доступ к управлению ключами, раскрытию секретов или системному управлению компьютером. Отзывай ключ на потерянных и чужих устройствах.','sd-notice'));
 const keySettings=el('section',undefined,'sd-card sd-key-settings'),keyOptions=el('div',undefined,'sd-key-options');keySettings.append(el('h3',(globalThis.StudioI18n?.t('Ключи и настройка')??'Ключи и настройка')),el('p','Три типа ключей, каждый используется только для своей задачи.','sd-muted'));
 const ownerKey=el('article',undefined,'sd-key-option');ownerKey.append(el('strong',(globalThis.StudioI18n?.t('Основной ключ Studio')??'Основной ключ Studio')),el('p','Создаётся автоматически при первом запуске сервера. Для первого входа на серверном компьютере скопируй ключ через локальный лаунчер. Не передавай этот ключ другим устройствам.','sd-muted'));
 if(typeof openSecretPanel==='function'){const vault=button((globalThis.StudioI18n?.t('Секретные данные')??'Секретные данные'),'ghost sd-secret-button');vault.id='secret-panel-button';vault.onclick=openSecretPanel;ownerKey.append(vault)}
 const deviceKey=el('article',undefined,'sd-key-option');deviceKey.append(el('strong',(globalThis.StudioI18n?.t('Ключи устройств')??'Ключи устройств')),el('p','Создавай отдельный ключ для каждого своего устройства в этом разделе. Секрет показывается только один раз; его можно отозвать, а на сервере хранится только хеш.','sd-muted'));
 const onlineKey=el('article',undefined,'sd-key-option'),onlineButton=button((globalThis.StudioI18n?.t('Добавить ключ провайдера')??'Добавить ключ провайдера'));onlineKey.append(el('strong',(globalThis.StudioI18n?.t('Ключи API онлайн-моделей')??'Ключи API онлайн-моделей')),el('p','Выбери провайдера в разделе «Онлайн AI», введи ключ API и нажми «Подключить ключ». Ключ хранится только в памяти сервера до двух часов, а не в файлах или браузере.','sd-muted'),onlineButton);onlineButton.onclick=()=>go('online');
 keyOptions.append(ownerKey,deviceKey,onlineKey);keySettings.append(keyOptions);grid.append(list,setup);const ownCompanion=ownCompanionCard({api,toast,confirmAction});root.append(keySettings,ownCompanion.card,grid);workspace.append(root);void ownCompanion.load();
 let generation=0,active=false;
 const visible=()=>root.isConnected;
 const failure=(e)=>{if(visible())toast(e.message||'Не удалось выполнить действие.',true)};
 async function load({keepResult=null}={}){
  const requestId=++generation;refresh.disabled=true;list.setAttribute('aria-busy','true');
  if(!keepResult)list.replaceChildren(el('h3',(globalThis.StudioI18n?.t('Устройства')??'Устройства')),el('p',(globalThis.StudioI18n?.t('Загружаем список…')??'Загружаем список…'),'sd-muted'));
  try{
   const state=await api('/devices');if(!visible()||requestId!==generation)return;
   draw(state,keepResult);
  }catch(e){if(!visible()||requestId!==generation)return;list.replaceChildren(el('h3',(globalThis.StudioI18n?.t('Устройства')??'Устройства')),el('p',e.message||'Список недоступен.','sd-notice'));if(keepResult)list.append(keepResult)}
  finally{if(visible()&&requestId===generation){refresh.disabled=false;list.removeAttribute('aria-busy')}}
 }
 function keyResult(result){
  let key=result.key;result.key='';const box=el('div',undefined,'sd-key-result'),secret=el('input');secret.type='password';secret.readOnly=true;secret.autocomplete='off';secret.spellcheck=false;secret.value=key;secret.setAttribute('aria-label',(globalThis.StudioI18n?.t('Новый ключ устройства')??'Новый ключ устройства'));
  const controls=el('div',undefined,'sd-actions'),show=button((globalThis.StudioI18n?.t('Показать')??'Показать')),copy=button((globalThis.StudioI18n?.t('Скопировать')??'Скопировать')),close=button((globalThis.StudioI18n?.t('Готово')??'Готово'));controls.append(show,copy,close);
  show.onclick=()=>{secret.type=secret.type==='password'?'text':'password';show.textContent=secret.type==='password'?(globalThis.StudioI18n?.t('Показать')??'Показать'):(globalThis.StudioI18n?.t('Скрыть')??'Скрыть')};
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(key);toast('Ключ скопирован. Передавай его только своему устройству.')}catch{secret.type='text';show.textContent=(globalThis.StudioI18n?.t('Скрыть')??'Скрыть');secret.focus();secret.select();toast('Ключ выделен для ручного копирования.')}};
  close.onclick=()=>{key='';secret.value='';box.remove()};
  box.append(el('strong','Ключ для «'+result.device.name+'»'),el('p','Показывается только сейчас. Сохрани на своём устройстве. После закрытия восстановить ключ нельзя; при необходимости выпусти новый.','sd-muted'),secret,controls);
  return box
 }
 function lock(form,busy){for(const node of form.querySelectorAll('input,select,button'))node.disabled=busy;}
 function draw(state,result){
  list.replaceChildren(el('h3',state.role==='device'?'Это устройство':'Мои устройства'));
  if(result)list.append(result);
  if(state.role==='device'){
   if(state.device)list.append(deviceCard(state.device));list.append(el('p','Ты подключён с отдельным ключом. Чтобы переименовать устройство или отозвать ключ, открой Studio на серверном компьютере с основным ключом.','sd-muted'));return
  }
  if(state.role!=='owner'||!Array.isArray(state.devices)){list.append(el('p',(globalThis.StudioI18n?.t('Не удалось получить сведения об устройствах.')??'Не удалось получить сведения об устройствах.'),'sd-notice'));return}
  list.append(el('p',state.devices.length+' из '+state.limit+' дополнительных ключей. Основной ключ сервера остаётся отдельным.','sd-muted'));
  if(state.canManage){
   const f=makeForm();f.submit.disabled=state.devices.length>=state.limit;
   f.form.onsubmit=async event=>{
    event.preventDefault();if(active||!f.form.reportValidity())return;active=true;lock(f.form,true);
    try{const response=await api('/devices',{method:'POST',body:JSON.stringify({name:f.nameBox.value,kind:f.type.value})});
     if(!visible()){response.key='';return}const result=keyResult(response);await load({keepResult:result})
    }catch(e){failure(e)}finally{active=false;if(f.form.isConnected)lock(f.form,false)}
   };list.append(f.form)
  }else list.append(el('p','Управление ключами доступно только по локальному адресу на серверном компьютере с основным ключом.','sd-notice'));
  if(!state.devices.length)list.append(el('p',(globalThis.StudioI18n?.t('Пока нет дополнительных устройств.')??'Пока нет дополнительных устройств.'),'sd-empty'));
  const rows=el('div',undefined,'sd-device-list');
  for(const device of state.devices){
   const container=el('div',undefined,'sd-device-wrap'),row=deviceCard(device);container.append(row);
   if(state.canManage){
    const actions=el('div',undefined,'sd-actions'),edit=button((globalThis.StudioI18n?.t('Изменить')??'Изменить')),revoke=button((globalThis.StudioI18n?.t('Отозвать')??'Отозвать'),'danger');actions.append(edit,revoke);container.append(actions);
    edit.onclick=()=>{if(active||container.querySelector('form'))return;const f=makeForm(device.name,device.kind,'Сохранить'),cancel=button((globalThis.StudioI18n?.t('Отмена')??'Отмена'));f.form.append(cancel);cancel.onclick=()=>{f.form.remove();edit.disabled=false};edit.disabled=true;container.append(f.form);f.nameBox.focus();
     f.form.onsubmit=async e=>{e.preventDefault();if(active||!f.form.reportValidity())return;active=true;lock(f.form,true);try{await api('/devices/'+device.id,{method:'PATCH',body:JSON.stringify({name:f.nameBox.value,kind:f.type.value})});if(visible()){toast((globalThis.StudioI18n?.t('Устройство обновлено')??'Устройство обновлено'));await load()}}catch(error){failure(error)}finally{active=false;if(f.form.isConnected)lock(f.form,false)}}
    };
    revoke.onclick=async()=>{if(active||!await confirmAction((globalThis.StudioI18n?.t('Отозвать ключ устройства?')??'Отозвать ключ устройства?'),'Устройство «'+device.name+'» потеряет доступ к Studio. Уже сохранённые файлы и история не удаляются.'))return;if(active||!visible())return;active=true;revoke.disabled=true;
     try{await api('/devices/'+device.id,{method:'DELETE'});if(visible()){toast((globalThis.StudioI18n?.t('Доступ отозван')??'Доступ отозван'));await load()}}catch(e){failure(e)}finally{active=false;if(revoke.isConnected)revoke.disabled=false}
    };
   }
   rows.append(container)
  }
  list.append(rows);
 }
 refresh.onclick=()=>{if(!active){void load();void ownCompanion.load()}};void load()
}
window.StudioDevices=Object.freeze({render});
})();
