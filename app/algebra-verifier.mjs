// Bounded exact rational arithmetic; never evaluates JavaScript or invokes a process.
const ZERO=[0n,1n], ONE=[1n,1n];
const abs=n=>n<0n?-n:n;
function gcd(a,b){a=abs(a);b=abs(b);while(b){[a,b]=[b,a%b]}return a||1n}
function rational(n,d=1n){if(!d)throw Error('division by zero');if(d<0n){n=-n;d=-d}const g=gcd(n,d);n/=g;d/=g;if(abs(n).toString().length>100||d.toString().length>100)throw Error('number limit');return [n,d]}
const add=(a,b)=>rational(a[0]*b[1]+b[0]*a[1],a[1]*b[1]);
const neg=a=>[-a[0],a[1]];
const sub=(a,b)=>add(a,neg(b));
const mul=(a,b)=>rational(a[0]*b[0],a[1]*b[1]);
const div=(a,b)=>rational(a[0]*b[1],a[1]*b[0]);
const fmt=a=>a[1]===1n?String(a[0]):String(a[0])+'/'+String(a[1]);
const polynomial=n=>[n,ZERO,ZERO];
const pAdd=(p,q)=>p.map((v,i)=>add(v,q[i]));
const pNeg=p=>p.map(neg);
function pMul(p,q){const out=polynomial(ZERO);for(let i=0;i<3;i++)for(let j=0;j<3;j++){if(!p[i][0]||!q[j][0])continue;if(i+j>2)throw Error('degree');out[i+j]=add(out[i+j],mul(p[i],q[j]))}return out}
function integerSqrt(n){if(n<2n)return n;let x=1n<<BigInt(Math.ceil(n.toString(2).length/2));while(true){const y=(x+n/x)>>1n;if(y>=x)return x;x=y}}
function squareRoot(r){const n=integerSqrt(r[0]),d=integerSqrt(r[1]);return n*n===r[0]&&d*d===r[1]?rational(n,d):null}
function equationInput(prompt){
 if(typeof prompt!=='string'||prompt.length>400)return null;
 let s=prompt.trim().replace(/−/g,'-').replace(/×|·/g,'*').replace(/÷/g,'/').replace(/²/g,'^2').replace(/х/gi,'x');
 // Deliberately only accept a standalone equation or narrowly recognized solve instruction.
 s=s.replace(/^(?:(?:please\s+)?(?:solve(?:\s+(?:the\s+)?(?:quadratic\s+)?equation)?|find\s+(?:the\s+)?(?:real\s+)?roots)|(?:пожалуйста,?\s+)?(?:реши(?:те)?(?:\s+(?:квадратное\s+)?уравнение)?|найди(?:те)?\s+(?:действительные\s+)?корни(?:\s+уравнения)?))\s*[:：]?\s*/i,'');
 // Keep the equation and bounded, whitelisted explanation clauses only. Never
 // silently discard a second equation, arbitrary instructions or requested code.
 const matched=/^([0-9xX+\-*/^().=\s]+)([\s\S]*)$/.exec(s);
 if(!matched)return null;
 const equation=matched[1].trim().replace(/\.$/,'').trim();
 if(!/^[0-9xX+\-*/^().=\s]+$/.test(equation)||!/[xX]/.test(equation)||equation.split('=').length!==2)return null;
 let tail=matched[2].trim(),short=false,substitution=false,discriminant=false;
 const clauses=[
   [/^(?:краткий\s+ответ(?:\s*,\s*до\s+\d{1,3}\s+слов)?|brief\s+answer(?:\s*,\s*up\s+to\s+\d{1,3}\s+words)?|short\s+answer)/iu,'short'],
   [/^(?:проверь(?:те)?\s+(?:(?:оба|все)\s+)?кор(?:ня|ни)\s+подстановкой|выполни(?:те)?\s+проверку\s+подстановкой|проверь(?:те)?\s+подстановкой|(?:check|verify)\s+(?:(?:both|all|the)\s+)*(?:roots|solutions)\s+by\s+substitution)/iu,'substitution'],
   [/^(?:(?:объясни(?:те)?|вычисли(?:те)?|найди(?:те)?)\s+дискриминант|(?:explain|calculate|compute|find)\s+(?:the\s+)?discriminant)/iu,'discriminant'],
   [/^(?:найди(?:те)?\s+(?:(?:оба|все|действительные)\s+)*кор(?:ня|ни)|find\s+(?:(?:both|all|the|real)\s+)*(?:roots|solutions)|объясни(?:те)?\s+решение|explain\s+(?:the\s+)?solution)/iu,'explain']
 ];
 // A punctuation or word boundary must precede every following clause.
 // Accept combined sentences, commas and conjunctions, but never arbitrary suffixes.
 for(let i=0;tail&&i<8;i++){
   tail=tail.replace(/^[,.;:!?]+\s*/u,'').replace(/^(?:и|and)\s+/iu,'').trim();
   if(!tail)break;
   const clause=clauses.find(([pattern])=>pattern.test(tail));if(!clause)return null;
   const end=clause[0].exec(tail)[0].length;
   if(tail.length>end&&!/^[\s,.;:!?]/u.test(tail.slice(end)))return null;
   if(clause[1]==='short')short=true;
   else if(clause[1]==='substitution')substitution=true;
   else if(clause[1]==='discriminant')discriminant=true;
   tail=tail.slice(end).trim();
 }
 if(tail.replace(/^[.!?]+$/u,''))return null;
 return {equation,short,substitution,discriminant};
}
function parse(s){
 const tokens=s.match(/\d+(?:\.\d+)?|[xX+\-*/^()]/g)||[];
 if(tokens.join('')!==s.replace(/\s/g,'')||tokens.length>100)throw Error('token limit');
 let i=0,depth=0;
 const peek=()=>tokens[i];
 function atom(){
   const t=tokens[i++];if(!t)throw Error('missing operand');
   if(t==='('){if(++depth>12)throw Error('nesting');const p=sum();if(tokens[i++]!==')')throw Error('parenthesis');depth--;return p}
   if(/^x$/i.test(t))return [ZERO,ONE,ZERO];
   if(/^\d+(?:\.\d+)?$/.test(t)&&t.length<=16){const [whole,f='']=t.split('.');return polynomial(rational(BigInt(whole+f),10n**BigInt(f.length)))}
   throw Error('operand');
 }
 function power(){let p=atom();if(peek()==='^'){i++;const exponent=tokens[i++];if(!['1','2'].includes(exponent))throw Error('exponent');
   if(exponent==='2')p=pMul(p,p)
 }return p}
 function unary(){if(peek()==='+'||peek()==='-'){const op=tokens[i++],p=unary();return op==='-'?pNeg(p):p}return power()}
 function product(){let p=unary();while(i<tokens.length){const t=peek();if(t==='*'||t==='/'){i++;const q=unary();if(t==='*')p=pMul(p,q);else{if(q[1][0]||q[2][0])throw Error('variable denominator');p=p.map(v=>div(v,q[0]))}}else if(t==='('||/^x$/i.test(t)){p=pMul(p,power())}else break}return p}
 function sum(){let p=product();while(peek()==='+'||peek()==='-'){const t=tokens[i++],q=product();p=pAdd(p,t==='-'?pNeg(q):q)}return p}
 const out=sum();if(i!==tokens.length)throw Error('trailing input');return out;
}

// Deliberately narrow direct calculator for an explicit standalone arithmetic prompt.
// Exact rational operations share the existing bounded polynomial parser (no eval).
export function calculateStandaloneArithmetic(prompt){
 if(typeof prompt!=='string'||prompt.length>180||/[\r\n]/.test(prompt))return null;
 const source=prompt.trim();
 const prefix=/^(?:(?:please\s+)?(?:calculate|compute|what\s+is|answer\s+only\s+with\s+the\s+number)|(?:пожалуйста,?\s+)?(?:вычисли(?:те)?|посчитай(?:те)?|сколько(?:\s+будет)?|ответь(?:те)?\s+только\s+числом))\s*[:：]?\s+/iu;
 const explicit=prefix.test(source);
 let expression=source.replace(prefix,'').replace(/[!?]$/,'').replace(/\.$/,'').trim();
 if(!explicit&&(/^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\/\d{1,2})$/.test(expression)))return null;
 expression=expression.replace(/−/g,'-').replace(/×|·/g,'*').replace(/÷/g,'/').replace(/²/g,'^2').replace(/(\d),(?=\d)/g,'$1.');
 if(!/^[0-9+\-*/^(). \t]+$/.test(expression)||!/[\d)]\s*[+\-*/^]\s*[+\-(\d]/.test(expression))return null;
 try { const [value,b,a]=parse(expression);if(b[0]||a[0])return null;return {text:fmt(value),expression,method:'exact_rational_arithmetic'}; }catch{return null}
}
const emptyList=value=>value===undefined||Array.isArray(value)&&value.length===0;
export function exactChatCalculation(input){
 if(!input||input.useExactCalculator!==true||input.reasoning===true||input.personaDesign===true||input.projectId!=null||input.visualPrompt!=null||input.visualIntent!=null&&input.visualIntent!=='off'||!emptyList(input.selectedFiles)||!emptyList(input.webSources)||!emptyList(input.sources)||!Array.isArray(input.messages)||input.messages.length!==1)return null;
 const message=input.messages[0];if(!message||message.role!=='user'||!emptyList(message.images)||Object.keys(message).some(k=>!['role','content','images'].includes(k)))return null;
 return calculateStandaloneArithmetic(message.content)??solvePolynomialEquation(message.content);
}

export function solvePolynomialEquation(prompt){
 const parsed=equationInput(prompt);if(!parsed)return null;const {equation,short,substitution,discriminant}=parsed;
 try{
   const [left,right]=equation.split('='),leftPolynomial=parse(left),rightPolynomial=parse(right),[c,b,a]=pAdd(leftPolynomial,pNeg(rightPolynomial));
   const coefficients={a:fmt(a),b:fmt(b),c:fmt(c)}, header='Локальный точный алгебраический калькулятор (действительные числа).\nУравнение: '+equation+'\nПосле раскрытия скобок и переноса влево: ('+fmt(a)+')x² + ('+fmt(b)+')x + ('+fmt(c)+') = 0.';
   let kind,roots=[],explanation;
   if(!a[0]&&!b[0]){kind=c[0]?'none':'all';explanation=c[0]?'Постоянное ненулевое равенство невозможно. Действительных корней нет.':'Получается тождество 0 = 0. Решение: все действительные x.'}
   else if(!a[0]){kind='linear';roots=[fmt(div(neg(c),b))];explanation='Линейное уравнение: x = -c/b = '+roots[0]+'.'}
   else{
     const d=sub(mul(b,b),mul(rational(4n),mul(a,c))),den=mul(rational(2n),a),base=neg(b);
     const prefix='Дискриминант D = b² − 4ac = ('+fmt(b)+')² − 4·('+fmt(a)+')·('+fmt(c)+') = '+fmt(d)+'. ';
     if(d[0]<0n){kind='none';explanation=prefix+'D < 0: действительных корней нет.'}
     else if(!d[0]){kind='double';roots=[fmt(div(base,den))];explanation=prefix+'D = 0: один различный действительный корень x = '+roots[0]+'.'}
     else{kind='two';const sq=squareRoot(d);
       roots=sq?[fmt(div(sub(base,sq),den)),fmt(div(add(base,sq),den))]:['('+fmt(base)+' − √('+fmt(d)+'))/('+fmt(den)+')','('+fmt(base)+' + √('+fmt(d)+'))/('+fmt(den)+')'];
       explanation=prefix+'D > 0: два различных действительных корня по формуле x = (−b ± √D)/(2a).\nОтвет: x = '+roots.join(' или x = ')+'.';
     }
   }
   // Verify every rational root against the original normalized coefficients.
   // Irrational roots are represented exactly by the quadratic formula.
   for(const root of roots.filter(x=>/^-?\d+(?:\/\d+)?$/.test(x))){
     const [n,d='1']=root.split('/'),x=rational(BigInt(n),BigInt(d));
     if(add(mul(add(mul(a,x),b),x),c)[0]!==0n)throw Error('root residual');
   }
   let text=header+'\n'+explanation;
   if(short&&!discriminant&&roots.length)text='Точный локальный калькулятор. Ответ: x = '+roots.join(' или x = ')+'.';
   if(substitution){
     if(roots.length&&roots.every(x=>/^-?\d+(?:\/\d+)?$/.test(x))){
       const valueAt=(p,x)=>add(mul(add(mul(p[2],x),p[1]),x),p[0]);
       text+='\nПроверка подстановкой:\n'+roots.map(root=>{
         const [n,d='1']=root.split('/'),x=rational(BigInt(n),BigInt(d));
         const l=valueAt(leftPolynomial,x),r=valueAt(rightPolynomial,x);
         return 'x = '+root+': '+equation.replace(/x/gi,'('+root+')')+'; левая часть = '+fmt(l)+', правая часть = '+fmt(r)+'.';
       }).join('\n')+'\nОбе части равны для каждого корня.';
     }else if(roots.length&&a[0]){
       text+='\nПроверка подстановкой обоих точных корней: для x = (−b ± √D)/(2a) выражение ax² + bx + c = (D − b² + 4ac)/(4a) = 0, так как D = b² − 4ac.';
     }else if(kind==='none')text+='\nПроверять подстановкой нечего: действительных корней нет.';
   }
   return {method:'exact_polynomial_real_roots',equation,coefficients,kind,roots,text};
 }catch{return null}
}