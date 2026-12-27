/* ================= AERO KIT =================
   Everything that makes Auto Dream look the way it does now: one
   palette, a handful of glossy drawing helpers shared by every sign,
   screen and texture in the game, the cloud picture for the sky, the
   sun's lens flare, and the slow things on the horizon (balloons and
   wind turbines). Loaded before remaster-kit-8.js. */
(function(){
'use strict';
var A=window.AeroKit={};

/* ---- palette ---- */
A.C={ deep:0x0b5fc4, azure:0x1e9be9, aqua:0x3fc6f2, ice:0xbdebfc, white:0xffffff, pearl:0xf4f9fc, silver:0xc9d6df, steel:0x8fa3b2,
  navy:0x06304f, slate:0x3b5870, lime:0xa6e22e, leaf:0x5db81f, forest:0x2c7a12, sun:0xffb21a, lemon:0xffe27a, coral:0xff6a3a, red:0xe5311e, orchid:0x8e6be8, teal:0x00a89a };
A.css={}; Object.keys(A.C).forEach(function(k){ A.css[k]='#'+('000000'+A.C[k].toString(16)).slice(-6); });
A.font=function(px,w){ return (w||700)+' '+px+'px "Noto Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif'; };
A.fontC=function(px,w){ return (w||700)+' '+px+'px "Noto Sans Condensed", "Noto Sans", "Segoe UI", Arial, sans-serif'; };

function rng(seed){ var s=seed>>>0; return function(){ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }; }
function hexRGB(c){ if(typeof c==='number') return [c>>16&255,c>>8&255,c&255]; c=c.replace('#',''); if(c.length===3) c=c.replace(/(.)/g,'$1$1'); c=parseInt(c,16); return [c>>16&255,c>>8&255,c&255]; }
A.rgba=function(c,a){ var q=hexRGB(c); return 'rgba('+q[0]+','+q[1]+','+q[2]+','+(a===undefined?1:a)+')'; };
/* t>0 toward white, t<0 toward a deep blue-black */
A.shade=function(c,t){ var q=hexRGB(c), e=t>0?[255,255,255]:[2,24,48], k=Math.abs(t); return 'rgb('+q.map(function(v,i){ return Math.round(v+(e[i]-v)*k); }).join(',')+')'; };

/* ---- shapes ---- */
A.rr=function(g,x,y,w,h,r){ r=Math.max(0,Math.min(r,w/2,h/2)); g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); };
/* a wet-looking gel shape: deep at the top, glowing at the bottom, a
   crisp highlight across the upper half */
A.gel=function(g,x,y,w,h,r,c,o){
  o=o||{}; r=r===undefined?h/2:r; g.save();
  if(o.shadow!==0){ g.save(); g.shadowColor='rgba(3,40,80,'+(o.shadow===undefined?0.35:o.shadow)+')'; g.shadowBlur=h*0.14; g.shadowOffsetY=h*0.05; g.fillStyle=A.shade(c,-0.2); A.rr(g,x,y,w,h,r); g.fill(); g.restore(); }
  A.rr(g,x,y,w,h,r); g.clip();
  var v=g.createLinearGradient(0,y,0,y+h); v.addColorStop(0,A.shade(c,-0.34)); v.addColorStop(0.45,A.shade(c,-0.06)); v.addColorStop(0.5,A.shade(c,-0.12)); v.addColorStop(1,A.shade(c,0.42));
  g.fillStyle=v; g.fillRect(x,y,w,h);
  var b=g.createRadialGradient(x+w/2,y+h*1.02,0,x+w/2,y+h*1.02,Math.max(h*0.7,w*0.42)); b.addColorStop(0,A.rgba(0xffffff,0.55)); b.addColorStop(1,A.rgba(0xffffff,0));
  g.fillStyle=b; g.fillRect(x,y,w,h);
  var i=h*0.045, gw=w-i*2, gh=h*0.46, t=g.createLinearGradient(0,y+i,0,y+i+gh); t.addColorStop(0,'rgba(255,255,255,0.92)'); t.addColorStop(1,'rgba(255,255,255,0.16)');
  g.fillStyle=t; A.rr(g,x+i+r*0.10,y+i,gw-r*0.20,gh,Math.min(r*0.82,gh)); g.fill();
  g.restore();
  g.save(); g.lineWidth=Math.max(1,h*0.028); g.strokeStyle=A.shade(c,-0.42); A.rr(g,x,y,w,h,r); g.stroke(); g.restore();
};
/* a sheet of clear glass over whatever is already drawn */
A.glass=function(g,x,y,w,h,r,o){
  o=o||{}; var c=o.tint||0xffffff, a=o.a===undefined?0.55:o.a; g.save(); A.rr(g,x,y,w,h,r); g.clip();
  var v=g.createLinearGradient(0,y,0,y+h); v.addColorStop(0,A.rgba(c,Math.min(1,a+0.25))); v.addColorStop(0.42,A.rgba(c,a)); v.addColorStop(0.425,A.rgba(c,a*0.72)); v.addColorStop(1,A.rgba(c,a+0.08));
  g.fillStyle=v; g.fillRect(x,y,w,h); g.restore();
  g.save(); g.lineWidth=o.line||2; g.strokeStyle='rgba(255,255,255,0.95)'; A.rr(g,x+g.lineWidth/2,y+g.lineWidth/2,w-g.lineWidth,h-g.lineWidth,r); g.stroke(); g.restore();
};
/* the curved shine that crosses the top of every panel */
A.sheen=function(g,x,y,w,h,a,dip){ g.save(); g.beginPath(); g.rect(x,y,w,h); g.clip(); g.beginPath(); g.moveTo(x,y); g.lineTo(x+w,y); g.lineTo(x+w,y+h*(0.30)); g.quadraticCurveTo(x+w*0.5,y+h*(dip||0.62),x,y+h*0.42); g.closePath();
  var v=g.createLinearGradient(0,y,0,y+h*0.6); v.addColorStop(0,'rgba(255,255,255,'+(a||0.5)+')'); v.addColorStop(1,'rgba(255,255,255,'+(a||0.5)*0.15+')'); g.fillStyle=v; g.fill(); g.restore(); };
A.bubble=function(g,x,y,r,a){
  a=a===undefined?1:a; g.save(); g.globalAlpha*=a;
  var v=g.createRadialGradient(x,y,r*0.55,x,y,r); v.addColorStop(0,'rgba(255,255,255,0)'); v.addColorStop(0.72,'rgba(190,240,255,0.16)'); v.addColorStop(0.93,'rgba(235,252,255,0.62)'); v.addColorStop(1,'rgba(255,255,255,0.05)');
  g.fillStyle=v; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
  g.beginPath(); g.ellipse(x-r*0.34,y-r*0.44,r*0.30,r*0.17,-0.7,0,7); g.fillStyle='rgba(255,255,255,0.88)'; g.fill();
  g.beginPath(); g.arc(x,y,r*0.80,0.35,1.25); g.lineWidth=r*0.09; g.lineCap='round'; g.strokeStyle='rgba(255,255,255,0.5)'; g.stroke(); g.restore();
};
A.bubbles=function(g,x,y,w,h,n,rmin,rmax,seed,a){ var r=rng(seed||3); for(var i=0;i<n;i++) A.bubble(g,x+r()*w,y+r()*h,rmin+Math.pow(r(),2.2)*(rmax-rmin),(a||0.8)*(0.45+r()*0.55)); };
A.bokeh=function(g,x,y,w,h,n,rmin,rmax,seed,a,c){ var r=rng(seed||5); g.save(); g.globalCompositeOperation='lighter'; for(var i=0;i<n;i++){ var R=rmin+r()*(rmax-rmin), X=x+r()*w, Y=y+r()*h, v=g.createRadialGradient(X,Y,R*0.2,X,Y,R), k=(a||0.16)*(0.4+r()*0.6); v.addColorStop(0,A.rgba(c||0xffffff,k*0.6)); v.addColorStop(0.86,A.rgba(c||0xffffff,k)); v.addColorStop(1,A.rgba(c||0xffffff,0)); g.fillStyle=v; g.beginPath(); g.arc(X,Y,R,0,7); g.fill(); } g.restore(); };
/* ribbons of light: a fan of thin curves that share their ends */
A.swoosh=function(g,x0,y0,x1,y1,bend,spread,n,c,a,lw){ g.save(); g.globalCompositeOperation='lighter'; g.lineWidth=lw||1.5; for(var i=0;i<n;i++){ var t=n>1?i/(n-1)-0.5:0; g.strokeStyle=A.rgba(c||0xffffff,(a||0.3)*(1-Math.abs(t)*1.3)); g.beginPath(); g.moveTo(x0,y0+t*spread*0.4); g.bezierCurveTo(x0+(x1-x0)*0.33,y0-bend+t*spread,x0+(x1-x0)*0.66,y1+bend+t*spread*1.6,x1,y1+t*spread*0.5); g.stroke(); } g.restore(); };
A.leaf=function(g,x,y,l,ang,c){ g.save(); g.translate(x,y); g.rotate(ang); var v=g.createLinearGradient(0,-l*0.3,0,l*0.3); v.addColorStop(0,A.shade(c||A.C.lime,0.35)); v.addColorStop(0.5,A.css.lime); v.addColorStop(0.52,A.shade(c||A.C.leaf,-0.05)); v.addColorStop(1,A.shade(c||A.C.leaf,-0.25)); g.fillStyle=v; g.beginPath(); g.moveTo(0,0); g.quadraticCurveTo(l*0.42,-l*0.44,l,0); g.quadraticCurveTo(l*0.42,l*0.44,0,0); g.fill(); g.strokeStyle='rgba(255,255,255,0.75)'; g.lineWidth=l*0.025; g.beginPath(); g.moveTo(l*0.04,0); g.lineTo(l*0.9,0); g.stroke(); g.restore(); };
/* five clouds, drawn once and stamped wherever a sign needs a sky: heaped
   up on a flat, shaded base. They used to be loose handfuls of soft dots. */
var clouds5=null;
function cloudSheet(){
  if(clouds5) return clouds5; clouds5=[];
  for(var k=0;k<5;k++){
    var c=document.createElement('canvas'), q=c.getContext('2d'), r=rng(71+k*37), base=186, peak=0.34+0.08*k, i, v; c.width=512; c.height=256;
    var bend=Math.log(0.5)/Math.log(peak), lift=[0.95,0.72,1,0.62,0.85][k];
    var puff=function(x,y,R,a){ var u=q.createRadialGradient(x,y-R*0.12,0,x,y,R); u.addColorStop(0,'rgba(255,255,255,'+a+')'); u.addColorStop(0.66,'rgba(255,255,255,'+a*0.94+')'); u.addColorStop(0.88,'rgba(255,255,255,'+a*0.38+')'); u.addColorStop(1,'rgba(255,255,255,0)'); q.fillStyle=u; q.beginPath(); q.arc(x,y,R,0,7); q.fill(); };
    var high=function(t){ return Math.pow(Math.sin(Math.PI*Math.pow(t,bend)),0.8)*lift; };
    for(i=0;i<34;i++){ var t=(i+0.5)/34, e=high(t), R=13+34*e*(0.6+r()*0.55); puff(44+t*424+(r()-0.5)*10,base-R*0.5-r()*66*e,R,1); }
    q.globalCompositeOperation='source-atop'; v=q.createLinearGradient(0,40,0,base+12); v.addColorStop(0,'rgba(255,255,255,0)'); v.addColorStop(0.42,'rgba(206,232,250,0.20)'); v.addColorStop(1,'rgba(120,184,228,0.66)'); q.fillStyle=v; q.fillRect(0,0,512,256);
    for(i=0;i<13;i++){ t=0.09+0.82*i/12; e=high(t); puff(44+t*424+(r()-0.5)*22,base-22-(44+r()*52)*e,12+(12+r()*18)*e,0.62); }
    q.globalCompositeOperation='destination-out'; v=q.createLinearGradient(0,base-16,0,base+16); v.addColorStop(0,'rgba(0,0,0,0)'); v.addColorStop(1,'rgba(0,0,0,1)'); q.fillStyle=v; q.fillRect(0,base-16,512,272-base);
    clouds5.push(c);
  }
  return clouds5;
}
/* sky, hills and a sun: the picture behind half the signs in town */
A.scene=function(g,w,h,o){
  o=o||{}; var hz=h*(o.hz===undefined?0.74:o.hz), v=g.createLinearGradient(0,0,0,hz); v.addColorStop(0,o.top||'#0a62cf'); v.addColorStop(0.5,o.mid||'#2fa8ee'); v.addColorStop(1,o.low||'#c9f2ff'); g.fillStyle=v; g.fillRect(0,0,w,h);
  if(o.sun!==0){ var sx=w*(o.sx===undefined?0.8:o.sx), sy=h*(o.sy===undefined?0.18:o.sy), R=h*0.9, q=g.createRadialGradient(sx,sy,0,sx,sy,R); q.addColorStop(0,'rgba(255,255,255,0.95)'); q.addColorStop(0.08,'rgba(255,255,240,0.7)'); q.addColorStop(0.4,'rgba(255,255,255,0.18)'); q.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=q; g.fillRect(0,0,w,h); }
  if(o.clouds!==0){ var r=rng(o.seed||11), P=cloudSheet(); for(var i=0;i<(o.clouds||5);i++){ var cx=r()*w, cy=hz*(0.32+r()*0.5), s=h*(0.05+r()*0.07), W=s*8.6, k=(r()*P.length)|0, m=r()<0.5?-1:1; for(var j=0;j<62;j++) r(); // (the older clouds drew 64 numbers each: this keeps every sky's layout)
    g.save(); g.translate(cx,cy); g.scale(m,1); g.globalAlpha*=0.97; g.drawImage(P[k],-W/2,-W*0.36,W,W/2); g.restore(); } }
  if(o.hills!==0){ [[0.10,0.5,0.9,'#8fd63a','#3f9a1e'],[0.0,0.42,2.4,'#a8e63c','#4bab1c']].forEach(function(m,k){ g.beginPath(); g.moveTo(0,h); for(var x=0;x<w*1.03;x+=w/48) g.lineTo(x,hz-h*m[0]*0.55+Math.sin(x/w*5.2*m[1]*2+m[2])*h*0.05+Math.sin(x/w*11+m[2]*2)*h*0.012+(k?h*0.03:0)); g.lineTo(w,h); g.closePath(); var z=g.createLinearGradient(0,hz-h*0.1,0,h); z.addColorStop(0,m[3]); z.addColorStop(1,m[4]); g.fillStyle=z; g.fill(); }); }
};
/* white lettering with a soft drop of colour behind it */
A.text=function(g,s,x,y,px,o){ o=o||{}; g.save(); g.font=o.cond?A.fontC(px,o.w||800):A.font(px,o.w||700); g.textAlign=o.align||'center'; g.textBaseline=o.base||'middle'; if(o.max){ var m=g.measureText(s).width; if(m>o.max){ px=px*o.max/m; g.font=o.cond?A.fontC(px,o.w||800):A.font(px,o.w||700); } }
  if(o.glow!==0){ g.shadowColor=o.glow||'rgba(3,60,120,0.55)'; g.shadowBlur=px*(o.blur===undefined?0.16:o.blur); g.shadowOffsetY=o.dy===undefined?px*0.04:o.dy; } g.fillStyle=o.c||'#ffffff'; g.fillText(s,x,y); g.restore(); return px; };

/* hot-air balloon cloth: 0 aqua and white with a lime wave, 1 sunrise, 2 meadow */
A.balloonSkin=function(g,w,h,k){
  var P=[['#ffffff','#3fc6f2','#1e9be9','#3fc6f2'],['#ffffff','#ffb21a','#ff7a2a','#ffd75a'],['#ffffff','#a6e22e','#5db81f','#d6f56a']][k||0], n=16, i, x;
  for(i=0;i<n;i++){ var X=i*w/n, W=w/n, v=g.createLinearGradient(X,0,X+W,0), c=P[i%4]; v.addColorStop(0,A.shade(c,-0.14)); v.addColorStop(0.5,A.shade(c,0.12)); v.addColorStop(1,A.shade(c,-0.14)); g.fillStyle=v; g.fillRect(X,0,W+1,h); }
  [[k===2?'#ffffff':'#a6e22e',0.52,0.11],['#ffffff',0.60,0.035]].forEach(function(q){ g.strokeStyle=q[0]; g.lineWidth=h*q[2]; g.beginPath(); for(x=-8;x<=w+8;x+=8) g.lineTo(x,h*q[1]+Math.sin(x/w*Math.PI*8)*h*0.055); g.stroke(); });
};
/* ---- ground: smooth blue-grey tarmac, pale stone paving, both tileable ---- */
A.tarmac=function(g,w,h,seed){
  var r=rng(seed||5), i; g.fillStyle='#8a979f'; g.fillRect(0,0,w,h);
  for(i=0;i<7;i++){ var x=r()*w, y=r()*h, R=w*(0.14+r()*0.2); [-w,0,w].forEach(function(ox){ [-h,0,h].forEach(function(oy){ if(x+ox+R<0||x+ox-R>w||y+oy+R<0||y+oy-R>h) return; var v=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,R), k=i%2?'255,255,255':'30,50,66'; v.addColorStop(0,'rgba('+k+',0.055)'); v.addColorStop(1,'rgba('+k+',0)'); g.fillStyle=v; g.fillRect(x+ox-R,y+oy-R,R*2,R*2); }); }); }
  for(i=0;i<w*h/75;i++){ var b=r(); g.fillStyle=b>0.5?'rgba(255,255,255,'+(r()*0.13)+')':'rgba(18,34,48,'+(r()*0.16)+')'; g.fillRect(r()*w,r()*h,1.6,1.6); }
};
A.tarmacTex=function(rx,ry){ var t=A._tar||(A._tar=A.canvasTex(512,512,function(g,w,h){ A.tarmac(g,w,h,9); },{text:false,repeat:true,an:8})); if(rx){ t=t.clone(); t.needsUpdate=true; t.repeat.set(rx,ry); } return t; };
A.paving=function(){ return A._pave||(A._pave=A.canvasTex(512,512,function(g,w,h){
  var r=rng(31), x, y, i; g.fillStyle='#b4c4cf'; g.fillRect(0,0,w,h);
  for(y=0;y<4;y++) for(x=-1;x<4;x++){ var X=x*128+(y%2?64:0), b=222+r()*18|0; g.fillStyle='rgb('+b+','+(b+5)+','+(b+8)+')'; g.fillRect(X+2,y*128+2,124,124); if(x<0) { g.fillRect(X+512+2,y*128+2,124,124); } }
  for(i=0;i<5200;i++){ g.fillStyle=r()>0.5?'rgba(255,255,255,0.22)':'rgba(60,90,110,0.10)'; g.fillRect(r()*w,r()*h,1.6,1.6); }
},{text:false,repeat:true,an:8})); };

/* ---- little glossy symbols, drawn in a unit circle of radius R ---- */
A.icon=function(g,k,x,y,R,c){
  g.save(); g.translate(x,y); g.fillStyle=g.strokeStyle=c||'#ffffff'; g.lineWidth=R*0.17; g.lineCap=g.lineJoin='round'; var i,a;
  function P(p,f){ g.beginPath(); p.forEach(function(q,j){ if(j) g.lineTo(q[0]*R,q[1]*R); else g.moveTo(q[0]*R,q[1]*R); }); if(f){ g.closePath(); g.fill(); } else g.stroke(); }
  if(k==='wheel'){ g.beginPath(); g.arc(0,0,R*0.88,0,7); g.lineWidth=R*0.24; g.stroke(); g.lineWidth=R*0.15; for(i=0;i<5;i++){ a=i*1.2566-1.5708; g.beginPath(); g.moveTo(0,0); g.lineTo(Math.cos(a)*R*0.76,Math.sin(a)*R*0.76); g.stroke(); } g.beginPath(); g.arc(0,0,R*0.2,0,7); g.fill(); }
  else if(k==='leaf'){ g.rotate(-0.75); g.beginPath(); g.moveTo(-R*0.9,0); g.quadraticCurveTo(-R*0.1,-R*0.95,R*0.95,0); g.quadraticCurveTo(-R*0.1,R*0.95,-R*0.9,0); g.fill(); g.globalCompositeOperation='destination-out'; g.lineWidth=R*0.09; g.beginPath(); g.moveTo(-R*0.9,0); g.lineTo(R*0.55,0); g.stroke(); }
  else if(k==='drop'){ g.beginPath(); g.moveTo(0,-R); g.bezierCurveTo(R*0.35,-R*0.35,R*0.72,0,R*0.72,R*0.3); g.arc(0,R*0.3,R*0.72,0,Math.PI); g.bezierCurveTo(-R*0.72,0,-R*0.35,-R*0.35,0,-R); g.fill(); }
  else if(k==='sun'){ g.beginPath(); g.arc(0,0,R*0.48,0,7); g.fill(); for(i=0;i<8;i++){ a=i*0.7854; g.beginPath(); g.moveTo(Math.cos(a)*R*0.70,Math.sin(a)*R*0.70); g.lineTo(Math.cos(a)*R*0.95,Math.sin(a)*R*0.95); g.stroke(); } }
  else if(k==='food'){ g.lineWidth=R*0.15; [[-0.55,-0.9],[-0.35,-0.9],[-0.15,-0.9]].forEach(function(q){ P([[q[0],q[1]],[q[0],-0.35]]); }); P([[-0.55,-0.35],[-0.15,-0.35]]); g.lineWidth=R*0.2; P([[-0.35,-0.35],[-0.35,0.9]]); P([[0.45,0.9],[0.45,-0.9]]); g.beginPath(); g.moveTo(R*0.45,-R*0.95); g.quadraticCurveTo(R*0.95,-R*0.5,R*0.45,R*0.15); g.fill(); }
  else if(k==='cup'){ P([[-0.7,-0.35],[0.45,-0.35],[0.35,0.7],[-0.6,0.7]],1); g.beginPath(); g.arc(R*0.52,R*0.05,R*0.26,-1.4,1.6); g.stroke(); g.lineWidth=R*0.11; [-0.4,0,0.3].forEach(function(q){ g.beginPath(); g.moveTo(q*R-R*0.05,-R*0.55); g.quadraticCurveTo(q*R+R*0.12,-R*0.72,q*R-R*0.03,-R*0.92); g.stroke(); }); }
  else if(k==='fuel'){ A.rr(g,-R*0.7,-R*0.85,R*0.95,R*1.75,R*0.14); g.fill(); g.lineWidth=R*0.15; P([[0.3,-0.2],[0.55,-0.05],[0.55,0.55],[0.82,0.55],[0.82,-0.35],[0.55,-0.62]]); g.globalCompositeOperation='destination-out'; A.rr(g,-R*0.52,-R*0.66,R*0.58,R*0.5,R*0.08); g.fill(); }
  else if(k==='bed'){ A.rr(g,-R*0.95,-R*0.08,R*1.9,R*0.52,R*0.12); g.fill(); A.rr(g,-R*0.72,-R*0.45,R*0.62,R*0.36,R*0.14); g.fill(); g.lineWidth=R*0.17; P([[-0.95,-0.62],[-0.95,0.72]]); P([[0.95,0.1],[0.95,0.72]]); }
  else if(k==='note'){ g.lineWidth=R*0.15; P([[-0.35,0.55],[-0.35,-0.72],[0.65,-0.9],[0.65,0.35]]); g.lineWidth=R*0.26; P([[-0.35,-0.62],[0.65,-0.8]]); [[-0.55,0.6],[0.45,0.42]].forEach(function(q){ g.beginPath(); g.ellipse(q[0]*R,q[1]*R,R*0.28,R*0.21,-0.35,0,7); g.fill(); }); }
  else if(k==='wrench'){ g.rotate(0.785); g.lineWidth=R*0.34; P([[0,-0.35],[0,0.85]]); g.beginPath(); g.arc(0,-R*0.52,R*0.42,0,7); g.fill(); g.globalCompositeOperation='destination-out'; g.fillRect(-R*0.16,-R*1.1,R*0.32,R*0.62); }
  else if(k==='flag'){ g.lineWidth=R*0.13; P([[-0.75,-0.9],[-0.75,0.95]]); for(i=0;i<12;i++) if((i+((i/4)|0))%2===0) g.fillRect(-R*0.68+(i%4)*R*0.40,-R*0.85+((i/4)|0)*R*0.34,R*0.40,R*0.34); }
  else if(k==='wave'){ g.lineWidth=R*0.2; [-0.42,0.05,0.52].forEach(function(q){ g.beginPath(); g.moveTo(-R*0.92,q*R); g.bezierCurveTo(-R*0.55,q*R-R*0.38,-R*0.3,q*R+R*0.38,R*0.05,q*R); g.bezierCurveTo(R*0.35,q*R-R*0.36,R*0.6,q*R+R*0.3,R*0.92,q*R-R*0.05); g.stroke(); }); }
  else if(k==='star'){ g.beginPath(); for(i=0;i<10;i++){ a=i*0.6283-1.5708; var q=i%2?R*0.44:R; g.lineTo(Math.cos(a)*q,Math.sin(a)*q); } g.closePath(); g.fill(); }
  else if(k==='bolt'){ P([[0.15,-1],[-0.6,0.15],[-0.08,0.15],[-0.2,1],[0.6,-0.2],[0.08,-0.2]],1); }
  else if(k==='up'){ P([[0,-0.85],[0.8,0.1],[0.32,0.1],[0.32,0.85],[-0.32,0.85],[-0.32,0.1],[-0.8,0.1]],1); }
  g.restore();
};
/* THE OLD SIGNS -> The New Signs: capitals only where they belong */
A.title=function(s){ return String(s).replace(/[A-Z][A-Z0-9'’]*(?:-[A-Z]+)*/g,function(w){ if(w.length<2||/^(AE86|S15|GT|GTI|V8|V10|V12|KM|MPH|DJ|VIP|TV|HP|RPM|FM|ATM|UFO|II|III|IV|AI|OK|NOS|ECU|LCD|KO|XL|M42|USB|JDM|DLX)$/.test(w)||/\d/.test(w)) return w; return w.split('-').map(function(p){ return p.charAt(0)+p.slice(1).toLowerCase(); }).join('-'); }).replace(/ (A|An|And|At|By|For|From|In|Of|On|Or|The|To|With)(?= )/g,function(m){ return m.toLowerCase(); }); };
/* ---- the badge: a glass orb with blue sky, a green hill and a little
   white car coming over it. Roof, floor, wall, phone, icon. ---- */
A.emblem=function(g,x,y,R,o){
  o=o||{}; g.save(); g.translate(x,y);
  if(o.shadow!==0){ g.save(); g.shadowColor='rgba(0,40,90,0.45)'; g.shadowBlur=R*0.16; g.shadowOffsetY=R*0.06; g.fillStyle='#0b5fc4'; g.beginPath(); g.arc(0,0,R*0.985,0,7); g.fill(); g.restore(); }
  g.save(); g.beginPath(); g.arc(0,0,R,0,7); g.clip();
  var v=g.createLinearGradient(0,-R,0,R*0.6); v.addColorStop(0,'#0849a8'); v.addColorStop(0.45,'#1787e0'); v.addColorStop(1,'#a2ecff'); g.fillStyle=v; g.fillRect(-R,-R,R*2,R*2);
  var s=g.createRadialGradient(R*0.44,-R*0.30,0,R*0.44,-R*0.30,R*0.95); s.addColorStop(0,'rgba(255,255,255,0.95)'); s.addColorStop(0.14,'rgba(255,255,240,0.55)'); s.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=s; g.fillRect(-R,-R,R*2,R*2);
  function hill(c1,c2,y0,b){ var q=g.createLinearGradient(0,y0-R*0.2,0,R); q.addColorStop(0,c1); q.addColorStop(1,c2); g.fillStyle=q; g.beginPath(); g.moveTo(-R,R); g.lineTo(-R,y0+b*R); g.quadraticCurveTo(-R*0.1,y0-R*0.42,R,y0-b*R*0.4); g.lineTo(R,R); g.fill(); }
  hill('#8fd63a','#2f8a12',R*0.36,0.16); hill('#c9f45a','#4bab1c',R*0.56,0.05);
  /* road */
  g.fillStyle='#f4fbff'; g.beginPath(); g.moveTo(-R*0.10,R*0.28); g.quadraticCurveTo(-R*0.24,R*0.66,-R*0.66,R*1.02); g.lineTo(R*0.62,R*1.02); g.quadraticCurveTo(R*0.22,R*0.62,R*0.10,R*0.28); g.closePath(); g.globalAlpha=0.42; g.fill(); g.globalAlpha=1;
  /* car, seen from the front */
  g.save(); g.translate(0,R*0.22); var k=R*(o.car||0.0062); g.scale(k,k); g.fillStyle='rgba(0,50,60,0.32)'; g.beginPath(); g.ellipse(0,52,92,11,0,0,7); g.fill(); g.fillStyle='#24404f'; [-62,62].forEach(function(q){ A.rr(g,q-14,22,28,34,8); g.fill(); });
  var w=g.createLinearGradient(0,-64,0,50); w.addColorStop(0,'#ffffff'); w.addColorStop(0.55,'#eef6fa'); w.addColorStop(1,'#b8cfdc'); g.fillStyle=w; g.beginPath(); g.moveTo(-58,-10); g.quadraticCurveTo(-48,-62,-28,-64); g.quadraticCurveTo(0,-68,28,-64); g.quadraticCurveTo(48,-62,58,-10); g.quadraticCurveTo(84,-6,84,18); g.quadraticCurveTo(84,42,64,43); g.lineTo(-64,43); g.quadraticCurveTo(-84,42,-84,18); g.quadraticCurveTo(-84,-6,-58,-10); g.fill();
  var gl=g.createLinearGradient(0,-56,0,-8); gl.addColorStop(0,'#1c6fcf'); gl.addColorStop(1,'#8fe2ff'); g.fillStyle=gl; g.beginPath(); g.moveTo(-47,-10); g.quadraticCurveTo(-40,-53,-25,-55); g.quadraticCurveTo(0,-59,25,-55); g.quadraticCurveTo(40,-53,47,-10); g.closePath(); g.fill(); g.fillStyle='rgba(255,255,255,0.5)'; g.beginPath(); g.moveTo(-38,-10); g.lineTo(-14,-56); g.lineTo(6,-57); g.lineTo(-18,-10); g.fill();
  [-58,58].forEach(function(q){ g.fillStyle='#d6f6ff'; g.beginPath(); g.ellipse(q,12,15,10,0,0,7); g.fill(); g.strokeStyle='rgba(20,90,130,0.55)'; g.lineWidth=3; g.stroke(); }); g.fillStyle='rgba(20,60,84,0.8)'; A.rr(g,-32,20,64,11,5); g.fill(); g.restore();
  /* glass */
  var e=g.createRadialGradient(0,0,R*0.72,0,0,R); e.addColorStop(0,'rgba(0,40,110,0)'); e.addColorStop(0.8,'rgba(0,40,110,0.20)'); e.addColorStop(1,'rgba(0,30,90,0.55)'); g.fillStyle=e; g.fillRect(-R,-R,R*2,R*2);
  var t=g.createLinearGradient(0,-R,0,0); t.addColorStop(0,'rgba(255,255,255,0.88)'); t.addColorStop(1,'rgba(255,255,255,0.06)'); g.fillStyle=t; g.beginPath(); g.ellipse(0,-R*0.50,R*0.80,R*0.44,0,0,7); g.fill();
  g.strokeStyle='rgba(190,245,255,0.75)'; g.lineWidth=R*0.03; g.beginPath(); g.arc(0,0,R*0.94,0.35,2.8); g.stroke(); g.restore();
  if(o.rim!==0){ var m=g.createLinearGradient(0,-R,0,R); m.addColorStop(0,'#ffffff'); m.addColorStop(0.5,'#c3d6e2'); m.addColorStop(0.52,'#9fb7c6'); m.addColorStop(1,'#ffffff'); g.strokeStyle=m; g.lineWidth=R*0.085; g.beginPath(); g.arc(0,0,R*0.985,0,7); g.stroke(); }
  g.restore();
};
/* ---- a bright studio for the cars to mirror indoors: white ceiling,
   five soft tubes, a wall of sky at the bay doors, a wash of green. ---- */
A.studio=function(pmrem){
  var s=new THREE.Scene(), g=new THREE.SphereGeometry(20,24,16), p=g.attributes.position, c=new Float32Array(p.count*3), i, a=new THREE.Color(), hi=new THREE.Color(0xf2faff), mid=new THREE.Color(0x9fd8f0), lo=new THREE.Color(0x3f6f8a);
  for(i=0;i<p.count;i++){ var y=p.getY(i)/20; a.copy(mid); if(y>0) a.lerp(hi,Math.min(1,y*1.7)); else a.lerp(lo,Math.min(1,-y*2.2)); c[i*3]=a.r*0.75; c[i*3+1]=a.g*0.75; c[i*3+2]=a.b*0.75; }
  g.setAttribute('color',new THREE.BufferAttribute(c,3)); s.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
  function lamp(w,h,x,y,z,hex,k){ var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(hex).multiplyScalar(k),side:THREE.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); s.add(m); }
  [-10,-5,0,5,10].forEach(function(x){ lamp(1.1,9,x,8.5,0,0xffffff,9); }); lamp(18,4.2,0,3.4,13,0xbfeeff,3.2); lamp(9,2.4,-13,3,-3,0xffffff,2.2); lamp(9,2.0,13,2.6,-3,0xeefbdc,1.7);
  return pmrem.fromScene(s,0.02).texture;
};
/* ---- the aquarium: a wall of blue water with fish going by. One quad;
   the fish, the bubbles and the light from above live in the shader. ---- */
A.reef=function(g,w,h){
  var r=rng(83), i, v=g.createLinearGradient(0,0,0,h); v.addColorStop(0,'#c2f6ff'); v.addColorStop(0.12,'#4fd0f2'); v.addColorStop(0.5,'#1290dc'); v.addColorStop(1,'#07509c'); g.fillStyle=v; g.fillRect(0,0,w,h);
  for(i=0;i<4;i++){ g.fillStyle='rgba(6,70,140,'+(0.16+i*0.05)+')'; g.beginPath(); g.moveTo(0,h); for(var x=0;x<=w;x+=w/40) g.lineTo(x,h*(0.62+i*0.07)+Math.sin(x/w*(7+i*3)+i*2.1)*h*0.055); g.lineTo(w,h); g.fill(); }
  var s=g.createLinearGradient(0,h*0.86,0,h); s.addColorStop(0,'#fff0c0'); s.addColorStop(1,'#d9b878'); g.fillStyle=s; g.beginPath(); g.moveTo(0,h); g.lineTo(0,h*0.90); g.bezierCurveTo(w*0.3,h*0.84,w*0.6,h*0.95,w,h*0.87); g.lineTo(w,h); g.fill();
  function coral(x,y,s2,c){ g.strokeStyle=c; g.lineCap='round'; (function br(X,Y,a,l,d){ if(d<0) return; var nx=X+Math.cos(a)*l, ny=Y+Math.sin(a)*l; g.lineWidth=Math.max(2,s2*0.055*(d+1)); g.beginPath(); g.moveTo(X,Y); g.lineTo(nx,ny); g.stroke(); br(nx,ny,a-0.35-r()*0.3,l*0.76,d-1); br(nx,ny,a+0.35+r()*0.3,l*0.76,d-1); })(x,y,-1.57,s2*0.30,4); }
  function weed(x,y,hh,c){ for(var k=0;k<7;k++){ var X=x+(k-3)*hh*0.07, L=hh*(0.6+r()*0.5), q=g.createLinearGradient(0,y,0,y-L); q.addColorStop(0,A.shade(c,-0.35)); q.addColorStop(1,A.shade(c,0.25)); g.fillStyle=q; g.beginPath(); g.moveTo(X-hh*0.03,y); g.bezierCurveTo(X-hh*0.14,y-L*0.4,X+hh*0.12,y-L*0.7,X+(k-3)*hh*0.03,y-L); g.bezierCurveTo(X+hh*0.16,y-L*0.65,X-hh*0.06,y-L*0.35,X+hh*0.03,y); g.fill(); } }
  function rock(x,y,R){ var q=g.createRadialGradient(x-R*0.3,y-R*0.5,R*0.1,x,y,R*1.2); q.addColorStop(0,'#b9d3e0'); q.addColorStop(1,'#3f6f92'); g.fillStyle=q; g.beginPath(); g.ellipse(x,y,R,R*0.62,0,Math.PI,0); g.lineTo(x+R*1.1,y+R*0.2); g.lineTo(x-R*1.1,y+R*0.2); g.fill(); }
  rock(w*0.12,h*0.92,h*0.16); rock(w*0.80,h*0.93,h*0.20); rock(w*0.92,h*0.95,h*0.12); weed(w*0.06,h*0.94,h*0.42,A.C.leaf); weed(w*0.88,h*0.93,h*0.50,A.C.lime); weed(w*0.42,h*0.95,h*0.24,A.C.leaf);
  coral(w*0.20,h*0.92,h*0.52,'#ff8fb8'); coral(w*0.72,h*0.92,h*0.46,'#ffb24a'); coral(w*0.56,h*0.95,h*0.30,'#ff7a5a'); coral(w*0.31,h*0.95,h*0.26,'#b79bff');
  for(i=0;i<7;i++){ var X=w*(0.1+r()*0.8); g.fillStyle=['#fff2d0','#ffd0e0','#d6f6ff'][i%3]; g.beginPath(); g.ellipse(X,h*(0.94+r()*0.04),h*0.02,h*0.012,r()*3,0,7); g.fill(); }
};
A.fishSheet=function(g,w,h){ // four swimmers in a row, noses right
  var S=w/4; [[0xff8a1e,0xffc04a,3],[0xffe04a,0xffb21a,0],[0x3fb4ff,0xffe04a,1],[0xff6fae,0xffd0e6,2]].forEach(function(f,i){ g.save(); g.beginPath(); g.rect(i*S,0,S,h); g.clip(); g.translate(i*S+S*0.52,h/2); var k=S/130; g.scale(k,k);
    var tall=i===2?1.35:1, v=g.createLinearGradient(0,-34*tall,0,34*tall); v.addColorStop(0,A.shade(f[0],0.30)); v.addColorStop(0.5,A.shade(f[0],0)); v.addColorStop(1,A.shade(f[0],-0.18)); g.fillStyle=A.rgba(f[1],0.92); g.beginPath(); g.moveTo(-34,0); g.quadraticCurveTo(-60,-30,-56,-3); g.quadraticCurveTo(-62,28,-34,3); g.fill(); g.beginPath(); g.moveTo(-14,-20*tall); g.quadraticCurveTo(6,-46*tall,26,-16*tall); g.fill(); g.beginPath(); g.moveTo(-10,20*tall); g.quadraticCurveTo(2,40*tall,18,16*tall); g.fill();
    g.fillStyle=v; g.beginPath(); g.moveTo(-40,0); g.quadraticCurveTo(-4,-40*tall,44,-7); g.quadraticCurveTo(52,0,44,7); g.quadraticCurveTo(-4,40*tall,-40,0); g.fill(); g.save(); g.clip(); g.fillStyle='rgba(255,255,255,0.92)'; for(var b=0;b<f[2];b++){ g.beginPath(); g.ellipse(-22+b*20,0,4.5,40,0.08,0,7); g.fill(); } g.fillStyle='rgba(255,255,255,0.38)'; g.beginPath(); g.ellipse(2,-18*tall,38,10,0,0,7); g.fill(); g.restore();
    g.fillStyle='#ffffff'; g.beginPath(); g.arc(31,-5,6,0,7); g.fill(); g.fillStyle='#0b2a3c'; g.beginPath(); g.arc(32.5,-5,3.6,0,7); g.fill(); g.restore(); });
};
A.aquariumMat=function(uTime){
  var bg=A.canvasTex(1024,684,A.reef,{text:false}), fs=A.canvasTex(1024,192,A.fishSheet,{text:false}); fs.wrapS=fs.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.ShaderMaterial({uniforms:{tB:{value:bg},tF:{value:fs},uT:uTime,uAsp:{value:1.5}},vertexShader:'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:'varying vec2 vU; uniform sampler2D tB,tF; uniform float uT,uAsp;\n'+
      'vec4 fish(float lane,float sp,float sz,float ph,float kind){ float per=1.0+sz*2.0, t=uT*abs(sp)+ph; float x=mod(t,per)-sz; float dir=sp>0.0?1.0:-1.0; if(sp<0.0) x=1.0-x; vec2 p=vec2(vU.x-x,(vU.y-lane-sin(uT*0.6+ph*9.0)*0.018)/uAsp)/vec2(sz,sz*0.75); p.x*=dir; p.y+=sin(p.x*5.0+uT*7.0+ph)*0.055*smoothstep(0.25,-0.5,p.x); if(abs(p.x)>0.49||abs(p.y)>0.49) return vec4(0.0); return texture2D(tF,vec2((p.x+0.5+kind)*0.25,p.y+0.5)); }\n'+
      'float ray(float x){ return 0.5+0.5*sin(x); }\n'+
      'void main(){ vec2 u=vU; u.x+=sin(uT*0.9+vU.y*9.0)*0.0022; vec3 c=texture2D(tB,u).rgb; vec4 f;\n'+
      ' f=fish(0.66,0.040,0.110,0.20,2.0); c=mix(c,f.rgb*0.86+vec3(0.0,0.05,0.10),f.a); f=fish(0.52,-0.052,0.085,0.75,1.0); c=mix(c,f.rgb*0.92,f.a); f=fish(0.44,-0.049,0.080,0.62,1.0); c=mix(c,f.rgb*0.92,f.a);\n'+
      ' f=fish(0.36,0.064,0.155,0.45,0.0); c=mix(c,f.rgb,f.a); f=fish(0.74,-0.034,0.135,0.10,3.0); c=mix(c,f.rgb,f.a); f=fish(0.27,0.058,0.100,0.98,0.0); c=mix(c,f.rgb,f.a);\n'+
      ' float s=vU.x*9.0+(1.0-vU.y)*2.6; float l=pow(ray(s+uT*0.25)*ray(s*1.7-uT*0.17+1.3),2.0)*smoothstep(0.05,1.0,vU.y); c+=vec3(0.55,0.85,0.95)*l*0.42;\n'+
      ' for(int i=0;i<3;i++){ float k=float(i); vec2 g=vec2(vU.x*(7.0+k*3.0)+k*0.37,vU.y*(7.0+k*3.0)/uAsp-uT*(0.22+k*0.07)); vec2 id=floor(g), q=fract(g)-0.5; float n=fract(sin(dot(id,vec2(12.9898,78.233)))*43758.5453); if(n>0.80){ q.x+=sin(uT*1.6+n*40.0)*0.10; float R=0.10+0.14*fract(n*17.0), d=length(q)/R; if(d<1.0) c+=vec3(0.75,0.95,1.0)*(smoothstep(0.55,0.95,d)*0.55+smoothstep(0.32,0.0,length(q/R-vec2(-0.35,0.40)))*0.9)*smoothstep(0.02,0.16,vU.y); } }\n'+
      ' gl_FragColor=vec4(c,1.0);\n #include <tonemapping_fragment>\n #include <colorspace_fragment>\n}'});
};
/* night over the hills: stars and two curtains of northern light */
A.nightSky=function(g,w,h,seed){
  var r=rng(seed), v=g.createLinearGradient(0,0,0,h), i; v.addColorStop(0,'#031a4a'); v.addColorStop(0.55,'#0b4f86'); v.addColorStop(1,'#1f9fc0'); g.fillStyle=v; g.fillRect(0,0,w,h);
  for(i=0;i<w*h/2600;i++){ g.fillStyle='rgba(255,255,255,'+(0.3+r()*0.7)+')'; g.beginPath(); g.arc(r()*w,r()*h*0.75,0.6+r()*1.3,0,7); g.fill(); }
  g.save(); g.globalCompositeOperation='lighter'; [[0.52,'90,255,170','40,150,255',0.62,seed],[0.34,'60,240,230','120,90,255',0.42,seed+3]].forEach(function(c){ var k=h/512; for(var x=0;x<w;x+=3){ var X=x/w*1024, b=h*c[0]+(Math.sin(X*0.006+c[4])*34+Math.sin(X*0.017+c[4]*2)*14)*k, H=(120+90*Math.sin(X*0.011+c[4])+r()*36)*k, q=c[3]*(0.45+0.55*Math.sin(X*0.023+c[4]*3)*Math.sin(X*0.007)); if(q<0.02) q=0.02; var u=g.createLinearGradient(0,b-H,0,b+8*k); u.addColorStop(0,'rgba('+c[2]+',0)'); u.addColorStop(0.6,'rgba('+c[2]+','+q*0.5+')'); u.addColorStop(0.94,'rgba('+c[1]+','+q+')'); u.addColorStop(1,'rgba('+c[1]+',0)'); g.fillStyle=u; g.fillRect(x,b-H,3.4,H+8*k); } }); g.restore();
};
/* ---- repaint a photographed surface without touching its picture: the
   shading and the wear stay, grey becomes white and silver, paint
   becomes the accent colour. One shader for all of them. ---- */
A.tint=function(m,hex){
  var u={value:new THREE.Color(hex)}; m.onBeforeCompile=function(sh){ sh.uniforms.uAcc=u; sh.fragmentShader='uniform vec3 uAcc;\n'+sh.fragmentShader
    .replace('#include <map_fragment>','#include <map_fragment>\n { vec3 c=diffuseColor.rgb; float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), s=(mx-mn)/max(mx,0.002), l=dot(c,vec3(0.30,0.59,0.11)); vec3 n=mix(vec3(0.26,0.36,0.43),vec3(0.86,0.92,0.96),smoothstep(0.0,0.22,l)); vec3 a=uAcc*(0.62+1.5*l); diffuseColor.rgb=mix(n,a,smoothstep(0.34,0.62,s)*smoothstep(0.004,0.03,mx)); }')
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor*0.55,0.12,0.6);')
    .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n metalnessFactor*=0.25;'); };
  m.customProgramCacheKey=function(){ return 'aero-tint'; }; m.needsUpdate=true; return m;
};
/* ---- send a roomful of furniture through the props' paint shop: dark
   goes to white and silver, brown to birch, dull colour to clear ---- */
A.repaint=function(list,o){
  var tone=window.RemasterProps.tone, done=[], c=new THREE.Color();
  function fix(m){
    if(!m||done.indexOf(m)>=0||o.skip.indexOf(m)>=0||!(m.isMeshStandardMaterial||m.isMeshPhysicalMaterial)||/^rk-/.test(m.name||'')||(m.map&&m.map!==o.fabric)) return; done.push(m);
    var lit=m.emissive&&(m.emissive.r+m.emissive.g+m.emissive.b)>0.02, fab=m.map===o.fabric;
    m.color.setHex(tone(m.color.getHex(),{r:m.roughness,m:m.metalness},null)); if(lit) m.emissive.setHex(tone(m.emissive.getHex(),{glow:1},null));
    if(!fab&&m.roughness<0.94) m.roughness=Math.max(0.08,m.roughness*0.5);
  }
  list.forEach(function(n){ n.traverse(function(q){ if(q.isMesh) (Array.isArray(q.material)?q.material:[q.material]).forEach(fix); if(q.isInstancedMesh&&q.instanceColor&&!/^rk-/.test(q.material.name||'')){ for(var i=0;i<q.count;i++){ q.getColorAt(i,c); c.setHex(tone(c.getHex(),{r:0.5},null)); q.setColorAt(i,c); } q.instanceColor.needsUpdate=true; } }); });
  return done.length;
};
/* ---- canvas textures that redraw themselves once the typeface is in ---- */
var waiting=[], fontsIn=false;
A.whenFont=function(cb){ if(fontsIn) return; waiting.push(cb); };
A.canvasTex=function(w,h,draw,o){
  o=o||{}; var c=document.createElement('canvas'); c.width=w; c.height=h; var g=c.getContext('2d'); draw(g,w,h);
  var t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=o.an||4; if(o.repeat){ t.wrapS=t.wrapT=THREE.RepeatWrapping; }
  if(o.text!==false) A.whenFont(function(){ g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,w,h); draw(g,w,h); t.needsUpdate=true; }); return t;
};
if(document.fonts&&document.fonts.load) Promise.all(['700 40px "Noto Sans"','800 40px "Noto Sans"','700 40px "Noto Sans Condensed"','800 40px "Noto Sans Condensed"'].map(function(f){ return document.fonts.load(f); })).then(function(){ fontsIn=true; var l=waiting; waiting=[]; l.forEach(function(f){ try{ f(); }catch(e){} }); }).catch(function(){});
/* ---- the house sign: a slab of coloured gel, white rim, white letters ----
   o: c colour, sub second line, icon, sc sub colour */
A.drawSign=function(g,w,h,text,o){
  o=o||{}; var c=o.c===undefined?A.C.azure:o.c, v=g.createLinearGradient(0,0,0,h); v.addColorStop(0,A.shade(c,-0.36)); v.addColorStop(0.48,A.shade(c,-0.04)); v.addColorStop(0.5,A.shade(c,-0.14)); v.addColorStop(1,A.shade(c,0.38)); g.fillStyle=v; g.fillRect(0,0,w,h);
  var b=g.createRadialGradient(w/2,h*1.1,0,w/2,h*1.1,w*0.46); b.addColorStop(0,'rgba(255,255,255,0.45)'); b.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=b; g.fillRect(0,0,w,h);
  if(o.bubbles!==0) A.bubbles(g,0,h*0.1,w,h*0.9,Math.round(w/70),h*0.04,h*0.16,(text.length*7)+3,0.40);
  var m=h*0.05, q=g.createLinearGradient(0,m,0,h*0.5); q.addColorStop(0,'rgba(255,255,255,0.72)'); q.addColorStop(1,'rgba(255,255,255,0.10)'); g.fillStyle=q; g.beginPath(); g.moveTo(0,0); g.lineTo(w,0); g.lineTo(w,h*0.40); g.quadraticCurveTo(w*0.5,h*0.60,0,h*0.40); g.fill();
  g.lineWidth=m*1.5; g.strokeStyle='#ffffff'; g.strokeRect(m*0.75,m*0.75,w-m*1.5,h-m*1.5);
  var tx=w/2, mw=w*0.90, iR=0; if(o.icon){ iR=h*(o.sub?0.24:0.25); tx=w/2+iR*1.15; mw=w*0.88-iR*2.9; }
  var px=h*(o.sub?0.46:0.60)*(o.k||1), tp={w:800,max:mw,glow:'rgba(2,38,84,0.75)',blur:0.14,cond:o.cond}; g.font=(o.cond?A.fontC:A.font)(px,800); var tw=Math.min(mw,g.measureText(text).width);
  A.text(g,text,tx,h*(o.sub?0.39:0.53),px,tp); if(o.sub) A.text(g,o.sub,tx,h*0.755,h*0.21,{w:700,max:mw,c:o.sc||'#f2ffd2',glow:'rgba(2,38,84,0.75)',blur:0.2,cond:o.cond});
  if(o.icon){ g.save(); g.shadowColor='rgba(2,38,84,0.6)'; g.shadowBlur=h*0.06; g.restore(); A.icon(g,o.icon,tx-tw/2-iR*1.55,h*(o.sub?0.47:0.51),iR,'#ffffff'); }
};
A.signTex=function(w,h,text,o){ return A.canvasTex(w,h,function(g){ A.drawSign(g,w,h,text,o); }); };

/* ---- the cloud picture: one greyscale sheet, 4 MB on the card.
   Until it arrives the sky draws its thin cloud on its own. ---- */
A.loadClouds=function(renderer,skyU,done){
  var im=new Image(); im.decoding='async';
  im.onload=function(){
    var t=new THREE.Texture(im); t.format=THREE.RedFormat; t.colorSpace=THREE.NoColorSpace; t.wrapS=THREE.RepeatWrapping; t.wrapT=THREE.ClampToEdgeWrapping;
    t.minFilter=t.magFilter=THREE.LinearFilter; t.generateMipmaps=false; t.needsUpdate=true;
    skyU.uClouds.value=t; skyU.uPano.value=1; if(done) done();
  };
  im.src='assets/aero/sky-clouds.webp';
};

/* ---- lens flare: the glow around the sun, a thin rainbow ring and a
   few soft discs strung through the middle of the picture. One draw.
   Whether anything stands in front of the sun is asked of the graphics
   card itself (an occlusion query on one tiny square at the sun's
   place), so it fades out behind roofs and trees without any maths
   about the town on our side. ---- */
A.flare=function(renderer){
  var P=[ // along: 0 at the sun, 1 at the middle, 2 opposite; size; kind; colour; strength
    [0,1.05,0,0xffffff,0.42],[0,0.62,1,0xffffff,0.16],[0.52,0.055,2,0xb8ffd8,0.10],[0.78,0.030,2,0xffffff,0.12],[1.22,0.085,2,0x7fe8ff,0.085],[1.46,0.045,2,0xc8ff7a,0.10],[1.74,0.16,2,0x66d8ff,0.055],[2.08,0.27,3,0xa8fff0,0.05]
  ];
  var n=P.length, pos=new Float32Array(n*12), uv=new Float32Array(n*8), dat=new Float32Array(n*16), col=new Float32Array(n*12), idx=[];
  P.forEach(function(p,i){ var c=new THREE.Color(p[3]); [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(function(q,j){ var v=i*4+j; pos[v*3]=q[0]; pos[v*3+1]=q[1]; uv[v*2]=q[0]; uv[v*2+1]=q[1]; dat[v*4]=p[0]; dat[v*4+1]=p[1]; dat[v*4+2]=p[2]; dat[v*4+3]=p[4]; col[v*3]=c.r; col[v*3+1]=c.g; col[v*3+2]=c.b; }); idx.push(i*4,i*4+1,i*4+2,i*4,i*4+2,i*4+3); });
  var geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.BufferAttribute(pos,3)); geo.setAttribute('uv',new THREE.BufferAttribute(uv,2)); geo.setAttribute('aD',new THREE.BufferAttribute(dat,4)); geo.setAttribute('aC',new THREE.BufferAttribute(col,3)); geo.setIndex(idx);
  var U={uSun:{value:new THREE.Vector2()},uAsp:{value:1},uK:{value:0},uTint:{value:new THREE.Color(1,1,1)}};
  var mat=new THREE.ShaderMaterial({uniforms:U,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false,blending:THREE.AdditiveBlending,
    vertexShader:'attribute vec4 aD; attribute vec3 aC; uniform vec2 uSun; uniform float uAsp,uK; varying vec2 vU; varying vec3 vC; varying float vK;\nvoid main(){ vU=uv; vC=aC; vK=aD.z; vec2 c=uSun*(1.0-aD.x); float e=aD.y*(aD.z<0.5?0.75+0.25*uK:1.0); gl_Position=vec4(c+position.xy*vec2(e/uAsp,e),0.0,1.0); vC*=aD.w*uK; }',
    fragmentShader:'uniform vec3 uTint; varying vec2 vU; varying vec3 vC; varying float vK;\nvoid main(){ float r=length(vU); if(r>1.0) discard; vec3 c;\n'+
      ' if(vK<0.5){ float a=atan(vU.y,vU.x); float ray=pow(abs(sin(a*3.0+0.4)),24.0)*0.55+pow(abs(sin(a*7.0+1.3)),40.0)*0.25; float g=pow(1.0-r,2.6); c=vec3(g*(0.72+ray)+exp(-r*16.0)*0.9)*uTint; }\n'+
      ' else if(vK<1.5){ float x=(r-0.90)*12.0; vec3 h=clamp(vec3(1.0-abs(x-0.7),1.0-abs(x),1.0-abs(x+0.7)),0.0,1.0); c=h*(0.35+0.65*smoothstep(-0.4,1.0,-vU.y*0.5+vU.x*0.5)); }\n'+
      ' else if(vK<2.5){ c=vec3(smoothstep(1.0,0.86,r)*(0.45+0.55*r*r)); }\n'+
      ' else { c=vec3(smoothstep(1.0,0.94,r)*smoothstep(0.70,0.97,r)); }\n'+
      ' gl_FragColor=vec4(c*vC,1.0); }'});
  var m=new THREE.Mesh(geo,mat); m.frustumCulled=false; m.renderOrder=990; m.userData.zone='global'; m.name='lens-flare'; m.matrixAutoUpdate=false; m.visible=false; m.userData.keepHidden=true;
  /* the tiny square the question is asked about */
  var pg=new THREE.BufferGeometry(); pg.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3)); pg.setIndex([0,1,2,0,2,3]);
  var probe=new THREE.Mesh(pg,new THREE.ShaderMaterial({uniforms:U,transparent:true,depthWrite:false,colorWrite:false,fog:false,toneMapped:false,
    vertexShader:'uniform vec2 uSun; uniform float uAsp;\nvoid main(){ gl_Position=vec4(uSun+position.xy*vec2(0.012/uAsp,0.012),0.99995,1.0); }',fragmentShader:'void main(){ gl_FragColor=vec4(0.0); }'}));
  probe.frustumCulled=false; probe.renderOrder=989; probe.userData.zone='global'; probe.name='sun-probe'; probe.matrixAutoUpdate=false; probe.visible=false; probe.userData.keepHidden=true;
  var gl=renderer.getContext(), q=null, pending=false, asked=false, clear=0, k=0, can=!!(gl.createQuery&&gl.beginQuery);
  probe.onBeforeRender=function(r,s,c){ if(!can||pending||asked) return; q=q||gl.createQuery(); try{ gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE,q); asked=true; }catch(e){ can=false; } };
  probe.onAfterRender=function(){ if(!asked) return; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); asked=false; pending=true; };
  var v=new THREE.Vector3(), f=new THREE.Vector3();
  function hide(){ k=0; clear=0; if(m.visible||probe.visible){ m.visible=probe.visible=false; } }
  return {mesh:m,probe:probe,state:function(){ return {k:+k.toFixed(3),clear:clear,visible:m.visible}; },
    /* power: how much sun there is to flare (0 at night, in rain cloud, indoors) */
    update:function(cam,dir,power,tint,dt,on){
      if(!on||power<0.02){ hide(); return; }
      cam.getWorldDirection(f); if(f.dot(dir)<0.25){ hide(); return; }
      v.copy(cam.position).addScaledVector(dir,40).project(cam); U.uSun.value.set(v.x,v.y); U.uAsp.value=cam.aspect; U.uTint.value.copy(tint).lerp(new THREE.Color(1,1,1),0.45);
      var edge=1-Math.max(0,Math.min(1,(Math.max(Math.abs(v.x),Math.abs(v.y))-0.92)/0.5)); probe.visible=edge>0;
      if(pending&&gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){ clear=gl.getQueryParameter(q,gl.QUERY_RESULT)?1:0; pending=false; }
      if(!can) clear=0;
      k+=(power*edge*clear-k)*Math.min(1,dt*9); U.uK.value=k; m.visible=k>0.01;
    }};
};
})();
