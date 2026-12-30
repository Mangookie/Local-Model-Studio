/* Local copy of Studio's built-in character pixel data (persona.js). */
const PIXELS={
 pixelCat:{body:[
  [2,2,2,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,2,5,'ink'],
  [2,3,2,4,'base'],[4,4,2,3,'accent'],[10,4,2,3,'accent'],[12,3,2,4,'base'],
  [3,6,10,1,'ink'],[2,7,12,5,'ink'],[3,12,10,2,'ink'],
  [4,7,8,1,'light'],[3,8,10,4,'base'],[4,12,8,1,'shade'],
  [3,13,3,1,'shade'],[10,13,3,1,'shade'],[7,10,2,1,'accent'],
  [5,11,6,1,'light'],[1,9,2,1,'light'],[13,10,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#37304d',base:'#a69bd5',light:'#d7d0f0',shade:'#6b5c9b',accent:'#e9a6b6',eye:'#352840'}},
 pixelFox:{body:[
  [2,1,1,6,'ink'],[3,2,1,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,1,5,'ink'],[13,1,1,6,'ink'],
  [3,3,1,5,'base'],[4,4,2,4,'accent'],[10,4,2,4,'accent'],[12,3,1,5,'base'],
  [5,5,6,1,'ink'],[3,6,10,2,'ink'],[2,8,12,3,'ink'],[3,11,10,1,'ink'],[5,12,6,1,'ink'],[7,13,2,1,'ink'],
  [4,7,8,1,'light'],[3,8,10,3,'base'],[4,10,3,2,'cream'],[9,10,3,2,'cream'],[6,11,4,2,'cream'],[7,12,2,1,'ink'],[4,5,1,2,'base'],[11,5,1,2,'base'],
  [1,11,2,1,'shade'],[13,11,2,1,'shade']
 ],eyes:[[5,8,1,2],[10,8,1,2]],colors:{ink:'#4b2d2b',base:'#df905d',light:'#ffd2a0',shade:'#ad563d',accent:'#9a574c',cream:'#fff0df',eye:'#4b2d2b'}},
 pixelBot:{body:[
  [7,1,2,2,'ink'],[7,1,1,1,'accent'],[7,3,2,1,'light'],[4,4,8,1,'ink'],[3,5,10,8,'ink'],
  [2,7,2,4,'shade'],[12,7,2,4,'shade'],[4,5,8,1,'light'],[4,6,8,6,'base'],[5,7,6,4,'screen'],
  [5,11,6,1,'shade'],[5,13,2,1,'ink'],[9,13,2,1,'ink'],[7,12,2,1,'accent'],[4,6,1,1,'accent']
 ],eyes:[[6,8,1,2],[9,8,1,2]],colors:{ink:'#25494b',base:'#83b9b1',light:'#c8f1e2',shade:'#548e88',accent:'#f2ce86',screen:'#263d49',eye:'#c0ffe0'}},
 pixelSlime:{body:[
  [6,4,4,1,'ink'],[4,5,8,1,'ink'],[3,6,10,1,'ink'],[2,7,12,6,'ink'],[3,13,10,1,'ink'],
  [6,5,4,1,'light'],[4,6,8,1,'base'],[3,7,10,5,'base'],[4,12,8,1,'shade'],[4,7,2,2,'light'],
  [7,11,2,1,'ink'],[3,10,2,1,'accent'],[11,10,2,1,'accent'],[7,2,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#28513f',base:'#83c8a4',light:'#c7f7d8',shade:'#4e9c78',accent:'#f2d594',eye:'#28513f'}},
 pixelGhost:{body:[
  [6,2,4,1,'ink'],[4,3,8,1,'ink'],[3,4,10,1,'ink'],[2,5,12,7,'ink'],[2,12,3,2,'ink'],[6,12,4,2,'ink'],[11,12,3,2,'ink'],
  [4,4,8,1,'light'],[3,5,10,7,'base'],[3,12,2,1,'shade'],[6,12,4,1,'base'],[11,12,2,1,'shade'],
  [4,5,2,2,'light'],[4,10,2,1,'accent'],[10,10,2,1,'accent'],[7,10,2,1,'ink']
 ],eyes:[[5,7,2,2],[9,7,2,2]],colors:{ink:'#55516a',base:'#d6d5ed',light:'#f7f4ff',shade:'#a8a2c6',accent:'#eeb7d2',eye:'#49415e'}}
};
export function renderCompanionCallAvatar(host,profile){if(!host||!profile)return;host.replaceChildren();const v=profile.avatar,builtin=profile.builtin;if(typeof v==='string'&&v.length<350000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)){const img=document.createElement('img');img.src=v;img.alt='';img.addEventListener('error',()=>{host.replaceChildren();renderCompanionCallAvatar(host,{builtin})},{once:true});host.append(img);return}const data=PIXELS[builtin];if(data){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('shape-rendering','crispEdges');svg.dataset.builtin=builtin;for(const [x,y,w,h,key] of [...data.body,...data.eyes.map(a=>[...a,'eye'])]){const r=document.createElementNS(svg.namespaceURI,'rect');for(const [k,v] of Object.entries({x,y,width:w,height:h,fill:data.colors[key]}))r.setAttribute(k,v);svg.append(r)}host.append(svg);return}
 if(!['orbit','lumen','crystal','spark'].includes(builtin))return;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),colors={orbit:['#dda78d','#f3dcc3','#9b6549','#493128'],lumen:['#accbbd','#e4f1e7','#527d7f','#253837'],crystal:['#c6a9dc','#e9d8fa','#756bba','#3a2f50'],spark:['#efc66c','#fff1b5','#c6984c','#5e4425']}[builtin];svg.setAttribute('viewBox','0 0 32 32');svg.dataset.builtin=builtin;const n=(tag,a)=>{const e=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(a))e.setAttribute(k,v);return e};svg.append(n('circle',{cx:16,cy:16,r:13,fill:'none',stroke:colors[0],'stroke-width':1.4,opacity:.65}));const shape=builtin==='crystal'?'16,4 27,11 25,24 16,28 6,24 5,11':builtin==='spark'?'16,3 20,12 29,16 20,20 16,29 12,20 3,16 12,12':null;if(shape)svg.append(n('polygon',{points:shape,fill:colors[0]}));else svg.append(n('rect',{x:7,y:7,width:18,height:18,rx:builtin==='lumen'?6:9,fill:colors[0]}));svg.append(n('ellipse',{cx:13,cy:11,rx:4,ry:2,fill:colors[1],opacity:.75}),n('rect',{x:11,y:14,width:2,height:4,rx:1,fill:colors[3]}),n('rect',{x:19,y:14,width:2,height:4,rx:1,fill:colors[3]}));host.append(svg)}
