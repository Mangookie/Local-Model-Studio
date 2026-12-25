// RIFE's frame-count option lets low-FPS sources reach 24 FPS without
// manufacturing duplicate 12-FPS input frames or needlessly upscaling video.
export const NO_UPSCALE_FILTER="scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
function fpsValue(value){
 if(typeof value==='number')return value;
 if(typeof value!=='string')return NaN;
 const m=/^(\d+)(?:\/(\d+))?$/.exec(value);return m?Number(m[1])/(m[2]?Number(m[2]):1):NaN;
}
export function interpolationPlan(stream){
 const measured=fpsValue(stream?.avg_frame_rate),fallback=fpsValue(stream?.r_frame_rate),inputFps=measured>0?measured:fallback;
 if(!Number.isFinite(inputFps)||inputFps<=0||inputFps>240)throw Object.assign(Error('Не удалось определить частоту кадров видео.'),{status:400});
 if(inputFps>=23.9)throw Object.assign(Error('Этот локальный режим повышает частоту до 24 FPS. Видео уже имеет 24 FPS или больше.'),{status:400});
 const sampleFps=Math.min(12,inputFps);
 return {inputFps,sampleFps,targetFps:24,filter:'fps='+sampleFps+','+NO_UPSCALE_FILTER};
}
export function interpolationFrameCount(inputCount,sampleFps,targetFps=24){
 if(!Number.isSafeInteger(inputCount)||inputCount<2||!Number.isFinite(sampleFps)||sampleFps<=0)throw Object.assign(Error('Видео содержит слишком мало кадров.'),{status:400});
 return Math.min(240,Math.max(inputCount,Math.round(inputCount*targetFps/sampleFps)));
}
