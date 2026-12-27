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
   A strip of far country wrapped round the horizon inside the sky
   shader, so the borough never ends at a bare edge: clusters of glass
   towers in the haze, with rolling green hills in front of them.
   Channels: R = towers (and how brightly each face catches the light),
   G = hills, B = lit windows, A = sun and shade on the grass. */
function buildSkyline(){
  var W=2048,H=128,c=canvas(W,H),g=c.getContext('2d',{willReadFrequently:true}),r=rng(9021),i,k,x,y;
  g.fillStyle='#000'; g.fillRect(0,0,W,H);
  /* towers stand in groups, tallest in the middle, with soft shoulders */
  [[210,150,1.0],[700,110,0.72],[1130,190,1.12],[1640,130,0.85]].forEach(function(cl){
    for(i=0;i<30;i++){
      var off=(r()+r()-1), w=10+r()*20, h=(20+Math.pow(1-Math.abs(off),1.6)*72*cl[2])*(0.55+r()*0.55), px=cl[0]+off*cl[1], cap=r(), seed=Math.floor(r()*1e6);
      h=Math.min(h,H-10);
      var gr=g.createLinearGradient(px,0,px+w,0), v=120+r()*70; gr.addColorStop(0,'rgb('+Math.min(255,v+80|0)+',0,0)'); gr.addColorStop(0.22,'rgb('+(v+30|0)+',0,0)'); gr.addColorStop(1,'rgb('+(v|0)+',0,0)');
      g.fillStyle=gr; g.beginPath();
      if(cap<0.35){ g.moveTo(px,H); g.lineTo(px,H-h+w*0.5); g.quadraticCurveTo(px,H-h,px+w*0.5,H-h); g.quadraticCurveTo(px+w,H-h,px+w,H-h+w*0.5); g.lineTo(px+w,H); }
      else if(cap<0.6){ g.moveTo(px,H); g.lineTo(px,H-h+w*0.55); g.lineTo(px+w,H-h); g.lineTo(px+w,H); }
      else g.rect(px,H-h,w,h);
      g.fill(); if(cap>0.86) g.fillRect(px+w*0.46,H-h-16,1.8,16);
      var rr=rng(seed); g.globalCompositeOperation='lighter';
      for(var wy=H-h+7;wy<H-3;wy+=4.4) for(var wx=px+2.4;wx<px+w-3;wx+=3.6) if(rr()<0.22){ g.fillStyle='rgb(0,0,'+(120+Math.floor(rr()*135))+')'; g.fillRect(wx,wy,1.8,2); }
      g.globalCompositeOperation='source-over';
    }
  });
  var src=g.getImageData(0,0,W,H).data, out=new Uint8Array(W*H*4);
  function hill(x,o){ var a=x/W*6.2831853; return o[0]+o[1]*Math.sin(a*2+o[2])+o[3]*Math.sin(a*5+o[4])+o[5]*Math.sin(a*11+o[6]); }
  var back=[34,11,0.6,6,2.1,2.2,0.4], front=[20,8,3.4,5,0.7,1.6,1.9];
  for(x=0;x<W;x++){
    var hb=hill(x,back), hf=hill(x,front), sb=hill(x+7,back)-hill(x-7,back), sf=hill(x+7,front)-hill(x-7,front);
    for(y=0;y<H;y++){
      var q=(y*W+x)*4, up=H-1-y, o=(up*W+x)*4; // up: height above the horizon, which is row 0 of the texture
      out[o]=src[q]; out[o+2]=src[q+2]; out[o+1]=0; out[o+3]=0;
      var top=Math.max(hb,hf), cov=Math.max(0,Math.min(1,top-up+0.5)); if(cov<=0) continue;
      var f=Math.max(0,Math.min(1,hf-up+0.5)), lit=function(h,s2){ return Math.max(0,Math.min(1,0.56+s2*0.16-(h-up)*0.012)); };
      out[o+1]=cov*255; out[o+3]=(lit(hb,sb)*0.92*(1-f)+(lit(hf,sf)*0.80+0.02)*f)*255;
    }
  }
  var t=new THREE.DataTexture(out,W,H,THREE.RGBAFormat,THREE.UnsignedByteType);
  t.wrapS=THREE.RepeatWrapping; t.wrapT=THREE.ClampToEdgeWrapping;
  t.minFilter=t.magFilter=THREE.LinearFilter; t.generateMipmaps=false; t.needsUpdate=true;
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
  'uniform vec3 uZen,uHor,uGnd,uSunDir,uSunCol,uMoonDir,uCloudLit,uCloudSh,uCity,uHazeCol,uHillA,uHillB;',
  'uniform float uSun,uGlow,uMoon,uCover,uCloudA,uTime,uCityAmt,uHaze,uFlash,uNightSky,uSkyOn,uPano,uAurora;',
  'uniform sampler2D uNoise,uSkyline,uClouds;',
  'float cl(vec2 p){ return texture2D(uNoise,p).r*0.70+texture2D(uNoise,p*2.9+vec2(uTime*0.0016,0.31)).g*0.30; }',
  /* the cloud picture is four strips: fair light, fair cover, heavy light, heavy cover */
  'float strip(float u,float v,float row){ return texture2D(uClouds,vec2(u,1.0-(row+1.0)*0.25+(v*509.0+1.5)/2048.0)).r; }',
  /* one curtain of northern light: a soft edge that wanders along the sky, rays standing on it */
  'vec3 curtain(float h,float x,float base,float k,float t,vec3 lo,vec3 hi){',
  '  float e=base+0.070*sin(x*2.0+t*0.9+k)+0.040*sin(x*5.0-t*0.6+k*2.3)+0.018*sin(x*11.0+t*1.3+k);',
  '  float s=h-e; if(s<-0.03) return vec3(0.0);',
  '  float ray=0.35+0.65*texture2D(uNoise,vec2(x*1.9099+k,t*0.05+k*0.3)).g, veil=0.30+0.70*texture2D(uNoise,vec2(x*0.4775+k*0.7,0.2+t*0.02)).r;',
  '  return mix(lo,hi,clamp(s*3.4,0.0,1.0))*smoothstep(-0.03,0.025,s)*exp(-max(s,0.0)*(4.2+3.0*ray))*ray*veil; }',
  'void main(){',
  '  vec3 d=normalize(vDir);',
  '  float h=max(d.y,0.0), ang=atan(d.z,d.x)/6.2831853+0.5;',
  '  vec3 col=mix(uHor,uZen,pow(h,0.52));',
  '  float sd=max(dot(d,uSunDir),0.0);',
  '  float az=max(dot(normalize(d.xz+vec2(1e-4)),normalize(uSunDir.xz+vec2(1e-4))),0.0);',
  '  float band=exp(-h*5.2);',
  '  vec3 dusk=uSunCol*uGlow*band*(0.16+0.84*az*az*az);',
  '  col+=dusk;',
  '  col+=uCity*uCityAmt*exp(-h*6.5);',
  '  if(uAurora>0.01&&d.y>0.0){ float x=ang*6.2831853, t=uTime*0.10;',
  '    vec3 au=curtain(h,x,0.24,0.0,t,vec3(0.10,1.0,0.50),vec3(0.05,0.42,1.0))*1.15+curtain(h,x,0.40,2.6,t*0.8,vec3(0.05,0.92,0.86),vec3(0.36,0.30,1.0))*0.85;',
  '    col+=au*uAurora*smoothstep(0.02,0.16,d.y); }',
  '  col+=uSunCol*uSun*(pow(sd,5.0)*0.10+pow(sd,48.0)*0.26+pow(sd,400.0)*0.8+smoothstep(0.99900,0.99960,sd)*16.0);',
  /* moon: a lit ball, craters from the shared noise */
  '  float md=dot(d,uMoonDir);',
  '  vec3 mr=normalize(cross(uMoonDir,vec3(0.0,1.0,0.0))), mu=cross(mr,uMoonDir);',
  '  vec2 mp=vec2(dot(d,mr),dot(d,mu))/0.034; float m2=dot(mp,mp);',
  '  float moon=0.0; vec3 moonC=vec3(0.0);',
  '  if(md>0.0&&m2<1.0){',
  '    vec3 mn=vec3(mp,sqrt(1.0-m2)); float ml=clamp(dot(mn,normalize(vec3(-0.62,0.34,0.70)))*1.5+0.06,0.0,1.0);',
  '    float cr=texture2D(uNoise,mp*0.21+0.37).r*0.7+texture2D(uNoise,mp*0.55+0.11).g*0.3;',
  '    moon=smoothstep(1.0,0.90,m2); moonC=vec3(0.90,0.97,1.0)*(0.55+0.75*smoothstep(0.30,0.72,cr))*ml*1.45;',
  '  }',
  '  col=mix(col,moonC+col*0.25,moon*uMoon);',
  '  col+=vec3(0.50,0.80,1.0)*uMoon*(pow(max(md,0.0),900.0)*0.24+pow(max(md,0.0),60.0)*0.045);',
  /* high thin cloud, combed out by the wind; it also stands in for the
     big clouds until their picture has arrived */
  '  if(uCloudA>0.01&&d.y>0.0){',
  '    vec2 uv=d.xz/(d.y+0.17)*0.115+uTime*vec2(0.0021,0.0009);',
  '    float n=cl(mix(uv,vec2(uv.x*0.42+uv.y*0.30,uv.y*2.1),uPano));',
  '    float lo=mix(0.70,0.26,uCover), dens=smoothstep(lo,lo+mix(0.17,0.30,uCover),n)*mix(1.0,0.30,uPano)*smoothstep(0.015,0.15,d.y)*mix(1.0,smoothstep(0.22,0.62,d.y),uPano);',
  '    vec3 cc=mix(uCloudSh,uCloudLit,clamp((n-lo)*2.6+mix(0.3,0.8,uPano),0.0,1.0));',
  /* the big heaped clouds */
  '    if(uPano>0.5&&d.y<0.86){',
  '      float u=ang*2.0+uTime*0.00030, v=clamp((asin(min(d.y,1.0))*57.29578+1.0)/59.0,0.0,1.0), m=smoothstep(0.18,0.58,uCover);',
  '      float fa=strip(u,v,1.0)*(1.0-m), ca=strip(u,v,3.0)*m, a=fa+ca;',
  '      if(a>0.004){',
  '        float L=(strip(u,v,0.0)*fa+strip(u,v,2.0)*ca)/a, nz=texture2D(uNoise,vec2(u*16.0,v*4.0)).g-0.5;',
  '        a=clamp(a+nz*a*(1.0-a)*1.7,0.0,1.0)*(1.0-smoothstep(0.78,0.97,v)); L=smoothstep(0.24,0.96,L+nz*0.05);',
  '        vec3 bc=mix(uCloudSh,uCloudLit,L); bc+=uSunCol*uGlow*(0.30+0.70*az*az)*(0.18+0.82*L)*exp(-h*2.3)*0.95;',
  '        bc+=vec3(0.75,0.90,1.0)*(uFlash*(0.35+0.65*L)+uMoon*pow(max(md,0.0),12.0)*0.22*L);',
  '        cc=mix(cc,bc,a); dens=dens+(1.0-dens)*a;',
  '      } }',
  /* a storm closes the gaps */
  '    dens=mix(dens,1.0,smoothstep(0.80,1.0,uCover)*0.62*smoothstep(0.0,0.12,d.y));',
  '    if(uPano<0.5) cc+=uSunCol*uGlow*(0.30+0.70*az*az)*exp(-h*2.3)*0.7;',
  '    col=mix(col,cc,dens*uCloudA);',
  '  }',
  '  col+=vec3(0.45,0.60,0.74)*uFlash*0.35*(1.0-h*0.5);',
  /* the far country on the horizon */
  '  if(uSkyOn>0.5&&d.y>-0.02&&d.y<0.150){',
  '    vec4 sk=texture2D(uSkyline,vec2(ang*2.0,clamp((d.y+0.004)/0.150,0.004,0.996)));',
  '    vec3 far=mix(uHor*0.55+uZen*0.45,uHor*1.04,sk.r)*mix(1.0,0.62,uNightSky);',
  '    col=mix(col,far,smoothstep(0.30,0.42,sk.r)*0.80);',
  '    float tw=0.82+0.18*sin(uTime*1.7+ang*900.0);',
  '    col+=mix(vec3(0.45,0.90,1.0),vec3(0.72,1.0,0.52),step(0.72,fract(ang*173.0)))*sk.b*uNightSky*0.72*tw*step(0.3,sk.r);',
  '    col=mix(col,mix(mix(uHillB,uHillA,sk.a),uHor,0.16),sk.g);',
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
    uHillA:C(0x1f5a4a),uHillB:C(0x0c2e34),uAurora:{value:0},uPano:{value:0},
    uNoise:U.uNoise,uSkyline:{value:K.skyline},uClouds:{value:null}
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
/* the lighthouse's beam: bright at the lamp, soft at the edges, gone before
   its far end. As a plain see-through cone it was a grey tube in the sky. */
K.lightCone=function(hex){
  return new THREE.ShaderMaterial({uniforms:{uC:{value:new THREE.Color(hex)},uK:{value:0},uDirect:U.uDirect},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false,
    vertexShader:'varying float vH; varying vec3 vN,vV; void main(){ vH=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader:'varying float vH; varying vec3 vN,vV; uniform vec3 uC; uniform float uK,uDirect;\nvoid main(){ float e=abs(dot(normalize(vN),normalize(vV))); gl_FragColor=vec4(uC*e*e*pow(max(vH,0.0),1.7)*uK*mix(1.0,0.72,uDirect),1.0);\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}'});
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
function hazardTex(){ var c=canvas(256,32), g=c.getContext('2d'), r=rng(9), i; g.fillStyle='#ffffff'; g.fillRect(0,0,256,32); g.fillStyle='#2fb4ee';
  for(i=-1;i<9;i++){ g.beginPath(); g.moveTo(i*32,32); g.lineTo(i*32+16,32); g.lineTo(i*32+48,0); g.lineTo(i*32+32,0); g.closePath(); g.fill(); }
  speck(g,r,256,32,260,0.10); return canTex(c); }
/* stunt ramp: open steel truss, tread-plate deck, striped lip, thin lit edges.
   Same length, height and width the physics uses. */
var rampBits=null;
K.ramp=function(L,H,W){
  if(!rampBits){
    var P=[], E=[], a=Math.atan2(H,L), n=5, i, y=function(x){ return x*H/L; }, st={c:0xf4f9fc,r:0.20,m:0.15}, dk={c:0xc6d8e2,r:0.24,m:0.35};
    function p(g,s){ P.push({g:g,c:s.c,r:s.r,m:s.m,uv:1}); }
    [-1,1].forEach(function(q){ var z=q*(W/2-0.06);
      p(bar(0.1,0.06,L,0.06,z,0.11,0.11),st); p(bar(0.05,0.0,L,H-0.06,z,0.13,0.11),st);
      for(i=1;i<=n;i++){ var x=L*i/n-0.05; p(bar(x,0.06,x,y(x)-0.05,z,0.085),st); if(i>1) p(bar(L*(i-1)/n,0.09,x,y(x)-0.08,z,0.06),dk); }
      E.push({g:bar(0.12,0.055,L-0.03,H-0.005,q*(W/2+0.004),0.03,0.02)}); });
    for(i=1;i<=n;i++){ var bx=L*i/n-0.05, g=new THREE.BoxGeometry(0.08,0.08,W-0.2); g.translate(bx,y(bx)-0.09,0); p(g,dk); g=new THREE.BoxGeometry(0.07,0.07,W-0.2); g.translate(bx,0.05,0); p(g,dk); }
    /* back end: two crosses and a rail */
    [[-W/2+0.1,-0.05],[0.05,W/2-0.1]].forEach(function(s){ var w=s[1]-s[0];
      [1,-1].forEach(function(f){ var b=bar(-w/2,-f*(H-0.5)/2,w/2,f*(H-0.5)/2,0,0.055); b.rotateY(Math.PI/2); b.translate(L-0.05,(H-0.5)/2+0.08,(s[0]+s[1])/2); p(b,dk); }); });
    var under=new THREE.BoxGeometry(Math.hypot(L,H)-0.06,0.03,W-0.14); under.rotateZ(a); under.translate(L/2,H/2-0.035,0); p(under,{c:0xe2ecf2,r:0.4,m:0.05});
    var led=new THREE.BoxGeometry(0.02,0.03,W-0.05); led.translate(L+0.052,H-0.335,0); E.push({g:led});
    var lip=new THREE.BoxGeometry(0.06,0.30,W), uv=lip.attributes.uv; for(i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)*2.4); lip.translate(L+0.02,H-0.165,0);
    /* tread plate with painted arrows, scuffed by a few hundred landings */
    var c=canvas(512,512), t=c.getContext('2d'), r=rng(31), v, u; var bg=t.createLinearGradient(0,0,512,0); bg.addColorStop(0,'#1e9be9'); bg.addColorStop(0.5,'#5fd0f6'); bg.addColorStop(1,'#1e9be9'); t.fillStyle=bg; t.fillRect(0,0,512,512);
    t.fillStyle='#ffffff'; for(v=0;v<4;v++){ var o=v*128; t.beginPath(); t.moveTo(56,o+88); t.lineTo(256,o+16); t.lineTo(456,o+88); t.lineTo(456,o+122); t.lineTo(256,o+50); t.lineTo(56,o+122); t.closePath(); t.fill(); }
    t.fillStyle='rgba(8,60,110,0.10)'; [116,364].forEach(function(x){ for(v=0;v<26;v++) t.fillRect(x+r()*18,r()*512,5+r()*22,30+r()*160); });
    for(v=0;v<32;v++) for(u=0;u<32;u++){ t.save(); t.translate(u*16+8,v*16+8); t.rotate((u+v)%2?0.78:-0.78); t.fillStyle='rgba(255,255,255,0.13)'; t.fillRect(-5,-1.6,10,1.4); t.fillStyle='rgba(0,60,120,0.16)'; t.fillRect(-5,0,10,1.4); t.restore(); }
    var dt=canTex(c); dt.wrapS=dt.wrapT=THREE.RepeatWrapping;
    var deck=new THREE.BoxGeometry(Math.hypot(L,H),0.06,W), du=deck.attributes.uv, dn=deck.attributes.normal;
    for(i=0;i<du.count;i++) if(Math.abs(dn.getY(i))>0.5){ var X=du.getX(i); du.setXY(i,du.getY(i),X*1.6); }
    deck.rotateZ(a); deck.translate(L/2,H/2+0.03,0);
    rampBits={steel:fuse(P),led:fuse(E.map(function(q){ return {g:q.g,uv:1}; })),lip:lip,deck:deck,
      deckM:new THREE.MeshStandardMaterial({map:dt,roughness:0.22,metalness:0.05}),lipM:new THREE.MeshStandardMaterial({map:hazardTex(),roughness:0.22}),
      ledM:new THREE.MeshStandardMaterial({color:0xdcff8a,emissive:0xa6ee2e,emissiveIntensity:1.2,roughness:0.3})};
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
    var ring=new THREE.TorusGeometry(4.30,0.115,10,56), P=[{g:ring,c:0xf4f9fc,r:0.18,m:0.1,uv:1}];
    [-1,1].forEach(function(q){ P.push({g:bar(q*2.75,-3.32,q*1.7,-4.2,0,0.11),c:0xdfe9ef,r:0.2,m:0.3,uv:1}); var f=new THREE.BoxGeometry(0.9,0.10,1.5); f.translate(q*1.75,-4.2,0); P.push({g:f,c:0xdfe9ef,r:0.24,m:0.3,uv:1}); });
    var L1=new THREE.TorusGeometry(4.17,0.042,6,56); hoopBits={steel:fuse(P),led:L1};
  }
  var m=new THREE.Mesh(hoopBits.led,ledMat), s=new THREE.Mesh(hoopBits.steel,fusedMaterial(0.9)); s.castShadow=true; m.add(s); return m;
};
/* the hidden cash crate: clear green glass, white corners, two lit straps */
K.cashCrate=function(){
  var B=THREE.BoxGeometry, P=[], S=0.58, h=S/2, i;
  function add(w,hh,d,x,y,z,c,r,m){ var g=new B(w,hh,d); g.translate(x,y,z); P.push({g:g,c:c,r:r,m:m||0,uv:1}); }
  add(S-0.05,S-0.05,S-0.05,0,0,0,0x5db81f,0.12);
  for(i=0;i<4;i++){ var y=-h+0.085+i*0.137, c=[0x7cc82a,0x8fd63a,0xa6e22e,0xb8ec4a][i];
    add(S-0.09,0.125,S-0.012,0,y,0,c,0.14); add(S-0.012,0.125,S-0.09,0,y,0,c,0.14); }
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(q){
    add(0.07,S,0.07,q[0]*(h-0.032),0,q[1]*(h-0.032),0xffffff,0.16,0.1);
    add(S,0.05,0.07,0,q[0]*(h-0.022),q[1]*(h-0.032),0xffffff,0.16,0.1);
    add(0.07,0.05,S,q[1]*(h-0.032),q[0]*(h-0.022),0,0xffffff,0.16,0.1); });
  add(S-0.1,0.02,S-0.1,0,h-0.012,0,0xb8ec4a,0.14);
  var st=new B(0.05,S+0.012,S+0.012), s2=st.clone(); st.translate(-0.13,0,0); s2.translate(0.13,0,0);
  return {body:fuse(P),mat:fusedMaterial(0.9),straps:fuse([{g:st,uv:1},{g:s2,uv:1}])};
};
/* mirror of a lit sign: the same face, flipped under the street */
K.signMirror=function(src){
  var map=src.material.map; if(!map) return null;
  var m=new THREE.Mesh(src.geometry.userData.face||src.geometry,new THREE.ShaderMaterial({
    uniforms:{map:{value:map},uR:{value:new THREE.Vector4(0,0,1,1)},uNoise:U.uNoise,uWet:U.uWet,uK:{value:0.55},uNight:U.uNight,uDirect:U.uDirect},
    vertexShader:'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); w.y=-w.y; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:[
      'varying vec2 vUv; varying vec3 vW; uniform sampler2D map,uNoise; uniform vec4 uR; uniform float uWet,uK,uNight,uDirect;',PAVED,
      'void main(){ vec3 v=vW-cameraPosition; float t=cameraPosition.y/max(cameraPosition.y-vW.y,0.001); vec3 g=cameraPosition+v*t;',
      '  float gd=length(g-cameraPosition), fr=0.06+0.94*pow(max(1.0-cameraPosition.y/gd,0.0),3.0);',
      '  vec2 j=(texture2D(uNoise,g.xz*0.31).rg-0.5)*vec2(0.035,0.16);',
      '  float n=texture2D(uNoise,g.xz*0.041+0.13).b*0.72+texture2D(uNoise,g.xz*0.063+0.37).g*0.28;',
      '  vec3 c=(textureLod(map,uR.xy+clamp(vUv+j,0.0,1.0)*uR.zw,3.0).rgb*0.5+textureLod(map,uR.xy+clamp(vUv+j*1.7,0.0,1.0)*uR.zw,4.0).rgb*0.5);',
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
/* The whole town is white, pale stone, brushed silver and clear colour.
   Dark structure (posts, rails, frames, vents), weathered neutrals and
   brown timber are lifted into that range here, in one place, keeping
   their light-to-dark order; clear colours pass straight through.
   Add K.RAW to a colour to keep it exactly as written. */
K.RAW=0x1000000;
function mixHex(a,b,t){ t=t<0?0:(t>1?1:t); return (Math.round((a>>16&255)+((b>>16&255)-(a>>16&255))*t)<<16)|(Math.round((a>>8&255)+((b>>8&255)-(a>>8&255))*t)<<8)|Math.round((a&255)+((b&255)-(a&255))*t); }
var tone=K.tone=function(key,h){
  if(h===undefined) return 0xffffff; if(h>=K.RAW) return h-K.RAW;
  var R=h>>16&255, G=h>>8&255, B=h&255, mx=Math.max(R,G,B), mn=Math.min(R,G,B), sat=mx?(mx-mn)/mx:0, l=(R*0.30+G*0.59+B*0.11)/255, brown=R>=G&&G>=B&&sat>0.18&&sat<0.72&&l<0.62;
  if(key==='iron'||key==='metal'){ return (sat<0.40||l<0.12)&&l<0.62?mixHex(0xa3b9c7,0xf4f8fb,l/0.62):h; }
  if(key==='trim'){ if(brown) return mixHex(0xd9c7a4,0xf6eedd,l/0.6); return (sat<0.30||l<0.10)&&l<0.55?mixHex(0x9fb6c5,0xf4f8fb,l/0.55):h; }
  if(key==='conc'||key==='block'||key==='stucco'||key==='brick'||key==='brickDark'||key==='roofFlat'){ return sat<0.34||brown?mixHex(0xb9cbd6,0xffffff,0.18+l*0.86):h; }
  return h;
};
Batch.prototype._b=function(key){ return this.k[key]||(this.k[key]={p:[],n:[],u:[],c:[],i:[],v:0}); };
var _c=new THREE.Color(), _m=new THREE.Matrix4(), _q=new THREE.Quaternion(), _e=new THREE.Euler(), _nm=new THREE.Matrix3();
var FACES=[ // normal, u axis, v axis (unit cube)
  [[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]],[[1,0,0],[0,0,-1],[0,1,0]],
  [[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]]];
/* o: {ry,rx,rz, uv:metres per texture repeat (0 = 0..1 per face),
       skip:'b' bottom,'t' top,'k' back,'f' front,'l','r'} */
Batch.prototype.box=function(key,w,h,d,x,y,z,col,o){
  o=o||{}; var B=this._b(key), hs=[w/2,h/2,d/2], sk=o.skip||'';
  _c.setHex(tone(key,col));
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
  var B=this._b(key), v0=B.v, u=uv||[0,0,1,1]; _c.setHex(tone(key,col));
  _e.set(rx||0,ry||0,0,'YXZ'); _m.makeRotationFromEuler(_e); _n.set(0,0,1).applyMatrix4(_m);
  [[-1,-1,u[0],u[1]],[1,-1,u[2],u[1]],[1,1,u[2],u[3]],[-1,1,u[0],u[3]]].forEach(function(q){
    _v.set(q[0]*w/2,q[1]*h/2,0).applyMatrix4(_m);
    B.p.push(_v.x+x,_v.y+y,_v.z+z); B.n.push(_n.x,_n.y,_n.z); B.u.push(q[2],q[3]); B.c.push(_c.r,_c.g,_c.b);
  });
  B.i.push(v0,v0+1,v0+2,v0,v0+2,v0+3); B.v+=4; return this;
};
/* four free corners, counter-clockwise from the front */
Batch.prototype.face=function(key,A,Bp,C,D,uv,col){
  var B=this._b(key), v0=B.v; _c.setHex(tone(key,col));
  var e1=new V3(Bp[0]-A[0],Bp[1]-A[1],Bp[2]-A[2]), e2=new V3(C[0]-A[0],C[1]-A[1],C[2]-A[2]); e1.cross(e2).normalize();
  var pts=D?[A,Bp,C,D]:[A,Bp,C]; uv=uv||[[0,0],[1,0],[1,1],[0,1]];
  pts.forEach(function(p,i){ B.p.push(p[0],p[1],p[2]); B.n.push(e1.x,e1.y,e1.z); B.u.push(uv[i][0],uv[i][1]); B.c.push(_c.r,_c.g,_c.b); });
  B.i.push(v0,v0+1,v0+2); if(D) B.i.push(v0,v0+2,v0+3); B.v+=pts.length; return this;
};
Batch.prototype.geo=function(key,g,mat4,col){
  var B=this._b(key), p=g.attributes.position, n=g.attributes.normal, u=g.attributes.uv, cc=g.attributes.color, v0=B.v, i;
  _c.setHex(tone(key,col)); if(mat4) _nm.getNormalMatrix(mat4);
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
      leafPath(g,x,y,L,L*0.30,dir); g.fillStyle='hsl('+hu+','+(58+r()*20)+'%,'+(li*1.08+3)+'%)'; g.fill();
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
    if(o.still) sh.vertexShader=('attribute vec4 aT; attribute vec3 aO; varying vec3 vTint; uniform float uTime,uWind;\n'+sh.vertexShader).replace('#include <begin_vertex>',[
      '#include <begin_vertex>',
      '  vec3 lp=position-aO; float aSway=aT.a*1.59375; vTint=aT.rgb*1.275; vec3 fo=vec3(aO.x,0.0,aO.z);',
      '  float fph=fo.x*0.31+fo.z*0.27, fg=(0.55+0.45*sin(uTime*0.37+fph*0.4))*uWind*aSway;',
      '  transformed.x+=(sin(uTime*1.25+fph+lp.y*0.5)*0.050+sin(uTime*3.7+lp.x*3.1+fph)*0.016)*fg;',
      '  transformed.z+=(cos(uTime*1.05+fph*1.3+lp.y*0.4)*0.042+cos(uTime*4.1+lp.z*2.7+fph)*0.014)*fg;',
      fade?'  transformed=mix(aO,transformed,smoothstep('+fade[1].toFixed(1)+','+fade[0].toFixed(1)+',distance(cameraPosition.xz,fo.xz)));':''
    ].join('\n'));
    else sh.vertexShader='attribute float aSway; uniform float uTime,uWind;\n'+sh.vertexShader.replace('#include <begin_vertex>',[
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
    if(o.still) sh.fragmentShader='varying vec3 vTint;\n'+sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n  diffuseColor.rgb*=vTint;');
  };
  mat.customProgramCacheKey=function(){ return 'rk-leaf|'+(fade?fade.join():'')+(o.still?'|still':''); };
  return mat;
};
K.leafMat=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.45,side:THREE.DoubleSide,roughness:0.82,metalness:0,vertexColors:true,envMapIntensity:0.55}));
K.grassMat=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.42,side:THREE.DoubleSide,roughness:0.9,metalness:0,vertexColors:true,envMapIntensity:0.4}),{fade:[26,42]});
/* the same two for plants poured together by bakePlants(): tint, sway and root travel with the corners */
K.leafMatStill=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.45,side:THREE.DoubleSide,roughness:0.82,metalness:0,envMapIntensity:0.55}),{still:true});
K.grassMatStill=K.patchFoliage(new THREE.MeshStandardMaterial({map:K.leafAtlas,alphaTest:0.42,side:THREE.DoubleSide,roughness:0.9,metalness:0,envMapIntensity:0.4}),{fade:[26,42],still:true});
/* bark + hedge core */
(function(){
  var c=canvas(128,256), g=c.getContext('2d'), r=rng(12), i; g.fillStyle='#8a7358'; g.fillRect(0,0,128,256);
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
/* the same tree is the same model wherever it is planted: built once, and
   marked so that joinInstances() may pour separate plantings together */
['tree','pine','bush','grassTuft','leafLitter'].forEach(function(n){ var make=K[n], kept={}; K[n]=function(){ var k=Array.prototype.join.call(arguments,'|'), r=kept[k]; if(!r){ r=kept[k]=make.apply(K,arguments); (r.isBufferGeometry?[r]:[r.wood,r.leaf]).forEach(function(q){ q.userData.still=true; }); } return r; }; });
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
var TINTS=[0xf0ffc8,0xdcfaa0,0xffffff,0xe8ffb4,0xcdf59a,0xfaffb8];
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
/* the same picture at a fraction of the size: light that shines out of a
   window has no fine detail, and four times fewer pixels to keep in memory */
function shrink(c,k){ var o=canvas(Math.max(1,Math.round(c.width*k)),Math.max(1,Math.round(c.height*k))), g=o.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(c,0,0,o.width,o.height); c.width=c.height=1; return o; }
function speck(g,r,w,h,n,a){ for(var i=0;i<n;i++){ var v=r()>0.5?255:0; g.fillStyle='rgba('+v+','+v+','+v+','+(r()*a)+')'; g.fillRect(r()*w,r()*h,1.5+r()*2,1.5+r()*2); } }
/* the clouds in the picture sheets: soft white heaps, seeded */
function puffs(g,r,x,y,s,a){ for(var j=0;j<18;j++){ var bx=x+(r()+r()-1)*s*2.4, by=y-(1-Math.pow(Math.min(1,Math.abs(bx-x)/(s*2.4)),1.5))*s*r()*1.25, br=s*(0.28+r()*0.5), u=g.createRadialGradient(bx-br*0.25,by-br*0.35,0,bx,by,br); u.addColorStop(0,'rgba(255,255,255,'+a+')'); u.addColorStop(0.55,'rgba(255,255,255,'+a*0.5+')'); u.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=u; g.beginPath(); g.arc(bx,by,br,0,7); g.fill(); } }
/* blue sky caught in a pane of glass, with the diagonal shine across it */
function skyPane(g,r,w,h,o){
  o=o||{}; var v=g.createLinearGradient(0,0,0,h); v.addColorStop(0,o.top||'#1c6fcf'); v.addColorStop(0.55,o.mid||'#4bb4ec'); v.addColorStop(1,o.low||'#b9ecfb'); g.fillStyle=v; g.fillRect(0,0,w,h);
  if(o.clouds!==0){ puffs(g,r,w*(0.2+r()*0.6),h*(0.42+r()*0.3),h*0.24,0.85); puffs(g,r,w*r(),h*(0.7+r()*0.2),h*0.18,0.7); }
  g.fillStyle='rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(0,h*0.72); g.lineTo(w*0.58,0); g.lineTo(w*0.84,0); g.lineTo(0,h*1.04); g.fill(); g.fillStyle='rgba(255,255,255,0.13)'; g.beginPath(); g.moveTo(w*0.22,h); g.lineTo(w,h*0.10); g.lineTo(w,h*0.24); g.lineTo(w*0.36,h); g.fill();
}
function clapboard(){
  var c=canvas(256,256), g=c.getContext('2d'), y; g.fillStyle='#fbfdfe'; g.fillRect(0,0,256,256);
  for(y=0;y<256;y+=32){ var gr=g.createLinearGradient(0,y,0,y+32); gr.addColorStop(0,'rgba(30,70,100,0.30)'); gr.addColorStop(0.09,'rgba(30,70,100,0.07)'); gr.addColorStop(0.2,'rgba(255,255,255,0.30)'); gr.addColorStop(1,'rgba(30,70,100,0.03)'); g.fillStyle=gr; g.fillRect(0,y,256,32); }
  return c;
}
function shingles(){
  var c=canvas(512,512), g=c.getContext('2d'), r=rng(62), row=0, y; g.fillStyle='#cfdae1'; g.fillRect(0,0,512,512);
  for(y=0;y<512;y+=64,row++) for(var x=-64+(row%2)*32;x<512;x+=64) [0,512].forEach(function(o){ if(o&&x>=0) return; var X=x+o, v=228+r()*22|0; g.fillStyle='rgb('+v+','+v+','+v+')'; g.beginPath(); g.moveTo(X+2,y); g.lineTo(X+62,y); g.lineTo(X+62,y+34); g.arc(X+32,y+34,30,0,Math.PI); g.closePath(); g.fill();
    var gr=g.createLinearGradient(0,y,0,y+66); gr.addColorStop(0,'rgba(20,50,80,0.30)'); gr.addColorStop(0.3,'rgba(20,50,80,0)'); gr.addColorStop(0.75,'rgba(255,255,255,0.35)'); gr.addColorStop(1,'rgba(20,50,80,0.10)'); g.fillStyle=gr; g.fill(); });
  return c;
}
/* glass: 8 rooms seen through a window, 4 lit, 4 mirroring the sky, and
   the light that comes off the lit ones as a second picture */
function windowSheets(){
  var A=canvas(1024,512), B=canvas(1024,512), g=A.getContext('2d'), e=B.getContext('2d'), r=rng(63), i;
  e.fillStyle='#000'; e.fillRect(0,0,1024,512);
  var room=[['#fffdf4','#bfe6f2'],['#f2fdff','#9fdcee'],['#fbfff0','#c4e8a8'],['#e6f8ff','#6fc3e6']];
  for(i=0;i<8;i++){
    var x=(i%4)*256, y=(i>>2)*256, lit=i<4, T=lit?[g,e]:[g];
    T.forEach(function(c,ci){
      c.save(); c.beginPath(); c.rect(x,y,256,256); c.clip(); c.translate(x,y);
      if(!lit) skyPane(c,rng(300+i),256,256,{top:['#1a66c8','#2479d6','#1660be','#2a86dc'][i-4]});
      else {
        var gr=c.createLinearGradient(0,0,0,256); gr.addColorStop(0,room[i][0]); gr.addColorStop(1,room[i][1]); c.fillStyle=gr; c.fillRect(0,0,256,256);
        var ink='rgba(24,92,128,0.42)'; c.fillStyle=ink;
        if(i===0){ c.fillRect(150,186,82,70); A2(c,60,256,96); c.fillRect(188,120,5,66); c.beginPath(); c.arc(190,112,22,Math.PI,0); c.fill(); }
        if(i===1){ c.fillRect(0,206,256,50); c.beginPath(); c.roundRect?c.roundRect(24,150,150,70,20):c.rect(24,150,150,70); c.fill(); A2(c,214,256,120); }
        if(i===2){ A2(c,48,256,150); A2(c,128,256,110); A2(c,212,256,160); }
        if(i===3){ c.fillRect(0,178,256,6); c.fillRect(120,96,104,74); c.fillStyle='rgba(255,255,255,0.95)'; c.fillRect(127,103,90,56); }
        if(i%2===0) [0,1].forEach(function(sd){ for(var q=0;q<4;q++){ c.fillStyle='rgba(255,255,255,'+(0.75-q*0.14)+')'; c.fillRect(sd?256-q*12-12:q*12,0,12,256); } });
        if(ci===0){ c.fillStyle='rgba(120,200,240,0.20)'; c.fillRect(0,0,256,256); c.fillStyle='rgba(255,255,255,0.40)'; c.beginPath(); c.moveTo(0,190); c.lineTo(150,0); c.lineTo(214,0); c.lineTo(0,270); c.fill(); }
      }
      c.restore();
    });
  }
  /* a pot plant, floor at y */
  function A2(c,px,py,hh){ var k; for(k=0;k<9;k++){ var a=-Math.PI/2+(k-4)*0.24; c.beginPath(); c.moveTo(px,py-hh*0.25); c.quadraticCurveTo(px+Math.cos(a)*hh*0.42-6,py-hh*0.25+Math.sin(a)*hh*0.55,px+Math.cos(a)*hh*0.62,py-hh*0.25+Math.sin(a)*hh*0.75); c.quadraticCurveTo(px+Math.cos(a)*hh*0.42+8,py-hh*0.25+Math.sin(a)*hh*0.40,px,py-hh*0.2); c.fill(); } c.fillRect(px-hh*0.14,py-hh*0.26,hh*0.28,hh*0.26); }
  return {map:A,emis:B};
}
/* shop interiors through plate glass: 0 tyres, 1 market, 2 mini-mart, 3 music, 4 laundry, 5 records, 6 closed shutter, 7 barber.
   Bright white rooms, coloured stock, lights in the ceiling. */
function storeSheets(){
  var W=2048,H=1024,A=canvas(W,H), g=A.getContext('2d'), B=canvas(W,H), e=B.getContext('2d'), i;
  e.fillStyle='#000'; e.fillRect(0,0,W,H);
  var room=[['#ffffff','#a9dff2'],['#fdfff4','#cdeaa6'],['#ffffff','#9edcf4'],['#fffdf2','#ffdf9a'],['#ffffff','#8ed8f0'],['#fdf6ff','#c9b6f2'],['#f4f9fc','#c3d4de'],['#ffffff','#bfe9f7']];
  var CLR=['#ff5a3c','#ffb21a','#a6e22e','#3fc6f2','#1e9be9','#8e6be8','#ffffff','#ff8fc0'];
  function rr(c,x,y,w,h,q){ c.beginPath(); c.moveTo(x+q,y); c.arcTo(x+w,y,x+w,y+h,q); c.arcTo(x+w,y+h,x,y+h,q); c.arcTo(x,y+h,x,y,q); c.arcTo(x,y,x+w,y,q); c.closePath(); }
  function shelf(c,y){ c.fillStyle='rgba(255,255,255,0.96)'; c.fillRect(0,y,512,9); c.fillStyle='rgba(40,110,150,0.28)'; c.fillRect(0,y+9,512,5); }
  function draw(c,i,em){
    var gr=c.createLinearGradient(0,0,0,512); gr.addColorStop(0,room[i][0]); gr.addColorStop(1,room[i][1]); c.fillStyle=gr; c.fillRect(0,0,512,512);
    var R=rng(900+i), k, q;
    if(i===6){ for(k=0;k<512;k+=24){ c.fillStyle='rgba(255,255,255,0.75)'; c.fillRect(0,k,512,7); c.fillStyle='rgba(40,90,120,0.22)'; c.fillRect(0,k+20,512,4); }
      c.save(); c.globalAlpha=0.85; var w1=c.createLinearGradient(0,250,512,420); w1.addColorStop(0,'#3fc6f2'); w1.addColorStop(1,'#1e9be9'); c.fillStyle=w1; c.beginPath(); c.moveTo(0,380); c.bezierCurveTo(160,260,320,470,512,320); c.lineTo(512,430); c.bezierCurveTo(340,540,170,350,0,460); c.fill(); c.fillStyle='#a6e22e'; c.beginPath(); c.moveTo(0,440); c.bezierCurveTo(180,330,330,530,512,400); c.lineTo(512,440); c.bezierCurveTo(330,560,180,380,0,490); c.fill(); c.restore(); return; }
    /* ceiling lights: round, soft */
    for(k=0;k<4;k++){ var lx=74+k*121, lg=c.createRadialGradient(lx,40,4,lx,40,58); lg.addColorStop(0,'rgba(255,255,255,1)'); lg.addColorStop(0.4,'rgba(255,255,255,0.75)'); lg.addColorStop(1,'rgba(255,255,255,0)'); c.fillStyle=lg; c.beginPath(); c.ellipse(lx,40,58,24,0,0,7); c.fill(); }
    var fl=c.createLinearGradient(0,424,0,512); fl.addColorStop(0,'rgba(120,200,230,0.40)'); fl.addColorStop(1,'rgba(255,255,255,0.60)'); c.fillStyle=fl; c.fillRect(0,424,512,88);
    if(i===0){ for(q=0;q<2;q++){ for(k=0;k<6;k++){ var tx=52+k*82, ty=152+q*122; c.fillStyle='#2a3a46'; c.beginPath(); c.arc(tx,ty,37,0,7); c.fill(); c.strokeStyle='rgba(255,255,255,0.35)'; c.lineWidth=2; c.beginPath(); c.arc(tx,ty,31,0,7); c.stroke(); var wg=c.createLinearGradient(tx,ty-24,tx,ty+24); wg.addColorStop(0,'#ffffff'); wg.addColorStop(1,'#9fb4c2'); c.fillStyle=wg; c.beginPath(); c.arc(tx,ty,24,0,7); c.fill(); c.strokeStyle=['#1e9be9','#5db81f'][q]; c.lineWidth=6; for(var sp=0;sp<5;sp++){ c.beginPath(); c.moveTo(tx,ty); c.lineTo(tx+Math.cos(sp*1.257+k)*20,ty+Math.sin(sp*1.257+k)*20); c.stroke(); } } shelf(c,192+q*122); }
      c.fillStyle='#ffffff'; rr(c,300,352,176,112,18); c.fill(); var dg=c.createLinearGradient(0,352,0,464); dg.addColorStop(0,'#6fd6f6'); dg.addColorStop(1,'#1e9be9'); c.fillStyle=dg; rr(c,308,376,160,80,14); c.fill(); }
    else if(i===1||i===2){ for(q=0;q<4;q++){ var sy=104+q*84; for(k=0;k<22;k++){ c.fillStyle=CLR[Math.floor(R()*8)]; var bh=36+R()*26; rr(c,9+k*22.8,sy+62-bh,18,bh,5); c.fill(); c.fillStyle='rgba(255,255,255,0.45)'; c.fillRect(12+k*22.8,sy+66-bh,4,bh-10); } shelf(c,sy+62); }
      if(i===2){ c.fillStyle='#ffffff'; rr(c,344,78,164,366,16); c.fill(); var fg=c.createLinearGradient(0,90,0,440); fg.addColorStop(0,'#e6fbff'); fg.addColorStop(1,'#7fd8f4'); c.fillStyle=fg; rr(c,354,90,144,338,10); c.fill(); for(q=0;q<5;q++) for(k=0;k<7;k++){ c.fillStyle=CLR[Math.floor(R()*8)]; rr(c,362+k*19,104+q*64,14,46,6); c.fill(); } } }
    else if(i===3){ for(k=0;k<8;k++){ var gx=48+k*59, gy=214+((k*31)%36); c.fillStyle=CLR[k%6]; c.beginPath(); c.ellipse(gx,gy+34,20,18,0,0,7); c.fill(); c.beginPath(); c.ellipse(gx,gy+8,15,14,0,0,7); c.fill(); c.fillStyle='rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(gx-6,gy+26,7,5,-0.6,0,7); c.fill(); c.fillStyle='#e8d6b4'; c.fillRect(gx-3,gy-96,6,108); } shelf(c,300); for(k=0;k<10;k++){ c.fillStyle=CLR[(k*3)%8]; rr(c,18+k*50,340,38,38,8); c.fill(); } shelf(c,380); }
    else if(i===4){ for(k=0;k<5;k++){ var mx=14+k*100; c.fillStyle='#ffffff'; rr(c,mx,196,90,234,14); c.fill(); c.strokeStyle='rgba(40,110,150,0.35)'; c.lineWidth=2; c.stroke(); var pg=c.createRadialGradient(mx+37,302,4,mx+45,312,34); pg.addColorStop(0,'#e6fbff'); pg.addColorStop(0.6,'#4fc3ee'); pg.addColorStop(1,'#1e86cf'); c.fillStyle=pg; c.beginPath(); c.arc(mx+45,312,33,0,7); c.fill(); c.strokeStyle='#c3d2dc'; c.lineWidth=7; c.stroke(); c.fillStyle='rgba(255,255,255,0.8)'; c.beginPath(); c.ellipse(mx+34,298,12,7,-0.6,0,7); c.fill(); c.fillStyle=k%2?'#a6e22e':'#3fc6f2'; rr(c,mx+12,212,40,14,7); c.fill(); } }
    else if(i===5){ for(q=0;q<2;q++){ for(k=0;k<7;k++){ c.fillStyle=CLR[(k+q*3)%8]; rr(c,20+k*70,104+q*82,58,58,8); c.fill(); c.fillStyle='rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(20+k*70,150+q*82); c.lineTo(66+k*70,104+q*82); c.lineTo(20+k*70,104+q*82); c.fill(); } shelf(c,162+q*82); } for(k=0;k<4;k++){ c.fillStyle='#ffffff'; rr(c,14+k*126,326,112,104,12); c.fill(); for(q=0;q<13;q++){ c.fillStyle=CLR[Math.floor(R()*8)]; c.fillRect(22+k*126+q*7.6,308,6,30); } } }
    else if(i===7){ for(k=0;k<3;k++){ var bx=34+k*160; c.fillStyle='#ffffff'; rr(c,bx-6,112,128,170,22); c.fill(); var mg=c.createLinearGradient(bx,118,bx+116,276); mg.addColorStop(0,'#cfeefb'); mg.addColorStop(0.5,'#8fd4f2'); mg.addColorStop(1,'#e2f8ff'); c.fillStyle=mg; rr(c,bx,118,116,158,18); c.fill(); c.fillStyle=['#1e9be9','#5db81f','#ff8a3c'][k]; rr(c,bx+22,298,72,82,20); c.fill(); c.fillStyle='#c3d2dc'; c.fillRect(bx+52,380,12,52); c.beginPath(); c.ellipse(bx+58,434,30,7,0,0,7); c.fill(); } }
    if(!em){ c.fillStyle='rgba(120,200,240,0.14)'; c.fillRect(0,0,512,512); c.fillStyle='rgba(255,255,255,0.20)'; c.beginPath(); c.moveTo(0,330); c.lineTo(260,0); c.lineTo(400,0); c.lineTo(0,500); c.fill(); }
  }
  for(i=0;i<8;i++){ [g,e].forEach(function(c,ci){ if(ci&&i===6) return; c.save(); c.beginPath(); c.rect((i%4)*512,(i>>2)*512,512,512); c.clip(); c.translate((i%4)*512,(i>>2)*512); draw(c,i,ci); c.restore(); }); }
  return {map:A,emis:B};
}
function doorSheet(){ // 0 panel door, 1 glazed door, 2 steel door, 3 roller shutter
  var c=canvas(1024,512), g=c.getContext('2d'), k;
  function shine(x){ var v=g.createLinearGradient(x,0,x+256,0); v.addColorStop(0,'rgba(255,255,255,0)'); v.addColorStop(0.3,'rgba(255,255,255,0.75)'); v.addColorStop(0.5,'rgba(255,255,255,0.10)'); v.addColorStop(1,'rgba(20,60,90,0.10)'); g.fillStyle=v; g.fillRect(x,0,256,512); }
  function bar(x,y,w,h){ var v=g.createLinearGradient(x,0,x+w,0); v.addColorStop(0,'#8fa3b2'); v.addColorStop(0.4,'#ffffff'); v.addColorStop(1,'#7f94a3'); g.fillStyle=v; g.beginPath(); g.moveTo(x,y+w/2); g.arc(x+w/2,y+w/2,w/2,Math.PI,0); g.lineTo(x+w,y+h-w/2); g.arc(x+w/2,y+h-w/2,w/2,0,Math.PI); g.closePath(); g.fill(); }
  g.fillStyle='#ffffff'; g.fillRect(0,0,1024,512); g.fillStyle='#eef4f7'; g.fillRect(0,0,256,512); shine(0);
  [[60,70],[60,186],[60,302]].forEach(function(b){ g.save(); g.beginPath(); g.moveTo(b[0]+18,b[1]); g.arcTo(b[0]+136,b[1],b[0]+136,b[1]+84,18); g.arcTo(b[0]+136,b[1]+84,b[0],b[1]+84,18); g.arcTo(b[0],b[1]+84,b[0],b[1],18); g.arcTo(b[0],b[1],b[0]+136,b[1],18); g.closePath(); g.clip(); g.translate(b[0],b[1]); skyPane(g,rng(b[1]),136,84,{clouds:0}); g.restore(); g.strokeStyle='rgba(20,60,90,0.35)'; g.lineWidth=3; g.strokeRect(b[0]+1,b[1]+1,134,82); }); bar(214,220,13,110);
  g.save(); g.translate(256,0); g.fillStyle='#f4f8fa'; g.fillRect(0,0,256,512); g.save(); g.beginPath(); g.rect(26,22,204,452); g.clip(); g.translate(26,22); skyPane(g,rng(8),204,452,{top:'#2a86dc'}); g.restore(); bar(206,190,14,150); g.restore();
  g.save(); g.translate(512,0); g.fillStyle='#e6eef3'; g.fillRect(0,0,256,512); g.restore(); shine(512); g.fillStyle='#3fc6f2'; g.fillRect(512,300,256,14); for(k=0;k<8;k++){ g.fillStyle='rgba(20,60,90,0.28)'; g.fillRect(566,392+k*10,148,4); } bar(724,210,13,96);
  for(k=0;k<512;k+=32){ var gr=g.createLinearGradient(0,k,0,k+32); gr.addColorStop(0,'#cfdbe3'); gr.addColorStop(0.4,'#ffffff'); gr.addColorStop(0.9,'#dfe8ee'); gr.addColorStop(1,'#9fb1be'); g.fillStyle=gr; g.fillRect(768,k,256,32); }
  return c;
}
/* glazed tiles, n across the picture: base colour spread between two hues */
function tileCanvas(n,c1,c2,grout,seed){
  var S=512, c=canvas(S,S), g=c.getContext('2d'), hc=canvas(S,S), h=hc.getContext('2d'), r=rng(seed), t=S/n, x, y; g.fillStyle=grout; g.fillRect(0,0,S,S); h.fillStyle='#404040'; h.fillRect(0,0,S,S);
  function q(a,b,k){ return a.map(function(v,i){ return Math.round(v+(b[i]-v)*k); }).join(','); }
  for(y=0;y<n;y++) for(x=0;x<n;x++){ var X=x*t+1.5, Y=y*t+1.5, w=t-3, v=g.createLinearGradient(0,Y,0,Y+w), k=r(); v.addColorStop(0,'rgb('+q(c1,c2,k)+')'); v.addColorStop(1,'rgb('+q(c1,c2,Math.min(1,k+0.22))+')'); g.fillStyle=v; g.fillRect(X,Y,w,w); g.fillStyle='rgba(255,255,255,0.35)'; g.fillRect(X,Y,w,w*0.10); h.fillStyle='#e8e8e8'; h.fillRect(X+1,Y+1,w-2,w-2); }
  return {map:c,h:hc};
}
/* smooth white cladding with fine shadow gaps */
function panelCanvas(px,py,seed){
  var S=512, c=canvas(S,S), g=c.getContext('2d'), hc=canvas(S,S), h=hc.getContext('2d'), r=rng(seed), x, y, w=S/px, k=S/py; g.fillStyle='#fdfeff'; g.fillRect(0,0,S,S); h.fillStyle='#ffffff'; h.fillRect(0,0,S,S);
  for(y=0;y<py;y++) for(x=0;x<px;x++){ var v=g.createLinearGradient(0,y*k,0,y*k+k), b=246+r()*9|0; v.addColorStop(0,'rgb('+b+','+b+','+Math.min(255,b+3)+')'); v.addColorStop(1,'rgb('+(b-9)+','+(b-5)+','+(b-2)+')'); g.fillStyle=v; g.fillRect(x*w,y*k,w,k); g.fillStyle='rgba(60,100,130,0.45)'; g.fillRect(x*w,y*k,w,2.5); g.fillRect(x*w,y*k,2.5,k); h.fillStyle='#202020'; h.fillRect(x*w,y*k,w,4); h.fillRect(x*w,y*k,4,k); }
  return {map:c,h:hc};
}
/* planted roofs and living walls */
function meadowCanvas(){
  var S=512, c=canvas(S,S), g=c.getContext('2d'), r=rng(71), i; g.fillStyle='#5aa82a'; g.fillRect(0,0,S,S);
  for(i=0;i<5200;i++){ var x=r()*S, y=r()*S, l=5+r()*12, a=r()*6.283, hu=78+r()*34; g.strokeStyle='hsla('+hu+','+(58+r()*24)+'%,'+(28+r()*36)+'%,0.75)'; g.lineWidth=1.5+r()*2; [0,1,2,3].forEach(function(q){ var X=x-(q&1?S:0), Y=y-(q&2?S:0); if(q&&(X+l<0||Y+l<0)) return; g.beginPath(); g.moveTo(X,Y); g.lineTo(X+Math.cos(a)*l,Y+Math.sin(a)*l); g.stroke(); }); }
  for(i=0;i<130;i++){ g.fillStyle=['#ffffff','#ffe27a','#ffb0d8','#c9f06a'][Math.floor(r()*4)]; g.beginPath(); g.arc(r()*S,r()*S,1.6+r()*2,0,7); g.fill(); }
  return c;
}
function solarCanvas(){ // one panel: ten by six cells under one sheet of glass
  var c=canvas(256,256), g=c.getContext('2d'), x, y, v=g.createLinearGradient(0,0,256,256); v.addColorStop(0,'#1f5fc4'); v.addColorStop(0.5,'#0d3a8c'); v.addColorStop(1,'#1b4fae'); g.fillStyle=v; g.fillRect(0,0,256,256);
  for(y=0;y<6;y++) for(x=0;x<6;x++){ g.fillStyle='rgba(90,170,255,'+(0.10+((x*7+y*5)%5)*0.03)+')'; g.fillRect(8+x*40.3,8+y*40.3,38,38); g.fillStyle='rgba(220,240,255,0.45)'; g.fillRect(8+x*40.3+12,8+y*40.3,1.2,38); g.fillRect(8+x*40.3+25,8+y*40.3,1.2,38); }
  g.fillStyle='#f2f7fa'; g.fillRect(0,0,256,7); g.fillRect(0,249,256,7); g.fillRect(0,0,7,256); g.fillRect(249,0,7,256);
  g.fillStyle='rgba(255,255,255,0.20)'; g.beginPath(); g.moveTo(7,170); g.lineTo(170,7); g.lineTo(230,7); g.lineTo(7,230); g.fill(); return c;
}
function mat(o){ o.vertexColors=true; return new THREE.MeshStandardMaterial(o); }
K.surfaces=function(){
  if(K.S) return K.S;
  var cb=clapboard(), sh=shingles(), wn=windowSheets(), st=storeSheets(), S=K.S={};
  function rel(c,n,k){ return canTex(K.reliefFrom(c,n,k).image,{data:true}); }
  var white=tileCanvas(6,[250,253,255],[232,243,249],'#b9ccd8',66), blue=tileCanvas(10,[150,226,247],[78,188,232],'#e6f6fc',67), pan=panelCanvas(2,2,68), rib=panelCanvas(4,1,69), stone=panelCanvas(1,1,70), mead=meadowCanvas();
  S.siding=mat({map:canTex(cb),normalMap:rel(cb,256,1.5),roughness:0.46});
  S.roof=mat({map:canTex(sh),normalMap:rel(sh,256,2.2),roughness:0.34});
  S.brick=mat({map:canTex(white.map),normalMap:rel(white.h,256,1.2),roughness:0.20});
  S.brickDark=mat({map:canTex(blue.map),normalMap:rel(blue.h,256,1.2),roughness:0.14,envMapIntensity:1.15});
  S.block=mat({map:canTex(pan.map),normalMap:rel(pan.h,256,1.2),roughness:0.30}); S.stucco=mat({map:canTex(stone.map),color:0xffffff,roughness:0.55});
  S.metal=mat({map:canTex(rib.map),normalMap:rel(rib.h,256,1.4),color:0xf2f7fa,roughness:0.28,metalness:0.25}); S.roofFlat=mat({map:canTex(mead),normalMap:rel(mead,256,1.6),roughness:0.92}); S.conc=mat({map:canTex(stone.map),color:0xe9f0f4,roughness:0.62});
  S.trim=mat({color:0xffffff,roughness:0.34}); S.iron=mat({color:0xffffff,roughness:0.24,metalness:0.35});
  S.door=mat({map:canTex(doorSheet()),roughness:0.22});
  S.glass=mat({map:canTex(wn.map),emissiveMap:canTex(shrink(wn.emis,0.5)),emissive:0xffffff,emissiveIntensity:1,roughness:0.06,metalness:0.10,envMapIntensity:1.2});
  S.store=mat({map:canTex(st.map),emissiveMap:canTex(shrink(st.emis,0.5)),emissive:0xffffff,emissiveIntensity:1,roughness:0.08,metalness:0.05,envMapIntensity:1.0});
  S.glass.userData.nightK=1.35; S.store.userData.nightK=1.25;
  S.lamp=mat({color:0xf4fbff,emissive:0xdff6ff,emissiveIntensity:2.4,roughness:0.3}); S.lamp.userData.nightK=3.2;
  /* the eco kit: planting, solar glass, clear balustrades, domes */
  S.green=mat({map:canTex(K.hedgeMat.map.image),normalMap:K.hedgeMat.normalMap,roughness:0.85,envMapIntensity:0.5});
  S.solar=mat({map:canTex(solarCanvas()),roughness:0.10,metalness:0.35,envMapIntensity:1.3});
  S.clear=mat({color:0xbfeefc,roughness:0.05,metalness:0.1,transparent:true,opacity:0.38,depthWrite:false,envMapIntensity:1.5,side:THREE.DoubleSide});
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
  o=o||{}; var t=o.trim===undefined?0xffffff:o.trim, f=0.085, pane=o.pane===undefined?0:o.pane;
  this.quad('glass',w,h,u,y,0.03,winUV(pane));
  this.box('trim',w+f*2,f,0.10,u,y+h/2+f/2,0.05,t,{skip:'k'}); this.box('trim',f,h,0.10,u-w/2-f/2,y,0.05,t,{skip:'k'}); this.box('trim',f,h,0.10,u+w/2+f/2,y,0.05,t,{skip:'k'});
  this.box('trim',w+f*2+0.12,0.07,0.19,u,y-h/2-0.03,0.09,t,{skip:'k'});
  if(o.bars!==0){ this.box('trim',w,0.045,0.05,u,y+(o.midY||0),0.045,t,{skip:'klr'}); if(w>0.95||o.bars===2) this.box('trim',0.04,h,0.045,u,y,0.045,t,{skip:'ktb'}); }
  if(o.shutter!==undefined){ [-1,1].forEach(function(s){ this.box('trim',w*0.44,h+0.04,0.05,u+s*(w/2+f+w*0.22+0.02),y,0.03,o.shutter,{skip:'k'}); for(var k=0;k<5;k++) this.box('trim',w*0.36,0.035,0.03,u+s*(w/2+f+w*0.22+0.02),y-h/2+0.14+k*(h-0.2)/4.4,0.065,o.shutter,{skip:'k'}); },this); }
  if(o.box){ this.box('trim',w+0.1,0.16,0.24,u,y-h/2-0.17,0.14,0xffffff,{skip:'k'}); this.box('green',w,0.20,0.20,u,y-h/2+0.02,0.16,0xd6ffa0,{skip:'kb',uv:0.9}); }
  return this;
};
Wall.prototype.door=function(u,w,h,kind,col,o){
  o=o||{}; var t=o.trim===undefined?0xffffff:o.trim, y0=o.y0||0;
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
Wall.prototype.lamp=function(u,y){ this.box('iron',0.05,0.05,0.42,u,y+0.16,0.21,0xffffff); this.box('iron',0.26,0.10,0.26,u,y+0.10,0.42,0xffffff); this.box('lamp',0.18,0.035,0.18,u,y+0.035,0.42,0xffffff); return this; };
K.Wall=Wall;

/* ---- a house ---- spec: x,z,w,d (footprint), floors, ridgeX (ridge
   runs along x), face (+1/-1: front wall faces +z/-z), doorX, seed */
var SIDING=[0xffffff,0xdff4fd,0xfff6dc,0xe6f7d2,0xf4f9fc,0xcdeefb,0xffe9dc];

K.house=function(B,o){
  var r=rng(o.seed*7919+13), x=o.x,z=o.z,w=o.w,d=o.d, fl=o.floors||1, ph=0.34, H=ph+2.85*fl+(fl>1?0.05:0.05), brick=r()<0.28, stripe;
  var key=brick?'brick':'siding', col=brick?0xffffff:SIDING[Math.floor(r()*SIDING.length)], uv=brick?1.7:1.5;
  var trim=r()<0.7?0xffffff:0xeaf6fc, shut=[0x3fc6f2,0x8fd63a,0x1e9be9,0x35c2b0][Math.floor(r()*4)], doorC=[0x1e9be9,0x7cc82a,0x17b3a6,0xffa41c,0x3fc6f2][Math.floor(r()*5)];
  var roofC=[0x2b9fe0,0x2fbcae,0x7cc83a,0x56b8ea][Math.floor(r()*4)];
  B.box('conc',w+0.10,ph,d+0.10,x,ph/2,z,0xffffff,{uv:2,skip:'tb'});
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
    B.face('trim',P(hl*s,y0,ha*s),P(-hl*s,y0,ha*s),P(-hl*s,y1,0),P(hl*s,y1,0),null,0xeef6fa); // soffit
    B.face('trim',P(-hl*s,y0-0.06,ha*s),P(hl*s,y0-0.06,ha*s),P(hl*s,y0+th,ha*s),P(-hl*s,y0+th,ha*s),null,trim);
    [-1,1].forEach(function(e){ var a=[P(e*hl,y0-0.05,ha*s),P(e*hl,y1-0.05,0),P(e*hl,y1+th,0),P(e*hl,y0+th,ha*s)]; if(e*s>0) B.face('trim',a[0],a[1],a[2],a[3],null,trim); else B.face('trim',a[3],a[2],a[1],a[0],null,trim); });
    /* gutter + downpipe */
    var g0=P(-hl+0.05,y0+0.02,(ha+0.06)*s), g1=P(hl-0.05,y0+0.02,(ha+0.06)*s); B.rod('trim',g0,g1,0.055,6,trim);
    var dp=P((hl-ov-0.12)*(s),0.2,(across/2+0.06)*s), dt=P((hl-ov-0.12)*(s),y0,(across/2+0.06)*s); B.rod('trim',dp,dt,0.038,6,trim);
  });
  B.rod('trim',P(-hl,H+rise+th,0),P(hl,H+rise+th,0),0.075,6,0xffffff);
  /* solar panels on the slope that gets the sun */
  if(r()<0.72){ var ss=r()<0.5?-1:1, n2=Math.max(2,Math.floor(along/1.45)-2), sw=1.18, L2=Math.hypot(ha,rise+drop), sl=(rise+drop)/ha, up=0.07;
    function R2(a,t){ var c=ha*(1-t), yy=H-drop+th+(rise+drop)*t+up; return P(a,yy,c*ss); }
    for(var pi=0;pi<n2;pi++){ var a0=-n2*sw*0.62/1.18+pi*sw*1.05; if(a0+sw>hl-0.5) break; var A0=R2(ss>0?a0:a0+sw,0.26), B0=R2(ss>0?a0+sw:a0,0.26), C0=R2(ss>0?a0+sw:a0,0.80), D0=R2(ss>0?a0:a0+sw,0.80); B.face('solar',A0,B0,C0,D0,[[0,0],[1,0],[1,2],[0,2]],0xffffff); } }
  [-1,1].forEach(function(e){ var A=P(e*along/2,H,-across/2), C=P(e*along/2,H,across/2), T=P(e*along/2,H+rise,0), t=[[0,0],[across/uv,0],[across/uv/2,rise/uv]];
    if(e>0) B.face(key,C,A,T,null,t,col); else B.face(key,A,C,T,null,t,col); });
  /* chimney */
  if(r()<0.75){ var ca=(r()<0.5?-1:1)*(along/2-0.9), cc=across*0.14, cp=P(ca,0,cc), cy=H+rise+0.75; B.box('stucco',0.72,cy-H+0.6,0.60,cp[0],(cy+H-0.6)/2,cp[2],0xffffff,{uv:1.7,skip:'tb'}); B.box('trim',0.86,0.10,0.74,cp[0],cy+0.05,cp[2],roofC); B.cyl('iron',0.10,0.12,0.30,cp[0],cy+0.24,cp[2],8,0xffffff); }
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
  front.box('conc',pw,ph,pd,du,ph/2,pd/2,0xffffff,{uv:2,skip:'bk'}); front.box('conc',1.5,ph*0.5,0.34,du,ph*0.25,pd+0.17,0xffffff,{uv:2,skip:'bk'});
  [-1,1].forEach(function(s){ front.box('trim',0.12,py-ph,0.12,du+s*(pw/2-0.12),ph+(py-ph)/2,pd-0.12,trim,{skip:'tb'}); front.box('trim',0.05,0.06,pd-0.2,du+s*(pw/2-0.12),ph+0.86,pd/2,trim); for(i=0;i<6;i++) front.box('trim',0.035,0.80,0.035,du+s*(pw/2-0.12),ph+0.44,0.16+i*0.20,trim,{skip:'tb'}); });
  front.box('trim',pw+0.16,0.16,pd+0.10,du,py+0.08,pd/2+0.03,trim);
  var q0=front.p(du-pw/2-0.18,pd+0.2), q1=front.p(du+pw/2+0.18,pd+0.2), q2=front.p(du+pw/2+0.18,0.02), q3=front.p(du-pw/2-0.18,0.02);
  B.face('roof',[q0[0],py+0.17,q0[1]],[q1[0],py+0.17,q1[1]],[q2[0],py+0.62,q2[1]],[q3[0],py+0.62,q3[1]],[[0,0],[1.4,0],[1.4,0.75],[0,0.75]],roofC);
  [[-1,q0,q3],[1,q1,q2]].forEach(function(e){ var a=[e[1][0],py+0.17,e[1][1]], b=[e[2][0],py+0.17,e[2][1]], c=[e[2][0],py+0.62,e[2][1]]; if(e[0]>0) B.face('trim',a,b,c,null,null,trim); else B.face('trim',b,a,c,null,null,trim); });
  front.box('lamp',0.12,0.20,0.12,du+0.86,ph+1.72,0.09,0xffffff); front.box('iron',0.15,0.03,0.15,du+0.86,ph+1.84,0.09,0x25282d);
  front.box('trim',0.80,0.03,0.46,du,ph+0.016,0.32,roofC);
  var lp=front.p(du+0.86,0.4);
  return {porch:[lp[0],ph+1.72,lp[1]],posts:[front.p(du-pw/2+0.12,pd-0.12),front.p(du+pw/2-0.12,pd-0.12)],H:H+rise};
};
/* ---- roof gear, shared by shops and towers ---- */
K.roofGear=function(B,x,z,w,d,y,seed,big){
  var r=rng(seed*31+7), i, k;
  /* a bank of tilted solar panels, two rows on a big roof */
  var n=Math.max(2,Math.floor((w-3)/1.6)), rows=big?2:1; n=Math.min(n,big?6:5);
  for(k=0;k<rows;k++) for(i=0;i<n;i++){ var sx=x+(i-(n-1)/2)*1.5, sz=z-d*(big?0.06:0.02)+k*2.1; B.quad('solar',1.38,1.50,sx,y+0.62,sz,0,[0,0,1,1],0xffffff,-0.98); B.box('iron',0.05,0.62,0.05,sx,y+0.40,sz-0.52,0xffffff,{skip:'tb'}); }
  n=big?2:1; for(i=0;i<n;i++){ var ax=x+(r()-0.5)*(w-3.0), az=z-d*0.34, s=0.8+r()*0.4; B.box('metal',1.25*s,0.72*s,1.0*s,ax,y+0.12+0.36*s,az,0xffffff); B.cyl('iron',0.33*s,0.33*s,0.07,ax,y+0.15+0.72*s,az,12,0xcfdfe8); }
  for(i=0;i<(big?3:2);i++){ var vx=x+(r()-0.5)*(w-1.4), vz=z+d*0.40-r()*0.5; B.cyl('trim',0.30,0.24,0.46,vx,y+0.23,vz,10,0xffffff); B.geo('green',K._ball||(K._ball=new THREE.IcosahedronGeometry(0.115,1)),new THREE.Matrix4().makeScale(4.2,4.4,4.2).setPosition(vx,y+0.78,vz),0xd6ffa0); }
  if(big){
    /* a glazed stair house and a slim wind turbine */
    var bx=x-w*0.22, bz=z+d*0.22; B.box('brickDark',2.4,2.3,2.2,bx,y+1.15,bz,0xffffff,{uv:1.7,skip:'b'}); B.box('trim',2.8,0.16,2.6,bx,y+2.38,bz,0xffffff); new Wall(B,bx,bz,1.1,0).door(0,0.9,2.0,1,0xffffff,{});
    var a0=[x+w*0.34,y,z-d*0.36]; B.rod('trim',a0,[a0[0],y+4.6,a0[2]],0.055,8,0xffffff); B.box('trim',0.16,0.16,0.42,a0[0],y+4.62,a0[2]+0.06,0xffffff); for(i=0;i<3;i++){ var an=i*2.0944+r(); B.box('trim',0.13,1.45,0.03,a0[0]-Math.sin(an)*0.76,y+4.62+Math.cos(an)*0.76,a0[2]+0.30,0xffffff,{rz:an}); }
  }
};
/* a glass garden dome (it stands where the water tanks used to) */
K.waterTank=function(B,x,z,y){
  var g=new THREE.SphereGeometry(1.75,16,8,0,Math.PI*2,0,Math.PI/2), M=new THREE.Matrix4().makeTranslation(x,y+0.55,z), i;
  B.cyl('trim',1.90,1.96,0.50,x,y+0.30,z,18,0xffffff); B.cyl('trim',1.93,1.93,0.07,x,y+0.44,z,18,0x3fc6f2); B.geo('clear',g,M,0xffffff);
  for(i=0;i<6;i++){ var a=i/6*Math.PI, q, p0=null; for(q=0;q<=8;q++){ var t=q/8*Math.PI, p1=[x+Math.cos(t)*Math.cos(a)*1.76,y+0.55+Math.sin(t)*1.76,z+Math.cos(t)*Math.sin(a)*1.76]; if(p0) B.rod('trim',p0,p1,0.028,4,0xffffff); p0=p1; } }
  for(i=0;i<5;i++){ var b=i*1.257, rr2=i?0.95:0; B.geo('green',K._ball||(K._ball=new THREE.IcosahedronGeometry(0.115,1)),new THREE.Matrix4().makeScale(5.2,5.8+(i%3)*1.4,5.2).setPosition(x+Math.cos(b)*rr2,y+0.95,z+Math.sin(b)*rr2),i%2?0xd6ffa0:0xffffff); }
};
/* ---- a tower ---- spec: x,z,w,d,h, fac (0-3 facade key), front ry,
   shops: tiles for the street floor, escape: true for garden balconies */
K.tower=function(B,o){
  var r=rng(o.seed*977+5), x=o.x,z=o.z,w=o.w,d=o.d,h=o.h, g=3.9, key='facade'+o.fac, base=o.fac%2?'brickDark':'brick';
  var accent=[0x8fd63a,0x3fc6f2,0x1e9be9,0x35c2b0][o.fac], stone=0xffffff, tw=17.5, th=19.5, i;
  B.box(key,w,h-g,d,x,g+(h-g)/2,z,0xffffff,{uv:tw,uvy:th,uo:Math.floor(r()*7)/7,skip:'tb'});
  B.box(base,w+0.12,g,d+0.12,x,g/2,z,0xffffff,{uv:1.7,skip:'tb'});
  B.box('trim',w+0.50,0.36,d+0.50,x,g+0.05,z,stone); B.box('trim',w+0.54,0.08,d+0.54,x,g-0.17,z,accent); B.box('conc',w+0.24,0.45,d+0.24,x,0.22,z,0xffffff,{skip:'b'});
  /* a clean white crown, one line of colour, a glass rail and a meadow on top */
  B.box('trim',w+0.36,0.62,d+0.36,x,h-0.30,z,stone); B.box('trim',w+0.40,0.09,d+0.40,x,h-0.66,z,accent); B.box('trim',w+0.70,0.14,d+0.70,x,h+0.05,z,stone);
  [[0,d/2+0.18,w+0.5,0],[0,-d/2-0.18,w+0.5,0],[w/2+0.18,0,d+0.5,1],[-w/2-0.18,0,d+0.5,1]].forEach(function(q){ B.box('clear',q[3]?0.05:q[2],0.80,q[3]?q[2]:0.05,x+q[0],h+0.52,z+q[1],0xffffff,{skip:'b'}); B.box('trim',q[3]?0.09:q[2]+0.04,0.07,q[3]?q[2]+0.04:0.09,x+q[0],h+0.95,z+q[1],stone); });
  B.box('roofFlat',w+0.1,0.06,d+0.1,x,h+0.13,z,0xffffff,{uv:4,skip:'b'});
  K.roofGear(B,x,z,w,d,h+0.16,o.seed,true); if(o.tank) K.waterTank(B,x+w*0.24,z+d*0.26,h+0.16);
  /* street floor */
  var F=new Wall(B,x,z,d/2+0.06,o.front), fw=w; if(Math.abs(Math.sin(o.front))>0.5){ F=new Wall(B,x,z,w/2+0.06,o.front); fw=d; }
  var tiles=o.shops||[3,5], unit=(fw-2.2)/tiles.length, aw=[[0x3fc6f2,0xffffff],[0x8fd63a,0xffffff],[0x1e9be9,0xffffff],[0xffb21a,0xffffff]];
  tiles.forEach(function(t,i){ var u=-fw/2+0.35+unit*(i+0.5); F.storefront(u,unit-0.7,0.08,2.75,Math.max(2,Math.round(unit/1.5)),t,0xffffff,[0x3fc6f2,0xffffff,0x8fd63a,0x1e9be9][(i+o.seed)%4]); if(t!==6) F.awning(u,unit-0.5,3.42,1.15,aw[(i+o.seed)%4][0],aw[(i+o.seed)%4][1]); });
  F.door(fw/2-0.95,1.05,2.35,1,0xffffff,{trim:stone}); F.box('conc',1.7,0.12,0.6,fw/2-0.95,0.06,0.3,0xffffff,{skip:'b'}); F.lamp(fw/2-0.95,2.75);
  for(i=1;i<tiles.length;i++) F.box(base,0.5,3.0,0.16,-fw/2+0.35+unit*i,1.55,0.05,0xffffff,{uv:1.7,skip:'k'});
  /* hanging gardens: white slabs, clear rails, planting along the edge */
  if(o.escape){ var ew=3.6, eu=o.escapeU===undefined?-fw*0.18:o.escapeU, fl=3.25, y, n=0;
    for(y=g+0.55;y<h-2.2;y+=fl,n++){ var off=n%2?0.55:-0.55;
      F.box('trim',ew,0.16,1.25,eu+off,y,0.64,0xffffff); F.box('trim',ew+0.02,0.05,1.27,eu+off,y-0.09,0.64,accent);
      F.box('clear',ew-0.06,0.86,0.04,eu+off,y+0.52,1.20,0xffffff,{skip:'b'}); [-1,1].forEach(function(s){ F.box('clear',0.04,0.86,1.10,eu+off+s*(ew/2-0.05),y+0.52,0.64,0xffffff,{skip:'b'}); }); F.box('trim',ew,0.05,0.07,eu+off,y+0.96,1.20,0xffffff);
      F.box('green',ew-0.5,0.46,0.34,eu+off,y+0.31,0.98,n%2?0xffffff:0xd6ffa0,{uv:1.0,skip:'b'}); if(n%2===0) F.box('green',ew*0.42,0.62,0.10,eu+off+ew*0.18,y-0.34,1.27,0xd6ffa0,{uv:1.0});
    }
  }
  /* a green wall down one plain side */
  var S1=new Wall(B,x,z,(fw===w?w:d)/2,o.front+Math.PI/2), sd=(fw===w?d:w); S1.box('green',1.5,h-g-1.4,0.12,sd/2-1.1,g+(h-g)/2,0.05,0xe6ffc0,{uv:1.4,skip:'kb'});
  return {lamp:F.p(fw/2-0.95,0.42)};
};

/* where the windows are in a facade picture: glass shines, brick doesn't */
K.glossFrom=function(img,n){
  var c=canvas(n,n), g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(img,0,0,n,n); var id=g.getImageData(0,0,n,n), d=id.data;
  for(var i=0;i<d.length;i+=4){ var R=d[i],G=d[i+1],B=d[i+2], lum=(R*0.3+G*0.59+B*0.11), glass=B>R*1.22?1:0, leaf=G>B*1.12, v=glass?20:(leaf?225:104); d[i]=d[i+1]=d[i+2]=v; }
  g.putImageData(id,0,0); return canTex(c,{data:true});
};
/* a picture on a wall: clean and glossy */
K.mural=function(w,h,draw,seed){
  var c=canvas(w,h), g=c.getContext('2d'), r=rng(seed||5), i; draw(g,w,h); g.globalCompositeOperation='destination-out';
  g.globalCompositeOperation='source-over'; var t=canTex(c); t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({map:t,transparent:true,opacity:1,roughness:0.25,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
};
/* ---- Main Street shops ---- spec: x,z,w,h,d, front ry, kind */
K.shop=function(B,o){
  var x=o.x,z=o.z,w=o.w,h=o.h,d=o.d, k=o.kind, key=k==='tires'?'brickDark':(k==='market'?'brick':'block'), uv=1.7, i;
  var tint=0xffffff, cap=k==='gas'?0x8fd63a:(k==='market'?0x8fd63a:0x3fc6f2);
  B.box(key,w,h,d,x,h/2,z,tint,{uv:uv,skip:'tb'}); B.box('conc',w+0.10,0.42,d+0.10,x,0.21,z,0xffffff,{uv:2,skip:'tb'});
  B.box('roofFlat',w-0.2,0.06,d-0.2,x,h+0.03,z,0xffffff,{uv:3,skip:'b'});
  [[0,d/2-0.08,w+0.1,0.32],[0,-d/2+0.08,w+0.1,0.32],[w/2-0.08,0,0.32,d],[-w/2+0.08,0,0.32,d]].forEach(function(q){ B.box(key,q[2],0.62,q[3],x+q[0],h+0.30,z+q[1],tint,{uv:uv,skip:'b'}); B.box('trim',q[2]+0.10,0.10,q[3]+0.10,x+q[0],h+0.65,z+q[1],cap); });
  K.roofGear(B,x,z,w,d,h+0.06,o.seed||1,false);
  var F=new Wall(B,x,z,d/2,o.front), L=new Wall(B,x,z,w/2,o.front-Math.PI/2), R=new Wall(B,x,z,w/2,o.front+Math.PI/2), Bk=new Wall(B,x,z,d/2,o.front+Math.PI), lamps=[];
  if(k==='tires'){
    [-w*0.33,-w*0.07].forEach(function(u){ F.door(u,3.0,2.95,3,0xffffff,{trim:0xffffff}); F.box('iron',3.3,0.10,0.5,u,0.02,0.2,0xffffff); F.lamp(u,3.35); lamps.push(F.p(u,0.42)); [-1,1].forEach(function(s){ F.box('trim',0.16,0.9,0.16,u+s*1.72,0.45,0.35,0xa6e22e); }); });
    F.storefront(w*0.29,4.3,0.05,2.75,3,0,0xffffff,0x3fc6f2); F.door(w*0.29+2.75,0.0001,0.0001,1,0xffffff); F.lamp(w*0.29,3.2); lamps.push(F.p(w*0.29,0.42));
    for(i=0;i<4;i++) for(var q=0;q<4+(i%2);q++){ var tp=F.p(w*0.135+(i%2)*0.02,0.55+0*i), a=F.p(-w*0.47+(i>1?0.72:0),0.5+(i%2)*0.72); (K.tyreSpots=K.tyreSpots||[]).push([a[0],0.122+q*0.242,a[1],1,q*1.3+i]); }
  } else if(k==='market'){
    F.storefront(-w*0.26,5.2,0.05,2.75,3,1,0xffffff,0x8fd63a); F.storefront(w*0.29,4.4,0.05,2.75,3,1,0xffffff,0x8fd63a); F.door(w*0.05,1.15,2.5,1,0xffffff,{trim:0xffffff}); F.lamp(w*0.05,2.95); lamps.push(F.p(w*0.05,0.42));
    F.awning(-w*0.26,5.4,3.30,1.35,0x7cc82a,0xffffff); F.awning(w*0.29,4.6,3.30,1.35,0x7cc82a,0xffffff);
    /* produce out front */
    var fruit=[0xff5230,0xffa41c,0x8fd63a,0xffe04a,0xff7fb0]; for(i=0;i<5;i++){ var u=-w*0.26-2.0+i*1.0; F.box('trim',0.90,0.52,0.62,u,0.26,0.62,0xffffff); F.box('trim',0.94,0.16,0.66,u,0.60,0.62,0x8fd63a); for(q=0;q<9;q++){ var fp=F.p(u-0.28+(q%3)*0.28,0.42+Math.floor(q/3)*0.20); B.geo('trim',K._ball||(K._ball=new THREE.IcosahedronGeometry(0.115,1)),new THREE.Matrix4().makeTranslation(fp[0],0.72,fp[1]),fruit[i]); } }
  } else {
    F.storefront(-w*0.16,4.2,0.05,2.25,3,2,0xffffff,0x8fd63a); F.door(w*0.29,1.05,2.2,1,0xffffff,{trim:0xffffff}); F.box('trim',w+0.06,0.26,0.05,0,h-0.30,0.02,0x7cc82a); F.lamp(w*0.29,2.55); lamps.push(F.p(w*0.29,0.42));
  }
  /* the plain sides: pipes, meters, a service door, high windows */
  [L,R].forEach(function(S,j){ S.box('iron',0.11,h,0.11,-d/2+0.45,h/2,0.07,0x5a554c,{skip:'tb'}); S.box('metal',0.42,0.62,0.16,d/2-0.9,1.35,0.08,0xb0b4b8); S.box('iron',0.05,1.0,0.05,d/2-0.9,0.55,0.08,0x5a554c); if(j) S.window(d*0.12,h-1.15,1.1,0.55,{pane:5,bars:2}); });
  Bk.door(w*0.25,1.0,2.1,2,0xffffff,{}); Bk.lamp(w*0.25,2.5); [-w*0.30,-w*0.08].forEach(function(u){ Bk.window(u,h-1.2,1.3,0.6,{pane:4,bars:2}); });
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
  /* front: white tiled piers on pale stone feet, a gloss band above the doors */
  piers.forEach(function(p,k){
    B.box('brick',p[1],3.9,0.36,p[0],1.95,10.2,0xffffff,{uv:1.7,skip:'tb'});
    var pw=k===0||k===5?1.02:0.56, px=k===0?-12.86:(k===5?12.86:p[0]);
    B.box('brick',pw,3.98,0.24,px,1.99,10.46,0xffffff,{uv:1.7,skip:'bk'}); B.box('conc',pw+0.10,0.46,0.34,px,0.23,10.48,0xffffff,{uv:1.6,skip:'bk'}); B.box('trim',pw+0.10,0.10,0.30,px,3.98,10.47,0x3fc6f2,{skip:'k'});
    B.cyl('trim',0.075,0.075,0.92,px,0.46,10.86,10,0xffffff); B.cyl('trim',0.078,0.078,0.12,px,0.70,10.86,10,0x8fd63a); B.geo('trim',new THREE.SphereGeometry(0.075,10,5,0,Math.PI*2,0,Math.PI/2),new THREE.Matrix4().makeTranslation(px,0.92,10.86),0xffffff); // bollards
  });
  B.box('trim',26.75,1.36,0.36,0,4.58,10.2,0xffffff,{skip:'tb'}); B.box('metal',26.75,1.30,0.06,0,4.60,10.41,0xffffff,{uv:1.5,skip:'k'});
  B.box('trim',26.90,0.10,0.24,0,3.93,10.45,0x8fd63a); B.box('trim',26.95,0.16,0.46,0,5.42,10.30,0xffffff); B.box('trim',26.85,0.07,0.38,0,5.30,10.32,0x3fc6f2);
  /* a raised centre behind the sign */
  B.box('trim',10.6,0.92,0.34,0,5.88,10.16,0xffffff,{skip:'b'}); B.box('trim',10.8,0.13,0.50,0,6.38,10.18,0x3fc6f2); [-5.38,5.38].forEach(function(x){ B.box('trim',0.12,0.94,0.42,x,5.87,10.18,0xffffff); });
  /* planting along the top on either side of it */
  [-9.4,9.4].forEach(function(x){ B.box('trim',7.4,0.26,0.60,x,5.62,10.12,0xffffff,{skip:'b'}); B.box('green',7.2,0.44,0.46,x,5.92,10.12,0xffffff,{uv:1.2,skip:'b'}); });
  /* gooseneck lamps over every pier */
  [-7.5,-2.5,2.5,7.5].forEach(function(u){ F.box('iron',0.05,0.05,0.62,u,4.24,0.55,0xffffff); F.box('iron',0.30,0.12,0.30,u,4.16,0.86,0xffffff); F.box('lamp',0.20,0.035,0.20,u,4.085,0.86,0xffffff); lamps.push([u,4.0,11.05]); });
  /* sides and back: white panels over an aqua tiled dado, high windows */
  function flank(W,len){
    W.box('brickDark',len,1.30,0.34,0,0.65,0,0xffffff,{uv:2.0,skip:'tb'}); W.box('block',len,3.95,0.34,0,3.27,0,0xffffff,{uv:2.0,skip:'tb'}); W.box('trim',len,0.09,0.36,0,1.32,0.01,0x8fd63a,{skip:''});
    var n=Math.round(len/4.2), k; for(k=0;k<=n;k++) W.box('trim',0.24,5.2,0.16,-len/2+0.14+k*(len-0.28)/n,2.6,0.24,0xffffff,{skip:'tb'});
    for(k=0;k<n;k++){ var wu=-len/2+0.14+(k+0.5)*(len-0.28)/n; if(k%2===0||n<6) W.window(wu,4.05,2.0,0.85,{pane:(k*3+1)%4,bars:2}); else W.box('green',2.3,2.6,0.10,wu,2.9,0.20,0xe6ffc0,{uv:1.4,skip:'k'}); }
    W.box('trim',len+0.3,0.16,0.44,0,5.42,0.06,0xffffff); W.box('trim',len+0.2,0.07,0.38,0,5.30,0.06,0x3fc6f2);
  }
  flank(L,20.7); flank(R,20.7); flank(Bk,26.7);
  [[L,-8.7],[R,8.7]].forEach(function(q){ q[0].box('iron',0.13,5.2,0.13,q[1],2.6,0.33,0xffffff,{skip:'tb'}); q[0].box('iron',0.17,0.10,0.20,q[1],1.5,0.32,0xcfdfe8); });
  R.box('metal',0.70,1.05,0.26,-3.4,1.75,0.30,0xffffff); R.box('iron',0.06,1.2,0.06,-3.4,0.60,0.28,0xffffff); R.door(4.2,1.05,2.15,2,0xffffff,{}); R.lamp(4.2,2.45); L.box('metal',1.35,1.05,0.75,2.1,0.62,0.62,0xffffff); L.box('iron',0.95,0.06,0.02,2.1,0.80,1.00,0xb9cbd6); L.box('iron',0.95,0.06,0.02,2.1,0.58,1.00,0xb9cbd6);
  Bk.door(-6,1.1,2.2,2,0xffffff,{}); Bk.lamp(-6,2.55);
  /* roof: a meadow, a row of skylights over the bays, solar panels */
  B.box('roofFlat',26.7,0.30,20.9,0,5.35,0,0xffffff,{uv:4,skip:'b'});
  [-10,-5,0,5,10].forEach(function(x){ B.box('trim',2.7,0.26,1.7,x,5.60,-1.4,0xffffff,{skip:'b'}); B.box('glass',2.45,0.06,1.45,x,5.75,-1.4,0xffffff); });
  K.roofGear(B,0,-6.2,22,5.4,5.5,91,false); B.cyl('metal',0.42,0.42,0.75,8.4,5.86,4.4,14,0xffffff); B.cyl('metal',0.62,0.30,0.30,8.4,6.38,4.4,14,0xffffff);
  /* the frame that carries the roof sign */
  [-4.6,-1.55,1.55,4.6].forEach(function(x){ B.rod('iron',[x,5.45,8.2],[x,8.75,8.2],0.055,6,0xffffff); B.rod('iron',[x,5.45,6.6],[x,7.9,8.15],0.040,5,0xffffff); });
  [6.65,8.70].forEach(function(y){ B.rod('iron',[-4.9,y,8.2],[4.9,y,8.2],0.05,6,0xffffff); });
  return lamps;
};
/* the big roof sign: gel letters, aqua and lime, lit from inside */
K.roofSign=function(){
  function draw(lit){ var c=canvas(1024,256), g=c.getContext('2d'); g.lineJoin='round'; g.textAlign='center'; g.textBaseline='middle';
    if(!lit) g.clearRect(0,0,1024,256); else { g.fillStyle='#000'; g.fillRect(0,0,1024,256); }
    function word(t,x,y,px,top,mid,low){ g.font=window.AeroKit.font(px,800);
      if(!lit){ g.lineWidth=30; g.strokeStyle='#c3d6e2'; g.strokeText(t,x,y+5); g.lineWidth=26; g.strokeStyle='#ffffff'; g.strokeText(t,x,y); }
      var v=g.createLinearGradient(0,y-px*0.40,0,y+px*0.40); v.addColorStop(0,top); v.addColorStop(0.49,mid); v.addColorStop(0.51,lit?mid:window.AeroKit.shade(mid,-0.16)); v.addColorStop(1,low); g.fillStyle=v; g.fillText(t,x,y);
      if(!lit){ g.save(); g.beginPath(); g.rect(0,y-px*0.42,1024,px*0.40); g.clip(); g.globalAlpha=0.42; g.fillStyle='#ffffff'; g.fillText(t,x,y-2); g.restore(); }
    }
    g.font=window.AeroKit.font(100,800); var wa=g.measureText('AUTO').width/100, wd=g.measureText('DREAM').width/100, px=Math.min(178,(1024-40-56)/(wa+wd)), x0=(1024-(wa+wd)*px-34)/2; word('AUTO',x0+wa*px/2,118,px,'#7fdcff','#1e9be9','#8fe6ff'); word('DREAM',x0+wa*px+34+wd*px/2,118,px,'#d2f57a','#6cc21e','#d8ff7a');
    g.lineCap='round'; g.lineWidth=lit?7:13; g.strokeStyle='#ffffff'; g.beginPath(); g.moveTo(60,226); g.bezierCurveTo(330,250,640,206,964,226); g.stroke(); if(!lit){ g.lineWidth=6; g.strokeStyle='#3fc6f2'; g.stroke(); }
    return c; }
  var col=canTex(draw(false)), em=canTex(draw(true)); [col,em].forEach(function(t){ t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping; });
  var m=new THREE.MeshStandardMaterial({map:col,emissiveMap:em,emissive:0xffffff,emissiveIntensity:1.6,alphaTest:0.4,roughness:0.12,side:THREE.DoubleSide}); m.name='rk-roofsign';
  m.userData.redraw=function(){ col.image=draw(false); em.image=draw(true); col.needsUpdate=em.needsUpdate=true; };
  return m;
};
/* outside face of a sectional roll-up door: white gloss, frosted glass */
K.rollDoor=function(){
  if(K._rd) return K._rd; var W=512,H=464, c=canvas(W,H), g=c.getContext('2d'), hc=canvas(W,H), h=hc.getContext('2d'), ec=canvas(W,H), e=ec.getContext('2d'), i,k, n=5, sh=H/n;
  var gr=g.createLinearGradient(0,0,0,H); gr.addColorStop(0,'#ffffff'); gr.addColorStop(1,'#e2edf3'); g.fillStyle=gr; g.fillRect(0,0,W,H); h.fillStyle='#808080'; h.fillRect(0,0,W,H); e.fillStyle='#000'; e.fillRect(0,0,W,H);
  function rr(q,x,y,w,hh,r2){ q.beginPath(); q.moveTo(x+r2,y); q.arcTo(x+w,y,x+w,y+hh,r2); q.arcTo(x+w,y+hh,x,y+hh,r2); q.arcTo(x,y+hh,x,y,r2); q.arcTo(x,y,x+w,y,r2); q.closePath(); }
  for(i=0;i<n;i++){ var y=i*sh; g.fillStyle='rgba(30,80,115,0.45)'; g.fillRect(0,y+sh-4,W,4); g.fillStyle='rgba(255,255,255,0.9)'; g.fillRect(0,y,W,3); h.fillStyle='#202020'; h.fillRect(0,y+sh-5,W,5);
    for(k=0;k<4;k++){ var x=k*W/4+12, w=W/4-24, yy=y+14, hh=sh-32;
      if(i===1||i===2){ g.save(); rr(g,x,yy,w,hh,14); g.clip(); g.translate(x,yy); skyPane(g,rng(40+i*4+k),w,hh,{clouds:0,top:i===1?'#3aa0e8':'#5cc0f0'}); g.restore(); g.strokeStyle='#ffffff'; g.lineWidth=4; rr(g,x,yy,w,hh,14); g.stroke(); h.fillStyle='#505050'; rr(h,x-2,yy-2,w+4,hh+4,14); h.fill();
        var lg=e.createLinearGradient(0,yy,0,yy+hh); lg.addColorStop(0,'#f2fdff'); lg.addColorStop(1,'#8fd8f0'); e.fillStyle=lg; rr(e,x,yy,w,hh,14); e.fill(); }
      else { g.strokeStyle='rgba(40,100,140,0.22)'; g.lineWidth=2; rr(g,x,yy,w,hh,12); g.stroke(); h.fillStyle='#9a9a9a'; rr(h,x,yy,w,hh,12); h.fill(); h.fillStyle='#8a8a8a'; rr(h,x+6,yy+6,w-12,hh-12,10); h.fill(); } } }
  var st=g.createLinearGradient(0,H-24,0,H); st.addColorStop(0,'#c9f06a'); st.addColorStop(1,'#5db81f'); g.fillStyle=st; g.fillRect(0,H-22,W,22); g.fillStyle='rgba(255,255,255,0.55)'; g.fillRect(0,H-20,W,7);
  var m=new THREE.MeshStandardMaterial({map:canTex(c),normalMap:canTex(K.reliefFrom(hc,512,2.0).image,{data:true}),emissiveMap:canTex(ec),emissive:0xffffff,emissiveIntensity:0.8,roughness:0.20,metalness:0.05}); m.name='rk-rolldoor'; m.userData.nightK=1.0;
  return (K._rd=m);
};
/* the edge of town: white panels between posts, a hedge along the top */
K.wallRun=function(B,x1,z1,x2,z2,h){
  var L=Math.hypot(x2-x1,z2-z1), ry=Math.atan2(-(z2-z1),x2-x1), cx=(x1+x2)/2, cz=(z1+z2)/2, n=Math.max(1,Math.round(L/6)), i;
  B.box('block',L,h-0.16,0.26,cx,(h-0.16)/2,cz,0xffffff,{uv:2.0,ry:ry,skip:'tb'}); B.box('conc',L,0.30,0.32,cx,0.15,cz,0xffffff,{uv:2,ry:ry,skip:'tb'}); B.box('trim',L,0.06,0.30,cx,h-0.42,cz,0x3fc6f2,{ry:ry,skip:'lr'}); B.box('trim',L+0.04,0.12,0.44,cx,h-0.10,cz,0xffffff,{ry:ry,skip:''});
  B.box('green',L-0.1,0.52,0.40,cx,h+0.20,cz,0xffffff,{uv:1.2,ry:ry,skip:'b'});
  for(i=0;i<=n;i++){ var t=i/n, px=x1+(x2-x1)*t, pz=z1+(z2-z1)*t; B.box('block',0.46,h+0.10,0.46,px,(h+0.10)/2,pz,0xffffff,{uv:2.0,ry:ry,skip:'b'}); B.box('trim',0.58,0.10,0.58,px,h+0.14,pz,0xffffff,{ry:ry}); }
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
  var pc=canvas(256,64), g=pc.getContext('2d'); g.fillStyle='#eceae2'; g.fillRect(0,0,256,64); g.fillStyle='#2456a6'; g.fillRect(0,0,256,13); g.fillStyle='#fff'; g.font='700 10px "Noto Sans Condensed",sans-serif'; g.textAlign='center'; g.fillText('T E X A S',128,10); g.fillStyle='#1a1c22'; g.font='700 40px "Noto Sans Condensed","Noto Sans",sans-serif'; g.fillText('DRM 4821',128,54);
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
  if(checks) for(var x=0;x<w;x+=h/4) for(var y=0;y<2;y++){ g.fillStyle=((x/(h/4)+y)%2)?'#2c7a12':'#ffffff'; g.fillRect(x,h-h/2+y*h/4,h/4,h/4); }
  if(text){ g.fillStyle=fg; g.font='800 '+Math.round(h*(checks?0.46:0.84))+'px "Noto Sans Condensed","Noto Sans",sans-serif'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(text,w/2,checks?h*0.25:h*0.54); }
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
/* ---- the same car from across the street ----
   Up close a car is fourteen trips to the graphics chip. From thirty-odd
   metres nobody can tell, so there every part of it, wheels and all, is one
   mesh; only the lamps stay separate, because they switch. parts: [{g, mat
   (Matrix4), c, r, m, mask, own}] - own = the part carries its own colours,
   and what its mask marks takes c, r, m instead. */
function farMesh(parts){
  var nv=0, ni=0, vo=0, io=0, v=new V3(), nm=new THREE.Matrix3();
  parts.forEach(function(q){ nv+=q.g.attributes.position.count; ni+=q.g.index?q.g.index.count:q.g.attributes.position.count; });
  var P=new Float32Array(nv*3), N=new Float32Array(nv*3), A=new Uint8Array(nv*3), S=new Uint8Array(nv*3), I=nv>65535?new Uint32Array(ni):new Uint16Array(ni);
  parts.forEach(function(q){
    var g=q.g, p=g.attributes.position, n=g.attributes.normal, aC=q.own&&g.attributes.aC, aS=q.own&&g.attributes.aS, c=q.c&&q.c.isColor?q.c:new THREE.Color(q.c===undefined?0xffffff:q.c), k, j;
    var cr=Math.round(Math.sqrt(Math.min(1,c.r))*255), cg=Math.round(Math.sqrt(Math.min(1,c.g))*255), cb=Math.round(Math.sqrt(Math.min(1,c.b))*255), ro=Math.round((q.r===undefined?0.6:q.r)*255), me=Math.round((q.m||0)*255);
    if(q.mat) nm.getNormalMatrix(q.mat);
    for(k=0;k<p.count;k++){ j=(vo+k)*3;
      v.fromBufferAttribute(p,k); if(q.mat) v.applyMatrix4(q.mat); P[j]=v.x; P[j+1]=v.y; P[j+2]=v.z;
      v.fromBufferAttribute(n,k); if(q.mat) v.applyMatrix3(nm).normalize(); N[j]=v.x; N[j+1]=v.y; N[j+2]=v.z;
      if(aS&&aS.getX(k)<0.5){ A[j]=Math.round(aC.getX(k)*255); A[j+1]=Math.round(aC.getY(k)*255); A[j+2]=Math.round(aC.getZ(k)*255); S[j]=0; S[j+1]=Math.round(aS.getY(k)*255); S[j+2]=Math.round(aS.getZ(k)*255); }
      else { A[j]=cr; A[j+1]=cg; A[j+2]=cb; S[j]=q.mask?255:0; S[j+1]=ro; S[j+2]=me; } }
    var ix=g.index, cnt=ix?ix.count:p.count, flip=q.mat&&q.mat.determinant()<0;
    for(k=0;k<cnt;k+=3){ var a=ix?ix.getX(k):k, b=ix?ix.getX(k+1):k+1, d=ix?ix.getX(k+2):k+2; I[io++]=a+vo; I[io++]=(flip?d:b)+vo; I[io++]=(flip?b:d)+vo; }
    vo+=p.count;
  });
  var o=new THREE.BufferGeometry(); o.setAttribute('position',new THREE.BufferAttribute(P,3)); o.setAttribute('normal',new THREE.BufferAttribute(N,3)); o.setAttribute('aC',new THREE.BufferAttribute(A,3,true)); o.setAttribute('aS',new THREE.BufferAttribute(S,3,true));
  o.setIndex(new THREE.BufferAttribute(I,1)); o.computeBoundingSphere(); return o;
}
function farPaint(color){ var m=fuseMat(new THREE.MeshStandardMaterial({color:color,metalness:0.20,roughness:0.24,envMapIntensity:1.15})); m.name='paint'; return m; } // named like the paint, so a respray reaches it
var farCache={};
function farCar(kind,S,C){
  if(farCache[kind]) return farCache[kind];
  var L=[{g:C.paint,mask:1},{g:C.trim,own:1},{g:C.glass,c:0x0d1216,r:0.06},{g:C.lamp,c:0x3a2f1c,r:0.4}].filter(function(q){ return q.g; }), rim=S.wheel==='steel'?0x9ba0a6:0xb9bfc6;
  [[1,1],[-1,1],[1,-1],[-1,-1]].forEach(function(p){ var m=new THREE.Matrix4().makeRotationY(p[0]<0?Math.PI:0); m.setPosition(p[0]*(S.W/2-0.125),S.wr,p[1]*S.wb/2); L.push({g:C.wheel,own:1,c:rim,r:0.30,m:0.85,mat:m}); });
  return (farCache[kind]=farMesh(L));
}
/* any loaded model, the same way: each part takes the average colour of its
   picture. isPaint(material) marks what the car's own colour goes on. */
var farModels={};
K.farModel=function(key,root,isPaint,color,skip){
  if(!farModels[key]){
    var inv=new THREE.Matrix4(), L=[], tones=new Map(); root.updateWorldMatrix(true,true); inv.copy(root.matrixWorld).invert();
    function tone(m){
      if(tones.has(m)) return tones.get(m); var c=m.color?m.color.clone():new THREE.Color(1,1,1), im=m.map&&m.map.image;
      if(im&&im.width) try{ var k=canvas(8,8), g=k.getContext('2d',{willReadFrequently:true}), d, t=[0,0,0], a=0, i; g.drawImage(im,0,0,8,8); d=g.getImageData(0,0,8,8).data; for(i=0;i<256;i+=4){ var w=d[i+3]/255; t[0]+=d[i]*w; t[1]+=d[i+1]*w; t[2]+=d[i+2]*w; a+=w; } if(a>0) c.multiply(new THREE.Color().setRGB(t[0]/a/255,t[1]/a/255,t[2]/a/255,THREE.SRGBColorSpace)); }catch(e){}
      tones.set(m,c); return c;
    }
    (function walk(o){ if(!o.visible||(skip&&skip.indexOf(o)>=0)) return; o.children.forEach(walk); if(!o.isMesh||o.isSkinnedMesh) return; var m=Array.isArray(o.material)?o.material[0]:o.material, g=o.geometry; if(!g.attributes.normal||m.isMeshBasicMaterial) return;
      L.push({g:g,mat:new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld),mask:isPaint(m)?1:0,c:m.transparent&&m.opacity<0.9?0x0d1216:tone(m),r:m.roughness===undefined?0.5:m.roughness,m:m.metalness||0}); })(root);
    farModels[key]=farMesh(L);
  }
  var far=new THREE.Mesh(farModels[key],farPaint(color)); far.name='car-far'; far.castShadow=true; far.visible=false; return far;
};
/* one car: {body, near, far, spinWheels, wheelFL, wheelFR, headMat, tailMat, lightMats, spec} */
K.buildCar=function(kind,color,o){
  o=o||{}; var S=CARS[kind]||CARS.sedan, C=carParts(CARS[kind]?kind:'sedan'), M=carMats(), g=new THREE.Group(), near=new THREE.Group(), far=new THREE.Mesh(farCar(CARS[kind]?kind:'sedan',S,C),farPaint(color));
  g.add(near); far.name='car-far'; far.castShadow=true; far.visible=false; g.add(far);
  var paint=o.flat?new THREE.MeshStandardMaterial({color:color,metalness:0.25,roughness:0.36,envMapIntensity:1.05}):new THREE.MeshPhysicalMaterial({color:color,metalness:0.20,roughness:0.38,clearcoat:0.85,clearcoatRoughness:0.06,envMapIntensity:1.05});
  paint.name='paint';
  var rim=fuseMat(new THREE.MeshStandardMaterial({color:S.wheel==='steel'?0x9ba0a6:0xb9bfc6,roughness:0.30,metalness:0.85,envMapIntensity:1.05})); rim.name='rim';
  var head=fuseMat(new THREE.MeshStandardMaterial({color:0xf2f6ff,emissive:0xf4f6ff,emissiveIntensity:0.55,roughness:0.10,metalness:0.2,envMapIntensity:1.35})); head.name='rk-car-head';
  var fm=head.onBeforeCompile; head.onBeforeCompile=function(sh,r){ fm(sh,r); sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=mix(0.10,1.0,vFS.x);'); }; head.customProgramCacheKey=function(){ return 'rkFuse1h'; };
  var tail=new THREE.MeshStandardMaterial({color:0x8a0f10,emissive:0xff1e14,emissiveIntensity:0.35,roughness:0.18,metalness:0.05,envMapIntensity:1.1}); tail.name='rk-car-tail';
  var mats={paint:paint,head:head,tail:tail,glass:M.glass,trim:M.trim,lamp:M.lamp}, lights=null;
  if(kind==='cop'){ lights=[new THREE.MeshStandardMaterial({color:0x3a0a0a,emissive:0xff2a20,emissiveIntensity:2.6,roughness:0.25}),new THREE.MeshStandardMaterial({color:0x0a0a3a,emissive:0x2a5cff,emissiveIntensity:2.6,roughness:0.25})]; mats.copR=lights[0]; mats.copB=lights[1]; }
  ['paint','trim','head','tail','lamp','copR','copB','glass'].forEach(function(k){ if(!C[k]||!mats[k]) return; var m=new THREE.Mesh(C[k],mats[k]); m.castShadow=k==='paint'||k==='trim'; m.name='car-'+k; if(k==='glass') m.renderOrder=5; (k==='head'||k==='tail'||k==='copR'||k==='copB'?g:near).add(m); });
  /* signwriting: both doors in one mesh */
  if(kind==='cop'||kind==='taxi'){
    var dg=C.decal; if(!dg){ var DB=new Batch(), dw=(kind==='cop'?1.50:1.60)/2, dh=(kind==='cop'?0.35:0.40)/2, dx=S.W/2+0.007, dy=0.71, dz=0.12;
      DB.face('d',[dx,dy-dh,dz+dw],[dx,dy-dh,dz-dw],[dx,dy+dh,dz-dw],[dx,dy+dh,dz+dw],null,0xffffff); DB.face('d',[-dx,dy-dh,dz-dw],[-dx,dy-dh,dz+dw],[-dx,dy+dh,dz+dw],[-dx,dy+dh,dz-dw],null,0xffffff); dg=C.decal=DB.geometry('d'); }
    var dk=kind==='cop'?'_pol':'_cab'; if(!K[dk]) K[dk]=new THREE.MeshStandardMaterial({map:kind==='cop'?decal('Police',null,'#1262c4',512,128):decal('City Cab','rgba(0,0,0,0)','#0f4f1a',512,128,true),transparent:true,roughness:0.4,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    var dm=new THREE.Mesh(dg,K[dk]); dm.renderOrder=1; near.add(dm);
  }
  var spins=[], fl=null, fr=null;
  [[1,1],[-1,1],[1,-1],[-1,-1]].forEach(function(p){
    var steer=new THREE.Group(), spin=new THREE.Group(), t=new THREE.Mesh(C.wheel,rim); steer.position.set(p[0]*(S.W/2-0.125),S.wr,p[1]*S.wb/2); steer.add(spin); spin.add(t); if(p[0]<0) t.rotation.y=Math.PI; t.castShadow=true; t.name='car-wheel';
    near.add(steer); spins.push(spin); if(p[1]>0){ if(p[0]>0) fl=steer; else fr=steer; }
  });
  return {body:g,near:near,far:far,spinWheels:spins,wheelFL:fl,wheelFR:fr,headMat:head,tailMat:tail,lightMats:lights,spec:S};
};

/* ================= STATIC BATCHING =================
   The town was over a thousand separate little boxes and tubes, each
   one its own trip to the graphics chip. Anything that never moves is
   poured into a few meshes per 64 m square: plain-coloured parts share
   one material (colour, gloss and metal travel with the vertices),
   everything else is joined with whatever wears the same material.
   Nothing about the picture changes. */
function plainMat(m,vc){
  return m.type==='MeshStandardMaterial'&&!m.map&&!m.normalMap&&!m.roughnessMap&&!m.metalnessMap&&!m.emissiveMap&&!m.alphaMap&&!m.aoMap&&!m.bumpMap&&!m.lightMap&&!m.envMap&&
    !m.transparent&&m.opacity===1&&!m.alphaTest&&m.side===THREE.FrontSide&&!m.flatShading&&(!m.vertexColors||vc)&&!m.wireframe&&m.depthWrite&&m.depthTest&&!m.polygonOffset&&m.colorWrite&&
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
  /* whatever else the corners carry (own colours, gloss, sway) comes along */
  var more=fused?[]:extras(list[0].geometry).map(function(name){ var a=list[0].geometry.attributes[name]; return {name:name,s:a.itemSize,norm:a.normalized,d:new (a.array.constructor)(nv*a.itemSize)}; });
  var I=nv>65535?new Uint32Array(ni):new Uint16Array(ni), vo=0, io=0;
  list.forEach(function(n){
    var g=n.geometry, p=g.attributes.position, q=g.attributes.normal, u=g.attributes.uv, k, c, j;
    more.forEach(function(e){ var a=g.attributes[e.name], x, y; if(a.array.constructor===e.d.constructor&&!a.isInterleavedBufferAttribute) e.d.set(a.array.subarray(0,p.count*e.s),vo*e.s); else for(x=0;x<p.count;x++) for(y=0;y<e.s;y++) e.d[(vo+x)*e.s+y]=e.norm?Math.round(a.getComponent(x,y)*255):a.getComponent(x,y); });
    mt.copy(n.matrixWorld); if(to) mt.premultiply(to); var flip=mt.determinant()<0; nm.getNormalMatrix(mt);
    for(k=0;k<p.count;k++){
      j=(vo+k)*3; v.fromBufferAttribute(p,k).applyMatrix4(mt); P[j]=v.x; P[j+1]=v.y; P[j+2]=v.z;
      v.fromBufferAttribute(q,k).applyMatrix3(nm).normalize(); N[j]=v.x; N[j+1]=v.y; N[j+2]=v.z;
      if(T&&u){ T[(vo+k)*2]=u.getX(k); T[(vo+k)*2+1]=u.getY(k); }
      if(CO){ c=g.attributes.color; CO[j]=c?c.getX(k):1; CO[j+1]=c?c.getY(k):1; CO[j+2]=c?c.getZ(k):1; }
    }
    if(fused){ var m=n.material, r=Math.round(Math.sqrt(Math.min(1,m.color.r))*255), gg=Math.round(Math.sqrt(Math.min(1,m.color.g))*255), bb=Math.round(Math.sqrt(Math.min(1,m.color.b))*255), ro=Math.round(m.roughness*255), me=Math.round(m.metalness*255);
      var vc=m.vertexColors&&g.attributes.color;
      for(k=0;k<p.count;k++){ j=(vo+k)*3; if(vc){ r=Math.round(Math.sqrt(Math.min(1,m.color.r*vc.getX(k)))*255); gg=Math.round(Math.sqrt(Math.min(1,m.color.g*vc.getY(k)))*255); bb=Math.round(Math.sqrt(Math.min(1,m.color.b*vc.getZ(k)))*255); }
        AC[j]=r; AC[j+1]=gg; AC[j+2]=bb; AS[j]=0; AS[j+1]=ro; AS[j+2]=me; } }
    var ix=g.index, cnt=ix?ix.count:p.count;
    for(k=0;k<cnt;k+=3){ var i0=ix?ix.getX(k):k, i1=ix?ix.getX(k+1):k+1, i2=ix?ix.getX(k+2):k+2; I[io++]=i0+vo; I[io++]=(flip?i2:i1)+vo; I[io++]=(flip?i1:i2)+vo; }
    vo+=p.count;
  });
  var geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(P,3)); geo.setAttribute('normal',new THREE.BufferAttribute(N,3));
  if(T) geo.setAttribute('uv',new THREE.BufferAttribute(T,2)); if(CO) geo.setAttribute('color',new THREE.BufferAttribute(CO,3));
  if(fused){ geo.setAttribute('aC',new THREE.BufferAttribute(AC,3,true)); geo.setAttribute('aS',new THREE.BufferAttribute(AS,3,true)); }
  more.forEach(function(e){ geo.setAttribute(e.name,new THREE.BufferAttribute(e.d,e.s,e.norm)); });
  geo.setIndex(new THREE.BufferAttribute(I,1)); geo.computeBoundingSphere();
  var out=new THREE.Mesh(geo,fused?fusedMaterial(m0.envMapIntensity):m0), n0=list[0];
  out.castShadow=n0.castShadow; out.receiveShadow=n0.receiveShadow; out.renderOrder=n0.renderOrder; out.name='batch'; return out;
}
function extras(g){ return Object.keys(g.attributes).filter(function(n){ return n!=='position'&&n!=='normal'&&n!=='uv'&&n!=='color'; }).sort(); }
function binKey(n,f){ var m=n.material, a=n.geometry.attributes; return [f?'':extras(n.geometry).join('+'),n.castShadow?1:0,n.receiveShadow?1:0,n.renderOrder,f?'F'+m.envMapIntensity.toFixed(1):m.uuid,(!f&&m.vertexColors&&a.color)?'c':'',(!f&&!a.uv)?'n':''].join('|'); }
/* a mesh that wears several materials (a tower: walls, roof) as one mesh
   per material, so its parts can be joined with their like */
K.unstack=function(root){
  var L=[]; root.traverse(function(n){ if(n.isMesh&&Array.isArray(n.material)&&n.geometry.groups.length&&!n.children.length) L.push(n); });
  L.forEach(function(n){
    var g=n.geometry, by=new Map(), ix=g.index, k;
    g.groups.forEach(function(q){ var m=n.material[q.materialIndex]; if(!m) return; var l=by.get(m)||[]; by.set(m,l); for(k=q.start;k<q.start+q.count;k++) l.push(ix?ix.getX(k):k); });
    by.forEach(function(l,m){
      var used=new Map(), a=g.attributes, out=new THREE.BufferGeometry(), I=l.map(function(v){ if(!used.has(v)) used.set(v,used.size); return used.get(v); }), src=Array.from(used.keys());
      Object.keys(a).forEach(function(name){ var A=a[name], s=A.itemSize, d=new Float32Array(src.length*s); src.forEach(function(v,i){ for(var j=0;j<s;j++) d[i*s+j]=A.getComponent(v,j); }); out.setAttribute(name,new THREE.BufferAttribute(d,s)); });
      out.setIndex(I); var q=new THREE.Mesh(out,m); q.position.copy(n.position); q.quaternion.copy(n.quaternion); q.scale.copy(n.scale); q.castShadow=n.castShadow; q.receiveShadow=n.receiveShadow; q.renderOrder=n.renderOrder; n.parent.add(q);
    });
    n.parent.remove(n);
  });
  return L.length;
};
/* repeats that never move (userData.fixed) as loose meshes, for batchStatic to
   pour in with everything else: thirty little sets of four were thirty trips */
K.unpackFixed=function(scene){
  var L=[], n=0; scene.traverse(function(o){ if(o.isInstancedMesh&&o.userData.fixed&&!Array.isArray(o.material)&&(!o.instanceColor||plainMat(o.material))) L.push(o); });
  L.forEach(function(o){
    var tints={}, M=new THREE.Matrix4(), c=new THREE.Color(); o.updateMatrix();
    for(var i=0;i<o.count;i++){
      var m=o.material; if(o.instanceColor){ o.getColorAt(i,c); var k=c.getHexString(); m=tints[k]||(tints[k]=o.material.clone()); m.color.copy(o.material.color).multiply(c); }
      o.getMatrixAt(i,M); var q=new THREE.Mesh(o.geometry,m); q.matrix.multiplyMatrices(o.matrix,M); q.matrix.decompose(q.position,q.quaternion,q.scale); q.matrixAutoUpdate=false; q.castShadow=o.castShadow; q.receiveShadow=o.receiveShadow; q.renderOrder=o.renderOrder; o.parent.add(q); n++;
    }
    o.parent.remove(o); o.dispose();
  });
  return n;
};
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
    for(var r=n;r&&!room;r=r.parent) if(r.userData&&r.userData.room) room=r.userData.room; // the piers between the doors stand right on the line
    var f=!o.ground&&plainMat(m), key=(o.ground?'g':room||Math.floor((c.x+4096)/cell)+','+Math.floor((c.z+4096)/cell))+'|'+binKey(n,f);
    (bins[key]=bins[key]||{f:f,l:[],room:room}).l.push(n);
  });
  /* what comes to a few hundred triangles in the whole town needs no
     squares either: seven menu boards in seven squares were seven trips */
  if(!o.ground){
    var kinds={};
    Object.keys(bins).forEach(function(key){
      var b=bins[key], k=key.slice(key.indexOf('|')+1), m=b.l[0].material, t=0, flat=true; if(b.room) return;
      b.l.forEach(function(n){ var g=n.geometry; t+=(g.index?g.index.count:g.attributes.position.count)/3; sph.copy(g.boundingSphere).applyMatrix4(n.matrixWorld); if(sph.center.y>0.25) flat=false; });
      if(m.transparent&&!flat) return; // clear panes are painted back to front, so they stay where they are
      b.t=t; (kinds[k]=kinds[k]||[]).push(key);
    });
    Object.keys(kinds).forEach(function(k){
      var l=kinds[k].sort(function(a,b){ return bins[a].t-bins[b].t; }), all=0, sum=0, one=null; if(l.length<2) return;
      l.forEach(function(key){ all+=bins[key].t; });
      l.forEach(function(key){ var b=bins[key]; if(all>4000&&(b.t>600||sum+b.t>6000)) return; sum+=b.t; if(!one) one=b; else { one.l=one.l.concat(b.l); delete bins[key]; } });
    });
  }
  var root=new THREE.Group(), shop=new THREE.Group(), apt=new THREE.Group(), back=new THREE.Matrix4().makeTranslation(0,0,29);
  root.name=o.ground?'static-ground':'static-batch'; shop.name='static-shop'; apt.name='static-apt'; apt.position.z=-29; // the zone switch reads a group's own position
  Object.keys(bins).forEach(function(key){ var b=bins[key]; if(b.l.length<2) return; var out=pour(b.l,b.f,b.room==='apt'&&!o.ground?back:null); out.matrixAutoUpdate=false; (o.ground?root:b.room==='apt'?apt:b.room==='shop'?shop:root).add(out); stats.to++; stats.from+=b.l.length; taken=taken.concat(b.l); });
  taken.forEach(function(n){ if(n.parent) n.parent.remove(n); if(o.dispose) n.geometry.dispose(); });
  [root,shop,apt].forEach(function(r){ if(r.children.length){ scene.add(r); r.updateMatrixWorld(true); } }); return root;
};
/* one moving thing made of many parts (a ride, a cart, a car model):
   the parts are joined, the thing itself still moves as before.
   Parts under a child listed in "apart" stay with that child. */
K.fuseRigid=function(group,apart,vc){
  var bins={}, inv=new THREE.Matrix4(), taken=[]; group.updateWorldMatrix(true,true); inv.copy(group.matrixWorld).invert();
  (function walk(n){ if(n!==group&&((apart&&apart.indexOf(n)>=0)||!n.visible||n.userData.live)) return; if(n!==group&&poolable(n)&&!(n.material.transparent&&n.material.depthWrite)){ var f=plainMat(n.material,vc), key=binKey(n,f); (bins[key]=bins[key]||{f:f,l:[]}).l.push(n); } n.children.forEach(walk); })(group);
  Object.keys(bins).forEach(function(k){ var b=bins[k]; if(b.l.length<2) return; group.add(pour(b.l,b.f,inv)); taken=taken.concat(b.l); });
  taken.forEach(function(n){ if(n.parent) n.parent.remove(n); }); return taken.length;
};
/* ---- a plant or a lamp post that stands in five parts of town used to be
   five trips: every still planting of one model becomes a single mesh (two
   for what throws a shadow, south and north, so the sun's own pass only
   draws the half you are in) ---- */
K.joinInstances=function(scene,o){
  o=o||{}; var ids=new Map(), bins={}, root=new THREE.Group(), stats={from:0,to:0}, w=new THREE.Matrix4(), c=new THREE.Color(), split=o.split===undefined?99:o.split; root.name='static-batch';
  function id(x){ if(!ids.has(x)) ids.set(x,ids.size+1); return ids.get(x); }
  scene.updateMatrixWorld(true);
  scene.traverse(function(n){
    if(!n.isInstancedMesh||!n.geometry.userData.still||Array.isArray(n.material)||n.children.length) return;
    for(var q=n;q;q=q.parent){ if(!q.visible||(q.userData&&(q.userData.keepHidden||q.userData.live))) return; if(q.parent===scene&&q.position.z<-20) return; }
    for(var i=0;i<n.count;i++){
      n.getMatrixAt(i,w); w.premultiply(n.matrixWorld);
      var k=id(n.geometry)+'|'+id(n.material)+'|'+(n.castShadow?(w.elements[14]<split?'s':'n'):'')+'|'+(n.receiveShadow?1:0)+'|'+n.renderOrder, b=bins[k]||(bins[k]={n:n,m:[],c:[],tint:false,src:[]});
      b.m.push(w.clone()); if(n.instanceColor){ n.getColorAt(i,c); b.tint=true; b.c.push(c.clone()); } else b.c.push(null); if(b.src.indexOf(n)<0) b.src.push(n);
    }
  });
  var gone=[];
  Object.keys(bins).forEach(function(k){
    var b=bins[k], im=new THREE.InstancedMesh(b.n.geometry,b.n.material,b.m.length); b.m.forEach(function(m,i){ im.setMatrixAt(i,m); if(b.tint) im.setColorAt(i,b.c[i]||c.setRGB(1,1,1)); });
    im.instanceMatrix.needsUpdate=true; if(im.instanceColor) im.instanceColor.needsUpdate=true; im.castShadow=b.n.castShadow; im.receiveShadow=b.n.receiveShadow; im.renderOrder=b.n.renderOrder; im.name=b.n.name; im.matrixAutoUpdate=false; im.computeBoundingSphere(); root.add(im); stats.to++;
    b.src.forEach(function(s){ if(gone.indexOf(s)<0) gone.push(s); });
  });
  gone.forEach(function(s){ s.parent.remove(s); stats.from++; }); if(root.children.length) scene.add(root); root.updateMatrixWorld(true); return stats;
};
/* ---- every tree, bush and tuft, planted for good ----
   Joined by model they were still thirty trips, twice over with their
   shadows, and all of them were worked out even with your back to them.
   Here the plants themselves are poured together: one mesh of leaves and one
   of trunks for the south, the north and the strip. Each corner of a leaf
   remembers its own root, so the wind moves them exactly as before. */
K.bakePlants=function(scene){
  var bins={}, gone=[], w=new THREE.Matrix4(), nm=new THREE.Matrix3(), v=new V3(), O=new V3(), c=new THREE.Color(), root=new THREE.Group(), stats={from:0,to:0,corners:0}; root.name='static-batch';
  scene.updateMatrixWorld(true);
  scene.traverse(function(n){
    if(!n.isInstancedMesh||!n.geometry.userData.still||n.children.length) return;
    var kind=n.material===K.leafMat?'leaf':n.material===K.grassMat?'grass':n.material===K.barkMat?'bark':'', i, k, b; if(!kind) return;
    for(var q=n;q;q=q.parent){ if(!q.visible||(q.userData&&(q.userData.keepHidden||q.userData.live))) return; if(q.parent===scene&&q.position.z<-20) return; }
    for(i=0;i<n.count;i++){
      n.getMatrixAt(i,w); w.premultiply(n.matrixWorld); var x=w.elements[12], z=w.elements[14];
      k=[kind,n.castShadow?1:0,n.receiveShadow?1:0,x>100?'e':z<99?'s':'n'].join('|'); b=bins[k]||(bins[k]={kind:kind,cast:n.castShadow,receive:n.receiveShadow,l:[],nv:0,ni:0});
      var tint=null; if(n.instanceColor){ n.getColorAt(i,c); tint=[c.r,c.g,c.b]; }
      b.l.push({g:n.geometry,m:w.clone(),t:tint}); b.nv+=n.geometry.attributes.position.count; b.ni+=n.geometry.index?n.geometry.index.count:n.geometry.attributes.position.count;
    }
    gone.push(n);
  });
  var mats={leaf:K.leafMatStill,grass:K.grassMatStill,bark:K.barkMat};
  Object.keys(bins).forEach(function(k){
    var b=bins[k], leafy=b.kind!=='bark', P=new Float32Array(b.nv*3), N=new Int8Array(b.nv*4), T=leafy?new Uint16Array(b.nv*2):new Float32Array(b.nv*2), A=leafy?new Uint8Array(b.nv*4):null, R=leafy?new Float32Array(b.nv*3):null, I=b.nv>65535?new Uint32Array(b.ni):new Uint16Array(b.ni), vo=0, io=0;
    b.l.forEach(function(q){
      var a=q.g.attributes, p=a.position, ix=q.g.index, j; nm.getNormalMatrix(q.m); O.setFromMatrixPosition(q.m);
      for(j=0;j<p.count;j++){
        var o=vo+j; v.fromBufferAttribute(p,j).applyMatrix4(q.m); P[o*3]=v.x; P[o*3+1]=v.y; P[o*3+2]=v.z;
        v.fromBufferAttribute(a.normal,j).applyMatrix3(nm).normalize(); N[o*4]=Math.round(v.x*127); N[o*4+1]=Math.round(v.y*127); N[o*4+2]=Math.round(v.z*127);
        if(leafy){
          T[o*2]=Math.round(Math.min(1,Math.max(0,a.uv.getX(j)))*65535); T[o*2+1]=Math.round(Math.min(1,Math.max(0,a.uv.getY(j)))*65535);
          for(var e=0;e<3;e++) A[o*4+e]=Math.min(255,Math.round((a.color?a.color.array[j*3+e]:1)*(q.t?q.t[e]:1)*200)); A[o*4+3]=Math.min(255,Math.round((a.aSway?a.aSway.getX(j):0)*160));
          R[o*3]=O.x; R[o*3+1]=O.y; R[o*3+2]=O.z;
        } else { T[o*2]=a.uv.getX(j); T[o*2+1]=a.uv.getY(j); }
      }
      if(ix) for(j=0;j<ix.count;j++) I[io++]=ix.getX(j)+vo; else for(j=0;j<p.count;j++) I[io++]=j+vo;
      vo+=p.count;
    });
    var g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(P,3)); g.setAttribute('normal',new THREE.BufferAttribute(N,4,true)); g.setAttribute('uv',new THREE.BufferAttribute(T,2,leafy));
    if(leafy){ g.setAttribute('aT',new THREE.BufferAttribute(A,4,true)); g.setAttribute('aO',new THREE.BufferAttribute(R,3)); }
    g.setIndex(new THREE.BufferAttribute(I,1)); g.computeBoundingSphere();
    var m=new THREE.Mesh(g,mats[b.kind]); m.name='plants-'+b.kind; m.castShadow=b.cast; m.receiveShadow=b.receive; m.matrixAutoUpdate=false; root.add(m); stats.to++; stats.corners+=b.nv;
  });
  gone.forEach(function(n){ n.parent.remove(n); n.dispose(); stats.from++; });
  if(root.children.length) scene.add(root); root.updateMatrixWorld(true); return stats;
};
/* A clear pane with two faces was drawn twice, back then front, and the
   renderer worked its whole shader key out again both times. Once is enough
   for window glass and lamp covers. And a glow turned down to nothing used
   to be painted all the same, whole floors of it: now it says so itself. */
function lit(){ return this.opacity>0.002; }
K.tidy=function(root){
  var n=0; root.traverse(function(o){ if(!o.material) return; (Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){
    if(!m.transparent) return;
    if(m.side===THREE.DoubleSide&&!m.forceSinglePass){ m.forceSinglePass=true; n++; }
    if((m.isSpriteMaterial||m.isMeshBasicMaterial)&&(Object.getOwnPropertyDescriptor(m,'visible')||{}).value===true){ Object.defineProperty(m,'visible',{configurable:true,enumerable:true,get:lit,set:function(){}}); }
  }); }); return n;
};
/* ---- every lettered sign in town on shared sheets ----
   Each sign was its own little picture, so forty of them were forty trips.
   Here the still, unlit ones are copied side by side onto big sheets and
   joined into one mesh per sheet. The letters keep their full size. Signs
   that change while you play (userData.live on the picture) stay alone. */
K.signSheet=function(scene,o){
  o=o||{}; var k=o.k||1, SZ=2048, PAD=8, PW=k===1?SZ:(Math.round(1024*k)+PAD*2)*2, list=[], pics=new Map(), pages=[], root=new THREE.Group(), stats={signs:0,sheets:0}; root.name='static-batch';
  /* k: signs smaller than drawn. A phone never shows one with more than
     three quarters of its pixels, so there it need not carry the rest */
  scene.updateMatrixWorld(true);
  scene.traverse(function(n){
    if(!n.isMesh||n.isInstancedMesh||n.matrixAutoUpdate||n.children.length||Array.isArray(n.material)) return; var m=n.material, t=m.map, im=t&&t.image;
    if(m.type!=='MeshBasicMaterial'||!im||!im.getContext||m.transparent||m.alphaTest||m.side!==THREE.FrontSide||m.color.getHex()!==0xffffff||m.vertexColors||m.userData.dynamic||t.userData.live||t.colorSpace!==THREE.SRGBColorSpace||m.fog===false) return;
    if(im.width>1024||im.height>640||t.repeat.x!==1||t.repeat.y!==1||t.offset.x||t.offset.y||t.rotation||!t.flipY) return;
    for(var q=n;q;q=q.parent){ if(!q.visible||(q.userData&&(q.userData.keepHidden||q.userData.live))) return; if(q.parent===scene&&q.position.z<-20) return; }
    if(!n.geometry.boundingSphere) n.geometry.computeBoundingSphere();
    if(n.geometry.boundingSphere.center.clone().applyMatrix4(n.matrixWorld).z<9.96) return; // the shop and the flat keep theirs: they come and go with the room
    var u=n.geometry.attributes.uv, i; if(!u||!n.geometry.attributes.normal) return; for(i=0;i<u.count;i++) if(u.getX(i)<-0.001||u.getX(i)>1.001||u.getY(i)<-0.001||u.getY(i)>1.001) return;
    list.push(n); if(!pics.has(im)) pics.set(im,null);
  });
  if(pics.size<3) return stats;
  var sorted=Array.from(pics.keys()).sort(function(a,b){ return b.height-a.height||b.width-a.width; });
  function page(){ var c=canvas(PW,SZ), p={c:c,g:c.getContext('2d'),shelves:[],y:0,items:[]}; pages.push(p); return p; }
  function put(p,w,h){
    for(var i=0;i<p.shelves.length;i++){ var s=p.shelves[i]; if(h<=s.h&&h>s.h*0.62&&s.x+w<=PW){ var r=[s.x,s.y]; s.x+=w; return r; } }
    if(p.y+h<=SZ){ p.shelves.push({x:w,y:p.y,h:h}); var y=p.y; p.y+=h; return [0,y]; } return null;
  }
  sorted.forEach(function(im){ var iw=Math.round(im.width*k), ih=Math.round(im.height*k), w=iw+PAD*2, h=ih+PAD*2, at=null, i; if(w>PW/2&&iw<=PW/2) w=PW/2; // a 1024 sign shares its row edge to edge
    for(i=0;i<pages.length&&!at;i++){ at=put(pages[i],w,h); if(at) at=[pages[i],at]; } if(!at){ var p=page(); at=[p,put(p,w,h)]; }
    var px=(w-iw)/2; pics.set(im,{p:at[0],x:at[1][0]+px,y:at[1][1]+PAD,px:px,w:iw,h:ih}); at[0].items.push(im); });
  function draw(p){ p.g.imageSmoothingQuality='high'; p.items.forEach(function(im){ var r=pics.get(im), e=Math.max(r.px,1); p.g.drawImage(im,r.x-r.px,r.y-PAD,r.w+r.px*2,r.h+PAD*2); p.g.drawImage(im,r.x,r.y,r.w,r.h); }); }
  pages.forEach(function(p){
    var used=Math.min(SZ,Math.pow(2,Math.ceil(Math.log2(Math.max(256,p.y))))); if(used<SZ){ p.c.height=used; p.g=p.c.getContext('2d'); } p.h=used; draw(p);
    p.t=new THREE.CanvasTexture(p.c); p.t.colorSpace=THREE.SRGBColorSpace; p.t.anisotropy=8; p.m=new THREE.MeshBasicMaterial({map:p.t}); p.m.name='rk-signs'; p.l=[]; stats.sheets++;
  });
  function rect(im){ var r=pics.get(im), H=r.p.h; return new THREE.Vector4(r.x/PW,1-(r.y+r.h)/H,r.w/PW,r.h/H); }
  scene.traverse(function(n){ var u=n.isMesh&&n.material&&n.material.uniforms; if(u&&u.uR&&u.map&&u.map.value&&pics.has(u.map.value.image)){ var im=u.map.value.image; u.uR.value=rect(im); u.map.value=pics.get(im).p.t; } });
  list.forEach(function(n){
    var im=n.material.map.image, r=rect(im), g=n.geometry.clone(), u=g.attributes.uv, i; for(i=0;i<u.count;i++) u.setXY(i,r.x+u.getX(i)*r.z,r.y+u.getY(i)*r.w);
    var p=pics.get(im).p; n.geometry=g; n.material=p.m; p.l.push(n); stats.signs++;
  });
  pages.forEach(function(p){ if(!p.l.length) return; var out=pour(p.l,false,null); out.castShadow=false; out.receiveShadow=false; out.matrixAutoUpdate=false; out.name='signs'; root.add(out); p.l.forEach(function(n){ n.parent.remove(n); }); });
  scene.add(root); root.updateMatrixWorld(true);
  /* the single pictures have done their job (50 MB of them), unless something
     else still wears one */
  function giveBack(){
    var used=new Set(); scene.traverse(function(n){ if(!n.material) return; (Array.isArray(n.material)?n.material:[n.material]).forEach(function(m){ var q, v; for(q in m){ v=m[q]; if(v&&v.isTexture) used.add(v.image); } if(m.uniforms) for(q in m.uniforms){ v=m.uniforms[q].value; if(v&&v.isTexture) used.add(v.image); } }); });
    pics.forEach(function(r,im){ if(!used.has(im)){ im.width=im.height=1; stats.freed=(stats.freed||0)+1; } });
  }
  var again=false; if(o.whenFont) o.whenFont(function(){ if(again) return; again=true; pages.forEach(function(p){ draw(p); p.t.needsUpdate=true; }); giveBack(); }); // letters drawn before the typeface arrived are drawn once more
  if(o.settled) o.settled(function(){ if(!again){ again=true; giveBack(); } });
  return stats;
};
})();
