import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createPlanner,createPlannerStore,nextPlannerOccurrence,plannerSchedule,extractPlannerDate} from '../agent-planner-store.mjs';
const uuid=()=>crypto.randomUUID();
async function fixture(fn){const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-planner-unit-'));try{await fn(root)}finally{const actual=await fs.realpath(root);assert.equal(path.dirname(actual),await fs.realpath(os.tmpdir()));assert.ok(path.basename(actual).startsWith('studio-planner-unit-'));await fs.rm(actual,{recursive:true,force:true})}}
async function make(store,change){const s=await store.get();return store.change({expectedRevision:s.revision,...change})}
test('encrypted CRUD, exact CAS, archive, restart and owner-only API',()=>fixture(async root=>{
 let store=createPlannerStore({dataDirectory:root});let s=await make(store,{op:'createNote',title:'Private note',content:'SECRET_NOTE_FIXTURE'});const n=s.notes[0];assert.equal(n.archived,false);await assert.rejects(store.change({expectedRevision:0,op:'updateNote',id:n.id,content:'stale'}),e=>e.status===409);s=await make(store,{op:'updateNote',id:n.id,content:'SECRET_UPDATED_FIXTURE'});assert.equal(s.notes[0].content,'SECRET_UPDATED_FIXTURE');
 const start=Date.UTC(2027,0,1,10);s=await make(store,{op:'createCalendar',title:'Calendar fixture',content:'private calendar',start,end:start+1800000});assert.equal(s.calendar[0].start,start);
 s=await make(store,{op:'archiveNote',id:n.id});assert.equal(s.notes[0].archived,true);store=createPlannerStore({dataDirectory:root});assert.equal((await store.get()).notes[0].content,'SECRET_UPDATED_FIXTURE');
 const bytes=await fs.readFile(path.join(root,'agent-planner','planner.enc'));assert.equal(bytes.includes(Buffer.from('SECRET_UPDATED_FIXTURE')),false);assert.equal(bytes.includes(Buffer.from('private calendar')),false);
 const p=createPlanner({dataDirectory:root,json:(_,status,value)=>({status,value}),body:req=>req.input}),get=principal=>p.handle({method:'GET'},{},new URL('http://localhost/v1/planner'),principal);
 assert.equal((await get(null)).status,403);assert.equal((await get({type:'device'})).status,403);assert.equal((await get({type:'owner'})).status,200);
}));
test('interval coalesces missed times; pause/resume; deterministic reminder and calendar; duplicate manual run',()=>fixture(async root=>{
 let now=Date.UTC(2027,0,1,10),planner=createPlanner({dataDirectory:root,now:()=>now});const store=planner.store;
 let s=await make(store,{op:'createTask',title:'Reminder fixture',enabled:true,schedule:{type:'interval',intervalMinutes:5},action:{kind:'reminder',text:'Turn reminder'}});const id=s.tasks[0].id;assert.equal(s.tasks[0].nextAt,now+300000);now+=18*60000;await planner.tick();s=await store.get();assert.equal(s.runs.length,1);assert.equal(s.runs[0].status,'done');assert.equal(s.notes[0].kind,'reminder');assert.equal(s.tasks[0].nextAt,Date.UTC(2027,0,1,10,20));await planner.tick();assert.equal((await store.get()).runs.length,1);
 s=await make(store,{op:'updateTask',id,enabled:false});assert.equal(s.tasks[0].nextAt,null);now+=60*60000;await planner.tick();assert.equal((await store.get()).runs.length,1);s=await make(store,{op:'updateTask',id,enabled:true});assert.equal(s.tasks[0].nextAt,now+300000);
 s=await make(store,{op:'createTask',title:'Calendar fixture',schedule:{type:'manual'},action:{kind:'calendar',text:'Meeting',durationMinutes:45,offsetMinutes:10}});const t=s.tasks.at(-1),rid=uuid();let r=await store.manual({expectedRevision:s.revision,taskId:t.id,runId:rid,content:'Agenda'});assert.equal(r.run.status,'queued');let d=await store.manual({expectedRevision:s.revision,taskId:t.id,runId:rid,content:'Agenda'});assert.equal(d.run.id,rid);await assert.rejects(store.manual({expectedRevision:s.revision,taskId:t.id,runId:rid,content:'Changed'}),e=>e.status===409);await planner.tick();s=await store.get();assert.equal(s.calendar[0].start,now+10*60000);assert.equal(s.calendar[0].end,s.calendar[0].start+45*60000);assert.match(s.calendar[0].content,/Agenda/);assert.equal(s.runs.filter(r=>r.id===rid).length,1)
}));
test('daily IANA time skips spring-forward gap and executes fall-back occurrence only once per local day',()=>{
 const s={type:'daily',time:'02:30',timezone:'Europe/Berlin'};
 assert.equal(nextPlannerOccurrence(s,Date.UTC(2027,2,27,22)),Date.UTC(2027,2,29,0,30)); // Mar 28 02:30 does not exist
 const first=nextPlannerOccurrence(s,Date.UTC(2027,9,30,22));assert.equal(first,Date.UTC(2027,9,31,0,30));const next=nextPlannerOccurrence(s,first,{previous:first});assert.equal(next,Date.UTC(2027,10,1,1,30));
 assert.throws(()=>plannerSchedule({type:'daily',time:'25:00',timezone:'bad'}));assert.throws(()=>plannerSchedule({type:'interval',intervalMinutes:1}));
});
test('exact browser scope, owner-only event origin boundary, replay protection, local summary and no-matching event no mutation',()=>fixture(async root=>{
 let called=0;const planner=createPlanner({dataDirectory:root,canRunSummary:()=>true,summarize:async({text,signal})=>{assert.equal(signal.aborted,false);called++;assert.match(text,/SYNTHETIC_BROWSER_EVENT/);return 'Local synthetic summary'}});
 const store=planner.store,scope=uuid();let s=await make(store,{op:'createTask',title:'Browser scope fixture',schedule:{type:'event',origin:'browser',scope},action:{kind:'summary',text:'Explicit selected input only'}});const before=s.revision,id=uuid();let no=await planner.ingestBrowserEvent({eventId:id,scope:uuid(),content:'unmatched'});assert.deepEqual(no,{matched:0,accepted:false});assert.equal((await store.get()).revision,before);
 await assert.rejects(store.event({expectedRevision:before,eventId:id,origin:'browser',scope,content:'forged direct endpoint'}),e=>e.status===400);
 let result=await planner.ingestBrowserEvent({eventId:id,scope,content:'SYNTHETIC_BROWSER_EVENT'});assert.deepEqual(result,{matched:1,accepted:true});await new Promise(r=>setTimeout(r,150));await planner.tick();s=await store.get();assert.equal(s.runs.length,1);assert.equal(s.notes[0].content,'Local synthetic summary');assert.equal(called,1);
 result=await planner.ingestBrowserEvent({eventId:id,scope,content:'SYNTHETIC_BROWSER_EVENT'});assert.equal(result.matched,1);await planner.tick();assert.equal((await store.get()).runs.length,1);await assert.rejects(planner.ingestBrowserEvent({eventId:id,scope,content:'changed'}),e=>e.status===409);
 s=await make(store,{op:'updateTask',id:s.tasks[0].id,enabled:false});result=await planner.ingestBrowserEvent({eventId:uuid(),scope,content:'new'});assert.equal(result.matched,0);assert.equal((await store.get()).runs.length,1)
}));
test('cancel queued work, interrupted running recovery, no external action kinds and encrypted corruption fails closed',()=>fixture(async root=>{
 let store=createPlannerStore({dataDirectory:root});let s=await make(store,{op:'createTask',title:'Summary fixture',schedule:{type:'manual'},action:{kind:'summary',text:'Synthetic'}});const id=s.tasks[0].id,runId=uuid();await store.manual({expectedRevision:s.revision,taskId:id,runId});let claimed=await store.claim({summaries:true});assert.equal(claimed.status,'running');store=createPlannerStore({dataDirectory:root});s=await store.recover();assert.equal(s.runs[0].status,'queued');s=await store.cancel({expectedRevision:s.revision,runId});assert.equal(s.runs[0].status,'cancelled');assert.equal(await store.claim({summaries:true}),null);
 await assert.rejects(make(store,{op:'createTask',title:'Forbidden',schedule:{type:'manual'},action:{kind:'shell',text:'command'}}),e=>e.status===400);
 const file=path.join(root,'agent-planner','planner.enc'),bytes=await fs.readFile(file);bytes[bytes.length-1]^=1;await fs.writeFile(file,bytes);await assert.rejects(store.get(),e=>e.status===500);assert.deepEqual(await fs.readFile(file),bytes)
}));

test('explicit date extraction: valid timezone/date/time, date-only all-day, and ambiguous/invalid/DST rejected',()=>{
 const timed=extractPlannerDate('Встреча 2027-01-15 в 14:30','Asia/Yekaterinburg',45);assert.equal(timed.ok,true);assert.equal(timed.start,Date.UTC(2027,0,15,9,30));assert.equal(timed.end-timed.start,45*60000);assert.equal(timed.localDate,'2027-01-15');assert.equal(timed.localTime,'14:30');assert.equal(timed.allDay,false);
 const day=extractPlannerDate('Срок сдачи: 28.03.2027','Europe/Berlin');assert.equal(day.ok,true);assert.equal(day.allDay,true);assert.equal(day.localDate,'2027-03-28');assert.equal(day.end-day.start,23*3600000);
 for(const bad of ['Срок завтра', '29.02.2027','2027-02-31','2027-01-10 и 12.01.2027','2027-01-10 25:00','2027-01-10 в 9','2027-01-10T12:15Z','2027-03-28 02:30','2027-10-31 02:30'])assert.equal(extractPlannerDate(bad,'Europe/Berlin').ok,false,bad);
});
test('date action creates exact calendar and original source note; ambiguous source only note and error, no duplicate execution',()=>fixture(async root=>{
 const planner=createPlanner({dataDirectory:root}),store=planner.store,scope=uuid();let s=await make(store,{op:'createTask',title:'Deadline from event',schedule:{type:'event',origin:'browser',scope},action:{kind:'calendarText',timezone:'Asia/Yekaterinburg',durationMinutes:30,text:''}});const taskId=s.tasks[0].id;
 const one='Встреча 2027-01-15 14:30. Принести материалы.';await planner.ingestBrowserEvent({eventId:uuid(),scope,content:one});await new Promise(r=>setTimeout(r,150));await planner.tick();s=await store.get();assert.equal(s.calendar.length,1);assert.equal(s.calendar[0].start,Date.UTC(2027,0,15,9,30));assert.equal(s.calendar[0].allDay,false);assert.equal(s.notes[0].content,one);assert.equal(s.runs[0].status,'done');
 const ambiguous='Выбрать 15.01.2027 или 16.01.2027.';const eventId=uuid();await planner.ingestBrowserEvent({eventId,scope,content:ambiguous});await new Promise(r=>setTimeout(r,150));await planner.tick();s=await store.get();assert.equal(s.calendar.length,1);assert.equal(s.notes.length,2);assert.equal(s.notes[1].content,ambiguous);assert.equal(s.runs[0].status,'error');assert.match(s.runs[0].error,/несколько дат/);assert.equal(s.runs[0].resultId,s.notes[1].id);
 await planner.ingestBrowserEvent({eventId,scope,content:ambiguous});await planner.tick();s=await store.get();assert.equal(s.notes.length,2);assert.equal(s.calendar.length,1);
 await assert.rejects(make(store,{op:'updateTask',id:taskId,schedule:{type:'daily',time:'09:00',timezone:'Asia/Yekaterinburg'}}),e=>e.status===400);
}));
