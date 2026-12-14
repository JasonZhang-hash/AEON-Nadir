const common = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 res;
uniform float time, intro, yaw, focal, exposure, dawn, drift;
uniform vec4 light, core, pose, pointer, shock;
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

const flightVert=common+`
precision highp int;
uniform vec4 previousPose;
uniform float fieldGain;
out vec2 offset;
flat out vec3 energy;
flat out vec2 profile; // half trail, Gaussian sigma

// Each instance is a stable point in a volume, independent of frame order.
uint hash(uint k) {
  k ^= k >> 16;
  k *= 0x7feb352du;
  k ^= k >> 15;
  k *= 0x846ca68bu;
  return k ^ (k >> 16);
}
float unit(uint k) { return float(hash(k) >> 8) * (1.0 / 16777216.0); }

vec3 projectPoint(vec3 world, vec4 cam){
  vec3 v=projectWorld(world,cam);
  return vec3(v.xy*(.5*res.y),v.z);
}
void main() {
  uint id = uint(gl_InstanceID) * 7u;
  float az = unit(id + 1u) * 6.28318531;
  float height = 2.0 * unit(id + 2u) - 1.0;
  float flatRadius = sqrt(1.0-height*height);
  float depth = mix(2.3, 24.0, pow(unit(id + 3u),.73));
  vec3 world = vec3(flatRadius*cos(az),height,flatRadius*sin(az))*depth;
  world.z += 1.25;
  vec3 p = projectPoint(world, pose);
  if (p.z < .32 || any(greaterThan(abs(p.xy), .51*res + 24.0))) {
    gl_Position = vec4(3.0,3.0,0.0,1.0);
    return;
  }
  vec3 old = projectPoint(world, previousPose);
  vec2 motion = p.xy - old.xy;
  float speed = length(motion);
  vec2 axis = speed > .0001 ? motion/speed : vec2(1.0,0.0);
  float path = min(speed, .014*res.y);
  float luminous = pow(unit(id + 4u), 8.0);
  float distance2 = dot(world - vec3(0,0,pose.x), world - vec3(0,0,pose.x));
  float flux = (.060 + 1.85*luminous) * (105.0 / (35.0+distance2));
  float pixels = clamp(sqrt(res.y/720.0),.90,1.6);
  float sigma = (.43 + .18*luminous + .14*min(1.0,flux))*pixels;
  float visible = smoothstep(.32,1.55,p.z) * smoothstep(.55,2.6,distance2);
  vec3 tint = mix(vec3(.57,.73,1.0),vec3(1.0,.75,.48),unit(id + 5u));
  energy = tint * min(flux,3.5) * visible * fieldGain * 1.5 * pixels*pixels;
  profile = vec2(.5*path,sigma);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.0-1.0;
  offset = corner * vec2(.5*path + 3.8*sigma,3.8*sigma);
  vec2 center = p.xy - axis*.5*path;
  vec2 pixel = center + axis*offset.x + vec2(-axis.y,axis.x)*offset.y;
  gl_Position = vec4(pixel*2.0/res,0.0,1.0);
}
 `;
const flightFrag=`#version 300 es
precision highp float;
in vec2 offset;
flat in vec3 energy;
flat in vec2 profile;
out vec4 pixel;

// Integrate the shutter along the projected path. As motion approaches zero
// the exposure reduces to the same compact, round stationary point.
float cdf(float z) {
  return .5+.5*tanh(z*(.79788456+.03567741*z*z));
}
void main() {
  float halfPath=profile.x, sigma=profile.y;
  vec2 d=offset/sigma;
  float crossTrack=exp(-.5*d.y*d.y);
  float along=exp(-.5*d.x*d.x);
  if (halfPath>.01) {
    float span=halfPath/sigma;
    along=1.253314*(cdf(d.x+span)-cdf(d.x-span))/span;
  }
  vec3 linear=energy*crossTrack*along/(6.2831853*sigma*sigma);
  vec3 mapped=1.-exp(-linear);
  pixel=vec4(mix(12.92*mapped,1.055*pow(mapped,vec3(1./2.4))-.055,greaterThan(mapped,vec3(.0031308))),0.);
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
 float heating=ss(15.5,18.7,intro);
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
   float encounter=ss(.003,.52,core.x);


   float outside=ss(horizon,horizon+.042,r)*(1.-blocked*ss(-.043,.043,pos.z));
   float opacity=1.-exp(-ds*density*edge*compression*(3.3+4.2*dust)*encounter*outside);
   float heat=exp(-max(0.,r-horizon)*11.)*heating;
   vec3 temp=mix(vec3(.98,.44,.164),vec3(.20,.49,1.),ss(-.56,.6,g.x+.32*g.z));
   temp=mix(temp,pigment/(.04+max(pigment.r,max(pigment.g,pigment.b))),.38);
   temp=mix(temp,vec3(1.,.864,.665),.42*heat+.23*exp(-r*3.));
   float illumination=.12+.86/(1.+9.*r*r);
   float starLight=(.36+.64*core.w)*(.83+.17*core.z);
   float emission=illumination*starLight*(.18+.95*knots+.86*strand);
   emission+=heat*(.041+.23*strand+.14*knots)*compression;
   emission*=1.-dust*.87;
   // Foreground gas can cover the growing shadow until it actually crosses
   // the capture surface. Light emitted closest to the limb is redshifted.
   float escape=mix(1.,ss(.42,1.13,impact/max(.0002,horizon)),entranceOptics.x);
   color+=temp*emission*opacity*tau*escape;
   tau*=1.-opacity;
   if(tau<.018)break;
 }
 return vec4(sqrt(max(color,vec3(0))),tau);
}
void main(){
 vec2 slope=(2.*gl_FragCoord.xy/side-1.)*span;
 result=integrate(normalize(vec3(slope,1.)));
}`;

const spaceFrag=common+`
out vec4 outColor;
uniform sampler2D galaxy, gas, shell, cirrus;
uniform vec4 event; // kind, phase, longitude, latitude
uniform int profile, nMemory;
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
vec2 tangent(vec2 lonlat,vec2 src){
 return vec2(atan(sin(lonlat.x-src.x),cos(lonlat.x-src.x))*cos(src.y),lonlat.y-src.y);
}
vec3 transient(vec2 sky){
 vec2 d=tangent(sky,event.zw);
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

float entranceMoffat(float r2,float radius,float power) {
  return pow(1.0+r2/(radius*radius),-power);
}

vec3 entranceStarlight(vec2 screen) {
  vec2 source=projectWorld(vec3(0.,0.,subject),pose).xy;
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
  float resolvedStar=.0054+.0028*whiteHalo+.0145*approach*approach;
  float coreRadius=max(.73*pixel,mix(resolvedStar,.0021,collapse));
  // Finite photosphere. The optical image blends from unresolved to
  // limb darkened as the camera approaches and tightens during collapse.
  float normalized2=r2/(coreRadius*coreRadius);
  float limb=sqrt(max(0.0,1.0-normalized2));
  float disc=(.36+.64*limb)*(1.0-smoothstep(.76,1.19,normalized2));
  float core=mix(entranceMoffat(r2,coreRadius,2.35),disc*.51+.49*entranceMoffat(r2,coreRadius,1.82),
    .75*smoothstep(1.0,4.0,coreRadius/pixel));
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
  light+=vec3(1.0,.72,.51)*compressed*.48*pinch*entranceBeacon.x;
  float hot=smoothstep(.25,.88,collapse);
  float radius=mix(.075,.029,hot);
  float scatter=entranceMoffat(r2,radius,1.76)*(.044+.18*hot)
                +.008*entranceMoffat(r2,.27,2.2);
  light+=mix(vec3(.86,.89,1.0),vec3(1.0,.70,.39),hot)*scatter*entranceBeacon.x;
  light+=mix(vec3(1.0,.94,.89),vec3(.75,.88,1.0),coolExposure)*skirt*haloRadiance;

  // Once the stellar glare has died away only the contracting core and
  // compact scattered light remain, with no screen-wide lens response.
  if (shine==0.0 && entranceOptics.z==0.0 && sinceEntry>.16 && entrancePrism.y==0.0) return light;
  float aspect=res.x/res.y;
  float compression=1.0-.43*focusWake;
  float axisFalloff=exp2(-abs(d.x)*mix(4.8,6.6,approach))*(1.0-smoothstep(.45,1.0,abs(d.x)/aspect));
  float y=abs(d.y);
  float profile=exp2(-y/max(.86*pixel,.0027*compression));
  float shoulders=exp2(-y/(.014+.012*focusWake)-abs(d.x)*3.82);
  float streak=.60*entranceOptics.z*fieldTransmission;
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
  float pale=smoothstep(-.82,-.28,sinceEntry)*(1.0-smoothstep(-.28,.16,sinceEntry));
  vec2 paleXY=d*vec2(1.10,.82);
  float paleDistance=dot(paleXY,paleXY);
  float wideSpill=entranceMoffat(paleDistance,.79,2.03);
  float grazingHead=entranceMoffat(paleDistance,.43,1.80);
  light+=vec3(.68,.76,.83)*(.036*wideSpill+.096*grazingHead)*pale;
  vec2 blueXY=d*vec2(1.05,.83);
  float blueSpill=entranceMoffat(dot(blueXY,blueXY),.66,1.87);
  light+=vec3(.30,.54,.95)*blueSpill*.055*coolExposure;
  vec2 warmLobe=d+vec2(.027,-.021)*clamp(fieldRadius+.28,0.0,1.0);
  vec2 cool=d-vec2(.033,.012)*clamp(fieldRadius+.32,0.0,1.0);
  light+=haloRadiance*(vec3(.84,.49,.29)*.051*entranceMoffat(dot(warmLobe,warmLobe),.065,2.4)
              +vec3(.27,.56,.80)*.038*entranceMoffat(dot(cool,cool),.142,2.3));

  // Off-axis internal scattering follows the same source as it crosses
  // the top edge. No independent discs or hand-animated colour patches.
  vec2 reflected=screen+source*vec2(.39,.48);
  float grazing=entrancePrism.y*smoothstep(.12,1.0,source.y);
  light+=vec3(.37,.50,.65)*grazing*.009*entranceMoffat(dot(reflected,reflected),.47,2.0);
  return light;
}

uniform sampler2D medium;
uniform float span;
vec3 develop(vec3 linear){
 vec3 x=max(vec3(0.),linear);
 float peak=max(x.r,max(x.g,x.b));
 vec3 y=mix(1.-exp(-x),x*(1.-exp(-peak))/max(peak,.0000001),.46*(1.-ss(1.6,12.,peak)));
 return mix(12.92*y,1.055*pow(y,vec3(1./2.4))-.055,greaterThan(y,vec3(.0031308)));
}
void main(){
 vec2 p=(2.*gl_FragCoord.xy-res)/res.y;
 float r=length(p), cone=critical(), radius=tan(cone)/focal;
 float capture=ss(radius-1./res.y,radius+1./res.y,r);
 vec3 c=vec3(.005,.01,.021)*ss(0.,1.6,intro);
 if(intro>17.5){
   vec2 pos=p-force(p)*.32;
   float theta=atan(length(pos)*focal);
   float exitAngle=path((log(max(theta-cone,.00000085))+14.)/14.47).x;
   float angle=mix(theta,exitAngle,ss(.0,.03,light.x));
   vec3 ray=vec3(normalize(pos+1e-12)*sin(angle),cos(angle));
   float lon=atan(ray.x,ray.z)+yaw;
   vec2 sky=vec2(lon,asin(clamp(ray.y,-1.,1.)));
   vec3 glow=milkyWay(sky,p);
   c+=glow*light.y;
   if(r<radius+.49&&r>radius-.016)c+=horizon(p,radius);
   if(event.x>2.)c+=transient(sky);
   for(int i=0;i<8;i++){
     if(i>=nMemory)break;
     vec2 d=tangent(sky,memory[i].xy);
     if(length(d)<.47){
       if(memory[i].z==6.)c+=ejecta(d,1.,int(memory[i].w))*.19;
       else c+=pointSource(d,.39,vec3(.85,.93,1.),.08)*.68;
     }
   }
   c*=capture;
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
   if(intro<19.55&&entrancePrism.w>-1.04)
     nearField+=entranceStarlight(p)*sqrt(density.a);
   vec3 emit=develop(nearField*exposure);
   c=c*density.a*(1.-emit)+emit;
 }
 c+=vec3((hash(gl_FragCoord.xy)-.5)/255.);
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
   float az=source.x-yaw;
   vec3 ray=vec3(sin(az)*cos(source.y),sin(source.y),cos(az)*cos(source.y));
   beta=acos(clamp(ray.z,-1.,1.));
   if(pass==0&&beta>1.4)return;
   float signSide=pass==0?1.:-1.;
   float image=path((signSide*beta+PI)/4.72).g;
   float angle=mix(beta,image,ss(.0,.03,light.x));
   pos=signSide*normalize(ray.xy+1e-9)*tan(angle)/focal;
   amp=light.z;
   if(pass==1)amp*=.46*exp(-beta*1.18)*ss(.24,.94,light.x);
   gain=pow(1.78,5.7-mag);
   gain=mix(gain,min(gain,2.7),.8);
   if(mag>6.6)gain*=.065;
   gain*=.57+.43*ss(.17,.45,length(pos));
   gain*=1.+.06*sin(seed*712.+time*(1.+seed*1.65));
   pos+=force(pos)*(1.16+.47*seed);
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
out vec2 local;
out vec4 pigment;
void main(){
 float u=float((gl_VertexID==1||gl_VertexID==2||gl_VertexID==4));
 float v=float(gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)*2.-1.;
 vec2 tail=line.zw;
 vec2 side=normalize(vec2(-tail.y,tail.x));
 float halfWidth=max(10./res.y,.009);
 vec2 p=line.xy+mix(-halfWidth,length(tail),u)*normalize(tail)+halfWidth*side*v;
 local=vec2(mix(-halfWidth,length(tail),u)/length(tail),v);
 pigment=hue;
 gl_Position=vec4(p.x*res.y/res.x,p.y,0.,1.);
}`;
const meteorFrag=`#version 300 es
precision highp float;
in vec2 local;
in vec4 pigment;
out vec4 col;
void main(){
 float u=local.x,v=local.y;
 float w=.105+.071*max(0.,u);
 float body=exp(-v*v/(w*w))+.165*exp(-v*v*5.);
 float head=exp(-abs(u)*123.-v*v*27.);
 float fall=pow(max(0.,1.-abs(u)),2.35)*smoothstep(-.013,0.,u);
 col=vec4(pigment.w*(pigment.rgb*body*fall+vec3(1.,.96,.85)*head),1.);
}`;
