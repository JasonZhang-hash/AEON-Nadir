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

vec3 formation(vec2 p){
 float t=intro, push=core.x, fall=core.y, focus=core.z;
 vec2 d=p-vec2(0.,tan(pose.x)/focal);
 float r=length(d);
 float gather=ss(12.75,19.5,t);
 float visible=ss(5.2,7.55,t);
 float blink=bell((t-7.4)/.47);
 float power=1.+1.45*focus;
 float size=(.76+1.53*push+1.23*blink)*(1.-.724*focus)*(.55+.45*core.w);
 vec3 temp=mix(vec3(.65,.83,1.),vec3(1.,.82,.56),push);
 temp=mix(temp,vec3(1.,.38,.114),focus);
 float flare=.77+blink*1.35-.46*gather;
 vec3 beacon=pointSource(d,size,temp,flare)*power*visible*core.w;
 beacon+=vec3(.14,.27,.53)*blink*exp(-r*2.);
 if(t<6.65||t>21.8)return beacon;
 // Backtrace three nested streams in a free-fall field. Inner gas gains
 // angular speed and is captured while the outer filaments are still visible.
 vec3 fog=vec3(0);
 float aperture=(.27+.64*push)*(1.-.21*gather-.41*focus-.15*(1.-core.w));
 if(r>1.44*aperture)return beacon;
 for(int i=0;i<3;i++){
   float k=float(i);
   float sink=(.053*gather+.72*fall)*(.76+k*.13);
   float rad=pow(pow(r/aperture,1.5)+sink*sink,2./3.);
   if(rad>1.4)continue;
   float spin=(.021*(t-10.)+.097*gather+.39*fall)/(.129+r/aperture);
   vec2 ray=turn(-spin+k*2.42+.24)*(d/max(.001,r))*rad;
   vec2 q=ray*vec2(.83+.12*k,1.11+k*.071);
   float wind=cloud(q*5.4+k+.033*t);
   q+=.27*(wind-.5)*vec2(.55,1.);
   vec2 eddies=vec2(cloud(8.*q+.05*t),cloud(9.2*q.yx-.065*t));
   
   float ridge=cloud(q*16.+eddies*1.84+3.*k);
   float thin=cloud(q*54.+ridge*4.+vec2(t*.14,-t*.047));
   float fiber=bell((ridge-.5)*21.);
   float erosion=.17+.54*ss(.32,.75,ridge)+.47*thin+.12*fiber;
   q+=.035*(eddies-.5);
   vec3 ion=plate(gas,q);
   vec3 filament=plate(cirrus,q*vec2(.87,1.82));
   vec3 c=(pow(ion,vec3(1.42))*1.28+filament*.14)*erosion;
   if(i==1)c=c.bgr;
   fog+=c*(.51+.67*wind)*(.96-.28*k);
 }
 return beacon+fog*ss(6.65,11.6,t)*(1.-ss(18.25,21.79,t))*(.37+.52*push+focus*.24)*(1.-.48*ss(18.56,19.55,t));
}
void main(){
 vec2 p=(2.*gl_FragCoord.xy-res)/res.y;
 float r=length(p), cone=critical(), radius=tan(cone)/focal;
 float capture=ss(radius-1./res.y,radius+1./res.y,r);
 vec3 c=vec3(.005,.01,.021);
 if(intro<12.){
   vec2 high=turn(-.44)*(p*.75+vec2(.39,.12-.052*pose.y));
   c+=plate(gas,high)*vec3(.076,.107,.177)*pose.z*(1.-ss(6.,11.9,intro));
   c+=plate(cirrus,turn(.22)*p*vec2(.6,1.9)+vec2(-.4,.2-.16*pose.y))*vec3(.064,.093,.17)*pose.z;
 }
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
 if(intro<21.8){
   c+=formation(p)*mix(1.,capture,ss(19.18,19.54,intro));
   if(intro>19.12&&intro<19.55)c+=pointSource(p,.31,vec3(1.,.68,.42),.18)*ss(19.12,19.36,intro)*(1.-ss(19.38,19.55,intro));
 }
 c*=exposure;
 c=c/(.91+.50*c);
 c+=vec3((hash(gl_FragCoord.xy)-.5)/255.);
 outColor=vec4(max(c,vec3(0)),1.);
}`;

const starsVert=common+`
layout(location=0)in vec4 source;
uniform int pass;
out vec3 lightColor;
out vec3 point;
out vec2 motion;
void main(){
 gl_Position=vec4(2.,2.,2.,1.);
 gl_PointSize=1.;
 float scale=res.y/1050.;
 float seed=hash(source.xy);
 float mag=source.z;
 float amp=1.,gain=1.;
 vec2 pos;
 motion=vec2(0);
 if(pass==3){
   // Each sample comes from a 3D Blender spline. Back and front edges
   // travel differently as the radius shrinks and angular speed increases.
   vec3 v=source.xyz;
   float r0=length(v);
   float start=ss(9.,13.,intro),gather=ss(12.75,19.5,intro);
   float inward=core.y*(.65+.14*sin(v.z*13.+v.x*4.));
   float r=pow(max(0.,pow(r0,1.5)-inward),.666667);
   if(r<.013)return;
   float turnRate=(.021*(intro-10.)+.097*gather+.39*core.y)/(.129+r);
   float scaleR=(.27+.64*core.x)*(1.-.21*gather-.39*core.z-.084*(1.-core.w));
   float scatter=noise(v.xy*6.+vec2(v.z*14.,intro*.06))-.5;
   float curl=noise(v.yz*24.+vec2(intro*.095,v.x*7.))-.5;
   v.xy=turn(turnRate+.32*scatter+.088*curl+.16*sin(v.z*10.+intro*.49+4.*r0))*v.xy;
   v.yz=turn(.12*sin(intro*.35))*v.yz;
   pos=v.xy*scaleR*r/(r0*(1.-v.z*.38));
   float rim=tan(critical())/focal;
   if(length(pos)<rim)return;
   float hot=abs(source.w);
   float falloff=ss(rim,rim+.098,length(pos));
   float gain=start*(1.-ss(19.7,21.8,intro))*(.31+hot)*hot*falloff;
   vec3 color=source.w<0.?vec3(1.,.61,.32):vec3(.49,.75,1.);
   lightColor=color*gain*exposure*(.043+.019*seed)*(.68+.58*scatter)*sqrt(scaleR);
   float psize=max(.82,scale*(1.03+1.18*seed));
   gl_PointSize=ceil(psize*5.);
   point=vec3(gl_PointSize,psize,0.);
   gl_Position=vec4(pos.x*res.y/res.x,pos.y,0.,1.);
   return;
 }else if(pass==2){
   // A translating camera cranes up and tilts through a nearby point field.
   vec3 world=vec3(source.xy,source.z);
   vec3 v=world-vec3(.0,pose.y,pose.y*.63);
   v.yz=turn(pose.x)*v.yz;
   if(v.z<.17)return;
   pos=v.xy/(v.z*focal);
   amp=pose.z*(.56+.23*seed)*ss(.23,1.3,v.z)*(1.-ss(18.,34.,v.z));
   gain=(.4+1.73/(.8+.17*v.z))*mix(.29,1.55,seed*seed);
   mag=6.8-gain;
   motion=vec2(pos.x*.1,.24+pos.y*.1)*min(1.,2./v.z);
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
 if(pass==2)size*=1.34;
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
in vec2 motion;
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
