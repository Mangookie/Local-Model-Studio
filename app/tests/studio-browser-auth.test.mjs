import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createStudioBrowserAuth} from '../studio-browser-auth.mjs';
test('hash-only remembered cookie survives restart, scope and role isolated, expiration/revoke enforced',async t=>{
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'studio-auth-unit-'));t.after(async()=>{const p=await fs.realpath(base);assert.equal(path.dirname(p),await fs.realpath(os.tmpdir()));assert.match(path.basename(p),/^studio-auth-unit-/);await fs.rm(p,{recursive:true,force:true})});
 const ownerToken=crypto.randomBytes(32).toString('hex'),deviceId=crypto.randomUUID(),active=new Set([deviceId]),a=crypto.randomBytes(32).toString('hex'),b=crypto.randomBytes(32).toString('hex');
 let now=Date.now();const mk=(secret=ownerToken)=>createStudioBrowserAuth({dataDirectory:base,ownerToken:secret,isDeviceActive:id=>active.has(id),json:(res,status,payload)=>{res.status=status;res.payload=payload;return payload},body:async req=>req.body,clock:()=>now});
 const req=(token,cookie='',remember=true,site='same-origin')=>({headers:{cookie,origin:'https://studio.example.invalid','sec-fetch-site':site,'x-studio-browser-session':token,host:'studio.example.invalid'},socket:{remoteAddress:'127.0.0.1'},body:{remember}});
 const res=()=>({headers:{},setHeader(k,v){this.headers[k]=v}});let auth=await mk(),r=res();await auth.issue(req(a),r,{type:'owner'});const full=r.headers['Set-Cookie'],ownerCookie=full.split(';')[0];assert.match(full,/HttpOnly; Secure; SameSite=Strict; Max-Age=7776000/);assert.deepEqual(r.payload,{authenticated:true,role:'owner',remembered:true});assert.ok(!JSON.stringify(r.payload).includes(ownerCookie));assert.deepEqual(auth.authenticate(req(a,ownerCookie)),{type:'owner'});
 assert.equal(auth.authenticate(req(b,ownerCookie)),null);assert.equal(auth.authenticate(req(a,ownerCookie,true,'cross-site')),null);
 r=res();await auth.issue(req(b,'',false),r,{type:'device',id:deviceId});const deviceCookie=r.headers['Set-Cookie'].split(';')[0];assert.doesNotMatch(r.headers['Set-Cookie'],/Max-Age/);assert.deepEqual(auth.authenticate(req(b,deviceCookie)),{type:'device',id:deviceId});
 const persisted=await fs.readFile(path.join(base,'studio-browser-auth.json'),'utf8');for(const secret of [ownerToken,ownerCookie.split('=')[1],deviceCookie.split('=')[1],a,b])assert.ok(!persisted.includes(secret));
 auth=await mk();assert.deepEqual(auth.authenticate(req(a,ownerCookie)),{type:'owner'});assert.deepEqual(auth.authenticate(req(b,deviceCookie)),{type:'device',id:deviceId});
 const grantRes=res();auth.issueVault(req(a,ownerCookie),grantRes);const grant=grantRes.payload.grant;assert.equal(auth.takeVaultGrant({headers:{authorization:'Bearer '+grant}}),true);assert.equal(auth.takeVaultGrant({headers:{authorization:'Bearer '+grant}}),false);
 await assert.rejects(auth.issue(req(a,'',true,'cross-site'),res(),{type:'owner'}),{status:403});await assert.rejects(auth.issue(req(a),res(),{type:'companion',id:deviceId}),{status:403});await assert.rejects(auth.logout(req(a,ownerCookie,true,'cross-site'),res()),{status:403});
 active.delete(deviceId);assert.equal(auth.authenticate(req(b,deviceCookie)),null);await auth.revokeDevice(deviceId);auth=await mk();assert.equal(auth.authenticate(req(b,deviceCookie)),null);
 const changed=await mk(crypto.randomBytes(32).toString('hex'));assert.equal(changed.authenticate(req(a,ownerCookie)),null);
 await auth.logout(req(a,ownerCookie),res());auth=await mk();assert.equal(auth.authenticate(req(a,ownerCookie)),null);
 r=res();await auth.issue(req(a),r,{type:'owner'});const expiry=r.headers['Set-Cookie'].split(';')[0];now+=91*24*60*60*1000;assert.equal(auth.authenticate(req(a,expiry)),null)
});
