import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
const {createProjectWorkspace}=await import(process.env.LOCAL_AI_PROJECT_TEST_STAGE==='1'?'../project-workspace.stage-3.mjs':'../project-workspace.mjs');
function crc32(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function zip(entries){
  let offset=0;const local=[],central=[];
  for(const name of entries){
    const n=Buffer.from(name),data=Buffer.from('<test/>'),crc=crc32(data);
    const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
    local.push(l,n,data);central.push(c,n);offset+=l.length+n.length+data.length;
  }
  const cent=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cent.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cent,end]);
}
test('opaque binary project files retain bytes and stay outside model context',{timeout:150000},async()=>{
  const base=os.tmpdir(),root=await fs.mkdtemp(path.join(base,'studio-binary-test-'));
  assert.equal(path.dirname(root),base);
  const json=(r,code,v)=>{r.writeHead(code,{'Content-Type':'application/json'});r.end(JSON.stringify(v));};
  const body=async(req,limit=8192)=>{let buf=[],n=0;for await(const c of req){n+=c.length;if(n>limit)throw Object.assign(Error('too large'),{status:413});buf.push(c);}return JSON.parse(Buffer.concat(buf).toString('utf8'));};
  const w=createProjectWorkspace({root,json,body});
  const server=http.createServer(async(req,res)=>{try{await w.handle(req,res,new URL(req.url,'http://127.0.0.1'));}catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.message});else res.end();}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const call=async(u,init)=>{const r=await fetch(url+u,init);return {status:r.status,...await r.json()};};
  const post=(u,v)=>call(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(v)});
  const upload=(id,rel,data)=>call('/v1/projects/upload?project='+id+'&path='+encodeURIComponent(rel),{method:'POST',headers:{'content-type':'application/octet-stream'},body:data});
  try{
    const p=await post('/v1/projects/create',{name:'Binary'});assert.equal(p.status,201);const id=p.id;
    const pdf=Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    const doc=zip(['[Content_Types].xml','_rels/.rels','word/document.xml']);
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=','base64');
    assert.equal((await upload(id,'docs/math.pdf',pdf)).status,201);
    assert.equal((await upload(id,'docs/notes.docx',doc)).status,201);
    assert.equal((await upload(id,'diagram.png',png)).status,201);
    const mp4=Buffer.from('000000186674797069736f6d0000000069736f6d6d703431','hex');assert.equal((await upload(id,'Attachments/clip.mp4',mp4)).status,201);assert.equal((await upload(id,'fake.mp4',Buffer.from('not a video'))).status,415);assert.equal((await upload(id,'README.md','# Text context')).status,201);
    const f=await call('/v1/projects/files?project='+id);
    assert.equal(f.binarySupported,true);assert.equal(f.files.filter(x=>x.binary&&!x.textEditable).length,4);assert.equal(f.files.find(x=>x.path==='README.md').textEditable,true);
    const down=await fetch(url+'/v1/projects/download?project='+id+'&path=docs%2Fnotes.docx');assert.equal(down.status,200);assert.deepEqual(Buffer.from(await down.arrayBuffer()),doc);
    assert.equal((await call('/v1/projects/read?project='+id+'&path=docs%2Fmath.pdf')).status,415);
    assert.equal((await post('/v1/projects/write',{project:id,path:'docs/math.pdf',text:'garbage',expectedSha256:null})).status,415);
    assert.equal((await upload(id,'wrong.docx',pdf)).status,415);
    assert.equal((await upload(id,'archive.docx',zip(['unrelated.txt']))).status,415);
    assert.equal((await upload(id,'macro.docx',zip(['[Content_Types].xml','_rels/.rels','word/document.xml','word/vbaProject.bin']))).status,415);
    assert.equal((await upload(id,'not.png',Buffer.from('not PNG'))).status,415);
    assert.equal((await upload(id,'blocked.zip',doc)).status,415);
    assert.equal((await upload(id,'credentials.pdf',pdf)).status,400);
    const ctx=await w.context({projectId:id,prompt:'Explain',selectedFiles:['README.md']});assert.ok(ctx.projectContext.includes('# Text context'));assert.equal(ctx.files.length,1);assert.equal(ctx.omitted,4);
    await assert.rejects(w.context({projectId:id,prompt:'Explain',selectedFiles:['docs/math.pdf']}),{status:415});
  }finally{
    await new Promise(resolve=>server.close(resolve));
    const real=await fs.realpath(root);assert.equal(path.dirname(real).toLowerCase(),path.resolve(base).toLowerCase());await fs.rm(root,{recursive:true,force:true});
  }
});