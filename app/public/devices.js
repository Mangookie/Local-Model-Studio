/* Device access UI: server-generated keys are displayed only in the creation result. */
(()=>{
'use strict';
const kinds={desktop:'Настольный ПК',laptop:'Ноутбук',phone:'Телефон',tablet:'Планшет',other:'Другое устройство'};
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node};
const button=(text,cls='ghost')=>{const b=el('button',text,cls);b.type='button';return b};
const iconPaths={desktop:'M3 4h18v12H3z M9 20h6 M12 16v4',laptop:'M4 5h16v12H4z M2 20h20l-2-3H4z',phone:'M7 2h10v20H7z M10 18h4',tablet:'M4 3h16v18H4z M10 18h4',other:'M4 4h16v16H4z M8 8h8v8H8z'};
function symbol(kind){const img=document.createElementNS('http://www.w3.org/2000/svg','svg');img.setAttribute('viewBox','0 0 24 24');img.setAttribute('aria-hidden','true');img.setAttribute('fill','none');img.setAttribute('stroke','currentColor');img.setAttribute('stroke-width','1.65');img.setAttribute('stroke-linecap','round');img.setAttribute('stroke-linejoin','round');const p=document.createElementNS(img.namespaceURI,'path');p.setAttribute('d',iconPaths[kind]||iconPaths.other);img.append(p);return img}
const fmt=n=>n===null||typeof n!=='number'?'Ещё не подключалось':new Date(n).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'});
function field(label,control){const wrap=el('label',undefined,'sd-field');wrap.append(el('span',label),control);return wrap}
function typePicker(value='laptop'){const select=el('select');for(const [id,title] of Object.entries(kinds)){const opt=el('option',title);opt.value=id;select.append(opt)}select.value=value;return select}
function nameInput(value=''){const input=el('input');input.type='text';input.required=true;input.maxLength=60;input.autocomplete='off';input.placeholder='Например, мой ноутбук';input.value=value;return input}
function makeForm(name='',kind='laptop',action='Создать ключ'){
 const form=el('form',undefined,'sd-form'),nameBox=nameInput(name),type=typePicker(kind),submit=el('button',action);submit.type='submit';form.append(field('Название устройства',nameBox),field('Тип',type),submit);return {form,nameBox,type,submit}
}
function deviceCard(device){
 const row=el('article',undefined,'sd-device'),image=el('div',undefined,'sd-icon');image.append(symbol(device.kind));const info=el('div',undefined,'sd-info');info.append(el('strong',device.name),el('span',kinds[device.kind]||kinds.other,'sd-muted'),el('small','Последнее обращение: '+fmt(device.lastSeenAt),'sd-muted'));const status=el('span',device.active?'Подключалось':'Ожидает входа','sd-status');status.dataset.active=String(device.active);row.append(image,info,status);return row
}
function render(workspace,{api,toast,confirmAction,go,openSecretPanel}){
 const root=el('section',undefined,'sd-root'),hero=el('div',undefined,'sd-hero'),intro=el('div');intro.append(el('span','ДОСТУП / МОИ УСТРОЙСТВА','section-kicker'),el('h2','Studio на всех твоих устройствах'),el('p','Подключай свои компьютеры и телефоны с отдельными ключами. Вычисления остаются на сервере, а рабочее пространство доступно через Studio.','sd-muted'));const refresh=button('Обновить','ghost sd-refresh');hero.append(intro,refresh);root.append(hero);
 const grid=el('div',undefined,'sd-grid'),list=el('section',undefined,'sd-card'),setup=el('section',undefined,'sd-card');list.append(el('h3','Устройства'));setup.append(el('h3','Как подключиться'),el('p','1. Создай отдельный ключ на серверном компьютере.','sd-muted'),el('p','2. На другом устройстве открой тот же приватный HTTPS-адрес Studio через настроенную сеть.','sd-muted'),el('p','3. Вставь ключ устройства в обычную форму входа.','sd-muted'));
 if(location.protocol==='https:'){const addr=el('code',location.origin,'sd-address');setup.append(el('span','Текущий адрес','sd-muted'),addr);const copyAddress=button('Скопировать адрес');copyAddress.onclick=async()=>{try{await navigator.clipboard.writeText(location.origin);toast('Адрес скопирован')}catch{toast('Выдели и скопируй адрес вручную.',true)}};setup.append(copyAddress)}
 else{setup.append(el('p','Локальный адрес 127.0.0.1 доступен только на серверном компьютере. Для других устройств сначала отдельно настрой приватный HTTPS (например, через Tailscale). Studio не открывает сетевые порты автоматически.','sd-notice'))}
 setup.append(el('p','Ключ устройства предоставляет доступ на чтение и изменение общего рабочего пространства, файлов и истории. Он не даёт доступ к управлению ключами, раскрытию секретов или системному управлению компьютером. Отзывай ключ на потерянных и чужих устройствах.','sd-notice'));
 const keySettings=el('section',undefined,'sd-card sd-key-settings'),keyOptions=el('div',undefined,'sd-key-options');keySettings.append(el('h3','Ключи и настройка'),el('p','Три типа ключей, каждый используется только для своей задачи.','sd-muted'));
 const ownerKey=el('article',undefined,'sd-key-option');ownerKey.append(el('strong','Основной ключ Studio'),el('p','Создаётся автоматически при первом запуске сервера. Для первого входа на серверном компьютере скопируй ключ через локальный лаунчер. Не передавай этот ключ другим устройствам.','sd-muted'));
 if(typeof openSecretPanel==='function'){const vault=button('Секретные данные','ghost sd-secret-button');vault.id='secret-panel-button';vault.onclick=openSecretPanel;ownerKey.append(vault)}
 const deviceKey=el('article',undefined,'sd-key-option');deviceKey.append(el('strong','Ключи устройств'),el('p','Создавай отдельный ключ для каждого своего устройства в этом разделе. Секрет показывается только один раз; его можно отозвать, а на сервере хранится только хеш.','sd-muted'));
 const onlineKey=el('article',undefined,'sd-key-option'),onlineButton=button('Добавить ключ провайдера');onlineKey.append(el('strong','Ключи API онлайн-моделей'),el('p','Выбери провайдера в разделе «Онлайн AI», введи ключ API и нажми «Подключить ключ». Ключ хранится только в памяти сервера до двух часов, а не в файлах или браузере.','sd-muted'),onlineButton);onlineButton.onclick=()=>go('online');
 keyOptions.append(ownerKey,deviceKey,onlineKey);keySettings.append(keyOptions);grid.append(list,setup);root.append(keySettings,grid);workspace.append(root);
 let generation=0,active=false;
 const visible=()=>root.isConnected;
 const failure=(e)=>{if(visible())toast(e.message||'Не удалось выполнить действие.',true)};
 async function load({keepResult=null}={}){
  const requestId=++generation;refresh.disabled=true;list.setAttribute('aria-busy','true');
  if(!keepResult)list.replaceChildren(el('h3','Устройства'),el('p','Загружаем список…','sd-muted'));
  try{
   const state=await api('/devices');if(!visible()||requestId!==generation)return;
   draw(state,keepResult);
  }catch(e){if(!visible()||requestId!==generation)return;list.replaceChildren(el('h3','Устройства'),el('p',e.message||'Список недоступен.','sd-notice'));if(keepResult)list.append(keepResult)}
  finally{if(visible()&&requestId===generation){refresh.disabled=false;list.removeAttribute('aria-busy')}}
 }
 function keyResult(result){
  let key=result.key;result.key='';const box=el('div',undefined,'sd-key-result'),secret=el('input');secret.type='password';secret.readOnly=true;secret.autocomplete='off';secret.spellcheck=false;secret.value=key;secret.setAttribute('aria-label','Новый ключ устройства');
  const controls=el('div',undefined,'sd-actions'),show=button('Показать'),copy=button('Скопировать'),close=button('Готово');controls.append(show,copy,close);
  show.onclick=()=>{secret.type=secret.type==='password'?'text':'password';show.textContent=secret.type==='password'?'Показать':'Скрыть'};
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(key);toast('Ключ скопирован. Передавай его только своему устройству.')}catch{secret.type='text';show.textContent='Скрыть';secret.focus();secret.select();toast('Ключ выделен для ручного копирования.')}};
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
  if(state.role!=='owner'||!Array.isArray(state.devices)){list.append(el('p','Не удалось получить сведения об устройствах.','sd-notice'));return}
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
  if(!state.devices.length)list.append(el('p','Пока нет дополнительных устройств.','sd-empty'));
  const rows=el('div',undefined,'sd-device-list');
  for(const device of state.devices){
   const container=el('div',undefined,'sd-device-wrap'),row=deviceCard(device);container.append(row);
   if(state.canManage){
    const actions=el('div',undefined,'sd-actions'),edit=button('Изменить'),revoke=button('Отозвать','danger');actions.append(edit,revoke);container.append(actions);
    edit.onclick=()=>{if(active||container.querySelector('form'))return;const f=makeForm(device.name,device.kind,'Сохранить'),cancel=button('Отмена');f.form.append(cancel);cancel.onclick=()=>{f.form.remove();edit.disabled=false};edit.disabled=true;container.append(f.form);f.nameBox.focus();
     f.form.onsubmit=async e=>{e.preventDefault();if(active||!f.form.reportValidity())return;active=true;lock(f.form,true);try{await api('/devices/'+device.id,{method:'PATCH',body:JSON.stringify({name:f.nameBox.value,kind:f.type.value})});if(visible()){toast('Устройство обновлено');await load()}}catch(error){failure(error)}finally{active=false;if(f.form.isConnected)lock(f.form,false)}}
    };
    revoke.onclick=async()=>{if(active||!await confirmAction('Отозвать ключ устройства?','Устройство «'+device.name+'» потеряет доступ к Studio. Уже сохранённые файлы и история не удаляются.'))return;if(active||!visible())return;active=true;revoke.disabled=true;
     try{await api('/devices/'+device.id,{method:'DELETE'});if(visible()){toast('Доступ отозван');await load()}}catch(e){failure(e)}finally{active=false;if(revoke.isConnected)revoke.disabled=false}
    };
   }
   rows.append(container)
  }
  list.append(rows);
 }
 refresh.onclick=()=>{if(!active)void load()};void load()
}
window.StudioDevices=Object.freeze({render});
})();
