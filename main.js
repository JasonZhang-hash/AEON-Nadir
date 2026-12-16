'use strict';
const $=id=>document.getElementById(id);
const canvas=$('sky'), query=new URLSearchParams(location.search);
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const DEG=Math.PI/180, initialYaw=346*DEG, durations=[26,2.7,10.5,16,18,21,30,showerAt+10.5,24];
const labels=['入场',...Array.from(document.querySelectorAll('[data-kind]'),el=>el.textContent.trim())];
const randomSky=query.has('seed')?seededSky(Number(query.get('seed'))):Math.random;
const activeEvents=[],pending=[],followUps=[];
let skyCone,throws=[],nextQueued=0;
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
let introTime=skip?26:0,paused=query.has('frame'),now=0,yaw=initialYaw,drag=null;
let nextReadout=0,manualHide=false,lastInput=performance.now(),lastFrame=0,velocity=0,wait=5,dirty=true;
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
 if(key==='profile'){
   const nova=activeEvents.findLast(item=>item.kind===6);
   if(nova)nova.profile=settings.profile;
 }
 sync();save();
};
function recentSource(){
 const live=activeEvents.findLast(e=>e.kind===6||e.kind===8||e.record);
 return live?.origin??followUps.at(-1)?.origin??historyLog.findLast(m=>m[2]===6||m[2]===8);
}
function togglePanel(show){
 if(show)$('sourceView').disabled=!recentSource();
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
// The observer, entrance and each phenomenon have separate playheads.
// Only an explicit preview can occupy the transport after the entrance.
function focusedEvent(){
 if(introTime<26)return null;
 return activeEvents.findLast(e=>!e.natural)??null;
}
function skyFull(){
 return activeEvents.filter(e=>e.kind>=3).length>=skySlots;
}
function beginEvent(type,age=0,natural=false,random=randomSky,demo=false,parent=null){
 const aspect=innerWidth/innerHeight;
 const tracks=type<3?meteorTrain(makeLeader(aspect,random),aspect,random,type===2):[];
 const kind=tracks.length>1?2:type;
 // A stable celestial direction follows the sky. Account for the observer's
 // travel up to the initial flash, especially on the two-minute orbit.
 const delay=kind===6?2.1:kind===5 ? .65 : 0;
 const ahead=settings.orbit?delay*2*Math.PI/settings.orbit:0;
 const origin=parent?.origin??eventSource(kind,yaw+ahead,settings.zoom,aspect,random,skyCone);
 // On a 20-minute orbit put long-lived novae ahead of the observer.
 // A two-minute orbit returns to its starting field after one revolution.
 if(kind===6&&!demo&&settings.orbit===1200){
   origin[0]=yaw+ahead+Math.abs(origin[0]-yaw-ahead);
 }
 const seed=parent?.seed??(kind>=5?random()*6.283185:0);
 const item={kind,age,tracks,origin,seed,natural,demo,profile:parent?.profile??settings.profile,record:parent?.record};
 if(kind===7){
   item.flight=cometFlight(aspect,random);
   item.flight.bearing=yaw;
   item.tracks=item.flight.tracks;
 }
 activeEvents.push(item);
 dirty=true;
 return item;
}
function preview(type,age=0,demo=false){
 closeMenus();wake();
 if(type>=3&&(introTime<26||skyFull()||pending.length)){
   // During the entrance the distant sky is still dark. Accept requests
   // now and expose them after the reveal, without seeking the camera.
   if(!pending.some(q=>q.type===type&&q.demo===demo))pending.push({type,age,demo});
   dirty=true;
   return;
 }
 beginEvent(type,age,false,randomSky,demo);
}
function restart(){
 activeEvents.length=0;pending.length=0;followUps.length=0;throws=[];
 resetPointer();pull.strength=pull.speed=0;introTime=0;velocity=0;yaw=initialYaw;wave[2]=12;
 paused=false;dirty=true;wait=5;nextQueued=0;
 closeMenus();wake();
}
function remember(item,kind,profile){
 const record=[...item.origin,kind,profile];
 const index=historyLog.indexOf(item.record);
 if(index<0)historyLog.push(record);
 else historyLog[index]=record;
 historyLog=historyLog.slice(-8);
 save();
 return record;
}
function endEvent(item,completed){
 activeEvents.splice(activeEvents.indexOf(item),1);
 dirty=true;
 if(!completed)return;
 if(item.kind===4&&item.natural)remember(item,4,0);
 if(item.kind===6){
   // Preserve the exact sky coordinates and shell material through all stages.
   // A sleeping source consumes no live shader slot and never steals focus.
   const {origin,profile,seed,demo}=item;
   const record=remember(item,6,profile);
   const delay=settings.orbit===120||settings.orbit===1200?120-durations[6]:echoAfter;
   followUps.push({origin,profile,seed,record,demo,due:now+(demo?2:delay)});
 }else if(item.kind===5&&item.record){
   beginEvent(8,0,true,randomSky,item.demo,item);
 }else if(item.kind===8){
   remember(item,8,item.record?item.profile:0);
 }
}
function advanceEvents(dt,steadyDt){
 for(let i=activeEvents.length-1;i>=0;i--){
   const item=activeEvents[i];
   item.age+=eventStep(item,dt);
   if(item.age>=durations[item.kind])endEvent(item,true);
 }
 if(introTime<26)return;
 for(let i=followUps.length-1;i>=0&&!skyFull();i--){
   const root=followUps[i];
   if(now<root.due)continue;
   followUps.splice(i,1);
   beginEvent(5,0,true,randomSky,root.demo,root);
 }
 if(pending.length&&now>=nextQueued&&!skyFull()){
   const request=pending.shift();
   beginEvent(request.type,request.age,false,randomSky,request.demo);
   nextQueued=now+2.5;
 }
 if(!settings.auto)return;
 wait-=steadyDt;
 if(wait<=0&&!skyFull()){
   const event=beginEvent(nextSkyEvent(randomSky,settings.auto===2),0,true);
   wait=durations[event.kind]+(settings.auto===2?6:Math.max(4,-Math.log(1-randomSky())*19));
 }
}
function seekTo(value,step=false){
 const item=focusedEvent();
 if(item){
   item.age=clamp01(step?(item.age+value)/durations[item.kind]:value)*durations[item.kind];
   if(step)paused=true;
 }else if(introTime<26){
   introTime=26*clamp01(step?(introTime+value)/26:value);
   paused=true;
 }
 dirty=true;
}
function readout(){
 const item=focusedEvent(),entering=introTime<26;
 const active=!!item||entering;
 const kind=item?.kind??0,elapsed=item?.age??introTime;
 const cometStage=elapsed>=showerAt?'流星雨':elapsed>=cometPass?'彗星尘埃':labels[7];
 const text=entering?'入场':item?(kind===2?'流星雨':kind===7?cometStage:labels[kind]):settings.orbit?'环绕观测':'定点观测';
 $('mode').textContent=text;
 $('readout').textContent=active?elapsed.toFixed(2)+' / '+durations[kind].toFixed(2)+' s':((yaw/DEG%360+360)%360).toFixed(2)+'°';
 $('queue').hidden=!pending.length;
 if(pending.length)$('queue').textContent=(entering?'入场后播放':'待播放')+' · '+pending.map(q=>labels[q.type]).join('、');
 $('rail').hidden=$('skip').hidden=!active;
 $('skip').firstChild.nodeValue=item?'结束天象':'跳过入场';
 const f=elapsed/durations[kind];
 $('seek').value=f;pct($('seek'),f);
 $('glyph').setAttribute('d',paused?'M7 4l12 8-12 8z':'M8 5v14m8-14v14');
 $('play').setAttribute('aria-label',paused?'播放':'暂停');
}

$('bearing').onchange=()=>{
  if($('bearing').value==='')return;
  if($('bearing').value==='source'){
    const source=recentSource();
    if(!source)return;
    const [lon,lat]=source;
    const reach=Math.min(1,innerWidth/innerHeight);
    yaw=lon-reach*(Math.abs(lat)>.16 ? .09 : .26)/settings.zoom;
  }else yaw=Number($('bearing').value)*DEG;
  velocity=0;dirty=true;
  $('bearing').value='';
 };
$('reset').onclick=()=>{Object.assign(settings,defaults);velocity=0;yaw=initialYaw;sync();save()};
$('settings').onclick=()=>togglePanel($('panel').hidden);
$('close').onclick=closeMenus;
$('choose').onclick=()=>toggleEvents($('events').hidden);
document.querySelectorAll('[data-kind]').forEach(el=>el.onclick=()=>preview(+el.dataset.kind));
document.querySelectorAll('[data-demo]').forEach(el=>el.onclick=()=>preview(+el.dataset.demo,0,true));
$('play').onclick=play;
$('again').onclick=restart;
$('skip').onclick=()=>{
 const item=focusedEvent();
 if(item)endEvent(item,false);
 else if(introTime<26){introTime=26;paused=false;dirty=true}
 closeMenus();
};
$('seek').oninput=()=>seekTo(+$('seek').value);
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
 case 'KeyR':restart();break;
 case 'KeyS':togglePanel($('panel').hidden);break;
 case 'KeyF':fullscreen();break;
 case 'KeyH':manualHide=!manualHide;closeMenus();document.body.classList.toggle('quiet',manualHide);break;
 case 'ArrowLeft':case 'ArrowRight':
   seekTo((e.code==='ArrowRight'?1:-1)/60,true);
   break;
 default:if(/^[1-8]$/.test(e.key))preview(+e.key);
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
 const start=drag.samples[0];
 if(Math.hypot(p.x-start.x,p.y-start.y)>drag.tolerance)drag.still=false;
 drag.total+=Math.hypot(p.x-last.x,p.y-last.y);
 drag.samples.push(p);
 // An exceptionally long hold cannot accumulate unbounded raw samples.
 if(drag.samples.length>4096)drag.mode='spent';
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
// Once a stationary press has captured a gesture, moving its centre cannot
// accidentally launch a meteor. The strength follows a damped spring.
const pull={x:0,y:0,strength:0,speed:0,age:0};
function captureHold(stamp){
 if(drag?.mode!=='stroke'||!drag.still||stamp-drag.samples[0].t<420||paused)return;
 const p=drag.samples.at(-1);
 drag={mode:'pull',centre:coords({clientX:p.x,clientY:p.y})};
 [pull.x,pull.y]=drag.centre;
 pull.age=0;target[2]=0;
}
function gravityStep(dt){
 captureHold(performance.now());
 const held=drag?.mode==='pull';
 if(held){
   const k=1-Math.exp(-dt*14);
   pull.x+=(drag.centre[0]-pull.x)*k;
   pull.y+=(drag.centre[1]-pull.y)*k;
 }
 if(!held&&pull.strength===0&&pull.speed===0)return;
 pull.age+=dt;
 const aim=held?1:0, damping=held?5.8:6.5, freq=held?4.7:7.3;
 const x=pull.strength-aim,v=pull.speed, decay=Math.exp(-damping*dt);
 const c=Math.cos(freq*dt),sn=Math.sin(freq*dt)/freq;
 pull.strength=aim+decay*(x*c+(v+damping*x)*sn);
 pull.speed=decay*(v*c-(damping*v+(freq*freq+damping*damping)*x)*sn);
 if(!held&&Math.abs(pull.strength)+Math.abs(pull.speed)<.001)pull.strength=pull.speed=0;
}
function pullField(){
 const t=pull.age, wobble=reduce?0:Math.max(0,pull.strength);
 const x=.012*Math.sin(4.7*t)+.0037*Math.sin(9.6*t);
 const y=.010*Math.cos(5.4*t)+.003*Math.sin(8.1*t);
 return [pull.x+wobble*x,pull.y+wobble*y,pull.strength*settings.gravity,reduce?0:t];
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
 if(introTime>=26){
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
 drag=e.button===0?{mode:'stroke',samples:[point(e)],total:0,still:true,tolerance:e.pointerType==='touch'?13:8}:{mode:'waiting'};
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
 if(!(e.buttons&1))return;
 if(drag.mode==='pull'){drag.centre=coords(e);target[2]=0;return}
 if(drag.mode!=='stroke')return;
 for(const sample of e.getCoalescedEvents?.()||[])addSample(sample);
 addSample(e);
};
canvas.onpointerleave=()=>target[2]=0;
canvas.onpointerup=e=>{
 if(!fingers.has(e.pointerId))return;
 captureHold(e.timeStamp);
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
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPointer();lastFrame=0;dirty=true});
function update(dt){
 if(paused)return;
 now+=dt;
 gravityStep(dt);
 for(let i=0;i<3;i++)cursor[i]+=(target[i]-cursor[i])*(1-Math.exp(-dt*9));
 wave[2]+=dt;
 while(throws.length&&now-throws[0].start>(throws[0].tracks.length===1?1:10.5))throws.shift();
 const entryDt=Math.min(dt,26-introTime);
 introTime+=entryDt;
 if(entryDt>0&&introTime>=26)dirty=true;
 const steadyDt=dt-entryDt;
 // A left-button stroke records input only. Only a two-button pan steers
 // the camera. Neither event creation nor an event ending touches yaw.
 if(steadyDt>0&&drag?.mode!=='orbit'){
   const decay=Math.exp(-steadyDt*4.6);
   yaw+=velocity*(1-decay)/4.6;velocity*=decay;
   if(settings.orbit){
     const step=steadyDt*2*Math.PI/settings.orbit;
     yaw+=step;
     // A nearby comet crosses the normal orbit. Extra camera motion still
     // shifts it relative to the observer, including the debris it left.
     for(const item of activeEvents)if(item.flight)item.flight.bearing+=step;
   }
 }
 advanceEvents(dt,steadyDt);
}
async function init(){
 const {render,cone}=await createUniverse(canvas,()=>{dirty=true});
 skyCone=cone;
 if(query.has('angle')&&Number.isFinite(+query.get('angle')))yaw=+query.get('angle')*DEG;
 const requested=Math.max(0,Math.min(8,parseInt(query.get('event'))||0));
 const position=Math.max(0,Number(query.get('frame')??query.get('start'))||0);
 if(requested){
   if(query.get('intro')!=='on')introTime=26;
   preview(requested,Math.min(durations[requested],position),query.get('demo')==='1');
 }else if(query.has('start')||query.has('frame')){
   introTime=Math.min(26,position);
 }
 function draw(){
   const meteors=[], sky=[];
   function collect(list,t){
     for(const track of list){
       const spark=sampleMeteor(track,t);
       if(spark)meteors.push(spark);
     }
   }
   for(const item of activeEvents){
     if(item.kind<=2)collect(item.tracks,item.age);
     else {
       sky.push(item);
       if(item.flight&&item.age>=showerAt)collect(item.tracks,item.age-showerAt);
     }
   }
   for(const burst of throws)collect(burst.tracks,now-burst.start);
   render({...settings,yaw,time:now,sky,meteors,intro:introTime,
     pointer:[...cursor,settings.gravity],grip:pullField(),shock:wave,history:historyLog});
   if(dirty||now>=nextReadout){readout();nextReadout=now+(focusedEvent()||introTime<26 ? .04 : .16)}
   dirty=false;
 }
 if(query.has('check'))window.frameAt=(k,t,profile=1,hide=false,angle=346)=>{
   activeEvents.length=0;pending.length=0;followUps.length=0;throws=[];
   yaw=angle*DEG;velocity=0;introTime=k?26:t;
   settings.profile=profile;paused=true;manualHide=hide;
   if(k)beginEvent(k,t,false,seededSky(201266+k));
   document.body.classList.toggle('quiet',hide);
   document.getElementById('ui').style.transition='none';now=t;dirty=true;draw();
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
 const cleanCue=!requested&&introTime<26&&(query.has('start')||query.has('frame'));
 if(cleanCue)document.body.classList.add('quiet');
 draw();$('load').hidden=true;$('ui').hidden=false;
 if(!cleanCue)wake();
 requestAnimationFrame(frame);
}
init().catch(err=>{console.error(err);$('load').textContent='星空加载失败 · '+err.message});
