// Synthetic browser-only test fixture: no user data, real auth keys or external API calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {createOnlineAI} from '../online-ai.mjs';
import {modelResource} from '../model-resource.mjs';
import {resolveAgentProject} from '../agent-dialog-routing.mjs';
export async function startFixture(root,{testVault=false,testHistory=false,testKnowledge=false,testProjectSearch=false,testProjectSections=false}={}){
const syntheticVaultKey=testVault?randomBytes(32).toString('hex'):null;let vaultRequests=0,fixtureFreeGiB=8.2,history={revision:0,chats:[]},historyGets=0,historyPuts=0,historyConflicts=0,fixtureProjects=[],historyOffline=false,projectIndexCalls=0,projectIndexDelay=0,projectFolders=[{path:'src'}],projectFiles=[{path:'demo.md',size:24}];const fixtureKnowledge={revision:1,rules:'Fixture global instructions',skills:[{name:'legacy.md',content:'Fixture legacy template'}]},fixtureSkills=new Map();
let agentDialog={revision:0,settings:{model:'',reasoning:false,contextMessages:24,autoArchive:true,archiveAfter:60,voiceReply:false},projectId:'',projectName:'',messages:[],archives:[],pending:null};const agentArchives=new Map(),fixtureCalls=new Map(),fixtureCallTranscripts=new Map();let transcriptGets=0;const agentView=()=>{const v=structuredClone(agentDialog),partial=new Set(v.messages.filter(m=>m.hiddenAt!==undefined).map(m=>m.turnId));v.hiddenCount=v.messages.filter(m=>m.hiddenAt!==undefined&&!(m.kind==='call-summary'&&m.role==='user')).length;v.messages=v.messages.filter(m=>m.hiddenAt===undefined).map(m=>({...m,...(partial.has(m.turnId)?{partialTurn:true}:{})}));return v};
const catalog=JSON.parse(await fs.readFile(path.join(root,'app','catalog.json'),'utf8')).map(m=>({...m,installed:true,available:true,validation:{state:'passed'},...(['chat','embedding'].includes(m.kind)?{resource:modelResource(m.id,8.2)}:{})}));
const online=createOnlineAI({json:(_,__,v)=>v,body:async req=>req.input,fetcher:async()=>{throw Error('Network forbidden in audit fixture')}});
const onlineCatalog=await online.handle({method:'GET'},{},new URL('http://127.0.0.1/v1/online/catalog'));online.close();
const pub=path.join(root,'app','public'),allowed=new Set(await fs.readdir(pub));
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.txt':'text/plain;charset=utf-8'};
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(p==='/fixture-secret-reveal'){
  if(!testVault||req.method!=='POST')return reply(404,{error:'fixture disabled'});
  vaultRequests++;let input;try{const chunks=[];for await(const chunk of req)chunks.push(chunk);input=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return reply(400,{error:'invalid fixture request'})}
  if(req.headers.authorization!=='Bearer audit-fixture'||!['studio','pc'].includes(input.target)||input.pin!=='2468')return reply(403,{error:'Синтетический отказ в доступе'});
  return reply(200,{secret:syntheticVaultKey});
 }
 if(p.startsWith('/v1/')){
 let result={};
 if(p==='/v1/models')result={data:catalog.map(m=>({...m,...(['chat','embedding'].includes(m.kind)?{resource:modelResource(m.id,fixtureFreeGiB)}:{})}))};
 else if(p==='/v1/system/status')result={running:false,queue:0,gpu:{name:'Synthetic GPU',used:0,total:3072,load:0,temp:42},ram:{used:Math.round((16-fixtureFreeGiB)*1024**3),total:16*1024**3},models:catalog.length,total:catalog.length};
 else if(p==='/v1/agent-dialog'&&req.method==='GET')result=agentView();
 else if(p==='/v1/agent-dialog/settings'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v.expectedRevision!==agentDialog.revision)return reply(409,{error:'fixture revision'});agentDialog.settings={...agentDialog.settings,...v.patch};agentDialog.revision++;result=agentView()}
 else if(p==='/v1/agent-dialog/call/begin'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));const call={id:v.callId,status:'active',revision:0,created:Date.now(),pending:null,lastReply:null,turnCount:0,summaryStatus:'none'};fixtureCalls.set(call.id,call);fixtureCallTranscripts.set(call.id,[]);return reply(200,{call:structuredClone(call),state:agentView()})}
 else if(p==='/v1/agent-dialog/call/send'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8')),call=fixtureCalls.get(v.callId);if(!call||call.status!=='active')return reply(409,{error:'call unavailable'});const model=agentDialog.settings.model||'qwen3.5:4b';call.pending={turnId:v.turnId,jobId:crypto.randomUUID()};call.turnCount++;fixtureCallTranscripts.get(call.id).push({role:'user',content:v.content,created:Date.now()});setTimeout(()=>{if(!call.pending)return;call.lastReply={id:crypto.randomUUID(),turnId:v.turnId,role:'assistant',content:'Синтетический голосовой ответ',status:'done',model,files:[]};fixtureCallTranscripts.get(call.id).push({role:'assistant',content:call.lastReply.content,created:Date.now(),status:'done'});call.pending=null;call.revision++},450);return reply(202,{call:structuredClone(call),context:{model,mainModel:model}})}
 else if(p==='/v1/agent-dialog/call/transcript'&&req.method==='GET'){transcriptGets++;const call=fixtureCalls.get(url.searchParams.get('id'));if(!call)return reply(404,{error:'call unavailable'});if(call.status!=='ended')return reply(409,{error:'call active'});return reply(200,{id:call.id,created:call.created,endedAt:call.created+12000,durationMs:12000,turnCount:call.turnCount,projectName:'',messages:structuredClone(fixtureCallTranscripts.get(call.id))})}
else if(p==='/v1/agent-dialog/call'&&req.method==='GET'){const call=fixtureCalls.get(url.searchParams.get('id'));if(!call)return reply(404,{error:'call unavailable'});return reply(200,{call:structuredClone(call)})}
 else if(p==='/v1/agent-dialog/call/end'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8')),call=fixtureCalls.get(v.callId);if(!call)return reply(404,{error:'call unavailable'});if(call.status==='active'){call.status='summarizing';call.summaryStatus='pending';const turnId=crypto.randomUUID(),model=agentDialog.settings.model||'qwen3.5:4b';setTimeout(()=>{const base={kind:'call-summary',callId:call.id,turnId,created:Date.now(),projectId:'',projectName:'',model,durationMs:12000,turnCount:call.turnCount};agentDialog.messages.push({...base,id:crypto.randomUUID(),role:'user',content:'Итоги голосового звонка'},{...base,id:crypto.randomUUID(),role:'assistant',content:'Сводка синтетического звонка.',status:'done',files:[]});call.status='ended';call.summaryStatus='done';agentDialog.revision++;agentDialog.callActivity=null},450);agentDialog.callActivity={id:call.id,status:'summarizing',summaryStatus:'pending'}}return reply(200,{call:structuredClone(call),state:agentView()})}
 else if(p==='/v1/agent-dialog/send'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v.expectedRevision!==agentDialog.revision||agentDialog.pending)return reply(409,{error:'fixture revision or pending'});const scope=resolveAgentProject(v.content,fixtureProjects,{currentId:agentDialog.projectId,override:v.projectOverride});if(scope.kind==='clarify')return reply(202,{state:agentView(),clarification:scope});const turnId=v.turnId,jobId=globalThis.crypto.randomUUID(),projectId=scope.projectId,projectName=scope.projectName,model=agentDialog.settings.model||'qwen3.5:4b';agentDialog.projectId=projectId;agentDialog.projectName=projectName;agentDialog.messages.push({id:globalThis.crypto.randomUUID(),turnId,role:'user',content:v.content,created:Date.now(),projectId,projectName,model});agentDialog.pending={turnId,jobId,created:Date.now()};agentDialog.revision++;const view=agentView();setTimeout(()=>{if(agentDialog.pending?.turnId!==turnId)return;agentDialog.messages.push({id:globalThis.crypto.randomUUID(),turnId,role:'assistant',content:'Синтетический ответ агента',created:Date.now(),projectId,projectName,model,status:'done',files:[]});agentDialog.pending=null;agentDialog.revision++},450);return reply(202,{state:view,job:{id:jobId,state:'queued'},context:{used:0,omitted:0,model,mainModel:model}})}
 else if(p==='/v1/agent-dialog/hidden'&&req.method==='GET'){return reply(200,{revision:agentDialog.revision,messages:structuredClone(agentDialog.messages.filter(m=>m.hiddenAt!==undefined&&!(m.kind==='call-summary'&&m.role==='user')))})}
else if(p==='/v1/agent-dialog/visibility'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v.expectedRevision!==agentDialog.revision||agentDialog.pending)return reply(409,{error:'fixture revision or pending'});const pair=agentDialog.messages.filter(m=>m.turnId===v.turnId);if(pair.length!==2)return reply(404,{error:'missing pair'});const target=v.mode==='turn'||pair.some(m=>m.kind==='call-summary')?pair:pair.filter(m=>m.id===v.messageId);if(!target.length)return reply(404,{error:'missing message'});for(const m of target){if(v.hidden)m.hiddenAt=Date.now();else delete m.hiddenAt}agentDialog.revision++;return reply(200,agentView())}
else if(p==='/v1/agent-dialog/archive'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v.expectedRevision!==agentDialog.revision||agentDialog.pending)return reply(409,{error:'fixture revision'});const a={id:globalThis.crypto.randomUUID(),created:Date.now(),count:agentDialog.messages.length,first:Date.now(),last:Date.now()};agentArchives.set(a.id,{...a,messages:structuredClone(agentDialog.messages)});agentDialog.archives.push(a);agentDialog.messages=[];agentDialog.projectId='';agentDialog.projectName='';agentDialog.revision++;result=agentView()}
 else if(p==='/v1/agent-dialog/archive'&&req.method==='GET'){const archive=agentArchives.get(url.searchParams.get('id'));if(!archive)return reply(404,{error:'not found'});result=structuredClone(archive)}
 else if(p==='/v1/projects')result={projects:structuredClone(fixtureProjects),binarySupported:true};
 else if(testProjectSections&&p==='/v1/projects/update'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8')),p=fixtureProjects.find(x=>x.id===v.project);if(!p||v.expectedRevision!==(p.revision||0)||typeof v.section!=='string')return reply(409,{error:'fixture update rejected'});p.section=v.section;p.revision=(p.revision||0)+1;result=structuredClone(p);}
 else if(p==='/v1/projects/folders')result={folders:testProjectSearch?[{folder:'Fixture existing',linked:false}]:[],root:'Projects/Workspaces'};
 else if(testProjectSearch&&p==='/v1/projects/files'){projectIndexCalls++;if(projectIndexDelay)await new Promise(r=>setTimeout(r,projectIndexDelay));result={files:structuredClone(projectFiles),folders:structuredClone(projectFolders),location:'D:/Fixture/Project',binarySupported:true};}
 else if(testProjectSearch&&p==='/v1/projects/folder'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(v.project!=='fixture-height'||!(v.path==='src/nested'))return reply(400,{error:'wrong destination'});projectFolders.push({path:v.path});result={path:v.path};}

 else if(testProjectSearch&&p==='/v1/semantic/jobs'&&req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);const reqBody=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(reqBody.projectId!=='fixture-height'||reqBody.query!=='fixture query')return reply(400,{error:'wrong semantic scope'});result={id:'fixture-semantic',state:'done',result:{scope:{total:1,scanned:1},matches:[{path:'demo.md',snippet:'Synthetic semantic match'}]}};}

 else if(testKnowledge&&(p==='/v1/knowledge/rules'||p==='/v1/knowledge'||p==='/v1/projects/skills')){
  const isProject=p==='/v1/projects/skills',id=url.searchParams.get('project');
  if(isProject&&!fixtureProjects.some(x=>x.id===id))return reply(404,{error:'fixture project missing'});
  const state=isProject?(fixtureSkills.get(id)||{revision:0,skills:[]}):fixtureKnowledge;
  if(req.method==='PUT'){
   const chunks=[];for await(const c of req)chunks.push(c);const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(payload.revision!==state.revision)return reply(409,{error:'fixture stale revision'});
   state.revision++;if(isProject){state.skills=structuredClone(payload.skills);fixtureSkills.set(id,state)}else state.rules=payload.rules;
  }
  return reply(200,p==='/v1/knowledge/rules'?{revision:state.revision,rules:state.rules}:state);
 }
 else if(p==='/v1/chat-history'){
  if(historyOffline)return reply(503,{error:'fixture disconnected'});
  if(req.method==='PUT'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));historyPuts++;
    if(input.revision!==history.revision){historyConflicts++;return reply(409,{error:'revision changed'})}
    if(!Array.isArray(input.chats)||input.chats.length>30)return reply(400,{error:'invalid fixture history'});
    history={revision:history.revision+1,chats:structuredClone(input.chats)};
  }else historyGets++;
  return reply(200,history);
 }
 else if(p==='/v1/projects/trash'||p==='/v1/chat-history')result={projects:[],chats:[],revision:0};
 else if(p==='/v1/jobs')result=[];
 else if(p==='/v1/online/catalog')result=onlineCatalog;
 else if(p==='/v1/exchange')result={input:[],output:[]};
 else if(p==='/v1/file-library')result={categories:['','Изображения','Документы'].map(name=>({name,count:0})),files:[]};
 else if(p==='/v1/hooks')result={hooks:[]};
 else if(p==='/v1/devices')result={role:'owner',canManage:true,limit:32,devices:[]};
  else if(p==='/v1/personas')result={revision:0,activeId:'default',limits:{profiles:8,assetBytes:2097152,totalBytes:20971520},profiles:[{id:'default',name:'Исполнитель',builtin:'orbit',visible:false,position:'right',x:.92,y:.83,size:76,assets:{}}]};
 else if(p==='/v1/guide')result={text:await fs.readFile(path.join(root,'docs','USER-GUIDE.md'),'utf8')};
 return reply(200,result);
 }
 const file=p==='/'?'index.html':p.slice(1);if(!allowed.has(file))return reply(404,{error:'fixture route'});res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});if(testVault&&file==='app.js'){
   let js=await fs.readFile(path.join(pub,file),'utf8');const originCheck="const local=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)&&location.port==='8787';",reveal="http://127.0.0.1:8788/reveal";
   if(!js.includes(originCheck)||!js.includes(reveal))throw Error('Vault fixture markers changed');
   // Only the synthetic response is transformed. The production file and real vault remain untouched.
   js=js.replace(originCheck,'const local=true;').replaceAll(reveal,'/fixture-secret-reveal');return res.end(js);
 }
 res.end(await fs.readFile(path.join(pub,file)));
 }catch(e){if(!res.headersSent)res.writeHead(500);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';

return {server,base,getProjects:()=>structuredClone(fixtureProjects),getProjectIndexCalls:()=>projectIndexCalls,setProjectIndexDelay:ms=>{projectIndexDelay=ms},setProjectFiles:files=>{projectFiles=structuredClone(files)},getProjectSkills:id=>structuredClone(fixtureSkills.get(id)||{revision:0,skills:[]}),getKnowledge:()=>structuredClone(fixtureKnowledge),setHistoryOffline:value=>{historyOffline=!!value},setProjects:projects=>{fixtureProjects=structuredClone(projects)},getVaultRequests:()=>vaultRequests,getTranscriptGets:()=>transcriptGets,setHistory:(chats,revision=history.revision+1)=>{if(!testHistory)throw Error('history fixture disabled');history={revision,chats:structuredClone(chats)}},getHistory:()=>structuredClone(history),getHistoryCalls:()=>({gets:historyGets,puts:historyPuts,conflicts:historyConflicts}),setFreeGiB:value=>{if(Number.isFinite(value)&&value>=0&&value<=16)fixtureFreeGiB=value}};
}
