import test from 'node:test';import assert from 'node:assert/strict';import {runSemanticSearch} from '../semantic-search.mjs';
test('semantic search ranks only authorized selected project text and discloses scope',async()=>{
 const calls=[];const projectWorkspace={listProjectFiles:async(id)=>{assert.equal(id,'project');return {files:[{path:'a.txt'},{path:'b.txt'}]}},readProject:async(id,path)=>{calls.push(path);return {content:path==='a.txt'?'hello project':'mathematics'}}};
 const result=await runSemanticSearch({input:{projectId:'project',query:'mathematics'},job:{controller:new AbortController()},projectWorkspace,embed:async(input)=>{assert.equal(input[0],'mathematics');return {embeddings:[[1,0],[0,1],[1,0]]}}});
 assert.equal(result.matches[0].path,'b.txt');assert.equal(result.scope.scanned,2);assert.equal(calls.length,2);
});
test('bounded files, denied paths and cancellation',async()=>{
 const controller=new AbortController();let reads=0;
 const ws={listProjectFiles:async()=>({files:Array.from({length:50},(_,i)=>({path:'file'+i+'.txt'}))}),readProject:async()=>{reads++;if(reads===1)throw Object.assign(Error('denied'),{status:403});return {content:'a long text '.repeat(400)}}};
 const result=await runSemanticSearch({input:{projectId:'p',query:'text'},job:{controller},projectWorkspace:ws,embed:async(input)=>{assert.ok(input.length<=49);return {embeddings:input.map(()=>[1,0])}}});
 assert.equal(reads,24);assert.equal(result.scope.scanned,23);assert.equal(result.scope.omitted,27);assert.ok(result.scope.partialFiles>0);
 controller.abort();await assert.rejects(runSemanticSearch({input:{projectId:'p',query:'q'},job:{controller},projectWorkspace:ws,embed:async()=>{throw Error('must not call')}}),{name:'AbortError'});
});
