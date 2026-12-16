'use strict';
// Angles and lengths of foreground streaks use half the viewport height as one
// unit on both axes, so a stream stays parallel on wide and narrow displays.
const showerChance=1/50;
const families=[
  {weight:150,speed:35,tint:[1.32,.91,.54]},
  {weight:100,speed:59,tint:[.52,.87,1.4]},
  {weight:18, speed:49,tint:[1.12,.62,1.38]},
  {weight:10, speed:71,tint:[.56,1.25,.82]}
];
function seededSky(seed){
  let x=seed>>>0;
  return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296};
}
function nextSkyEvent(random,dense){
  const p=random();
  if(dense)return p<.34?1:p<.44?3:p<.54?4:p<.65?5:p<.76?6:p<.88?7:8;
  return p<.73?1:p<.84?3:p<.877?4:p<.91?5:p<.94?6:p<.967?7:8;
}
function makeLeader(aspect,random){
  const sign=random()<.5?-1:1;
  const angle=.27+random()*.52;
  const dx=sign*Math.cos(angle),dy=-Math.sin(angle);
  const run=Math.min(1.16+random()*.36,1.46*aspect/Math.abs(dx));
  const midX=(random()-.5)*Math.min(.48,.34*aspect);
  const midY=.24+.33*random();
  const speed=1.09+random()*.29;
  return {x:midX-dx*run*.5,y:midY-dy*run*.5,dx,dy,run,speed,at:.12,flux:1.57,pre:0};
}
// Record only positions while held. All validation and momentum estimation
// happen on pointerup. Distances use the viewport's short edge as one unit.
const flick={travel:.09,efficiency:.72,windowMs:110,threshold:.95};
function launchStroke(points,width,height){
  if(points.length<2)return null;
  const first=points[0],last=points.at(-1),edge=Math.min(width,height);
  const elapsed=last.t-first.t;
  const x=last.x-first.x,y=first.y-last.y,span=Math.hypot(x,y);
  if(edge<=0||elapsed<=0||span<Math.max(8,edge*flick.travel))return null;
  let length=0;
  const cut=Math.max(first.t,last.t-flick.windowMs);
  let tx=first.x,ty=first.y;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    length+=Math.hypot(b.x-a.x,b.y-a.y);
    if(a.t<=cut&&cut<=b.t){
      const k=(cut-a.t)/Math.max(.001,b.t-a.t);
      tx=a.x+(b.x-a.x)*k;ty=a.y+(b.y-a.y)*k;
    }
  }
  const efficiency=span/length;
  if(efficiency<flick.efficiency)return null;
  // Interpolation makes the estimate independent of the pointer sampling rate.
  // A stale release or a reversal has no useful forward momentum.
  const ax=x/span,ay=y/span;
  const scale=1000/(edge*Math.max(12,last.t-cut));
  const vx=(last.x-tx)*scale,vy=(ty-last.y)*scale;
  const forward=vx*ax+vy*ay;
  if(forward<=.35*flick.threshold)return null;
  const average=span*1000/(edge*Math.max(12,elapsed));
  const momentum=(.60*average+.40*forward)*efficiency;
  if(!(momentum>flick.threshold))return null;
  const ux=.6*average*ax+.4*vx,uy=.6*average*ay+.4*vy;
  const norm=Math.hypot(ux,uy),dx=ux/norm,dy=uy/norm;
  const impulse=1-Math.exp(-(momentum-flick.threshold)/1.65);
  const speed=(.94+2.52*impulse)*Math.min(1,Math.sqrt(width/height));
  const run=speed*(.74-.18*impulse);
  const pre=.17, back=run*pre*(1.17-.17*pre);
  return {x:(2*last.x-width)/height-dx*back,y:1-2*last.y/height-dy*back,
    dx,dy,run,speed,pre,at:0,flux:1.05+.85*impulse};
}

function meteorTrain(leader,aspect,random,preview=false){
  const rain=preview||random()<showerChance;
  let choice=random()*families.reduce((s,f)=>s+f.weight,0);
  const family=families.find(f=>(choice-=f.weight)<0)||families[0];
  const color=strength=>family.tint.map(c=>1+(c-1)*strength);
  const tracks=[{...leader,tint:color(.72)}];
  if(!rain)return tracks;
  const {dx,dy}=leader;
  const axis=Math.atan2(dy,dx), crest=3.52+.64*random();
  const count=16+Math.floor(8*random());
  const scale=Math.min(1,aspect);
  const ax=leader.x+.55*leader.run*dx,ay=leader.y+.55*leader.run*dy;
  for(let i=0;i<count;i++){
    // The first two follow the leader closely. The wider body of the stream
    // arrives later, followed by the isolated end of the same train.
    const early=i<2,late=i>=count-3;
    const at=early ? .48+.59*i+.13*random() : late ? 6.55+1.21*(i-count+3)+.24*random()
      :crest+2.3*((i-2+random())/(count-5)-.5);
    const lateral=(random()-.5)*(early ? .34 : 1.72)*scale;
    const along=(random()-.61)*(early ? .51 : 1.55)*scale;
    const x=ax*(early ? .80 : .26)+along*dx-lateral*dy;
    const y=ay*(early ? .80 : .23)+along*dy+lateral*dx;
    const heading=axis+lateral*.044+(random()-.5)*.078;
    const hx=Math.cos(heading),hy=Math.sin(heading);
    const speed=Math.min(2.05,Math.max(.53,leader.speed))*(.69+random()*.48)*(.81+.24*family.speed/59);
    const run=Math.min(speed*(.53+.49*random()),1.14*aspect/Math.max(.02,Math.abs(hx)),1.29);
    const bx=aspect-.35*run*Math.abs(hx),by=1.-.36*run*Math.abs(hy);
    tracks.push({x:Math.max(-bx,Math.min(bx,x))-.5*run*hx,y:Math.max(-by,Math.min(by,y))-.5*run*hy,
      dx:hx,dy:hy,run,speed,at,pre:0,tint:color(.35+.62*random()),flux:.63+.82*random()});
  }
  return tracks;
}
function sampleMeteor(m,seconds){
  const age=seconds-m.at;
  if(age<0)return null;
  const u=m.pre+age*m.speed/m.run;
  if(u>=1)return null;
  const path=u*m.run*(1.17-.17*u);
  const tail=Math.min(path,.39*m.run,m.speed*.255)*(1-.19*u);
  if(tail<.0002)return null;
  const amp=ease(0,.115,u)*(1-ease(.65,1,u))*(.72+.36*ease(.06,.52,u)+.31*Math.exp(-((u-.62)**2)*270));
  return {line:[m.x+m.dx*path,m.y+m.dy*path,-tail*m.dx,-tail*m.dy],hue:[...m.tint,amp*m.flux]};
}
// Choose a point in the composition, then trace the displayed ray through
// the same table as the shader. Store the resulting sky direction once.
function eventSource(type,yaw,zoom,aspect,random,cone){
  const reach=Math.min(1,aspect/1.28);
  if(type===3)return [yaw-.18,.09];
  if(type!==5&&type!==6&&type!==8)return reach<1?[yaw+.09*reach,.39/zoom]:[yaw+.39/zoom,.203/zoom];
  const focal=aperture62*Math.max(1,.815/aspect)/zoom;
  const sx=random()<.5?-1:1, sy=random()<.5?-1:1;
  // Constrain the apparent image, not the unlensed longitude. Give the
  // observer extra room for the blast on the side facing the frame edge.
  // At extreme zoom on square screens the primary ring reaches farther
  // from the centre. Expand the bounds just enough to clear that ring.
  const allowance=Math.max(1,.376/(focal*Math.hypot(.62*aspect,.59)));
  const xmax=.62*aspect*allowance, ymax=.59*allowance;
  const diagonal=Math.hypot(xmax,ymax);
  const low=Math.min(.504/focal,.925*diagonal);
  const high=Math.min(.628/focal,.994*diagonal);
  const distance=low+random()*(high-low);
  const minAngle=Math.acos(Math.min(1,xmax/distance));
  const maxAngle=Math.asin(Math.min(1,ymax/distance));
  const a=minAngle+(maxAngle-minAngle)*(.23+.64*random());
  const critical=Math.asin(Math.sqrt(6.75*.96)*.04);
  const sample=(Math.log(Math.atan(distance*focal)-critical)+14)/14.47*(cone.W-1);
  const k=Math.floor(sample), index=2*((cone.H-1)*cone.W+k);
  const angle=cone.map[index]+(cone.map[index+2]-cone.map[index])*(sample-k);
  const x=sx*Math.cos(a)*Math.sin(angle),y=sy*Math.sin(a)*Math.sin(angle);
  return [yaw+Math.atan2(x,Math.cos(angle)),Math.asin(y)];
}
function explosionWave(type,t,seed){
  const echo=type===5, age=t-(echo ? .62 : 2.08);
  if((!echo&&type!==6)||age<=0)return [0,0,0,0];
  const u=age/(echo?13.2:15.4);
  if(u>=1)return [0,0,0,0];
  const radius=(echo ? .35 : .39)*Math.pow(u,echo ? .73 : .67);
  const gain=ease(0,.042,u)*(1-ease(.20,1,u))*(echo ? .86 : 1);
  return [radius,.005+.013*u,gain,seed];
}

// The dust band, nucleus and leader all use the same basis in camera space.
// The later shower inherits the track, including its handedness.
const cometPass=72, showerAt=96, echoAfter=150;
function cometFlight(aspect,random){
 const sign=random()<.5?-1:1;
 const angle=Math.atan((.24+.12*random())/Math.max(.57,aspect));
 const dx=sign*Math.cos(angle),dy=-Math.sin(angle);
 const y=(random()<.5?-1:1)*(.539+.098*random());
 const scale=Math.min(1,aspect**.62);
 const run=Math.min(.94*scale,aspect*1.24);
 const leader={x:-.66*run*dx,y:y-.66*run*dy,dx,dy,run,speed:1.24*scale,at:.12,flux:1.74,pre:0};
 return {dx,dy,y,scale,half:.94*aspect/Math.abs(dx),tracks:meteorTrain(leader,aspect,random,true)};
}
function eventStep(item,dt){
 if(!item.demo)return dt;
 if(item.kind===7){
   // Stop accelerating at the very first meteor, even across a long frame.
   const fast=Math.min(dt,Math.max(0,(showerAt-item.age)/4));
   return dt+3*fast;
 }
 return dt*(item.kind===6?2.5:item.kind===5?1.75:1);
}
