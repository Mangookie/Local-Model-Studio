import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const base=await fs.realpath(os.tmpdir());
const powerShell=path.join(process.env.WINDIR||'C:/Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const source=new URL('../../scripts/maintenance/Migrate-LocalRuntime.ps1',import.meta.url);
async function fixture(t){
 const root=await fs.mkdtemp(path.join(base,'studio-runtime-layout-')),script=path.join(root,'scripts','maintenance','Migrate-LocalRuntime.ps1');
 await fs.mkdir(path.dirname(script),{recursive:true});await fs.copyFile(source,script);
 t.after(async()=>{assert.equal(path.dirname(await fs.realpath(root)),base);assert.ok(path.basename(root).startsWith('studio-runtime-layout-'));await fs.rm(root,{recursive:true,force:true})});
 return {root,run:()=>spawnSync(powerShell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script],{encoding:'utf8',windowsHide:true,timeout:30000})};
}
test('legacy runtime migrates without redownload; repeat and clean setup are no-ops',{skip:process.platform!=='win32',timeout:60000},async t=>{
 const {root,run}=await fixture(t);assert.equal(run().status,0);await assert.rejects(fs.stat(path.join(root,'local-ai')),{code:'ENOENT'});
 for(const folder of ['models','tools','downloads']){await fs.mkdir(path.join(root,folder));await fs.writeFile(path.join(root,folder,'fixture.dat'),folder)}
 const migrated=run();assert.equal(migrated.status,0,migrated.stderr);
 for(const [old,dest] of [['models','models'],['tools','tools'],['downloads','install-cache']]){await assert.rejects(fs.stat(path.join(root,old)),{code:'ENOENT'});assert.equal(await fs.readFile(path.join(root,'local-ai',dest,'fixture.dat'),'utf8'),old)}
 assert.equal(run().status,0);
});
test('migration refuses a collision with any pre-existing directory',{skip:process.platform!=='win32',timeout:60000},async t=>{
 const {root,run}=await fixture(t);
 await fs.mkdir(path.join(root,'models'));await fs.mkdir(path.join(root,'local-ai','models'),{recursive:true});
 await fs.writeFile(path.join(root,'models','fixture.dat'),'old');await fs.writeFile(path.join(root,'local-ai','models','fixture.dat'),'new');
 assert.notEqual(run().status,0);assert.equal(await fs.readFile(path.join(root,'models','fixture.dat'),'utf8'),'old');assert.equal(await fs.readFile(path.join(root,'local-ai','models','fixture.dat'),'utf8'),'new');
});
test('public guide, design, security documents and runtime Modelfile paths are present',async()=>{
 const root=new URL('../../',import.meta.url);
 for(const f of ['docs/USER-GUIDE.md','docs/DESIGN.md','docs/SECURITY.md'])assert.ok((await fs.stat(new URL(f,root))).size>100);
 const modelfile=await fs.readFile(new URL('local-ai/config/models/Qwen3.8.Modelfile',root),'utf8');assert.match(modelfile,/^FROM \.\.\/\.\.\/models\//m);
});
