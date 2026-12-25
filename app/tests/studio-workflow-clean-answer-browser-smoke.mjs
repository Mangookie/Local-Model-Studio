import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-keyboard-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(250)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");



 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-composer')");
 const fixture=await evaluate(`(()=>{const job={state:'done',kind:'workflow',result:{text:'### Итог\\n\\n### Итог\\n\\nАнализ предыдущего шага:\\nМодель ошиблась, это внутренние замечания.\\n\\nРешение задачи:\\nГотовый итог для пользователя.',analyzer:{id:'planner',label:'Планировщик',state:'done'},steps:[{task:'chat',title:'Решение',actualModel:'solver',state:'done',result:{text:'Черновик решения'}},{task:'chat',title:'Проверка',actualModel:'reviewer',state:'done',result:{text:'Внутреннее замечание'}}],verification:{scope:'textual',state:'done',verdict:'pass',model:'reviewer',notes:'Контроль выполнен'}}};const text=workflowChatText(job);const c=currentChat();c.messages=[{role:'user',content:'Реши задачу'},{role:'assistant',content:text,model:'fixture'}];activeChatView.update();return {text,clean:visibleWorkflowText(text),next:modelMessageContent(c.messages[1])}})()`);
 assert.equal(fixture.clean,'Готовый итог для пользователя.');assert.equal(fixture.next,fixture.clean);
 await until("document.querySelector('.studio-execution-trace')");
 const closed=await evaluate(`(()=>{const body=document.querySelector('.conversation-message.assistant .message-body'),d=body.querySelector('details');return {visible:body.innerText,open:d.open,rows:d.querySelectorAll('.studio-execution-row').length}})()`);
 assert.ok(!closed.open&&closed.rows>=3&&!closed.visible.includes('Внутреннее замечание')&&!closed.visible.includes('Анализ предыдущего шага')&&closed.visible.includes('Готовый итог для пользователя.'),JSON.stringify(closed));
 await evaluate("document.querySelector('.studio-execution-trace summary').click();true");assert.ok(await evaluate("document.querySelector('.studio-execution-trace').open&&document.querySelector('.studio-execution-trace').innerText.includes('Внутреннее замечание')"));
 const legacy=await evaluate(`(()=>{const b=formattedText('### Итог\\n\\n### Итог\\n\\nСтарый ответ',{chatAnswer:true});return [...b.querySelectorAll('h3,h4,h5,h6')].map(e=>e.textContent)})()`);assert.equal(legacy.length,1);
  const historical=await evaluate(`(()=>{const t='### Итог\\n\\n### Итог\\n\\n**Анализ предыдущего шага:**\\nВнутреннее замечание.\\n\\n**Решение задачи:**\\nПервый черновик.\\n\\n*Проверенная версия (качественнее):*\\nФинальная версия.\\n\\n*(Примечание: скрытое)*\\n\\nПроверка (qwen3.5:4b): замечание проверяющего.\\n\\n**Маршрут:** тестовый маршрут';const formatted=normalizeLegacyWorkflow(t);return {visible:visibleWorkflowText(formatted),hasTrace:formatted.includes('studio-trace'),originalPreserved:t.includes('Первый черновик')}})()`);assert.equal(historical.visible,'Финальная версия.');assert.ok(historical.hasTrace&&historical.originalPreserved);
 const big=await evaluate(`(()=>{const t=workflowChatText({state:'done',result:{text:'Готово',steps:Array.from({length:14},(_,i)=>({title:'Этап '+i,state:'done',result:{text:'a'.repeat(5000)}}))}});const b=formattedText(t);return {valid:!!b.querySelector('details.studio-execution-trace'),rows:b.querySelectorAll('.studio-execution-row').length}})()`);assert.ok(big.valid&&big.rows>0&&big.rows<=18);
 console.log(JSON.stringify({passed:true,closed,legacy,largeTrace:big,contextClean:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}