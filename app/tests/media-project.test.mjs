import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isMediaProjectRequest,parseMediaProject,parseRenderOptions,parseSpeechOptions,runMediaProject,ffmpegAssemblyArgs,validateAssembledMedia} from '../media-project.mjs';

test('natural compound routing is limited to explicit creation, not questions or literal quoted commands',()=>{
 assert.equal(isMediaProjectRequest('Создай ролик 6 секунд, используй Байю для озвучки.'),true);
 assert.equal(isMediaProjectRequest('Create a narrated video 5 sec.'),true);
 for(const p of ['Напиши сценарий для видео с озвучкой','Как создать видео и озвучку?','Объясни, как работает генерация видео с голосом','Расскажи о запросе «Создай видео с озвучкой»','Создай видео 4 секунды без озвучки','Создай видео: герой видит надпись «озвучь меня»','Создай изображение дуба с озвучкой'])assert.equal(isMediaProjectRequest(p),false,p);
});
test('separate dimensions and explicit model/voice options survive a Russian compound',()=>{
 const s=parseMediaProject('Создай ролик 4 секунды, 256×320, 8 fps, используй DreamShaper для видео и Байю для озвучки. Озвучь: «Звёзды зовут нас». Создай изображение 384×512, используй Realistic Vision для изображения. Собери единый MP4.');
 assert.equal(s.duration,4);assert.equal(s.width,256);assert.equal(s.height,320);assert.equal(s.fps,8);assert.equal(s.videoModel,'DreamShaper_8_pruned.safetensors');
 assert.equal(s.voice,'baya');assert.equal(s.narrationText,'Звёзды зовут нас');assert.equal(s.imageWidth,384);assert.equal(s.imageHeight,512);assert.equal(s.imageModel,'Realistic_Vision_V6.0_NV_B1.safetensors');
 const after=parseMediaProject('Создай ролик с озвучкой длительностью 3 секунды 192x256 12 fps, используй DreamShaper_8_pruned.safetensors для видео и Байю для озвучки.');assert.equal(after.duration,3);assert.equal(after.width,192);assert.equal(after.fps,12);assert.equal(after.videoModel,'DreamShaper_8_pruned.safetensors');assert.equal(after.voice,'baya');
 const reversed=parseMediaProject('Создай ролик 6 секунд, используй Байю для озвучки и Realistic Vision для видео');assert.equal(reversed.videoModel,'Realistic_Vision_V6.0_NV_B1.safetensors');assert.equal(reversed.voice,'baya');assert.equal(reversed.visualFromNarration,true);
 const lit=parseMediaProject('Создай ролик 6 секунд, озвучь: «Бая ярко сияет».');assert.equal(lit.voice,null);assert.equal(lit.narrationText,'Бая ярко сияет');
});
test('English compound recognizes explicit narration and model; no substituted model on unknown/unsupported request',()=>{
 const s=parseMediaProject('Create a narrated video, 6 sec, 256x256, 8 fps. Use DreamShaper for video. Narrate: "Warm stars shine." Voice: en_117.');
 assert.equal(s.narrationText,'Warm stars shine.');assert.equal(s.voice,'en_117');assert.equal(s.videoModel,'DreamShaper_8_pruned.safetensors');
 assert.throws(()=>parseMediaProject('Создай видео 4 секунды, используй UnknownModel для видео и Бая для озвучки.'),/модель не найдена/i);
 assert.throws(()=>parseMediaProject('Создай ролик, используй Бубунду для озвучки.'),/голос не найден/i);
 assert.throws(()=>parseMediaProject('Create video, voiceover with narrator Bob.'),/голос не найден/i);
 assert.throws(()=>parseMediaProject('Создай ролик 2 секунды, используй Qwen-Image для видео и Байю для озвучки.'),/не поддерживает/i);
 assert.throws(()=>parseMediaProject('Создай видео длительностью 11 секунд с озвучкой.'),/Длительность/);
});
test('explicit numbered scenes get exact bounded positive durations, including partial settings',()=>{
 const s=parseMediaProject('Создай ролик 6 секунд, 256×256, 8 fps. Сцена 1: 2 секунды, поле звёзд; сцена 2: спутник на орбите; сцена 3: сияние.');
 assert.deepEqual(s.scenes.map(v=>v.duration),[2,2,2]);assert.equal(s.duration,6);assert.match(s.scenes[1].prompt,/спутник/);
 const auto=parseMediaProject('Create a video. Scene 1: 2 seconds, a star; scene 2: 3 seconds, orbit.');
 assert.equal(auto.duration,5);assert.deepEqual(auto.scenes.map(v=>v.duration),[2,3]);
 assert.throws(()=>parseMediaProject('Создай ролик 3 секунды. Сцена 1: 2 секунды, звезда; сцена 2: 2 секунды, планета.'),/не совпадают/);
 assert.throws(()=>parseMediaProject('Создай ролик 6 секунд. Сцена 1: звезда; сцена 3: планета.'),/по порядку/);
});
test('standalone render option parser does not impose defaults or extract parameters from quoted script',()=>{
 assert.deepEqual(parseRenderOptions('Создай картинку 384×512, seed 4729, DreamShaper'),{width:384,height:512,seed:4729,model:'DreamShaper_8_pruned.safetensors'});
 assert.deepEqual(parseRenderOptions('Create video duration: 4 seconds, fps: 12, 192x256, seed 0, AnimateDiff',{video:true}),{duration:4,fps:12,width:192,height:256,seed:0,videoEngine:'animatediff'});
 assert.deepEqual(parseRenderOptions('Create video with a sign "4 seconds 192x256 seed 7"',{video:true}),{});
 assert.throws(()=>parseRenderOptions('Create image with model: NotInstalled'),/модель не найдена/i);
 assert.throws(()=>parseRenderOptions('Create image with model: "NotInstalled"'),/модель не найдена/i);
 assert.throws(()=>parseRenderOptions('Создай видео с помощью UnknownModel',{video:true}),/модель не найдена/i);
});
test('standalone voice options preserve multi-segment markers and exclude spoken instructions',()=>{
 assert.equal(parseSpeechOptions('Озвучь голосом Бая: «Привет!»').voice,'baya');
 assert.equal(parseSpeechOptions('Озвучь голосом Бая: «Привет!»').narrationText,'Привет!');
 assert.equal(parseSpeechOptions('Озвучь «Привет!» голосом Баи').voice,'baya');assert.deepEqual(parseSpeechOptions('Озвучь: «Бая ярко сияет»'),{voice:null,language:'auto',speechEngine:'natural',narrationText:'Бая ярко сияет'});
 assert.deepEqual(parseSpeechOptions('Озвучь: (голос: baya) Привет! (голос: aidar) Пока!'),{voice:null,language:'auto',speechEngine:'natural',narrationText:'(голос: baya) Привет! (голос: aidar) Пока!'});
});
function fixture(){
 const job={id:crypto.randomUUID(),controller:new AbortController()},calls=[],snapshots=[];
 const spec=parseMediaProject('Создай ролик 6 секунд, 256×256, 8 fps. Озвучь: (голос: baya) Загорается ядро. Создай иллюстрацию 384×512.');
 const files=new Map();
 const adapters={speak:async(s,c)=>{calls.push('speech');assert.equal(s.voice,'baya');assert.equal(s.narrationText,'Загорается ядро.');const file=c.id+'.wav';files.set(file,{duration:4,hasAudio:true});return {file,speech:{voice:'baya',engine:'silero'}};},
 renderVideo:async(s,c)=>{calls.push('video');const file=c.id+'.mp4';files.set(file,{duration:6,hasVideo:true,width:256,height:256,fps:8});return {file,checkpoint:'DreamShaper_8_pruned.safetensors'};},
 renderImage:async(s,c)=>{calls.push('image');return {file:c.id+'.png'};},
 probe:async file=>files.get(file),
 assemble:async opts=>{calls.push('assembly');assert.equal(opts.duration,6);assert.ok(opts.audio);assert.equal(opts.output,job.id+'.mp4');files.set(opts.output,{duration:6,hasVideo:true,hasAudio:true,width:256,height:256,fps:8});return {file:opts.output};}};
 return {spec,job,calls,snapshots,adapters,publish:x=>snapshots.push(x)};
}
test('real orchestration is sequential, final MP4 and all receipts persist; plan-only never invokes tools',async()=>{
 const f=fixture(),planned=await runMediaProject({...f,planOnly:true});assert.equal(planned.phase,'done');assert.equal(f.calls.length,0);assert.equal(planned.steps.length,4);assert.deepEqual({duration:planned.mediaSettings.duration,fps:planned.mediaSettings.fps,width:planned.mediaSettings.width,voice:planned.mediaSettings.voice,imageWidth:planned.mediaSettings.imageWidth},{duration:6,fps:8,width:256,voice:'baya',imageWidth:384});assert.ok(!('prompt' in planned.mediaSettings));
 const result=await runMediaProject(f);assert.deepEqual(f.calls,['speech','video','image','assembly']);assert.equal(result.phase,'done');assert.equal(result.file,f.job.id+'.mp4');assert.equal(result.speech.voice,'baya');assert.equal(result.steps.length,4);assert.equal(result.verification.verdict,'pass');assert.ok(result.steps.every(s=>s.state==='done'&&s.result.file));
});
test('audio too long preserves WAV and refuses truncation, failures/cancellation retain completed artifacts',async()=>{
 const f=fixture();f.adapters.probe=async()=>({duration:7,hasAudio:true});let result=await runMediaProject(f);assert.equal(result.phase,'failed');assert.ok(result.steps[0].result.file.endsWith('.wav'));assert.equal(result.steps[0].state,'done');assert.deepEqual(f.calls,['speech']);
 const g=fixture();g.adapters.renderVideo=async()=>{throw Object.assign(Error('Command failed: C:\\secret\\prompt.txt'),{cmd:'private command'})};result=await runMediaProject(g);assert.equal(result.phase,'failed');assert.ok(result.steps[0].result.file.endsWith('.wav'));assert.doesNotMatch(result.detail,/secret|Command|private/);
 const h=fixture();h.adapters.renderVideo=async()=>{h.job.controller.abort();throw Error('abort')};result=await runMediaProject(h);assert.equal(result.phase,'cancelled');assert.ok(result.steps[0].result.file.endsWith('.wav'));assert.equal(result.steps[1].state,'cancelled');
});
test('assembly rejects oversized audio before FFmpeg and verifies requested properties',()=>{
 assert.throws(()=>ffmpegAssemblyArgs({video:'v',audio:'a',videoDuration:3,audioDuration:6.1,duration:6,fps:8,output:'o'}),/не будет обрезан/);
 assert.throws(()=>validateAssembledMedia({duration:6,hasVideo:true,hasAudio:false,width:256,height:256,fps:8},{duration:6,narrationRequested:true,width:256,height:256,fps:8}),/звуковой дорожки/);
 assert.throws(()=>validateAssembledMedia({duration:6,hasVideo:true,hasAudio:true,width:256,height:256,fps:4},{duration:6,narrationRequested:true,width:256,height:256,fps:8}),/Частота/);
});
const repo=fileURLToPath(new URL('../..',import.meta.url));
const ffmpeg=path.join(repo,'local-ai','tools','ffmpeg','ffmpeg.exe'),ffprobe=path.join(repo,'local-ai','tools','ffmpeg','ffprobe.exe');
test('installed FFmpeg fixture produces requested duration, video and audible tail without clipping',{skip:!existsSync(ffmpeg)||!existsSync(ffprobe)},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-montage-test-'));
 const created=[];
 const file=n=>{const p=path.join(dir,n);created.push(p);return p};
 const v=file('video.mp4'),a=file('audio.wav'),final=file('merged.mp4');
 try{
  const run=args=>execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-y',...args],{timeout:60000,windowsHide:true});
  // Synthetic visual and a one-frequency diagnostic tone, not music or generated user content.
  run(['-f','lavfi','-i','color=c=navy:s=256x256:r=8:d=2','-c:v','libx264','-pix_fmt','yuv420p',v]);
  run(['-f','lavfi','-i','sine=frequency=600:sample_rate=44100:duration=5','-c:a','pcm_s16le',a]);
  run(ffmpegAssemblyArgs({video:v,audio:a,duration:6,fps:8,output:final,videoDuration:2,audioDuration:5}));
  const raw=JSON.parse(execFileSync(ffprobe,['-v','error','-show_format','-show_streams','-of','json',final],{timeout:10000,windowsHide:true,encoding:'utf8'}));
  const vs=raw.streams.find(s=>s.codec_type==='video'),as=raw.streams.find(s=>s.codec_type==='audio');
  const [n,d]=vs.avg_frame_rate.split('/').map(Number);
  validateAssembledMedia({duration:Number(raw.format.duration),fps:n/d,hasVideo:!!vs,hasAudio:!!as,width:vs.width,height:vs.height},{duration:6,fps:8,narrationRequested:true,width:256,height:256});
  assert.equal(Number(vs.nb_frames),48);assert.equal(Number(as.duration),6);
  const buffer=execFileSync(ffmpeg,['-v','error','-ss','4.5','-i',final,'-t','0.25','-map','0:a:0','-f','s16le','-ac','1','pipe:1'],{timeout:10000,windowsHide:true});assert.ok(buffer.length>1000);assert.ok(buffer.some(v=>v!==0),'audio near original last second must remain audible');
 }finally{
  const abs=path.resolve(dir);
  if(path.dirname(abs)===path.resolve(os.tmpdir())&&path.basename(abs).startsWith('studio-montage-test-')){for(const p of created)if(path.dirname(path.resolve(p))===abs)await fs.unlink(p).catch(()=>{});await fs.rmdir(abs).catch(()=>{});}
 }
});

test('parenthesized scene duration, reverse model assignment and voice in a real natural prompt',()=>{
 const s=parseMediaProject('Создай ролик 6 секунд, 256×256, 12 fps, seed 4729. Сцена 1 (3 секунды): зимняя обсерватория. Сцена 2 (3 секунды): планета и спутник. Используй Байю для озвучки и Realistic Vision для видео. Озвучь: «Загорается ядро. Спутник выходит на орбиту.» Создай изображение 384×512, используй DreamShaper для изображения. Собери единый MP4.');
 assert.deepEqual(s.scenes.map(x=>x.duration),[3,3]);assert.equal(s.voice,'baya');assert.equal(s.videoModel,'Realistic_Vision_V6.0_NV_B1.safetensors');assert.equal(s.fps,12);assert.equal(s.imageWidth,384);
});

test('explicit Windows fast voice instruction before narration is honored without trying Silero',()=>{
 const s=parseMediaProject('Создай ролик 6 секунд, 256×256, 8 fps: зимняя обсерватория и звёзды. Используй быструю озвучку Windows. Озвучь: «Загорается ядро. Спутник выходит на орбиту.» Собери единый MP4.');
 assert.equal(s.speechEngine,'fast');assert.equal(s.voice,null);assert.equal(s.narrationText,'Загорается ядро. Спутник выходит на орбиту.');
});
