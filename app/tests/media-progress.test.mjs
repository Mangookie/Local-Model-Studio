import test from 'node:test';
import assert from 'node:assert/strict';
import {monitorComfyProgress,normalizeMediaProgress,readComfyProgress} from '../media-progress.mjs';
import http from 'node:http';
import crypto from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
const message=(prompt_id='prompt-1',node='5',value=3,max=20)=>JSON.stringify({type:'progress',data:{prompt_id,node,value,max}});
test('normalizes only actual integer counts and derives percent instead of trusting reported percentage',()=>{
 assert.deepEqual(normalizeMediaProgress({kind:'image',scope:'sampling',completed:7,total:20,percent:99,batchIndex:1,batchCount:1}),{kind:'image',scope:'sampling',completed:7,total:20,percent:35,batchIndex:1,batchCount:1});
 for(const v of [null,{kind:'image',scope:'elapsed',completed:1,total:2},{kind:'video',scope:'frames',completed:3,total:2},{kind:'image',scope:'sampling',completed:1.5,total:20},{kind:'image',scope:'sampling',completed:1,total:0}])assert.equal(normalizeMediaProgress(v),null);
});
test('private provider events require the exact prompt and sampler node',()=>{
 const context={promptId:'prompt-1',nodeIds:['5']};
 assert.deepEqual(readComfyProgress(message(),context),{completed:3,total:20});
 for(const v of [message('other'),message('prompt-1','6'),message('prompt-1','5',30,20),message('prompt-1','5',3,0),'{"type":"preview","data":{}}',new ArrayBuffer(16),'{broken'])assert.equal(readComfyProgress(v,context),null);
});
class FakeSocket extends EventTarget{
 static latest;readyState=0;constructor(url){super();this.url=url;FakeSocket.latest=this;queueMicrotask(()=>{this.readyState=1;this.dispatchEvent(new Event('open'))})}
 close(){this.readyState=3;this.dispatchEvent(new Event('close'))}
 push(data){this.dispatchEvent(new MessageEvent('message',{data}))}
}
test('batch monitoring accepts buffered initial event, rejects regressions, preserves actual frame count, closes on cancellation',async()=>{
 const owner={},controller=new AbortController(),monitor=monitorComfyProgress({owner,kind:'video',clientId:'test-job',signal:controller.signal,WebSocketCtor:FakeSocket});
 await monitor.ready();assert.equal(FakeSocket.latest.url,'ws://127.0.0.1:8188/ws?clientId=test-job');assert.equal(owner.mediaProgress,undefined);
 monitor.beginBatch({index:1,total:3,nodeIds:['5']});FakeSocket.latest.push(message('other'));FakeSocket.latest.push(message('prompt-1','5',4,20));monitor.setPrompt('prompt-1');
 assert.equal(owner.mediaProgress.percent,20);FakeSocket.latest.push(message('prompt-1','5',9,20));assert.equal(owner.mediaProgress.percent,45);FakeSocket.latest.push(message('prompt-1','5',3,20));assert.equal(owner.mediaProgress.percent,45);
 monitor.savedFrames(8,24);assert.equal(owner.mediaProgress.scope,'frames');assert.equal(owner.mediaProgress.percent,33);
 monitor.beginBatch({index:2,total:3,nodeIds:['5']});assert.equal(owner.mediaProgress,undefined);monitor.setPrompt('prompt-2');FakeSocket.latest.push(message('prompt-1','5',20,20));assert.equal(owner.mediaProgress,undefined);FakeSocket.latest.push(message('prompt-2','5',1,20));assert.equal(owner.mediaProgress.batchIndex,2);assert.equal(owner.mediaProgress.percent,5);
 controller.abort();assert.equal(owner.mediaProgress,undefined);assert.equal(FakeSocket.latest.readyState,3);monitor.close();
});
test('an absent or restricted progress transport remains indeterminate without failing work',async()=>{
 const owner={};const monitor=monitorComfyProgress({owner,kind:'image',clientId:'job',endpoint:'http://example.test:8188',WebSocketCtor:()=>{throw Error('must not connect')}});
 await monitor.ready();monitor.beginBatch({index:1,total:1,nodeIds:['11']});monitor.setPrompt('prompt');assert.equal(owner.mediaProgress,undefined);monitor.close();
});
test('native WebSocket receives a real loopback fixture frame, not simulated time',async()=>{
 const socketKey='258EAFA5-E914-47DA-95CA-C5AB0DC85B11',sockets=new Set();let peer;
 const server=http.createServer((req,res)=>{res.writeHead(404);res.end()});
 server.on('upgrade',(req,socket)=>{
  sockets.add(socket);socket.on('close',()=>sockets.delete(socket));peer=socket;
  const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+socketKey).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let monitor;
 try{
  const owner={};class FixtureSocket{constructor(){return new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws?clientId=real-fixture')}}
  monitor=monitorComfyProgress({owner,kind:'image',clientId:'real-fixture',WebSocketCtor:FixtureSocket});
  await monitor.ready(1200);assert.ok(peer);
  monitor.beginBatch({index:1,total:1,nodeIds:['11']});monitor.setPrompt('fixture-prompt');
  const bytes=Buffer.from(message('fixture-prompt','11',5,8));assert.ok(bytes.length<126);
  peer.write(Buffer.concat([Buffer.from([0x81,bytes.length]),bytes]));
  for(let i=0;i<20&&!owner.mediaProgress;i++)await wait(25);
  assert.deepEqual(owner.mediaProgress,{kind:'image',scope:'sampling',completed:5,total:8,percent:62,batchIndex:1,batchCount:1});
 }finally{monitor?.close();for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));}
});
