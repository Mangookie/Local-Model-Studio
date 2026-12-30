import crypto from 'node:crypto';

// Local-only random browser capability + authenticated principal. Never use a
// device name, IP, fingerprint or caller-supplied scope as the principal.
const TOKEN=/^[a-f0-9]{64}$/;
const hidden=()=>Object.assign(new Error('Звонок не найден.'),{status:404});
export function browserSession(req,principal,{required=false}={}){
 const token=req.headers['x-studio-browser-session'];
 if(token===undefined&&!required)return {scope:null,legacy:principal.type==='owner'};
 if(typeof token!=='string'||!TOKEN.test(token))throw Object.assign(new Error('Обновите страницу для защищённой сессии устройства.'),{status:400});
 const principalKey=principal.type==='owner'?'owner':principal.type+':'+String(principal.id||'');
 const scope=crypto.createHash('sha256').update('studio/browser-session/v1\0'+principalKey+'\0'+token).digest('hex');
 return {scope,legacy:principal.type==='owner'};
}
export function ownsCall(call,session,{legacyCompleted=false}={}){
 return !!call&&(call.deviceScope?!!session.scope&&call.deviceScope===session.scope:legacyCompleted&&session.legacy&&call.status==='ended');
}
export function requireOwnedCall(call,session,options){if(!ownsCall(call,session,options))throw hidden();return call}
export function visibleDialogMessage(message,session){
 return message?.kind!=='call-summary'||(message.callDeviceScope?!!session.scope&&message.callDeviceScope===session.scope:session.legacy);
}
export function scopedDialog(view,session){
 if(!view||!Array.isArray(view.messages))return view;
 const messages=view.messages.filter(m=>visibleDialogMessage(m,session)).map(({callDeviceScope,...m})=>m);
 return {...view,messages};
}
export function scopedMessageView(view,session){const out=scopedDialog(view,session);return out&&Array.isArray(out.messages)&&typeof out.count==='number'?{...out,count:out.messages.length}:out}
