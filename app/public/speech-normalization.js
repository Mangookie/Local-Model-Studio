/* Local, deterministic spoken rendering: no AI calls, no evaluation, no transcript mutation. */
(()=>{
'use strict';
const RU={a:'а',b:'бэ',c:'цэ',d:'дэ',e:'е',f:'эф',g:'джи',h:'аш',i:'и',j:'джей',k:'ка',l:'эль',m:'эм',n:'эн',o:'о',p:'пэ',q:'ку',r:'эр',s:'эс',t:'тэ',u:'у',v:'вэ',w:'дубль-вэ',x:'икс',y:'игрек',z:'зет'};
const GREEK={alpha:['альфа','alpha'],beta:['бета','beta'],gamma:['гамма','gamma'],delta:['дельта','delta'],epsilon:['эпсилон','epsilon'],varepsilon:['эпсилон','epsilon'],theta:['тета','theta'],lambda:['лямбда','lambda'],mu:['мю','mu'],nu:['ню','nu'],xi:['кси','xi'],pi:['пи','pi'],rho:['ро','rho'],sigma:['сигма','sigma'],tau:['тау','tau'],phi:['фи','phi'],varphi:['фи','phi'],psi:['пси','psi'],omega:['омега','omega'],infty:['бесконечность','infinity']};
const SYMBOLS={'α':'alpha','β':'beta','γ':'gamma','δ':'delta','ε':'epsilon','θ':'theta','λ':'lambda','μ':'mu','ν':'nu','ξ':'xi','π':'pi','ρ':'rho','σ':'sigma','τ':'tau','φ':'phi','ψ':'psi','ω':'omega','∞':'infty'};
const WORDS={'+':['плюс','plus'],'-':['минус','minus'],'−':['минус','minus'],'=':['равно','equals'],'≠':['не равно','is not equal to'],'<':['меньше','less than'],'>':['больше','greater than'],'≤':['меньше или равно','less than or equal to'],'≥':['больше или равно','greater than or equal to'],'×':['умножить на','times'],'*':['умножить на','times'],'·':['умножить на','times'],'÷':['разделить на','divided by'],'/':['разделить на','divided by'],'±':['плюс-минус','plus or minus'],'≈':['приблизительно равно','approximately equals'],'!':['факториал','factorial'],',':['запятая','comma']};
const CMD={cdot:'·',times:'×',div:'÷',pm:'±',le:'≤',leq:'≤',ge:'≥',geq:'≥',neq:'≠',ne:'≠',approx:'≈'};
const SUP={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
const mode=(s,l)=>l==='ru'||l==='en'?l:/[а-яё]/iu.test(s)?'ru':'en';
const compact=s=>String(s).replace(/\s+/gu,' ').trim();
const word=(s,lang)=>{const a=lang==='ru'?0:1;if(SYMBOLS[s])return GREEK[SYMBOLS[s]][a];if(GREEK[s])return GREEK[s][a];if(/^[a-z]$/i.test(s))return lang==='ru'?RU[s.toLowerCase()]:s.toLowerCase();return s};
function speakMath(raw,lang,depth=0){
 const ru=lang==='ru',tr=(a,b)=>ru?a:b;if(depth>24||String(raw).length>4000)return tr('Сложная формула приведена в чате.','The complex formula is in the chat.');const sub=(value)=>speakMath(value,lang,depth+1);
 let s=String(raw).replace(/\\(?:left|right|displaystyle|textstyle)\b/g,'').replace(/\\[,;! ]/g,' ').replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/gu,m=>'^{' + Array.from(m,x=>SUP[x]).join('')+'}').replace(/[′’]/g,"'").replace(/″/g,"''");
 let i=0;
 function balanced(open,close){if(s[i]!==open)return null;const start=++i;let depth=1;while(i<s.length){const c=s[i++];if(c===open)depth++;else if(c===close&&!--depth)return s.slice(start,i-1)}return s.slice(start)}
 const skip=()=>{while(/\s/u.test(s[i]||'')&&i<s.length)i++};
 function atom(){skip();if(s[i]==='{')return balanced('{','}');if(s[i]==='(')return '('+balanced('(',')')+')';const start=i;if(s[i]==='-'||s[i]==='−')i++;if(s[i]==='\\'){i++;while(/[A-Za-z]/.test(s[i]||''))i++}else if(/[0-9]/.test(s[i]||'')){while(/[0-9.]/.test(s[i]||''))i++}else if(i<s.length)i++;return s.slice(start,i)}
 function parse(stop=''){
  const out=[];while(i<s.length&&s[i]!==stop){skip();if(i>=s.length||s[i]===stop)break;const start=i,c=s[i];
   if(c==='\\'){
    const cmd=(s.slice(i).match(/^\\([A-Za-z]+)/)||[])[1];if(!cmd){out.push(s[++i]||'');i++;continue}i+=cmd.length+1;
    if(['frac','dfrac','tfrac'].includes(cmd)){const n=atom(),d=atom();out.push(tr('дробь, числитель','fraction, numerator')+' '+sub(n)+', '+tr('знаменатель','denominator')+' '+sub(d)+', '+tr('конец дроби','end fraction'));continue}
    if(cmd==='sqrt'){skip();const index=s[i]==='['?balanced('[',']'):null,a=atom();out.push((index?tr('корень степени','root of degree')+' '+sub(index):tr('квадратный корень','square root'))+' '+tr('из','of')+' '+sub(a)+', '+tr('конец корня','end root'));continue}
    if(cmd==='sum'||cmd==='prod'||cmd==='int'){out.push({sum:tr('сумма','sum'),prod:tr('произведение','product'),int:tr('интеграл','integral')}[cmd]);skip();if(s[i]==='_'){i++;out.push(tr('от','from')+' '+sub(atom()))}skip();if(s[i]==='^'){i++;out.push(tr('до','to')+' '+sub(atom()))}continue}
    if(['sin','cos','tan','ln','log','exp','lim'].includes(cmd)){out.push({sin:tr('синус','sine'),cos:tr('косинус','cosine'),tan:tr('тангенс','tangent'),ln:tr('натуральный логарифм','natural log'),log:tr('логарифм','log'),exp:tr('экспонента','exponential'),lim:tr('предел','limit')}[cmd]);continue}
    if(cmd==='text'||cmd==='mathrm'){out.push(atom());continue}
    if(CMD[cmd]){out.push(WORDS[CMD[cmd]][ru?0:1]);continue}
    out.push(word(cmd,lang));continue
   }
   if(c==='('||c==='['||c==='{'){const close={ '(':')','[':']','{':'}'}[c],inside=balanced(c,close),content=sub(inside);if(c==='{')out.push(content);else out.push(tr('открывается скобка','open parenthesis')+' '+content+' '+tr('закрывается скобка','close parenthesis'));continue}
   if(c==='^'){i++;const a=atom();out.push(a==='2'?tr('в квадрате','squared'):a==='3'?tr('в кубе','cubed'):tr('в степени','to the power of')+' '+sub(a));continue}
   if(c==='_'){i++;out.push(tr('с индексом','subscript')+' '+sub(atom()));continue}
   if(c==="'"){let n=0;while(s[i]==="'"){i++;n++}out.push(n===1?tr('штрих','prime'):n===2?tr('два штриха','double prime'):tr('производная порядка','derivative of order')+' '+n);continue}
   if(s.slice(i,i+2)==='<='||s.slice(i,i+2)==='>='){out.push(WORDS[s[i]==='<'?'≤':'≥'][ru?0:1]);i+=2;continue}
   if(WORDS[c]){out.push(WORDS[c][ru?0:1]);i++;continue}
   const numeric=s.slice(i).match(/^\d+(?:[.,]\d+)?/);if(numeric){out.push(numeric[0]);i+=numeric[0].length;continue}
   if(/[a-z]/i.test(c)){
    const name=c;let j=i+1;while(s[j]==="'")j++;
    // f^(n)(a) denotes a derivative, not exponentiation of the function value.
    const formal=s.slice(i).match(/^([a-z])\^(?:\{\(([^{}()]+)\)\}|\(([^{}()]+)\))\(([^()]*)\)/i);
    if(formal){out.push(tr('производная порядка','derivative of order')+' '+sub(formal[2]||formal[3])+' '+tr('функции','of function')+' '+word(formal[1],lang)+' '+tr('в точке','at')+' '+sub(formal[4]));i+=formal[0].length;continue}
    if(s[j]==='('){i=j;const inside=balanced('(',')'),primes=j-start-1;out.push(word(name,lang)+(primes?' '+(primes===1?tr('штрих','prime'):primes===2?tr('два штриха','double prime'):tr('производная порядка','derivative of order')+' '+primes):'')+' '+tr('от','of')+' '+sub(inside));continue}
    out.push(word(name,lang));i++;continue;
   }
   if(SYMBOLS[c]){out.push(word(c,lang));i++;continue}
   if(/[а-яё]/iu.test(c)){const m=s.slice(i).match(/^[а-яё]+/iu)[0];out.push(m);i+=m.length;continue}
   out.push(c);i++;if(i<=start)i=start+1;
  }return compact(out.join(' '))
 }
 return parse()
}
function codeSpeech(code,lang){
 const ru=lang==='ru',tr=(a,b)=>ru?a:b,s=code.trim();
 if(!s)return'';
 if(s.length>100||/[\r\n]/.test(s))return tr('Фрагмент кода находится в чате.','The code is available in the chat.');
 if(/^[a-z0-9α-ω.\s()+\-−^/*=<>′'²³]+$/iu.test(s)&&/[+\-−^/*=<>′'²³]/u.test(s)&&!/[a-z]{3,}/i.test(s))return speakMath(s,lang);
 return compact(s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/\(\)/g,tr(' круглые скобки ',' parentheses ')).replace(/=>/g,tr(' стрелка ',' arrow ')).replace(/\./g,tr(' точка ',' dot ')).replace(/_/g,tr(' подчёркивание ',' underscore ')).replace(/\(/g,tr(' открывается скобка ',' open parenthesis ')).replace(/\)/g,tr(' закрывается скобка ',' close parenthesis ')).replace(/\[/g,tr(' открывается квадратная скобка ',' open bracket ')).replace(/\]/g,tr(' закрывается квадратная скобка ',' close bracket ')).replace(/[{};]/g,' ').replace(/==/g,tr(' равно равно ',' double equals ')).replace(/=/g,tr(' равно ',' equals ')));
}
function normalize(text,language='auto'){
 if(typeof text!=='string')return'';const lang=mode(text,language),tr=(a,b)=>lang==='ru'?a:b,parts=[];
 const stash=s=>'\uE000'+(parts.push(s)-1)+'\uE001';
 let s=text.replace(/[\uE000\uE001]/g,' ').replace(/\x60\x60\x60[^\n]*\n[\s\S]*?(?:\x60\x60\x60|$)/g,()=>stash(tr('Фрагмент кода находится в чате.','The code is available in the chat.'))).replace(/\x60([^\x60\n]+)\x60/g,(_,c)=>stash(codeSpeech(c,lang)));
 s=s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)\$/g,(all,a,b,c,d,offset,source)=>{const m=a??b??c??d;if(d&&(/^\d+(?:[.,]\d+)?\s+\p{L}/u.test(d)&&/\d/.test(source[offset+all.length]||'')||!/[a-zа-яα-ω\\^_=+*/()′'²³−]/iu.test(m)))return all;return stash(speakMath(m,lang))});
 // Only unambiguous inline mathematical notation. Natural language, names and ordinary hyphens stay intact.
 s=s.replace(/([a-z])([′’″]+)(?=\()/gi,(_,a,p)=>a+p.replace(/[′’]/g,"'").replace(/″/g,"''"));
 const atom=String.raw`(?:[a-zα-ω](?:['′]{1,3})?\([a-z0-9α-ω+−\-^*/ ]{1,40}\)|\([a-z0-9α-ω+−\-*/ ]{1,40}\)|[a-zα-ω]|\d{1,8}(?:\.\d+)?)\s*(?:\^(?:\{[^{}]{1,20}\}|\([^()]{1,20}\)|[a-z0-9]+)|[²³⁴⁵⁶⁷⁸⁹])?!?`;
 const chained=new RegExp(String.raw`(?<![\p{L}\p{N}(])`+atom+String.raw`(?:\s*(?:[-−+*/=×÷]|<=|>=|≤|≥|≈|≠)\s*`+atom+String.raw`){1,8}(?![\p{L}\p{N}])`,'giu');
 s=s.replace(chained,m=>/^\s*\d{1,4}(?:[-/.]\d{1,4}){1,2}\s*$/.test(m)?m:stash(speakMath(m,lang)));
 s=s.replace(/(?<![\p{L}\p{N}])(?:[a-z]\^(?:\{\([^{}()]+\)\}|\([^{}()]+\))\([^()]+\)|[a-z](?:['′]{1,3})?\([a-z0-9α-ω+−\-^*/ ]{1,40}\)|\([a-z0-9α-ω+−\-*/ ]{1,40}\)\^(?:\{[^{}]{1,20}\}|[a-z0-9]+)|[a-zα-ω]\^(?:\{[^{}]{1,20}\}|\([^()]{1,20}\)|[a-z0-9]+)|[a-zα-ω][²³⁴⁵⁶⁷⁸⁹]|[a-zα-ω0-9]!|[a-zα-ω0-9](?:\s*[-−+*/=]\s*[a-zα-ω0-9]){1,8})(?![\p{L}\p{N}])/giu,m=>stash(speakMath(m,lang)));
 s=s.replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/^\s{0,3}#{1,6}\s+/gm,'').replace(/^\s{0,3}[-*+]\s+/gm,'').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/__([^_]+)__/g,'$1').replace(/\uE000(\d+)\uE001/g,(_,n)=>parts[Number(n)]??'');
 return compact(s)
}
globalThis.StudioSpeechNormalization={normalize,speakMath};
})();
