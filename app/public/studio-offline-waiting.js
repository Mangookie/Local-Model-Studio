/* Offline waiting screen. Purely local UI: no network requests, credentials or account data. */
(()=>{
'use strict';
const screen=document.querySelector('#startup-screen'),body=screen?.querySelector('.startup-body');
if(!screen||!body)return;
const title=document.querySelector('#startup-title'),detail=document.querySelector('#startup-detail'),retry=document.querySelector('#startup-retry'),switchKey=document.querySelector('#startup-login'),mark=body.querySelector('.startup-mark'),label=body.querySelector('.startup-label'),line=body.querySelector('.startup-line'),actions=body.querySelector('.startup-actions');
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
const svg=(tag,attrs={})=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node};
const LANG_KEY='studioOfflineLanguageV1';
function readLanguage(){try{const saved=localStorage.getItem(LANG_KEY);if(['ru','en'].includes(saved))return saved}catch{}if(window.StudioI18n?.configured)return window.StudioI18n.language;return (navigator.languages||[navigator.language]).some(v=>typeof v==='string'&&v.toLowerCase().startsWith('ru'))?'ru':'en'}
let lang=readLanguage();
const texts={
 ru:{brand:'LOCAL AI STUDIO',offline:'Нет связи',checking:'Проверяем связь',title:'Studio пока не отвечает',loadingTitle:'Открываем Studio',detail:'Сервер временно недоступен. Ваши чаты и черновики останутся на месте.',loadingDetail:'Проверяем вход в Studio и восстанавливаем экран.',retry:'Повторить подключение',key:'Ввести другой ключ',last:'Последняя попытка',hint:'Можно спокойно подождать здесь.',local:'Локальная игра · без интернета',game:'Звёздный маршрут',intro:'Соединяйте звёзды по порядку и собирайте созвездия.',stars:'Звёзды',score:'Созвездия',reset:'Начать заново',next:'Следующее',progress:'Нажмите звезду',done:'Созвездие готово! Выберите следующее.',miss:'Следующая звезда подсвечена.',star:'Звезда',connected:'соединена',target:'следующая',lang:'Язык меню ожидания',patterns:['Кристалл','Комета','Лист','Орбита','Крыло']},
 en:{brand:'LOCAL AI STUDIO',offline:'Offline',checking:'Checking connection',title:'Studio is not responding',loadingTitle:'Opening Studio',detail:'The server is temporarily unreachable. Your chats and drafts remain in place.',loadingDetail:'Checking sign-in and restoring your workspace.',retry:'Retry connection',key:'Use another key',last:'Last attempt',hint:'You can wait here safely.',local:'Local game · no internet needed',game:'Starlight trail',intro:'Connect the stars in sequence to build constellations.',stars:'Stars',score:'Constellations',reset:'Restart',next:'Next pattern',progress:'Select star',done:'Constellation complete! Choose the next one.',miss:'The next star is highlighted.',star:'Star',connected:'connected',target:'next',lang:'Waiting screen language',patterns:['Crystal','Comet','Leaf','Orbit','Wing']}
};
const t=()=>texts[lang];
screen.setAttribute('role','region');screen.setAttribute('aria-labelledby','startup-title');screen.removeAttribute('aria-live');
const shell=el('div','offline-waiting-shell'),head=el('div','offline-waiting-brand'),brandText=el('div','offline-brand-text'),badge=el('span','offline-state-badge'),badgeDot=el('i','offline-state-dot'),badgeText=el('span');
badge.append(badgeDot,badgeText);brandText.append(label,badge);head.append(mark,brandText);
const statusMeta=el('div','offline-status-meta'),last=el('span','offline-last-attempt'),hint=el('span','offline-safe-hint');statusMeta.setAttribute('role','status');statusMeta.setAttribute('aria-live','polite');statusMeta.append(last,hint);
const locale=el('div','offline-language'),localeLabel=el('span'),ru=el('button','ghost','RU'),en=el('button','ghost','EN');ru.type=en.type='button';locale.setAttribute('role','group');locale.append(localeLabel,ru,en);
const pickLanguage=next=>{lang=next;try{localStorage.setItem(LANG_KEY,lang)}catch{}paintAll()};
ru.onclick=()=>pickLanguage('ru');en.onclick=()=>pickLanguage('en');
body.replaceChildren(head,title,detail,line,statusMeta,actions,locale);body.classList.add('offline-status-card');shell.append(body);screen.replaceChildren(shell);
const panel=el('section','offline-game-card'),panelTop=el('div','offline-game-top'),gameIntro=el('div','offline-game-intro'),gameKicker=el('div','offline-game-kicker'),gameTitle=el('h2','offline-game-title'),gameSub=el('p','offline-game-sub');
gameTitle.id='offline-game-title';panel.setAttribute('aria-labelledby',gameTitle.id);gameIntro.append(gameKicker,gameTitle,gameSub);
const scores=el('div','offline-scorebar'),starsBox=el('div','offline-score-box'),starsLabel=el('span'),starsValue=el('strong'),scoreBox=el('div','offline-score-box'),scoreLabel=el('span'),scoreValue=el('strong');starsBox.append(starsLabel,starsValue);scoreBox.append(scoreLabel,scoreValue);scores.append(starsBox,scoreBox);panelTop.append(gameIntro,scores);
const board=el('div','offline-star-board'),boardTop=el('div','offline-board-label'),patternName=el('span'),patternIndex=el('span'),drawing=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true',class:'offline-path-layer'}),trail=svg('polyline',{points:'',fill:'none','vector-effect':'non-scaling-stroke',class:'offline-path-trail'});drawing.append(trail);
const glow=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true',class:'offline-path-layer'}),glowLine=svg('polyline',{points:'',fill:'none','vector-effect':'non-scaling-stroke',class:'offline-path-glow'});glow.append(glowLine);
boardTop.append(patternName,patternIndex);board.append(boardTop,glow,drawing);
const starLayer=el('div','offline-star-layer');board.append(starLayer);
const footer=el('div','offline-game-footer'),gameStatus=el('p','offline-game-status'),controls=el('div','offline-game-controls'),reset=el('button','ghost'),next=el('button','offline-game-next');reset.type=next.type='button';gameStatus.setAttribute('role','status');gameStatus.setAttribute('aria-live','polite');controls.append(reset,next);footer.append(gameStatus,controls);panel.append(panelTop,board,footer);shell.append(panel);
// Distinct original abstract patterns (no downloaded art, no clock pressure).
const patterns=[
 [[17,47],[39,20],[71,20],[85,51],[60,79],[31,79],[17,47]],
 [[18,73],[34,47],[58,71],[81,37],[59,18],[36,19]],
 [[16,71],[40,75],[66,51],[80,21],[49,23],[25,41]],
 [[19,32],[44,17],[78,32],[82,72],[53,82],[25,65]],
 [[14,48],[36,18],[51,53],[70,18],[86,48],[51,80]]
];
// The first pattern closes geometrically when complete; no overlapping target button.
patterns[0].pop();
let round=0,step=0,score=0,feedback='',starButtons=[],completed=false,lastAttempt=null,observedState='';
const points=()=>patterns[round%patterns.length];
function setStatus(state){const isError=state==='error';if(isError){screen.dataset.offlineGame='active';if(observedState!=='error')lastAttempt=new Date()}observedState=state;screen.dataset.waitingLang=lang;label.textContent=t().brand;badgeText.textContent=isError?t().offline:t().checking;title.textContent=isError?t().title:t().loadingTitle;detail.textContent=isError?t().detail:t().loadingDetail;retry.textContent=t().retry;switchKey.textContent=t().key;last.textContent=lastAttempt?t().last+': '+new Intl.DateTimeFormat(lang==='ru'?'ru-RU':'en-US',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(lastAttempt):'';hint.textContent=t().hint;localeLabel.textContent=t().lang;locale.setAttribute('aria-label',t().lang);ru.setAttribute('aria-pressed',String(lang==='ru'));en.setAttribute('aria-pressed',String(lang==='en'))}
function gameMessage(){if(completed)return t().done;if(feedback==='miss')return t().miss;return t().progress+' '+(step+1)+' / '+points().length}
function paintGame(){
 gameKicker.textContent=t().local;gameTitle.textContent=t().game;gameSub.textContent=t().intro;
 starsLabel.textContent=t().stars;scoreLabel.textContent=t().score;starsValue.textContent=step+'/'+points().length;scoreValue.textContent=String(score);patternName.textContent=t().patterns[round%patterns.length];patternIndex.textContent=String(round+1).padStart(2,'0');
 reset.textContent=t().reset;next.textContent=t().next;next.disabled=!completed;gameStatus.textContent=gameMessage();
 starButtons.forEach((star,i)=>{star.classList.toggle('is-linked',i<step);star.classList.toggle('is-target',i===step&&!completed);star.setAttribute('aria-label',t().star+' '+(i+1)+(i<step?', '+t().connected:i===step?', '+t().target:''));star.setAttribute('aria-disabled',String(i<step||completed));const number=star.querySelector('.offline-star-number');number.textContent=i<step?'':String(i+1)});
 const p=points().slice(0,step);if(completed&&round%patterns.length===0)p.push(points()[0]);const path=p.map(([x,y])=>x+','+y).join(' ');trail.setAttribute('points',path);glowLine.setAttribute('points',path);board.classList.toggle('is-complete',completed)
}
function paintAll(){setStatus(screen.dataset.state||'loading');paintGame()}
function activate(i){if(completed||i<step)return;if(i!==step){feedback='miss';paintGame();return}step++;feedback='';if(step===points().length){score++;completed=true}paintGame()}
function arrowFocus(i,e){
 const vectors={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};const d=vectors[e.key];if(!d)return;e.preventDefault();
 const p=points(),a=p[i];let best=-1,bestScore=Infinity;
 for(let j=0;j<p.length;j++){if(j===i)continue;const dx=p[j][0]-a[0],dy=p[j][1]-a[1],forward=dx*d[0]+dy*d[1],side=Math.abs(dx*d[1]-dy*d[0]);if(forward<=0)continue;const rank=forward+side*2;if(rank<bestScore){bestScore=rank;best=j}}
 if(best<0)best=(i+(d[0]+d[1]>0?1:p.length-1))%p.length;starButtons[best]?.focus({preventScroll:true})
}
function makeBoard(focus=false){
 step=0;feedback='';completed=false;starLayer.replaceChildren();starButtons=[];
 points().forEach(([x,y],i)=>{const star=el('button','offline-star'),number=el('span','offline-star-number'),spark=svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true',class:'offline-star-icon'});spark.append(svg('path',{d:'M12 1.5 14.8 9.2 22.5 12 14.8 14.8 12 22.5 9.2 14.8 1.5 12 9.2 9.2Z',fill:'currentColor'}));star.append(spark,number);star.type='button';star.style.left=x+'%';star.style.top=y+'%';star.addEventListener('click',()=>activate(i));star.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)activate(i);return}arrowFocus(i,e)});starLayer.append(star);starButtons.push(star)});
 paintGame();if(focus)starButtons[0]?.focus({preventScroll:true})
}
reset.onclick=()=>{round=0;score=0;makeBoard(true)};
next.onclick=()=>{if(!completed)return;round++;makeBoard(true)};
makeBoard();paintAll();
const observer=new MutationObserver(records=>{if(records.some(r=>r.attributeName==='data-state'))setStatus(screen.dataset.state||'loading')});
observer.observe(screen,{attributes:true,attributeFilter:['data-state']});
document.addEventListener('studio:languagechange',e=>{if(e.detail?.configured&&['ru','en'].includes(e.detail.language)){lang=e.detail.language;try{localStorage.setItem(LANG_KEY,lang)}catch{}paintAll()}});
window.addEventListener('storage',e=>{if(e.key===LANG_KEY&&['ru','en'].includes(e.newValue)){lang=e.newValue;paintAll()}});
window.StudioOfflineWaiting=Object.freeze({refresh:paintAll});
})();
