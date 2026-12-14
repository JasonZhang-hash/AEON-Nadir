'use strict';
const $=id=>document.getElementById(id);
const canvas=$('sky'), query=new URLSearchParams(location.search);
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const DEG=Math.PI/180, initialYaw=346*DEG, durations=[26,2.7,10.5,16,18,21,30];
const labels=['入场',...Array.from(document.querySelectorAll('[data-kind]'),el=>el.textContent.trim())];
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
function start(type=0,elapsed=0,isNatural=false){
 kind=type;timeline=elapsed;natural=isNatural;paused=false;dirty=true;
 const reach=Math.min(1,innerWidth/innerHeight/1.28);
 origin=reach<1?[yaw+.09*reach,.39/settings.zoom]:[yaw+.39/settings.zoom,.203/settings.zoom];
 if(kind===3)origin=[yaw-.18,.09];
 if(kind&&!isNatural)velocity=0;
 if(!type&&elapsed===0){yaw=initialYaw;velocity=0;wave[2]=12}
 if(!isNatural){closeMenus();wake()}
}
function finish(){
 if(natural&&(kind===4||kind===6&&settings.profile>0)){
    historyLog.push([...origin,kind,settings.profile]);historyLog=historyLog.slice(-8);save();
 }
 kind=0;timeline=26;natural=false;dirty=true;
 wait=settings.auto===2?6:Math.max(4,-Math.log(1-Math.random())*19);
}
function readout(){
 const active=kind||timeline<26, f=timeline/durations[kind];
 const text=active?labels[kind]:'环绕观测';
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
canvas.onpointerdown=e=>{
 if(manualHide){manualHide=false;wake();return}
 if(!$('panel').hidden||!$('events').hidden){closeMenus();return}
 drag={x:e.clientX,y:e.clientY,t:e.timeStamp,total:0};velocity=0;
 canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
 target=[...coords(e),1];
 if(!drag)return;
 const dx=e.clientX-drag.x;
 drag.total+=Math.abs(dx)+Math.abs(e.clientY-drag.y);
 if(timeline>=26||kind){
   const shift=-dx*.98/(innerHeight*settings.zoom);
   yaw+=shift;velocity=.65*velocity+.35*shift*1000/Math.max(8,e.timeStamp-drag.t);
   dirty=true;
 }
 drag.x=e.clientX;drag.y=e.clientY;drag.t=e.timeStamp;
};
canvas.onpointerleave=()=>target[2]=0;
canvas.onpointerup=e=>{
 if(drag&&drag.total<5)wave=[...coords(e),0,1];
 if(e.pointerType==='touch')target[2]=0;
 drag=null;
};
canvas.onpointercancel=()=>{drag=null;target[2]=0};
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
 if(kind||timeline<26){
   timeline+=dt;
   if(timeline>=durations[kind])finish();
 }else if(settings.auto){
   wait-=dt;
   if(wait<0){
     const r=Math.random();
     start(settings.auto===2?1+Math.floor(Math.random()*6):r<.74?1:r<.78?2:r<.92?3:r<.956?4:r<.979?5:6,0,true);
   }
 }
 if(kind||timeline>=26){
   if(!drag){
     yaw+=velocity*dt;velocity*=Math.exp(-dt*4.6);
     if(settings.orbit&&(!kind||natural))yaw+=dt*2*Math.PI/settings.orbit;
   }
 }
}
async function init(){
 const render=await createUniverse(canvas,()=>{dirty=true});
 if(query.has('angle')&&Number.isFinite(+query.get('angle')))yaw=+query.get('angle')*DEG;
 if(query.has('event'))start(Math.max(0,Math.min(6,parseInt(query.get('event'))||0)));
 if(query.has('start'))timeline=Math.min(durations[kind],Math.max(0,Number(query.get('start'))||0));
 if(query.has('frame')){timeline=Math.min(durations[kind],Math.max(0,Number(query.get('frame'))||0));paused=true}
 function draw(){
   render({...settings,yaw,time:now,kind,intro:kind?26:timeline,phase:timeline/durations[kind],
     longitude:origin[0],latitude:origin[1],pointer:[...cursor,settings.gravity],shock:wave,history:historyLog});
   if(dirty||now>=nextReadout){readout();nextReadout=now+(kind||timeline<26?.04:.16)}dirty=false;
 }
 if(query.has('check'))window.frameAt=(k,t,profile=1,hide=false,angle=346)=>{
   yaw=angle*DEG;start(k,t);settings.profile=profile;paused=true;manualHide=hide;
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
