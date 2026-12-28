import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createProjectWorkspace} from '../project-workspace.mjs';

test('project skills live inside authorized physical folders; old version migrates without removing source',{timeout:180000},async()=>{
 const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'studio-project-skills-'));
 const json=(r,code,value)=>{r.writeHead(code,{'content-type':'application/json'});r.end(JSON.stringify(value))},body=async req=>{const chunks=[];for await(const c of req)chunks.push(c);return JSON.parse(Buffer.concat(chunks).toString('utf8'))};
 const workspace=createProjectWorkspace({root,json,body}),server=http.createServer(async(req,res)=>{try{await workspace.handle(req,res,new URL(req.url,'http://localhost'))}catch(e){json(res,e.status||500,{error:e.message})}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
 const call=async(endpoint,method='GET',input)=>{const r=await fetch(url+endpoint,{method,headers:{'content-type':'application/json'},body:input===undefined?undefined:JSON.stringify(input)});return {status:r.status,...await r.json()}};
 try{
  const a=await call('/v1/projects/create','POST',{name:'First project'}),b=await call('/v1/projects/create','POST',{name:'Second project'});assert.equal(a.status,201);assert.equal(b.status,201);
  const physical=path.join(a.workspaceLocation,'Data','Skills'),legacy=path.join(root,'data','project-registry',a.id,'project-skills'),revision='11111111-1111-4111-8111-111111111111',legacyFiles=path.join(legacy,'versions',revision,'skills');
  assert.equal(JSON.parse(await fs.readFile(path.join(physical,'format.json'),'utf8')).projectId,a.id);
  await fs.mkdir(legacyFiles,{recursive:true});await fs.writeFile(path.join(legacyFiles,'alpha.md'),'Legacy project-specific alpha instruction');
  await fs.writeFile(path.join(legacy,'current.json'),JSON.stringify({revision:3,version:revision,skills:['alpha.md']}));
  const scoped='/v1/projects/skills?project='+a.id;
  const migrated=await call(scoped);assert.equal(migrated.revision,3);assert.equal(migrated.skills[0].content,'Legacy project-specific alpha instruction');
  const pointer=JSON.parse(await fs.readFile(path.join(physical,'current.json'),'utf8'));
  assert.equal(pointer.payload.revision,3);assert.equal(await fs.readFile(path.join(physical,'alpha.md'),'utf8'),migrated.skills[0].content);assert.ok(!(await fs.readdir(physical)).includes('versions'));
  assert.equal(await fs.readFile(path.join(legacyFiles,'alpha.md'),'utf8'),migrated.skills[0].content,'old stored copy is preserved');
  const changed=await call(scoped,'PUT',{revision:3,skills:[{name:'alpha.md',content:'New physical project alpha instruction'}]});assert.equal(changed.revision,4);
  assert.equal((await call(scoped,'PUT',{revision:3,skills:[]})).status,409);
  assert.equal((await call('/v1/projects/files?project='+a.id)).files.length,0);
  assert.equal((await call('/v1/projects/read?project='+a.id+'&path=../Data/Skills/current.json')).status,400);
  assert.ok((await workspace.context({projectId:a.id,prompt:'alpha'})).guidance.includes('New physical project alpha'));
  assert.ok(!(await workspace.context({projectId:b.id,prompt:'alpha'})).guidance.includes('New physical project alpha'));
  assert.ok(!(await workspace.context({prompt:'alpha'})).guidance.includes('New physical project alpha'));
  const empty=await call(scoped,'PUT',{revision:4,skills:[]});assert.equal(empty.revision,5);assert.deepEqual((await call(scoped)).skills,[],'removed skill does not reappear from legacy backup');
  const linkedDir=path.join(root,'Projects','Workspaces','Existing'),collision=path.join(linkedDir,'.studio-skills');
  await fs.mkdir(collision,{recursive:true});await fs.writeFile(path.join(collision,'unrelated.txt'),'do not touch');
  const linked=await call('/v1/projects/link','POST',{folder:'Existing'});assert.equal(linked.status,201);
  assert.equal((await call('/v1/projects/skills?project='+linked.id)).status,409);
  assert.equal(await fs.readFile(path.join(collision,'unrelated.txt'),'utf8'),'do not touch');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));const real=await fs.realpath(root);assert.equal(path.dirname(real),base);assert.ok(path.basename(real).startsWith('studio-project-skills-'));await fs.rm(real,{recursive:true,force:true})}
});
