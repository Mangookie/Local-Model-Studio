// Validate user-controlled render settings before any model/translator starts.
const SIZES=new Set([384,512,768]);
export function mediaGenerationSettings(input={},video=false){
 let width=video?256:(input.width??512),height=video?256:(input.height??512);
 if(!video&&(!SIZES.has(width)||!SIZES.has(height)||width*height>512*768))throw Object.assign(Error('Выберите поддерживаемый размер 384, 512 или 768 px (до 512×768).'),{status:400});
 const seed=input.seed;
 if(seed!==undefined&&(!Number.isSafeInteger(seed)||seed<0||seed>2147483647))throw Object.assign(Error('Seed должен быть целым числом от 0 до 2147483647 или оставьте поле пустым.'),{status:400});
 if(input.negative_prompt!==undefined&&(typeof input.negative_prompt!=='string'||input.negative_prompt.length>2000))throw Object.assign(Error('Отрицательное описание должно содержать не более 2000 символов.'),{status:400});
 return {width,height,seed,negative:input.negative_prompt};
}
