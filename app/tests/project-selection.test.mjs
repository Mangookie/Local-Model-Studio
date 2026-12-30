import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createProjectWorkspace} from '../project-workspace.mjs';
test('selected folders ZIP, nested structure, guarded recycle and stale selection', {timeout:180000}, async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-selection-test-')),recovery=path.join(root,'recovery');await fs.mkdir(recovery);
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
 const body=async(req,limit)=>{const a=[];let n=0;for await(const c of req){n+=c.length;if(n>limit)throw Error('limit');a.push(c)}return JSON.parse(Buffer.concat(a).toString('utf8'))};
 const w=createProjectWorkspace({root,json,body,recycleEntry:async(target,kind)=>{assert.ok(target.startsWith(path.join(root,'Projects','Workspaces')+path.sep));await fs.rename(target,path.join(recovery,path.basename(target)))}});
 const server=http.createServer(async(req,res)=>{try{await w.handle(req,res,new URL(req.url,'http://fixture'))}catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.message});else res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async(route,payload)=>fetch(base+'/v1/projects/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 try{
   const created=await post('create',{name:'Fixture selection'});assert.equal(created.status,201);const project=await created.json();
   const folder=async rel=>{const r=await post('folder',{project:project.id,path:rel});assert.equal(r.status,201)};
   await folder('src');await folder('src/nested');await fs.writeFile(path.join(project.location,'src','nested','demo.txt'),'synthetic content');await fs.writeFile(path.join(project.location,'keep.txt'),'keep me');
   const entries=[{path:'src',kind:'folder'},{path:'src/nested/demo.txt',kind:'file'}],payload={project:project.id,entries};
   const zip=await post('download-selection',payload);assert.equal(zip.status,200);assert.equal(zip.headers.get('content-type'),'application/zip');const buf=Buffer.from(await zip.arrayBuffer());let off=0,names=[];while(buf.readUInt32LE(off)===0x04034b50){const size=buf.readUInt32LE(off+18),nl=buf.readUInt16LE(off+26),ex=buf.readUInt16LE(off+28),name=buf.subarray(off+30,off+30+nl).toString('utf8');names.push(name);if(name.endsWith('demo.txt'))assert.equal(buf.subarray(off+30+nl+ex,off+30+nl+ex+size).toString(),'synthetic content');off+=30+nl+ex+size}assert.deepEqual(names,['src/','src/nested/','src/nested/demo.txt']);
   const bad=await post('delete-selection/preview',{project:project.id,entries:[{path:'../keep.txt',kind:'file'}]});assert.ok(bad.status>=400);
   const preview=await post('delete-selection/preview',payload);assert.equal(preview.status,200);const plan=await preview.json();assert.equal(plan.files,1);assert.equal(plan.folders,2);assert.equal(plan.entries.length,1);
   await fs.writeFile(path.join(project.location,'src','nested','demo.txt'),'changed');const stale=await post('delete-selection',{...payload,confirmToken:plan.confirmToken});assert.equal(stale.status,409);
   const updated=await (await post('delete-selection/preview',payload)).json(),done=await post('delete-selection',{...payload,confirmToken:updated.confirmToken});assert.equal(done.status,200);assert.deepEqual((await done.json()).deleted,['src']);assert.equal(await fs.readFile(path.join(recovery,'src','nested','demo.txt'),'utf8'),'changed');assert.equal(await fs.readFile(path.join(project.location,'keep.txt'),'utf8'),'keep me');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));const real=await fs.realpath(root);assert.equal(path.dirname(real).toLowerCase(),path.resolve(os.tmpdir()).toLowerCase());await fs.rm(real,{recursive:true,force:true})}
});
