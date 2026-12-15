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
  if(dense)return p<.43?1:p<.55?3:p<.69?4:p<.84?5:6;
  return p<.78?1:p<.92?3:p<.956?4:p<.979?5:6;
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
function launchStroke(points,width,height){
  if(points.length<2)return null;
  const first=points[0], last=points.at(-1), span=Math.hypot(last.x-first.x,last.y-first.y);
  const edge=Math.min(width,height);
  if(span<Math.max(7,.015*edge))return null;
  // Weight the release, not the amount of time the button was held.
  // The samples share the browser's monotonic clock and include the pointerup.
  let vx=0,vy=0,total=0;
  for(let i=points.length-2;i>=0;i--){
    const p=points[i],q=points[i+1];
    const age=last.t-q.t;
    if(age>135)break;
    const dt=Math.max(1,q.t-p.t);
    const w=Math.exp(-age/64)*Math.min(dt,50);
    vx+=(q.x-p.x)*w/dt;vy+=(p.y-q.y)*w/dt;total+=w;
  }
  const norm=Math.hypot(vx,vy);
  if(!total||norm<.0001)return null;
  const dx=vx/norm,dy=vy/norm;
  const speedPx=1000*norm/Math.max(12,total);
  const impulse=1-Math.exp(-speedPx/(1.52*edge));
  const speed=(.61+2.85*impulse)*Math.min(1,Math.sqrt(width/height));
  const run=speed*(.74-.18*impulse);
  const pre=.17;
  const back=run*pre*(1.17-.17*pre);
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
  if(type!==5&&type!==6)return reach<1?[yaw+.09*reach,.39/zoom]:[yaw+.39/zoom,.203/zoom];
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
