// Process lifecycle and path bounds only. No actual model, audio device or local service.
import {createCallAsr} from '../call-asr.mjs';
import {EventEmitter} from 'node:events';
import {PassThrough,Writable} from 'node:stream';
import {setTimeout as wait} from 'node:timers/promises';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const parent=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(parent,'studio-call-asr-unit-'));
const input=path.join(dir,'sample.webm');await fs.writeFile(input,'synthetic');
let count=0,kills=0,free=8,hold=false,malformed=false;
const fake=()=>{
 const child=new EventEmitter();child.pid=100+ ++count;child.stdout=new PassThrough();child.stderr=new PassThrough();let alive=true;
 child.kill=()=>{if(!alive)return;alive=false;kills++;queueMicrotask(()=>child.emit('close',1));};
 child.stdin=new Writable({write(data,enc,done){const x=JSON.parse(data.toString());if(!hold)setTimeout(async()=>{if(!alive)return;await fs.writeFile(x.target,'Hello',{flag:'wx'});child.stdout.write(JSON.stringify({type:'result',id:malformed?'wrong':x.id,transcription:{language:'en',languageProbability:.99,requestedLanguage:x.language},decoder:'pyav',timings:{decodeMs:1,inferenceMs:2,totalMs:3}})+'\n')},10);done()}});
 queueMicrotask(()=>{if(alive)child.stdout.write(JSON.stringify({type:'ready',timings:{importMs:1,modelLoadMs:1}})+'\n')});return child;
};
const service=createCallAsr({root:path.resolve('.'),outputDir:dir,freeGiB:()=>free,spawnWorker:fake,ttlMs:100,pollMs:25,timeoutMs:1000});
let checks=0;function check(x,label){assert.ok(x,label);checks++;console.log('PASS '+label)}
const target=n=>path.join(dir,n+'.txt'),run=(n,signal)=>service.transcribe({input,target:target(n),language:'auto',signal});
try{
 const a=await run('a');check(a.warm===false&&a.transcription.language==='en'&&count===1,'cold starts one owned worker');
 const b=await run('b');check(b.warm===true&&count===1&&await fs.readFile(target('b'),'utf8')==='Hello','second turn reuses worker; actual output validated');
 await wait(180);check(!service.state().warm&&kills===1,'idle TTL releases worker');
 free=4;await assert.rejects(run('low'),/Insufficient memory/);check(count===1,'cold memory guard blocks launch');
 free=8;hold=true;const c=new AbortController();const task=run('abort',c.signal);await wait(30);
 await assert.rejects(run('parallel'),/already processing/);check(count===2&&service.state().busy,'concurrent turn rejected without another worker');
 c.abort();await assert.rejects(task,e=>e.name==='AbortError');check(!service.state().warm&&!service.state().busy&&kills===2,'abort releases worker and clears busy');
 hold=false;await run('warm');free=3;await wait(90);check(!service.state().warm&&kills===3,'live memory guard releases warm worker');
 free=8;await assert.rejects(service.transcribe({input,target:path.join(parent,'outside.txt'),language:'auto'}),/Invalid call audio paths/);check(count===3,'outside target rejected before process launch');
 await assert.rejects(run('a'),/output exists/);check(count===3,'existing output not overwritten');
 malformed=true;await assert.rejects(run('bad'),/response mismatch/);check(!service.state().warm&&kills===4,'mismatched result releases worker');
 console.log('Call ASR lifecycle: '+checks+' checks passed');
}finally{
 await service.release();const real=await fs.realpath(dir);if(path.dirname(real)===parent&&path.basename(real).startsWith('studio-call-asr-unit-')){for(const name of await fs.readdir(real)){const p=path.join(real,name),st=await fs.lstat(p);if(st.isFile()&&!st.isSymbolicLink())await fs.unlink(p)}await fs.rmdir(real)}
}
