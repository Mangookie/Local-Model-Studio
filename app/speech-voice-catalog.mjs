import fs from 'node:fs/promises';
import path from 'node:path';
import {localModelPath} from './model-layout.mjs';
const engines=new Set(['silero-v5-ru','silero-v5-cis','silero-v3-en']);
function englishVoice(v,p){
  const raw=v.id.replace(/^ru_/,'');
  const name=p.language==='en'?'English '+String(Number(v.id.replace(/^en_/,''))+1).padStart(3,'0'):({xenia:'Ksenia 1',kseniya:'Ksenia 2',eugene:'Evgeny'}[raw]||raw[0].toUpperCase()+raw.slice(1));
  const gender=v.gender||(/женский$/.test(v.label)?'female':/мужской$/.test(v.label)?'male':'');
  return name+(gender?' · '+gender:'');
}
export async function speechVoiceOptions(root,language="ru"){
  const manifest=JSON.parse(await fs.readFile(path.join(root,'app','speech-voices.json'),'utf8'));
  const groups=[];
  for(const p of manifest.packages){
    if(!engines.has(p.engine)||!['ru','en'].includes(p.language)||!/^silero-[a-z0-9-]+\.pt$/.test(p.file))continue;
    let stat;try{stat=await fs.lstat(localModelPath(root,p.file))}catch{continue}
    if(!stat?.isFile()||stat.isSymbolicLink()||p.size&&stat.size!==p.size)continue;
    const source=p.voices??Array.from({length:p.range.end-p.range.start+1},(_,i)=>({id:p.range.prefix+(i+p.range.start),label:p.range.labelPrefix+' '+String(i+p.range.start+1).padStart(3,'0')}));
    const voices=source.map(v=>({id:v.id,label:language==="en"?englishVoice(v,p):v.label,language:p.language,engine:p.engine}));
    groups.push({engine:p.engine,label:language==="en"?({"silero-v5-ru":"Core Russian voices","silero-v5-cis":"Additional Russian voices","silero-v3-en":"English voices"}[p.engine]):p.label,language:p.language,voices});
  }
  return {groups,total:groups.reduce((n,g)=>n+g.voices.length,0)};
}
