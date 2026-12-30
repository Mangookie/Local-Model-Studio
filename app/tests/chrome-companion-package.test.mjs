import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildChromeCompanionPackage,CHROME_COMPANION_FILES} from '../chrome-companion-package.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
function readStoredZip(bytes){
 const eocd=bytes.length-22;assert.equal(bytes.readUInt32LE(eocd),0x06054b50);
 const count=bytes.readUInt16LE(eocd+10),directoryOffset=bytes.readUInt32LE(eocd+16);
 assert.equal(bytes.readUInt32LE(eocd+12)+directoryOffset,eocd);
 const entries=new Map();let at=directoryOffset;
 for(let i=0;i<count;i++){
  assert.equal(bytes.readUInt32LE(at),0x02014b50);assert.equal(bytes.readUInt16LE(at+10),0);
  const local=bytes.readUInt32LE(at+42),n=bytes.readUInt16LE(at+28),x=bytes.readUInt16LE(at+30),c=bytes.readUInt16LE(at+32);
  const name=bytes.subarray(at+46,at+46+n).toString('ascii'),size=bytes.readUInt32LE(at+24);
  assert.equal(bytes.readUInt32LE(local),0x04034b50);assert.equal(bytes.readUInt32LE(local+14),bytes.readUInt32LE(at+16));
  const localNameLen=bytes.readUInt16LE(local+26),localExtra=bytes.readUInt16LE(local+28),start=local+30+localNameLen+localExtra;
  assert.equal(bytes.subarray(local+30,local+30+localNameLen).toString('ascii'),name);
  assert.equal(bytes.readUInt32LE(local+18),size);assert.ok(start+size<=directoryOffset);assert.ok(!entries.has(name));
  entries.set(name,bytes.subarray(start,start+size));at+=46+n+x+c;
 }
 assert.equal(at,eocd);return entries;
}
test('Chrome package carries exactly the approved source files; archive entries match live source bytes',async()=>{
 const result=await buildChromeCompanionPackage(root),zip=readStoredZip(result.body);
 assert.deepEqual([...zip.keys()],CHROME_COMPANION_FILES);
 const manifest=JSON.parse(zip.get('manifest.json'));assert.equal(result.version,manifest.version);assert.deepEqual(manifest.permissions,['storage','scripting','activeTab','sidePanel','offscreen']);assert.deepEqual(manifest.optional_permissions,['desktopCapture']);assert.equal(manifest.chrome_url_overrides,undefined);assert.equal(result.name,'Local-Model-Studio-Chrome-'+manifest.version+'.zip');
 for(const [name,data] of zip){assert.deepEqual(data,await fs.readFile(path.join(root,'browser-extension',name)));if(!name.endsWith('.png'))assert.ok(!/\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9]{20,}|[a-f0-9]{64})\b/.test(data.toString('utf8')),'No obvious literal credentials in '+name)}
});
test('Chrome package ignores extra files and refuses symlink/hardlink/permission changes and missing source',async t=>{
 const base=await fs.realpath(os.tmpdir()),temp=await fs.mkdtemp(path.join(base,'studio-chrome-package-')),directory=path.join(temp,'browser-extension');
 t.after(async()=>{const real=await fs.realpath(temp);assert.equal(path.dirname(real),base);assert.match(path.basename(real),/^studio-chrome-package-/);await fs.rm(real,{recursive:true,force:true})});
 await fs.mkdir(path.join(directory,'icons'),{recursive:true});
 for(const name of CHROME_COMPANION_FILES)await fs.copyFile(path.join(root,'browser-extension',name),path.join(directory,name));
 await fs.writeFile(path.join(directory,'config-secret.txt'),'synthetic secret never packaged');
 await fs.mkdir(path.join(temp,'data'));await fs.writeFile(path.join(temp,'data','access-token.txt'),'synthetic owner secret never packaged');
 const zip=readStoredZip((await buildChromeCompanionPackage(temp)).body);assert.deepEqual([...zip.keys()],CHROME_COMPANION_FILES);
 assert.ok(!Buffer.concat([...zip.values()]).includes(Buffer.from('synthetic secret never packaged')));
 const manifestFile=path.join(directory,'manifest.json'),original=await fs.readFile(manifestFile),m=JSON.parse(original);
 await fs.writeFile(manifestFile,JSON.stringify({...m,permissions:[...m.permissions,'cookies']}));await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
 await fs.writeFile(manifestFile,JSON.stringify({...m,permissions:[...m.permissions,'desktopCapture']}));await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
 await fs.writeFile(manifestFile,JSON.stringify({...m,optional_permissions:[...m.optional_permissions,'cookies']}));await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
 await fs.writeFile(manifestFile,JSON.stringify({...m,key:'synthetic private key'}));await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
 await fs.writeFile(manifestFile,original);
 const extra=path.join(directory,'secret-file'),target=path.join(directory,'content.js');await fs.writeFile(extra,'synthetic hardlink payload');
 await fs.unlink(target);await fs.link(extra,target);await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
 await fs.unlink(target);await assert.rejects(buildChromeCompanionPackage(temp),{status:404});
});
