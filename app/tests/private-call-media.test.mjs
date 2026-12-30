import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {sweepPrivateCallMedia} from '../private-call-media.mjs';
test('private call media janitor deletes only expired exact names, keeps active/recent/unrelated/linked files',async t=>{
 const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'studio-private-call-media-'));
 t.after(async()=>{const r=await fs.realpath(root);assert.equal(path.dirname(r),base);assert.match(path.basename(r),/^studio-private-call-media-/);await fs.rm(r,{recursive:true,force:true})});
 const now=Date.now(),old=new Date(now-20*60*1000),id=crypto.randomUUID(),active=crypto.randomUUID(),recent=crypto.randomUUID(),linked=crypto.randomUUID();
 const names=[id+'.wav',id+'.txt',id+'-input.webm',active+'.wav',active+'-input.ogg',recent+'.wav','unrelated.wav','archive.enc','.voice-clone-'+crypto.randomBytes(16).toString('hex')+'.tmp',linked+'.wav'];
 for(const n of names){const f=path.join(root,n);await fs.writeFile(f,'synthetic');if(!n.startsWith(recent))await fs.utimes(f,old,old)}
 await fs.link(path.join(root,linked+'.wav'),path.join(root,'unrelated-link'));
 const result=await sweepPrivateCallMedia({directory:root,now:()=>now,isInUse:n=>n.startsWith(active)});assert.equal(result.removed,4);
 const left=await fs.readdir(root);for(const n of names.slice(0,3))assert.ok(!left.includes(n));for(const n of [active+'.wav',active+'-input.ogg',recent+'.wav','unrelated.wav','archive.enc',linked+'.wav','unrelated-link'])assert.ok(left.includes(n));
 assert.equal((await sweepPrivateCallMedia({directory:root,now:()=>now,isInUse:()=>true})).removed,0);
});
