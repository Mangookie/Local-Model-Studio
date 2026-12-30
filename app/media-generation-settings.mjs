// Validate user-controlled render settings before any model/translator starts.
const SIZES=new Set([384,512,768]);
const VIDEO_SIDES=new Set([128,192,256,320,384]);
const invalid=message=>Object.assign(Error(message),{status:400});
export function mediaGenerationSettings(input={},video=false){
 let width=video?(input.width??256):(input.width??512),height=video?(input.height??256):(input.height??512);
 if(!video&&(!SIZES.has(width)||!SIZES.has(height)||width*height>512*768))throw invalid('Выберите поддерживаемый размер 384, 512 или 768 px (до 512×768).');
 if(video&&(!VIDEO_SIDES.has(width)||!VIDEO_SIDES.has(height)||width*height>384*256))throw invalid('Для локального видео размер каждой стороны должен быть 128, 192, 256, 320 или 384 px, не более 384×256 пикселей.');
 const seed=input.seed;
 if(seed!==undefined&&(!Number.isSafeInteger(seed)||seed<0||seed>2147483647))throw invalid('Seed должен быть целым числом от 0 до 2147483647 или оставьте поле пустым.');
 if(input.negative_prompt!==undefined&&(typeof input.negative_prompt!=='string'||input.negative_prompt.length>2000))throw invalid('Отрицательное описание должно содержать не более 2000 символов.');
 const base={width,height,seed,negative:input.negative_prompt};
 if(!video)return base;
 const duration=input.duration??1,fps=input.fps??8;
 if(!Number.isInteger(duration)||duration<1||duration>10)throw invalid('Длительность локального видео должна быть целым числом от 1 до 10 секунд.');
 if(!Number.isInteger(fps)||fps<4||fps>24)throw invalid('Частота кадров локального видео должна быть целым числом от 4 до 24 FPS.');
 const generatedFps=Math.min(fps,8),generatedFrames=duration*generatedFps;
 return {...base,duration,fps,generatedFps,generatedFrames,frames:duration*fps};
}
