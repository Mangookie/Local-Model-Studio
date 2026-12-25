// Constrained AI-generated pixel sprite. The model supplies inert data only; never code, SVG, URLs or CSS.
export const DESIGN_ACTIONS=Object.freeze(['idle','thinking','working','success','error','recording']);
export const DESIGN_MOTIONS=Object.freeze({
 idle:['bob','breathe'],thinking:['tilt','blink'],working:['bounce','wiggle'],success:['jump','spin'],error:['shake','droop'],recording:['pulse','hover']
});
export const DESIGN_STYLES=Object.freeze(['pixel','retro','soft']);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>obj(v)&&Object.keys(v).length===allowed.length&&allowed.every(k=>Object.hasOwn(v,k));
const rgb=/^#[0-9a-f]{6}$/i;
const fail=message=>Object.assign(Error(message),{status:400});
const bounded=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
// User-selected silhouette guide; model selects colors/details within it and all motion parameters.
const SHAPES={
 cat:{rows:[[],[[3,3],[12,12]],[[3,4],[11,12]],[[2,5],[10,13]],[[2,13]],[[2,13]],[[1,14]],[[1,14]],[[2,13]],[[3,12]],[[5,10],[13,13]],[[4,11],[13,14]],[[4,14]],[[4,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,8],[8,8],[3,8],[12,8]]},
 fox:{rows:[[],[[2,2],[13,13]],[[2,3],[12,13]],[[2,4],[11,13]],[[2,5],[10,13]],[[3,12]],[[3,12]],[[2,13]],[[3,12]],[[4,11]],[[5,10]],[[5,10],[13,14]],[[4,14]],[[4,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,9],[8,9],[5,8],[10,8],[13,12]]},
 rabbit:{rows:[[],[[4,5],[10,11]],[[3,6],[9,12]],[[3,6],[9,12]],[[4,6],[9,11]],[[4,11]],[[3,12]],[[2,13]],[[2,13]],[[3,12]],[[4,11]],[[4,11]],[[4,11]],[[4,6],[9,11]],[],[]],eyes:[[5,8],[10,8]],marks:[[5,3],[10,3],[7,9],[8,9]]},
 robot:{rows:[[],[[7,8]],[[7,8]],[[5,10]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[3,12]],[[4,11]],[[3,12]],[[3,12]],[[4,6],[9,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,3],[8,3],[7,9],[8,9],[7,11],[8,11]]},
 slime:{rows:[[],[],[],[],[[6,9]],[[4,11]],[[3,12]],[[2,13]],[[1,14]],[[1,14]],[[1,14]],[[2,13]],[[3,12]],[[5,10]],[],[]],eyes:[[5,9],[10,9]],marks:[[7,10],[8,10],[4,10],[11,10]]},
 ghost:{rows:[[],[],[[6,9]],[[4,11]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,4],[6,9],[11,13]],[[2,3],[7,8],[12,13]],[],[],[]],eyes:[[5,7],[10,7]],marks:[[4,8],[11,8],[7,9],[8,9]]},
 bird:{rows:[[],[[7,8]],[[5,10]],[[4,11]],[[3,12]],[[3,13]],[[2,14]],[[2,13]],[[3,12]],[[3,12]],[[4,11]],[[5,10]],[[5,10]],[[5,6],[9,10]],[],[]],eyes:[[6,5],[10,5]],marks:[[11,6],[12,6],[5,9],[6,9],[7,9]]},
 dragon:{rows:[[],[[3,3],[11,11]],[[3,4],[10,11]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[3,12]],[[4,12]],[[4,10],[13,13]],[[3,11],[12,14]],[[3,14]],[[4,12]],[[4,6],[9,11]],[],[]],eyes:[[5,5],[10,5]],marks:[[7,6],[8,6],[4,9],[11,11],[12,11]]}
};
const SHAPE_LIST=Object.keys(SHAPES);
// A selected shape is a hard design constraint, not an invented model answer.
function shapeGrid(raw,shape){
 const spec=SHAPES[shape];if(!spec)return raw;
 const mask=spec.rows.map(r=>Array.from({length:16},(_,x)=>r.some(([a,b])=>x>=a&&x<=b)));
 const out=mask.map((r,y)=>r.map((v,x)=>{
  if(!v)return '.';
  if(!mask[y-1]?.[x]||!mask[y+1]?.[x]||!r[x-1]||!r[x+1])return '0';
  const c=raw[y][x];if(/[1234]/.test(c))return c;
  return y>10?'4':'1';
 }));
 for(const [x,y] of spec.marks)if(mask[y][x])out[y][x]='2';
 for(const [x,y] of spec.eyes)if(mask[y][x])out[y][x]='5';
 return out.map(r=>r.join(''));
}

export const DESIGN_SCHEMA=Object.freeze({
 type:'object',additionalProperties:false,required:['shape','grid','motions'],
 properties:{shape:{type:'string',enum:[...SHAPE_LIST,'custom']},grid:{type:'array',minItems:16,maxItems:16,items:{type:'string',minLength:16,maxLength:16,pattern:'^[.0-5]{16}$'}},
 motions:{type:'object',additionalProperties:false,required:DESIGN_ACTIONS,properties:Object.fromEntries(DESIGN_ACTIONS.map(a=>[a,{type:'object',additionalProperties:false,required:['kind','ms','power'],properties:{kind:{type:'string',enum:DESIGN_MOTIONS[a]},ms:{type:'integer',minimum:600,maximum:2200},power:{type:'integer',minimum:1,maximum:3}}}]))}}
});
export function validateDesignPlan(p,preferredShape){
 const hasShape=Object.hasOwn(p||{},'shape');if(hasShape&&![...SHAPE_LIST,'custom'].includes(p.shape))throw fail('Недопустимая форма.');
 if(!keys(p,hasShape?['shape','grid','motions']:['grid','motions'])||!Array.isArray(p.grid)||p.grid.length!==16||p.grid.some(r=>typeof r!=='string'||!/^[.0-5]{16}$/.test(r)))throw fail('Модель должна вернуть ровно 16 строк по 16 пикселей.');
 // A one-pixel transparent frame is an automatic technical requirement.
 const selected=preferredShape&&preferredShape!=='auto'?preferredShape:hasShape?p.shape:undefined;
 const raw=p.grid.map((r,y)=>y===0||y===15?'.'.repeat(16):'.'+r.slice(1,15)+'.');if(raw.join('').replace(/\./g,'').length<20)throw fail('Модель вернула почти пустой силуэт. Повторите с другой моделью.');
 const grid=shapeGrid(raw,selected);
 const joined=grid.join(''),filled=joined.replace(/\./g,'').length;
 if(filled<20)throw fail('Модель вернула почти пустой силуэт. Повторите с другой моделью.');
 if(selected==='custom'&&filled>165)throw fail('Свободная форма слишком заполнена. Выберите более сильную модель или готовый контур.');
 // A monochrome model silhouette still uses the user's chosen palette. Preserve geometry.
 if(!/[12]/.test(joined)){const mask=grid.map(r=>r.split(''));for(let y=1;y<15;y++)for(let x=1;x<15;x++)if(mask[y][x]!=='.'&&mask[y-1][x]!=='.'&&mask[y+1][x]!=='.'&&mask[y][x-1]!=='.'&&mask[y][x+1]!=='.')mask[y][x]='1';for(let y=1;y<15;y++)grid[y]=mask[y].join('');}
 if(!/[12]/.test(grid.join('')))throw fail('Силуэт слишком тонкий для отображения.');
 if(!keys(p.motions,DESIGN_ACTIONS))throw fail('Нужны все шесть реакций персонажа.');
 const motions={};
 for(const a of DESIGN_ACTIONS){const m=p.motions[a];if(!keys(m,['kind','ms','power'])||!DESIGN_MOTIONS[a].includes(m.kind)||!bounded(m.ms,600,2200)||!bounded(m.power,1,3))throw fail('Недопустимая анимация: '+a);motions[a]={kind:m.kind,ms:m.ms,power:m.power}}
 return {...(selected?{shape:selected}:{}),grid,motions};
}
export function normalizeGeneratedDesign(v){
 const hasShape=Object.hasOwn(v||{},'shape');if(!keys(v,hasShape?['shape','grid','motions','base','accent','style','source']:['grid','motions','base','accent','style','source']))throw fail('Некорректный дизайн персонажа.');
 if(typeof v.base!=='string'||!rgb.test(v.base)||typeof v.accent!=='string'||!rgb.test(v.accent)||!DESIGN_STYLES.includes(v.style))throw fail('Выберите два допустимых цвета и стиль.');
 if(!keys(v.source,['kind','model'])||!['local','online'].includes(v.source.kind)||typeof v.source.model!=='string'||!v.source.model.trim()||v.source.model.length>160||/[\u0000-\u001f\u007f]/.test(v.source.model))throw fail('Не указан источник дизайна.');
 return {...validateDesignPlan({...(hasShape?{shape:v.shape}:{}),grid:v.grid,motions:v.motions}),base:v.base.toLowerCase(),accent:v.accent.toLowerCase(),style:v.style,source:{kind:v.source.kind,model:v.source.model}};
}
