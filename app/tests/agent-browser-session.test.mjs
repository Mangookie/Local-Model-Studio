import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {browserSession,ownsCall,requireOwnedCall,scopedDialog} from '../agent-browser-session.mjs';
test('random browser capability is scoped to authenticated principal and legacy owner only sees completed legacy calls',()=>{
 const token=crypto.randomBytes(32).toString('hex'),req={headers:{'x-studio-browser-session':token}},owner={type:'owner'},other={type:'device',id:'fixture'};
 const a=browserSession(req,owner,{required:true}),b=browserSession(req,other,{required:true}),legacy=browserSession({headers:{}},owner);
 assert.notEqual(a.scope,b.scope);assert.notEqual(a.scope,token);assert.equal(browserSession(req,owner).scope,a.scope);
 assert.throws(()=>browserSession({headers:{}},owner,{required:true}),{status:400});assert.throws(()=>browserSession({headers:{'x-studio-browser-session':'fake'}},owner),{status:400});
 const owned={deviceScope:a.scope,status:'active'};assert.equal(ownsCall(owned,a),true);assert.throws(()=>requireOwnedCall(owned,b),{status:404});assert.equal(ownsCall(owned,legacy),false);
 for(const status of ['active','ending','summarizing'])assert.equal(ownsCall({status},a,{legacyCompleted:true}),false);
 assert.equal(ownsCall({status:'ended'},a,{legacyCompleted:true}),true);assert.equal(ownsCall({status:'ended'},b,{legacyCompleted:true}),false);
 const messages=[{role:'user',content:'shared'},{kind:'call-summary',callDeviceScope:a.scope,content:'own'},{kind:'call-summary',callDeviceScope:b.scope,content:'other'},{kind:'call-summary',content:'legacy'}];
 const view=scopedDialog({messages},a);assert.deepEqual(view.messages.map(m=>m.content),['shared','own','legacy']);assert.ok(view.messages.every(m=>!('callDeviceScope' in m)));assert.deepEqual(scopedDialog({messages},b).messages.map(m=>m.content),['shared','other']);
});
