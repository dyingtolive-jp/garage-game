/* AUTO DREAM — REMASTER KIT
   Self-contained building blocks for the remastered outside world.
   Nothing in here touches the game: every function takes numbers in
   and hands THREE objects (or shader patches) back, and index.html
   decides where they go. Everything is drawn or generated here at
   boot, so the kit adds no downloads.

     K.U              shared uniforms (time, wetness, rain, sun ...)
     K.noise          one tiling noise texture, used by everything
     K.skyMaterial    sky dome: gradient, sun, moon, lit clouds, skyline
     K.patchGround    asphalt/concrete grain, wear, wetness, puddles
     K.patchFoliage   wind, soft alpha edges, light through leaves
     K.lightPools     lamp light lying on the street
     K.streaks        lamp and sign reflections on wet asphalt
     K.rain           streaked rain + splashes, all on the GPU
     K.Batch          many boxes in, one mesh per material out
     K.tree/pine/...  plants                                        */
(function(){
'use strict';
var THREE=window.THREE; if(!THREE) return;
var K=window.RemasterKit={version:1};

/* ---- shared uniforms: one object, referenced by every material ---- */
var U=K.U={
  uTime:{value:0}, uWet:{value:0}, uRain:{value:0}, uWind:{value:1}, uNight:{value:0}, uDirect:{value:0},
  uSunDirW:{value:new THREE.Vector3(0,1,0)}, uSunTrans:{value:new THREE.Color(0,0,0)},
  uNoise:{value:null}, uGrain:{value:null}
};

/* ================= NOISE ================= */
function fbm(n,periods,amps,seed){
  var acc=new Float32Array(n*n), s=seed>>>0, o,x,y,i;
  function rnd(){ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }
  for(o=0;o<periods.length;o++){
    var p=periods[o], amp=amps[o], lat=new Float32Array(p*p);
    for(i=0;i<p*p;i++) lat[i]=rnd();
    var x0=new Int32Array(n), x1=new Int32Array(n), xf=new Float32Array(n);
    for(x=0;x<n;x++){ var fx=x*p/n, ix=Math.floor(fx), t=fx-ix; x0[x]=ix%p; x1[x]=(ix+1)%p; xf[x]=t*t*(3-2*t); }
    for(y=0;y<n;y++){
      var r0=x0[y]*p, r1=x1[y]*p, yf=xf[y], row=y*n;
      for(x=0;x<n;x++){
        var a=lat[r0+x0[x]], b=lat[r0+x1[x]], c=lat[r1+x0[x]], d=lat[r1+x1[x]], f=xf[x];
        var top=a+(b-a)*f, bot=c+(d-c)*f;
        acc[row+x]+=(top+(bot-top)*yf)*amp;
      }
    }
  }
  var mn=1e9,mx=-1e9;
  for(i=0;i<acc.length;i++){ if(acc[i]<mn) mn=acc[i]; if(acc[i]>mx) mx=acc[i]; }
  for(i=0;i<acc.length;i++) acc[i]=(acc[i]-mn)/(mx-mn);
  return acc;
}
function dataTex(data,n){
  var t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat,THREE.UnsignedByteType);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.LinearFilter;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.needsUpdate=true;
  return t;
}
function buildNoise(){
  var n=256, r=fbm(n,[4,8,16,32,64],[1,.55,.30,.17,.09],11), g=fbm(n,[12,24,48,96],[1,.55,.30,.17],29),
      b=fbm(n,[3,6,12,24],[1,.5,.22,.10],47), d=new Uint8Array(n*n*4), i;
  for(i=0;i<n*n;i++){ d[i*4]=r[i]*255; d[i*4+1]=g[i]*255; d[i*4+2]=b[i]*255; d[i*4+3]=255; }
  return dataTex(d,n);
}
/* height field -> tangent-space normals (R=x, G=z on the ground) */
function normalsFrom(h,n,k){
  var d=new Uint8Array(n*n*4), x,y;
  for(y=0;y<n;y++) for(x=0;x<n;x++){
    var l=h[y*n+(x+n-1)%n], r=h[y*n+(x+1)%n], u=h[((y+n-1)%n)*n+x], v=h[((y+1)%n)*n+x];
    var nx=(l-r)*k, ny=(u-v)*k, len=Math.sqrt(nx*nx+ny*ny+1), o=(y*n+x)*4;
    d[o]=(nx/len*0.5+0.5)*255; d[o+1]=(ny/len*0.5+0.5)*255; d[o+2]=(1/len*0.5+0.5)*255; d[o+3]=255;
  }
  return dataTex(d,n);
}
function buildGrain(){
  /* road aggregate: speckle, blurred once so it isn't pure static */
  var n=256, a=new Float32Array(n*n), b=new Float32Array(n*n), s=7, i,x,y;
  for(i=0;i<n*n;i++){ s=(Math.imul(s,1664525)+1013904223)>>>0; a[i]=s/4294967296; }
  for(y=0;y<n;y++) for(x=0;x<n;x++)
    b[y*n+x]=(a[y*n+x]*2+a[y*n+(x+1)%n]+a[y*n+(x+n-1)%n]+a[((y+1)%n)*n+x]+a[((y+n-1)%n)*n+x])/6;
  return normalsFrom(b,n,1.9);
}
K.noise=U.uNoise.value=buildNoise();
K.grain=U.uGrain.value=buildGrain();

/* a normal map from a picture's own light and dark */
K.reliefFrom=function(img,n,k){
  var c=canvas(n,n), g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(img,0,0,n,n);
  var id=g.getImageData(0,0,n,n), d=id.data, h=new Float32Array(n*n), i,x,y;
  for(i=0;i<n*n;i++) h[i]=(d[i*4]*0.3+d[i*4+1]*0.59+d[i*4+2]*0.11)/255;
  for(y=0;y<n;y++) for(x=0;x<n;x++){
    var nx=(h[y*n+(x+n-1)%n]-h[y*n+(x+1)%n])*k, ny=(h[((y+1)%n)*n+x]-h[((y+n-1)%n)*n+x])*k, l=Math.sqrt(nx*nx+ny*ny+1), o=(y*n+x)*4;
    d[o]=(nx/l*0.5+0.5)*255; d[o+1]=(ny/l*0.5+0.5)*255; d[o+2]=(1/l*0.5+0.5)*255; d[o+3]=255;
  }
  g.putImageData(id,0,0); return new THREE.CanvasTexture(c);
};
function canvas(w,h){ var c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
function rng(seed){ var s=seed>>>0; return function(){ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }; }

/* ---- smoke: a lumpy puff, lighter on top, instead of a flat round dot.
   lite / dark are 'r,g,b' strings ---- */
K.paintPuff=function(g,n,lite,dark,alpha,seed){
  var r=rng(seed||7), A=lite.split(',').map(Number), B=dark.split(',').map(Number), i;
  for(i=0;i<22;i++){
    var a=r()*6.283, d=Math.sqrt(r())*n*0.25, x=n/2+Math.cos(a)*d, y=n/2+Math.sin(a)*d, R=n*(0.12+r()*0.13);
    var t=Math.max(0,Math.min(1,(y/n-0.27)/0.46));
    var c=A.map(function(v,j){ return Math.round(v+(B[j]-v)*t); }).join(',');
    var gr=g.createRadialGradient(x,y,0,x,y,R);
    gr.addColorStop(0,'rgba('+c+','+alpha+')'); gr.addColorStop(1,'rgba('+c+',0)');
    g.fillStyle=gr; g.fillRect(0,0,n,n);
  }
  g.globalCompositeOperation='destination-in';
  var m=g.createRadialGradient(n/2,n/2,n*0.15,n/2,n/2,n*0.49);
  m.addColorStop(0,'rgba(0,0,0,1)'); m.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=m; g.fillRect(0,0,n,n);
  g.globalCompositeOperation='source-over';
};
/* smoke right against the lens fades out instead of filling the screen */
K.nearFade=function(p,cam,a,b){
  var dx=p.x-cam.x, dy=p.y-cam.y, dz=p.z-cam.z, d=Math.sqrt(dx*dx+dy*dy+dz*dz);
  return Math.max(0,Math.min(1,(d-a)/(b-a)));
};
K.canvas=canvas; K.rng=rng;

/* ================= THE SKYLINE =================
   A strip of far city wrapped round the horizon inside the sky
   shader, so the borough never ends at a bare edge. Channels:
   R = hazy far towers, G = nearer towers, B = lit windows. */
function buildSkyline(){
  var W=2048,H=128,c=canvas(W,H),g=c.getContext('2d'),r=rng(9021),x;
  g.fillStyle='#000'; g.fillRect(0,0,W,H); g.globalCompositeOperation='lighter';
  function layer(col,minH,maxH,minW,maxW,lit){
    x=-20;
    while(x<W){
      var w=minW+r()*(maxW-minW), tall=r()<0.16?1.5:1, h=(minH+Math.pow(r(),1.7)*(maxH-minH))*tall;
      h=Math.min(h,H-6);
      for(var k=-1;k<=1;k++){ // wrap at both ends
        var X=x+k*W; if(X>W||X+w<0) continue;
        g.fillStyle=col; g.fillRect(X,H-h,w,h);
        if(tall>1){ g.fillRect(X+w*0.3,H-h-6,w*0.4,6); g.fillRect(X+w*0.48,H-h-15,1.6,10); }
        else if(w>18&&(Math.round(w*7)%3===0)) g.fillRect(X+w*0.2,H-h-4,w*0.3,4);
      }
      if(lit){
        var seed=Math.floor(r()*1e6), rr;
        for(k=-1;k<=1;k++){ X=x+k*W; if(X>W||X+w<0) continue; rr=rng(seed);
          for(var wy=H-h+4;wy<H-3;wy+=4.2) for(var wx=X+2.5;wx<X+w-3;wx+=3.6)
            if(rr()<lit){ var v=120+Math.floor(rr()*135); g.fillStyle='rgb(0,0,'+v+')'; g.fillRect(wx,wy,1.7,1.9); }
        }
      }
      x+=w+(r()<0.22?r()*16:0);
    }
  }
  layer('rgb(255,0,0)',30,92,12,34,0.13);
  layer('rgb(0,255,0)',14,52,20,52,0.20);
  var t=new THREE.CanvasTexture(c);
  t.wrapS=THREE.RepeatWrapping; t.wrapT=THREE.ClampToEdgeWrapping;
  t.minFilter=t.magFilter=THREE.LinearFilter; t.generateMipmaps=false;
  return t;
}
K.skyline=buildSkyline();

/* ================= SKY =================
   One opaque dome, drawn before anything else in the frame. The
   old dome turned transparent for the day fade, which moved it to
   the END of the frame — and since the ground layers deliberately
   don't write depth, the sky was being painted over every road and
   floor in the game. Day and weather live in the colours now, so
   it never needs to be see-through. */
var SKY_FRAG=[
  'varying vec3 vDir;',
  'uniform vec3 uZen,uHor,uGnd,uSunDir,uSunCol,uMoonDir,uCloudLit,uCloudSh,uCity,uHazeCol;',
  'uniform float uSun,uGlow,uMoon,uCover,uCloudA,uTime,uCityAmt,uHaze,uFlash,uNightSky,uSkyOn;',
  'uniform sampler2D uNoise,uSkyline;',
  'float cl(vec2 p){ return texture2D(uNoise,p).r*0.70+texture2D(uNoise,p*2.9+vec2(uTime*0.0016,0.31)).g*0.30; }',
  'void main(){',
  '  vec3 d=normalize(vDir);',
  '  float h=max(d.y,0.0);',
  '  vec3 col=mix(uHor,uZen,pow(h,0.46));',
  '  float sd=max(dot(d,uSunDir),0.0);',
  '  float az=max(dot(normalize(d.xz+vec2(1e-4)),normalize(uSunDir.xz+vec2(1e-4))),0.0);',
  '  float band=exp(-h*5.2);',
  '  vec3 dusk=uSunCol*uGlow*band*(0.16+0.84*az*az*az);',
  '  col+=dusk;',
  '  col+=uCity*uCityAmt*exp(-h*6.5);',
  '  col+=uSunCol*uSun*(pow(sd,6.0)*0.10+pow(sd,90.0)*0.45+smoothstep(0.99930,0.99972,sd)*16.0);',
  /* moon: a lit ball, craters from the shared noise */
  '  float md=dot(d,uMoonDir);',
  '  vec3 mr=normalize(cross(uMoonDir,vec3(0.0,1.0,0.0))), mu=cross(mr,uMoonDir);',
  '  vec2 mp=vec2(dot(d,mr),dot(d,mu))/0.030; float m2=dot(mp,mp);',
  '  float moon=0.0; vec3 moonC=vec3(0.0);',
  '  if(md>0.0&&m2<1.0){',
  '    vec3 mn=vec3(mp,sqrt(1.0-m2)); float ml=clamp(dot(mn,normalize(vec3(-0.62,0.34,0.70)))*1.5+0.06,0.0,1.0);',
  '    float cr=texture2D(uNoise,mp*0.21+0.37).r*0.7+texture2D(uNoise,mp*0.55+0.11).g*0.3;',
  '    moon=smoothstep(1.0,0.90,m2); moonC=vec3(1.0,0.965,0.88)*(0.55+0.75*smoothstep(0.30,0.72,cr))*ml*1.45;',
  '  }',
  '  col=mix(col,moonC+col*0.25,moon*uMoon);',
  '  col+=vec3(0.62,0.72,0.95)*uMoon*(pow(max(md,0.0),900.0)*0.20+pow(max(md,0.0),60.0)*0.030);',
  /* clouds: a flat layer seen in perspective, lit from the sun (or moon) side */
  '  if(uCloudA>0.01&&d.y>0.0){',
  '    vec2 uv=d.xz/(d.y+0.17)*0.115+uTime*vec2(0.0021,0.0009);',
  '    float n=cl(uv), lo=mix(0.70,0.26,uCover), dens=smoothstep(lo,lo+mix(0.17,0.30,uCover),n);',
  '    vec2 ld=normalize(uSunDir.xz+vec2(1e-3))*0.016;',
  '    float lit=clamp((n-cl(uv+ld))*4.2+0.46,0.0,1.0);',
  '    vec3 cc=mix(uCloudSh,uCloudLit,lit*(1.0-0.35*dens));',
  '    cc+=uSunCol*uGlow*(0.30+0.70*az*az)*(0.18+0.82*lit)*exp(-h*2.3)*0.95;',
  '    cc+=vec3(0.75,0.84,1.0)*(uFlash*(0.35+0.65*lit)+uMoon*pow(max(md,0.0),12.0)*0.16*(1.0-dens*0.5));',
  '    dens*=smoothstep(0.015,0.15,d.y);',
  '    col=mix(col,cc,dens*uCloudA);',
  '  }',
  '  col+=vec3(0.45,0.52,0.70)*uFlash*0.35*(1.0-h*0.5);',
  /* the far city on the horizon */
  '  if(uSkyOn>0.5&&d.y>-0.02&&d.y<0.150){',
  '    float ang=atan(d.z,d.x)/6.2831853+0.5;',
  '    vec3 sk=texture2D(uSkyline,vec2(ang*2.0,clamp((d.y+0.004)/0.150,0.004,0.996))).rgb;',
  '    vec3 near=mix(col*0.42+uHor*0.10,uHor*0.62,1.0-uNightSky), far=mix(col*0.66+uHor*0.10,uHor*0.84,1.0-uNightSky);',
  '    col=mix(col,far,sk.r); col=mix(col,near,sk.g);',
  '    float tw=0.82+0.18*sin(uTime*1.7+ang*900.0);',
  '    col+=mix(vec3(1.0,0.62,0.26),vec3(0.70,0.82,1.0),step(0.80,fract(ang*173.0)))*sk.b*uNightSky*0.62*tw*max(sk.r,sk.g);',
  '  }',
  '  col=mix(col,uHazeCol,uHaze*exp(-h*2.4));',
  '  if(d.y<0.0) col=mix(col,uGnd,smoothstep(0.0,0.10,-d.y));',
  '  gl_FragColor=vec4(col,1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');
K.skyUniforms=function(){
  function C(h){ return {value:new THREE.Color(h)}; }
  return {
    uZen:C(0x0a1024),uHor:C(0x1c2746),uGnd:C(0x0b0c0e),uSunDir:{value:new THREE.Vector3(-0.9,0.1,-0.4).normalize()},
    uSunCol:C(0xff9a4d),uMoonDir:{value:new THREE.Vector3(-48,52,63).normalize()},
    uCloudLit:C(0x555f78),uCloudSh:C(0x151a28),uCity:C(0xff9a4a),uHazeCol:C(0x9aa5ae),
    uSun:{value:0},uGlow:{value:0},uMoon:{value:1},uCover:{value:0.5},uCloudA:{value:1},uTime:U.uTime,
    uCityAmt:{value:0.1},uHaze:{value:0},uFlash:{value:0},uNightSky:{value:1},uSkyOn:{value:1},
    uNoise:U.uNoise,uSkyline:{value:K.skyline}
  };
};
K.skyMaterial=function(uniforms,forEnv){
  var u=uniforms;
  if(forEnv){ // the copy that lights the world: same colours, no fine detail
    u={}; for(var k in uniforms) u[k]=uniforms[k]; u.uSkyOn={value:0};
  }
  return new THREE.ShaderMaterial({
    uniforms:u, side:THREE.BackSide, depthWrite:false, depthTest:false, fog:false, toneMapped:!forEnv,
    vertexShader:'varying vec3 vDir;\nvoid main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:forEnv?SKY_FRAG.replace('#include <tonemapping_fragment>','').replace('#include <colorspace_fragment>',''):SKY_FRAG
  });
};

/* ================= GROUND =================
   Laid over any flat ground material: world-space wear so the tile
   repeat disappears, a grain normal, and real wetness — a dark film
   first, then standing water in the low spots, with rain rings. */
var WP_VERT_HEAD='varying vec3 vWP;\n';
var WP_VERT='#include <project_vertex>\n  vec4 wpk=vec4(transformed,1.0);\n  #ifdef USE_INSTANCING\n  wpk=instanceMatrix*wpk;\n  #endif\n  vWP=(modelMatrix*wpk).xyz;';
K.patchGround=function(mat,o){
  o=o||{};
  var puddle=o.puddle===undefined?1:o.puddle, grain=o.grain===undefined?0.55:o.grain,
      wear=o.wear===undefined?1:o.wear, film=o.film===undefined?1:o.film, clip=o.clip||null;
  mat.onBeforeCompile=function(sh){
    sh.uniforms.uNoise=U.uNoise; sh.uniforms.uGrain=U.uGrain; sh.uniforms.uWet=U.uWet;
    sh.uniforms.uRain=U.uRain; sh.uniforms.uTime=U.uTime;
    sh.vertexShader=WP_VERT_HEAD+sh.vertexShader.replace('#include <project_vertex>',WP_VERT);
    sh.fragmentShader=[
      'varying vec3 vWP; uniform sampler2D uNoise,uGrain; uniform float uWet,uRain,uTime;',
      'float gPud=0.0,gFilm=0.0;',
      'vec2 gRing(vec2 p,float t){ vec2 c=floor(p),f=fract(p)-0.5; float h=fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453);',
      '  float ph=fract(t+h); vec2 q=f-(vec2(h,fract(h*17.31))-0.5)*0.5; float r=length(q);',
      '  return q/max(r,0.001)*sin((r-ph*0.46)*58.0)*exp(-abs(r-ph*0.46)*24.0)*(1.0-ph); }',
      sh.fragmentShader
    ].join('\n')
    .replace('#include <map_fragment>',[
      '#include <map_fragment>',
      clip?'  if('+clip+') discard;':'',
      '  float gBig=texture2D(uNoise,vWP.xz*0.0117).r, gMid=texture2D(uNoise,vWP.xz*0.063+0.37).g;',
      '  diffuseColor.rgb*=mix(1.0,mix(0.70,1.26,gBig)*mix(0.88,1.12,gMid),'+wear.toFixed(3)+');',
      '  gPud=smoothstep(0.53,0.63,texture2D(uNoise,vWP.xz*0.041+0.13).b*0.72+gMid*0.28)*uWet*'+puddle.toFixed(3)+';',
      '  gFilm=uWet*(0.55+0.45*gBig)*'+film.toFixed(3)+';',
      '  diffuseColor.rgb*=mix(1.0,0.46,max(gFilm*0.80,gPud));'
    ].join('\n'))
    .replace('#include <roughnessmap_fragment>',[
      '#include <roughnessmap_fragment>',
      '  roughnessFactor=mix(roughnessFactor,0.36,gFilm*0.80);',
      '  roughnessFactor=mix(roughnessFactor,0.060,gPud);'
    ].join('\n'))
    .replace('#include <normal_fragment_maps>',[
      '#include <normal_fragment_maps>',
      '  { float gd=length(vViewPosition); float gk=(1.0-gPud*0.96)*(1.0-gFilm*0.45)*'+grain.toFixed(3)+'*smoothstep(46.0,6.0,gd);',
      '    vec2 gn=(texture2D(uGrain,vWP.xz*0.62).xy-0.5)*2.0*gk;',
      '    if(uRain>0.02&&gd<26.0){ vec2 rr=gRing(vWP.xz*2.1,uTime*1.05)+gRing(vWP.xz*3.3+7.7,uTime*1.37); gn+=rr*0.16*min(uRain*1.6,1.0)*max(gPud,gFilm*0.35)*smoothstep(26.0,8.0,gd); }',
      '    normal=normalize(normal+(viewMatrix*vec4(gn.x,0.0,gn.y,0.0)).xyz); }'
    ].join('\n'));
  };
  mat.customProgramCacheKey=function(){ return 'rk-ground|'+[puddle,grain,wear,film,clip||''].join('|'); };
  mat.needsUpdate=true;
  return mat;
};

/* ================= LIGHT ON THE STREET =================
   Lamp light multiplies what is already there (dst*src+dst), so the
   asphalt's own texture shows up under the lamp. The old pools were
   flat discs of colour laid on top. */
var POOL_VERT=[
  'attribute vec3 iCol; attribute float iAmt; varying vec2 vUv; varying vec3 vC;',
  'void main(){ vUv=uv*2.0-1.0; vC=iCol*iAmt;',
  '  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }'].join('\n');
function poolBlend(m){
  m.transparent=true; m.depthWrite=false; m.fog=false; m.toneMapped=false;
  m.blending=THREE.CustomBlending; m.blendEquation=THREE.AddEquation;
  m.blendSrc=THREE.DstColorFactor; m.blendDst=THREE.OneFactor;
  m.blendSrcAlpha=THREE.ZeroFactor; m.blendDstAlpha=THREE.OneFactor;
  return m;
}
K.lightPools=function(n,shape){
  var geo=new THREE.PlaneGeometry(1,1); geo.rotateX(-Math.PI/2);
  var im=new THREE.InstancedMesh(geo,null,n);
  var col=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3), amt=new THREE.InstancedBufferAttribute(new Float32Array(n),1);
  geo.setAttribute('iCol',col); geo.setAttribute('iAmt',amt);
  im.material=poolBlend(new THREE.ShaderMaterial({
    uniforms:{uAmt:{value:1},uDirect:U.uDirect}, vertexShader:POOL_VERT,
    fragmentShader:shape==='beam'?[
      'varying vec2 vUv; varying vec3 vC; uniform float uAmt,uDirect;',
      /* two overlapping headlight lobes thrown forward (+z) */
      'float lobe(vec2 p,float x){ float w=0.16+0.40*p.y; float q=(p.x-x*(0.55+0.5*p.y))/w; return exp(-q*q*1.7); }',
      'void main(){ vec2 p=vec2(vUv.x,0.5-vUv.y*0.5); if(p.y<0.0) discard;',
      '  float a=(lobe(p,-0.24)+lobe(p,0.24))*smoothstep(0.0,0.10,p.y)*pow(max(1.0-p.y,0.0),1.5);',
      '  vec3 L=vC*a*uAmt; gl_FragColor=vec4(mix(L,pow(1.0+L,vec3(0.36))-1.0,uDirect),1.0); }'].join('\n'):[
      'varying vec2 vUv; varying vec3 vC; uniform float uAmt,uDirect;',
      'void main(){ float r=length(vUv); if(r>1.0) discard; float a=1.0-r; a=a*a*(1.0+1.2*r);',
      '  vec3 L=vC*a*uAmt; gl_FragColor=vec4(mix(L,pow(1.0+L,vec3(0.36))-1.0,uDirect),1.0); }'].join('\n')
  }));
  im.frustumCulled=false; im.renderOrder=3; im.count=0;
  im.userData.zone='global';
  var M=new THREE.Matrix4(),Q=new THREE.Quaternion(),P=new THREE.Vector3(),S=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0),C=new THREE.Color();
  return {mesh:im,uniforms:im.material.uniforms,
    set:function(i,x,y,z,ry,w,l,hex,a){
      P.set(x,y,z); Q.setFromAxisAngle(UP,ry||0); S.set(w,1,l); M.compose(P,Q,S); im.setMatrixAt(i,M);
      C.setHex(hex); col.setXYZ(i,C.r,C.g,C.b); amt.setX(i,a);
    },
    amt:function(i,a){ amt.setX(i,a); },
    commit:function(count){ im.count=count; im.instanceMatrix.needsUpdate=true; col.needsUpdate=true; amt.needsUpdate=true; }};
};

/* ---- reflections of lights on wet asphalt ----
   Every light has a mirror image as far below the street as it is
   above it. A rough wet road smears that image into a tall streak,
   so each one is a stretched card standing under the ground, seen
   "through" it. Whatever stands in front hides it, like the real
   thing, and one draw call covers every lamp in the city. */
var PAVED=[
  'float paved(vec2 p){ if(p.x>71.0) return 1.0;',
  '  float a=min(min(abs(p.x+30.0),abs(p.x)),abs(p.x-30.0)); a=mix(9.0,a,step(9.5,p.y)*step(p.y,191.0));',
  '  float b=min(min(min(abs(p.y-22.0),abs(p.y-52.0)),min(abs(p.y-82.0),abs(p.y-112.0))),min(abs(p.y-142.0),abs(p.y-172.0)));',
  '  float m=smoothstep(5.55,5.15,min(a,b)); return max(m,step(abs(p.x),14.0)*step(p.y,22.0)*step(9.9,p.y)); }'].join('\n');
K.streaks=function(n){
  var geo=new THREE.PlaneGeometry(1,1), im=new THREE.InstancedMesh(geo,null,n);
  var pos=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3), col=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3),
      siz=new THREE.InstancedBufferAttribute(new Float32Array(n*2),2);
  geo.setAttribute('iPos',pos); geo.setAttribute('iCol',col); geo.setAttribute('iSize',siz);
  im.material=new THREE.ShaderMaterial({
    uniforms:{uNoise:U.uNoise,uWet:U.uWet,uTime:U.uTime,uAmt:{value:1},uDirect:U.uDirect},
    vertexShader:[
      'attribute vec3 iPos,iCol; attribute vec2 iSize; varying vec2 vUv; varying vec3 vC,vW;',
      'void main(){ vUv=uv*2.0-1.0; vC=iCol;',
      '  vec3 c=vec3(iPos.x,-iPos.y,iPos.z); vec3 to=cameraPosition-c; float dist=length(to.xz);',
      '  vec3 r=normalize(vec3(to.z,0.0,-to.x)+vec3(1e-5));',
      '  float w=iSize.x*(1.0+dist*0.014);',
      '  float len=iPos.y*1.9+iSize.y; float y=c.y+position.y*2.0*len; y=min(y,-0.02);',
      '  vec3 p=vec3(c.x,y,c.z)+r*position.x*2.0*w; vUv.y=(y-c.y)/len; vW=p;',
      '  vC*=smoothstep(150.0,60.0,dist);',
      '  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }'].join('\n'),
    fragmentShader:[
      'varying vec2 vUv; varying vec3 vC,vW; uniform sampler2D uNoise; uniform float uWet,uTime,uAmt,uDirect;',PAVED,
      'void main(){',
      '  vec3 v=vW-cameraPosition; float t=cameraPosition.y/max(cameraPosition.y-vW.y,0.001); vec3 g=cameraPosition+v*t;',
      '  float gd=length(g-cameraPosition), c=cameraPosition.y/gd;',
      '  float fr=0.10+0.90*pow(max(1.0-c,0.0),3.0); /* a streak right under the camera: rounding can push c past 1, and one bad pixel would white out the whole bloom chain */',
      '  float n=texture2D(uNoise,g.xz*0.041+0.13).b*0.72+texture2D(uNoise,g.xz*0.063+0.37).g*0.28;',
      '  float br=texture2D(uNoise,vec2(g.x*0.23,g.z*0.23)).g;',
      '  float film=mix(0.10,1.0,uWet)*(0.45+0.80*smoothstep(0.44,0.62,n))*(0.62+0.62*br);',
      '  float x=vUv.x*(1.0+0.22*(br-0.5)); float a=exp(-x*x*7.0)*exp(-vUv.y*vUv.y*2.1)*smoothstep(1.0,0.80,abs(vUv.x));',
      '  gl_FragColor=vec4(vC*a*fr*film*uAmt*paved(g.xz),1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '  gl_FragColor.rgb*=mix(1.0,0.50,uDirect);',
      '}'].join('\n'),
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, fog:false
  });
  im.frustumCulled=false; im.renderOrder=2; im.count=0; im.userData.zone='global';
  var C=new THREE.Color();
  return {mesh:im,uniforms:im.material.uniforms,capacity:n,
    set:function(i,x,y,z,hex,power,w,h){ pos.setXYZ(i,x,y,z); C.setHex(hex); col.setXYZ(i,C.r*power,C.g*power,C.b*power); siz.setXY(i,w,h||0); },
    commit:function(count){ im.count=count; pos.needsUpdate=col.needsUpdate=siz.needsUpdate=true; }};
};
/* job / race marker: a thin lit ring on the tarmac with a slow sweep, and a
   shaft of light that fades out before it has a top. Two draws. */
K.marker=function(hex){
  var g=new THREE.Group(), u={uC:{value:new THREE.Color(hex)},uTime:U.uTime,uDirect:U.uDirect};
  var tail='\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}';
  function m(vs,fs){ return new THREE.ShaderMaterial({uniforms:u,vertexShader:vs,fragmentShader:fs+tail,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false}); }
  var ring=new THREE.Mesh(new THREE.PlaneGeometry(9,9),m(
    'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    ['varying vec2 vP; uniform vec3 uC; uniform float uTime,uDirect;','void main(){',
     '  float d=length(vP), w=fwidth(d)*1.2, a=atan(vP.y,vP.x);',
     '  float line=smoothstep(0.085+w,0.085-w*0.5,abs(d-3.0));',
     '  float sweep=0.55+0.45*pow(0.5+0.5*sin(a*3.0-uTime*2.2),2.0);',
     '  float halo=exp(-abs(d-3.0)*3.2)*0.20, fill=smoothstep(3.0,0.6,d)*0.05+exp(-d*d*0.9)*0.16;',
     '  float tick=smoothstep(0.05+w,0.05-w*0.5,abs(d-3.42))*step(0.80,fract(a*3.8197+uTime*0.10));',
     '  gl_FragColor=vec4(uC*(line*sweep*2.4+tick*1.1+halo+fill)*smoothstep(4.5,3.9,d)*mix(1.0,0.72,uDirect),1.0);'].join('\n')));
  ring.rotation.x=-Math.PI/2; ring.position.y=0.075; ring.renderOrder=4; g.add(ring);
  var bg=new THREE.CylinderGeometry(1.15,1.0,11,20,1,true); bg.translate(0,5.5,0);
  var beam=new THREE.Mesh(bg,m(
    'varying float vH; varying vec3 vN,vV; void main(){ vH=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    ['varying float vH; varying vec3 vN,vV; uniform vec3 uC; uniform float uTime,uDirect;','void main(){',
     '  float e=abs(dot(normalize(vN),normalize(vV))); float up=pow(max(1.0-vH,0.0),2.1);',
     '  float rise=0.80+0.20*sin(vH*26.0-uTime*3.4);',
     '  gl_FragColor=vec4(uC*e*e*up*rise*0.34*mix(1.0,0.72,uDirect),1.0);'].join('\n')));
  beam.renderOrder=6; g.add(beam);
  g.userData.live=true; ring.userData.live=beam.userData.live=true;
  return {group:g,ring:ring,beam:beam,color:u.uC.value};
};
/* a sign you can read from both sides: a flat plane shows its text backwards from behind */
K.twoFace=function(w,h){
  var a=new THREE.PlaneGeometry(w,h), x=w/2, y=h/2, d=0.012, g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([-x,y,d, x,y,d, -x,-y,d, x,-y,d, x,y,-d, -x,y,-d, x,-y,-d, -x,-y,-d],3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1,0,0,1,0,0,-1,0,0,-1,0,0,-1,0,0,-1],3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute([0,1,1,1,0,0,1,0, 0,1,1,1,0,0,1,0],2));
  g.setIndex([0,2,1,2,3,1, 4,6,5,6,7,5]); g.userData.face=a; return g;
};
/* a beam of light: brightest at the lamp, gone before it has an edge.
   Goes on a ConeGeometry whose point is the lamp. */
K.beamMat=function(hex,k){
  return new THREE.ShaderMaterial({uniforms:{uC:{value:new THREE.Color(hex).multiplyScalar(k)},uDirect:U.uDirect,uNight:U.uNight},
    vertexShader:'varying float vH; varying vec3 vN,vV; void main(){ vH=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader:'varying float vH; varying vec3 vN,vV; uniform vec3 uC; uniform float uDirect,uNight; void main(){ float e=abs(dot(normalize(vN),normalize(vV))); gl_FragColor=vec4(uC*e*e*vH*vH*mix(1.0,0.72,uDirect)*mix(0.10,1.0,uNight),1.0);\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}',
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false});
};
/* steel bar between two points in the XY plane, at depth z */
function bar(x1,y1,x2,y2,z,t,d){ var l=Math.hypot(x2-x1,y2-y1), g=new THREE.BoxGeometry(l,t,d||t); g.rotateZ(Math.atan2(y2-y1,x2-x1)); g.translate((x1+x2)/2,(y1+y2)/2,z); return g; }
function hazardTex(){ var c=canvas(256,32), g=c.getContext('2d'), r=rng(9), i; g.fillStyle='#17181b'; g.fillRect(0,0,256,32); g.fillStyle='#f0a51e';
  for(i=-1;i<9;i++){ g.beginPath(); g.moveTo(i*32,32); g.lineTo(i*32+16,32); g.lineTo(i*32+48,0); g.lineTo(i*32+32,0); g.closePath(); g.fill(); }
  speck(g,r,256,32,260,0.10); return canTex(c); }
/* stunt ramp: open steel truss, tread-plate deck, striped lip, thin lit edges.
   Same length, height and width the physics uses. */
var rampBits=null;
K.ramp=function(L,H,W){
  if(!rampBits){
    var P=[], E=[], a=Math.atan2(H,L), n=5, i, y=function(x){ return x*H/L; }, st={c:0x343940,r:0.44,m:0.72}, dk={c:0x23262b,r:0.55,m:0.6};
    function p(g,s){ P.push({g:g,c:s.c,r:s.r,m:s.m,uv:1}); }
    [-1,1].forEach(function(q){ var z=q*(W/2-0.06);
      p(bar(0.1,0.06,L,0.06,z,0.11,0.11),st); p(bar(0.05,0.0,L,H-0.06,z,0.13,0.11),st);
      for(i=1;i<=n;i++){ var x=L*i/n-0.05; p(bar(x,0.06,x,y(x)-0.05,z,0.085),st); if(i>1) p(bar(L*(i-1)/n,0.09,x,y(x)-0.08,z,0.06),dk); }
      E.push({g:bar(0.12,0.055,L-0.03,H-0.005,q*(W/2+0.004),0.03,0.02)}); });
    for(i=1;i<=n;i++){ var bx=L*i/n-0.05, g=new THREE.BoxGeometry(0.08,0.08,W-0.2); g.translate(bx,y(bx)-0.09,0); p(g,dk); g=new THREE.BoxGeometry(0.07,0.07,W-0.2); g.translate(bx,0.05,0); p(g,dk); }
    /* back end: two crosses and a rail */
    [[-W/2+0.1,-0.05],[0.05,W/2-0.1]].forEach(function(s){ var w=s[1]-s[0];
      [1,-1].forEach(function(f){ var b=bar(-w/2,-f*(H-0.5)/2,w/2,f*(H-0.5)/2,0,0.055); b.rotateY(Math.PI/2); b.translate(L-0.05,(H-0.5)/2+0.08,(s[0]+s[1])/2); p(b,dk); }); });
    var under=new THREE.BoxGeometry(Math.hypot(L,H)-0.06,0.03,W-0.14); under.rotateZ(a); under.translate(L/2,H/2-0.035,0); p(under,{c:0x1b1d20,r:0.85,m:0.1});
    var led=new THREE.BoxGeometry(0.02,0.03,W-0.05); led.translate(L+0.052,H-0.335,0); E.push({g:led});
    var lip=new THREE.BoxGeometry(0.06,0.30,W), uv=lip.attributes.uv; for(i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)*2.4); lip.translate(L+0.02,H-0.165,0);
    /* tread plate with painted arrows, scuffed by a few hundred landings */
    var c=canvas(512,512), t=c.getContext('2d'), r=rng(31), v, u; t.fillStyle='#2b2e33'; t.fillRect(0,0,512,512);
    t.fillStyle='#ffb03a'; for(v=0;v<4;v++){ var o=v*128; t.beginPath(); t.moveTo(56,o+88); t.lineTo(256,o+16); t.lineTo(456,o+88); t.lineTo(456,o+122); t.lineTo(256,o+50); t.lineTo(56,o+122); t.closePath(); t.fill(); }
    t.fillStyle='rgba(10,11,13,0.55)'; [116,364].forEach(function(x){ for(v=0;v<26;v++) t.fillRect(x+r()*18,r()*512,5+r()*22,30+r()*160); });
    for(v=0;v<32;v++) for(u=0;u<32;u++){ t.save(); t.translate(u*16+8,v*16+8); t.rotate((u+v)%2?0.78:-0.78); t.fillStyle='rgba(255,255,255,0.13)'; t.fillRect(-5,-1.6,10,1.4); t.fillStyle='rgba(0,0,0,0.30)'; t.fillRect(-5,0,10,1.4); t.restore(); }
    speck(t,r,512,512,2600,0.10); var dt=canTex(c); dt.wrapS=dt.wrapT=THREE.RepeatWrapping;
    var deck=new THREE.BoxGeometry(Math.hypot(L,H),0.06,W), du=deck.attributes.uv, dn=deck.attributes.normal;
    for(i=0;i<du.count;i++) if(Math.abs(dn.getY(i))>0.5){ var X=du.getX(i); du.setXY(i,du.getY(i),X*1.6); }
    deck.rotateZ(a); deck.translate(L/2,H/2+0.03,0);
    rampBits={steel:fuse(P),led:fuse(E.map(function(q){ return {g:q.g,uv:1}; })),lip:lip,deck:deck,
      deckM:new THREE.MeshStandardMaterial({map:dt,roughness:0.62,metalness:0.25}),lipM:new THREE.MeshStandardMaterial({map:hazardTex(),roughness:0.6}),
      ledM:new THREE.MeshStandardMaterial({color:0x2a1a05,emissive:0xffa030,emissiveIntensity:1.5,roughness:0.4})};
  }
  var B=rampBits, g2=new THREE.Group();
  [[B.steel,fusedMaterial(0.9),1],[B.deck,B.deckM,1],[B.lip,B.lipM,1],[B.led,B.ledM,0]].forEach(function(q){ var m=new THREE.Mesh(q[0],q[1]); m.castShadow=!!q[2]; m.receiveShadow=!!q[2]; g2.add(m); });
  return g2;
};
/* drift gate: a dark hoop on feet with one lit line inside it. The mesh is
   the light; the steel hangs off it, so swapping the light's colour is free. */
var hoopBits=null;
K.hoop=function(ledMat){
  if(!hoopBits){
    var ring=new THREE.TorusGeometry(4.30,0.115,10,56), P=[{g:ring,c:0x2b2f35,r:0.42,m:0.7,uv:1}];
    [-1,1].forEach(function(q){ P.push({g:bar(q*2.75,-3.32,q*1.7,-4.2,0,0.11),c:0x23262b,r:0.5,m:0.6,uv:1}); var f=new THREE.BoxGeometry(0.9,0.10,1.5); f.translate(q*1.75,-4.2,0); P.push({g:f,c:0x23262b,r:0.6,m:0.5,uv:1}); });
    var L1=new THREE.TorusGeometry(4.17,0.042,6,56); hoopBits={steel:fuse(P),led:L1};
  }
  var m=new THREE.Mesh(hoopBits.led,ledMat), s=new THREE.Mesh(hoopBits.steel,fusedMaterial(0.9)); s.castShadow=true; m.add(s); return m;
};
/* the hidden cash crate: planks, steel corners, two lit straps */
K.cashCrate=function(){
  var B=THREE.BoxGeometry, P=[], S=0.58, h=S/2, i;
  function add(w,hh,d,x,y,z,c,r,m){ var g=new B(w,hh,d); g.translate(x,y,z); P.push({g:g,c:c,r:r,m:m||0,uv:1}); }
  add(S-0.05,S-0.05,S-0.05,0,0,0,0x3d2a17,0.8);
  for(i=0;i<4;i++){ var y=-h+0.085+i*0.137, c=[0x8a6236,0x7c5730,0x93693b,0x805a33][i];
    add(S-0.09,0.125,S-0.012,0,y,0,c,0.72); add(S-0.012,0.125,S-0.09,0,y,0,c,0.72); }
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(q){
    add(0.07,S,0.07,q[0]*(h-0.032),0,q[1]*(h-0.032),0x2b2e33,0.42,0.75);
    add(S,0.05,0.07,0,q[0]*(h-0.022),q[1]*(h-0.032),0x2b2e33,0.42,0.75);
    add(0.07,0.05,S,q[1]*(h-0.032),q[0]*(h-0.022),0,0x2b2e33,0.42,0.75); });
  add(S-0.1,0.02,S-0.1,0,h-0.012,0,0x8a6236,0.72);
  var st=new B(0.05,S+0.012,S+0.012), s2=st.clone(); st.translate(-0.13,0,0); s2.translate(0.13,0,0);
  return {body:fuse(P),mat:fusedMaterial(0.9),straps:fuse([{g:st,uv:1},{g:s2,uv:1}])};
};
/* mirror of a lit sign: the same face, flipped under the street */
K.signMirror=function(src){
  var map=src.material.map; if(!map) return null;
  var m=new THREE.Mesh(src.geometry.userData.face||src.geometry,new THREE.ShaderMaterial({
    uniforms:{map:{value:map},uNoise:U.uNoise,uWet:U.uWet,uK:{value:0.55},uNight:U.uNight,uDirect:U.uDirect},
    vertexShader:'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); w.y=-w.y; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:[
      'varying vec2 vUv; varying vec3 vW; uniform sampler2D map,uNoise; uniform float uWet,uK,uNight,uDirect;',PAVED,
      'void main(){ vec3 v=vW-cameraPosition; float t=cameraPosition.y/max(cameraPosition.y-vW.y,0.001); vec3 g=cameraPosition+v*t;',
      '  float gd=length(g-cameraPosition), fr=0.06+0.94*pow(max(1.0-cameraPosition.y/gd,0.0),3.0);',
      '  vec2 j=(texture2D(uNoise,g.xz*0.31).rg-0.5)*vec2(0.035,0.16);',
      '  float n=texture2D(uNoise,g.xz*0.041+0.13).b*0.72+texture2D(uNoise,g.xz*0.063+0.37).g*0.28;',
      '  vec3 c=(textureLod(map,vUv+j,3.0).rgb*0.5+textureLod(map,vUv+j*1.7,4.0).rgb*0.5);',
      '  float e=smoothstep(0.0,0.10,vUv.x)*smoothstep(1.0,0.90,vUv.x)*smoothstep(0.0,0.16,vUv.y)*smoothstep(1.0,0.84,vUv.y);',
      '  gl_FragColor=vec4(c*c*2.2*fr*uWet*(0.35+0.90*smoothstep(0.44,0.62,n))*uK*e*(0.25+0.75*uNight)*paved(g.xz),1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '  gl_FragColor.rgb*=mix(1.0,0.55,uDirect);',
      '}'].join('\n'),
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false}));
  m.renderOrder=2; m.frustumCulled=false;
  return m;
};

/* ================= RAIN =================
   Streaks and splashes that live entirely in the vertex shader: no
   per-drop work on the CPU, and drops vanish under the roofs passed
   in, so it no longer rains inside the garage. */
K.rain=function(count,roofs){
  var pos=new Float32Array(count*6), seed=new Float32Array(count*8), i,r=rng(77);
  for(i=0;i<count;i++){
    var a=r(),b=r(),c=r(),s=0.75+r()*0.6;
    for(var e=0;e<2;e++){ pos[(i*2+e)*3+1]=e; seed.set([a,b,c,s],(i*2+e)*4); }
  }
  var roofGL=(roofs||[]).map(function(q){ return 'if(p.x>'+q[0].toFixed(2)+'&&p.x<'+q[1].toFixed(2)+'&&p.z>'+q[2].toFixed(2)+'&&p.z<'+q[3].toFixed(2)+'&&p.y<'+q[4].toFixed(2)+') k=0.0;'; }).join('\n');
  var geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3)); geo.setAttribute('aSeed',new THREE.BufferAttribute(seed,4));
  var uni={uTime:U.uTime,uRain:U.uRain,uCol:{value:new THREE.Color(0x9fb4cc)},uVel:{value:new THREE.Vector3()}};
  var lines=new THREE.LineSegments(geo,new THREE.ShaderMaterial({
    uniforms:uni, transparent:true, depthWrite:false, fog:false,
    vertexShader:[
      'attribute vec4 aSeed; uniform float uTime,uRain; uniform vec3 uVel; varying float vA;',
      'void main(){ vec3 B=vec3(34.0,17.0,34.0); float sp=17.0*aSeed.w;',
      '  vec3 fall=vec3(1.9,-sp,0.6);',
      '  vec3 q=vec3(aSeed.x,aSeed.y,aSeed.z)*B+fall*uTime;',
      '  vec3 o=cameraPosition-vec3(B.x*0.5,2.5,B.z*0.5); vec3 p=o+mod(q-o,B);',
      '  float k=step(fract(aSeed.x*91.7+aSeed.z*13.3),0.25+uRain*0.85);',
      '  '+roofGL,
      '  if(p.y<0.0) k=0.0;',
      '  p+=(fall-uVel)*position.y*0.028;',
      '  float d=length(p-cameraPosition); vA=k*smoothstep(0.6,2.5,d)*smoothstep(19.0,7.0,d)*(0.55+0.45*(1.0-position.y));',
      '  gl_Position=k>0.0?projectionMatrix*viewMatrix*vec4(p,1.0):vec4(2.0,2.0,2.0,1.0); }'].join('\n'),
    fragmentShader:'uniform vec3 uCol; uniform float uRain; varying float vA; void main(){ gl_FragColor=vec4(uCol,vA*(0.10+uRain*0.20));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
  }));
  lines.frustumCulled=false; lines.renderOrder=8; lines.userData.zone='global';
  /* splashes: little crowns that pop where a drop would have landed */
  var sn=Math.round(count*0.42), quad=new THREE.PlaneGeometry(1,1), sg=new THREE.InstancedBufferGeometry();
  sg.index=quad.index; sg.setAttribute('position',quad.attributes.position); sg.setAttribute('uv',quad.attributes.uv);
  var ss=new Float32Array(sn*3); for(i=0;i<sn*3;i++) ss[i]=r();
  sg.setAttribute('aS',new THREE.InstancedBufferAttribute(ss,3)); sg.instanceCount=sn;
  var spl=new THREE.Mesh(sg,new THREE.ShaderMaterial({
    uniforms:uni, transparent:true, depthWrite:false, fog:false,
    vertexShader:[
      'attribute vec3 aS; uniform float uTime,uRain; varying vec2 vUv; varying float vA,vP;',
      'void main(){ vUv=uv*2.0-1.0; float t=uTime*2.3+aS.z*7.0; float cyc=floor(t); vP=fract(t);',
      '  vec2 h=fract(vec2(aS.x+cyc*0.61803,aS.y+cyc*0.75487)); vec2 B=vec2(24.0);',
      '  vec2 o=cameraPosition.xz-B*0.5; vec2 xz=o+mod(h*B-o,B); vec3 p=vec3(xz.x,0.03,xz.y);',
      '  float k=step(fract(aS.x*37.1),0.15+uRain*0.9);',
      '  '+roofGL,
      '  float d=length(p-cameraPosition); vA=k*(1.0-vP)*smoothstep(13.0,5.0,d);',
      '  vec3 rt=normalize(cross(vec3(0.0,1.0,0.0),cameraPosition-p)+vec3(1e-5,0.0,0.0)); float s=0.05+0.10*vP;',
      '  p+=rt*position.x*2.0*s+vec3(0.0,1.0,0.0)*(position.y+0.5)*0.17*sin(min(vP*1.35,1.0)*3.1416);',
      '  gl_Position=k>0.0?projectionMatrix*viewMatrix*vec4(p,1.0):vec4(2.0,2.0,2.0,1.0); }'].join('\n'),
    fragmentShader:[
      'uniform vec3 uCol; uniform float uRain; varying vec2 vUv; varying float vA,vP;',
      /* three beads thrown up from the hit, plus a soft base */
      'float bead(vec2 p,vec2 c,float r){ return smoothstep(r,r*0.25,length(p-c)); }',
      'void main(){ float y=vUv.y*0.5+0.5; float up=0.25+0.6*vP;',
      '  float a=bead(vUv,vec2(0.0,up*2.0-1.0),0.24)+bead(vUv,vec2(-0.55*vP-0.12,up*1.3-1.0),0.19)+bead(vUv,vec2(0.55*vP+0.12,up*1.4-1.0),0.19)+smoothstep(0.30,0.0,y)*smoothstep(1.0,0.2,abs(vUv.x))*0.5;',
      '  if(a*vA<0.01) discard; gl_FragColor=vec4(uCol,min(a,1.0)*vA*(0.28+uRain*0.35));',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}'].join('\n')
  }));
  spl.frustumCulled=false; spl.renderOrder=8; spl.userData.zone='global';
  return {lines:lines,splashes:spl,uniforms:uni};
};

/* ================= GEOMETRY HELPERS ================= */
var V3=THREE.Vector3;
/* Batch: throw boxes, quads and whole geometries at it by material
   key; build() hands back ONE mesh per key. This is how a street of
   detailed houses costs a dozen draw calls instead of a thousand. */
function Batch(){ this.k={}; }
Batch.prototype._b=function(key){ return this.k[key]||(this.k[key]={p:[],n:[],u:[],c:[],i:[],v:0}); };
var _c=new THREE.Color(), _m=new THREE.Matrix4(), _q=new THREE.Quaternion(), _e=new THREE.Euler(), _nm=new THREE.Matrix3();
var FACES=[ // normal, u axis, v axis (unit cube)
  [[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]],[[1,0,0],[0,0,-1],[0,1,0]],
  [[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]]];
/* o: {ry,rx,rz, uv:metres per texture repeat (0 = 0..1 per face),
       skip:'b' bottom,'t' top,'k' back,'f' front,'l','r'} */
Batch.prototype.box=function(key,w,h,d,x,y,z,col,o){
  o=o||{}; var B=this._b(key), hs=[w/2,h/2,d/2], sk=o.skip||'';
  _c.setHex(col===undefined?0xffffff:col);
  var rot=o.ry||o.rx||o.rz; if(rot){ _e.set(o.rx||0,o.ry||0,o.rz||0,'YXZ'); _m.makeRotationFromEuler(_e); }
  var names='fkrltb';
  for(var f=0;f<6;f++){
    if(sk.indexOf(names[f])>=0) continue;
    var F=FACES[f], n=F[0], a=F[1], b=F[2];
    var ul=Math.abs(a[0])*w+Math.abs(a[1])*h+Math.abs(a[2])*d, vl=Math.abs(b[0])*w+Math.abs(b[1])*h+Math.abs(b[2])*d;
    var v0=B.v;
    for(var c=0;c<4;c++){
      var su=(c===1||c===2)?1:-1, sv=c>=2?1:-1;
      _v.set((n[0]+a[0]*su+b[0]*sv)*hs[0],(n[1]+a[1]*su+b[1]*sv)*hs[1],(n[2]+a[2]*su+b[2]*sv)*hs[2]);
      _n.set(n[0],n[1],n[2]); if(rot){ _v.applyMatrix4(_m); _n.applyMatrix4(_m); }
      B.p.push(_v.x+x,_v.y+y,_v.z+z); B.n.push(_n.x,_n.y,_n.z);
      if(o.uv){ var ox=o.uo||0; B.u.push((su*0.5+0.5)*ul/o.uv+ox,(sv*0.5+0.5)*vl/(o.uvy||o.uv)); }
      else B.u.push(su*0.5+0.5,sv*0.5+0.5);
      B.c.push(_c.r,_c.g,_c.b);
    }
    B.i.push(v0,v0+1,v0+2,v0,v0+2,v0+3); B.v+=4;
  }
  return this;
};
var _v=new V3(), _n=new V3();
/* a rectangle: centre, size, facing (ry), with a uv window [u0,v0,u1,v1] */
Batch.prototype.quad=function(key,w,h,x,y,z,ry,uv,col,rx){
  var B=this._b(key), v0=B.v, u=uv||[0,0,1,1]; _c.setHex(col===undefined?0xffffff:col);
  _e.set(rx||0,ry||0,0,'YXZ'); _m.makeRotationFromEuler(_e); _n.set(0,0,1).applyMatrix4(_m);
  [[-1,-1,u[0],u[1]],[1,-1,u[2],u[1]],[1,1,u[2],u[3]],[-1,1,u[0],u[3]]].forEach(function(q){
    _v.set(q[0]*w/2,q[1]*h/2,0).applyMatrix4(_m);
    B.p.push(_v.x+x,_v.y+y,_v.z+z); B.n.push(_n.x,_n.y,_n.z); B.u.push(q[2],q[3]); B.c.push(_c.r,_c.g,_c.b);
  });
  B.i.push(v0,v0+1,v0+2,v0,v0+2,v0+3); B.v+=4; return this;
};
/* four free corners, counter-clockwise from the front */
Batch.prototype.face=function(key,A,Bp,C,D,uv,col){
  var B=this._b(key), v0=B.v; _c.setHex(col===undefined?0xffffff:col);
  var e1=new V3(Bp[0]-A[0],Bp[1]-A[1],Bp[2]-A[2]), e2=new V3(C[0]-A[0],C[1]-A[1],C[2]-A[2]); e1.cross(e2).normalize();
  var pts=D?[A,Bp,C,D]:[A,Bp,C]; uv=uv||[[0,0],[1,0],[1,1],[0,1]];
  pts.forEach(function(p,i){ B.p.push(p[0],p[1],p[2]); B.n.push(e1.x,e1.y,e1.z); B.u.push(uv[i][0],uv[i][1]); B.c.push(_c.r,_c.g,_c.b); });
  B.i.push(v0,v0+1,v0+2); if(D) B.i.push(v0,v0+2,v0+3); B.v+=pts.length; return this;
};
Batch.prototype.geo=function(key,g,mat4,col){
  var B=this._b(key), p=g.attributes.position, n=g.attributes.normal, u=g.attributes.uv, cc=g.attributes.color, v0=B.v, i;
  _c.setHex(col===undefined?0xffffff:col); if(mat4) _nm.getNormalMatrix(mat4);
  for(i=0;i<p.count;i++){
    _v.fromBufferAttribute(p,i); if(mat4) _v.applyMatrix4(mat4); B.p.push(_v.x,_v.y,_v.z);
    if(n) _n.fromBufferAttribute(n,i); else _n.set(0,1,0); if(mat4) _n.applyMatrix3(_nm).normalize(); B.n.push(_n.x,_n.y,_n.z);
    B.u.push(u?u.getX(i):0,u?u.getY(i):0);
    if(cc) B.c.push(cc.getX(i)*_c.r,cc.getY(i)*_c.g,cc.getZ(i)*_c.b); else B.c.push(_c.r,_c.g,_c.b);
  }
  if(g.index) for(i=0;i<g.index.count;i++) B.i.push(g.index.getX(i)+v0); else for(i=0;i<p.count;i++) B.i.push(v0+i);
  B.v+=p.count; return this;
};
Batch.prototype.cyl=function(key,rt,rb,h,x,y,z,seg,col,o){
  o=o||{}; var g=new THREE.CylinderGeometry(rt,rb,h,seg||10,1,!!o.open);
  _e.set(o.rx||0,o.ry||0,o.rz||0,'YXZ'); var M=new THREE.Matrix4().compose(new V3(x,y,z),new THREE.Quaternion().setFromEuler(_e),new V3(1,1,1));
  this.geo(key,g,M,col); g.dispose(); return this;
};
Batch.prototype.rod=function(key,a,b,r,seg,col){
  var A=new V3(a[0],a[1],a[2]), D=new V3(b[0]-a[0],b[1]-a[1],b[2]-a[2]), len=D.length(), g=new THREE.CylinderGeometry(r,r,len,seg||6,1);
  var M=new THREE.Matrix4().compose(A.clone().addScaledVector(D,0.5),new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),D.clone().normalize()),new V3(1,1,1));
  this.geo(key,g,M,col); g.dispose(); return this;
};
Batch.prototype.geometry=function(key){
  var B=this.k[key]; if(!B||!B.v) return null;
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(B.p,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(B.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(B.u,2)); g.setAttribute('color',new THREE.Float32BufferAttribute(B.c,3));
  g.setIndex(B.v>65535?new THREE.Uint32BufferAttribute(B.i,1):new THREE.Uint16BufferAttribute(B.i,1));
  return g;
};
/* mats: key -> material (vertex colours are multiplied in) */
Batch.prototype.build=function(mats,parent,o){
  o=o||{}; var out={}, self=this;
  Object.keys(this.k).forEach(function(key){
    var g=self.geometry(key), m=mats[key]; if(!g||!m) return;
    var mesh=new THREE.Mesh(g,m); mesh.name='rk-'+key;
    mesh.castShadow=!!o.cast&&(o.noCast||[]).indexOf(key)<0; mesh.receiveShadow=o.receive!==false;
    mesh.matrixAutoUpdate=false; parent.add(mesh); out[key]=mesh;
  });
  this.k={}; return out;
};
K.Batch=Batch;

/* ================= STREET LAMP =================
   Tapered pole on a flanged base, a swept arm and a cobra head.
   Local +z is the way the arm reaches (over the road). */
K.lampPost=function(H,reach){
  H=H||5.4; reach=reach||1.7; var b=new Batch(), i;
  b.cyl('post',0.17,0.20,0.10,0,0.05,0,12,0xffffff); b.cyl('post',0.105,0.125,0.62,0,0.40,0,10,0xffffff);
  b.cyl('post',0.050,0.088,H-1.1,0,0.68+(H-1.1)/2,0,10,0xffffff);
  var prev=[0,H-0.45,0], n=6;
  for(i=1;i<=n;i++){ var t=i/n, p=[0,H-0.45+Math.sin(t*Math.PI/2)*0.42,reach*(1-Math.cos(t*Math.PI/2))*0.55+reach*0.45*t]; b.rod('post',prev,p,0.042-0.012*t,7,0xffffff); prev=p; }
  b.box('post',0.20,0.10,0.56,0,H+0.00,reach+0.18,0xffffff,{rx:-0.05}); b.box('post',0.13,0.06,0.30,0,H+0.07,reach+0.06,0xffffff);
  b.box('lens',0.15,0.035,0.40,0,H-0.062,reach+0.22,0xffffff,{rx:-0.05});
  return {post:b.geometry('post'),lens:b.geometry('lens'),headY:H-0.07,reach:reach+0.22};
};

/* ================= PLANTS =================
   One hand-drawn atlas (leaves, blossom, pine, grass, ivy) on real
   leaf cards, replacing the faceted green rocks. Cards are lit as if
   they were the surface of a round crown, so a tree shades as one
   soft shape; the wind lives in the vertex shader. */
var AW=1024, AH=512;
function leafPath(g,x,y,len,wid,a){
  g.save(); g.translate(x,y); g.rotate(a); g.beginPath(); g.moveTo(0,0);
  g.quadraticCurveTo(len*0.35,-wid,len,0); g.quadraticCurveTo(len*0.35,wid,0,0); g.closePath();
}
function buildLeafAtlas(){
  var c=canvas(AW,AH), g=c.getContext('2d',{willReadFrequently:true}), r=rng(4711), i;
  function cluster(ox,oy,n,rad,len,h0,h1,l0,l1){
    for(i=0;i<n;i++){
      var t=i/n, a=r()*6.283, d=Math.sqrt(r())*rad*(0.35+0.65*(1-t*0.5)), x=ox+Math.cos(a)*d, y=oy+Math.sin(a)*d;
      var dir=a+(r()-0.5)*1.9, L=len*(0.75+r()*0.5), li=l0+(l1-l0)*(t*0.75+r()*0.25), hu=h0+(h1-h0)*r();
      leafPath(g,x,y,L,L*0.30,dir); g.fillStyle='hsl('+hu+','+(38+r()*16)+'%,'+li+'%)'; g.fill();
      g.strokeStyle='hsla('+hu+',40%,'+(li+13)+'%,0.55)'; g.lineWidth=1.1; g.beginPath(); g.moveTo(L*0.06,0); g.lineTo(L*0.86,0); g.stroke(); g.restore();
    }
  }
  cluster(128,128,120,92,40,82,104,20,47);     // broad leaves
  cluster(384,128,170,96,28,88,112,19,45);     // finer leaves
  cluster(128,384,230,104,22,96,122,15,38);    // shrub: small, dense, darker
  /* blossom: white petals, tinted per plant */
  for(i=0;i<34;i++){
    var a=r()*6.283, d=Math.sqrt(r())*92, fx=384+Math.cos(a)*d, fy=384+Math.sin(a)*d, R=11+r()*7, k;
    for(k=0;k<5;k++){ var pa=k/5*6.283+r()*0.3; g.fillStyle='hsl(0,0%,'+(80+r()*20)+'%)'; g.beginPath(); g.ellipse(fx+Math.cos(pa)*R*0.6,fy+Math.sin(pa)*R*0.6,R*0.62,R*0.42,pa,0,7); g.fill(); }
    g.fillStyle='#c9a23a'; g.beginPath(); g.arc(fx,fy,R*0.26,0,7); g.fill();
  }
  /* pine bough, stem at the bottom edge of its tile */
  (function(){ var cx=640, y0=506, len=490;
    g.strokeStyle='#4a3826'; g.lineWidth=6; g.beginPath(); g.moveTo(cx,y0); g.lineTo(cx,y0-len*0.94); g.stroke();
    for(var t=0;t<1;t+=0.0085){ for(var sd=-1;sd<=1;sd+=2){ for(var q=0;q<3;q++){
      var y=y0-t*len, w=(104*(1-Math.pow(t,1.7))+14)*(0.62+r()*0.45), up=26+r()*26;
      g.strokeStyle='hsl('+(112+r()*28)+','+(24+r()*16)+'%,'+(13+r()*22)+'%)'; g.lineWidth=1.5+r()*1.3;
      g.beginPath(); g.moveTo(cx,y); g.quadraticCurveTo(cx+sd*w*0.5,y-up*0.35,cx+sd*w,y-up+r()*12); g.stroke(); } } }
  })();
  /* grass */
  for(i=0;i<74;i++){
    var bx=896+(r()-0.5)*150, h=120+r()*118, lean=(r()-0.5)*120, w=3.4+r()*3.4, hu=78+r()*30, li=22+r()*26;
    var gr=g.createLinearGradient(0,254,0,254-h); gr.addColorStop(0,'hsl('+hu+',38%,'+li*0.45+'%)'); gr.addColorStop(1,'hsl('+hu+',44%,'+li*1.25+'%)');
    g.fillStyle=gr; g.beginPath(); g.moveTo(bx-w,254); g.quadraticCurveTo(bx-w*0.6+lean*0.25,254-h*0.6,bx+lean,254-h); g.quadraticCurveTo(bx+w*0.8+lean*0.25,254-h*0.55,bx+w,254); g.closePath(); g.fill();
  }
  /* ivy / hedge face: fills its tile edge to edge */
  g.save(); g.beginPath(); g.rect(768,256,256,256); g.clip(); g.fillStyle='#16240f'; g.fillRect(768,256,256,256);
  for(i=0;i<900;i++){ var ix=768+r()*256, iy=256+r()*256, il=13+r()*10, li2=14+(i/900)*22+r()*6, hu2=92+r()*30, ia=r()*6.283;
    for(var wx=-256;wx<=256;wx+=256) for(var wy=-256;wy<=256;wy+=256){ var X=ix+wx, Y=iy+wy; if(X<740||X>1050||Y<230||Y>540) continue;
      leafPath(g,X,Y,il,il*0.36,ia); g.fillStyle='hsl('+hu2+',40%,'+li2+'%)'; g.fill(); g.restore(); } }
  g.restore();
  /* push leaf colour out into the clear pixels so edges don't go black in the distance */
  var id=g.getImageData(0,0,AW,AH), d2=id.data, out=new Uint8Array(d2.length);
  for(i=0;i<AW*AH;i++){ var o=i*4, al=d2[o+3], fl=((i%AW)>=256&&(i%AW)<512&&i>=AW*256);
    if(al>24){ out[o]=d2[o]; out[o+1]=d2[o+1]; out[o+2]=d2[o+2]; } else if(fl){ out[o]=out[o+1]=out[o+2]=215; } else { out[o]=58; out[o+1]=84; out[o+2]=36; }
    out[o+3]=al; }
  var t=new THREE.DataTexture(out,AW,AH,THREE.RGBAFormat,THREE.UnsignedByteType);
  t.colorSpace=THREE.SRGBColorSpace; t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.generateMipmaps=true; t.anisotropy=4; t.needsUpdate=true;
  return t;
}
K.leafAtlas=buildLeafAtlas();
/* uv windows: DataTexture rows run top to bottom, v0 = bottom of the picture */
var TILE={leafA:[0,256,256,0],leafB:[256,256,512,0],shrub:[0,512,256,256],bloom:[256,512,512,256],pine:[512,512,768,0],grass:[770,254,1022,2],ivy:[768,512,1024,256]};
Object.keys(TILE).forEach(function(k){ var t=TILE[k]; TILE[k]=[t[0]/AW,t[1]/AH,t[2]/AW,t[3]/AH]; });
K.TILE=TILE;

function Cards(){ this.p=[]; this.n=[]; this.u=[]; this.c=[]; this.s=[]; this.i=[]; this.v=0; }
/* centre, right half-vector, up half-vector, normal, tile, shade, sway */
Cards.prototype.add=function(C,R,Up,N,tile,sh,sway){
  var q=[[-1,-1,0,1],[1,-1,2,1],[1,1,2,3],[-1,1,0,3]], v=this.v, self=this;
  q.forEach(function(e){
    self.p.push(C.x+R.x*e[0]+Up.x*e[1],C.y+R.y*e[0]+Up.y*e[1],C.z+R.z*e[0]+Up.z*e[1]);
    self.n.push(N.x,N.y,N.z); self.u.push(tile[e[2]],tile[e[3]]); self.c.push(sh,sh,sh); self.s.push(typeof sway==='number'?sway:sway[e[1]>0?1:0]);
  });
  this.i.push(v,v+1,v+2,v,v+2,v+3); this.v+=4;
};
Cards.prototype.geometry=function(){
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2)); g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
  g.setAttribute('aSway',new THREE.Float32BufferAttribute(this.s,1)); g.setIndex(this.i); return g;
};
function crown(cards,lobes,n,size,tile,r,cy,trunkY){
  var tot=0; lobes.forEach(function(l){ tot+=l[3]*l[3]; });
  lobes.forEach(function(l){
    var m=Math.max(3,Math.round(n*l[3]*l[3]/tot));
    for(var i=0;i<m;i++){
      var y=1-2*(i+0.5)/m, rr=Math.sqrt(1-y*y), a=i*2.39996+r()*0.9, d=0.66+0.36*r();
      var o=new V3(Math.cos(a)*rr,y*0.86,Math.sin(a)*rr), C=new V3(l[0],l[1],l[2]).addScaledVector(o,l[3]*d);
      var N=new V3(C.x*0.75,(C.y-cy)*0.85+0.55,C.z*0.75).normalize().lerp(o,0.35).normalize();
      var f=o.clone().add(new V3((r()-0.5)*0.9,(r()-0.5)*0.9,(r()-0.5)*0.9)).normalize();
      var R=new V3(0,1,0).cross(f); if(R.lengthSq()<0.01) R.set(1,0,0); R.normalize(); var Up=f.clone().cross(R).normalize();
      var roll=r()*6.283, cs=Math.cos(roll), sn=Math.sin(roll), s=size*(0.78+r()*0.5)*0.5;
      var R2=R.clone().multiplyScalar(cs).addScaledVector(Up,sn).multiplyScalar(s), U2=Up.clone().multiplyScalar(cs).addScaledVector(R,-sn).multiplyScalar(s);
      var sh=0.52+0.50*Math.min(1,Math.max(0,(C.y-trunkY)/(cy*0.75)))*(0.75+0.25*d)+(r()-0.5)*0.10;
      cards.add(C,R2,U2,N,tile,sh,0.35+0.9*Math.min(1,Math.hypot(C.x,C.z)/1.8+(C.y-trunkY)*0.12));
    }
  });
}
/* kinds: 'round' street maple, 'tall' narrow, 'broad' park oak */
K.tree=function(kind,seed){
  var r=rng(seed||17), b=new Batch(), cards=new Cards(), lobes, H, tile=TILE.leafA, n=96, size=1.12, i;
  if(kind==='tall'){ H=2.0; tile=TILE.leafB; n=92; size=0.98; lobes=[[0,3.1,0,1.02],[0.12,4.2,0.1,1.05],[-0.10,5.3,-0.08,0.92],[0.05,6.2,0.05,0.62]]; }
  else if(kind==='broad'){ H=2.1; n=150; size=1.3; lobes=[[0,4.5,0,1.75],[1.5,3.9,0.5,1.35],[-1.45,4.0,-0.4,1.35],[0.2,3.9,-1.5,1.25],[-0.3,3.9,1.45,1.25],[0.3,5.5,0.2,1.2]]; }
  else { H=2.15; tile=r()<0.5?TILE.leafA:TILE.leafB; lobes=[[0,4.15,0,1.45],[0.85,3.75,0.35,1.02],[-0.85,3.8,-0.25,1.05],[0.05,4.95,-0.1,1.05],[-0.15,3.65,0.9,0.92],[0.25,3.7,-0.9,0.92]]; }
  lobes=lobes.map(function(l){ return [l[0]+(r()-0.5)*0.3,l[1]+(r()-0.5)*0.25,l[2]+(r()-0.5)*0.3,l[3]*(0.92+r()*0.16)]; });
  var bx=(r()-0.5)*0.16, bz=(r()-0.5)*0.16, th=kind==='broad'?0.27:0.16;
  b.cyl('w',th*0.92,th*1.35,0.34,0,0.17,0,8,0xffffff); b.rod('w',[0,0.1,0],[bx,H*0.55,bz],th*0.92,8,0xffffff); b.rod('w',[bx,H*0.52,bz],[bx*0.5,H+0.7,bz*0.5],th*0.76,8,0xffffff);
  lobes.forEach(function(l,j){ b.rod('w',[bx*0.6,H*(0.80+0.06*(j%3)),bz*0.6],[l[0]*0.82,l[1]-l[3]*0.15,l[2]*0.82],th*0.30,5,0xffffff); });
  var cy=0; lobes.forEach(function(l){ cy+=l[1]; }); cy/=lobes.length;
  crown(cards,lobes,n,size,tile,r,cy,H);
  return {wood:b.geometry('w'),leaf:cards.geometry()};
};
K.pine=function(seed){
  var r=rng(seed||31), b=new Batch(), cards=new Cards(), lv, L=11, H=6.2;
  b.cyl('w',0.035,0.17,H*0.95,0,H*0.475,0,7,0xffffff);
  for(lv=0;lv<L;lv++){
    var t=lv/(L-1), y=0.95+t*(H-1.2), rad=(1-t)*1.75+0.20, n=Math.round(9-4.5*t);
    for(var k=0;k<n;k++){
      var a=(k+(lv%2)*0.5+(r()-0.5)*0.4)/n*6.283, dr=0.30-0.42*t+(r()-0.5)*0.15, len=rad*(0.88+r()*0.24);
      var out=new V3(Math.cos(a)*Math.cos(dr),-Math.sin(dr),Math.sin(a)*Math.cos(dr)), tan=new V3(-Math.sin(a),0,Math.cos(a));
      var tilt=(k%2?1:-1)*(0.45+r()*0.3), side=tan.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(new V3(0,1,0),Math.sin(tilt));
      var C=new V3(0,y,0).addScaledVector(out,len*0.5), N=new V3(Math.cos(a)*0.8,0.62,Math.sin(a)*0.8).normalize();
      cards.add(C,side.multiplyScalar(len*0.30+0.10),out.multiplyScalar(len*0.5),N,TILE.pine,0.62+0.42*t+(r()-0.5)*0.12,[0.05,0.55]);
    }
  }
  var top=new V3(0,H-0.35,0);
  [0,1.57].forEach(function(a){ cards.add(top,new V3(Math.cos(a)*0.22,0,Math.sin(a)*0.22),new V3(0,0.55,0),new V3(0,1,0),TILE.pine,1.05,[0.2,0.6]); });
  return {wood:b.geometry('w'),leaf:cards.geometry()};
};
K.bush=function(seed,flower){
  var r=rng(seed||5), cards=new Cards(), n=flower?7:19, i;
  for(i=0;i<n;i++){
    var y=1-1.35*(i+0.5)/n, rr=Math.sqrt(Math.max(0,1-y*y)), a=i*2.39996+r()*0.8, o=new V3(Math.cos(a)*rr,Math.max(-0.2,y),Math.sin(a)*rr);
    var C=new V3(o.x*0.42,0.06+o.y*0.30,o.z*0.42).multiplyScalar(flower?1.10:0.86+r()*0.2), f=o.clone().add(new V3((r()-0.5)*0.7,(r()-0.5)*0.5,(r()-0.5)*0.7)).normalize();
    var R=new V3(0,1,0).cross(f); if(R.lengthSq()<0.01) R.set(1,0,0); R.normalize(); var U2=f.clone().cross(R), s=(flower?0.34:0.60)*(0.8+r()*0.45)*0.5;
    cards.add(C,R.multiplyScalar(s),U2.multiplyScalar(s),new V3(o.x*0.8,0.65+o.y*0.4,o.z*0.8).normalize(),flower?TILE.bloom:TILE.shrub,flower?1:0.55+0.5*Math.max(0,y*0.6+0.4),0.22);
  }
  return cards.geometry();
};
K.grassTuft=function(){
  var cards=new Cards();
  [0.3,1.35,2.4].forEach(function(a){ cards.add(new V3(0,0.20,0),new V3(Math.cos(a)*0.27,0,Math.sin(a)*0.27),new V3(0,0.22,0),new V3(0,1,0),TILE.grass,0.9,[0,0.8]); });
  return cards.geometry();
};
K.leafLitter=function(){
  var cards=new Cards(), r=rng(3);
  for(var i=0;i<3;i++){ var a=r()*6.283; cards.add(new V3((r()-0.5)*0.9,0.002*i,(r()-0.5)*0.9),new V3(Math.cos(a)*0.62,0,Math.sin(a)*0.62),new V3(-Math.sin(a)*0.62,0,Math.cos(a)*0.62),new V3(0,1,0),TILE.leafB,1,0); }
  return cards.geometry();
};
/* a clipped hedge: solid leafy core plus loose cards that break its edges */
K.hedge=function(segs,seed){
  var r=rng(seed||9), b=new Batch(), cards=new Cards();
  segs.forEach(function(s){ // [cx,cz,w,d,h]
    var w=s[2],d=s[3],h=s[4]; b.box('h',w,h,d,s[0],h/2,s[1],0xffffff,{uv:1.15,skip:'b'});
    function face(ax,nz,len,off){ for(var u=-len/2+0.2;u<=len/2-0.1;u+=0.42) for(var y=0.25;y<=h+0.05;y+=0.45){
        var j=(r()-0.5)*0.3, C=ax?new V3(s[0]+u+j,y+(r()-0.5)*0.2,s[1]+off):new V3(s[0]+off,y+(r()-0.5)*0.2,s[1]+u+j), N=ax?new V3(0,0.45,nz):new V3(nz,0.45,0), sz=0.27+r()*0.12;
        var R=ax?new V3(sz,0,(r()-0.5)*0.24):new V3((r()-0.5)*0.24,0,sz); cards.add(C,R,new V3((r()-0.5)*0.1,sz,(r()-0.5)*0.1),N.normalize(),TILE.shrub,0.55+0.5*y/h,0.12); } }
    face(true,1,w,d/2+0.02); face(true,-1,w,-d/2-0.02); face(false,1,d,w/2+0.02); face(false,-1,d,-w/2-0.02);
  });
  return {core:b.geometry('h'),cards:cards.geometry()};
};
/* materials + the shader patch */
K.patchFoliage=function(mat,o){
  o=o||{}; var fade=o.fade;
  mat.onBeforeCompile=function(sh){
    sh.uniforms.uTime=U.uTime; sh.uniforms.uWind=U.uWind; sh.uniforms.uSunDirW=U.uSunDirW; sh.uniforms.uSunTrans=U.uSunTrans;
    sh.vertexShader='attribute float aSway; uniform float uTime,uWind;\n'+sh.vertexShader.replace('#include <begin_vertex>',[
      '#include <begin_vertex>',
      '  vec3 fo=vec3(modelMatrix[3][0],0.0,modelMatrix[3][2]);',
      '  #ifdef USE_INSTANCING',
      '  fo+=vec3(instanceMatrix[3][0],0.0,instanceMatrix[3][2]);',
      '  #endif',
      '  float fph=fo.x*0.31+fo.z*0.27, fg=(0.55+0.45*sin(uTime*0.37+fph*0.4))*uWind*aSway;',
      '  transformed.x+=(sin(uTime*1.25+fph+position.y*0.5)*0.050+sin(uTime*3.7+position.x*3.1+fph)*0.016)*fg;',
      '  transformed.z+=(cos(uTime*1.05+fph*1.3+position.y*0.4)*0.042+cos(uTime*4.1+position.z*2.7+fph)*0.014)*fg;',
      fade?'  transformed*=smoothstep('+fade[1].toFixed(1)+','+fade[0].toFixed(1)+',distance(cameraPosition.xz,fo.xz));':''
    ].join('\n'));
    sh.fragmentShader='uniform vec3 uSunDirW,uSunTrans;\n'+sh.fragmentShader
      .replace('#include <alphatest_fragment>',[
        '  { vec2 fts=vMapUv*vec2(1024.0,512.0); float fml=max(0.0,0.5*log2(max(max(dot(dFdx(fts),dFdx(fts)),dot(dFdy(fts),dFdy(fts))),1e-6))); diffuseColor.a*=1.0+fml*0.30; }',
        '#include <alphatest_fragment>'].join('\n'))
      .replace('#include <normal_fragment_begin>',THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0'))
      .replace('#include <emissivemap_fragment>',[
        '#include <emissivemap_fragment>',
        '  { vec3 fsd=normalize((viewMatrix*vec4(uSunDirW,0.0)).xyz); float fb=max(dot(-normalize(vViewPosition),fsd),0.0);',
        '    totalEmissiveRadiance+=diffuseColor.rgb*uSunTrans*(0.10+0.95*fb*fb*fb); }'].join('\n'));
  };
  mat.customProgramCacheKey=function(){ return 'rk-leaf|'+(fade?fade.join():''); };
  return mat;
};
K.leafMat=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.45,side:THREE.DoubleSide,roughness:0.82,metalness:0,vertexColors:true,envMapIntensity:0.55}));
K.grassMat=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.42,side:THREE.DoubleSide,roughness:0.9,metalness:0,vertexColors:true,envMapIntensity:0.4}),{fade:[26,42]});
/* bark + hedge core */
(function(){
  var c=canvas(128,256), g=c.getContext('2d'), r=rng(12), i; g.fillStyle='#4b3a2b'; g.fillRect(0,0,128,256);
  for(i=0;i<420;i++){ var x=r()*128, y=r()*256, l=14+r()*46, v=r(); g.strokeStyle=v>0.55?'rgba(120,98,76,'+(0.16+r()*0.3)+')':'rgba(20,13,8,'+(0.2+r()*0.4)+')'; g.lineWidth=1+r()*2.4;
    g.beginPath(); g.moveTo(x,y); g.quadraticCurveTo(x+(r()-0.5)*9,y+l/2,x+(r()-0.5)*7,y+l); g.stroke(); }
  var t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(2,3);
  var n=K.reliefFrom(c,128,3.2); n.wrapS=n.wrapT=THREE.RepeatWrapping; n.repeat.set(2,3);
  K.barkMat=new THREE.MeshStandardMaterial({map:t,normalMap:n,roughness:0.95});
  var h=canvas(256,256); h.getContext('2d').fillStyle='#16240f'; var hg=h.getContext('2d'), src=K.leafAtlas.image.data, id=hg.createImageData(256,256);
  for(var y2=0;y2<256;y2++) for(var x2=0;x2<256;x2++){ var so=((y2+256)*AW+x2+768)*4, d=(y2*256+x2)*4; id.data[d]=src[so]; id.data[d+1]=src[so+1]; id.data[d+2]=src[so+2]; id.data[d+3]=255; }
  hg.putImageData(id,0,0); var ht=new THREE.CanvasTexture(h); ht.colorSpace=THREE.SRGBColorSpace; ht.wrapS=ht.wrapT=THREE.RepeatWrapping;
  var hn=K.reliefFrom(h,256,2.4); hn.wrapS=hn.wrapT=THREE.RepeatWrapping;
  K.hedgeMat=new THREE.MeshStandardMaterial({map:ht,normalMap:hn,roughness:0.95,envMapIntensity:0.4});
})();
/* list rows: [x,y,z,scale,ry,colour] -> one instanced mesh */
K.instance=function(geo,mat,list,o){
  o=o||{}; if(!list.length) return null;
  var im=new THREE.InstancedMesh(geo,mat,list.length), M=new THREE.Matrix4(), Q=new THREE.Quaternion(), E=new THREE.Euler(), P=new V3(), S=new V3(), C=new THREE.Color();
  list.forEach(function(t,i){ P.set(t[0],t[1],t[2]); E.set(0,t[4]||0,0); Q.setFromEuler(E); var s=t[3]===undefined?1:t[3]; S.set(s,s*(o.sy||1),s); M.compose(P,Q,S); im.setMatrixAt(i,M);
    if(t[5]!==undefined) im.setColorAt(i,C.setHex(t[5])); });
  im.instanceMatrix.needsUpdate=true; if(im.instanceColor) im.instanceColor.needsUpdate=true;
  im.castShadow=!!o.cast; im.receiveShadow=o.receive!==false; if(o.name) im.name=o.name; if(o.parent) o.parent.add(im);
  im.computeBoundingSphere(); return im;
};
/* a whole planting: [{x,z,s,kind}] -> trunks + crowns, two draws per kind */
var TINTS=[0xf2ffe0,0xd8f0c0,0xffffff,0xe6f5cf,0xc9e6b4,0xfff2cc];
K.plantTrees=function(list,parent,seed){
  var r=rng(seed||101), by={};
  list.forEach(function(t){ var k=t.kind||'round', v=k==='pine'?Math.floor(r()*2):(k==='round'?Math.floor(r()*3):0), id=k+v; (by[id]=by[id]||{k:k,v:v,l:[]}).l.push([t.x,0,t.z,t.s||1,r()*6.283,t.tint||TINTS[Math.floor(r()*TINTS.length)]]); });
  Object.keys(by).forEach(function(id){
    var B=by[id], G=B.k==='pine'?K.pine(31+B.v*7):K.tree(B.k,17+B.v*13);
    K.instance(G.wood,K.barkMat,B.l.map(function(q){ return q.slice(0,5); }),{cast:true,parent:parent,name:'rk-wood'});
    K.instance(G.leaf,K.leafMat,B.l,{cast:true,parent:parent,name:'rk-leaves'});
  });
};

/* ================= BUILDINGS =================
   Houses, shops and towers from real parts: framed windows with
   something behind the glass, porches, gutters, cornices, fire
   escapes, roof gear. Everything goes through a Batch, so the whole
   borough is one mesh per surface. */
function canTex(c,o){ o=o||{}; var t=new THREE.CanvasTexture(c); if(!o.data) t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=o.an||4; return t; }
function speck(g,r,w,h,n,a){ for(var i=0;i<n;i++){ var v=r()>0.5?255:0; g.fillStyle='rgba('+v+','+v+','+v+','+(r()*a)+')'; g.fillRect(r()*w,r()*h,1.5+r()*2,1.5+r()*2); } }
function clapboard(){
  var c=canvas(256,256), g=c.getContext('2d'), r=rng(61), y; g.fillStyle='#dcdad4'; g.fillRect(0,0,256,256);
  for(y=0;y<256;y+=32){ var gr=g.createLinearGradient(0,y,0,y+32); gr.addColorStop(0,'rgba(0,0,0,0.42)'); gr.addColorStop(0.10,'rgba(0,0,0,0.10)'); gr.addColorStop(0.18,'rgba(255,255,255,0.16)'); gr.addColorStop(1,'rgba(0,0,0,0.02)'); g.fillStyle=gr; g.fillRect(0,y,256,32);
    var j=r()*256; g.fillStyle='rgba(0,0,0,0.30)'; g.fillRect(j,y+3,1.5,29); }
  for(var i=0;i<130;i++){ g.strokeStyle='rgba(60,50,40,'+(r()*0.10)+')'; g.lineWidth=1; var yy=r()*256, x=r()*256; g.beginPath(); g.moveTo(x,yy); g.lineTo(x+40+r()*90,yy+(r()-0.5)*2); g.stroke(); }
  speck(g,r,256,256,900,0.06); return c;
}
function shingles(){
  var c=canvas(512,512), g=c.getContext('2d'), r=rng(62), row=0, y; g.fillStyle='#8c8b8e'; g.fillRect(0,0,512,512);
  for(y=0;y<512;y+=32,row++) for(var x=-32+(row%2)*24;x<512;x+=48){ var v=112+r()*66|0, w=46;
    [0,512].forEach(function(o){ if(o&&x+w<=512) return; var X=x-(o?512:0); g.fillStyle='rgb('+v+','+v+','+(v+3)+')'; g.fillRect(X,y,w,30); var gr=g.createLinearGradient(0,y,0,y+32); gr.addColorStop(0,'rgba(0,0,0,0.30)'); gr.addColorStop(0.35,'rgba(0,0,0,0)'); gr.addColorStop(0.9,'rgba(255,255,255,0.10)'); gr.addColorStop(1,'rgba(0,0,0,0.55)'); g.fillStyle=gr; g.fillRect(X,y,w,32); g.fillStyle='rgba(0,0,0,0.5)'; g.fillRect(X+w,y,2,32); }); }
  speck(g,r,512,512,5200,0.13); return c;
}
/* glass: 8 rooms seen through a window, 4 lit, 4 dark, and the light
   that comes off them as a second picture */
function windowSheets(){
  var A=canvas(1024,512), B=canvas(1024,512), g=A.getContext('2d'), e=B.getContext('2d'), r=rng(63), i;
  e.fillStyle='#000'; e.fillRect(0,0,1024,512);
  var warm=[['#ffcf86','#c9803a'],['#ffe0ac','#d89a56'],['#ffc06a','#a9602a'],['#b8d4ff','#4a6aa8']];
  for(i=0;i<8;i++){
    var x=(i%4)*256, y=(i>>2)*256, lit=i<4, T=lit?[g,e]:[g];
    T.forEach(function(c,ci){
      c.save(); c.beginPath(); c.rect(x,y,256,256); c.clip(); c.translate(x,y);
      var gr=c.createLinearGradient(0,0,0,256);
      if(lit){ gr.addColorStop(0,warm[i][0]); gr.addColorStop(1,warm[i][1]); } else { gr.addColorStop(0,'#2a3440'); gr.addColorStop(0.55,'#151b22'); gr.addColorStop(1,'#0c1014'); }
      c.fillStyle=gr; c.fillRect(0,0,256,256);
      if(lit){
        var rg=c.createRadialGradient(150-i*22,84,6,150-i*22,84,150); rg.addColorStop(0,'rgba(255,248,226,0.95)'); rg.addColorStop(1,'rgba(255,220,160,0)'); c.fillStyle=rg; c.fillRect(0,0,256,256);
        c.fillStyle='rgba(52,26,12,0.62)';
        if(i===0){ c.fillRect(30,150,86,106); c.fillRect(150,176,70,80); c.fillRect(178,120,6,60); c.beginPath(); c.moveTo(160,122); c.lineTo(202,122); c.lineTo(192,92); c.lineTo(170,92); c.fill(); }
        if(i===1){ c.fillRect(0,196,256,60); c.beginPath(); c.arc(92,150,20,0,7); c.fill(); c.fillRect(66,168,54,60); }
        if(i===2){ for(var k=0;k<5;k++) c.fillRect(20+k*46,60+((k*37)%30),34,196); c.fillRect(0,148,256,7); c.fillRect(0,92,256,6); }
        if(i===3){ c.fillStyle='rgba(8,14,34,0.72)'; c.fillRect(0,170,256,86); c.fillRect(146,96,82,80); c.fillStyle='rgba(200,224,255,0.95)'; c.fillRect(152,102,70,56); }
      }
      /* curtains or blinds */
      if(i%4===1||i%4===3){ c.fillStyle=lit?'rgba(255,236,206,0.55)':'rgba(120,122,128,0.45)'; for(var b=0;b<256*(i%4===1?0.42:0.75);b+=11) c.fillRect(0,b,256,7); }
      else [0,1].forEach(function(sd){ for(var q=0;q<5;q++){ var cx=sd?256-q*13-13:q*13; c.fillStyle=lit?'rgba('+(236-q*16)+','+(176-q*14)+','+(112-q*10)+',0.86)':'rgba('+(74-q*7)+','+(72-q*6)+','+(76-q*6)+',0.85)'; c.fillRect(cx,0,14,256); } });
      if(ci===0){ // sky in the pane
        c.fillStyle=lit?'rgba(255,255,255,0.05)':'rgba(150,180,214,0.13)'; c.beginPath(); c.moveTo(0,190); c.lineTo(150,0); c.lineTo(214,0); c.lineTo(0,270); c.fill();
      }
      c.restore();
    });
  }
  return {map:A,emis:B};
}
/* shop interiors through plate glass: 0 tyres, 1 market, 2 mini-mart, 3 pawn, 4 laundry, 5 records, 6 closed shutter, 7 barber */
function storeSheets(){
  var W=2048,H=1024,A=canvas(W,H), g=A.getContext('2d'), B=canvas(W,H), e=B.getContext('2d'), r=rng(64), i;
  e.fillStyle='#000'; e.fillRect(0,0,W,H);
  var room=[['#f3d9ae','#8a6a48'],['#fff0cf','#a08256'],['#e8f2f6','#6d8290'],['#ffcf8a','#6a4426'],['#d6eef4','#5b7f8c'],['#f0b6d8','#5a2c58'],['#4a4d52','#34363a'],['#ffe3c4','#7a4a3a']];
  function draw(c,i){
    var gr=c.createLinearGradient(0,0,0,512); gr.addColorStop(0,room[i][0]); gr.addColorStop(1,room[i][1]); c.fillStyle=gr; c.fillRect(0,0,512,512);
    var R=rng(900+i), k, q;
    if(i===6){ for(k=0;k<512;k+=20){ c.fillStyle='rgba(255,255,255,0.10)'; c.fillRect(0,k,512,5); c.fillStyle='rgba(0,0,0,0.38)'; c.fillRect(0,k+15,512,5); } c.fillStyle='rgba(214,120,60,0.55)'; c.font='800 92px "Barlow Condensed",sans-serif'; c.textAlign='center'; c.save(); c.translate(256,290); c.rotate(-0.09); c.fillText('DREAM',0,0); c.restore(); return; }
    /* ceiling strips */
    for(k=0;k<3;k++){ c.fillStyle='rgba(255,255,255,0.95)'; c.beginPath(); c.moveTo(70+k*146,34); c.lineTo(166+k*146,34); c.lineTo(178+k*146,52); c.lineTo(58+k*146,52); c.fill(); }
    c.fillStyle='rgba(30,18,10,0.45)'; c.fillRect(0,430,512,82);
    if(i===0){ for(q=0;q<2;q++) for(k=0;k<7;k++){ var tx=44+k*71, ty=170+q*110; c.fillStyle='#17181b'; c.beginPath(); c.arc(tx,ty,33,0,7); c.fill(); c.fillStyle='#a8adb4'; c.beginPath(); c.arc(tx,ty,17,0,7); c.fill(); c.fillStyle='#3a3d42'; c.beginPath(); c.arc(tx,ty,6,0,7); c.fill(); for(var sp=0;sp<5;sp++){ c.strokeStyle='#5a5f66'; c.lineWidth=4; c.beginPath(); c.moveTo(tx,ty); c.lineTo(tx+Math.cos(sp*1.257)*16,ty+Math.sin(sp*1.257)*16); c.stroke(); } }
      c.fillStyle='#5a4230'; c.fillRect(0,206,512,9); c.fillRect(0,316,512,9); c.fillStyle='#8a2a20'; c.fillRect(300,356,170,120); c.fillStyle='#c9c2b2'; c.fillRect(292,346,186,14); }
    else if(i===1||i===2){ for(q=0;q<4;q++){ var sy=118+q*82; for(k=0;k<26;k++){ c.fillStyle='hsl('+(R()*360|0)+','+(48+R()*30)+'%,'+(38+R()*26)+'%)'; var bh=34+R()*28; c.fillRect(8+k*19.4,sy+62-bh,15,bh); } c.fillStyle='rgba(40,26,16,0.85)'; c.fillRect(0,sy+62,512,8); }
      if(i===2){ c.fillStyle='rgba(190,232,255,0.85)'; c.fillRect(352,96,150,330); for(q=0;q<5;q++) for(k=0;k<8;k++){ c.fillStyle='hsl('+(R()*360|0)+',70%,48%)'; c.fillRect(360+k*17,112+q*62,12,44); } } }
    else if(i===3){ for(k=0;k<9;k++){ c.fillStyle=['#7a3a1e','#2a4a6b','#c9a24d','#3b2a20'][k%4]; c.beginPath(); c.ellipse(46+k*52,220+((k*31)%40),17,26,0,0,7); c.fill(); c.fillRect(42+k*52,118+((k*31)%40),7,90); } for(k=0;k<12;k++){ c.fillStyle='rgba(255,226,150,0.9)'; c.fillRect(20+k*41,372,24,18); } c.fillStyle='#4a2f1c'; c.fillRect(0,396,512,60); }
    else if(i===4){ for(k=0;k<6;k++){ c.fillStyle='#e6eaec'; c.fillRect(12+k*84,214,74,216); c.fillStyle='#39505c'; c.beginPath(); c.arc(49+k*84,322,27,0,7); c.fill(); c.strokeStyle='#b8c4ca'; c.lineWidth=6; c.stroke(); c.fillStyle='#2f7f9c'; c.fillRect(20+k*84,228,58,14); } }
    else if(i===5){ for(q=0;q<2;q++) for(k=0;k<8;k++){ c.fillStyle='hsl('+((k*47+q*90)%360)+',62%,46%)'; c.fillRect(20+k*61,112+q*70,50,50); } for(k=0;k<4;k++){ c.fillStyle='#3a1c3a'; c.fillRect(14+k*126,330,112,100); for(q=0;q<14;q++){ c.fillStyle='hsl('+(R()*360|0)+',58%,56%)'; c.fillRect(20+k*126+q*7.4,316,5,30); } } }
    else if(i===7){ for(k=0;k<3;k++){ c.fillStyle='rgba(220,236,244,0.9)'; c.fillRect(40+k*160,128,112,150); c.fillStyle='#8a2420'; c.fillRect(66+k*160,300,64,92); c.fillStyle='#3a3d42'; c.fillRect(92+k*160,392,12,46); } c.fillStyle='#5a3626'; c.fillRect(0,286,512,12); }
    var vg=c.createRadialGradient(256,230,120,256,256,380); vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(20,10,4,0.55)'); c.fillStyle=vg; c.fillRect(0,0,512,512);
  }
  for(i=0;i<8;i++){ [g,e].forEach(function(c,ci){ if(ci&&i===6) return; c.save(); c.beginPath(); c.rect((i%4)*512,(i>>2)*512,512,512); c.clip(); c.translate((i%4)*512,(i>>2)*512); draw(c,i); c.restore(); }); }
  return {map:A,emis:B};
}
function doorSheet(){ // 0 panel door, 1 glazed door, 2 steel door, 3 roller shutter
  var c=canvas(1024,512), g=c.getContext('2d'), r=rng(65), k;
  g.fillStyle='#fff'; g.fillRect(0,0,1024,512);
  g.fillStyle='#d8d4cc'; g.fillRect(0,0,256,512); [[36,40,78,150],[142,40,78,150],[36,226,78,236],[142,226,78,236]].forEach(function(b){ g.strokeStyle='rgba(0,0,0,0.45)'; g.lineWidth=5; g.strokeRect(b[0],b[1],b[2],b[3]); g.strokeStyle='rgba(255,255,255,0.55)'; g.lineWidth=2; g.strokeRect(b[0]+5,b[1]+5,b[2]-10,b[3]-10); });
  g.fillStyle='#c9a24d'; g.beginPath(); g.arc(230,268,9,0,7); g.fill();
  g.fillStyle='#cfccc4'; g.fillRect(256,0,256,512); g.fillStyle='#1b242c'; g.fillRect(292,36,184,300); g.fillStyle='rgba(160,190,220,0.22)'; g.beginPath(); g.moveTo(292,260); g.lineTo(420,36); g.lineTo(470,36); g.lineTo(292,336); g.fill(); g.fillStyle='#b9bec4'; g.fillRect(470,300,12,90);
  g.fillStyle='#b4b7ba'; g.fillRect(512,0,256,512); speck(g,r,1,1,0,0); g.fillStyle='rgba(0,0,0,0.28)'; g.fillRect(556,54,64,84); g.fillStyle='#2b333b'; g.fillRect(562,60,52,72); g.fillStyle='#777b80'; g.fillRect(724,250,22,60); for(k=0;k<9;k++){ g.fillStyle='rgba(0,0,0,0.20)'; g.fillRect(560,380+k*8,150,3); }
  for(k=0;k<512;k+=32){ var gr=g.createLinearGradient(0,k,0,k+32); gr.addColorStop(0,'#8f959b'); gr.addColorStop(0.5,'#c9cdd1'); gr.addColorStop(0.92,'#787d83'); gr.addColorStop(1,'#3c4045'); g.fillStyle=gr; g.fillRect(768,k,256,32); }
  for(k=0;k<1400;k++){ g.fillStyle='rgba(40,28,18,'+(r()*0.10)+')'; g.fillRect(r()*1024,r()*512,2,2+r()*10); }
  return c;
}
function brickCanvas(){ // stands in until the photographed bricks have streamed in
  var c=canvas(256,256), g=c.getContext('2d'), r=rng(66), y,x,row=0; g.fillStyle='#5a4a40'; g.fillRect(0,0,256,256);
  for(y=0;y<256;y+=16,row++) for(x=-16+(row%2)*16;x<256;x+=32){ var v=r(); g.fillStyle='rgb('+(118+v*40|0)+','+(62+v*24|0)+','+(48+v*18|0)+')'; g.fillRect(x+1,y+1,30,14); }
  speck(g,r,256,256,1600,0.10); return c;
}
function mat(o){ o.vertexColors=true; return new THREE.MeshStandardMaterial(o); }
K.surfaces=function(){
  if(K.S) return K.S;
  var cb=clapboard(), sh=shingles(), wn=windowSheets(), st=storeSheets(), br=brickCanvas(), S=K.S={};
  function rel(c,n,k){ return canTex(K.reliefFrom(c,n,k).image,{data:true}); }
  S.siding=mat({map:canTex(cb),normalMap:rel(cb,256,2.2),roughness:0.82});
  S.roof=mat({map:canTex(sh),normalMap:rel(sh,256,2.6),roughness:0.93});
  S.brick=mat({map:canTex(br),normalMap:rel(br,256,2.0),roughness:0.92});
  /* these start on a blank picture and a flat relief, so when the real
     ones stream in nothing has to recompile */
  function blank(v){ var d=new Uint8Array([v[0],v[1],v[2],255]), t=new THREE.DataTexture(d,1,1); t.needsUpdate=true; return t; }
  var W1=blank([255,255,255]), N1=blank([128,128,255]);
  S.brickDark=mat({map:canTex(br),normalMap:N1,roughness:0.92,color:0x9a8c84}); S.block=mat({map:W1,normalMap:N1,color:0x9b9a96,roughness:0.93}); S.stucco=mat({map:W1,normalMap:N1,color:0xb7ab95,roughness:0.93});
  S.metal=mat({map:W1,normalMap:N1,color:0x8b9299,roughness:0.55,metalness:0.35}); S.roofFlat=mat({map:W1,normalMap:N1,color:0x4a4a4c,roughness:0.97}); S.conc=mat({map:W1,normalMap:N1,color:0xa6a6a4,roughness:0.93});
  S.trim=mat({color:0xffffff,roughness:0.62}); S.iron=mat({color:0xffffff,roughness:0.6,metalness:0.55});
  S.door=mat({map:canTex(doorSheet()),roughness:0.6});
  S.glass=mat({map:canTex(wn.map),emissiveMap:canTex(wn.emis),emissive:0xffffff,emissiveIntensity:1,roughness:0.10,metalness:0.05,envMapIntensity:1.25});
  S.store=mat({map:canTex(st.map),emissiveMap:canTex(st.emis),emissive:0xffffff,emissiveIntensity:1,roughness:0.12,metalness:0.05,envMapIntensity:1.1});
  S.glass.userData.nightK=1.55; S.store.userData.nightK=1.5;
  S.lamp=mat({color:0x6b6152,emissive:0xffb566,emissiveIntensity:2.4,roughness:0.4}); S.lamp.userData.nightK=3.4;
  Object.keys(S).forEach(function(k){ S[k].name='rk-'+k; });
  return S;
};
/* a frame of reference on one wall: u along it, y up, o outwards */
function Wall(B,cx,cz,half,ry){ this.B=B; this.ry=ry; this.nx=Math.sin(ry); this.nz=Math.cos(ry); this.x=cx+this.nx*half; this.z=cz+this.nz*half; this.tx=Math.cos(ry); this.tz=-Math.sin(ry); }
Wall.prototype.p=function(u,o){ return [this.x+this.tx*u+this.nx*o,this.z+this.tz*u+this.nz*o]; };
Wall.prototype.box=function(key,w,h,d,u,y,o,col,op){ var q=this.p(u,o); op=op||{}; op.ry=(op.ry||0)+this.ry; this.B.box(key,w,h,d,q[0],y,q[1],col,op); return this; };
Wall.prototype.quad=function(key,w,h,u,y,o,uv,col){ var q=this.p(u,o); this.B.quad(key,w,h,q[0],y,q[1],this.ry,uv,col); return this; };
function winUV(i){ var x=i%4, y=i>>2; return [x/4+0.004,1-(y+1)/2+0.008,(x+1)/4-0.004,1-y/2-0.008]; }
function storeUV(i){ var x=i%4, y=i>>2; return [x/4+0.002,1-(y+1)/2+0.004,(x+1)/4-0.002,1-y/2-0.004]; }
function doorUV(i){ return [i/4+0.002,0.002,(i+1)/4-0.002,0.998]; }
/* one framed window */
Wall.prototype.window=function(u,y,w,h,o){
  o=o||{}; var t=o.trim===undefined?0xf0ece2:o.trim, f=0.085, pane=o.pane===undefined?0:o.pane;
  this.quad('glass',w,h,u,y,0.03,winUV(pane));
  this.box('trim',w+f*2,f,0.10,u,y+h/2+f/2,0.05,t,{skip:'k'}); this.box('trim',f,h,0.10,u-w/2-f/2,y,0.05,t,{skip:'k'}); this.box('trim',f,h,0.10,u+w/2+f/2,y,0.05,t,{skip:'k'});
  this.box('trim',w+f*2+0.12,0.07,0.19,u,y-h/2-0.03,0.09,t,{skip:'k'});
  if(o.bars!==0){ this.box('trim',w,0.045,0.05,u,y+(o.midY||0),0.045,t,{skip:'klr'}); if(w>0.95||o.bars===2) this.box('trim',0.04,h,0.045,u,y,0.045,t,{skip:'ktb'}); }
  if(o.shutter!==undefined){ [-1,1].forEach(function(s){ this.box('trim',w*0.44,h+0.04,0.05,u+s*(w/2+f+w*0.22+0.02),y,0.03,o.shutter,{skip:'k'}); for(var k=0;k<5;k++) this.box('trim',w*0.36,0.035,0.03,u+s*(w/2+f+w*0.22+0.02),y-h/2+0.14+k*(h-0.2)/4.4,0.065,o.shutter,{skip:'k'}); },this); }
  if(o.box){ this.box('trim',w+0.1,0.16,0.22,u,y-h/2-0.17,0.13,0x5a4030,{skip:'k'}); }
  return this;
};
Wall.prototype.door=function(u,w,h,kind,col,o){
  o=o||{}; var t=o.trim===undefined?0xf0ece2:o.trim, y0=o.y0||0;
  this.quad('door',w,h,u,y0+h/2,0.035,doorUV(kind),col);
  this.box('trim',0.11,h+0.05,0.12,u-w/2-0.055,y0+h/2,0.05,t,{skip:'k'}); this.box('trim',0.11,h+0.05,0.12,u+w/2+0.055,y0+h/2,0.05,t,{skip:'k'}); this.box('trim',w+0.30,0.13,0.15,u,y0+h+0.065,0.06,t,{skip:'k'});
  return this;
};
/* plate-glass shopfront: panes w wide on a low riser */
Wall.prototype.storefront=function(u,w,y0,h,panes,tile,frame,riser){
  var rs=0.42, gw=w/panes, i, uv=storeUV(tile);
  this.box('trim',w+0.12,rs,0.16,u,y0+rs/2,0.06,riser,{skip:'k'});
  for(i=0;i<panes;i++){ var a=uv[0]+(uv[2]-uv[0])*i/panes, b=uv[0]+(uv[2]-uv[0])*(i+1)/panes; this.quad('store',gw,h-rs,u-w/2+gw*(i+0.5),y0+rs+(h-rs)/2,0.03,[a,uv[1],b,uv[3]]); }
  for(i=0;i<=panes;i++) this.box('iron',0.07,h-rs,0.12,u-w/2+gw*i,y0+rs+(h-rs)/2,0.06,frame,{skip:'k'});
  this.box('iron',w+0.1,0.09,0.14,u,y0+h,0.07,frame,{skip:'k'}); this.box('iron',w,0.045,0.08,u,y0+rs+(h-rs)*0.78,0.055,frame,{skip:'k'});
  return this;
};
Wall.prototype.awning=function(u,w,y,out,c1,c2){
  var n=Math.max(4,Math.round(w/0.5)), i, drop=out*0.48;
  for(i=0;i<n;i++){ var a=u-w/2+w*i/n, b=u-w/2+w*(i+1)/n, A=this.p(a,out), Bb=this.p(b,out), C=this.p(b,0.02), D=this.p(a,0.02), col=i%2?c1:c2;
    this.B.face('trim',[A[0],y-drop,A[1]],[Bb[0],y-drop,Bb[1]],[C[0],y,C[1]],[D[0],y,D[1]],null,col);
    this.B.face('trim',[D[0],y-0.02,D[1]],[C[0],y-0.02,C[1]],[Bb[0],y-drop-0.02,Bb[1]],[A[0],y-drop-0.02,A[1]],null,col);
    this.B.face('trim',[A[0],y-drop-0.22+(i%2)*0.03,A[1]],[Bb[0],y-drop-0.22+(i%2)*0.03,Bb[1]],[Bb[0],y-drop,Bb[1]],[A[0],y-drop,A[1]],null,col); }
  return this;
};
/* a wall lamp: gooseneck + shade + glowing bulb */
Wall.prototype.lamp=function(u,y){ this.box('iron',0.05,0.05,0.42,u,y+0.16,0.21,0x2a2d32); this.box('iron',0.26,0.10,0.26,u,y+0.10,0.42,0x2a2d32); this.box('lamp',0.18,0.035,0.18,u,y+0.035,0.42,0xffffff); return this; };
K.Wall=Wall;

/* ---- a house ---- spec: x,z,w,d (footprint), floors, ridgeX (ridge
   runs along x), face (+1/-1: front wall faces +z/-z), doorX, seed */
var SIDING=[0x9c6a54,0xd8cbb0,0x8296a6,0x8f9a80,0xc7c3ba,0xb5876a,0x74808c];
K.house=function(B,o){
  var r=rng(o.seed*7919+13), x=o.x,z=o.z,w=o.w,d=o.d, fl=o.floors||1, ph=0.34, H=ph+2.85*fl+(fl>1?0.05:0.05), brick=r()<0.28;
  var key=brick?'brick':'siding', col=brick?0xffffff:SIDING[Math.floor(r()*SIDING.length)], uv=brick?1.7:1.5;
  var trim=r()<0.7?0xf1ede3:0x3a3d42, shut=[0x2f4a3a,0x2b3b52,0x5a2a26,0x33363b][Math.floor(r()*4)], doorC=[0x7a2a22,0x2a4a5e,0x35513a,0x6b4a2c,0x25282d][Math.floor(r()*5)];
  var roofC=[0x5c5a60,0x6b5a50,0x4c545c,0x5a4640][Math.floor(r()*4)];
  B.box('conc',w+0.10,ph,d+0.10,x,ph/2,z,0x9a9894,{uv:2,skip:'tb'});
  B.box(key,w,H-ph,d,x,ph+(H-ph)/2,z,col,{uv:uv,skip:'tb'});
  if(!brick) [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(c){ B.box('trim',0.14,H-ph,0.14,x+c[0]*(w/2-0.02),ph+(H-ph)/2,z+c[1]*(d/2-0.02),trim,{skip:'tb'}); });
  if(fl>1) B.box('trim',w+0.06,0.13,d+0.06,x,ph+2.88,z,trim,{skip:''});
  /* roof: two slabs with thickness, gables filled, fascia all round */
  var ov=0.42, along=o.ridgeX?w:d, across=o.ridgeX?d:w, rise=across*(0.30+r()*0.08), hl=along/2+ov, ha=across/2+ov, drop=rise*ov/(across/2), th=0.13;
  function P(a,y,c){ return o.ridgeX?[x+a,y,z+c]:[x+c,y,z-a]; } // a along the ridge, c across
  [-1,1].forEach(function(s){
    var L=Math.hypot(ha,rise+drop), y0=H-drop, y1=H+rise;
    var q=[P(-hl*s,y0+th,ha*s),P(hl*s,y0+th,ha*s),P(hl*s,y1+th,0),P(-hl*s,y1+th,0)];
    B.face('roof',q[0],q[1],q[2],q[3],[[0,0],[hl*2/2.2,0],[hl*2/2.2,L/2.2],[0,L/2.2]],roofC);
    B.face('trim',P(hl*s,y0,ha*s),P(-hl*s,y0,ha*s),P(-hl*s,y1,0),P(hl*s,y1,0),null,0x8a8780); // soffit
    B.face('trim',P(-hl*s,y0-0.06,ha*s),P(hl*s,y0-0.06,ha*s),P(hl*s,y0+th,ha*s),P(-hl*s,y0+th,ha*s),null,trim);
    [-1,1].forEach(function(e){ var a=[P(e*hl,y0-0.05,ha*s),P(e*hl,y1-0.05,0),P(e*hl,y1+th,0),P(e*hl,y0+th,ha*s)]; if(e*s>0) B.face('trim',a[0],a[1],a[2],a[3],null,trim); else B.face('trim',a[3],a[2],a[1],a[0],null,trim); });
    /* gutter + downpipe */
    var g0=P(-hl+0.05,y0+0.02,(ha+0.06)*s), g1=P(hl-0.05,y0+0.02,(ha+0.06)*s); B.rod('trim',g0,g1,0.055,6,trim);
    var dp=P((hl-ov-0.12)*(s),0.2,(across/2+0.06)*s), dt=P((hl-ov-0.12)*(s),y0,(across/2+0.06)*s); B.rod('trim',dp,dt,0.038,6,trim);
  });
  B.rod('roof',P(-hl,H+rise+th,0),P(hl,H+rise+th,0),0.075,6,roofC);
  [-1,1].forEach(function(e){ var A=P(e*along/2,H,-across/2), C=P(e*along/2,H,across/2), T=P(e*along/2,H+rise,0), t=[[0,0],[across/uv,0],[across/uv/2,rise/uv]];
    if(e>0) B.face(key,C,A,T,null,t,col); else B.face(key,A,C,T,null,t,col); });
  /* chimney */
  if(r()<0.75){ var ca=(r()<0.5?-1:1)*(along/2-0.9), cc=across*0.14, cp=P(ca,0,cc), cy=H+rise+0.75; B.box('brick',0.72,cy-H+0.6,0.60,cp[0],(cy+H-0.6)/2,cp[2],0xffffff,{uv:1.7,skip:'tb'}); B.box('conc',0.86,0.10,0.74,cp[0],cy+0.05,cp[2],0x8a8884); B.cyl('iron',0.10,0.12,0.30,cp[0],cy+0.24,cp[2],8,0x4a3a34); }
  B.cyl('iron',0.05,0.05,0.5,P(-along*0.2,0,across*0.22)[0],H+rise*0.62,P(-along*0.2,0,across*0.22)[2],7,0x6a6d72);
  /* four walls of windows */
  var fr=o.face>0?0:Math.PI, front=new Wall(B,x,z,d/2,fr), back=new Wall(B,x,z,d/2,fr+Math.PI), left=new Wall(B,x,z,w/2,fr-Math.PI/2), right=new Wall(B,x,z,w/2,fr+Math.PI/2);
  function pane(){ var lit=r()<0.46; return lit?Math.floor(r()*4):4+Math.floor(r()*4); }
  var du=(o.doorX-x)*front.tx, f, i;
  for(f=0;f<fl;f++){
    var wy=ph+1.55+f*2.90;
    var spots=[-w*0.36,-w*0.13,w*0.13,w*0.36]; if(w<8.7) spots=[-w*0.34,0,w*0.34];
    spots.forEach(function(u){ if(f===0&&Math.abs(u-du)<1.35) return; front.window(u,wy,1.06,1.38,{trim:trim,pane:pane(),shutter:w/spots.length>2.05?shut:undefined,box:f===0&&r()<0.3}); });
    [-w*0.32,w*0.05,w*0.34].forEach(function(u){ back.window(u,wy,1.0,1.25,{trim:trim,pane:pane()}); });
    [left,right].forEach(function(W2){ [-d*0.24,d*0.24].forEach(function(u){ if(r()<0.86) W2.window(u,wy,0.98,1.30,{trim:trim,pane:pane()}); }); });
  }
  /* gable vent or attic window */
  if(!o.ridgeX) [front,back].forEach(function(W3){ if(rise>1.6) W3.window(0,H+rise*0.36,0.62,0.66,{trim:trim,pane:pane(),bars:1}); });
  /* porch: slab, posts, little roof, lamp by the door */
  front.door(du,0.98,2.06,r()<0.6?0:1,doorC,{trim:trim,y0:ph});
  var pw=2.7, pd=1.45, py=ph+2.55, pc=front.p(du,pd/2);
  front.box('conc',pw,ph,pd,du,ph/2,pd/2,0xa3a19c,{uv:2,skip:'bk'}); front.box('conc',1.5,ph*0.5,0.34,du,ph*0.25,pd+0.17,0xa3a19c,{uv:2,skip:'bk'});
  [-1,1].forEach(function(s){ front.box('trim',0.12,py-ph,0.12,du+s*(pw/2-0.12),ph+(py-ph)/2,pd-0.12,trim,{skip:'tb'}); front.box('trim',0.05,0.06,pd-0.2,du+s*(pw/2-0.12),ph+0.86,pd/2,trim); for(i=0;i<6;i++) front.box('trim',0.035,0.80,0.035,du+s*(pw/2-0.12),ph+0.44,0.16+i*0.20,trim,{skip:'tb'}); });
  front.box('trim',pw+0.16,0.16,pd+0.10,du,py+0.08,pd/2+0.03,trim);
  var q0=front.p(du-pw/2-0.18,pd+0.2), q1=front.p(du+pw/2+0.18,pd+0.2), q2=front.p(du+pw/2+0.18,0.02), q3=front.p(du-pw/2-0.18,0.02);
  B.face('roof',[q0[0],py+0.17,q0[1]],[q1[0],py+0.17,q1[1]],[q2[0],py+0.62,q2[1]],[q3[0],py+0.62,q3[1]],[[0,0],[1.4,0],[1.4,0.75],[0,0.75]],roofC);
  [[-1,q0,q3],[1,q1,q2]].forEach(function(e){ var a=[e[1][0],py+0.17,e[1][1]], b=[e[2][0],py+0.17,e[2][1]], c=[e[2][0],py+0.62,e[2][1]]; if(e[0]>0) B.face('trim',a,b,c,null,null,trim); else B.face('trim',b,a,c,null,null,trim); });
  front.box('lamp',0.12,0.20,0.12,du+0.86,ph+1.72,0.09,0xffffff); front.box('iron',0.15,0.03,0.15,du+0.86,ph+1.84,0.09,0x25282d);
  front.box('conc',0.80,0.03,0.46,du,ph+0.016,0.32,0x6a5a48);
  var lp=front.p(du+0.86,0.4);
  return {porch:[lp[0],ph+1.72,lp[1]],posts:[front.p(du-pw/2+0.12,pd-0.12),front.p(du+pw/2-0.12,pd-0.12)],H:H+rise};
};
/* ---- roof gear, shared by shops and towers ---- */
K.roofGear=function(B,x,z,w,d,y,seed,big){
  var r=rng(seed*31+7), i;
  var n=big?3:2; for(i=0;i<n;i++){ var ax=x+(r()-0.5)*(w-2.6), az=z+(r()-0.5)*(d-2.4), s=0.8+r()*0.5;
    B.box('metal',1.25*s,0.72*s,1.0*s,ax,y+0.12+0.36*s,az,0xc9ccd0); B.box('iron',1.30*s,0.10,1.05*s,ax,y+0.06,az,0x3a3d42); B.cyl('iron',0.33*s,0.33*s,0.07,ax,y+0.15+0.72*s,az,12,0x2a2d32);
    B.box('iron',1.26*s,0.05,0.02,ax,y+0.12+0.50*s,az+0.505*s,0x4a4d52); B.box('iron',1.26*s,0.05,0.02,ax,y+0.12+0.34*s,az+0.505*s,0x4a4d52); }
  for(i=0;i<(big?4:3);i++){ var vx=x+(r()-0.5)*(w-1.4), vz=z+(r()-0.5)*(d-1.4), vh=0.4+r()*0.6; B.cyl('metal',0.09,0.09,vh,vx,y+vh/2,vz,8,0xb8bcc0); B.cyl('metal',0.17,0.13,0.12,vx,y+vh+0.05,vz,8,0xb8bcc0); }
  if(big){
    var bx=x-w*0.22, bz=z+d*0.16; B.box('brick',2.4,2.3,2.2,bx,y+1.15,bz,0xd8d0c8,{uv:1.7,skip:'b'}); B.box('conc',2.6,0.14,2.4,bx,y+2.37,bz,0x8a8884); new Wall(B,bx,bz,1.1,0).door(0,0.9,2.0,2,0x7a8088,{trim:0x4a4d52});
    var a0=[x+w*0.30,y,z-d*0.30]; B.rod('iron',a0,[a0[0],y+3.4,a0[2]],0.035,5,0x8a8f95); [1.7,2.3,2.9].forEach(function(q,k){ B.rod('iron',[a0[0]-0.55+k*0.12,y+q,a0[2]],[a0[0]+0.55-k*0.12,y+q,a0[2]],0.018,4,0x8a8f95); });
  }
};
K.waterTank=function(B,x,z,y){
  var i; for(i=0;i<4;i++){ var a=i/4*6.283+0.785, px=x+Math.cos(a)*0.95, pz=z+Math.sin(a)*0.95; B.rod('iron',[px,y,pz],[px,y+2.1,pz],0.07,6,0x3a3d42); var b=(i+1)/4*6.283+0.785; B.rod('iron',[px,y+0.3,pz],[x+Math.cos(b)*0.95,y+1.9,z+Math.sin(b)*0.95],0.03,5,0x3a3d42); }
  B.cyl('iron',1.35,1.35,0.12,x,y+2.15,z,14,0x3a3d42); B.cyl('trim',1.28,1.34,2.3,x,y+3.35,z,18,0x7a5a40); for(i=0;i<4;i++) B.cyl('iron',1.37,1.37,0.05,x,y+2.5+i*0.58,z,18,0x2f3237,{open:true}); B.cyl('roof',0.05,1.50,0.95,x,y+4.95,z,16,0x5a5450);
};
/* ---- a tower ---- spec: x,z,w,d,h, fac (0-3 facade key), front ry,
   shops: tiles for the street floor, escape: true for a fire escape */
K.tower=function(B,o){
  var r=rng(o.seed*977+5), x=o.x,z=o.z,w=o.w,d=o.d,h=o.h, g=3.9, key='facade'+o.fac, base=o.fac===0?'brick':(o.fac===1?'brickDark':'conc');
  var stone=[0xb9aa98,0x8f8478,0xb4b6b8,0x6a7078][o.fac], tw=17.5, th=19.5;
  B.box(key,w,h-g,d,x,g+(h-g)/2,z,0xffffff,{uv:tw,uvy:th,uo:Math.floor(r()*7)/7,skip:'tb'});
  B.box(base,w+0.12,g,d+0.12,x,g/2,z,o.fac>1?0x9a9da0:0xffffff,{uv:o.fac>1?3:1.7,skip:'tb'});
  B.box('conc',w+0.46,0.34,d+0.46,x,g+0.05,z,stone); B.box('conc',w+0.24,0.55,d+0.24,x,0.27,z,stone,{skip:'b'});
  /* cornice: three stepped courses, then a parapet round a flat roof */
  B.box('conc',w+0.30,0.30,d+0.30,x,h-0.55,z,stone); B.box('conc',w+0.62,0.24,d+0.62,x,h-0.22,z,stone); B.box('conc',w+0.92,0.20,d+0.92,x,h+0.02,z,stone);
  [[0,d/2+0.2,w+0.8,0.3],[0,-d/2-0.2,w+0.8,0.3],[w/2+0.2,0,0.3,d+0.2],[-w/2-0.2,0,0.3,d+0.2]].forEach(function(q){ B.box(base,q[2],0.75,q[3],x+q[0],h+0.48,z+q[1],o.fac>1?0x9a9da0:0xffffff,{uv:1.7,skip:'b'}); B.box('conc',q[2]+0.06,0.08,q[3]+0.06,x+q[0],h+0.89,z+q[1],stone); });
  B.box('roofFlat',w+0.1,0.06,d+0.1,x,h+0.13,z,0xffffff,{uv:3,skip:'b'});
  K.roofGear(B,x,z,w,d,h+0.16,o.seed,true); if(o.tank) K.waterTank(B,x+w*0.20,z+d*0.10,h+0.16);
  /* street floor */
  var F=new Wall(B,x,z,d/2+0.06,o.front), fw=w; if(Math.abs(Math.sin(o.front))>0.5){ F=new Wall(B,x,z,w/2+0.06,o.front); fw=d; }
  var tiles=o.shops||[3,5], unit=(fw-2.2)/tiles.length, aw=[[0xa3322c,0xece6d6],[0x1f5e70,0xece6d6],[0xb87424,0x2a2c30],[0x2f5a3c,0xece6d6]];
  tiles.forEach(function(t,i){ var u=-fw/2+0.35+unit*(i+0.5); F.storefront(u,unit-0.7,0.08,2.75,Math.max(2,Math.round(unit/1.5)),t,0x24272b,[0x3a2a22,0x26333a,0x3a3d42,0x2c3a30][(i+o.seed)%4]); if(t!==6) F.awning(u,unit-0.5,3.42,1.15,aw[(i+o.seed)%4][0],aw[(i+o.seed)%4][1]); });
  F.door(fw/2-0.95,1.05,2.35,1,[0x3a2620,0x22343c,0x2e3034,0x24382c][o.seed%4],{trim:stone}); F.box('conc',1.7,0.12,0.6,fw/2-0.95,0.06,0.3,stone,{skip:'b'}); F.lamp(fw/2-0.95,2.75);
  for(var i=1;i<tiles.length;i++) F.box(base,0.5,3.0,0.16,-fw/2+0.35+unit*i,1.55,0.05,0xffffff,{uv:1.7,skip:'k'});
  /* fire escape: landings, rails, stairs that switch back */
  if(o.escape){ var ew=3.3, eu=o.escapeU===undefined?-fw*0.18:o.escapeU, fl=3.25, ic=0x2b2e33, y, n=0;
    for(y=g+0.55;y<h-2.2;y+=fl,n++){
      F.box('iron',ew,0.05,1.05,eu,y,0.62,ic); [-1,1].forEach(function(s){ F.box('iron',0.05,0.05,1.0,eu+s*ew/2,y+0.95,0.62,ic); F.box('iron',0.045,0.95,0.045,eu+s*ew/2,y+0.48,1.12,ic,{skip:'tb'}); F.box('iron',0.05,0.55,0.05,eu+s*(ew/2-0.1),y-0.25,0.35,ic,{rx:-0.75}); });
      F.box('iron',ew,0.05,0.05,eu,y+0.95,1.12,ic); F.box('iron',ew,0.035,0.035,eu,y+0.50,1.12,ic); for(i=1;i<9;i++) F.box('iron',0.022,0.95,0.022,eu-ew/2+ew*i/9,y+0.48,1.12,ic,{skip:'tb'});
      if(y+fl<h-2.2){ var s2=n%2?1:-1, A=F.p(eu-s2*ew*0.36,0.85), D=F.p(eu+s2*ew*0.36,0.85); [0,0.44].forEach(function(o2){ var a=F.p(eu-s2*ew*0.36,0.62+o2), b=F.p(eu+s2*ew*0.36,0.62+o2); B.rod('iron',[a[0],y+0.05,a[1]],[b[0],y+fl,b[1]],0.026,4,ic); }); for(i=1;i<9;i++){ var t2=i/9; F.box('iron',0.20,0.025,0.42,eu-s2*ew*0.36+s2*ew*0.72*t2,y+fl*t2,0.84,ic); } }
    }
  }
  /* window air conditioners + drainpipes on the plain sides */
  var S1=new Wall(B,x,z,(fw===w?w:d)/2,o.front+Math.PI/2); S1.box('iron',0.12,h-0.8,0.12,((fw===w?d:w)/2-0.4),h/2,0.08,0x4a4640,{skip:'tb'});
  return {lamp:F.p(fw/2-0.95,0.42)};
};

/* where the windows are in a facade picture: glass shines, brick doesn't */
K.glossFrom=function(img,n){
  var c=canvas(n,n), g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(img,0,0,n,n); var id=g.getImageData(0,0,n,n), d=id.data;
  for(var i=0;i<d.length;i+=4){ var R=d[i],G=d[i+1],B=d[i+2], lum=(R*0.3+G*0.59+B*0.11), glass=B>R*1.12&&lum<150?1:0, v=glass?26:236; d[i]=d[i+1]=d[i+2]=v; }
  g.putImageData(id,0,0); return canTex(c,{data:true});
};
/* paint on a wall that has seen some weather */
K.mural=function(w,h,draw,seed){
  var c=canvas(w,h), g=c.getContext('2d'), r=rng(seed||5), i; draw(g,w,h); g.globalCompositeOperation='destination-out';
  for(i=0;i<w*h/90;i++){ g.fillStyle='rgba(0,0,0,'+(r()*0.35)+')'; g.fillRect(r()*w,r()*h,1+r()*5,1+r()*3); }
  for(i=0;i<h;i+=h/26){ g.fillStyle='rgba(0,0,0,0.20)'; g.fillRect(0,i,w,1.6); }
  g.globalCompositeOperation='source-over'; var t=canTex(c); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({map:t,transparent:true,opacity:0.92,roughness:0.95,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
};
/* ---- Main Street shops ---- spec: x,z,w,h,d, front ry, kind */
K.shop=function(B,o){
  var x=o.x,z=o.z,w=o.w,h=o.h,d=o.d, k=o.kind, key=k==='tires'?'brickDark':(k==='market'?'brick':'block'), uv=1.7, i;
  var tint=k==='gas'?0xe6e4de:0xffffff, cap=k==='gas'?0xb23028:0x8a857c;
  B.box(key,w,h,d,x,h/2,z,tint,{uv:uv,skip:'tb'}); B.box('conc',w+0.10,0.42,d+0.10,x,0.21,z,0x8e8c88,{uv:2,skip:'tb'});
  B.box('roofFlat',w-0.2,0.06,d-0.2,x,h+0.03,z,0xffffff,{uv:3,skip:'b'});
  [[0,d/2-0.08,w+0.1,0.32],[0,-d/2+0.08,w+0.1,0.32],[w/2-0.08,0,0.32,d],[-w/2+0.08,0,0.32,d]].forEach(function(q){ B.box(key,q[2],0.62,q[3],x+q[0],h+0.30,z+q[1],tint,{uv:uv,skip:'b'}); B.box('conc',q[2]+0.10,0.10,q[3]+0.10,x+q[0],h+0.65,z+q[1],cap); });
  K.roofGear(B,x,z,w,d,h+0.06,o.seed||1,false);
  var F=new Wall(B,x,z,d/2,o.front), L=new Wall(B,x,z,w/2,o.front-Math.PI/2), R=new Wall(B,x,z,w/2,o.front+Math.PI/2), Bk=new Wall(B,x,z,d/2,o.front+Math.PI), lamps=[];
  if(k==='tires'){
    [-w*0.33,-w*0.07].forEach(function(u){ F.door(u,3.0,2.95,3,0xc9ced2,{trim:0x3a3d42}); F.box('iron',3.3,0.10,0.5,u,0.02,0.2,0x3a3d42); F.lamp(u,3.35); lamps.push(F.p(u,0.42)); [-1,1].forEach(function(s){ F.box('iron',0.16,0.9,0.16,u+s*1.72,0.45,0.35,0xd8a01e); }); });
    F.storefront(w*0.29,4.3,0.05,2.75,3,0,0x24272b,0x3a2f28); F.door(w*0.29+2.75,0.0001,0.0001,1,0xffffff); F.lamp(w*0.29,3.2); lamps.push(F.p(w*0.29,0.42));
    for(i=0;i<4;i++) for(var q=0;q<4+(i%2);q++){ var tp=F.p(w*0.135+(i%2)*0.02,0.55+0*i), a=F.p(-w*0.47+(i>1?0.72:0),0.5+(i%2)*0.72); (K.tyreSpots=K.tyreSpots||[]).push([a[0],0.122+q*0.242,a[1],1,q*1.3+i]); }
  } else if(k==='market'){
    F.storefront(-w*0.26,5.2,0.05,2.75,3,1,0x2c4a38,0x24382c); F.storefront(w*0.29,4.4,0.05,2.75,3,1,0x2c4a38,0x24382c); F.door(w*0.05,1.15,2.5,1,0x2f5a42,{trim:0x24382c}); F.lamp(w*0.05,2.95); lamps.push(F.p(w*0.05,0.42));
    F.awning(-w*0.26,5.4,3.30,1.35,0x2f6a48,0xeee8d8); F.awning(w*0.29,4.6,3.30,1.35,0x2f6a48,0xeee8d8);
    /* produce out front */
    var fruit=[0xd8402a,0xf0a020,0x7ab53a,0xe8d040,0xa03a6a]; for(i=0;i<5;i++){ var u=-w*0.26-2.0+i*1.0; F.box('trim',0.90,0.52,0.62,u,0.26,0.62,0x7a5636); F.box('trim',0.94,0.16,0.66,u,0.60,0.62,0x94693f); for(q=0;q<9;q++){ var fp=F.p(u-0.28+(q%3)*0.28,0.42+Math.floor(q/3)*0.20); B.geo('trim',K._ball||(K._ball=new THREE.IcosahedronGeometry(0.115,1)),new THREE.Matrix4().makeTranslation(fp[0],0.72,fp[1]),fruit[i]); } }
  } else {
    F.storefront(-w*0.16,4.2,0.05,2.25,3,2,0x9aa0a6,0xa32c26); F.door(w*0.29,1.05,2.2,1,0xe8e8e6,{trim:0x9aa0a6}); F.box('trim',w+0.06,0.26,0.05,0,h-0.30,0.02,0xb23028); F.lamp(w*0.29,2.55); lamps.push(F.p(w*0.29,0.42));
  }
  /* the plain sides: pipes, meters, a service door, high windows */
  [L,R].forEach(function(S,j){ S.box('iron',0.11,h,0.11,-d/2+0.45,h/2,0.07,0x5a554c,{skip:'tb'}); S.box('metal',0.42,0.62,0.16,d/2-0.9,1.35,0.08,0xb0b4b8); S.box('iron',0.05,1.0,0.05,d/2-0.9,0.55,0.08,0x5a554c); if(j) S.window(d*0.12,h-1.15,1.1,0.55,{trim:0x3a3d42,pane:5,bars:2}); });
  Bk.door(w*0.25,1.0,2.1,2,0x6a7078,{trim:0x3a3d42}); Bk.lamp(w*0.25,2.5); [-w*0.30,-w*0.08].forEach(function(u){ Bk.window(u,h-1.2,1.3,0.6,{trim:0x3a3d42,pane:4,bars:2}); });
  return {lamps:lamps.map(function(q){ return [q[0],q[1]]; }),sides:{L:L,R:R},top:h+0.7};
};
/* a row of cars' worth of clutter: crate stacks, pallets, cones */
K.clutter=function(B,x,z,ry,seed){
  var r=rng(seed), W2=new Wall(B,x,z,0,ry), i; for(i=0;i<3;i++) W2.box('trim',0.62,0.42,0.42,i*0.68-0.7,0.22,0,[0x7a5a38,0x8a6a44,0x6a4c30][i],{ry:(r()-0.5)*0.4}); W2.box('trim',0.62,0.42,0.42,-0.36,0.64,0,0x82623e,{ry:0.2}); for(i=0;i<5;i++) W2.box('trim',1.15,0.03,0.10,1.4,0.10+0*i,-0.4+i*0.2,0x8a744e);
};

/* ================= THE SHOP ITSELF =================
   Same walls, same five openings, same height as before - it used to be
   seven dark grey boxes. x -13.4..13.4, z -10.4..10.4, front at +z. */
K.garage=function(B){
  var i, F=new Wall(B,0,0,10.2,0), L=new Wall(B,0,0,13.2,-Math.PI/2), R=new Wall(B,0,0,13.2,Math.PI/2), Bk=new Wall(B,0,0,10.2,Math.PI);
  var piers=[[-12.575,0.85],[-7.5,0.7],[-2.5,0.7],[2.5,0.7],[7.5,0.7],[12.575,0.85]], lamps=[];
  /* front: brick piers on concrete feet, steel band above the doors */
  piers.forEach(function(p,k){
    B.box('brick',p[1],3.9,0.36,p[0],1.95,10.2,0xe6dcd4,{uv:1.7,skip:'tb'});
    var pw=k===0||k===5?1.02:0.56, px=k===0?-12.86:(k===5?12.86:p[0]);
    B.box('brick',pw,3.98,0.24,px,1.99,10.46,0xf4eae2,{uv:1.7,skip:'bk'}); B.box('conc',pw+0.10,0.46,0.34,px,0.23,10.48,0x8e8c88,{uv:1.6,skip:'bk'}); B.box('conc',pw+0.10,0.10,0.30,px,3.98,10.47,0xb5b2ab,{skip:'k'});
    B.cyl('trim',0.075,0.075,0.92,px,0.46,10.86,10,0xe0a81e); B.cyl('iron',0.078,0.078,0.10,px,0.66,10.86,10,0x17181a); // bollards
  });
  B.box('metal',26.75,1.36,0.36,0,4.58,10.2,0x4a525b,{uv:1.5,skip:'tb'}); B.box('metal',26.75,1.30,0.06,0,4.60,10.41,0x58616b,{uv:1.5,skip:'k'});
  B.box('iron',26.90,0.10,0.24,0,3.93,10.45,0x2a2e33); B.box('trim',26.95,0.16,0.46,0,5.42,10.30,0xb9bcc0); B.box('iron',26.85,0.07,0.38,0,5.30,10.32,0x2a2e33);
  /* a raised centre behind the sign, the way old shopfronts do it */
  B.box('metal',10.6,0.92,0.34,0,5.88,10.16,0x4a525b,{uv:1.5,skip:'b'}); B.box('trim',10.8,0.13,0.50,0,6.38,10.18,0xb9bcc0); [-5.38,5.38].forEach(function(x){ B.box('trim',0.12,0.94,0.42,x,5.87,10.18,0xb9bcc0); });
  /* gooseneck lamps over every pier */
  [-7.5,-2.5,2.5,7.5].forEach(function(u){ F.box('iron',0.05,0.05,0.62,u,4.24,0.55,0x23262b); F.box('iron',0.30,0.12,0.30,u,4.16,0.86,0x23262b); F.box('lamp',0.20,0.035,0.20,u,4.085,0.86,0xffffff); lamps.push([u,4.0,11.05]); });
  /* sides and back: painted block over a dark dado, steel posts, high windows */
  function flank(W,len){
    W.box('block',len,1.30,0.34,0,0.65,0,0x5b6068,{uv:2.0,skip:'tb'}); W.box('block',len,3.95,0.34,0,3.27,0,0xb9b3a6,{uv:2.0,skip:'tb'}); W.box('trim',len,0.09,0.36,0,1.32,0.01,0xe0a030,{skip:''});
    var n=Math.round(len/4.2), k; for(k=0;k<=n;k++) W.box('metal',0.24,5.2,0.16,-len/2+0.14+k*(len-0.28)/n,2.6,0.24,0x565e68,{uv:1.5,skip:'tb'});
    for(k=0;k<n;k++) if(k%2===0||n<6) W.window(-len/2+0.14+(k+0.5)*(len-0.28)/n,4.05,2.0,0.85,{trim:0x33383e,pane:(k*3+1)%4,bars:2});
    W.box('trim',len+0.3,0.16,0.44,0,5.42,0.06,0xb9bcc0); W.box('iron',len+0.2,0.07,0.38,0,5.30,0.06,0x2a2e33);
  }
  flank(L,20.7); flank(R,20.7); flank(Bk,26.7);
  [[L,-8.7],[R,8.7]].forEach(function(q){ q[0].box('iron',0.13,5.2,0.13,q[1],2.6,0.33,0x3a3d42,{skip:'tb'}); q[0].box('iron',0.17,0.10,0.20,q[1],1.5,0.32,0x2a2d31); });
  R.box('metal',0.70,1.05,0.26,-3.4,1.75,0.30,0x9aa0a6); R.box('iron',0.06,1.2,0.06,-3.4,0.60,0.28,0x3a3d42); R.door(4.2,1.05,2.15,2,0x7a828a,{trim:0x2a2e33}); R.lamp(4.2,2.45); L.box('metal',1.35,1.05,0.75,2.1,0.62,0.62,0xb4b8bc); L.box('iron',0.95,0.06,0.02,2.1,0.80,1.00,0x4a4d52); L.box('iron',0.95,0.06,0.02,2.1,0.58,1.00,0x4a4d52);
  Bk.door(-6,1.1,2.2,2,0x5a6169,{trim:0x2a2e33}); Bk.lamp(-6,2.55);
  /* roof: gravel, a row of skylights over the bays, the machinery */
  B.box('roofFlat',26.7,0.30,20.9,0,5.35,0,0xffffff,{uv:3,skip:'b'});
  [-10,-5,0,5,10].forEach(function(x){ B.box('iron',2.7,0.26,1.7,x,5.60,-1.4,0x3a3f45,{skip:'b'}); B.box('glass',2.45,0.06,1.45,x,5.75,-1.4,0x9fb4c8); });
  K.roofGear(B,0,-6.2,22,5.4,5.5,91,false); B.cyl('metal',0.42,0.42,0.75,8.4,5.86,4.4,14,0xb8bcc0); B.cyl('metal',0.62,0.30,0.30,8.4,6.38,4.4,14,0xb8bcc0);
  /* the frame that carries the roof sign */
  [-4.6,-1.55,1.55,4.6].forEach(function(x){ B.rod('iron',[x,5.45,8.2],[x,8.75,8.2],0.055,6,0x3a3f45); B.rod('iron',[x,5.45,6.6],[x,7.9,8.15],0.040,5,0x3a3f45); });
  [6.65,8.70].forEach(function(y){ B.rod('iron',[-4.9,y,8.2],[4.9,y,8.2],0.05,6,0x3a3f45); });
  return lamps;
};
/* the big roof sign: tube letters over painted steel */
K.roofSign=function(){
  function draw(lit){ var c=canvas(1024,256), g=c.getContext('2d'); g.lineJoin='round'; g.textAlign='center'; g.textBaseline='middle';
    if(!lit){ g.clearRect(0,0,1024,256); }
    else { g.fillStyle='#000'; g.fillRect(0,0,1024,256); }
    function word(t,x,y,px,face,tube,core){ g.font='italic 800 '+px+'px "Barlow Condensed","Arial Narrow",sans-serif';
      if(!lit){ g.lineWidth=20; g.strokeStyle='#14161a'; g.strokeText(t,x+5,y+6); g.lineWidth=14; g.strokeStyle='#d9d4c8'; g.strokeText(t,x,y); g.fillStyle=face; g.fillText(t,x,y); }
      g.lineWidth=lit?9:7; g.strokeStyle=lit?tube:'#fff2dc'; g.strokeText(t,x,y); if(lit){ g.lineWidth=3; g.strokeStyle=core; g.strokeText(t,x,y); } }
    word('AUTO',262,122,206,'#7a1a14','#ff5a34','#ffe6d0'); word('DREAM',700,122,206,'#12395c','#2fb4ff','#e2f6ff');
    g.lineCap='round'; g.lineWidth=lit?7:9; g.strokeStyle=lit?'#ffb83c':'#c98a20'; g.beginPath(); g.moveTo(70,232); g.lineTo(954,232); g.stroke();
    return c; }
  var col=canTex(draw(false)), em=canTex(draw(true)); [col,em].forEach(function(t){ t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping; });
  var m=new THREE.MeshStandardMaterial({map:col,emissiveMap:em,emissive:0xffffff,emissiveIntensity:1.6,alphaTest:0.4,roughness:0.5,side:THREE.DoubleSide}); m.name='rk-roofsign';
  m.userData.redraw=function(){ col.image=draw(false); em.image=draw(true); col.needsUpdate=em.needsUpdate=true; };
  return m;
};
/* outside face of a sectional roll-up door */
K.rollDoor=function(){
  if(K._rd) return K._rd; var W=512,H=464, c=canvas(W,H), g=c.getContext('2d'), hc=canvas(W,H), h=hc.getContext('2d'), ec=canvas(W,H), e=ec.getContext('2d'), r=rng(44), i,k, n=5, sh=H/n;
  var gr=g.createLinearGradient(0,0,0,H); gr.addColorStop(0,'#a9adb0'); gr.addColorStop(1,'#8b8f93'); g.fillStyle=gr; g.fillRect(0,0,W,H); h.fillStyle='#808080'; h.fillRect(0,0,W,H); e.fillStyle='#000'; e.fillRect(0,0,W,H);
  for(i=0;i<n;i++){ var y=i*sh; g.fillStyle='rgba(20,22,26,0.75)'; g.fillRect(0,y+sh-4,W,4); g.fillStyle='rgba(255,255,255,0.35)'; g.fillRect(0,y,W,2); h.fillStyle='#202020'; h.fillRect(0,y+sh-5,W,5);
    for(k=0;k<4;k++){ var x=k*W/4+14, w=W/4-28, yy=y+16, hh=sh-36;
      if(i===1){ g.fillStyle='#23272c'; g.fillRect(x-4,yy-4,w+8,hh+8); var wg=g.createLinearGradient(0,yy,0,yy+hh); wg.addColorStop(0,'#46525e'); wg.addColorStop(1,'#1f262d'); g.fillStyle=wg; g.fillRect(x,yy,w,hh); h.fillStyle='#404040'; h.fillRect(x-4,yy-4,w+8,hh+8);
        var lg=e.createLinearGradient(0,yy,0,yy+hh); lg.addColorStop(0,'#ffdba0'); lg.addColorStop(1,'#b8823e'); e.fillStyle=lg; e.fillRect(x,yy,w,hh); e.fillStyle='rgba(0,0,0,0.55)'; for(var q=0;q<3;q++) e.fillRect(x+r()*w*0.8,yy+hh*(0.45+r()*0.3),w*(0.08+r()*0.2),hh); }
      else { g.fillStyle='rgba(255,255,255,0.10)'; g.fillRect(x,yy,w,hh); g.strokeStyle='rgba(30,34,38,0.45)'; g.lineWidth=2; g.strokeRect(x,yy,w,hh); g.strokeStyle='rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(x+2,yy+hh-1); g.lineTo(x+w-1,yy+hh-1); g.lineTo(x+w-1,yy+2); g.stroke(); h.fillStyle='#a0a0a0'; h.fillRect(x,yy,w,hh); h.fillStyle='#8a8a8a'; h.fillRect(x+7,yy+7,w-14,hh-14); } } }
  for(i=0;i<260;i++){ g.fillStyle='rgba('+(r()<0.5?'40,38,36,':'235,235,232,')+(r()*0.10)+')'; g.fillRect(r()*W,H*0.45+r()*H*0.55,1+r()*26,1+r()*2); }
  for(i=0;i<16;i++){ var rx=r()*W, ry=r()*H*0.8, rl=20+r()*70, rg=g.createLinearGradient(0,ry,0,ry+rl); rg.addColorStop(0,'rgba(90,66,44,0.22)'); rg.addColorStop(1,'rgba(90,66,44,0)'); g.fillStyle=rg; g.fillRect(rx,ry,2+r()*4,rl); }
  for(i=0;i<W;i+=26){ g.fillStyle=(i/26)%2?'#1c1d20':'#d8a21e'; g.beginPath(); g.moveTo(i,H); g.lineTo(i+13,H-13); g.lineTo(i+39,H-13); g.lineTo(i+26,H); g.fill(); }
  var m=new THREE.MeshStandardMaterial({map:canTex(c),normalMap:canTex(K.reliefFrom(hc,512,3.0).image,{data:true}),emissiveMap:canTex(ec),emissive:0xffffff,emissiveIntensity:0.8,roughness:0.52,metalness:0.35}); m.name='rk-rolldoor'; m.userData.nightK=1.1;
  return (K._rd=m);
};
/* the wall round the edge of town: block panels between posts */
K.wallRun=function(B,x1,z1,x2,z2,h){
  var L=Math.hypot(x2-x1,z2-z1), ry=Math.atan2(-(z2-z1),x2-x1), cx=(x1+x2)/2, cz=(z1+z2)/2, n=Math.max(1,Math.round(L/6)), i;
  B.box('block',L,h-0.16,0.26,cx,(h-0.16)/2,cz,0xa39e93,{uv:2.0,ry:ry,skip:'tb'}); B.box('conc',L,0.30,0.32,cx,0.15,cz,0x77756f,{uv:2,ry:ry,skip:'tb'}); B.box('conc',L+0.04,0.12,0.38,cx,h-0.10,cz,0xb4b1a8,{uv:2,ry:ry,skip:''});
  for(i=0;i<=n;i++){ var t=i/n, px=x1+(x2-x1)*t, pz=z1+(z2-z1)*t; B.box('block',0.46,h+0.10,0.46,px,(h+0.10)/2,pz,0x8f8a80,{uv:2.0,ry:ry,skip:'b'}); B.box('conc',0.58,0.10,0.58,px,h+0.14,pz,0xb4b1a8,{ry:ry}); }
};
/* ================= TRAFFIC CARS =================
   Every ordinary car on the street, built in-engine: a lofted body
   with cut wheel arches, real glass with pillars, wrap-round lamps,
   mirrors, seams and alloy wheels. One function, nine body styles;
   the numbers below are the drawings. Local +z is the nose.
     zA cowl  zB/zC front/rear edge of the roof  zD foot of the rear glass */
var CARS=K.carSpecs={
  sedan :{W:1.82,L:4.70,H:1.45,wb:2.72,wr:0.330,sill:0.21,nose:0.70,cowl:0.93,belt:0.95,deck:1.03,zA:1.02,zB:0.30,zC:-0.86,zD:-1.52,tum:0.20,pil:[-0.24],win:[0.72,-1.16],wheel:'alloy'},
  taxi  :{W:1.90,L:5.05,H:1.49,wb:2.90,wr:0.340,sill:0.22,nose:0.76,cowl:0.97,belt:0.98,deck:1.05,zA:1.06,zB:0.42,zC:-0.90,zD:-1.44,tum:0.18,pil:[-0.20],win:[0.78,-1.12],wheel:'steel'},
  cop   :{W:1.90,L:5.05,H:1.49,wb:2.90,wr:0.345,sill:0.22,nose:0.76,cowl:0.97,belt:0.98,deck:1.05,zA:1.06,zB:0.42,zC:-0.90,zD:-1.44,tum:0.18,pil:[-0.20],win:[0.78,-1.12],wheel:'steel'},
  hatch :{W:1.78,L:4.12,H:1.47,wb:2.56,wr:0.320,sill:0.21,nose:0.72,cowl:0.95,belt:0.96,deck:1.00,zA:0.96,zB:0.28,zC:-1.16,zD:-1.80,tum:0.19,pil:[-0.22],win:[0.66,-1.24],wheel:'alloy'},
  wagon :{W:1.84,L:4.80,H:1.50,wb:2.76,wr:0.330,sill:0.22,nose:0.71,cowl:0.94,belt:0.96,deck:1.00,zA:1.04,zB:0.32,zC:-1.70,zD:-2.16,tum:0.18,pil:[-0.22,-1.10],win:[0.74,-1.86],wheel:'alloy',rails:1},
  suv   :{W:1.94,L:4.76,H:1.80,wb:2.78,wr:0.385,sill:0.33,nose:0.94,cowl:1.13,belt:1.12,deck:1.16,zA:1.00,zB:0.44,zC:-1.80,zD:-2.18,tum:0.16,pil:[-0.18,-1.08],win:[0.72,-1.92],wheel:'alloy',rails:1,clad:1},
  van   :{W:1.98,L:5.05,H:2.06,wb:3.05,wr:0.350,sill:0.27,nose:0.90,cowl:1.16,belt:1.18,deck:1.20,zA:1.72,zB:1.02,zC:-2.34,zD:-2.44,tum:0.10,pil:[],win:[1.42,0.42],wheel:'steel',clad:1},
  coupe :{W:1.86,L:4.56,H:1.29,wb:2.64,wr:0.345,sill:0.18,nose:0.64,cowl:0.86,belt:0.88,deck:0.95,zA:0.88,zB:0.14,zC:-0.66,zD:-1.52,tum:0.22,pil:[],win:[0.58,-0.78],wheel:'sport',lip:1},
  pickup:{W:1.98,L:5.30,H:1.80,wb:3.20,wr:0.390,sill:0.34,nose:0.95,cowl:1.11,belt:1.10,deck:1.12,zA:1.20,zB:0.70,zC:-0.42,zD:-0.54,tum:0.15,pil:[],win:[0.92,-0.32],wheel:'alloy',bed:1,clad:1}
};
function keyed(keys,z){ // smooth curve through [z,y] pairs, z descending
  if(z>=keys[0][0]) return keys[0][1];
  for(var i=0;i<keys.length-1;i++) if(z<=keys[i][0]&&z>=keys[i+1][0]){ var t=(keys[i][0]-z)/(keys[i][0]-keys[i+1][0]||1); t=t*t*(3-2*t)*0.6+t*0.4; return keys[i][1]+(keys[i+1][1]-keys[i][1])*t; }
  return keys[keys.length-1][1];
}
/* vertices + faces with a material each; normals are smoothed across
   the whole shell first, then split, so paint and glass still meet
   as one continuous surface */
function Shell(){ this.v=[]; this.f=[]; }
Shell.prototype.add=function(x,y,z){ this.v.push([x,y,z]); return this.v.length-1; };
Shell.prototype.quad=function(a,b,c,d,m){ this.f.push([a,b,c,d,m]); };
Shell.prototype.into=function(B){
  var V=this.v, N=V.map(function(){ return [0,0,0]; }), map={}, i, k;
  var id=V.map(function(p,j){ var key=Math.round(p[0]*2e3)+'_'+Math.round(p[1]*2e3)+'_'+Math.round(p[2]*2e3); if(map[key]===undefined) map[key]=j; return map[key]; });
  this.f.forEach(function(f){ var a=V[f[0]],b=V[f[1]],c=V[f[2]],d=V[f[3]];
    var u=[c[0]-a[0],c[1]-a[1],c[2]-a[2]], w=[d[0]-b[0],d[1]-b[1],d[2]-b[2]], n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
    for(k=0;k<4;k++){ var q=N[id[f[k]]]; q[0]+=n[0]; q[1]+=n[1]; q[2]+=n[2]; } });
  var seen={};
  this.f.forEach(function(f){ var b=B._b(f[4]), S=seen[f[4]]||(seen[f[4]]={}), ix=[];
    for(k=0;k<4;k++){ var j=f[k]; if(S[j]===undefined){ var p=V[j], n=N[id[j]], l=Math.hypot(n[0],n[1],n[2])||1; S[j]=b.v++; b.p.push(p[0],p[1],p[2]); b.n.push(n[0]/l,n[1]/l,n[2]/l); b.u.push(p[2]*0.4,p[1]*0.4); b.c.push(1,1,1); } ix.push(S[j]); }
    if(ix[0]!==ix[1]&&ix[1]!==ix[2]) b.i.push(ix[0],ix[1],ix[2]); b.i.push(ix[0],ix[2],ix[3]); });
};
function carBody(kind){
  var S=CARS[kind], hw=S.W/2, half=S.L/2, zE=half-0.17, B=new Batch(), i,j,r,c,sd;
  var R=S.wr+0.062, ax=S.wb/2, paint='paint', low=S.clad?'plastic':paint;
  var hood=[[half,S.nose-0.05],[half-0.17,S.nose-0.02],[half-0.55,S.nose+0.06],[S.zA+0.18,S.cowl-0.035],[S.zA,S.cowl]];
  var rear=S.bed?[[S.zD,S.belt],[-half,S.belt]]:[[S.zD,Math.max(S.belt,S.deck-0.03)],[-half+0.45,S.deck],[-half+0.17,S.deck-0.03],[-half,S.deck-0.05]];
  function top(z){ return z>=S.zA?keyed(hood,z):(z<=S.zD?keyed(rear,z):S.cowl+(Math.max(S.belt,S.deck-0.03)-S.cowl)*(S.zA-z)/(S.zA-S.zD)); }
  function plan(z){ var t=Math.max(0,(Math.abs(z)-(half-1.05))/1.05); return 1-(z>0?0.125:0.085)*Math.pow(t,2.1); }
  function arch(z){ var d=Math.min(Math.abs(z-ax),Math.abs(z+ax)); return d<R?S.wr+Math.sqrt(R*R-d*d):0; }
  /* stations: an even walk plus exact ones round each arch and at the cabin's edges */
  var zs=[], add=function(z){ if(z<=zE&&z>=-zE) zs.push(z); };
  for(i=0;i<=30;i++) add(zE-(2*zE)*i/30);
  [ax,-ax].forEach(function(a){ for(var q=-90;q<=90;q+=15) add(a+Math.sin(q*Math.PI/180)*R); add(a+R+0.012); add(a-R-0.012); });
  [S.zA,S.zD,zE-0.20,-zE+0.17].forEach(add); if(S.bed){ add(S.zD-0.07); add(-half+0.20); }
  zs.sort(function(a,b){ return b-a; }); zs=zs.filter(function(z,k){ return k===0||zs[k-1]-z>0.011; });
  var TOPX=[1,0.945,0.74,0.48,0.22,0];
  function rowsY(z){ var t=top(z), b=S.sill, m=b+(t-b)*0.34, Y=[b,b+0.07,m,b+(t-b)*0.60,t-0.185,t-0.050,t], a=arch(z); return a?Y.map(function(y,k){ return Math.max(y,Math.min(a+k*0.010,t-(6-k)*0.006)); }):Y; }
  function rowsX(z){ var p=plan(z), X=[hw-0.075,hw-0.022,hw-0.006,hw,hw-0.020,hw-0.050,hw-0.088], a=arch(z), d=Math.min(Math.abs(z-ax),Math.abs(z+ax)), fl=0.020*Math.exp(-Math.pow(Math.max(0,d-R)/0.10,2)); return X.map(function(x,k){ return x*p+(a||d<R+0.25?fl*(k<4?1:0.35):0); }); }
  var sh=new Shell(), rings=zs.map(function(z){
    var Y=rowsY(z), X=rowsX(z), ring={z:z,s:{}};
    [1,-1].forEach(function(sd){ var L=[]; for(r=0;r<7;r++) L.push(sh.add(sd*X[r],Y[r],z)); ring.s[sd]=L; });
    /* across the top, right to left */
    var t=Y[6], bedIn=S.bed&&z<S.zD-0.05&&z>-half+0.19, T=[]; ring.t=T;
    var cols=TOPX.concat(TOPX.slice(0,5).reverse().map(function(q){ return -q; }));
    cols.forEach(function(q,k){ var u=Math.abs(q), y=t+0.030*(1-u*u)*(z>S.zA||z<S.zD?1:0); if(S.bed&&z<S.zD-0.02){ y=t; if(bedIn&&u<0.93) y=t-0.46; }
      T.push(k===0?ring.s[1][6]:(k===cols.length-1?ring.s[-1][6]:sh.add(X[6]*q,y,z))); });
    return ring;
  });
  for(i=0;i<rings.length-1;i++){
    var A=rings[i], C=rings[i+1], zm=(A.z+C.z)/2;
    for(r=0;r<6;r++) [1,-1].forEach(function(sd){
      var m=r===0?low:(r===1&&S.clad?'plastic':paint);
      if(kind==='cop'&&r>0&&zm<S.win[0]+0.05&&zm>S.win[1]-0.04&&!arch(zm)) m='white';
      if(r===4&&zm>zE-0.20) m='head'; if(r===4&&zm<-zE+0.17&&!S.bed) m='tail';
      var a=A.s[sd][r], b=A.s[sd][r+1], c2=C.s[sd][r+1], d=C.s[sd][r];
      if(sd>0) sh.quad(a,d,c2,b,m); else sh.quad(d,a,b,c2,m);
    });
    var inCab=zm<S.zA&&zm>S.zD, nT=A.t.length;
    for(c=0;c<nT-1;c++) sh.quad(A.t[c],C.t[c],C.t[c+1],A.t[c+1],inCab?'plastic':(S.bed&&zm<S.zD-0.05&&zm>-half+0.19&&c>0&&c<nT-2?'plastic':paint));
  }
  /* nose and tail: a panel that bulges out from the end station */
  [1,-1].forEach(function(e){
    var ring=e>0?rings[0]:rings[rings.length-1], Y=rowsY(ring.z), X=rowsX(ring.z), U=TOPX.concat(TOPX.slice(0,5).reverse().map(function(q){ return -q; }));
    var bul=e>0?[0.09,0.145,0.17,0.17,0.145,0.075,0.012]:[0.07,0.13,0.165,0.165,0.13,0.09,0.018], G=[];
    for(r=0;r<7;r++) G.push(U.map(function(u,k){ if(k===0) return ring.s[1][r]; if(k===U.length-1) return ring.s[-1][r]; return sh.add(u*X[r],Y[r]+(r===6?0.030*(1-u*u):0)*(S.bed&&e<0?0:1),e*(zE+bul[r]*(1-Math.pow(Math.abs(u),2.6)))); }));
    var n=U.length;
    for(r=0;r<6;r++) for(c=0;c<n-1;c++){
      var um=Math.abs((U[c]+U[c+1])/2), m=r===0?'plastic':paint;
      if(e>0){ if(r===4&&um>0.46) m='head'; else if((r===3||r===4)&&um<0.48) m='plastic'; else if(r===1&&um<0.80) m='plastic'; else if(S.clad&&r===1) m='plastic'; }
      else { if(r===4&&um>0.46) m='tail'; else if(r===1&&um<0.70) m='plastic'; else if(S.clad&&r<2) m='plastic'; }
      if(e>0) sh.quad(G[r][c+1],G[r][c],G[r+1][c],G[r+1][c+1],m); else sh.quad(G[r][c],G[r][c+1],G[r+1][c+1],G[r+1][c],m);
    }
    for(c=0;c<n-1;c++){ if(e>0) sh.quad(G[6][c],ring.t[c],ring.t[c+1],G[6][c+1],paint); else sh.quad(ring.t[c],G[6][c],G[6][c+1],ring.t[c+1],paint); }
  });
  sh.into(B);
  /* the glasshouse */
  var gh=new Shell(), gz=[], push=function(z){ gz.push(z); }, H=S.H;
  for(i=0;i<=6;i++) push(S.zA+(S.zB-S.zA)*i/6); for(i=1;i<=6;i++) push(S.zB+(S.zC-S.zB)*i/6); for(i=1;i<=6;i++) push(S.zC+(S.zD-S.zC)*i/6);
  S.win.forEach(push); S.pil.forEach(function(z){ push(z+0.040); push(z-0.040); });
  gz.sort(function(a,b){ return b-a; }); gz=gz.filter(function(z,k){ return k===0||gz[k-1]-z>0.004; });
  function roof(z){
    if(z>S.zB){ var a=(S.zA-z)/(S.zA-S.zB); return top(S.zA)+0.004+(H-0.052-top(S.zA))*Math.pow(a,0.90); }
    if(z<S.zC){ var b=(z-S.zD)/(S.zC-S.zD); return top(S.zD)+0.004+(H-0.060-top(S.zD))*Math.pow(Math.max(0,b),S.zC-S.zD>0.3?0.82:0.55); }
    var m=(z-S.zC)/(S.zB-S.zC); return H-0.052*Math.pow(m,3)-0.060*Math.pow(1-m,3);
  }
  var RX=[1,0.90,0.62,0.32,0,-0.32,-0.62,-0.90,-1];
  var gr=gz.map(function(z){
    var yb=top(Math.min(S.zA,Math.max(S.zD,z)))-0.012, yr=roof(z), wb=rowsX(z)[6]-0.012, span=H-yb, wt=function(y){ return wb-S.tum*Math.pow(Math.max(0,(y-yb)/span),1.15); };
    var ys=[yb,yb+0.034,yb+0.034+(yr-0.075-yb-0.034)*0.5,yr-0.075,yr-0.016]; for(var k=1;k<5;k++) ys[k]=Math.max(ys[k-1]+0.0006,Math.min(ys[k],yr-0.0006*(5-k)));
    var g={z:z,s:{}}; [1,-1].forEach(function(sd){ g.s[sd]=ys.map(function(y,k){ return gh.add(sd*(wt(y)-(k===4?0.014:0)),y,z); }); });
    var xr=wt(ys[4])-0.014, slope=z>S.zB?1:(z<S.zC?-1:0);
    g.t=RX.map(function(u,k){ if(k===0) return g.s[1][4]; if(k===RX.length-1) return g.s[-1][4]; return gh.add(u*xr,yr+0.030*(1-u*u),z+(slope?slope*0.075*(1-u*u)*(slope>0?1:0.6):0)); });
    return g;
  });
  for(i=0;i<gr.length-1;i++){
    var A2=gr[i], C2=gr[i+1], z2=(A2.z+C2.z)/2, ws=z2>S.zB, rw=z2<S.zC, open=z2<S.win[0]&&z2>S.win[1];
    S.pil.forEach(function(p){ if(Math.abs(z2-p)<0.04) open=false; });
    var pillar=z2<S.win[0]&&z2>S.win[1]&&!open;
    for(r=0;r<4;r++) [1,-1].forEach(function(sd){
      var m=r===0?'plastic':(r===3?paint:(open?'glass':(pillar?'plastic':paint)));
      var a=A2.s[sd][r], b=A2.s[sd][r+1], c3=C2.s[sd][r+1], d=C2.s[sd][r]; if(sd>0) gh.quad(a,d,c3,b,m); else gh.quad(d,a,b,c3,m); });
    for(c=0;c<RX.length-1;c++){ var edge=c===0||c===RX.length-2, m2=kind==='cop'&&!ws&&!rw?'white':paint; if((ws||rw)&&!edge) m2='glass'; if(kind==='van'&&rw) m2=(c>0&&c<RX.length-2&&c!==3&&c!==4)&&z2>S.zD+0.018&&z2<S.zC-0.012?'glass':paint; gh.quad(A2.t[c],C2.t[c],C2.t[c+1],A2.t[c+1],m2); }
  }
  gh.into(B);
  /* ---- the small things ---- */
  function side(fn){ fn(1); fn(-1); }
  var ink=0xffffff;
  /* wheel wells + floor */
  side(function(sd){ [ax,-ax].forEach(function(a){
    var xo=hw*plan(a)-0.052, xi=hw-0.40, rr=R+0.002, P=[[a-rr,S.sill-0.03]], q; for(q=0;q<=12;q++) P.push([a-Math.cos(q/12*Math.PI)*rr,Math.min(top(a-Math.cos(q/12*Math.PI)*rr)-0.035,S.wr+Math.sin(q/12*Math.PI)*rr)]); P.push([a+rr,S.sill-0.03]);
    for(q=0;q<P.length-1;q++){ var u=P[q], w=P[q+1], A0=[sd*xo,u[1],u[0]], B0=[sd*xo,w[1],w[0]], C0=[sd*xi,w[1],w[0]], D0=[sd*xi,u[1],u[0]]; B.face('plastic',A0,D0,C0,B0,null,ink); B.face('plastic',A0,B0,C0,D0,null,ink); }
    var wt=Math.min(S.wr+rr,Math.min(top(a-rr),top(a+rr))-0.04), wb0=S.sill-0.03; B.box('plastic',0.02,wt-wb0,2*rr,sd*xi,(wt+wb0)/2,a,ink);
  }); });
  B.box('plastic',S.W-0.30,0.10,S.L-0.55,0,S.sill+0.04,0,ink);
  /* seams: doors, bonnet, boot */
  var doors=S.pil.length&&kind!=='van'?[S.win[0]+0.05,S.pil[0],S.pil[1]!==undefined?S.pil[1]:S.win[1]+0.10]:[S.win[0]+0.05,S.win[1]-(kind==='coupe'?0.02:0.04)];
  if(kind==='van') doors.push(-0.72);
  doors.forEach(function(z){ var Y=rowsY(z), X=rowsX(z), z0=z; side(function(sd){ for(r=1;r<6;r++){ var a=[sd*(X[r]+0.0025),Y[r],z0-0.007], b=[sd*(X[r]+0.0025),Y[r],z0+0.007], c4=[sd*(X[r+1]+0.0025),Y[r+1],z0+0.007], d=[sd*(X[r+1]+0.0025),Y[r+1],z0-0.007]; if(sd>0) B.face('plastic',b,a,d,c4,null,ink); else B.face('plastic',a,b,c4,d,null,ink); } }); });
  doors.slice(0,-1).forEach(function(z,k){ var hz=(k+1<doors.length?doors[k+1]:z-0.9)+0.17; if(kind==='van'&&k===1) hz=doors[2]+0.2; var X=rowsX(hz), y=rowsY(hz)[5]-0.085; side(function(sd){ B.box(S.clad?'plastic':'paint',0.030,0.026,0.155,sd*(X[4]+0.012),y,hz,ink); }); });
  side(function(sd){ var zf=zE+0.115, Y0=rowsY(zE), y=(Y0[4]+Y0[5])/2; [0.80,0.62].forEach(function(u,k){ var x=sd*u*rowsX(zE)[4], z=zE+(0.145+0.075)/2*(1-Math.pow(u,2.6))+0.004, tilt=-Math.atan2(0.07,0.135); B.cyl('dark',0.050,0.050,0.012,x,y,z,16,ink,{rx:Math.PI/2+tilt}); B.cyl('eye',0.039,0.039,0.020,x,y,z+0.002,16,ink,{rx:Math.PI/2+tilt}); }); });
  /* a rub strip and a bright line under the glass on the plainer ones */
  if(!S.clad&&kind!=='coupe'&&kind!=='cop') side(function(sd){ B.box('plastic',0.016,0.045,S.wb-2*R-0.06,sd*(hw+0.004),S.sill+(S.belt-S.sill)*0.50,0,ink); });
  /* mirrors */
  side(function(sd){ var mz=S.zA-0.36, my=S.belt+0.085, mx=rowsX(mz)[6]; B.box('plastic',0.12,0.035,0.05,sd*(mx+0.03),my-0.03,mz,ink); var mg=new THREE.SphereGeometry(0.5,14,10); mg.scale(0.205,0.140,0.150); var mp=mg.attributes.position; for(var q=0;q<mp.count;q++) if(mp.getZ(q)<-0.028) mp.setZ(q,-0.028); mg.computeVertexNormals(); var mm=new THREE.Matrix4().makeRotationY(-sd*0.14); mm.setPosition(sd*(mx+0.135),my+0.025,mz); B.geo('paint',mg,mm,ink); mg.dispose(); B.box('chrome',0.150,0.092,0.006,sd*(mx+0.137),my+0.025,mz-0.031,ink,{ry:-sd*0.14}); });
  /* grille bars, badge, plates, exhaust, wipers, aerial */
  var gy=(rowsY(zE)[3]+rowsY(zE)[4])/2; for(i=0;i<3;i++) B.box('chrome',S.W*0.36,0.014,0.02,0,gy-0.05+i*0.055,half-0.012,ink); B.box('chrome',0.10,0.055,0.02,0,rowsY(zE)[5]-0.055,half-0.035,ink);
  B.box('plate',0.50,0.125,0.012,0,rowsY(-zE)[3]+0.03,-half+0.000,ink); B.box('plate',0.50,0.125,0.012,0,rowsY(zE)[2]-0.02,half+0.008,ink);
  B.cyl('chrome',0.030,0.030,0.14,-S.W*0.27,S.sill+0.030,-half+0.115,12,ink,{rx:Math.PI/2}); if(kind==='coupe'){ B.cyl('chrome',0.036,0.036,0.14,S.W*0.27,S.sill+0.045,-half+0.075,14,ink,{rx:Math.PI/2}); B.cyl('chrome',0.036,0.036,0.14,-S.W*0.27,S.sill+0.045,-half+0.075,14,ink,{rx:Math.PI/2}); }
  [0.30,-0.28].forEach(function(x){ B.rod('plastic',[x,S.cowl+0.030,S.zA+0.055],[x-0.42,S.cowl+0.060,S.zA-0.02],0.008,4,ink); });
  if(kind!=='van') B.rod('plastic',[0,S.H+0.02,S.zC+0.14],[0,S.H+0.10,S.zC+0.02],0.010,4,ink);
  /* seats + dash so the cabin isn't empty */
  [0.38,-0.38].forEach(function(x){ var sz=S.zB-0.52, top0=Math.min(S.belt+0.31,S.H-0.32); B.box('plastic',0.46,0.52,0.12,x,top0-0.26,sz-0.08,ink,{rx:-0.12}); B.box('plastic',0.24,0.13,0.09,x,top0+0.075,sz-0.11,ink); }); if(!S.bed&&kind!=='van'&&kind!=='coupe') B.box('plastic',S.W-0.62,0.34,0.12,0,S.belt+0.04,S.zC+0.26,ink,{rx:-0.14});
  /* per-style kit */
  if(S.rails) side(function(sd){ var rx=hw-S.tum-0.150; B.rod('chrome',[sd*rx,S.H+0.045,S.zB-0.16],[sd*rx,S.H+0.045,S.zC+0.18],0.018,6,ink); [S.zB-0.16,(S.zB+S.zC)/2,S.zC+0.18].forEach(function(z){ B.box('plastic',0.035,0.06,0.09,sd*rx,S.H+0.012,z,ink); }); });
  if(S.lip) B.box('paint',S.W*0.78,0.028,0.20,0,S.deck+0.045,-half+0.27,ink,{rx:-0.20});
  if(kind==='pickup'){ B.box('plastic',S.W-0.40,0.09,0.12,0,S.belt+0.05,S.zD-0.10,ink); side(function(sd){ B.box('chrome',0.05,0.05,1.7,sd*(hw-0.15),S.belt+0.03,S.zD-1.05,ink); }); }
  if(kind==='van'){ side(function(sd){ B.box('plastic',0.012,0.012,2.5,sd*(hw+0.002),S.belt-0.10,-0.95,ink); }); B.box('plastic',0.012,1.30,0.012,0,1.30,-half+0.012,ink); }
  if(kind==='hatch'||kind==='wagon'||kind==='suv') B.box('paint',S.W*0.66,0.030,0.22,0,S.H-0.030,S.zC-0.10,ink,{rx:0.10});
  if(kind==='taxi'){ B.box('lamp',0.62,0.17,0.24,0,S.H+0.12,-0.12,ink); B.box('plastic',0.70,0.035,0.30,0,S.H+0.030,-0.12,ink); }
  if(kind==='cop'){ B.box('plastic',1.18,0.045,0.26,0,S.H+0.030,-0.12,ink); B.box('copR',0.52,0.095,0.24,0.31,S.H+0.10,-0.12,ink); B.box('copB',0.52,0.095,0.24,-0.31,S.H+0.10,-0.12,ink); B.box('chrome',0.10,0.085,0.22,0,S.H+0.095,-0.12,ink);
    side(function(sd){ B.box('plastic',0.055,0.46,0.055,sd*0.34,0.56,half+0.075,ink); }); [0.40,0.70].forEach(function(y){ B.box('plastic',0.92,0.045,0.045,0,y,half+0.085,ink); }); B.cyl('chrome',0.075,0.075,0.09,hw-0.04,S.belt+0.16,S.zA-0.10,12,ink,{rx:Math.PI/2}); }
  var out={}; Object.keys(B.k).forEach(function(k){ out[k]=B.geometry(k); });
  return out;
}
/* wheels: a proper tyre section and a dished rim, shared by every car */
function lathe(B,key,pts,seg,x0){ var g=new THREE.LatheGeometry(pts.map(function(p){ return new THREE.Vector2(p[0],p[1]); }),seg); g.rotateZ(-Math.PI/2); if(x0) g.translate(x0,0,0); B.geo(key,g,null,0xffffff); g.dispose(); }
function wheelGeo(style,R){
  var B=new Batch(), w=style==='sport'?0.245:0.215, h=w/2, r0=R*(style==='sport'?0.70:0.645), i;
  lathe(B,'tire',[[r0,-h+0.012],[r0+0.020,-h],[R-0.045,-h],[R-0.012,-h+0.022],[R,-h+0.052],[R,h-0.052],[R-0.012,h-0.022],[R-0.045,h],[r0+0.020,h],[r0,h-0.012]],28);
  /* +x is the outside of the wheel; y in the lathe runs along it */
  lathe(B,'rim',[[r0+0.004,h-0.004],[r0-0.014,h-0.002],[r0-0.024,h-0.022],[r0-0.034,h-0.075],[r0-0.040,-h*0.4]],28);
  lathe(B,'dark',[[r0-0.035,h-0.105],[0.02,h-0.120]],24);
  lathe(B,'disc',[[R*0.50,h-0.085],[R*0.50,h-0.070],[R*0.20,h-0.070]],22);
  function spoke(a,ww,wo,xx,depth){ var c=Math.cos(a), s=Math.sin(a), p=function(rad,off,x){ return [x,c*rad-s*off,s*rad+c*off]; }, ri=R*0.10, ro=r0-0.018, xi=xx+0.004, xo=xx-0.010;
    B.face('rim',p(ri,-ww,xi),p(ro,-wo,xo),p(ro,wo,xo),p(ri,ww,xi)); B.face('rim',p(ri,-ww,xi-depth),p(ro,-wo,xo-depth),p(ro,-wo,xo),p(ri,-ww,xi)); B.face('rim',p(ri,ww,xi),p(ro,wo,xo),p(ro,wo,xo-depth),p(ri,ww,xi-depth)); }
  if(style==='steel'){ lathe(B,'rim',[[r0-0.030,h-0.050],[r0-0.052,h-0.030],[R*0.42,h-0.042],[R*0.30,h-0.016],[R*0.16,h-0.010],[0.001,h-0.010]],24); for(i=0;i<10;i++){ var a=i/10*6.283; B.cyl('dark',0.017,0.017,0.012,h-0.028,Math.cos(a)*R*0.52,Math.sin(a)*R*0.52,8,0xffffff,{rz:Math.PI/2}); } }
  else { var n=style==='sport'?10:5; for(i=0;i<n;i++) spoke(i/n*6.283,style==='sport'?0.016:0.034,style==='sport'?0.013:0.026,h-0.020,0.036); lathe(B,'rim',[[R*0.185,h-0.055],[R*0.175,h-0.012],[R*0.10,h-0.004],[0.001,h-0.004]],18); }
  for(i=0;i<5;i++){ var b=i/5*6.283+0.6; B.cyl('dark',0.0095,0.0095,0.012,h-0.004,Math.cos(b)*R*0.135,Math.sin(b)*R*0.135,6,0xffffff,{rz:Math.PI/2}); }
  return {tire:B.geometry('tire'),rim:B.geometry('rim'),dark:B.geometry('dark'),disc:B.geometry('disc')};
}
var carCache={}, wheelCache={}, CM=null;
function carMats(){
  if(CM) return CM;
  var pc=canvas(256,64), g=pc.getContext('2d'); g.fillStyle='#eceae2'; g.fillRect(0,0,256,64); g.fillStyle='#2456a6'; g.fillRect(0,0,256,13); g.fillStyle='#fff'; g.font='700 10px "Barlow Condensed",sans-serif'; g.textAlign='center'; g.fillText('T E X A S',128,10); g.fillStyle='#1a1c22'; g.font='700 40px "Barlow Condensed","Arial Narrow",sans-serif'; g.fillText('DRM 4821',128,54);
  g.fillStyle='#fff'; g.fillRect(0,56,4,8);
  function M(o){ return new THREE.MeshStandardMaterial(o); }
  CM={trim:fuseMat(M({map:canTex(pc),envMapIntensity:1.0})),
    glass:new THREE.MeshPhysicalMaterial({color:0x0d1216,roughness:0.045,metalness:0,transparent:true,opacity:0.70,envMapIntensity:1.5,clearcoat:0.5,clearcoatRoughness:0.03}),
    lamp:M({color:0x3a2f1c,emissive:0xffc56a,emissiveIntensity:1.5,roughness:0.4})};
  Object.keys(CM).forEach(function(k){ CM[k].name='rk-car-'+k; });
  return CM;
}
function decal(text,bg,fg,w,h,checks){
  var c=canvas(w,h), g=c.getContext('2d'); if(bg){ g.fillStyle=bg; g.fillRect(0,0,w,h); }
  if(checks) for(var x=0;x<w;x+=h/4) for(var y=0;y<2;y++){ g.fillStyle=((x/(h/4)+y)%2)?'#16171a':'#f2e8cf'; g.fillRect(x,h-h/2+y*h/4,h/4,h/4); }
  if(text){ g.fillStyle=fg; g.font='800 '+Math.round(h*(checks?0.46:0.84))+'px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(text,w/2,checks?h*0.25:h*0.54); }
  var t=canTex(c); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping; return t;
}
/* Several flat-coloured parts in one mesh, so a whole car is about ten
   draws: each vertex carries its own colour, roughness and metalness.
   mask 1 = the part takes the material's own colour (alloys, paint). */
function fuse(parts){
  var P=[],N=[],T=[],A=[],S=[],I=[],v=0;
  parts.forEach(function(q){ var g=q.g; if(!g) return; var p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv,c=new THREE.Color(q.c===undefined?0xffffff:q.c),k,ix=g.index;
    for(k=0;k<p.count;k++){ P.push(p.getX(k),p.getY(k),p.getZ(k)); N.push(n.getX(k),n.getY(k),n.getZ(k)); if(q.uv||!u) T.push(0.004,0.02); else T.push(u.getX(k),u.getY(k)); A.push(c.r,c.g,c.b); S.push(q.mask||0,q.r===undefined?0.6:q.r,q.m||0); }
    if(ix) for(k=0;k<ix.count;k++) I.push(ix.getX(k)+v); else for(k=0;k<p.count;k++) I.push(k+v); v+=p.count; });
  var o=new THREE.BufferGeometry(); o.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); o.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); o.setAttribute('uv',new THREE.Float32BufferAttribute(T,2));
  o.setAttribute('aC',new THREE.Uint8BufferAttribute(A.map(function(x){ return Math.round(Math.sqrt(Math.min(1,Math.max(0,x)))*255); }),3,true)); o.setAttribute('aS',new THREE.Uint8BufferAttribute(S.map(function(x){ return Math.round(Math.min(1,x)*255); }),3,true));
  o.setIndex(I); o.computeBoundingSphere(); return o;
}
function fuseMat(m){
  m.onBeforeCompile=function(sh){
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 aC; attribute vec3 aS; varying vec3 vFC; varying vec3 vFS;').replace('#include <begin_vertex>','#include <begin_vertex>\nvFC=aC*aC; vFS=aS;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vFC; varying vec3 vFS;')
      .replace('#include <map_fragment>','vec3 ownC=diffuseColor.rgb; diffuseColor.rgb=mix(vFC,ownC,vFS.x);\n#include <map_fragment>')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(vFS.y,roughnessFactor,vFS.x);')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(vFS.z,metalnessFactor,vFS.x);');
  };
  m.customProgramCacheKey=function(){ return 'rkFuse1'; };
  return m;
}
K.fuse=fuse; K.fuseMat=fuseMat;
var TRIM={plastic:{c:0x101113,r:0.62,m:0.05},dark:{c:0x0b0c0d,r:0.7,m:0.3},chrome:{c:0xc9ced4,r:0.18,m:1},white:{c:0xe9ebee,r:0.34,m:0.1},plate:{r:0.5}};
function carParts(kind){
  if(carCache[kind]) return carCache[kind];
  var S=CARS[kind], B=carBody(kind), wk=S.wheel+'|'+S.wr, W=wheelCache[wk], o={};
  if(!W){ var w=wheelGeo(S.wheel,S.wr); W=wheelCache[wk]=fuse([{g:w.tire,c:0x0d0d0e,r:0.93,uv:1},{g:w.dark,c:0x0b0c0d,r:0.7,m:0.3,uv:1},{g:w.disc,c:0x8f959c,r:0.34,m:0.9,uv:1},{g:w.rim,mask:1,uv:1}]); }
  o.wheel=W; o.paint=B.paint; o.glass=B.glass; o.tail=B.tail; o.lamp=B.lamp; o.copR=B.copR; o.copB=B.copB;
  o.trim=fuse(Object.keys(TRIM).filter(function(k){ return B[k]; }).map(function(k){ var t=TRIM[k]; return {g:B[k],c:t.c,r:t.r,m:t.m,uv:k!=='plate'}; }));
  o.head=fuse([{g:B.head,c:0x9fa8b0,r:0.10,m:0.55,uv:1},{g:B.eye,mask:1,uv:1}]);
  /* the lens colour lives in the fuse; the glow only comes from the eyes */
  return (carCache[kind]=o);
}
/* one car: {body, spinWheels, wheelFL, wheelFR, headMat, tailMat, lightMats, spec} */
K.buildCar=function(kind,color,o){
  o=o||{}; var S=CARS[kind]||CARS.sedan, C=carParts(CARS[kind]?kind:'sedan'), M=carMats(), g=new THREE.Group();
  var paint=o.flat?new THREE.MeshStandardMaterial({color:color,metalness:0.25,roughness:0.36,envMapIntensity:1.05}):new THREE.MeshPhysicalMaterial({color:color,metalness:0.20,roughness:0.38,clearcoat:0.85,clearcoatRoughness:0.06,envMapIntensity:1.05});
  paint.name='paint';
  var rim=fuseMat(new THREE.MeshStandardMaterial({color:S.wheel==='steel'?0x9ba0a6:0xb9bfc6,roughness:0.30,metalness:0.85,envMapIntensity:1.05})); rim.name='rim';
  var head=fuseMat(new THREE.MeshStandardMaterial({color:0xf2f6ff,emissive:0xf4f6ff,emissiveIntensity:0.55,roughness:0.10,metalness:0.2,envMapIntensity:1.35})); head.name='rk-car-head';
  var fm=head.onBeforeCompile; head.onBeforeCompile=function(sh,r){ fm(sh,r); sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=mix(0.10,1.0,vFS.x);'); }; head.customProgramCacheKey=function(){ return 'rkFuse1h'; };
  var tail=new THREE.MeshStandardMaterial({color:0x8a0f10,emissive:0xff1e14,emissiveIntensity:0.35,roughness:0.18,metalness:0.05,envMapIntensity:1.1}); tail.name='rk-car-tail';
  var mats={paint:paint,head:head,tail:tail,glass:M.glass,trim:M.trim,lamp:M.lamp}, lights=null;
  if(kind==='cop'){ lights=[new THREE.MeshStandardMaterial({color:0x3a0a0a,emissive:0xff2a20,emissiveIntensity:2.6,roughness:0.25}),new THREE.MeshStandardMaterial({color:0x0a0a3a,emissive:0x2a5cff,emissiveIntensity:2.6,roughness:0.25})]; mats.copR=lights[0]; mats.copB=lights[1]; }
  ['paint','trim','head','tail','lamp','copR','copB','glass'].forEach(function(k){ if(!C[k]||!mats[k]) return; var m=new THREE.Mesh(C[k],mats[k]); m.castShadow=k==='paint'||k==='trim'; m.name='car-'+k; if(k==='glass') m.renderOrder=5; g.add(m); });
  /* signwriting: both doors in one mesh */
  if(kind==='cop'||kind==='taxi'){
    var dg=C.decal; if(!dg){ var DB=new Batch(), dw=(kind==='cop'?1.50:1.60)/2, dh=(kind==='cop'?0.35:0.40)/2, dx=S.W/2+0.007, dy=0.71, dz=0.12;
      DB.face('d',[dx,dy-dh,dz+dw],[dx,dy-dh,dz-dw],[dx,dy+dh,dz-dw],[dx,dy+dh,dz+dw],null,0xffffff); DB.face('d',[-dx,dy-dh,dz-dw],[-dx,dy-dh,dz+dw],[-dx,dy+dh,dz+dw],[-dx,dy+dh,dz-dw],null,0xffffff); dg=C.decal=DB.geometry('d'); }
    var dk=kind==='cop'?'_pol':'_cab'; if(!K[dk]) K[dk]=new THREE.MeshStandardMaterial({map:kind==='cop'?decal('POLICE',null,'#12151b',512,128):decal('CITY CAB','rgba(0,0,0,0)','#1a1b1e',512,128,true),transparent:true,roughness:0.4,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    var dm=new THREE.Mesh(dg,K[dk]); dm.renderOrder=1; g.add(dm);
  }
  var spins=[], fl=null, fr=null;
  [[1,1],[-1,1],[1,-1],[-1,-1]].forEach(function(p){
    var steer=new THREE.Group(), spin=new THREE.Group(), t=new THREE.Mesh(C.wheel,rim); steer.position.set(p[0]*(S.W/2-0.125),S.wr,p[1]*S.wb/2); steer.add(spin); spin.add(t); if(p[0]<0) t.rotation.y=Math.PI; t.castShadow=true; t.name='car-wheel';
    g.add(steer); spins.push(spin); if(p[1]>0){ if(p[0]>0) fl=steer; else fr=steer; }
  });
  return {body:g,spinWheels:spins,wheelFL:fl,wheelFR:fr,headMat:head,tailMat:tail,lightMats:lights,spec:S};
};

/* ================= STATIC BATCHING =================
   The town was over a thousand separate little boxes and tubes, each
   one its own trip to the graphics chip. Anything that never moves is
   poured into a few meshes per 64 m square: plain-coloured parts share
   one material (colour, gloss and metal travel with the vertices),
   everything else is joined with whatever wears the same material.
   Nothing about the picture changes. */
function plainMat(m){
  return m.type==='MeshStandardMaterial'&&!m.map&&!m.normalMap&&!m.roughnessMap&&!m.metalnessMap&&!m.emissiveMap&&!m.alphaMap&&!m.aoMap&&!m.bumpMap&&!m.lightMap&&!m.envMap&&
    !m.transparent&&m.opacity===1&&!m.alphaTest&&m.side===THREE.FrontSide&&!m.flatShading&&!m.vertexColors&&!m.wireframe&&m.depthWrite&&m.depthTest&&!m.polygonOffset&&m.colorWrite&&
    m.emissive.getHex()===0&&!Object.prototype.hasOwnProperty.call(m,'onBeforeCompile')&&!m.userData.dynamic;
}
var fuseMats={};
function fusedMaterial(env){ var ek=env.toFixed(1); if(!fuseMats[ek]){ fuseMats[ek]=fuseMat(new THREE.MeshStandardMaterial({color:0xffffff,envMapIntensity:+ek})); fuseMats[ek].name='rk-static'; } return fuseMats[ek]; }
function poolable(n){
  if(!n.isMesh||n.isInstancedMesh||n.isSkinnedMesh||Array.isArray(n.material)||n.children.length||!n.geometry) return false;
  var g=n.geometry, a=g.attributes; return !!(a.position&&a.normal)&&!g.morphAttributes.position&&!n.material.isShaderMaterial&&!n.userData.live;
}
/* join a list of meshes that share (or can share) one material; "to"
   turns world space into the space of the group that will hold them */
function pour(list,fused,to){
  var nv=0, ni=0, v=new THREE.Vector3(), nm=new THREE.Matrix3(), mt=new THREE.Matrix4(), m0=list[0].material;
  list.forEach(function(n){ var g=n.geometry; nv+=g.attributes.position.count; ni+=g.index?g.index.count:g.attributes.position.count; });
  var P=new Float32Array(nv*3), N=new Float32Array(nv*3), T=fused?null:new Float32Array(nv*2), AC=fused?new Uint8Array(nv*3):null, AS=fused?new Uint8Array(nv*3):null, CO=(!fused&&m0.vertexColors)?new Float32Array(nv*3):null;
  var I=nv>65535?new Uint32Array(ni):new Uint16Array(ni), vo=0, io=0;
  list.forEach(function(n){
    var g=n.geometry, p=g.attributes.position, q=g.attributes.normal, u=g.attributes.uv, k, c, j;
    mt.copy(n.matrixWorld); if(to) mt.premultiply(to); var flip=mt.determinant()<0; nm.getNormalMatrix(mt);
    for(k=0;k<p.count;k++){
      j=(vo+k)*3; v.fromBufferAttribute(p,k).applyMatrix4(mt); P[j]=v.x; P[j+1]=v.y; P[j+2]=v.z;
      v.fromBufferAttribute(q,k).applyMatrix3(nm).normalize(); N[j]=v.x; N[j+1]=v.y; N[j+2]=v.z;
      if(T&&u){ T[(vo+k)*2]=u.getX(k); T[(vo+k)*2+1]=u.getY(k); }
      if(CO){ c=g.attributes.color; CO[j]=c?c.getX(k):1; CO[j+1]=c?c.getY(k):1; CO[j+2]=c?c.getZ(k):1; }
    }
    if(fused){ var m=n.material, r=Math.round(Math.sqrt(Math.min(1,m.color.r))*255), gg=Math.round(Math.sqrt(Math.min(1,m.color.g))*255), bb=Math.round(Math.sqrt(Math.min(1,m.color.b))*255), ro=Math.round(m.roughness*255), me=Math.round(m.metalness*255);
      for(k=0;k<p.count;k++){ j=(vo+k)*3; AC[j]=r; AC[j+1]=gg; AC[j+2]=bb; AS[j]=0; AS[j+1]=ro; AS[j+2]=me; } }
    var ix=g.index, cnt=ix?ix.count:p.count;
    for(k=0;k<cnt;k+=3){ var i0=ix?ix.getX(k):k, i1=ix?ix.getX(k+1):k+1, i2=ix?ix.getX(k+2):k+2; I[io++]=i0+vo; I[io++]=(flip?i2:i1)+vo; I[io++]=(flip?i1:i2)+vo; }
    vo+=p.count;
  });
  var geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(P,3)); geo.setAttribute('normal',new THREE.BufferAttribute(N,3));
  if(T) geo.setAttribute('uv',new THREE.BufferAttribute(T,2)); if(CO) geo.setAttribute('color',new THREE.BufferAttribute(CO,3));
  if(fused){ geo.setAttribute('aC',new THREE.BufferAttribute(AC,3,true)); geo.setAttribute('aS',new THREE.BufferAttribute(AS,3,true)); }
  geo.setIndex(new THREE.BufferAttribute(I,1)); geo.computeBoundingSphere();
  var out=new THREE.Mesh(geo,fused?fusedMaterial(m0.envMapIntensity):m0), n0=list[0];
  out.castShadow=n0.castShadow; out.receiveShadow=n0.receiveShadow; out.renderOrder=n0.renderOrder; out.name='batch'; return out;
}
function binKey(n,f){ var m=n.material, a=n.geometry.attributes; return [n.castShadow?1:0,n.receiveShadow?1:0,n.renderOrder,f?'F'+m.envMapIntensity.toFixed(1):m.uuid,(!f&&m.vertexColors&&a.color)?'c':'',(!f&&!a.uv)?'n':''].join('|'); }
/* the whole still world, by 64 m squares */
K.batchStatic=function(scene,o){
  o=o||{}; var cell=o.cell||64, bins={}, taken=[], stats=K.batchStats||(K.batchStats={from:0,to:0}), sph=new THREE.Sphere();
  function still(n){ // drawn, frozen, and nothing above it asks to be left alone
    for(var q=n;q;q=q.parent){ if(!q.visible||(q.userData&&(q.userData.keepHidden||q.userData.live))) return false; }
    return true;
  }
  scene.updateMatrixWorld(true);
  scene.traverse(function(n){
    if(n.matrixAutoUpdate||n.name==='batch'&&!o.ground||!poolable(n)) return;
    var m=n.material, g=n.geometry, gp=g.parameters;
    if(m.transparent&&m.depthWrite) return;
    if(!g.boundingSphere) g.computeBoundingSphere();
    sph.copy(g.boundingSphere).applyMatrix4(n.matrixWorld);
    var layer=gp&&gp.width>=6&&gp.height>=6&&gp.depth===undefined&&Math.abs(sph.center.y)<0.07;
    if(o.ground?!(layer&&n.renderOrder<0):(layer||!(sph.radius<44))) return; // big ground layers keep their own painting order: see the ground pass
    if(!still(n)) return;
    var c=sph.center, room=c.z<-20?'apt':(Math.abs(c.x)<13.05&&c.z>-10.05&&c.z<9.96&&c.y<5.25?'shop':'');
    var f=!o.ground&&plainMat(m), key=(o.ground?'g':room||Math.floor((c.x+4096)/cell)+','+Math.floor((c.z+4096)/cell))+'|'+binKey(n,f);
    (bins[key]=bins[key]||{f:f,l:[],room:room}).l.push(n);
  });
  var root=new THREE.Group(), shop=new THREE.Group(), apt=new THREE.Group(), back=new THREE.Matrix4().makeTranslation(0,0,29);
  root.name=o.ground?'static-ground':'static-batch'; shop.name='static-shop'; apt.name='static-apt'; apt.position.z=-29; // the zone switch reads a group's own position
  Object.keys(bins).forEach(function(key){ var b=bins[key]; if(b.l.length<2) return; var out=pour(b.l,b.f,b.room==='apt'&&!o.ground?back:null); out.matrixAutoUpdate=false; (o.ground?root:b.room==='apt'?apt:b.room==='shop'?shop:root).add(out); stats.to++; stats.from+=b.l.length; taken=taken.concat(b.l); });
  taken.forEach(function(n){ if(n.parent) n.parent.remove(n); if(o.dispose) n.geometry.dispose(); });
  [root,shop,apt].forEach(function(r){ if(r.children.length){ scene.add(r); r.updateMatrixWorld(true); } }); return root;
};
/* one moving thing made of many parts (a ride, a cart, a car model):
   the parts are joined, the thing itself still moves as before.
   Parts under a child listed in "apart" stay with that child. */
K.fuseRigid=function(group,apart){
  var bins={}, inv=new THREE.Matrix4(), taken=[]; group.updateWorldMatrix(true,true); inv.copy(group.matrixWorld).invert();
  (function walk(n){ if(n!==group&&((apart&&apart.indexOf(n)>=0)||!n.visible||n.userData.live)) return; if(n!==group&&poolable(n)&&!(n.material.transparent&&n.material.depthWrite)){ var f=plainMat(n.material), key=binKey(n,f); (bins[key]=bins[key]||{f:f,l:[]}).l.push(n); } n.children.forEach(walk); })(group);
  Object.keys(bins).forEach(function(k){ var b=bins[k]; if(b.l.length<2) return; group.add(pour(b.l,b.f,inv)); taken=taken.concat(b.l); });
  taken.forEach(function(n){ if(n.parent) n.parent.remove(n); }); return taken.length;
};
})();
