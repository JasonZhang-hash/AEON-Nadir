'use strict';
const $=id=>document.getElementById(id);
const canvas=$('sky'), query=new URLSearchParams(location.search);
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const DEG=Math.PI/180, initialYaw=346*DEG, durations=[26,2.7,10.5,16,18,21,30];
const labels=['入场',...Array.from(document.querySelectorAll('[data-kind]'),el=>el.textContent.trim())];
const randomSky=query.has('seed')?seededSky(Number(query.get('seed'))):Math.random;
let skyCone, tracks=[], throws=[], eventSeed=0;
const defaults={orbit:reduce?0:1200,auto:0,profile:1,quality:1,exposure:1,band:1,dawn:1,zoom:1,gravity:.56};
const settings={...defaults};
let historyLog=[];
try{
 Object.assign(settings,JSON.parse(localStorage.getItem('aeon-nadir-v1')||'{}'));
 historyLog=JSON.parse(localStorage.getItem('aeon-sky-log')||'[]').slice(-8);
}catch{}
function save(){
 try{
   localStorage.setItem('aeon-nadir-v1',JSON.stringify(settings));
   localStorage.setItem('aeon-sky-log',JSON.stringify(historyLog));
 }catch{}
}
const skip=query.get('intro')==='off'||(reduce&&query.get('intro')!=='on');
let timeline=skip?26:0,kind=0,paused=query.has('frame'),now=0,yaw=initialYaw,origin=[0,0],drag=null;
let nextReadout=0,manualHide=false,lastInput=performance.now(),lastFrame=0,velocity=0,natural=false,wait=5,dirty=true;
let cursor=[0,0,0],target=[0,0,0],wave=[0,0,12,0];
const pct=(el,t)=>el.style.setProperty('--pct',100*t+'%');
const sliders=[['zoom','放大',65,150],['exposure','曝光',45,175],['band','银河亮度',0,180],['dawn','晨曦光丝',0,210],['gravity','光标引力',0,100]];
for(const [key,label,min,max] of sliders){
 const row=document.createElement('label');
 row.innerHTML=label+'<input type="range" id="'+key+'" min="'+min+'" max="'+max+'"><output id="out-'+key+'"></output>';
 $('ranges').append(row);
}
function sync(){
 for(const key of ['orbit','auto','quality','profile'])$(key).value=settings[key];
 for(const [key,,lo,hi] of sliders){
   let x=Math.round(settings[key]*100);
   $(key).value=x;$('out-'+key).textContent=x+'%';pct($(key),(x-lo)/(hi-lo));
 }
 dirty=true;
}
sync();
for(const key in defaults)$(key).oninput=()=>{
 settings[key]=Number($(key).value)/($(key).type==='range'?100:1);
 if(key==='auto')wait=5;
 if(key==='orbit')velocity=0;
 sync();save();
};
function togglePanel(show){
 $('panel').hidden=!show;
 $('settings').setAttribute('aria-expanded',show);
 if(show)toggleEvents(false);
}
function toggleEvents(show){
 $('events').hidden=!show;
 $('choose').setAttribute('aria-expanded',show);
 if(show)togglePanel(false);
}
function closeMenus(){togglePanel(false);toggleEvents(false)}
function wake(){
 lastInput=performance.now();
 if(!manualHide)document.body.classList.remove('quiet');
}
function play(){paused=!paused;dirty=true;wake()}
function start(type=0,elapsed=0,isNatural=false,random=randomSky){
 kind=type;timeline=elapsed;natural=isNatural;paused=false;dirty=true;
 const aspect=innerWidth/innerHeight;
 tracks=[];
 if(type===1||type===2){
   tracks=meteorTrain(makeLeader(aspect,random),aspect,random,type===2);
   kind=tracks.length>1?2:1;
 }
 origin=eventSource(type,yaw,settings.zoom,aspect,random,skyCone);
 eventSeed=(type===5||type===6)?random()*6.283185:0;
 if(!type)throws=[];
 if(kind&&!isNatural)velocity=0;
 if(!type&&elapsed===0){yaw=initialYaw;velocity=0;wave[2]=12}
 if(!isNatural){closeMenus();wake()}
}
function finish(){
 if(natural&&(kind===4||kind===6&&settings.profile>0)){
    historyLog.push([...origin,kind,settings.profile]);historyLog=historyLog.slice(-8);save();
 }
 kind=0;timeline=26;natural=false;tracks=[];dirty=true;
 wait=settings.auto===2?6:Math.max(4,-Math.log(1-Math.random())*19);
}
function readout(){
 const active=kind||timeline<26, f=timeline/durations[kind];
 const text=active?(kind===2?'流星雨':labels[kind]):'环绕观测';
 $('mode').textContent=!active&&!settings.orbit?'定点观测':text;
 $('readout').textContent=active?timeline.toFixed(2)+' / '+durations[kind].toFixed(2)+' s':((yaw/DEG%360+360)%360).toFixed(2)+'°';
 $('rail').hidden=$('skip').hidden=!active;
 $('skip').firstChild.nodeValue=kind?'结束天象':'跳过入场';
 $('seek').value=f;pct($('seek'),f);
 $('glyph').setAttribute('d',paused?'M7 4l12 8-12 8z':'M8 5v14m8-14v14');
 $('play').setAttribute('aria-label',paused?'播放':'暂停');
}
$('bearing').onchange=()=>{
  if($('bearing').value==='')return;
  yaw=Number($('bearing').value)*DEG; velocity=0;dirty=true;
  $('bearing').value='';
 };
$('reset').onclick=()=>{Object.assign(settings,defaults);velocity=0;yaw=initialYaw;sync();save()};
$('settings').onclick=()=>togglePanel($('panel').hidden);
$('close').onclick=closeMenus;
$('choose').onclick=()=>toggleEvents($('events').hidden);
document.querySelectorAll('[data-kind]').forEach(el=>el.onclick=()=>start(+el.dataset.kind));
$('play').onclick=play;
$('again').onclick=()=>start();
$('skip').onclick=()=>{natural=false;finish();paused=false;closeMenus()};
$('seek').oninput=()=>{paused=true;timeline=+$('seek').value*durations[kind];dirty=true};
async function fullscreen(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{$('screen').hidden=true}
}
$('screen').onclick=fullscreen;
if(!document.fullscreenEnabled)$('screen').hidden=true;
addEventListener('keydown',e=>{
 wake();
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==='Escape'){manualHide=false;wake();closeMenus();return}
 if(e.target.matches('select,input')&&e.code!=='Space')return;
 if(e.code==='Space'&&e.target.matches('button')&&e.target.matches(':focus-visible'))return;
 switch(e.code){
 case 'Space':e.preventDefault();play();break;
 case 'KeyR':start();break;
 case 'KeyS':togglePanel($('panel').hidden);break;
 case 'KeyF':fullscreen();break;
 case 'KeyH':manualHide=!manualHide;closeMenus();document.body.classList.toggle('quiet',manualHide);break;
 case 'ArrowLeft':case 'ArrowRight':
   if(kind||timeline<26){paused=true;timeline=Math.min(durations[kind],Math.max(0,timeline+(e.code==='ArrowRight'?1:-1)/60));dirty=true}
   break;
 default:if(/^[1-6]$/.test(e.key))start(+e.key);
 }
});
function coords(e){return [(2*e.clientX-innerWidth)/innerHeight,1-2*e.clientY/innerHeight]}
addEventListener('pointermove',wake);
addEventListener('pointerdown',wake);
addEventListener('focusin',wake);
const fingers=new Map();
function panX(){
 let x=0;
 for(const f of fingers.values())x+=f.x;
 return x/fingers.size;
}
function point(e){return {x:e.clientX,y:e.clientY,t:e.timeStamp}}
function addSample(e){
 const p=point(e),last=drag.samples.at(-1);
 if(p.x===last.x&&p.y===last.y&&p.t===last.t)return;
 drag.total+=Math.hypot(p.x-last.x,p.y-last.y);
 drag.samples.push(p);
 if(drag.samples.length>192)drag.samples.splice(1,64);
}
function throwStar(){
 if(paused)return;
 const leader=launchStroke(drag.samples,innerWidth,innerHeight);
 if(!leader)return;
 const train=meteorTrain(leader,innerWidth/innerHeight,randomSky);
 throws.push({start:now,tracks:train});
 if(throws.length>14)throws.shift();
 dirty=true;
}
function resetPointer(){
 drag=null;fingers.clear();target[2]=0;canvas.classList.remove('panning');
}
function panBegin(e){
 drag={mode:'orbit',x:panX(),t:e.timeStamp};
 velocity=0;
 target[2]=0;
 canvas.classList.add('panning');
}
function panEnd(e){
 if(drag?.mode==='orbit'){
   velocity*=Math.exp(-Math.max(0,e.timeStamp-drag.t)/74);
   drag={mode:'spent'};
   canvas.classList.remove('panning');
 }
}
function panMove(e){
 const x=panX(), dx=x-drag.x;
 if(!dx)return;
 if(kind||timeline>=26){
   const dt=Math.max(.008,(e.timeStamp-drag.t)/1000);
   const shift=-dx*.98/(innerHeight*settings.zoom);
   yaw+=shift;
   velocity+=(Math.max(-3,Math.min(3,shift/dt))-velocity)*(1-Math.exp(-dt*24));
   dirty=true;
 }
 drag.x=x;drag.t=e.timeStamp;
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.onpointerdown=e=>{
 if(manualHide){manualHide=false;wake()}
 if(!$('panel').hidden||!$('events').hidden){closeMenus();return}
 if(e.pointerType==='mouse'&&!(e.buttons&3))return;
 canvas.setPointerCapture(e.pointerId);
 fingers.set(e.pointerId,point(e));
 if(fingers.size>1||(e.buttons&3)===3){panBegin(e);return}
 velocity=0;
 drag=e.button===0?{mode:'stroke',samples:[point(e)],total:0}:{mode:'waiting'};
};
canvas.onpointermove=e=>{
 target=[...coords(e),1];
 if(!drag||!fingers.has(e.pointerId))return;
 fingers.set(e.pointerId,point(e));
 // Pointer Events reports the second mouse button as a move, not another down.
 const orbit=e.pointerType==='touch'?fingers.size>1:(e.buttons&3)===3;
 if(orbit){
   target[2]=0;
   if(drag.mode!=='orbit')panBegin(e);
   else panMove(e);
   return;
 }
 if(drag.mode==='orbit'){panEnd(e);return}
 if(drag.mode!=='stroke'||!(e.buttons&1))return;
 for(const sample of e.getCoalescedEvents?.()||[])addSample(sample);
 addSample(e);
};
canvas.onpointerleave=()=>target[2]=0;
canvas.onpointerup=e=>{
 if(!fingers.has(e.pointerId))return;
 if(drag?.mode==='stroke'&&e.button===0){
   addSample(e);
   if(drag.total<6)wave=[...coords(e),0,1];
   else throwStar();
 }
 panEnd(e);
 fingers.delete(e.pointerId);
 if(fingers.size>1)panBegin(e);
 if(!fingers.size)drag=null;
 if(e.pointerType==='touch')target[2]=0;
};
canvas.onpointercancel=resetPointer;
canvas.onlostpointercapture=e=>{if(fingers.has(e.pointerId))resetPointer()};
window.addEventListener('blur',()=>{resetPointer();velocity=0});


canvas.onwheel=e=>{
 settings.zoom=Math.min(1.5,Math.max(.65,settings.zoom*Math.exp(-e.deltaY*.001)));sync();save();wake()
};
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();$('load').hidden=false});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
addEventListener('resize',()=>{dirty=true});
document.addEventListener('visibilitychange',()=>{lastFrame=0;dirty=true});
function update(dt){
 if(paused)return;
 now+=dt;
 for(let i=0;i<3;i++)cursor[i]+=(target[i]-cursor[i])*(1-Math.exp(-dt*9));
 wave[2]+=dt;
 while(throws.length&&now-throws[0].start>(throws[0].tracks.length===1?1:10.5))throws.shift();
 if(kind||timeline<26){
   timeline+=dt;
   if(timeline>=durations[kind])finish();
 }else if(settings.auto){
   wait-=dt;
   if(wait<0){
     start(nextSkyEvent(randomSky,settings.auto===2),0,true);
   }
 }
 if(kind||timeline>=26){
   if(!drag){
     const decay=Math.exp(-dt*4.6);yaw+=velocity*(1-decay)/4.6;velocity*=decay;
     if(settings.orbit&&(!kind||(natural&&kind!==5&&kind!==6)))yaw+=dt*2*Math.PI/settings.orbit;
   }
 }
}
async function init(){
 const {render,cone}=await createUniverse(canvas,()=>{dirty=true});
 skyCone=cone;
 if(query.has('angle')&&Number.isFinite(+query.get('angle')))yaw=+query.get('angle')*DEG;
 if(query.has('event'))start(Math.max(0,Math.min(6,parseInt(query.get('event'))||0)));
 if(query.has('start'))timeline=Math.min(durations[kind],Math.max(0,Number(query.get('start'))||0));
 if(query.has('frame')){timeline=Math.min(durations[kind],Math.max(0,Number(query.get('frame'))||0));paused=true}
 function draw(){
   const meteors=[];
   function collect(list,t){
     for(const track of list){
       const spark=sampleMeteor(track,t);
       if(spark)meteors.push(spark);
     }
   }
   // A short wake follows the live stroke. The released head starts on
   // exactly the same projected point, with the measured hand velocity.
   if(!paused&&drag?.mode==='stroke'&&drag.total>=6){
     const motion=launchStroke(drag.samples,innerWidth,innerHeight);
     if(motion){
       const recent=performance.now()-drag.samples.at(-1).t;
       const flux=motion.flux*(1-ease(28,160,recent))*.68;
       if(flux>0)collect([{...motion,flux,tint:[.84,.93,1.]}],0);
     }
   }
   if(tracks.length)collect(tracks,timeline);
   for(const burst of throws)collect(burst.tracks,now-burst.start);
   render({...settings,yaw,time:now,kind,meteors,eruption:explosionWave(kind,timeline,eventSeed),intro:kind?26:timeline,phase:timeline/durations[kind],
     longitude:origin[0],latitude:origin[1],pointer:[...cursor,settings.gravity],shock:wave,history:historyLog});
   if(dirty||now>=nextReadout){readout();nextReadout=now+(kind||timeline<26?.04:.16)}dirty=false;
 }
 if(query.has('check'))window.frameAt=(k,t,profile=1,hide=false,angle=346)=>{
   yaw=angle*DEG;throws=[];start(k,t,false,seededSky(201266+k));settings.profile=profile;paused=true;manualHide=hide;
   document.body.classList.toggle('quiet',hide);
   document.getElementById('ui').style.transition='none';now=t;draw();
 };
 function frame(timestamp){
   const dt=lastFrame?Math.min(.32,(timestamp-lastFrame)/1000):0;lastFrame=timestamp;
   if(!document.hidden){
     update(dt);
     if(dirty||!paused)draw();
     if(!paused&&timestamp-lastInput>3500&&$('panel').hidden&&$('events').hidden&&!drag)document.body.classList.add('quiet');
   }
   requestAnimationFrame(frame);
 }
 // Show direct film cues cleanly, including reflections at the bottom of the frame.
 const cleanCue=kind===0&&timeline<26&&(query.has('start')||query.has('frame'));
 if(cleanCue)document.body.classList.add('quiet');
 draw();$('load').hidden=true;$('ui').hidden=false;
 if(!cleanCue)wake();
 requestAnimationFrame(frame);
}
init().catch(err=>{console.error(err);$('load').textContent='星空加载失败 · '+err.message});
