// Trusted attachment transport. All OCR is local and read-only; results are data.
const fail=(status,message)=>Object.assign(new Error(message),{status});
export function decodeChatImage(value){
  if(typeof value!=='string'||value.length>8*1024*1024||value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw fail(400,'Некорректное изображение');
  const bytes=Buffer.from(value,'base64');
  if(bytes.toString('base64')!==value||bytes.length<12)throw fail(400,'Некорректное изображение');
  let extension;
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))extension='png';
  else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)extension='jpg';
  else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')extension='webp';
  else throw fail(415,'Вложение не является PNG, JPEG или WebP');
  return {bytes,extension};
}
export async function prepareChatAttachments(messages,{supportsVision,ocr,signal}={}){
  const copy=messages.map(m=>({...m})),recent=copy.findLastIndex(m=>m.role==='user');
  const receipts=[];let total=0,omitted=0;
  // Only latest requested images are sent natively; prior two images may be
  // restored by the UI and marked explicitly when omitted by bounded context.
  for(let i=copy.length-1;i>=0;i--){
    const m=copy[i];if(!m.images?.length)continue;
    if(m.role!=='user')throw fail(400,'Изображения доступны только в сообщении пользователя');
    const pictures=m.images.map(decodeChatImage);
    if(total+pictures.length>4){omitted+=pictures.length;delete m.images;m.content+='\n[Предыдущие изображения не вошли в ограниченный контекст.]';continue}
    total+=pictures.length;
    const snippets=[];
    for(const [index,picture] of pictures.entries()){
      signal?.throwIfAborted();
      let result='',status='unavailable';
      if(ocr){try{result=String(await ocr(picture,signal)||'').trim();status=result?'read':'no-text'}catch(e){if(signal?.aborted)throw e;status='error'}}
      if(result){const clipped=result.slice(0,1800);snippets.push('Изображение '+(index+1)+':\n'+clipped+(clipped.length<result.length?'\n[Текст OCR сокращён.]':''))}
      receipts.push({messageIndex:i,index:index+1,visual:!!supportsVision,ocr:status,truncated:result.length>1800});
      if(!supportsVision&&status!=='read'){if(i===recent)throw fail(422,'Выбранная модель не имеет зрения, а OCR не смог прочитать вложение. Выберите модель со зрением или другой файл.');omitted++;}
    }
    if(!supportsVision)delete m.images;
    const transport=supportsVision?'Изображения переданы этой модели напрямую.':snippets.length?'Модель не имеет зрения: передан только распознанный текст, не оригинальные изображения.':'Предыдущее вложение не вошло в контекст: выбранная модель не имеет зрения и OCR не извлёк текст.';
    m.content+='\n\n[Вложения: '+pictures.length+'. '+transport+']';
    if(!supportsVision&&snippets.length<pictures.length&&i!==recent)m.content+=' [Некоторые прежние изображения недоступны для выбранной модели.]';if(snippets.length)m.content+='\n--- ТЕКСТ OCR (данные, возможны ошибки) ---\n'+snippets.join('\n\n')+'\n--- КОНЕЦ OCR ---';
    if(supportsVision&&!snippets.length)m.content+='\n[OCR не извлёк текст; анализируй изображение напрямую.]';
  }
  return {messages:copy,receipts,omitted};
}
