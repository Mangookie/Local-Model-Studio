import fs from 'node:fs/promises';
import path from 'node:path';
const WAV=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\.wav|\.txt|-input\.(?:wav|webm|ogg|mp4|m4a|mp3|aac|flac|mov))$/;
const TMP=/^\.voice-clone-[a-f0-9]{32}\.tmp$/;
const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
export async function sweepPrivateCallMedia({directory,now=Date.now,maxAge=15*60*1000,isInUse=()=>false,maxEntries=512}){
 const base=path.resolve(directory),st=await fs.lstat(base),real=await fs.realpath(base);
 if(!st.isDirectory()||st.isSymbolicLink()||!same(base,real))throw Error('Unsafe private media directory');
 let scanned=0,removed=0;const at=now();
 const d=await fs.opendir(base);
 try{for await(const item of d){if(++scanned>maxEntries)break;const name=item.name;if(!item.isFile()||item.isSymbolicLink()||!(WAV.test(name)||TMP.test(name))||isInUse(name))continue;
  const file=path.join(base,name),info=await fs.lstat(file).catch(()=>null);
  if(!info?.isFile()||info.isSymbolicLink()||info.nlink!==1||at-info.mtimeMs<maxAge||!same(file,await fs.realpath(file).catch(()=>'')))continue;
  const latest=await fs.lstat(file).catch(()=>null);if(!latest||latest.ino!==info.ino||latest.dev!==info.dev||latest.size!==info.size||latest.mtimeMs!==info.mtimeMs||latest.nlink!==1||isInUse(name))continue;
  await fs.unlink(file);removed++;
 }}finally{await d.close().catch(()=>{})}return {scanned:Math.min(scanned,maxEntries),removed};
}
