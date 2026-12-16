const skySlots=4;
const common = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 res;
uniform float time, intro, yaw, focal, exposure, dawn, drift;
uniform vec4 light, core, pose, pointer, shock, grip;
const int maxEvents=${skySlots};
uniform int nEvents;
uniform vec4 phenomena[maxEvents]; // type, phase, longitude, latitude
uniform vec4 fronts[maxEvents]; // wave radius, width, gain, seed
uniform sampler2D rays;
const float PI=3.14159265, TAU=6.28318531;
float sat(float a){return clamp(a,0.,1.);}
float sq(float x){return x*x;}
float bell(float x){return exp(-x*x);}
float ss(float x,float y,float z){return smoothstep(x,y,z);}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
uniform vec4 entranceBeacon,entrancePrism,entranceOptics;
const float subject=27.4,gasRadius=4.15;
vec3 projectWorld(vec3 world,vec4 cam){
 vec3 rel=world-vec3(0.,0.,cam.x);
 float depth=cam.y*rel.y+cam.z*rel.z;
 return vec3(vec2(rel.x,cam.z*rel.y-cam.y*rel.z)/(max(.001,depth)*cam.w),depth);
}
float fallRate(vec3 dir,float r){
 // Subtract the integrated orbital angle. This label is conserved along
 // each streamline, so forward and inverse transport agree in every arm.
 float z=dir.z;
 vec2 v=turn(-(.56-.16*z)*inversesqrt(r+.088))*dir.xy;
 return .95+.11*sin(z*5.+v.y*3.)+.135*v.x+.095*(v.x*v.x-v.y*v.y);
}
float winding(float r,float original,float latitude){
 return (.56-.16*latitude)*(inversesqrt(r+.088)-inversesqrt(original+.088));
}
vec4 gasHash(vec4 lattice){
 vec4 p=fract(lattice*.1031);
 p*=p+33.33;
 return fract(p*(p+p));
}
float gasNoise(vec3 p){
 vec3 cell=floor(p);
 vec3 f=fract(p);f=f*f*(3.-2.*f);
 vec4 face=dot(cell,vec3(1.,157.,113.))+vec4(0.,1.,157.,158.);
 vec4 corners=mix(gasHash(face),gasHash(face+113.),f.z);
 return mix(mix(corners.x,corners.y,f.x),mix(corners.z,corners.w,f.x),f.y);
}

float hash(vec2 p){
 vec3 h=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);
}
float noise(vec2 p){
 vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec2 tangent(vec2 lonlat,vec2 src){
 return vec2(atan(sin(lonlat.x-src.x),cos(lonlat.x-src.x))*cos(src.y),lonlat.y-src.y);
}
// Work in source coordinates so the wave, dust, and lensed counterparts
// all follow the same sky position as the observer turns.
vec2 waveProfile(vec2 d,vec4 eruption){
 float r=length(d);
 if(eruption.z<=0.||r>.53)return vec2(0.);
 vec2 dir=d/max(1e-6,r);
 float corrugation=noise(dir*4.3+eruption.w)-.5;
 float radius=eruption.x*(1.+.056*corrugation);
 float w=eruption.y*(.82+.38*noise(dir*6.8));
 float u=(r-radius)/w;
 float v=(r-.77*radius)/(w*1.52);
 float mainBand=bell(u*.75),behind=bell(v);
 float compression=(u*bell(u*.39)+.57*v*bell(v*.49))*eruption.z;
 return vec2((mainBand+.31*behind)*eruption.z,compression);
}
float critical(){
 float u=light.x*.04;
 return asin(2.59807621*sqrt(1.-u)*u);
}
vec2 path(float x){
 vec2 p=vec2(sat(x)*1535.,sqrt(light.x)*31.);
 ivec2 a=ivec2(min(floor(p),vec2(1534.,30.)));
 vec2 k=p-vec2(a);
 return mix(mix(texelFetch(rays,a,0).rg,texelFetch(rays,a+ivec2(1,0),0).rg,k.x),
            mix(texelFetch(rays,a+ivec2(0,1),0).rg,texelFetch(rays,a+ivec2(1,1),0).rg,k.x),k.y);
}
vec2 attraction(vec2 p,float seed){
 if(grip.z==0.)return vec2(0);
 vec2 d=grip.xy-p;
 float q=dot(d,d);
 if(q>.44)return vec2(0);
 float r=sqrt(q), phase=grip.w*4.1-17.*r;
 float pulse=sin(phase+seed*2.4);
 float amount=grip.z*exp(-8.2*q);
 vec2 curl=vec2(-d.y,d.x);
 return amount*(d*(1.36+.25*seed+.14*pulse)+curl*(.29+.17*cos(.76*phase+seed*3.)));
}
vec2 force(vec2 p){
 vec2 d=pointer.xy-p, e=p-shock.xy;
 float r=length(e);
 return pointer.w*(pointer.z*d*exp(-27.*dot(d,d))+.53*e*bell((r-shock.z*.6)*15.)*exp(-4.*shock.z));
}
`;

const quad = `#version 300 es
void main(){
 vec2 corner=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(corner,0.,1.);
}`;

// AEON-preview / index-BL-A6s8m.js. Keep the shutter, foreground,
// glass reflections and star in the same linear-light exposure.
const openingLight=`
uniform vec4 previousPose;
uniform float fieldGain;
const float entranceDepths[6]=float[6](3.2,6.14,9.08,12.02,14.96,17.9);
vec2 introHash(vec2 cell) {
  vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xx+p.yz)*p.zy);
}
vec3 entranceRay(vec2 p, float slope, vec2 pitch) {
  vec2 vertical=vec2(p.y*slope,1.0);
  return vec3(p.x*slope,pitch.y*vertical.x+pitch.x,pitch.y-pitch.x*vertical.x);
}

vec3 crossingEntranceStars(vec2 screen,vec3 ray) {
  vec3 sum=vec3(0);
  vec3 previousRay=entranceRay(screen,previousPose.w,previousPose.yz);
  // Oblique world planes stay visible at both ends of the 90-degree tilt.
  // Project onto their fixed tangent coordinates, including the camera's rise.
  const float diagonal=.70710678;
  float incidence=ray.z-ray.y;
  if (incidence<=.18) return sum;
  float previousIncidence=max(.18,previousRay.z-previousRay.y);
  vec2 slope=vec2(ray.x,diagonal*(ray.y+ray.z))/incidence;
  vec2 previousSlope=vec2(previousRay.x,diagonal*(previousRay.y+previousRay.z))/previousIncidence;
  float pixels=.5*res.y;
  float edgeFade=smoothstep(.23,.77,incidence);
  for (int i=0;i<6;i++) {
    float band=float(i), plane=entranceDepths[i];
    float depth=plane-pose.x;
    if (depth<.23) continue;
    float cells=3.20+.23*band;
    vec2 world=slope*depth+vec2(0.0,pose.x*diagonal);
    vec2 previousWorld=previousSlope*(plane-previousPose.x)+vec2(0.0,previousPose.x*diagonal);
    vec2 uv=world*cells+vec2(16.24,6.71)*band;
    vec2 cell=floor(uv);
    vec2 random=introHash(cell);
    // Thin the distant sheets, whose projection otherwise makes the lower
    // frame read as a flat carpet during the initial rise.
    float population=mix(.267,.032,band/5.0)*(1.0-.53*smoothstep(.75,4.6,band));
    if (introHash(cell+vec2(14.24,-8.17)).x>population) continue;

    vec2 delta=fract(uv)-mix(vec2(.25),vec2(.75),random);
    // Integrate a short shutter interval with the actual previous camera pose.
    vec2 motion=(world-previousWorld)*cells;
    float span=length(motion);
    motion*=min(1.0,.22/max(.001,span));
    float section=clamp(dot(delta,motion)/max(.000001,dot(motion,motion)),0.0,1.0);
    vec2 toExposure=delta-motion*section;
    float bright=.12+.86*pow(random.x,7.0);
    float nearFade=smoothstep(.25,.88,depth);
    float footprint=(.53+1.28*pow(random.x,6.0)+.47/(.35+depth))/pixels;
    float radius=footprint*cells*depth*pose.w/max(.27,incidence);
    float star=exp2(-2.55*dot(toExposure,toExposure)/max(radius*radius,1e-8));
    vec3 tint=mix(vec3(.58,.73,1.0),vec3(1.0,.76,.54),random.y);
    sum+=tint*star*bright*nearFade/(1.0+2.1*min(.22,span));
  }
  return sum*fieldGain*edgeFade;
}

float entranceMoffat(float r2,float radius,float power) {
  return pow(1.0+r2/(radius*radius),-power);
}

// An aperture image has a translucent face and a softer edge.
float entranceGhostDisc(vec2 offset,float radius,float edgeWidth) {
  float r=length(offset)/radius;
  float face=1.0-smoothstep(.47,1.05,r);
  float edge=(r-.84)/edgeWidth;
  return .68*face+.32*exp2(-edge*edge);
}

// Sparse optical ghosts along the axis, with separate motion and exposure.
vec3 entrancePrismLight(vec2 screen,vec2 source,float approach) {
  float gain=entrancePrism.y;
  if (gain<=0.0) return vec3(0.0);

  float sinceEntry=entrancePrism.w;
  float offAxis=clamp(source.y,0.0,1.65);
  float warm=smoothstep(.023,.138,sinceEntry);

  // The top of a diffuse reflection rises out of the bottom of the frame.
  // It is a broad, filled cap with a softer falloff on its lower side.
  float pre=1.0-smoothstep(-1.04,-.41,sinceEntry);
  float capReveal=smoothstep(-2.49,-1.81,sinceEntry);
  float x=screen.x;
  float y=screen.y;
  float capY=-.61+.115*smoothstep(-1.89,-1.28,sinceEntry)
                  -.20*smoothstep(-1.16,-.36,sinceEntry)-.31*x*x;
  float fromCap=y-capY;
  float cap=fromCap/mix(.39,.085,smoothstep(-.06,.07,fromCap));
  float capLight=exp2(-cap*cap-1.88*x*x);
  vec3 light=vec3(.49,.48,.45)*capLight*.040*pre*capReveal;

  // A soft patch near the upper edge is an independent reflection.
  vec2 teal=vec2(x/.31,(y-.20-.16*smoothstep(-2.80,-1.90,sinceEntry)
                              +.12*smoothstep(-1.65,-.70,sinceEntry))/.14);
  light+=vec3(.13,.38,.36)*exp2(-dot(teal,teal))*.025*pre;

  // The oblique reflection stretches vertically as the source crosses the top.
  // A broad rust inner edge and a soft cyan outer edge overlap imperfectly.
  float glass=smoothstep(-.67,-.23,sinceEntry);
  vec2 center=vec2(0.0,.265-.25*offAxis+.085*approach);
  vec2 ellipse=vec2(.84+.19*glass+.09*warm,.60+.34*glass+.06*warm+.18*approach);
  vec2 q=(screen-center)/ellipse;
  float d=length(vec2(q.x*(1.0+.13*q.y),q.y))-1.0;
  float sides=smoothstep(.15,.71,abs(q.x));
  float aperture=clamp(.14+.65*sides-.49*q.y,0.0,1.0);
  float innerBand=(d+.041)/(.168-.054*warm);
  float outerBand=(d-.067)/(.117-.032*warm+.023*approach);
  float broad=exp2(-innerBand*innerBand);
  float fringe=exp2(-outerBand*outerBand);
  float rimGain=1.0-.47*smoothstep(.18,.88,sinceEntry);
  light+=glass*aperture*rimGain*(broad*mix(vec3(.34,.36,.24),vec3(.54,.28,.16),warm)*.030
                                +fringe*vec3(.12,.35,.43)*.024);

  // A diffuse rose reflection appears under the blue flash.
  float rose=smoothstep(-.29,-.125,sinceEntry)*(1.0-smoothstep(.035,.23,sinceEntry));
  vec2 rosy=vec2(x/.39,(y+.91-.075*warm)/.21);
  light+=vec3(.67,.35,.39)*exp2(-dot(rosy,rosy))*.061*rose;
  // Three overlapping aperture images travel along the vertical optical axis.
  if (sinceEntry>.042 && sinceEntry<1.08) {
    float slip=1.0-offAxis;
    vec2 upperGhost=vec2(x,y-(-.145+.39*slip));
    vec2 middleGhost=vec2(x,y-(-.37+.56*slip));
    vec2 lowerGhost=vec2(x,y-(-.72+.75*slip));
    float upper=smoothstep(.085,.27,sinceEntry)*(1.0-smoothstep(.49,1.08,sinceEntry));
    float middle=smoothstep(.052,.20,sinceEntry)*(1.0-smoothstep(.40,.89,sinceEntry));
    float lower=smoothstep(.042,.23,sinceEntry)*(1.0-smoothstep(.36,.74,sinceEntry));
    light+=vec3(.52,.24,.22)*upper*.033*entranceGhostDisc(upperGhost,.112+.015*slip,.28);
    light+=vec3(.47,.41,.18)*middle*.039*entranceGhostDisc(middleGhost,.160+.027*slip,.24);
    light+=vec3(.70,.31,.15)*lower*.043*entranceGhostDisc(lowerGhost,.227+.034*slip,.22);
  }
  return light*gain;
}

vec3 entranceStarlight(vec2 screen) {
  vec2 source=vec2(0.0,-pose.y/max(.001,pose.z*pose.w));
  vec2 d=screen-source;
  float r2=dot(d,d);
  float fieldRadius=length(source*vec2(res.y/res.x,.87));
  float fieldTransmission=1.0-smoothstep(.98,1.60,fieldRadius);
  float approach=1.0-exp2(-1.44*max(0.0,entrancePrism.x-.892857));
  float focusWake=4.0*approach*(1.0-approach);
  float shine=entranceBeacon.y*(.36+.64*fieldTransmission)*(1.0+.51*focusWake);
  float pixel=2.0/res.y;
  float collapse=entranceBeacon.z;
  float sinceEntry=entrancePrism.w;
  float whiteHalo=entranceOptics.w;
  float haloRadiance=whiteHalo*whiteHalo*shine;
  float resolvedStar=.0067+.0036*whiteHalo+.0175*approach*approach;
  float coreRadius=max(.73*pixel,mix(resolvedStar,.0021,collapse));
  float core=entranceMoffat(r2,coreRadius,2.35);
  float haloRadius=mix(.087,.065,smoothstep(.16,1.90,sinceEntry))+.024*focusWake;
  float skirt=2.0*entranceMoffat(r2,haloRadius,1.73)
             +.29*entranceMoffat(r2,.169+.044*approach,2.20);
  float coolExposure=entrancePrism.z;
  vec3 color=mix(vec3(1.0,.955,.875),vec3(.65,.83,1.0),coolExposure);
  float redshift=smoothstep(.61,1.0,collapse)*smoothstep(.09,.32,entranceOptics.x);
  color=mix(color,vec3(1.0,.38,.14),redshift*.86);
  vec3 light=color*core*10.2*entranceBeacon.x*(1.0-.28*redshift);
  // The existing stellar light tightens before the center loses visibility.
  float pinch=smoothstep(.08,.42,collapse)*(1.0-smoothstep(.53,.91,collapse));
  float compressed=entranceMoffat(r2,mix(.065,.011,collapse),1.86);
  light+=vec3(1.0,.68,.50)*compressed*.32*pinch*entranceBeacon.x;
  light+=mix(vec3(1.0,.94,.89),vec3(.75,.88,1.0),coolExposure)*skirt*haloRadiance;

  float aspect=res.x/res.y;
  float compression=1.0-.43*focusWake;
  float axisFalloff=exp2(-abs(d.x)*mix(2.68,4.76,approach)/max(1.1,aspect));
  float y=abs(d.y);
  float profile=exp2(-y/max(.86*pixel,.0027*compression));
  float shoulders=exp2(-y/(.014+.012*focusWake)-abs(d.x)*3.82);
  float streak=entranceOptics.z*fieldTransmission;
  light+=vec3(1.0,.92,.80)*(.56*profile*axisFalloff+.144*shoulders)*streak;
  // A faint blue shoulder remains under the white horizontal line.
  float fringe=exp2(-abs(d.y+.0041)/.0057)*axisFalloff;
  light+=vec3(.29,.62,1.0)*fringe*.058*streak;

  // An asymmetric ridge near the limb softens into an oval skirt.
  // Its broad profile avoids long repeated radial spikes as the flare recedes.
  vec2 caustic=d-vec2(-.017,.009);
  float along=dot(caustic,vec2(.84,.54));
  float across=dot(caustic,vec2(-.54,.84));
  float smear=exp2(-along*along/.0036-across*across/.00014);
  light+=vec3(.85,.93,1.0)*smear*.21*haloRadiance*(1.0-.66*approach);
  float veil=.058*entranceMoffat(r2,.52,2.25)+.027*entranceMoffat(r2,1.10,2.35);
  light+=mix(vec3(.90,.85,.78),vec3(.56,.72,1.0),coolExposure)*veil*shine*(.07+.93*whiteHalo*whiteHalo);
  // A wide pale reflection peaks first, then gives way to a more localized blue wash.
  float pale=smoothstep(-.70,-.305,sinceEntry)*(1.0-smoothstep(-.220,-.127,sinceEntry));
  vec2 paleXY=d*vec2(1.10,.82);
  float paleDistance=dot(paleXY,paleXY);
  float wideSpill=entranceMoffat(paleDistance,.79,2.03);
  float grazingHead=entranceMoffat(paleDistance,.43,1.80);
  light+=vec3(.68,.76,.83)*(.064*wideSpill+.184*grazingHead)*pale;
  vec2 blueXY=d*vec2(1.05,.83);
  float blueSpill=entranceMoffat(dot(blueXY,blueXY),.66,1.87);
  light+=vec3(.30,.54,.95)*blueSpill*.112*coolExposure;
  vec2 hot=d+vec2(.027,-.021)*clamp(fieldRadius+.28,0.0,1.0);
  vec2 cool=d-vec2(.033,.012)*clamp(fieldRadius+.32,0.0,1.0);
  light+=haloRadiance*(vec3(.84,.49,.29)*.051*entranceMoffat(dot(hot,hot),.065,2.4)
              +vec3(.27,.56,.80)*.038*entranceMoffat(dot(cool,cool),.142,2.3));

  return light+entrancePrismLight(screen,source,approach);
}
`;

// World-space radiative transfer in a sphere of constant physical radius.
// Integrate front-to-back. Inverse transport samples the original density,
// while the vertices of Blender's splines use the forward equivalent.
const volumeFrag=common+`
uniform sampler2D gas,cirrus;
uniform float span,side;
out vec4 result;
vec4 integrate(vec3 ray){
 float z=(subject-pose.x)/gasRadius;
 vec3 eye=vec3(0.,0.,-z);
 float closest=z*ray.z;
 float impact=length(ray.xy)*z;
 if(impact>=1.)return vec4(0,0,0,1);
 float horizon=tan(critical())*z;
 if(impact*sqrt(impact)+.615*core.y>1.)return vec4(0.,0.,0.,1.);
 float halfChord=sqrt(1.-impact*impact);
 const int N=36;
 float ds=2.*halfChord/float(N);
 vec3 pos=eye+(closest-halfChord+.5*ds)*ray;
 vec3 color=vec3(0.);
 float tau=1.;
 float blocked=1.-ss(horizon-.012,horizon+.012,impact);
 // The light source, reflecting gas and hot infalling gas have distinct clocks.
 float envelope=(1.-.33*core.z)*core.w;
 float pinch=ss(.08,.53,entranceBeacon.z);
 float early=ss(.10,.43,core.x), deep=ss(.27,.88,core.x);
 float heatGain=ss(15.5,18.7,intro);
 for(int i=0;i<N;i++,pos+=ray*ds){
   float r=max(1e-6,length(pos));
   if(r*sqrt(r)+.615*core.y>1.)continue;
   if(blocked>.999&&pos.z>.045)break;
   float start=pow(r*sqrt(r)+core.y*fallRate(pos/r,r),2./3.);
   if(start>1.)continue;
   vec3 rest=pos*(start/max(.0001,r));
   rest.xy=turn(-winding(r,start,rest.z/start))*rest.xy;
   vec3 q=rest;
   q.xy=turn(-.25)*q.xy;
   vec3 warp=vec3(gasNoise(q*3.2+4.1),gasNoise(q*3.65+8.2),gasNoise(q*3.12-9.1))-.5;
   vec3 g=q+warp*vec3(.29,.27,.23);
   float n=gasNoise(g*vec3(6.,10.,7.)+1.4);
   float fine=gasNoise(g*vec3(15.,24.,13.)-2.7);
   float folds=gasNoise(g*vec3(5.,17.,7.)+5.4);
   float strand=pow(max(0.,1.-abs(2.*folds-1.)),5.);
   float knots=ss(.28,.81,.63*n+.37*fine);
   float detail=.052+knots*knots+.84*strand*(.24+.76*fine);
   float edge=1.-ss(.72,1.,start);
   vec2 coords=g.xy+vec2(g.z*.19,-g.z*.27);
   vec3 pigment=textureLod(gas,clamp(.5+coords*vec2(.467,-.525),.002,.998),0.).rgb;
   vec3 wing=textureLod(cirrus,clamp(.5+vec2(g.x*.44,(g.y+.18*g.x-.24*g.z)*1.23),.002,.998),0.).rgb;
   float dust=exp(-sq((g.y+.19*g.x+.15*sin(g.x*5.-g.z*3.))*9.))*ss(.1,.58,.27-g.x);
   float nearArm=bell((g.y+.21+.32*g.x+.29*g.z)*10.)*ss(.0,.49,-q.z);
   float longArm=bell((g.y-.24+.21*g.z-.16*g.x)*7.)*ss(.13,.57,q.x);
   float gasMass=dot(pigment,vec3(.30,.53,.17))*(1.-ss(.37,.87,abs(g.z)))+.21*length(wing);
   float density=gasMass*detail+.49*(nearArm+.86*longArm)*(.051+strand+.24*knots);
   float compression=clamp(pow(start/max(r,.04),1.5),1.,4.6);
   float front=1.-ss(-.63,-.20,rest.z);
   float reveal=mix(deep,early,ss(.08,.83,front));
   float outside=ss(horizon,horizon+.042,r)*(1.-blocked*ss(-.043,.043,pos.z));
   float extinction=density*edge*(2.12+2.72*dust)*mix(1.,compression,.38+.37*pinch);
   float opacity=1.-exp(-ds*extinction*outside);
   float fade=1.-.88*dust;
   float radius2=sq(r*gasRadius);
   float illumination=1./(1.+.59*radius2);
   float proximity=1./(1.+.43*radius2);
   float fibers=strand*ss(.23,.7,n);
   float hue=ss(-.49,.62,g.x+.25*g.y+.23*g.z+.46*warp.z);
   vec3 temp=mix(vec3(.91,.55,.31),vec3(.40,.47,.71),hue);
   temp=mix(temp,pigment/(.04+max(pigment.r,max(pigment.g,pigment.b))),.28);
   temp=mix(temp,vec3(.95,.86,.74),.55*illumination*envelope);
   temp=mix(temp,vec3(.67,.53,.38),.48*entranceOptics.x);
   float emission=(.066+illumination*(.39+.18*min(2.5,entranceBeacon.x))*envelope)*fade;
   emission+=.29*nearArm*(.24+.76*fibers)*envelope*(1.-.66*sat(core.y));
   emission*=.46+.86*fibers+.45*knots;
   emission+=.32*pinch*(compression-1.)*proximity*(.22+.78*fibers)*fade*envelope;
   float limb=1.-ss(.04,.89,max(0.,r-horizon)*gasRadius);
   emission+=.32*entranceOptics.x*limb*(.12+.88*fibers)*fade;
   emission+=heatGain*exp(-max(0.,r-horizon)*11.)*(.043+.18*fibers)*compression;
   emission*=reveal;
   // Foreground gas can cover the growing shadow until it actually crosses
   // the capture surface. Light emitted closest to the limb is redshifted.
   float escape=mix(1.,ss(.42,1.13,impact/max(.0002,horizon)),entranceOptics.x);
   color+=temp*emission*opacity*tau*escape;
   tau*=1.-opacity;
   if(tau<.018)break;
 }
 // Attenuation and re-emission turn on together as the front veil enters focus.
 return vec4(sqrt(max(color*entranceBeacon.w,vec3(0))),mix(1.,tau,entranceBeacon.w));
}
void main(){
 vec2 slope=(2.*gl_FragCoord.xy/side-1.)*span;
 result=integrate(normalize(vec3(slope,1.)));
}`;

const spaceFrag=common+`
out vec4 outColor;
uniform sampler2D galaxy, gas, shell, cirrus;
uniform int nMemory;
uniform vec4 variants[maxEvents]; // ejecta profile, retain remnant
uniform vec4 memory[8];
uniform float band;
vec3 tint(float x){return mix(vec3(.44,.70,1.),vec3(1.,.60,.29),x);}
float cloud(vec2 p){
 return noise(p)*.52+noise(p*2.14+17.2)*.26+noise(p*4.63)*.14+noise(p*9.1)*.08;
}
vec3 pointSource(vec2 p,float scale,vec3 temperature,float streak){
 p/=scale;
 float r=length(p);
 float bulb=1.9*bell(r/.0038)+.86*exp(-r*153.)+.43*exp(-r*38.)+.115*exp(-r*10.);
 vec2 v=turn(.55)*p;
 float spike=exp(-abs(v.x)*75.-abs(v.y)*930.)+exp(-abs(v.y)*75.-abs(v.x)*930.);
 float line=exp(-abs(p.y)*640.-abs(p.x)*(intro>=26.?32.:6.7));
 return temperature*(bulb+streak*(line*.52+.31*spike))+vec3(.54,.77,1.)*streak*.10*exp(-abs(p.y)*116.-abs(p.x)*(intro>=26.?24.:2.2));
}
vec3 plate(sampler2D img,vec2 q){
 return textureLod(img,clamp(q*vec2(.5,-.5)+.5,.001,.999),0.).rgb*(1.-ss(.87,.999,length(q)));
}
vec3 ejecta(vec2 d,float age,int mode){
 float expand=pow(max(.0001,age),.62);
 float r=length(d), a=atan(d.y,d.x);
 float sc=.012+.236*expand;
 vec2 q=d/sc;
 float k=length(q);
 if(k>1.55)return vec3(0);
 vec2 dir=d/(r+.00001);
 float lobe=.89+.118*sin(3.*a+1.)+.079*cos(5.*a-.7)+.046*sin(9.*a+.8);
 float turbulence=cloud(dir*5.+vec2(k*1.7,age*.4))-.5;
 if(mode==2)lobe=.89+.08*sin(4.*a);
 if(mode==3)lobe=.88+.095*sin(6.*a+4.*k+age*3.)+.06*sin(11.*a);
 q/=lobe+.18*turbulence;
 q+=vec2(cloud(q*4.6+age*.82)-.5,cloud(q*6.+35.8-age*.8)-.5)*.29;
 vec2 bend=turn(.23)*q;
 vec3 hot=plate(shell,q);
 vec3 cool=plate(shell,bend*1.21+.036*dir);
 float boundary=length(q);
 float front=bell((boundary-.57+.10*turbulence)*50.);
 float fume=cloud(bend*23.+turbulence*5.);
 vec3 color=hot*vec3(1.,.86,.79)+cool.bgr*.38;
 color+=vec3(.36,.72,1.)*front*fume*.61;
 // Several ballistic, finite-width knots outrun the shocked gas.
 for(int i=0;i<7;i++){
   float j=float(i),angle=.29+6.28*hash(vec2(j,13.));
   vec2 axis=vec2(cos(angle),sin(angle));
   float u=dot(q,axis);
   float side=dot(q,vec2(-axis.y,axis.x));
   float end=.55+.42*hash(vec2(j,32.));
   float jet=bell((side+.022*sin(11.*u+j)+.023*turbulence)/(.018+.055*abs(u)))*bell((u-end*.73)/.195);
   color+=jet*tint(fract(j*.372))*fume*(mode==1?.95:.43)*ss(.13,.4,u);
 }
 if(mode==2){
   vec3 block=plate(gas,d*3.6+vec2(.23,-.15));
   color+=vec3(1.,.46,.15)*block*(.33+2.3*bell((boundary-.63)*8.))*ss(.20,.45,age);
 }
 if(mode==3)color+=plate(shell,q*1.45+.06*vec2(sin(14.*q.y+age),cos(14.*q.x)))*vec3(.28,.55,1.);
 return color*(.20+1.39*fume)*(.32+1.43*ss(.26,.78,cloud(q*15.8+fume*2.)))*(1.-ss(1.01,1.32,k));
}
vec3 burstGlow(vec2 d,vec2 wave,vec4 event,vec4 eruption){
 if(wave.x<.0001)return vec3(0);
 vec2 uv=d*36.+eruption.w;
 float dust=cloud(uv+2.6*cloud(uv*.37));
 vec3 echoTint=mix(vec3(.16,.49,.86),vec3(.83,.95,1.),dust);
 vec3 novaTint=mix(vec3(.34,.63,1.),vec3(1.,.59,.24),ss(.12,.40,eruption.x)+.15*dust);
 vec3 hue=event.x==5.?echoTint:novaTint;
 return hue*(.048+.61*sq(dust))*wave.x;
}
// The spin axis is fixed on the celestial sphere with slight precession.
vec3 pulsar(vec2 d,float f,float seed,bool resting){
 float r=length(d);
 if(r>.34)return vec3(0);
 float t=f*24., beat=TAU*(t*.91)+seed;
 float awake=ss(.02,.23,f)*(1.-ss(.71,1.,f));
 float ignite=ss(.0,.09,f);
 float pulse=pow(.5+.5*cos(beat),5.);
 vec3 ice=vec3(.38,.72,1.36);
 vec3 quiet=pointSource(d,.39,ice,.19)*(.61+.38*pow(.5+.5*cos(time*4.9),4.));
 if(resting)return quiet;
 float axis=.71+.31*sin(seed*4.)+.10*sin(t*.59)+.048*sin(beat);
 vec2 p=turn(-axis)*d;
 float z=abs(p.x), extent=.225*(1.+.16*sign(p.x)*sin(seed*3.));
 float radius=z/extent;
 float pulseTrain=.5+.5*cos(beat-20.*z);
 float edge=1.-ss(.55,1.,radius);
 float thin=.00065+z*.009;
 float jet=bell(p.y/thin)+.23*bell(p.y/(thin*3.8))+.066*bell(p.y/(thin*9.));
 float knot=ss(.39,.95,noise(vec2(z*62.-t*.94,p.y*122.+seed)));
 float beams=jet*edge*exp(-5.1*z)*(.49+.54*pulseTrain+.22*knot);
 vec2 belt=p*vec2(2.7,1.);
 float ring=length(belt);
 float filaments=cloud(belt*62.+seed);
 float disk=bell((ring-.046-.003*sin(t*2.))/.009)*(.022+.094*filaments);
 disk+=bell((ring-.073)/.012)*.023;
 vec3 glow=pointSource(d,.65+.36*pulse,vec3(.52,.79,1.16),.60)*(.7+1.15*pulse);
 glow+=ice*(beams*(.84+.96*pulse)+disk);
 return quiet*ignite+glow*awake;
}
vec3 remnant(vec2 d,int kind,int profile){
 if(length(d)>=.47)return vec3(0);
 if(kind==6||kind==8){
   vec3 shellLight=profile>0?ejecta(d,1.,profile)*.19:vec3(0);
   if(kind==8)shellLight+=pulsar(d,0.,0.,true);
   return shellLight;
 }
 return pointSource(d,.39,vec3(.85,.93,1.),.08)*.68;
}
// Ion filaments, a curved expanding dust fan and slower grains in the orbit.
vec3 comet(vec2 p,vec4 event,vec4 basis,float duration,float seed){
 float t=event.y, travel=sat(t/duration);
 vec2 dir=basis.xy,normal=vec2(-dir.y,dir.x);
 vec2 delta=p-event.zw;
 float scale=basis.w,halfTrack=basis.z/scale;
 float s=dot(delta,dir)/scale,y=dot(delta,normal)/scale;
 float head=halfTrack*(2.*travel-1.);
 float x=head-s;
 if(abs(y)>.58||x<-.23||s<-halfTrack-1.65)return vec3(0);
 float life=ss(0.,4.8,t)*(1.-ss(duration-12.,duration,t));
 float after=ss(-halfTrack,-halfTrack*.62,s)*(1.-ss(.72*halfTrack,halfTrack,s));
 after*=ss(.012,.28,x)*(1.-ss(82.,106.,t));
 float spread=.010+.012*ss(0.,65.,t);
 float grains=0.;
 if(abs(y)<.14&&after>0.){
   vec2 lattice=vec2(s+.00072*t,y)*vec2(105.,176.);
   vec2 cell=floor(lattice);
   vec2 offset=vec2(hash(cell+13.),hash(cell+3.))*.66+.17;
   float grain=bell(length(fract(lattice)-offset)*5.4)*ss(.72,.98,hash(cell+seed));
   float streak=noise(vec2(s*6.6,y*128.+seed));
   grains=(.017+.064*streak+.75*grain)*bell((y+.006*sin(5.*s+seed))/(spread*1.45));
   grains+=.023*bell(y/(spread*2.7))*streak;
 }
 vec3 color=vec3(1.32,.96,.61)*after*grains;
 if(life<=0.||x>1.5)return color;
 float a=max(x,0.);
 float side=sign(dir.x);
 float taper=ss(-.011,.022,x);
 float ionY=y*side-.057*a+.008*a*sin(a*10.-t*.34+seed);
 float w=.0037+.023*a;
 float v=ionY/w;
 float ion=bell(v*.51)*.135+bell(v*2.)*.33;
 for(int k=0;k<4;k++){
   float j=float(k), offset=(j-1.5)*.63+.31*sin(6.*a+j*2.+seed-t*.37);
   float fil=noise(vec2(a*9.-t*.46,j+seed));
   ion+=bell((v-offset)*5.8)*(.13+.38*fil);
 }
 ion*=1.28*exp(-2.16*a)*(1.-ss(.95,1.46,a));
 float u=y*side+.094*a+.295*a*a;
 float wide=.009+.092*a+.053*a*a;
 float layers=cloud(vec2(a*6.3-t*.102,u/((wide+.002)*.37)+seed));
 float dust=bell(u/wide)*(.17+.65*layers*layers);
 dust+=.16*bell((u+.68*wide)/(.22*wide))*(.18+layers);
 dust*=1.74*exp(-1.99*a)*(1.-ss(.56,1.08,a));
 vec3 rays=vec3(.25,.61,1.37)*ion+vec3(1.1,.66,.30)*dust;
 vec2 core=vec2(x,y);
 float r=length(core);
 vec3 coma=vec3(.32,.88,1.)*(.36*exp(-r*27.)+.58*bell(r/.017));
 coma+=vec3(.90,.99,1.)*(2.9*bell(r/.005)+.62*exp(-r*128.));
 coma+=vec3(.68,.82,1.)*.14*exp(-abs(delta.y-dir.y*head*scale)*600.-r*24.);
 return color+(rays*taper+coma)*life;
}
// Local dust shares the spring centre with the displaced star catalogue.
vec3 infallDust(vec2 p){
 if(grip.z<=.001)return vec3(0);
 vec2 d=p-grip.xy;
 float r=length(d);
 if(r>.36)return vec3(0);
 float t=grip.w;
 float az=atan(d.y,d.x)/TAU;
 vec3 motes=vec3(0);
 for(int k=0;k<2;k++){
   float j=float(k), count=46.+j*21.;
   float lane=fract(az+.46*r+.017*sin(t*1.8+j))*count;
   float id=floor(lane);
   float salt=hash(vec2(id,j));
   float yr=fract(salt-t*(.24+.17*salt));
   float radial=.008+.32*pow(yr,1.4);
   float width=.0021+.0011*salt;
   float side=(fract(lane)-.19-.62*hash(vec2(id,8.+j)))*r*TAU/count;
   float dust=bell(side/width)*bell((r-radial)/(width*2.2));
   motes+=mix(vec3(.43,.65,1.),vec3(1.,.77,.46),salt)*dust*ss(.0,.24,yr)*(1.-ss(.52,1.,yr));
 }
 return grip.z*(motes*1.32+vec3(.28,.48,.78)*(.14*exp(-r*23.)+.34*bell(r/.009)));
}

vec3 transient(vec2 d,vec4 event,int profile){
 float f=event.y,r=length(d),a=atan(d.y,d.x);
 int kind=int(event.x);
 if(kind==3){
   vec2 uv=d+vec2(.56-f*1.12,.05*sin(f*5.));
   vec3 veil=plate(cirrus,uv*vec2(1.15,3.9));
   vec3 strands=plate(gas,turn(-.35)*(uv*vec2(1.12,3.74)+vec2(f*.29,0)));
   vec2 grid=(uv+vec2(f*.13,.025*f))*89.;
   float dust=bell(length(fract(grid)-.5)*9.)*ss(.885,1.,hash(floor(grid)));
   return (.41*veil+.29*strands+vec3(.87,.76,.58)*dust*length(veil))*ss(.0,.18,f)*(1.-ss(.72,1.,f));
 }
 if(r>.58)return vec3(0);
 if(kind==4){
   float ignite=ss(.155,.446,f), dim=1.-ss(.73,1.,f);
   float front=ss(.05,.62,f);
   vec2 q=turn(.064*front/(.17+r))*d/(.25-.14*front);
   vec3 cradle=plate(gas,q)+.35*plate(cirrus,turn(-.5)*q*vec2(.6,1.3));
   vec3 star=pointSource(d,.24+ignite*.43+bell((f-.47)*17.)*.36,vec3(1,.89,.76),.75);
   return (cradle*ss(0.,.16,f)*(.7-.57*ignite)+star*ignite)*dim;
 }
 if(kind==5){
   d*=1.34;r=length(d);
   vec2 q=turn(.57)*d/.383;
   vec3 dust=plate(gas,q), strata=plate(shell,q*.88+vec2(.13,.12));
   float z=(cloud(q*2.5)-.5)*.126+.08*q.x;
   float passage=sqrt(r*r+z*z)-z-.41*f;
   float rear=sqrt(r*r+.0144)+.12-.56*f;
   vec3 reflection=(dust*vec3(.74,.88,1.)*(bell(passage/.023)+.24*bell((passage+.06)/.04))
           +strata.bgr*vec3(.75,.47,.23)*bell(rear/.025));
   return (reflection*(.44+1.41*cloud(q*20.+3.3*cloud(q*7.)))+pointSource(d,.93,vec3(.8,.92,1),.55)*exp(-f*12.))*ss(0.,.045,f)*(1.-ss(.81,1.,f));
 }
 if(kind==6){
   float age=max(0.,(f-.071)/.929);
   float flash=ss(.016,.078,f)*exp(-age*10.);
   float power=.14*ss(0.,.044,f)+flash;
   vec3 star=pointSource(d,.26+flash*2.24, mix(vec3(.65,.85,1.),vec3(1.,.67,.37),ss(.0,.25,age)),.92);
   vec3 nebula=vec3(0);
   if(profile>0&&age>0.)nebula=ejecta(d,age,profile)*ss(0.,.132,age)*(1.11-.87*age);
   return (star*power+nebula)*(1.-ss(.88,1.,f));
 }
 return vec3(0);
}

vec3 milkyWay(vec2 sky,vec2 p){
 vec2 uv=vec2(.5+sky.x/TAU,.5-sky.y/(PI*.66));
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 dx.x-=round(dx.x);dy.x-=round(dy.x);
 vec3 g=textureGrad(galaxy,uv,dx,dy).rgb;
 float h=abs(p.y)*focal/.601;
 float l=dot(g,vec3(.29,.56,.15));
 float bent=1.-ss(.6,.81,length(p)*focal/.601);
 float plane=mix(1.-ss(.10,.455,h),1.-ss(.14,.68,h),bent*.64);
 float mask=plane*(1.-ss(.33,.485,abs(uv.y-.5)));
 vec2 uv2=vec2(fract(uv.x*3.+.37),.5-sky.y*1.94);
 vec3 veil=textureLod(cirrus,uv2,0.).rgb*(1.-ss(.36,.497,abs(uv2.y-.5)));
 vec3 chroma=mix(vec3(.46,.66,1.08),vec3(1.42,1.125,.88),ss(.16,.58,l));
 vec3 field=pow(g,vec3(1.36))*chroma*1.32;
 field+=veil*vec3(.44,.45,.53)*(.14+l*.58);
 field*=.88+.33*ss(.22,.61,l);
 return field*mask*band;
}

vec3 horizon(vec2 p,float radius){
 float r=length(p);
 float a=atan(p.y,p.x);
 float gap=max(0.,r-radius);
 vec2 v=p/max(r,1e-6);
 float side=pow(sat(-v.x*.94+v.y*.342),6.);
 float arc=pow(sat(v.x*.93-v.y*.369),12.);
 float width=max(1.1/res.y,.00084);
 float rim=exp(-gap/width);
 float scatter=exp(-gap/.013)+.34*exp(-gap/.049);
 float plasma=cloud(v*vec2(6.,9.)+time*.049+gap*49.);
 float curl=0.;
 for(int i=0;i<4;i++){
   float k=float(i);
   vec2 phase=turn(.045*time*(.6+k*.22)+k)*v;
   float line=noise(phase*(6.+2.*k)+8.*k+time*.08);
   float thread=gap-(.002+.004*k)*(.53+line*1.38);
   curl+=bell(thread/(width*(.67+.27*k)))*ss(.29,.72,noise(phase*17.+k*4.-time*.13));
 }
 vec3 lightColor=vec3(1.,.72,.44)*side+vec3(.49,.75,1.)*arc*.50;
 float dawnPoint=bell(length(p-vec2(-.964,.266)*radius)/.039);
 vec3 fiber=lightColor*(.46*curl+1.43*rim+scatter*(.29+.75*plasma));
 fiber+=vec3(1.,.62,.22)*side*exp(-gap/.078)*(.54+.22*plasma)+vec3(1.,.89,.62)*dawnPoint*.57;
 fiber+=vec3(.23,.45,.75)*exp(-gap/.055)*arc*.4;
 vec3 limb=vec3(.64,.73,.86)*(.47*rim+.065*scatter);
 return (fiber*dawn+limb)*light.w;
}

${openingLight}

uniform sampler2D medium;
uniform float span;
vec3 develop(vec3 linear){
 vec3 x=max(vec3(0.),linear);
 vec3 y=1.-exp(-x);
 return mix(12.92*y,1.055*pow(y,vec3(1./2.4))-.055,greaterThan(y,vec3(.0031308)));
}
void main(){
 vec2 p=(2.*gl_FragCoord.xy-res)/res.y;
 float r=length(p), cone=critical(), radius=tan(cone)/focal;
 float capture=ss(radius-1./res.y,radius+1./res.y,r);
 vec3 c=vec3(.005,.01,.021)*light.y;
 if(intro>17.5){
   vec2 pos=p-force(p)*.32-attraction(p,.5)*.57;
   float theta=atan(length(pos)*focal);
   float exitAngle=path((log(max(theta-cone,.00000085))+14.)/14.47).x;
   float angle=mix(theta,exitAngle,ss(.0,.03,light.x));
   vec3 ray=vec3(normalize(pos+1e-12)*sin(angle),cos(angle));
   float lon=atan(ray.x,ray.z)+yaw;
   vec2 sky=vec2(lon,asin(clamp(ray.y,-1.,1.)));
   vec2 gasSky=sky;
   vec3 foreground=vec3(0);
   for(int i=0;i<maxEvents;i++){
     if(i>=nEvents)break;
     vec4 event=phenomena[i], eruption=fronts[i];
     if(event.x==7.){
       foreground+=comet(p,event,variants[i],eruption.x,eruption.w);
       continue;
     }
     vec2 d=tangent(sky,event.zw);
     if(event.x==8.){
       c+=pulsar(d,event.y,variants[i].z,false);
       continue;
     }
     if(eruption.z>0.){
       vec2 wave=waveProfile(d,eruption);
       gasSky-=d/max(.001,length(d))*.0047*wave.y;
       c+=burstGlow(d,wave,event,eruption);
     }
     int profile=int(variants[i].x);
     c+=transient(d,event,profile);
     if(variants[i].y>0. && (event.x==4.||(event.x==6.&&profile>0))){
       float reveal=ss(event.x==4.?.73:.88,1.,event.y);
       if(reveal>0.)c+=reveal*remnant(d,int(event.x),profile);
     }
   }
   vec3 glow=milkyWay(gasSky,p);
   float rimResponse=1.+.08*entranceOptics.y*exp(-abs(r-radius)*res.y/8.);
   c+=glow*light.y*rimResponse;
   if(r<radius+.49&&r>radius-.016)c+=horizon(p,radius);
   for(int i=0;i<8;i++){
     if(i>=nMemory)break;
     vec2 d=tangent(sky,memory[i].xy);
     c+=remnant(d,int(memory[i].z),int(memory[i].w));
   }
   c=c*capture+foreground+infallDust(p);
 }
 c*=exposure;
 c=c/(.91+.50*c);
 if(intro<22.88){
   vec4 density=vec4(0.,0.,0.,1.);
   vec2 uv=.5+.5*p*focal/span;
   if(entranceBeacon.w>0.&&all(lessThan(abs(uv-.5),vec2(.5))))
      density=textureLod(medium,uv,0.);
   // The near side streams in front of the darkening core. Resolve
   // their final silhouette at full resolution, independent of the gas grid.
   float penumbra=radius*(1.-entranceOptics.x)*.37+1.45/res.y;
   float visible=mix(1.,ss(-penumbra,penumbra,r-radius),entranceOptics.x);
   vec3 nearField=density.rgb*density.rgb*visible;
   if(fieldGain>0.)
     nearField+=crossingEntranceStars(p,entranceRay(p,pose.w,pose.yz));
   // The bottom cap and the upper reflection precede direct visibility.
   if(entrancePrism.y>0.||entranceBeacon.x>0.||entranceBeacon.y>0.)
     nearField+=entranceStarlight(p)*sqrt(density.a);
   vec3 emit=develop(nearField*exposure);
   c=c*density.a*(1.-emit)+emit;
 }
 c+=vec3((hash(gl_FragCoord.xy)-.5)*light.y/255.);
 outColor=vec4(max(c,vec3(0)),1.);
}`;

const starsVert=common+`
layout(location=0)in vec4 source;
uniform int pass;
out vec3 lightColor;
out vec3 point;

void main(){
 gl_Position=vec4(2.,2.,2.,1.);
 gl_PointSize=1.;
 float scale=res.y/1050.;
 float seed=hash(source.xy);
 float mag=source.z;
 float amp=1.,gain=1.;
 vec2 pos;

 if(pass==3){
   // A sample on a Blender spline follows the same integral as the gas.
   vec3 rest=source.xyz;
   rest.xy=turn(.15+.32*(noise(rest.xy*6.+rest.z*14.)-.5)+.10*(noise(rest.yz*24.+rest.x*7.)-.5))*rest.xy;
   float r0=length(rest);
   vec3 dir=rest/r0;
   float remaining=r0*sqrt(r0)-core.y*fallRate(dir,r0);
   if(remaining<=0.)return;
   float r=pow(remaining,2./3.);
   dir.xy=turn(winding(r,r0,dir.z))*dir.xy;
   vec3 projected=projectWorld(vec3(0.,0.,subject)+dir*(r*gasRadius),pose);
   pos=projected.xy;
   float rim=tan(critical())/focal;
   float cap=tan(critical())*(subject-pose.x)/gasRadius;
   if(r<cap||length(pos)<rim)return;
   float heat=exp(-max(0.,r-cap)*10.)*ss(16.,19.15,intro);
   float hot=abs(source.w);
   // These knots stay attached to material coordinates. Their separation
   // stretches with the velocity gradient as each approaches the limb.
   float parcel=noise(rest.xy*13.+rest.z*7.)*.66+noise(rest.yz*25.+rest.x*4.)*.34;
   float knots=ss(.51,.81,parcel)*ss(.2,.71,r0)*ss(0.,.19,hot);
   float compression=clamp(r0/max(.09,r),1.,3.);
   float textureGain=ss(.06,.36,core.y)*(.085*sqrt(hot)+knots*.61)*compression;
   float gain=entranceBeacon.w*((.41+hot)*hot+textureGain)*ss(0.,.023,length(pos)-rim);
   vec3 color=source.w<0.?vec3(1.,.72,.46):vec3(.56,.76,1.);
   color=mix(color,vec3(1.,.77,.49),heat*.65);
   lightColor=color*gain*exposure*(.028+.016*seed)*(.57+.9*heat);
   float psize=max(.8,scale*(.96+1.15*seed));
   gl_PointSize=ceil(psize*5.);
   point=vec3(gl_PointSize,psize,0.);
   gl_Position=vec4(pos.x*res.y/res.x,pos.y,0.,1.);
   return;
 }else{

   float beta;
   vec2 coord=source.xy;
   float shimmer=1.;
   for(int i=0;i<maxEvents;i++){
     if(i>=nEvents)break;
     if(fronts[i].z<=0.)continue;
     vec2 d=tangent(source.xy,phenomena[i].zw);
     vec2 wave=waveProfile(d,fronts[i]);
     coord+=d/max(length(d),.001)*.0056*wave.y;
     shimmer+=.67*wave.x;
   }
   float az=coord.x-yaw;
   vec3 ray=vec3(sin(az)*cos(coord.y),sin(coord.y),cos(az)*cos(coord.y));
   beta=acos(clamp(ray.z,-1.,1.));
   if(pass==0&&beta>1.4)return;
   float signSide=pass==0?1.:-1.;
   float image=path((signSide*beta+PI)/4.72).g;
   float angle=mix(beta,image,ss(.0,.03,light.x));
   pos=signSide*normalize(ray.xy+1e-9)*tan(angle)/focal;
   amp=light.z*shimmer;
   if(pass==1)amp*=.46*exp(-beta*1.18)*ss(.24,.94,light.x);
   gain=pow(1.78,5.7-mag);
   gain=mix(gain,min(gain,2.7),.8);
   if(mag>6.6)gain*=.065;
   gain*=.57+.43*ss(.17,.45,length(pos));
   gain*=1.+.06*sin(seed*712.+time*(1.+seed*1.65));
   pos+=force(pos)*(1.16+.47*seed)+attraction(pos,seed);
   if(length(pos)<tan(critical())/focal)return;
 }
 if(amp<.001||abs(pos.y)>1.09||abs(pos.x)>res.x/res.y+.07)return;
 float strength=amp*sqrt(gain)*exposure;
 vec3 chroma=mix(vec3(.51,.73,1.),vec3(1.,.957,.85),ss(-.29,.94,source.w));
 chroma=mix(chroma,vec3(1.,.71,.47),ss(.94,2.35,source.w));
 float size=(.54+.17*clamp(6.52-mag,0.,5.))*pow(scale,.76);
 if(pass==1)size*=.78;

 float large=ss(4.75,6.9,9.-mag)*.74;
 float wing=(.42+large)*max(.8,scale);
 float pixel=max(.515,size);
 gl_PointSize=ceil((5.+20.*large)*wing+pixel*5.);
 point=vec3(gl_PointSize,pixel,large);
 lightColor=chroma*strength;
 gl_Position=vec4(pos.x*res.y/res.x,pos.y,0.,1.);
}`;
const starsFrag=`#version 300 es
precision highp float;
in vec3 lightColor,point;

out vec4 col;
void main(){
 vec2 p=(gl_PointCoord-.5)*point.x;
 float size=point.y;
 float radius=length(p);
 float profile=exp(-dot(p,p)/(size*size))+.086*exp(-radius/(size*2.22));
 float glow=point.z*exp(-radius/(size*3.3))*.19;
 vec2 b=mat2(.88,.475,-.475,.88)*p;
 float diffraction=point.z*.115*exp(-min(abs(b.x),abs(b.y))*2.-radius*.26);
 float cutoff=1.-smoothstep(.30,.5,radius/point.x);
 col=vec4(lightColor*(profile+diffraction+glow)*cutoff,1.);
}`;

const meteorVert=common+`
uniform vec4 line;
uniform vec4 hue;
out vec3 local;
out vec4 pigment;
void main(){
 float u=float(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4);
 float v=float(gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)*2.-1.;
 float len=length(line.zw);
 vec2 axis=line.zw/max(len,1e-6),side=vec2(-axis.y,axis.x);
 float width=max(17./res.y,.016);
 float along=mix(-width,len,u);
 vec2 p=line.xy+along*axis+width*side*v;
 local=vec3(along/width,v,len/width);
 pigment=hue;
 gl_Position=vec4(p.x*res.y/res.x,p.y,0.,1.);
}`;
const meteorFrag=`#version 300 es
precision highp float;
in vec3 local;
in vec4 pigment;
out vec4 col;
void main(){
 float u=clamp(local.x/max(.001,local.z),0.,1.);
 float y=local.y;
 float width=mix(.112,.041,u);
 float wake=exp2(-4.6*u)*(1.-smoothstep(.61,1.,u))*smoothstep(-.12,.005,local.x);
 float spine=exp2(-1.44*y*y/(width*width));
 float sheath=exp2(-y*y*18.);
 float head=exp2(-18.*local.x*local.x-54.*y*y);
 float halo=exp2(-4.6*dot(local.xy,local.xy));
 vec3 cooling=mix(pigment.rgb,vec3(1.,.58,.27),smoothstep(.18,.89,u)*.68);
 vec3 star=mix(vec3(1.,.98,.93),pigment.rgb,.24);
 vec3 color=star*(head*1.75+.18*halo)+wake*cooling*(spine+.18*sheath);
 col=vec4(color*pigment.w,1.);
}`;
