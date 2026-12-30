
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const app=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function listen(server){
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  return server.address().port;
}
test('real HTTP gateway routes, project/context, history and file exchange work together', {timeout:240000}, async()=>{
  const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'local-ai-full-test-'));
  const mockInputs=[];
  const mock=http.createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const input=chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;
    res.setHeader('content-type','application/json');
    if(req.url==='/api/chat'){
      mockInputs.push(input);
      if(input?.format?.properties?.verdict){
        res.end(JSON.stringify({message:{content:JSON.stringify({verdict:'pass',findings:'Fixture review checked',answer:''})},prompt_eval_count:5,eval_count:3,eval_duration:1000000000}));return;
      }
      if((input?.format==='json'||input?.format?.type==='object')){
        const content=input.messages.map(m=>m.content).join('\n');
        const deep=Number(input?.format?.properties?.steps?.maxItems)>1||content.includes('Не более 3 рабочих этапов');
        const plan=deep?{steps:[{task:'chat',title:'Разобрать задачу',prompt:'Составить пояснение'},{task:'code',title:'Написать код',prompt:'Написать функцию'}]}:{steps:[{task:'code',title:'Подготовить код',prompt:'Написать функцию'}]};
        res.end(JSON.stringify({message:{content:JSON.stringify(plan)},prompt_eval_count:5,eval_count:3,eval_duration:1000000000}));return;
      }
      if(input?.model?.startsWith('qwen2.5-coder')&&input.messages.some(m=>m.content.includes('WORKFLOW_PARTIAL_FIXTURE'))){res.statusCode=500;res.end(JSON.stringify({error:'mock worker failed'}));return;}
      if(input.messages.some(m=>m.content==='QA_AUTOCONTINUE_FIXTURE')){
        const follow=input.messages.some(m=>m.content.includes('Продолжи уже начатый ответ с места остановки')),end={message:{content:follow?'finished fixture':'Partial fixture'},done:true,done_reason:follow?'stop':'length',eval_count:5,prompt_eval_count:3,eval_duration:500000000};
        if(input.stream){res.setHeader('content-type','application/x-ndjson');res.end(JSON.stringify(end)+'\n')}else res.end(JSON.stringify(end));return;
      }
      if(input.messages.some(m=>m.content==='QA_LENGTH_FIXTURE')){const end={message:{content:'Partial fixture'},done:true,done_reason:'length',eval_count:5,prompt_eval_count:3};if(input.stream){res.setHeader('content-type','application/x-ndjson');res.end(JSON.stringify(end)+'\n')}else res.end(JSON.stringify(end));return;}
      if(input?.stream===true){res.setHeader('content-type','application/x-ndjson');res.write(JSON.stringify({message:{content:'Fixture '},done:false})+'\n');res.end(JSON.stringify({message:{content:'reply'},done:true,prompt_eval_count:5,eval_count:3,eval_duration:1000000000})+'\n')}else res.end(JSON.stringify({message:{content:'Fixture reply'},prompt_eval_count:5,eval_count:3,eval_duration:1000000000}));}
    else if(req.url==='/api/tags')res.end(JSON.stringify({models:[{name:'qwen2.5-coder:1.5b'},{name:'qwen2.5-coder:7b'},{name:'qwen3.5:0.8b'},{name:'qwen3.5:4b'},{name:'qwen3.5:9b'},{name:'qwen3-embedding:0.6b'}]}));
    else if(req.url==='/api/show')res.end(JSON.stringify({capabilities:input?.model==='qwen3-embedding:0.6b'?['embedding']:input?.model?.startsWith('qwen3.5:')?['completion','tools','vision']:['completion','tools']}));
    else if(req.url==='/api/embed')res.end(JSON.stringify({embeddings:input.input.map(()=>[1,0,0])}));
    else if(req.url==='/api/ps')res.end(JSON.stringify({models:[]}));
    else res.end('{}');
  });
  let child;
  try{
    const mockPort=await listen(mock);
    const guard=http.createServer();const port=await listen(guard);await new Promise(r=>guard.close(r));
    await fs.mkdir(path.join(fixture,'app','public'),{recursive:true});
    await fs.mkdir(path.join(fixture,'docs'),{recursive:true});
    for(const n of ['USER-GUIDE.md','USER-GUIDE.en.md'])await fs.copyFile(path.join(path.dirname(app),'docs',n),path.join(fixture,'docs',n));
    await fs.mkdir(path.join(fixture,'Files To(or)Frow Local Model','To Local Model'),{recursive:true});
    await fs.mkdir(path.join(fixture,'Files To(or)Frow Local Model','From Local Model'),{recursive:true});
    await fs.mkdir(path.join(fixture,'Files To(or)Frow Local Model','Files'),{recursive:true});
    for(const name of (await fs.readdir(app)).filter(n=>n==='catalog.json'||n.endsWith('.mjs')&&n!=='server.mjs'))await fs.copyFile(path.join(app,name),path.join(fixture,'app',name));
    for(const name of (await fs.readdir(path.join(app,'public'))).filter(n=>/\.(?:html|css|js|svg|ttf|txt)$/i.test(n)))await fs.copyFile(path.join(app,'public',name),path.join(fixture,'app','public',name));
    let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
    assert.match(code,/server\.listen\(8787,'127\.0\.0\.1'/);
    code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';");
    code=code.replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>10;');
    await fs.mkdir(path.join(fixture,'data'),{recursive:true});
    await fs.writeFile(path.join(fixture,'data','model-validation.json'),JSON.stringify(Object.fromEntries(['qwen2.5-coder:1.5b','qwen2.5-coder:7b','qwen3.5:0.8b','qwen3.5:4b','qwen3.5:9b','qwen3-embedding:0.6b'].map(id=>[id,{state:'passed',note:'synthetic fixture only'}]))));
    code=code.replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
  await fs.writeFile(path.join(fixture,'app','server.mjs'),code);
    child=spawn(process.execPath,[path.join(fixture,'app','server.mjs')],{cwd:fixture,windowsHide:true,stdio:'ignore'});
    const url='http://127.0.0.1:'+port;
    let ready=false;
    for(let i=0;i<60;i++){try{const r=await fetch(url+'/healthz');if(r.ok){ready=true;break}}catch{};await delay(200)}
    assert.ok(ready,'fixture server must start');
    const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim();
    async function request(route,{method='GET',body,binary=false,auth=true,expected=200}={}){
      const headers=auth?{Authorization:'Bearer '+key}:{};
      if(body!==undefined)headers['Content-Type']=binary?'application/octet-stream':'application/json';
      const r=await fetch(url+route,{method,headers,body:body===undefined?undefined:binary?body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
      if(r.status!==expected){const diagnostic=(await r.text()).slice(0,240);assert.equal(r.status,expected,route+' '+method+' '+diagnostic);}
      if(r.headers.get('content-type')?.includes('application/json'))return r.json();
      return Buffer.from(await r.arrayBuffer());
    }
    for(const route of ['/projects.js','/projects.css','/hooks.js','/hooks.css','/favicon.svg','/files-vault.js','/files-vault.css','/theme-init.js','/manrope-variable.ttf','/manrope-OFL.txt'])assert.ok((await request(route,{auth:false})).length>0);
    for(const route of ['/v1/projects','/v1/knowledge','/v1/hooks','/v1/chat-history','/v1/exchange','/v1/file-library'])await request(route,{auth:false,expected:401});
    const hooks=await request('/v1/hooks');assert.ok(Array.isArray(hooks.hooks));assert.ok(hooks.providers.length>=2);
    await request('/v1/language',{auth:false,expected:401});
    assert.deepEqual(await request('/v1/language'),{language:null,configured:false,canChoose:true,default:'en'});
    const selected=await request('/v1/language',{method:'POST',body:{language:'ru'}});assert.equal(selected.language,'ru');assert.equal(selected.migration.created,6);
    assert.deepEqual(await request('/v1/language'),{language:'ru',configured:true,canChoose:false,default:'en'});
    await request('/v1/language',{method:'POST',body:{language:'en'},expected:409});
    assert.equal((await request('/v1/guide')).text,await fs.readFile(path.join(fixture,'docs','USER-GUIDE.md'),'utf8'));
    const initial=await request('/v1/chat-history');assert.equal(initial.revision,0);
    const p0=await request('/v1/projects');assert.deepEqual(p0.projects,[]);
    const proj=await request('/v1/projects/create',{method:'POST',body:{name:'Synthetic fixture'},expected:201});
    assert.ok(proj.id);
    const relative='src/example.js',encoded=encodeURIComponent(relative);
    const bytes=Buffer.from('const fixtureValue = 42; // integration marker');
    await request('/v1/projects/upload?project='+proj.id+'&path='+encoded,{method:'POST',body:bytes,binary:true,expected:201});
    const list=await request('/v1/projects/files?project='+proj.id);assert.ok(list.files.some(f=>f.path===relative));
    const read=await request('/v1/projects/read?project='+proj.id+'&path='+encoded);assert.match(read.content,/fixtureValue/);
    const knowledge=await request('/v1/knowledge');assert.equal(typeof knowledge.rules,'string');
    const revised=await request('/v1/knowledge',{method:'PUT',body:{revision:knowledge.revision,rules:'Fixture shared rule: respond concisely.',skills:[{name:'coding.md',content:'Fixture skill: use clear examples.'}]}});
    assert.equal(revised.revision,knowledge.revision+1);
    const scopedRoute='/v1/projects/skills?project='+proj.id;
    await request(scopedRoute,{auth:false,expected:401});
    const scoped=await request(scopedRoute);assert.deepEqual(scoped.skills,[]);
    const savedSkills=await request(scopedRoute,{method:'PUT',body:{revision:scoped.revision,skills:[{name:'project.md',content:'Only the fixture project.'}]}});
    assert.equal(savedSkills.revision,1);assert.deepEqual((await request(scopedRoute)).skills,savedSkills.skills);
    const onlyRules=await request('/v1/knowledge/rules');assert.equal(onlyRules.revision,revised.revision);
    const savedRules=await request('/v1/knowledge/rules',{method:'PUT',body:{revision:onlyRules.revision,rules:'Fixture global rule, revised.'}});
    assert.equal(savedRules.revision,onlyRules.revision+1);assert.deepEqual((await request('/v1/knowledge')).skills,revised.skills);

    const chat={id:'fixture-chat',title:'Fixture',model:'qwen2.5-coder:1.5b',reasoning:false,updated:Date.now(),projectId:proj.id,projectName:'Synthetic fixture',selectedFiles:[relative],messages:[{role:'user',content:'question',model:'',hadImage:false}]};
    const stored=await request('/v1/chat-history',{method:'PUT',body:{revision:0,chats:[chat]}});
    assert.equal(stored.chats[0].projectId,proj.id);assert.deepEqual(stored.chats[0].selectedFiles,[relative]);
    const file=Buffer.from('synthetic input');
    await request('/v1/exchange/upload?name=fixture.txt',{method:'POST',body:file,binary:true,expected:201});
    assert.deepEqual(await request('/v1/exchange/download?folder=input&name=fixture.txt'),file);
    const libraryBefore=await request('/v1/file-library');assert.deepEqual(libraryBefore.files,[]);
    const uploaded=await request('/v1/file-library/upload?category=auto&name=fixture-shared.txt',{method:'POST',body:file,binary:true,expected:201});
    assert.equal(uploaded.name,'fixture-shared.txt');assert.ok(typeof uploaded.category==='string'&&uploaded.category.length>0);
    const library=await request('/v1/file-library');
    assert.ok(library.files.some(f=>f.name===uploaded.name&&f.category===uploaded.category));
    const libraryDownload='/v1/file-library/download?category='+encodeURIComponent(uploaded.category)+'&name='+encodeURIComponent(uploaded.name);
    assert.deepEqual(await request(libraryDownload),file);
    await request('/v1/file-library/upload?category='+encodeURIComponent(uploaded.category)+'&name='+encodeURIComponent(uploaded.name),{method:'POST',body:Buffer.from('different'),binary:true,expected:409});
    assert.deepEqual(await request(libraryDownload),file);
    let job=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen2.5-coder:1.5b',messages:[{role:'user',content:'Explain fixtureValue'}],projectId:proj.id,selectedFiles:[relative],webSources:[{title:'Synthetic public article',url:'https://example.com/public',text:'Web evidence fixture'}],async:true,max_tokens:10},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(job.state);i++){await delay(250);job=await request('/v1/jobs/'+job.id);}
    assert.equal(job.state,'done',job.error);
    assert.equal(mockInputs.length,1);
    const modelContext=mockInputs[0].messages.map(m=>m.content).join('\n');
    assert.match(modelContext,/Fixture global rule, revised/);assert.match(modelContext,/Only the fixture project/);assert.doesNotMatch(modelContext,/Fixture skill: use clear examples/);
    assert.match(modelContext,/fixtureValue = 42/);
    assert.match(modelContext,/Web evidence fixture/);
    assert.match(modelContext,/Explain fixtureValue/);
    assert.ok(job.result.context.files.some(f=>f.path===relative));
    assert.equal(job.result.context.webSources[0].url,'https://example.com/public');
    const lengthReply=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen2.5-coder:1.5b',messages:[{role:'user',content:'QA_LENGTH_FIXTURE'}],max_tokens:5}});assert.equal(lengthReply.choices[0].finish_reason,'length');assert.equal(lengthReply.choices[0].message.content,'Partial fixture');
    let continued=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen2.5-coder:1.5b',historyScope:'chat',messages:[{role:'user',content:'QA_AUTOCONTINUE_FIXTURE'}],async:true,max_tokens:5},expected:202});
    for(let i=0;i<100&&['queued','running','cancelling'].includes(continued.state);i++){await delay(200);continued=await request('/v1/jobs/'+continued.id)}
    assert.equal(continued.state,'done');assert.equal(continued.result.text,'Partial fixture finished fixture');assert.equal(continued.result.tokens,10);assert.equal(continued.result.continuationSegments,2);assert.equal(continued.result.finishReason,undefined);assert.equal(mockInputs.filter(i=>i.messages.some(m=>m.content==='QA_AUTOCONTINUE_FIXTURE')).length,2);

    const saved=await request('/v1/exchange/save-result',{method:'POST',body:{jobId:job.id,name:'fixture-reply.txt'},expected:201});
    assert.equal(saved.name,'fixture-reply.txt');
    assert.match((await request('/v1/exchange/download?folder=output&name=fixture-reply.txt')).toString(),/Fixture reply/);
    const syncedText='Синтетический ответ из чата на другом устройстве.\n\nФормула: $x^2$.\n';
    const savedText=await request('/v1/exchange/save-result',{method:'POST',body:{text:syncedText,name:'synced-reply.md'},expected:201});assert.equal(savedText.name,'synced-reply.md');
    assert.equal((await request('/v1/exchange/download?folder=output&name=synced-reply.md')).toString('utf8'),syncedText);
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'different',name:'synced-reply.md'},expected:409});
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'',name:'empty.md'},expected:400});
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'fixture',name:'outside.exe'},expected:400});
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'fixture',name:'../outside.md'},expected:400});
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'fixture',jobId:job.id,name:'ambiguous.md'},expected:400});
    await request('/v1/exchange/save-result',{method:'POST',body:{text:'x'.repeat(1024*1024+1),name:'oversize.md'},expected:413});
    // Exact bytes must reach the native vision model even without a verified OCR worker in this fixture.
    const picture='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=';
    let vision=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen3.5:0.8b',messages:[{role:'user',content:'Synthetic visual question',images:[picture]}],async:true,max_tokens:10},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(vision.state);i++){await delay(250);vision=await request('/v1/jobs/'+vision.id);}
    assert.equal(vision.state,'done',vision.error);
    assert.deepEqual(mockInputs.at(-1).messages.findLast(m=>m.role==='user').images,[picture]);
    assert.match(mockInputs.at(-1).messages.findLast(m=>m.role==='user').content,/Synthetic visual question/);
    assert.equal(vision.result.context.attachments[0].visual,true);
    const callsBefore=mockInputs.length;
    let noVision=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen2.5-coder:1.5b',messages:[{role:'user',content:'Synthetic unreadable visual question',images:[picture]}],async:true,max_tokens:10},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(noVision.state);i++){await delay(250);noVision=await request('/v1/jobs/'+noVision.id);}
    assert.equal(noVision.state,'error');assert.equal(mockInputs.length,callsBefore);
    // Explicit expensive model is declined by the gateway before engine invocation.
    const beforeHeavy=mockInputs.length;
    let heavy=await request('/v1/chat/completions',{method:'POST',body:{model:'qwen4:35b-a3b',messages:[{role:'user',content:'Synthetic memory admission'}],async:true,max_tokens:10},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(heavy.state);i++){await delay(250);heavy=await request('/v1/jobs/'+heavy.id);}
    assert.equal(heavy.state,'error');assert.match(heavy.error,/ОЗУ/);assert.equal(mockInputs.length,beforeHeavy);
    const models=await request('/v1/models');assert.equal(models.data.find(m=>m.id==='qwen4:35b-a3b').resource.available,false);assert.equal(models.data.find(m=>m.id==='qwen2.5-coder:1.5b').supportsTools,true);
    await request('/v1/agent/jobs',{method:'POST',auth:false,body:{},expected:401});
    let agent=await request('/v1/agent/jobs',{method:'POST',body:{model:'qwen2.5-coder:1.5b',prompt:'Explain fixtureValue',projectId:proj.id,webEnabled:false},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(agent.state);i++){await delay(250);agent=await request('/v1/jobs/'+agent.id);}
    assert.equal(agent.state,'done',agent.error);assert.match(agent.result.text,/Fixture reply/);assert.equal(agent.kind,'agent');assert.ok(Array.isArray(agent.result.trace));
    assert.match(mockInputs.at(-1).messages.map(m=>m.content).join('\n'),/Fixture global rule, revised/);assert.match(mockInputs.at(-1).messages.map(m=>m.content).join('\n'),/Only the fixture project/);assert.doesNotMatch(mockInputs.at(-1).messages.map(m=>m.content).join('\n'),/Fixture skill: use clear examples/);
    await request('/v1/exchange/save-result',{method:'POST',body:{jobId:agent.id,name:'agent-reply.md'},expected:201});
    let semantic=await request('/v1/semantic/jobs',{method:'POST',body:{projectId:proj.id,query:'fixture'},expected:202});
    for(let i=0;i<120&&['queued','running','cancelling'].includes(semantic.state);i++){await delay(250);semantic=await request('/v1/jobs/'+semantic.id);}
    assert.equal(semantic.state,'done',semantic.error);assert.equal(semantic.result.matches[0].path,relative);assert.equal(semantic.result.scope.scanned,1);
    const folderList=await request('/v1/projects/folders');assert.ok(folderList.folders.some(f=>f.projectId===proj.id));
    const readFresh=await request('/v1/projects/read?project='+proj.id+'&path='+encoded);assert.match(readFresh.sha256,/^[a-f0-9]{64}$/);
    await request('/v1/projects/write',{method:'POST',body:{project:proj.id,path:relative,text:'const fixtureValue = 43;',expectedSha256:readFresh.sha256}});
    await request('/v1/projects/write',{method:'POST',body:{project:proj.id,path:relative,text:'wrong edit',expectedSha256:readFresh.sha256},expected:409});
    assert.match((await request('/v1/projects/download?project='+proj.id+'&path='+encoded)).toString(),/fixtureValue = 43/);
    await request('/v1/workflow/jobs',{method:'POST',auth:false,body:{},expected:401});
    async function waitWorkflow(v){for(let i=0;i<120&&['queued','running','cancelling'].includes(v.state);i++){await delay(200);v=await request('/v1/jobs/'+v.id)}return v;}
    const quick=await waitWorkflow(await request('/v1/workflow/jobs',{method:'POST',body:{mode:'quick',priority:'fast',prompt:'Напиши код простой функции',planOnly:true,projectId:proj.id},expected:202}));
    assert.equal(quick.state,'done',quick.error);assert.equal(quick.result.planOnly,true);assert.equal(quick.result.analyzer.id,'qwen3.5:0.8b');assert.equal(quick.result.steps[0].selection.model,'qwen2.5-coder:1.5b');assert.equal(quick.workflow.phase,'done');
    const deep=await waitWorkflow(await request('/v1/workflow/jobs',{method:'POST',body:{mode:'deep',priority:'quality',prompt:'Напиши код функции и объясни его',planOnly:false,projectId:proj.id},expected:202}));
    assert.equal(deep.state,'done',deep.error);assert.equal(deep.result.analyzer.id,'qwen3.5:9b');assert.equal(deep.result.steps.length,3);assert.ok(deep.result.steps.filter(s=>s.role!=='review').every(s=>s.state==='done'&&s.result.text==='Fixture reply'));const review=deep.result.steps.find(s=>s.role==='review');assert.equal(review.state,'done');assert.equal(review.verdict,'pass');assert.equal(review.result.text,'Fixture review checked');assert.equal(deep.result.verification.verdict,'pass');assert.match(deep.result.text,/Fixture reply/);assert.match(deep.result.steps.find(s=>s.role==='review').result.text,/Fixture review checked/);assert.doesNotMatch(deep.result.text,/Fixture review checked/);assert.equal(deep.metrics.stages.filter(s=>s.kind==='review').length,1);assert.equal(deep.metrics.stages.filter(s=>s.kind==='planner').length,1);assert.equal(deep.metrics.usage.outputTokens,12);assert.equal(deep.metrics.usage.inputTokens,20);assert.equal(deep.metrics.usage.partial,false);assert.ok(deep.metrics.stages.every(s=>Number.isFinite(s.wallMs)));
    const doneStep=deep.result.steps[0];await request('/v1/exchange/save-result',{method:'POST',body:{jobId:deep.id,stepId:doneStep.id,name:'workflow-stage.md'},expected:201});
    assert.match((await request('/v1/exchange/download?folder=output&name=workflow-stage.md')).toString(),/Fixture reply/);
    const partial=await waitWorkflow(await request('/v1/workflow/jobs',{method:'POST',body:{mode:'deep',priority:'fast',prompt:'Сначала проанализируй архитектуру WORKFLOW_PARTIAL_FIXTURE, затем напиши код функции и объясни его',planOnly:false},expected:202}));
    assert.equal(partial.state,'error');assert.equal(partial.result.phase,'failed');assert.ok(partial.result.steps.some(s=>s.state==='done'));assert.ok(partial.result.steps.some(s=>s.state==='failed'));
    const complete=partial.result.steps.find(s=>s.state==='done'),failed=partial.result.steps.find(s=>s.state==='failed');
    await request('/v1/exchange/save-result',{method:'POST',body:{jobId:partial.id,stepId:complete.id,name:'workflow-partial.md'},expected:201});
    await request('/v1/exchange/save-result',{method:'POST',body:{jobId:partial.id,stepId:failed.id,name:'workflow-failed.md'},expected:404});
    const managed=await request('/v1/projects/update',{method:'POST',body:{project:proj.id,expectedRevision:proj.revision??0,name:'Renamed fixture',pinned:true,section:'Study'}});
    assert.equal(managed.name,'Renamed fixture');assert.equal(managed.pinned,true);assert.equal(managed.section,'Study');assert.equal(managed.location,proj.location);
    await request('/v1/projects/update',{method:'POST',body:{project:proj.id,expectedRevision:proj.revision??0,name:'stale'},expected:409});
    const archived=await request('/v1/projects/remove',{method:'POST',body:{project:proj.id,expectedRevision:managed.revision}});assert.equal(archived.archived,true);
    await request('/v1/projects/files?project='+proj.id,{expected:409});const trash=await request('/v1/projects/trash');assert.ok(trash.projects.some(p=>p.id===proj.id));
    const restored=await request('/v1/projects/restore',{method:'POST',body:{project:proj.id,expectedRevision:archived.revision}});assert.equal(restored.archived,false);assert.equal(restored.location,proj.location);assert.match((await request('/v1/projects/download?project='+proj.id+'&path='+encoded)).toString(),/fixtureValue = 43/);
    await request('/v1/pc/project/open',{method:'POST',body:{project:proj.id},expected:403});
    const flags=await request('/v1/chat-history',{method:'PUT',body:{revision:stored.revision,chats:[{...stored.chats[0],pinned:true,archived:true}]}});assert.equal(flags.chats[0].pinned,true);assert.equal(flags.chats[0].archived,true);
    await request('/v1/chat-history',{method:'PUT',body:{revision:stored.revision,chats:[]},expected:409});const still=await request('/v1/chat-history');assert.equal(still.chats[0].id,'fixture-chat');

  }finally{
    if(child&&!child.killed){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),delay(2000)]);}
    await new Promise(r=>mock.close(r));
    const resolved=await fs.realpath(fixture);
    assert.equal(path.dirname(resolved),base);
    assert.match(path.basename(resolved),/^local-ai-full-test-/);
    await fs.rm(resolved,{recursive:true,force:true});
  }
});
