// Compact first pass for network playback. The standalone file uses the
// unmodified source data directly. Both routes produce identical buffer layouts.
async function firstPass(){
 const response=await fetch('assets/first.bin');
 if(!response.ok)throw Error('Preview unavailable');
 const bytes=new DataView(await response.arrayBuffer());
 if(bytes.getUint32(0)!==0x41453031)throw Error('Unexpected preview format');
 let offset=4;
 const layer=()=>{
   const size=bytes.getUint32(offset,true);offset+=4;
   const value=new DataView(bytes.buffer,offset,size);offset+=size;
   return value;
 };
 const images=Array.from({length:4},async()=>{
   const url=URL.createObjectURL(new Blob([layer()],{type:'image/webp'}));
   const img=new Image();img.src=url;
   try{await img.decode();return img}finally{URL.revokeObjectURL(url)}
 });
 const catalog=layer(), count=catalog.byteLength/6;
 const table=new DataView(new ArrayBuffer(count*36+12));
 table.setUint32(4,count,true);
 for(let i=0;i<count;i++){
   const src=i*6, base=i*36+12;
   table.setFloat32(base+8,catalog.getUint16(src,true)/65535*360,true);
   table.setFloat32(base+12,catalog.getUint16(src+2,true)/65535*180-90,true);
   table.setFloat32(base+28,catalog.getUint8(src+4)/255*10-3,true);
   table.setFloat32(base+32,catalog.getUint8(src+5)/255*6-1,true);
 }
 const curves=layer(), strands=curves.byteLength/(29*8);
 const vertices=new Float32Array(strands*224*4);
 for(let i=0;i<strands;i++){
   for(let j=0;j<224;j++){
     const k=j>>3,t=(j%8)/(k===27?7:8);
     for(let c=0;c<4;c++){
       const base=(i*29+k)*8+c*2;
       vertices[(i*224+j)*4+c]=((1-t)*curves.getInt16(base,true)+t*curves.getInt16(base+8,true))/30000;
     }
   }
 }
 return [...await Promise.all(images),table.buffer,vertices.buffer];
}

async function createUniverse(canvas,refresh){
 const preview=globalThis.embedded||new URLSearchParams(location.search).has('check')?null:firstPass().catch(()=>null);
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
 if(!gl)throw Error('请启用浏览器的 WebGL 2 硬件加速。');
 const bindings=new Map();
 function build(vs,fs){
   const p=gl.createProgram();
   for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
     let shader=gl.createShader(type);
     gl.shaderSource(shader,src);gl.compileShader(shader);gl.attachShader(p,shader);
     if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
   }
   gl.linkProgram(p);
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
   const loc={};
   for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
     const {name}=gl.getActiveUniform(p,i);
     loc[name.replace('[0]','')]=gl.getUniformLocation(p,name);
   }
   bindings.set(p,loc);
   return p;
 }
 const sky=build(quad,spaceFrag), stars=build(starsVert,starsFrag), trails=build(meteorVert,meteorFrag);
 const volume=build(quad,volumeFrag), flight=build(flightVert,flightFrag);
 const files=['observed-milkyway.webp','nursery.png','remnant.png','cirrus.png','gaia-dr3.bin','streams.bin'];
 async function get(file){
   const link=globalThis.embedded?.[file]||'assets/'+file;
   if(file.endsWith('.bin')){
     const response=await fetch(link);
     if(!response.ok)throw Error('资源不可用 '+file);
     return response.arrayBuffer();
   }
   let image=new Image();image.src=link;
   await image.decode();
   return image;
 }
 const initial=await preview;
 const textures=initial||await Promise.all(files.map(get));
 gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
 const anis=gl.getExtension('EXT_texture_filter_anisotropic');
 function texture(id){
   gl.activeTexture(gl.TEXTURE0+id);
   gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,id===0?gl.REPEAT:gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 }
 const maps=[];
 function install(i,bitmap){
   gl.activeTexture(gl.TEXTURE0+i);
   gl.bindTexture(gl.TEXTURE_2D,maps[i]);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
   gl.generateMipmap(gl.TEXTURE_2D);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   if(anis&&i===0)gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
 }
 for(let i=0;i<4;i++){
   texture(i);maps.push(gl.getParameter(gl.TEXTURE_BINDING_2D));
   install(i,textures[i]);
 }
 const {map,W,H}=lightCone();
 texture(4);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,W,H,0,gl.RG,gl.FLOAT,map);
 for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.NEAREST);
 const target=gl.createFramebuffer();
 texture(5);
 const medium=gl.getParameter(gl.TEXTURE_BINDING_2D);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
 gl.bindFramebuffer(gl.FRAMEBUFFER,target);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,medium,0);
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 let side=0;
 for(const [p,loc] of bindings){
   gl.useProgram(p);
   for(const [i,k] of ['galaxy','gas','shell','cirrus','rays','medium'].entries())if(loc[k])gl.uniform1i(loc[k],i);
 }
 let random=113071;
 function rnd(){random=(Math.imul(1664525,random)+1013904223)>>>0;return random/4294967296}
 const rad=Math.PI/180, data=new DataView(textures[4]), count=data.getUint32(4,true);
 function directions(table){
   const result=[];
   for(let i=0;i<count;i++){
     const read=k=>table.getFloat32(12+36*i+k,true);
     result.push(-read(8)*rad,read(12)*rad,read(28),read(32));
   }
   return result;
 }
 let points=directions(data);
 // A sparse unresolved field fills the faint end beyond the selected catalogue.
 for(let i=0;i<85000;i++)points.push(6.283185*rnd(),Math.asin(rnd()*2-1),6.85+2*rnd(),rnd()*2);
 const far=points.length/4;
 const vao=gl.createVertexArray();
 gl.bindVertexArray(vao);
 const buffer=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 const streams=new Float32Array(textures[5]);
 const vertices=new Float32Array(points.length+streams.length);
 vertices.set(points);vertices.set(streams,points.length);
 gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
 gl.bindVertexArray(null);
 if(initial){
   // Download after presenting a real frame. A failed upgrade leaves the initial
   // scene functional, including all six event types and camera interactions.
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
     files.forEach(async(file,i)=>{
       try{
         const source=await get(file);
         if(i<4)install(i,source);
         else{
           const coords=i===4?new Float32Array(directions(new DataView(source))):new Float32Array(source);
           if(coords.length!==(i===4?count*4:streams.length))throw Error('Unexpected vertex count');
           gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
           gl.bufferSubData(gl.ARRAY_BUFFER,i===4?0:points.length*4,coords);
         }
         refresh();
       }catch(e){console.warn('保留预览精度',file,e)}
     });
   }));
 }
 const shower=Array.from({length:31},(_,i)=>({
   start:i===0?.22:i===1?1.25:i===2?8.87:2.55+(rnd()+rnd()+rnd())*1.68,
   dur:.37+.72*rnd(),x:2*rnd()-1,y:rnd()*1.8-.87,vel:1.1+1.4*rnd(),
   bright:.5+.83*rnd(),tone:rnd()
 }));
 let width=1,height=1;
 function use(p,values){
   const loc=bindings.get(p);
   gl.useProgram(p);
   gl.uniform2f(loc.res,width,height);
   for(const key in values){
     if(!loc[key])continue;
     if(['profile','nMemory','pass'].includes(key))gl.uniform1i(loc[key],values[key]);
     else if(typeof values[key]==='number')gl.uniform1f(loc[key],values[key]);
     else if(values[key].length)gl.uniform4fv(loc[key],values[key]);
   }
   return loc;
 }
 function render(s){
   const ratio=Math.min(2,devicePixelRatio)*s.quality;
   const fit=Math.min(ratio,3840/innerWidth,2560/innerHeight);
   width=Math.round(innerWidth*fit);height=Math.round(innerHeight*fit);
   if(canvas.width!==width||canvas.height!==height){
     canvas.width=width;canvas.height=height;
     gl.viewport(0,0,width,height);
   }
   const aspect=width/height;
   const state=optics(s.intro,s.orbit?Math.PI*2/s.orbit:0,Math.max(1,.815/aspect)/s.zoom);
   const dist=27.4-state.pose[0];
   const span=4.16/Math.sqrt(dist*dist-4.16**2);
   const current={...s,...state,span,yaw:s.yaw+state.orbit,
     nMemory:s.history.length,memory:s.history.flat(),event:[s.kind,s.phase,s.longitude,s.latitude]};
   gl.disable(gl.BLEND);
   gl.bindVertexArray(null);
   const hasGas=state.entranceBeacon[3]>0&&s.intro<22.88;
   if(hasGas){
     // The subpixel star, capture boundary and luminous knots are separate
     // full-size passes. Limit only the scattering buffer.
     const desired=Math.max(288,Math.min(448,Math.ceil(height*.54/32)*32));
     if(side!==desired){
       gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,medium);
       side=desired;
       gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,side,side,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
     }
     gl.bindFramebuffer(gl.FRAMEBUFFER,target);
     gl.viewport(0,0,side,side);
     use(volume,{...current,side});
     gl.drawArrays(gl.TRIANGLES,0,3);
     gl.bindFramebuffer(gl.FRAMEBUFFER,null);
     gl.viewport(0,0,width,height);
   }
   use(sky,current);gl.drawArrays(gl.TRIANGLES,0,3);
   gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
   if(state.fieldGain>0){
     use(flight,current);
     gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,14500);
   }
   gl.bindVertexArray(vao);
   const loc=use(stars,current);
   if(hasGas){
     gl.uniform1i(loc.pass,3);gl.drawArrays(gl.POINTS,far,streams.length/4);
   }
   if(state.light[2]>0){
     gl.uniform1i(loc.pass,0);gl.drawArrays(gl.POINTS,0,far);
     gl.uniform1i(loc.pass,1);gl.drawArrays(gl.POINTS,0,count);
   }
   gl.bindVertexArray(null);
   if(s.kind===1||s.kind===2){
     const loc=use(trails,current);
     function streak(x,y,dx,dy,age,life,brightness,warm){
        let u=age/life;
        if(u<0||u>1)return;
        const size=Math.min(.26,u*.76,(1.-u)*.65);
        gl.uniform4f(loc.line,x*aspect+(u-.5)*dx,y+(u-.5)*dy,-dx*size,-dy*size);
        const amp=Math.min(1,Math.sin(Math.PI*u)*1.68)*brightness;
        gl.uniform4f(loc.hue,warm?1.3:.64,warm?.94:.89,warm?.61:1.27,amp*s.exposure);
        gl.drawArrays(gl.TRIANGLES,0,6);
     }
     if(s.kind===1)streak(.38,.46,-Math.min(aspect*1.4,1.28),-.54,s.phase*2.7-.16,1.16,1.51,false);
     else for(const m of shower){
       const a=Math.atan2(m.y-1.22,m.x*aspect-1.);
       streak(m.x,m.y,Math.cos(a)*m.vel*.78,Math.sin(a)*m.vel*.78,s.phase*10.5-m.start,m.dur,m.bright,m.tone<.58);
     }
   }
 }
 return render;
}
