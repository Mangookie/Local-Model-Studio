import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createProjectWorkspace} from '../project-workspace.mjs';
const id='11111111-1111-4111-8111-111111111111';
const fixture=async ()=>{const base=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(base,'studio-registry-layout-'));return {base,root}};
function workspace(root){return createProjectWorkspace({root,json:(_res,status,value)=>({status,...value}),body:async req=>req.value})}
async function call(w,url,method='GET',value){return w.handle({method,value},{},new URL(url,'http://localhost'))}
async function cleanup(base,root){assert.equal(path.dirname(await fs.realpath(root)),base);assert.ok(path.basename(root).startsWith('studio-registry-layout-'));await fs.rm(root,{recursive:true,force:true})}
test('legacy registry and global rules migrate intact, new projects keep registry out of Projects',{timeout:180000},async()=>{
 const {base,root}=await fixture(),projects=path.join(root,'Projects'),old=path.join(projects,id),shared=path.join(projects,'_shared'),actual=path.join(projects,'Workspaces','Existing'),registry=path.join(root,'data','project-registry'),knowledge=path.join(root,'data','project-knowledge');
 try{
  await fs.mkdir(path.join(old,'metadata-history'),{recursive:true});await fs.mkdir(shared,{recursive:true});await fs.mkdir(actual,{recursive:true});
  const metadata=JSON.stringify({id,name:'Existing',workspace:'Existing',revision:4,pinned:true,updated:new Date().toISOString()});
  await fs.writeFile(path.join(old,'project.json'),metadata);await fs.writeFile(path.join(old,'metadata-history','previous.json'),'synthetic backup');await fs.writeFile(path.join(actual,'note.txt'),'working material');
  const rules='Synthetic rules',snapshot=JSON.stringify({layout:'flat-v2',payload:{revision:7,rules,skills:[]}});
  await fs.writeFile(path.join(shared,'current.json'),snapshot);await fs.writeFile(path.join(shared,'AGENTS.md'),rules);
  const w=workspace(root);await w.init();
  assert.deepEqual(await fs.readdir(projects),['Workspaces']);
  assert.equal(await fs.readFile(path.join(registry,id,'project.json'),'utf8'),metadata);
  assert.equal(await fs.readFile(path.join(registry,id,'metadata-history','previous.json'),'utf8'),'synthetic backup');
  assert.equal(await fs.readFile(path.join(knowledge,'current.json'),'utf8'),snapshot);
  assert.equal((await call(w,'/v1/knowledge/rules')).rules,rules);
  const list=await call(w,'/v1/projects');assert.equal(list.projects[0].id,id);assert.equal(list.projects[0].location,actual);assert.equal(list.projects[0].revision,4);
  assert.equal((await w.readProject(id,'note.txt')).content,'working material');
  const next=await call(w,'/v1/projects/create','POST',{name:'New project'});assert.equal(next.status,201);assert.ok(await fs.stat(path.join(registry,next.id,'project.json')));
  assert.deepEqual((await fs.readdir(next.workspaceLocation)).sort(),['Data','Project']);assert.deepEqual(await fs.readdir(projects),['Workspaces']);
  const restarted=workspace(root);await restarted.init();assert.equal((await call(restarted,'/v1/projects')).projects.length,2);
 }finally{await cleanup(base,root)}
});
test('migration conflict preserves both old and new registries',{timeout:60000},async()=>{
 const {base,root}=await fixture(),old=path.join(root,'Projects',id),newDir=path.join(root,'data','project-registry',id);
 try{
  for(const [dir,name] of [[old,'Old'],[newDir,'New']]){await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'project.json'),JSON.stringify({id,name,updated:new Date().toISOString()}))}
  await assert.rejects(workspace(root).init(),{status:409});assert.equal(JSON.parse(await fs.readFile(path.join(old,'project.json'),'utf8')).name,'Old');assert.equal(JSON.parse(await fs.readFile(path.join(newDir,'project.json'),'utf8')).name,'New');
 }finally{await cleanup(base,root)}
});
