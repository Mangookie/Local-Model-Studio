// Build the unpacked Chrome companion from the explicit release allowlist.
// The authenticated guide never serves user-selected paths or the release directory.
import fs from 'node:fs/promises';
import path from 'node:path';

export const CHROME_COMPANION_FILES=Object.freeze([
 'manifest.json','background.mjs','content.js','options.html','options.mjs',
 'popup.html','popup.mjs','protocol.mjs','ui.css','privacy.html','credential-vault.mjs','sidepanel.html','sidepanel.mjs','sidepanel.css','speech-normalization.js','call-avatar.mjs','agent-call.js','agent-call.css','agent-dialog-media.js','agent-dialog-media.css',
 'call-host.html','call-host.mjs','permission-setup.html','permission-setup.mjs',
 'icons/icon-16.png','icons/icon-32.png','icons/icon-48.png','icons/icon-128.png'
]);
// Change this only after the actual public Chrome Web Store listing has been
// verified while signed out. A draft/review ID is not a public installation URL.
const STORE_PUBLICATION=Object.freeze({status:'not-published',url:null});
export function chromeStoreListing(publication=STORE_PUBLICATION){
 const status=['not-published','in-review','published'].includes(publication?.status)?publication.status:'not-published';
 if(status==='published'&&typeof publication.url==='string'){
  try{
   const url=new URL(publication.url);
   if(url.protocol==='https:'&&url.hostname==='chromewebstore.google.com'&&!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&/^\/detail\/(?:[A-Za-z0-9-]+\/)?[a-p]{32}\/?$/.test(url.pathname))return {status,url:url.href};
  }catch{}
 }
 return {status:status==='in-review'?'in-review':'not-published',url:null};
}
const MAX_FILE=512*1024,MAX_PACKAGE=2*1024*1024;
const unavailable=()=>Object.assign(new Error('Расширение Chrome недоступно. Проверьте установку Studio.'),{status:404});
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
async function plainDirectory(directory){
 const st=await fs.lstat(directory),actual=await fs.realpath(directory);
 if(!st.isDirectory()||st.isSymbolicLink()||!samePath(path.resolve(directory),actual))throw unavailable();
}
async function sourceFile(directory,name){
 const filename=path.join(directory,...name.split('/'));
 const first=await fs.lstat(filename),real=await fs.realpath(filename);
 if(!first.isFile()||first.isSymbolicLink()||first.nlink!==1||first.size>MAX_FILE||!samePath(filename,real))throw unavailable();
 const handle=await fs.open(filename,'r');
 try{
  const opened=await handle.stat();
  if(!opened.isFile()||stamp(first)!==stamp(opened))throw unavailable();
  const bytes=Buffer.alloc(opened.size);
  const {bytesRead}=await handle.read(bytes,0,bytes.length,0);
  const last=await fs.lstat(filename);
  if(bytesRead!==bytes.length||stamp(last)!==stamp(opened)||!samePath(filename,await fs.realpath(filename)))throw unavailable();
  return bytes;
 }finally{await handle.close()}
}
const exact=(actual,expected)=>Array.isArray(actual)&&actual.length===expected.length&&expected.every(item=>actual.includes(item));
function validateManifest(bytes){
 const m=JSON.parse(bytes.toString('utf8'));
 const fields=['manifest_version','name','version','description','permissions','optional_permissions','optional_host_permissions','background','action','options_ui','content_security_policy','icons','minimum_chrome_version','side_panel'];
 const icons={'16':'icons/icon-16.png','32':'icons/icon-32.png','48':'icons/icon-48.png','128':'icons/icon-128.png'};
 const iconPaths=x=>x&&Object.keys(x).length===4&&Object.entries(icons).every(([k,v])=>x[k]===v);
 if(!m||typeof m!=='object'||!exact(Object.keys(m),fields)||m.manifest_version!==3||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(m.version)||m.name!=='Local Model Studio Companion'||
  !exact(m.permissions,['storage','scripting','activeTab','sidePanel','offscreen'])||!exact(m.optional_permissions,['desktopCapture'])||!exact(m.optional_host_permissions,['https://*/*','http://*/*'])||
  !exact(Object.keys(m.background||{}),['service_worker','type'])||m.background.service_worker!=='background.mjs'||m.background.type!=='module'|| !exact(Object.keys(m.side_panel||{}),['default_path'])||m.side_panel.default_path!=='sidepanel.html'||
  !exact(Object.keys(m.options_ui||{}),['page','open_in_tab'])||m.options_ui.page!=='options.html'||m.options_ui.open_in_tab!==true||
  !exact(Object.keys(m.action||{}),['default_popup','default_title','default_icon'])||m.action.default_popup!=='popup.html'||!iconPaths(m.action.default_icon)||!iconPaths(m.icons)||
  !exact(Object.keys(m.content_security_policy||{}),['extension_pages'])||m.content_security_policy.extension_pages!=="script-src 'self'; object-src 'none'; base-uri 'none'")throw unavailable();
 return m.version;
}
// ZIP "store" method is portable and bounded at this tiny package size. A CRC
// covers every entry. The central directory mirrors the local records exactly.
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let b=0;b<8;b++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0});
function crc32(bytes){let c=0xffffffff;for(const byte of bytes)c=(c>>>8)^crcTable[(c^byte)&255];return (c^0xffffffff)>>>0}
function zipStore(entries){
 let offset=0;const local=[],central=[];
 for(const [name,data] of entries){
  const filename=Buffer.from(name,'ascii'),crc=crc32(data);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(filename.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);
  local.push(h,filename,data);central.push(c,filename);offset+=h.length+filename.length+data.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,directory,end]);
}
export async function buildChromeCompanionPackage(root){
 try{
  const directory=path.join(path.resolve(root),'browser-extension');
  await plainDirectory(directory);await plainDirectory(path.join(directory,'icons'));
  const entries=[];let total=0;
  for(const name of CHROME_COMPANION_FILES){
   const bytes=await sourceFile(directory,name);total+=bytes.length;if(total>MAX_PACKAGE)throw unavailable();
   entries.push([name,bytes]);
  }
  await plainDirectory(directory);await plainDirectory(path.join(directory,'icons'));
  const version=validateManifest(entries[0][1]),body=zipStore(entries);
  return {version,name:'Local-Model-Studio-Chrome-'+version+'.zip',body};
 }catch{throw unavailable()}
}
