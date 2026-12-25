// A receipt is trusted only if it originated from a completed media stage and
// matches the generated UUID filename. Never accept browser-supplied paths.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const extensions={image:'png',edit:'png',upscale:'png',speech:'wav',transcription:'txt',video:'mp4',interpolate:'mp4'};
export function jobArtifactNames(job){
  if(!uuid.test(job?.id||''))return [];
  const names=new Set(['png','wav','txt','mp4'].map(ext=>job.id+'.'+ext));
  if(job.kind==='workflow'&&Array.isArray(job.result?.steps))for(const step of job.result.steps){
    const ext=extensions[step?.task],file=step?.result?.file;if(step?.state!=='done'||!ext||typeof file!=='string')continue;
    if(file.endsWith('.'+ext)&&uuid.test(file.slice(0,-ext.length-1)))names.add(file);
  }return [...names];
}
