import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import {EventEmitter} from 'node:events';
import {createTextLifecycle} from '../text-lifecycle.mjs';
import {addVisualGuide,visualIntent} from '../visual-instructions.mjs';
import {safetyMessages,SAFETY_SYSTEM} from '../generation-safety.mjs';
import {composeModelMessages} from '../chat-context.mjs';
import {prepareChatAttachments} from '../chat-attachments.mjs';

test('literal photo reading preserves the original guide, attachment data and rules',async()=>{
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
 const prompt='Read the text.';
 const {messages}=await prepareChatAttachments([{role:'user',content:prompt,images:[png]}],{supportsVision:true});
 messages.unshift({role:'system',content:'Photo rules'});
 const guided=addVisualGuide(messages,'auto',prompt);
 assert.deepEqual(guided.at(-1),messages.at(-1));
 assert.match(guided[0].content,/Photo rules/);
 assert.match(guided[0].content,/studio-chart/);
 assert.match(addVisualGuide(messages,'chart',prompt)[0].content,/studio-chart/);
 assert.match(addVisualGuide(messages,'auto',prompt+' Then compare numbers.')[0].content,/studio-chart/);
 const edit=[{role:'user',content:'Исправь опечатки: сюгодня'}];
 assert.equal(addVisualGuide(edit,'auto'),edit);
});

test('ordinary social turns keep every message and safety rule without chart examples',()=>{
 for(const content of ['привет','Привет! 👋','Добрый вечер, как дела?', 'Спасибо большое!', 'Hi!', 'Hello, how are you?']){
  const input=[{role:'system',content:'Synthetic rules'},{role:'assistant',content:'Previous answer'},{role:'user',content}];
  const guided=addVisualGuide(input,visualIntent(content),content);
  assert.equal(guided,input);
  assert.deepEqual(safetyMessages(guided,{safeMode:true}),[{role:'system',content:SAFETY_SYSTEM},...input]);
 }
});
test('visual intent, follow-ups, images, project data and untrusted overrides keep full guidance',()=>{
 for(const content of ['Привет! Сравни числа 2 и 3','Объясни параболу','Покажи ещё','Hello, plot y=x','Thanks, now compare these']){
  const input=[{role:'user',content}];
  assert.match(addVisualGuide(input,visualIntent(content),content)[0].content,/studio-chart|автоматически построит/);
 }
 const message={role:'user',content:'привет'};
 for(const input of [[{...message,images:['test']}],[{...message,content:'Сравни числа'}],composeModelMessages([message],{projectContext:'Data'}).messages]){
  assert.match(addVisualGuide(input,'auto','привет')[0].content,/studio-chart/);
 }
 assert.match(addVisualGuide([message],'chart')[0].content,/studio-chart/);
 assert.match(addVisualGuide([message],'cards')[0].content,/studio-cards/);
 assert.deepEqual(addVisualGuide([message],'off'),[message]);
});
async function worker(t,fetcher,options={}){
 const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'studio-text-start-'));
 const dir=path.join(root,'local-ai','tools','ollama');
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'ollama.exe'),'synthetic');
 const children=[];
 const life=createTextLifecycle({root,fetcher,...options,launch(){
  const child=Object.assign(new EventEmitter(),{pid:100+children.length,exitCode:null,signalCode:null});
  child.kill=()=>{child.signalCode='SIGTERM';child.emit('exit')};
  children.push(child);return child;
 }});
 t.after(async()=>{
  await life.release();
  const resolved=await fs.realpath(root);
  assert.equal(path.dirname(resolved),base);assert.match(path.basename(resolved),/^studio-text-start-[a-zA-Z0-9]+$/);
  await fs.rm(resolved,{recursive:true,force:true});
 });
 return {life,children};
}
test('first readiness retries are early, coalesce, and retain PID ownership',async t=>{
 let count=0,start;
 const {life,children}=await worker(t,async()=>{
  if(++count===2)start=performance.now();
  return {ok:count>=3,json:async()=>({models:[]})};
 },{pollMs:5000,timeoutMs:8000});
 await Promise.all([life.ensure(),life.ensure()]);
 assert.ok(performance.now()-start<3000);
 assert.equal(children.length,1);
 assert.equal(await life.release(101),false);
 assert.equal(await life.release(100),true);
 assert.equal(life.pid,null);
});
test('cancellation during the first readiness pause releases only our worker',async t=>{
 const controller=new AbortController();
 let count=0;
 const {life,children}=await worker(t,async()=>{
  if(++count===2)setImmediate(()=>controller.abort());
  return {ok:false};
 });
 await assert.rejects(life.ensure(controller.signal),{name:'AbortError'});
 assert.equal(life.pid,null);
 assert.equal(children[0].signalCode,'SIGTERM');
});
