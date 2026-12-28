import fs from 'node:fs/promises';
import path from 'node:path';
const engines=new Set(['silero-v5-ru','silero-v5-cis','silero-v3-en']);
export async function speechVoiceOptions(root){
  const manifest=JSON.parse(await fs.readFile(path.join(root,'app','speech-voices.json'),'utf8'));
  const groups=[];
  for(const p of manifest.packages){
    if(!engines.has(p.engine)||!['ru','en'].includes(p.language)||!/^silero-[a-z0-9-]+\.pt$/.test(p.file))continue;
    const stat=await fs.lstat(path.join(root,'local-ai','models',p.file)).catch(()=>null);
    if(!stat?.isFile()||stat.isSymbolicLink()||p.size&&stat.size!==p.size)continue;
    const source=p.voices??Array.from({length:p.range.end-p.range.start+1},(_,i)=>({id:p.range.prefix+(i+p.range.start),label:p.range.labelPrefix+' '+String(i+p.range.start+1).padStart(3,'0')}));
    const voices=source.map(v=>({id:v.id,label:v.label,language:p.language,engine:p.engine}));
    groups.push({engine:p.engine,label:p.label,language:p.language,voices});
  }
  return {groups,total:groups.reduce((n,g)=>n+g.voices.length,0)};
}
