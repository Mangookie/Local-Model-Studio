import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import {createProjectWorkspace} from '../project-workspace.mjs';
import {createChatArchive} from '../chat-archive.mjs';
import {createChatHistory} from '../chat-history.mjs';

test('split workspace, encrypted per-chat records, original attachments and exact model context',{timeout:180000},async()=>{
 const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'studio-chat-archive-test-')),data=path.join(root,'data');await fs.mkdir(data);
 const json=(r,code,v)=>{r.writeHead(code,{'content-type':'application/json'});r.end(JSON.stringify(v))},body=async req=>{const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks).toString('utf8'))};
 const workspace=createProjectWorkspace({root,json,body}),archive=createChatArchive({dataDirectory:data,projectDirectory:id=>workspace.getProjectDataLocation(id),json,readLegacy:async ref=>Buffer.from('legacy image'),readOutput:async name=>Buffer.from('generated image')});
 const history=createChatHistory(data,{archive});
 const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname.startsWith('/v1/chat-attachments/'))return await archive.handle(req,res,u);return await workspace.handle(req,res,u)}catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.message});else res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const baseURL='http://127.0.0.1:'+server.address().port;
 const call=async(endpoint,method='GET',input)=>{const r=await fetch(baseURL+endpoint,{method,headers:{'content-type':'application/json'},body:input===undefined?undefined:JSON.stringify(input)});return {status:r.status,...await r.json()}};
 try{
 const project=await call('/v1/projects/create','POST',{name:'Mathematics'});assert.equal(project.status,201);assert.equal(project.location,path.join(project.workspaceLocation,'Project'));
 assert.deepEqual((await fs.readdir(project.workspaceLocation)).sort(),['Data','Project']);
 const dir=path.join(project.workspaceLocation,'Data','Chats','chat-fixture-chat'),name='AI-test-12345678-image.png',q='?chat=fixture-chat&project='+project.id+'&kind=image&name='+name;
 const buffer=Buffer.from('original image');
 const upload=await fetch(baseURL+'/v1/chat-attachments/upload'+q,{method:'POST',headers:{'content-type':'application/octet-stream'},body:buffer});assert.equal(upload.status,201);
 const ref=await upload.json();assert.equal(ref.storage,'chat');assert.equal(ref.chatId,'fixture-chat');
 assert.deepEqual(await fs.readFile(path.join(dir,'Attachments',name)),buffer);
 const read=await fetch(baseURL+'/v1/chat-attachments/download'+q);assert.equal(read.status,200);assert.deepEqual(Buffer.from(await read.arrayBuffer()),buffer);
 const result='11111111-1111-4111-8111-111111111111.png',legacy={storage:'library',category:'Test',name:'old.png',kind:'image',size:12,original:'old.png'};
 const chat={id:'fixture-chat',title:'Archive fixture',model:'test',reasoning:false,updated:1,projectId:project.id,projectName:'Mathematics',messages:[{role:'user',content:'my private fixture text',model:'',attachmentRefs:[ref,legacy],hadImage:true,fileText:'sample source',webSources:[{title:'fixture',url:'https://example.com',text:'evidence'}]},{role:'assistant',content:'answer\n\n'+String.fromCharCode(96).repeat(3)+'studio-media\n'+JSON.stringify({file:result})+'\n'+String.fromCharCode(96).repeat(3),model:'test',context:{snapshot:{guidance:'user rules',project:'project context',web:'selected evidence'},files:[{path:'notes.md',truncated:false}]}}]};
 const saved=await history.put({revision:0,chats:[chat]});assert.equal(saved.archiveStatus.failed,0);assert.equal(saved.archiveStatus.missing,0);
 assert.deepEqual((await fs.readdir(path.join(dir,'Attachments'))).sort(),[name,'old.png',result].sort());
 const record=await fs.readFile(path.join(dir,'chat.enc'),'utf8');assert.ok(!record.includes('my private fixture text'));const sealed=JSON.parse(record),key=await fs.readFile(path.join(data,'chat-history.key')),cipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(sealed.iv,'base64'));cipher.setAAD(Buffer.from('studio-chat-record/v1/'+project.id+'/fixture-chat'));cipher.setAuthTag(Buffer.from(sealed.tag,'base64'));const decoded=JSON.parse(Buffer.concat([cipher.update(Buffer.from(sealed.data,'base64')),cipher.final()]).toString('utf8'));
 assert.equal(decoded.chat.messages[0].fileText,'sample source');assert.equal(decoded.chat.messages[1].context.snapshot.project,'project context');assert.equal(decoded.attachments.length,3);assert.equal((await call('/v1/projects/files?project='+project.id)).files.length,0);
 assert.deepEqual((await history.get()).archiveStatus,{saved:0,missing:0,failed:0});
 // Existing archive and attachment changes must be detected even on an unchanged history.
 assert.equal(decoded.attachments.find(f=>f.name===name).sha256,crypto.createHash('sha256').update(buffer).digest('hex'));
 await fs.writeFile(path.join(dir,'Attachments',name),Buffer.alloc(buffer.length,7));
 assert.equal((await history.get()).archiveStatus.missing,1);
 await fs.writeFile(path.join(dir,'Attachments',name),buffer);
 assert.equal((await history.get()).archiveStatus.missing,0);
 await fs.unlink(path.join(dir,'chat.enc'));
 assert.equal((await history.get()).archiveStatus.saved,1);
 assert.ok(await fs.stat(path.join(dir,'chat.enc')));
 const general={...chat,id:'general-chat',projectId:undefined,messages:[{role:'user',content:'regular chat',model:''}]};
 const second=await history.put({revision:saved.revision,chats:[chat,general]});assert.equal(second.archiveStatus.failed,0);assert.ok(await fs.stat(path.join(data,'Chats','chat-general-chat','chat.enc')));
 // Deleted text is removed, original attachment remains as the UI promises.
 await history.put({revision:second.revision,chats:[general]});await assert.rejects(fs.stat(path.join(dir,'chat.enc')),{code:'ENOENT'});assert.deepEqual(await fs.readFile(path.join(dir,'Attachments',name)),buffer);
 // Existing linked workspace moves without altering files; its original root survives.
 const old=path.join(root,'Projects','Workspaces','Legacy');await fs.mkdir(old);await fs.writeFile(path.join(old,'main.txt'),'original project code');const linked=await call('/v1/projects/link','POST',{folder:'Legacy'});const migrated=await call('/v1/projects/layout/migrate','POST',{project:linked.id});assert.equal(migrated.status,200);assert.equal(await fs.readFile(path.join(old,'Project','main.txt'),'utf8'),'original project code');assert.ok(await fs.stat(path.join(old,'Data','Skills','format.json')));
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));const real=await fs.realpath(root);assert.equal(path.dirname(real),base);assert.ok(path.basename(real).startsWith('studio-chat-archive-test-'));await fs.rm(real,{recursive:true,force:true})}
});
