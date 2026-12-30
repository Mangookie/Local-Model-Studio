/* Shared, pure contract. No credential or browser API in this module. */
export const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const KEY=/^[a-f0-9]{64}$/i;
const TEXT_MAX=4000,SNIPPET_MAX=2400; export const SCREENSHOT_MAX_BYTES=4*1024*1024,SCREENSHOT_MAX_BASE64=4*Math.ceil(SCREENSHOT_MAX_BYTES/3);
export function exactObject(v,keys){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k))}
export function endpointValue(value){try{if(typeof value!=='string'||value.length>500)return null;const u=new URL(value.trim());if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))return null;return u.origin}catch{return null}}
export function webOrigin(value){try{if(typeof value!=='string'||value.length>4096)return null;const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.origin:null}catch{return null}}
export function hostPattern(origin){const clean=webOrigin(origin);if(!clean||clean!==origin)return null;const u=new URL(clean);return u.protocol+'//'+u.hostname+'/*'}
export function cleanText(value,max=TEXT_MAX){return typeof value==='string'&&value.length<=max&&!value.includes('\0')?value.trim():null}
export function normalizeAttachment(value,{surface}={}){
 if(value===undefined||value===null)return null;
 if(!exactObject(value,['kind','text','origin','base64','mime']))throw Error('Invalid attachment');
 if(value.kind==='selection'||value.kind==='page-snippet'){
  if(surface!=='content'||value.base64!==undefined||value.mime!==undefined)throw Error('Page attachment is not allowed here');
  const text=cleanText(value.text,SNIPPET_MAX);let origin;
  if(value.origin!==undefined){origin=webOrigin(value.origin);if(!origin||origin!==value.origin)throw Error('Invalid source origin')}
  if(!text)throw Error('Empty page attachment');return {kind:value.kind,text,...(origin?{origin}:{})};
 }
 if(value.kind==='screenshot'){
  if(surface!=='popup'||value.text!==undefined||value.origin!==undefined||value.mime!=='image/jpeg'||typeof value.base64!=='string'||value.base64.length>SCREENSHOT_MAX_BASE64||value.base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value.base64)||!value.base64.startsWith('/9j/')||value.base64.length*3/4-(value.base64.endsWith('==')?2:value.base64.endsWith('=')?1:0)>SCREENSHOT_MAX_BYTES)throw Error('Invalid screenshot');
  return {kind:'screenshot',base64:value.base64,mime:'image/jpeg'};
 }
 throw Error('Unsupported attachment');
}
export function normalizeTurn(value,surface){
 if(!exactObject(value,['type','text','attachment','clientRequestId'])||value.type!=='send'||!UUID.test(String(value.clientRequestId||'')))throw Error('Invalid request');
 const text=cleanText(value.text);if(text===null)throw Error('Invalid message');const attachment=normalizeAttachment(value.attachment,{surface});if(!text&&!attachment)throw Error('Message is empty');
 return {clientRequestId:value.clientRequestId,text,...(attachment?{attachment}:{})};
}
export function cleanAvatar(value){return typeof value==='string'&&value.length<350000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:null}
export function safeStatus(data){const builtin=['orbit','lumen','crystal','spark','pixelCat','pixelFox','pixelBot','pixelSlime','pixelGhost'].includes(data?.profile?.builtin)?data.profile.builtin:'orbit';const size=Number.isFinite(data?.profile?.size)?Math.max(36,Math.min(96,data.profile.size)):54;return {ok:data?.ok===true,displayName:cleanText(data?.displayName,80)||'Studio',model:cleanText(data?.model,100)||'',avatar:cleanAvatar(data?.avatar),profile:{builtin,size},capabilities:{text:data?.capabilities?.text!==false,image:data?.capabilities?.image===true,sharedAgent:data?.capabilities?.sharedAgent===true}}}
export function safeJob(data){
 const v=data?.job||data;if(!UUID.test(String(v?.id||''))||!['queued','running','cancelling','done','error','cancelled'].includes(v.state))throw Error('Invalid Studio receipt');
 const result=v.state==='done'?{text:cleanText(v.result?.text,24000)||''}:undefined;
 return {id:v.id,state:v.state,...(result?{result}:{}),...(v.state==='error'?{error:cleanText(v.error,240)||'Studio could not complete the request.'}:{})};
}
export function senderSurface(sender,{runtimeId,popupUrl,optionsUrl,panelUrl,hostUrl,setupUrl}){
 if(sender?.id!==runtimeId||typeof sender.url!=='string'||sender.frameId!==undefined&&sender.frameId!==0)return null;
 if(sender.url===popupUrl)return {surface:'popup'};
 if(sender.url===optionsUrl)return {surface:'options'};if(sender.url===panelUrl)return {surface:'panel'};if(sender.url===panelUrl+'?mode=settings')return {surface:'settings'};if(hostUrl&&sender.url===hostUrl&&!sender.tab)return {surface:'call-host'};if(setupUrl&&['voice','camera','screen'].some(mode=>sender.url===setupUrl+'?mode='+mode))return {surface:'call-setup',mode:sender.url.split('=').at(-1)};
 if(!Number.isInteger(sender.tab?.id)||sender.tab.id<0||sender.frameId!==0)return null;
 const origin=webOrigin(sender.url);if(!origin)return null;if(sender.tab.url&&webOrigin(sender.tab.url)!==origin)return null;
 return {surface:'content',tabId:sender.tab.id,windowId:sender.tab.windowId,origin,documentId:typeof sender.documentId==='string'?sender.documentId.slice(0,120):''};
}
export function sameOwner(a,b){return a?.surface===b?.surface&&(a.surface!=='content'||a.tabId===b.tabId&&a.origin===b.origin&&a.documentId===b.documentId)}
