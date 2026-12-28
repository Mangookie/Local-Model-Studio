// Synthetic browser-only test fixture: no user data, real auth keys or external API calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {createOnlineAI} from '../online-ai.mjs';
import {modelResource} from '../model-resource.mjs';
export async function startFixture(root,{testVault=false,testHistory=false,testKnowledge=false}={}){
const syntheticVaultKey=testVault?randomBytes(32).toString('hex'):null;let vaultRequests=0,fixtureFreeGiB=8.2,history={revision:0,chats:[]},historyGets=0,historyPuts=0,historyConflicts=0,fixtureProjects=[],historyOffline=false;const fixtureKnowledge={revision:1,rules:'Fixture global instructions',skills:[{name:'legacy.md',content:'Fixture legacy template'}]},fixtureSkills=new Map();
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
 else if(p==='/v1/projects')result={projects:structuredClone(fixtureProjects),binarySupported:true};
 else if(p==='/v1/projects/folders')result={folders:[],root:'Projects/Workspaces'};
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

return {server,base,getProjectSkills:id=>structuredClone(fixtureSkills.get(id)||{revision:0,skills:[]}),getKnowledge:()=>structuredClone(fixtureKnowledge),setHistoryOffline:value=>{historyOffline=!!value},setProjects:projects=>{fixtureProjects=structuredClone(projects)},getVaultRequests:()=>vaultRequests,setHistory:(chats,revision=history.revision+1)=>{if(!testHistory)throw Error('history fixture disabled');history={revision,chats:structuredClone(chats)}},getHistory:()=>structuredClone(history),getHistoryCalls:()=>({gets:historyGets,puts:historyPuts,conflicts:historyConflicts}),setFreeGiB:value=>{if(Number.isFinite(value)&&value>=0&&value<=16)fixtureFreeGiB=value}};
}
