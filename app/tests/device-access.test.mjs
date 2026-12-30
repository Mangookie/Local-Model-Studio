import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createDeviceAccess} from '../device-access.mjs';

async function fixture(t){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'studio-device-test-'));
 t.after(async()=>{for(const n of await fs.readdir(folder))await fs.unlink(path.join(folder,n));await fs.rmdir(folder)});
 let now=1_000_000;
 const make=()=>createDeviceAccess({dataDirectory:folder,json:(_,status,value)=>({status,value}),body:async req=>req.input,clock:()=>now});
 const access=await make();
 const call=(instance,method,endpoint,input=null,principal={type:'owner'},localOwner=true)=>instance.handle({method,input},{},new URL(endpoint,'http://127.0.0.1'),principal,{localOwner});
 return {folder,access,make,call,advance:n=>{now+=n}};
}
const auth=(a,key)=>a.authorize({headers:{authorization:'Bearer '+key}});
test('device key is unique, one-time, salted at rest; observed activity and revocation survive restart',async t=>{
 const {folder,access,make,call,advance}=await fixture(t);
 const first=await call(access,'POST','/v1/devices',{name:'Мой ноутбук',kind:'laptop'});
 assert.equal(first.status,201);const {key,device}=first.value;assert.match(key,/^[0-9a-f]{64}$/);assert.equal(device.lastSeenAt,null);
 const second=await call(access,'POST','/v1/devices',{name:'Мой телефон',kind:'phone'});assert.notEqual(key,second.value.key);
 const disk=await fs.readFile(path.join(folder,'devices.json'),'utf8');
 assert.equal(disk.includes(key)||disk.includes(second.value.key),false);
 const saved=JSON.parse(disk).devices;assert.notEqual(saved[0].salt,saved[1].salt);assert.notEqual(saved[0].digest,key);
 const principal=auth(access,key);assert.deepEqual(principal,{type:'device',id:device.id});
 await access.flush();
 const own=await call(access,'GET','/v1/devices',null,principal,false);assert.equal(own.value.role,'device');assert.equal(own.value.device.lastSeenAt,1_000_000);assert.equal(own.value.devices,undefined);
 const list=await call(access,'GET','/v1/devices');assert.equal(list.value.devices.length,2);
 assert.equal(JSON.stringify(list).includes(key)||JSON.stringify(list).includes('salt')||JSON.stringify(list).includes('digest'),false);
 advance(60_000);auth(access,key);await access.flush();assert.equal((await call(access,'GET','/v1/devices',null,principal,false)).value.device.lastSeenAt,1_000_000);
 advance(300_000);auth(access,key);await access.flush();assert.equal((await call(access,'GET','/v1/devices',null,principal,false)).value.device.lastSeenAt,1_360_000);
 const renamed=await call(access,'PATCH','/v1/devices/'+device.id,{name:'Ноутбук дома',kind:'desktop'});assert.equal(renamed.value.device.name,'Ноутбук дома');
 let restarted=await make();assert.deepEqual(auth(restarted,key),principal);assert.equal((await call(restarted,'GET','/v1/devices',null,principal,false)).value.device.kind,'desktop');
 await restarted.flush();assert.equal((await call(restarted,'DELETE','/v1/devices/'+device.id)).status,200);assert.equal(auth(restarted,key),null);assert.ok(auth(restarted,second.value.key));await restarted.flush();
 restarted=await make();assert.equal(auth(restarted,key),null);assert.ok(auth(restarted,second.value.key));await restarted.flush();
});
test('only direct owner can change devices; paired device sees only itself and cannot escalate',async t=>{
 const {access,call}=await fixture(t);const result=await call(access,'POST','/v1/devices',{name:'Phone',kind:'phone'});const d=auth(access,result.value.key);
 for(const method of ['POST','PATCH','DELETE']){
  const route=method==='POST'?'/v1/devices':'/v1/devices/'+d.id;
  await assert.rejects(call(access,method,route,{name:'Other',kind:'desktop'},d,true),e=>e.status===403);
  await assert.rejects(call(access,method,route,{name:'Other',kind:'desktop'},{type:'owner'},false),e=>e.status===403);
 }
 assert.equal((await call(access,'GET','/v1/devices',null,{type:'owner'},false)).value.canManage,false);
 assert.equal((await call(access,'GET','/v1/devices',null,d,false)).value.canManage,false);
 assert.equal(auth(access,crypto.randomBytes(32).toString('hex')),null);
 assert.equal(auth(access,'invalid'),null);await access.flush();
});
test('validation rejects injected fields, controls and oversize names without writing',async t=>{
 const {folder,access,call}=await fixture(t);
 for(const input of [{name:'a\nb',kind:'laptop'},{name:'a'.repeat(61),kind:'desktop'},{name:'',kind:'tablet'},{name:'A',kind:'unknown'},{name:'A',kind:'phone',key:'redacted'},null,[]]){
  await assert.rejects(call(access,'POST','/v1/devices',input),e=>e.status===400);
 }
 assert.deepEqual(await fs.readdir(folder),[]);
});
test('coincident create and revoke are serialized; damaged registry fails closed',async t=>{
 const {folder,access,make,call}=await fixture(t);
 const devices=await Promise.all(Array.from({length:6},(_,i)=>call(access,'POST','/v1/devices',{name:'Device '+i,kind:'other'})));
 assert.equal((await call(access,'GET','/v1/devices')).value.devices.length,6);
 await Promise.all(devices.map(x=>call(access,'DELETE','/v1/devices/'+x.value.device.id)));
 assert.equal((await call(access,'GET','/v1/devices')).value.devices.length,0);
 await fs.writeFile(path.join(folder,'devices.json'),'{"version":1,"devices":[{"invalid":true}]}');
 const broken=await make();assert.equal(auth(broken,devices[0].value.key),null);await assert.rejects(call(broken,'GET','/v1/devices'),e=>e.status===503);
});


test('companion key scope is immutable and survives restart',async t=>{
 const {access,make,call,folder}=await fixture(t);
 const row=await call(access,'POST','/v1/devices',{name:'Browser',kind:'browser-companion'});
 const {key,device}=row.value;
 assert.equal(device.scope,'companion');assert.deepEqual(auth(access,key),{type:'companion',id:device.id});
 await access.flush();assert.ok(!(await fs.readFile(path.join(folder,'devices.json'),'utf8')).includes(key));
 await assert.rejects(call(access,'PATCH','/v1/devices/'+device.id,{name:'Browser',kind:'desktop'}),e=>e.status===400);
 const normal=await call(access,'POST','/v1/devices',{name:'PC',kind:'desktop'});
 await assert.rejects(call(access,'PATCH','/v1/devices/'+normal.value.device.id,{name:'PC',kind:'browser-companion'}),e=>e.status===400);
 const restarted=await make();assert.deepEqual(auth(restarted,key),{type:'companion',id:device.id});await restarted.flush();
 await call(restarted,'DELETE','/v1/devices/'+device.id);assert.equal(auth(restarted,key),null);
});
