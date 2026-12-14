// Geodesic integration for a static observer. Distances are in Schwarzschild radii.
// Outgoing rays are indexed by log distance to the capture cone. The inverse
// grid is sampled separately for the two brightest images of each Gaia source.
function lightCone() {
  const H=32, W=1536, map=new Float32Array(W*H*2), pi=Math.PI;
  for(let j=0;j<H;j++){
    const mass=Math.max(.001,(j/(H-1))**2), u=mass/25;
    const crit=Math.asin(Math.sqrt(6.75*(1-u))*u);
    let b=0;
    const angle=i=>crit+Math.exp(-14+14.47*i/(W-1));
    function sweep(a){
      const impact=u*Math.sqrt(1-u)/Math.sin(a);
      let lo=0,hi=2/3;
      for(let k=0;k<37;k++){
        const x=(lo+hi)*.5;
        if(x*x*(1-x)<impact*impact)lo=x;else hi=x;
      }
      const turn=(lo+hi)*.5;
      function integral(end){
        // t = sqrt(1-u/turn). Quadratic spacing resolves the logarithmic cusp.
        let s=0;
        for(let k=0;k<=48;k++){
          const v=k/48, t=end*v*v, z=t*t;
          s+=(k===0||k===48?1:k%2?4:2)*4*end*v/Math.sqrt(2-3*turn+z*(3*turn-1-turn*z));
        }
        return s/144;
      }
      return pi-integral(1)-integral(Math.sqrt(Math.max(0,1-u/turn)));
    }
    const row=i=>2*(i+W*j);
    for(let i=0;i<W;i++)map[row(i)]=sweep(Math.min(pi/2,angle(i)));
    for(let i=0;i<W;i++){
      const theta=-pi+4.72*i/(W-1);
      while(b<W-2&&map[row(b+1)]<theta)b++;
      const f=Math.min(1,Math.max(0,(theta-map[row(b)])/(map[row(b+1)]-map[row(b)]||1)));
      map[row(i)+1]=angle(b+f);
    }
  }
  return {W,H,map};
}

// Reproduce the AEON crane move. Both the star and the near field are
// world-space points, transformed by [depth, sin(pitch), cos(pitch), slope].
const clamp01=x=>Math.min(1,Math.max(0,x));
function ease(a,b,t){const u=clamp01((t-a)/(b-a));return u*u*(3-2*u)}
function soft(a,b,t){const u=clamp01((t-a)/(b-a));return u*u*u*(10-15*u+6*u*u)}
function travel(a,b,t){
  const u=clamp01((t-a)/(b-a));
  return (b-a)*u*u*u*(1-.5*u)+Math.max(0,t-b);
}
function crane(t){
  const speed=1.18/(travel(.06,.45,8.27)-travel(2.7,8.27,8.27));
  t=Math.min(t,10.27);
  return speed*(travel(.06,.45,t)+.78*travel(2.7,4.7,t)-1.78*travel(4.7,10.27,t));
}
const aperture62=Math.tan(31*Math.PI/180);
function pitchAt(t){
  const crossing=1-2*Math.atan(aperture62*1.12)/Math.PI;
  const early=t<7.38, a=early?4.7:7.38, b=early?7.38:10.27;
  const h=b-a, u=clamp01((t-a)/h), v=1-u, distance=early?crossing:1-crossing;
  const v0=early?0:.245*h, v1=early?.245*h:0;
  const a0=(early?0:-.168*h*h)-6*distance+4*v0+2*v1;
  const a1=(early?-.168*h*h:0)+6*distance-2*v0-4*v1;
  const angle=(early?0:crossing)+distance*u*u*(3-2*u)+v0*u*v*v-v1*v*u*u
             +.5*u*u*v*v*(v*a0+u*a1);
  return (angle-1)*Math.PI*.5;
}
function entryTime(slope){
  const target=-Math.atan(1.12*slope);
  let a=4.7,b=10.27;
  for(let i=0;i<26;i++){
    const t=(a+b)*.5;
    if(pitchAt(t)<target)a=t;else b=t;
  }
  return (a+b)*.5;
}
function cameraAt(t,base){
  const pitch=pitchAt(t),push=soft(10.37,15.55,t),pull=soft(20.4,25.85,t);
  const depth=crane(t)+(18.46-crane(10.27))*push-5.6*pull;
  const zoom=1+.32*soft(13.9,17.6,t)*(1-pull);
  return [depth,Math.sin(pitch),Math.cos(pitch),base*(1+.12*(1-push)-.092*Math.sin(push*Math.PI))/zoom];
}
function optics(t,rate=0,framing=1){
  const s=(a,b,x=t)=>ease(a,b,x), f=(a,b)=>soft(a,b,t);
  const base=aperture62*framing;
  const pose=cameraAt(t,base), lensSlope=pose[3];
  const dt=t-(t<16.91?entryTime(base):7.38);
  const focus=s(16.8,19.1)**2, cutoff=f(19.1,19.55), push=f(10.37,15.55);
  const exposure=s(-.80,-.16,dt);
  const shine=exposure*(1-s(10.37,16.9));
  const scatter=s(-.12,.015,dt)*(.31*(1-s(.02,.36,dt))+.69*2**(-Math.max(0,dt-.05)/2.08));
  const spike=s(.013,.111,dt)*(.08+.92*2**(-Math.max(0,dt-.06)/.76))*(1-s(10.42,14.75));
  const fieldGain=s(0,1.6)*(1-.20*s(-1.7,-.23,dt))*(1-.28*s(.56,3.8,dt))*(1-s(11.8,15.55));
  const magnification=27.4/(27.4-pose[0])*base/lensSlope;
  // Integral for a radial velocity proportional to 1/sqrt(r). Only the
  // displacement changes. No keyframe scales the cloud or fades its opacity.
  const fall=.15*f(12.75,18.12)+.36*f(15.85,20.88)+.98*f(19.45,22.9);
  const mass=.31*f(17.75,20.6)+.69*f(18.85,22.0);
  const shadow=f(18.98,20.16);
  const steady=f(21.1,26);
  return {
    orbit:-.098*(1-steady)+rate*(t-26)*steady,
    focal:lensSlope,pose,previousPose:cameraAt(Math.max(0,t-1/68),base),fieldGain,
    light:[mass,f(17.5,23),.15*s(16,18.75)+.85*s(19.8,23.5),f(19.65,24.9)],
    core:[push,fall,focus,1-cutoff],
    entranceBeacon:[exposure*(1+1.62*focus)*(1-cutoff),shine,.26*s(14.65,16.8)+.62*focus+.12*cutoff,s(.025,.78,push)],
    entrancePrism:[magnification,s(4.7,5.06)*s(-2.98,-1.3,dt)*(1-s(10.45,16.6)),s(-.38,-.145,dt)*(1-s(-.065,.065,dt)),dt],
    entranceOptics:[shadow,f(19.25,22.96),spike,scatter],
  };
}
