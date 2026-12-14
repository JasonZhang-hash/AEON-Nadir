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

function optics(t,rate=0) {
  const s=(a,b,x=t)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
  function fade(a,b){const u=Math.min(1,Math.max(0,(t-a)/(b-a)));return u*u*u*(10-15*u+6*u*u)}
  const early=(a,b)=>1-(1-s(a,b))**2;
  let infall=.13*s(12.75,16.08)+.34*s(15.25,19.85)+.53*s(0,1,(Math.max(0,t-19.67)/2.13)**3);
  const retreat=fade(20.4,25.85), mass=.42*early(18,22.2)+.58*early(19.25,20.30);
  const focus=s(16.8,19.1)**2, push=fade(10.37,15.55);
  const tilt=fade(4.58,10.04);
  const fov=.601*(1+.12*(1-push)-.085*Math.sin(push*Math.PI))/(1+.35*fade(13.9,17.6)*(1-retreat));
  return {
    orbit:-.078*(1-fade(21,26))+rate*(t-26)*fade(21,26), fov,
    light:[mass,fade(17.5,23),s(19.8,23.5),fade(19.25,24.9)],
    core:[push,infall,focus,1-fade(19.1,19.55)],
    pose:[(1-tilt)*1.43, (.42*t+.92*Math.max(0,t-2.7))+7*push, s(0,1.6)*(1-.84*s(10.3,15.94)-.16*s(16.,19.28)),retreat],
  };
}
