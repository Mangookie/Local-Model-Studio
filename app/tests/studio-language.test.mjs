import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createStudioLanguage} from '../studio-language.mjs';
import {translateStudioError,studioErrorMessageCount} from '../studio-locale-messages.mjs';
import {createFileLibrary,readLibraryMediaAttachment,ensureExchangeRoots} from '../file-exchange.mjs';
import {createProjectWorkspace} from '../project-workspace.mjs';
import http from 'node:http';
const base=await fs.realpath(os.tmpdir());
async function fixture(t){
 const root=await fs.mkdtemp(path.join(base,'studio-language-test-')),data=path.join(root,'data');await fs.mkdir(data);
 t.after(async()=>{const real=await fs.realpath(root);assert.equal(path.dirname(real),base);assert.ok(path.basename(real).startsWith('studio-language-test-'));await fs.rm(real,{recursive:true,force:true})});
 return {root,data};
}
test('first language selection is atomic, persistent, validated and immutable',async t=>{
 const {data}=await fixture(t),s=await createStudioLanguage(data);
 assert.deepEqual(s.state(true),{language:null,configured:false,canChoose:true,default:'en'});assert.equal(s.state(false).canChoose,false);
 assert.deepEqual(await fs.readdir(data),[]);
 for(const value of [null,{},'en',{language:'EN'},{language:'ru',anything:1},{language:'../en'}])await assert.rejects(s.choose(value),{status:400});
 const outcomes=await Promise.allSettled([s.choose({language:'en'}),s.choose({language:'ru'})]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(outcomes.filter(x=>x.status==='rejected'&&x.reason.status===409).length,1);
 const saved=JSON.parse(await fs.readFile(path.join(data,'studio-language.json'),'utf8'));
 assert.equal(saved.version,1);assert.equal(saved.language,s.current());
 const next=await createStudioLanguage(data);assert.deepEqual(next.state(true),{language:s.current(),configured:true,canChoose:false,default:'en'});
 const original=await fs.readFile(path.join(data,'studio-language.json'));await assert.rejects(next.choose({language:'en'}),{status:409});
 assert.deepEqual(await fs.readFile(path.join(data,'studio-language.json')),original);assert.deepEqual(await fs.readdir(data),['studio-language.json']);
});
test('damaged language record is not silently reset',async t=>{
 const {data}=await fixture(t),file=path.join(data,'studio-language.json');await fs.writeFile(file,'damaged');
 const s=await createStudioLanguage(data);assert.throws(()=>s.state(true),{status:503});await assert.rejects(s.choose({language:'en'}),{status:503});
 assert.equal(await fs.readFile(file,'utf8'),'damaged');
});
test('English installation creates localized library categories and preserves Russian references after rename',{timeout:180000},async t=>{
 const {root}=await fixture(t);await ensureExchangeRoots(root);
 const directory=path.join(root,'Files To(or)Frow Local Model','Files');
 await fs.mkdir(path.join(directory,'Изображения'));await fs.writeFile(path.join(directory,'Изображения','old.png'),'old fixture');
 await fs.mkdir(path.join(directory,'Документы'));await fs.writeFile(path.join(directory,'Документы','same.txt'),'old text');
 await fs.mkdir(path.join(directory,'Documents'));await fs.writeFile(path.join(directory,'Documents','same.txt'),'new text');
 let locale=null;
 const library=createFileLibrary({root,json:(r,status,v)=>{r.writeHead(status,{'content-type':'application/json'});r.end(JSON.stringify(v))},body:async req=>JSON.parse(await new Promise(resolve=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>resolve(b))})),getLanguage:()=>locale});
 const server=http.createServer(async(req,res)=>{try{await library(req,res,new URL(req.url,'http://localhost'))}catch(e){if(!res.headersSent){res.writeHead(e.status||500,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}else res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))});
 const url='http://127.0.0.1:'+server.address().port;
 const upload=(name,category='auto')=>fetch(url+'/v1/file-library/upload?category='+encodeURIComponent(category)+'&name='+encodeURIComponent(name),{method:'POST',headers:{'content-type':'application/octet-stream'},body:'new fixture'});
 assert.equal((await upload('initial.txt')).status,409);
 locale='en';const result=await library.localize(locale);
 assert.equal(result.renamed,1);assert.equal(result.created,4);assert.equal(result.preserved,1);
 assert.equal(await fs.readFile(path.join(directory,'Images','old.png'),'utf8'),'old fixture');
 await assert.rejects(fs.stat(path.join(directory,'Изображения')),{code:'ENOENT'});
 assert.equal(await fs.readFile(path.join(directory,'Документы','same.txt'),'utf8'),'old text');
 assert.equal(await fs.readFile(path.join(directory,'Documents','same.txt'),'utf8'),'new text');
 const original=await readLibraryMediaAttachment(root,{storage:'library',category:'Изображения',name:'old.png',kind:'image',size:11});
 assert.equal(original.toString(),'old fixture');
 const download=await fetch(url+'/v1/file-library/download?category='+encodeURIComponent('Изображения')+'&name=old.png');
 assert.equal(download.status,200);assert.equal(await download.text(),'old fixture');
 const aliasCreation=await fetch(url+'/v1/file-library/category',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Изображения'})});assert.equal(aliasCreation.status,409);
 const response=await upload('automatic.txt');assert.equal(response.status,201);assert.equal((await response.json()).category,'Documents');
 assert.equal(await fs.readFile(path.join(directory,'Documents','automatic.txt'),'utf8'),'new fixture');
 const again=await library.localize(locale);assert.equal(again.renamed,0);assert.equal(again.created,0);assert.equal(again.preserved,1);
});
test('new Russian categories and English rules are materialized only after the locale is selected',{timeout:180000},async t=>{
 const {root,data}=await fixture(t);await ensureExchangeRoots(root);
 let locale=null;
 const library=createFileLibrary({root,json:()=>{},body:async()=>{},getLanguage:()=>locale});
 const directory=path.join(root,'Files To(or)Frow Local Model','Files');
 assert.deepEqual(await fs.readdir(directory),[]);
 locale='ru';assert.equal((await library.localize(locale)).created,6);
 assert.deepEqual((await fs.readdir(directory)).sort(),['Архивы','Аудио','Видео','Документы','Другие','Изображения'].sort());
 const json=(_r,status,value)=>({status,...value}),body=async req=>req.value;
 locale=null;const w=createProjectWorkspace({root,json,body,getLanguage:()=>locale});await w.init();
 const pointer=path.join(data,'project-knowledge','current.json');await assert.rejects(fs.stat(pointer),{code:'ENOENT'});
 locale='en';await w.init();
 const rules=await w.handle({method:'GET'},{},new URL('/v1/knowledge/rules','http://localhost'));
 assert.match(rules.rules,/^# Local AI Studio general rules\n\nAnswer/);
 assert.equal(await fs.readFile(path.join(data,'project-knowledge','AGENTS.md'),'utf8'),rules.rules);
 const p=await w.handle({method:'POST',value:{name:'Example Project'}},{},new URL('/v1/projects/create','http://localhost'));
 assert.equal(p.status,201);assert.equal(p.origin.name,'Studio Host');assert.deepEqual((await fs.readdir(p.workspaceLocation)).sort(),['Data','Project']);
 // Existing saved rules remain the user's own material; a locale never rewrites them.
 locale='ru';await w.init();assert.equal(await fs.readFile(path.join(data,'project-knowledge','AGENTS.md'),'utf8'),rules.rules);
});

test('known Studio errors localize while arbitrary user and provider messages remain untouched',()=>{
 assert.ok(studioErrorMessageCount>=450);
 assert.equal(translateStudioError('Требуется ключ доступа','en'),'Access key required.');
 assert.equal(translateStudioError('Требуется ключ доступа','ru'),'Требуется ключ доступа');
 const custom='Мой проект, пользовательский текст';
 assert.equal(translateStudioError(custom,'en'),custom);
});
