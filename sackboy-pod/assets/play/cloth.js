/* Fabric: tiny tileable surfaces turned into normal maps, painted patterns, and a builder that makes
   clothes with real thickness and rolled edges that bend with the body. */
window.Cloth=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,rng,canvas,V3}=Kit,PI=Math.PI,TAU=PI*2,abs=Math.abs,sin=Math.sin,cos=Math.cos,floor=Math.floor;
const fr=(x)=>x-floor(x);
/* smooth noise that repeats every px cells across and py cells down */
function noise(seed,px,py){const r=rng(seed),G=new Float32Array(px*py).map(r);const at=(i,j)=>G[((j%py)+py)%py*px+((i%px)+px)%px];return(x,y)=>{const i=floor(x),j=floor(y),a=x-i,b=y-j,u=a*a*(3-2*a),v=b*b*(3-2*b);return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v)}}
const ridge=(n)=>1-abs(2*n-1);
/* ---------- surfaces: [size in metres, strength, height(u,v)] ---------- */
const n8=noise(3,8,8),n16=noise(4,16,16),n32=noise(5,32,32),n64=noise(6,64,64),n4=noise(7,4,4),nh=noise(8,96,5),nh2=noise(9,40,3);
let cells=null;function worley(u,v,n){if(!cells){const r=rng(21);cells=Array.from({length:n*n},()=>[r(),r()])}const x=u*n,y=v*n,i=floor(x),j=floor(y);let a=9,b=9;for(let q=-1;q<2;q++)for(let p=-1;p<2;p++){const c=cells[((j+q+n)%n)*n+(i+p+n)%n],d=Math.hypot(i+p+c[0]-x,j+q+c[1]-y);if(d<a){b=a;a=d}else if(d<b)b=d}return b-a}
const WEAVES={
  jersey:[.05,1.1,(u,v)=>{const x=u*18,y=v*22,f=fr(x)-.5,q=fr(y+abs(f)*.9);return .7*Math.pow(cos(f*PI),.6)*(.55+.45*cos(q*TAU))+.25*n32(u*32,v*32)}],
  rib:[.05,2.2,(u,v)=>{const f=fr(u*8)-.5,y=fr(v*22+abs(fr(u*16)-.5));return Math.pow(cos(f*PI),.8)+.12*cos(y*TAU)}],
  knit:[.09,2.6,(u,v)=>{const x=u*9,y=v*11,f=fr(x)-.5,q=fr(y+abs(f)*1.25);return Math.pow(cos(f*PI),.7)*(.5+.5*cos(q*TAU))+.12*n64(u*64,v*64)}],
  denim:[.05,1.3,(u,v)=>{const d=fr(u*22+v*22),w=fr(v*44);return .75*sin(d*PI)+.2*abs(sin(w*PI))+.45*n32(u*32,v*32)}],
  weave:[.04,1.2,(u,v)=>{const x=u*20,y=v*20,o=(floor(x)+floor(y))%2;return o?sin(fr(x)*PI):.92*sin(fr(y)*PI)}],
  nylon:[.34,1.5,(u,v)=>{const a=n8(u*8+.6*n4(u*4,v*4),v*8);return .75*ridge(a)+.42*ridge(n16(u*16,v*16))+.14*ridge(n32(u*32,v*32))}],
  leather:[.07,1.3,(u,v)=>cl(worley(u,v,22)*2.6,0,1)+.35*n8(u*8,v*8)],
  fuzz:[.07,1.5,(u,v)=>.55*n64(u*64,v*32)+.45*n64(u*32+9,v*64)+.35*n16(u*16,v*16)],
  hair:[1,2.2,(u,v)=>.6*nh(u*96,v*5)+.6*nh2(u*40,v*3)]
};
const maps={};
function toNormal(N,h,k){const H=new Float32Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++)H[j*N+i]=h(i/N,j/N);const c=canvas(N,N),g=c.getContext('2d'),im=g.createImageData(N,N),D=im.data;for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=(H[j*N+(i+1)%N]-H[j*N+(i+N-1)%N])*k*N/64,y=(H[((j+1)%N)*N+i]-H[((j+N-1)%N)*N+i])*k*N/64,l=1/Math.hypot(x,y,1),q=(j*N+i)*4;D[q]=(-x*l*.5+.5)*255;D[q+1]=(y*l*.5+.5)*255;D[q+2]=(l*.5+.5)*255;D[q+3]=255}g.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.generateMipmaps=true;return t}
function weave(k){if(!maps[k]){const [m,s,h]=WEAVES[k];maps[k]=toNormal(k==='nylon'||k==='leather'||k==='hair'?256:192,h,s);maps[k].repeat.set(1/m,1/m)}return maps[k]}

/* ---------- patterns, painted at true size: m is metres per pixel ---------- */
const PATTERNS=[['plain','Plain'],['stripe','Stripes'],['pin','Pinstripe'],['plaid','Plaid'],['check','Checker'],['camo','Camo'],['tiedye','Tie-dye'],['dots','Dots'],['fade','Fade'],['bolt','Bolts'],['wave','Waves'],['splat','Splatter']];
const hex=(c,k=1,a=1)=>{const q=Kit.shade(c,k);return Kit.css('#'+q.getHexString(),a)};
function pattern(g,x,y,w,h,kind,a,b,m){
  g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.translate(x,y);g.fillStyle=a;g.fillRect(0,0,w,h);const r=rng(77),p=(q)=>q/m;
  if(kind==='stripe'){g.fillStyle=b;const s=p(.058);for(let q=h%s-s*.4;q<h;q+=s)g.fillRect(0,q,w,s*.42)}
  else if(kind==='pin'){g.fillStyle=b;const n=Math.round(w/p(.036));for(let i=0;i<n;i++)g.fillRect(i*w/n,0,Math.max(1.5,p(.003)),h)}
  else if(kind==='plaid'){const n=Math.max(2,Math.round(w/p(.13))),s=w/n;g.globalAlpha=.55;g.fillStyle=b;for(let i=0;i<n;i++)g.fillRect(i*s,0,s*.46,h);for(let q=0;q<h;q+=s)g.fillRect(0,q,w,s*.46);g.globalAlpha=.75;g.fillStyle=hex(b,1.65);for(let i=0;i<n;i++)g.fillRect(i*s+s*.72,0,s*.035,h);for(let q=0;q<h;q+=s)g.fillRect(0,q+s*.72,w,s*.035);g.globalAlpha=.5;g.fillStyle=hex(a,.45);for(let i=0;i<n;i++)g.fillRect(i*s+s*.20,0,s*.05,h);for(let q=0;q<h;q+=s)g.fillRect(0,q+s*.20,w,s*.05);g.globalAlpha=.14;g.strokeStyle='#fff';g.lineWidth=1;for(let q=-h;q<w;q+=4){g.beginPath();g.moveTo(q,0);g.lineTo(q+h,h);g.stroke()}}
  else if(kind==='check'){const n=Math.max(2,Math.round(w/p(.05)/2)*2),s=w/n;g.fillStyle=b;for(let j=0;j*s<h;j++)for(let i=0;i<n;i++)if((i+j)%2)g.fillRect(i*s,j*s,s+.5,s+.5)}
  else if(kind==='camo'){const C=[hex(a,.55),b,hex(b,.5),hex(a,1.35)];for(let k=0;k<4;k++){g.fillStyle=C[k];const n=w*h/(p(.09)*p(.09))*.55;for(let i=0;i<n;i++){const X=r()*w,Y=r()*h,s=p(.018+r()*.03);for(const o of [0,w,-w]){g.beginPath();for(let q=0;q<7;q++){const t=q/7*TAU,R=s*(.6+.7*fr(sin(i*9.1+q*4.7)*43.7));g.lineTo(X+o+cos(t)*R*1.7,Y+sin(t)*R*.9)}g.closePath();g.lineJoin='round';g.lineWidth=s*.5;g.strokeStyle=C[k];g.stroke();g.fill()}}}}
  else if(kind==='tiedye'){const cx=w*.5,cy=h*.45,C=[a,b,hex(a,1.5),hex(b,.7)];for(let R=Math.hypot(w,h)*.62,i=0;R>2;R-=p(.017),i++){g.fillStyle=C[i%4];g.beginPath();for(let q=0;q<=72;q++){const t=q/72*TAU,k=R*(1+.10*sin(t*7+i*.35)+.07*sin(t*13-i*.6)+.03*sin(t*29));g.lineTo(cx+cos(t+i*.13)*k,cy+sin(t+i*.13)*k)}g.fill()}g.globalAlpha=.5;for(let i=0;i<90;i++){g.fillStyle='rgba(255,255,255,.16)';g.beginPath();g.arc(r()*w,r()*h,p(.004+r()*.014),0,7);g.fill()}}
  else if(kind==='dots'){const n=Math.round(w/p(.052)),s=w/n;g.fillStyle=b;for(let j=0;j*s*.86<h+s;j++)for(let i=0;i<=n;i++){g.beginPath();g.arc((i+(j%2)*.5)*s,j*s*.86,s*.21,0,7);g.fill()}}
  else if(kind==='fade'){const q=g.createLinearGradient(0,0,0,h);q.addColorStop(.1,a);q.addColorStop(.85,b);g.fillStyle=q;g.fillRect(0,0,w,h)}
  else if(kind==='bolt'){const n=Math.round(w/p(.105)),s=w/n;g.fillStyle=b;for(let j=0;j*s<h+s;j++)for(let i=0;i<=n;i++){g.save();g.translate((i+(j%2)*.5)*s,j*s+s*.5);g.rotate(.2);g.scale(s/90,s/90);g.beginPath();[[8,-34],[-20,6],[-3,6],[-10,34],[20,-8],[3,-8]].forEach(q=>g.lineTo(...q));g.closePath();g.fill();g.restore()}}
  else if(kind==='wave'){g.strokeStyle=b;const s=p(.05),n=Math.max(3,Math.round(w/p(.14)));g.lineWidth=s*.42;for(let q=-s;q<h+s;q+=s){g.beginPath();for(let i=0;i<=w;i+=3)g.lineTo(i,q+sin(i/w*TAU*n)*s*.34);g.stroke()}}
  else if(kind==='splat'){for(let i=0;i<w*h/(p(.05)*p(.05))*.5;i++){g.fillStyle=[b,hex(b,1.5),b][i%3];const X=r()*w,Y=r()*h,s=p(.002+r()*r()*.022);g.beginPath();g.arc(X,Y,s,0,7);g.fill();if(s>p(.012))for(let q=0;q<9;q++){const t=r()*TAU,d=s*(1+r()*1.6);g.beginPath();g.arc(X+cos(t)*d,Y+sin(t)*d,s*(.08+r()*.2),0,7);g.fill()}}}
  g.restore();
}
/* soft shading painted into cloth: folds, seams, stitching */
function folds(g,x,y,w,h,n,seed,vert=.8){g.save();g.beginPath();g.rect(x,y,w,h);g.clip();const r=rng(seed);for(let i=0;i<n;i++){const X=x+r()*w,Y=y+r()*h,L=h*(.12+r()*.32),a=(r()-.5)*(vert?1:2.4)+(vert?0:PI/2),q=w*(.006+r()*.014),d=r()>.42;g.save();g.translate(X,Y);g.rotate(a);const k=g.createLinearGradient(-q,0,q,0),c=d?'0,0,0':'255,255,255',o=(d?.20:.07)*(.5+r()*.6);k.addColorStop(0,`rgba(${c},0)`);k.addColorStop(.5,`rgba(${c},${o})`);k.addColorStop(1,`rgba(${c},0)`);g.fillStyle=k;g.beginPath();g.ellipse(0,0,q,L*.5,0,0,7);g.fill();g.restore()}g.restore()}
function seam(g,p,c='rgba(0,0,0,.35)',w=2){g.strokeStyle=c;g.lineWidth=w;g.beginPath();p.forEach(q=>g.lineTo(...q));g.stroke()}
function stitch(g,p,c='rgba(255,255,255,.55)',w=1.6,d=[6,4]){g.save();g.setLineDash(d);g.strokeStyle=c;g.lineWidth=w;g.beginPath();p.forEach(q=>g.lineTo(...q));g.stroke();g.restore()}
function shadeBand(g,x,y,w,h,a,b){const k=g.createLinearGradient(0,y,0,y+h);k.addColorStop(0,`rgba(0,0,0,${a})`);k.addColorStop(1,`rgba(0,0,0,${b})`);g.fillStyle=k;g.fillRect(x,y,w,h)}

/* ---------- the clothes builder ---------- */
const blankSkin=()=>({P:[],N:[],U:[],M:[],C:[],B:[],W:[],I:[]});
function pushV(o,p,n,u,m,c,w,ix){o.P.push(p.x,p.y,p.z);o.N.push(n.x,n.y,n.z);o.U.push(u[0],u[1]);o.M.push(m[0],m[1]);o.C.push(c,c,c);let s=0;for(let i=0;i<4;i++)s+=w[i]?w[i][1]:0;s=s||1;for(let i=0;i<4;i++){o.B.push(w[i]?ix[w[i][0]]:0);o.W.push(w[i]?w[i][1]/s:0)}return o.P.length/3-1}
/* fn(u,v,p) puts the point in p and returns its bone weights. A sheet nu by nv, closed round u unless open */
function shell(ix,fn,nu,nv,o={}){
  const G=blankSkin(),closed=!o.open,th=o.th||0,Pt=[],Wt=[],Nm=[],k=(i,j)=>i*(nv+1)+j,[U0,V0,U1,V1]=o.uv||[0,0,1,1],[MU,MV]=o.size||[1,1];
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const p=new V3();Wt.push(fn(i===nu&&closed?0:i/nu,j/nv,p));Pt.push(p)}
  const a=new V3(),b=new V3(),c=new V3();let sg=0;const mid=[];for(let j=0;j<=nv;j++){c.set(0,0,0);for(let i=0;i<nu;i++)c.add(Pt[k(i,j)]);mid.push(c.clone().multiplyScalar(1/nu))}
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const i0=closed?(i-1+nu)%nu:Math.max(0,i-1),i1=closed?(i+1)%nu:Math.min(nu,i+1);a.subVectors(Pt[k(i1,j)],Pt[k(i0,j)]);b.subVectors(Pt[k(i,Math.min(nv,j+1))],Pt[k(i,Math.max(0,j-1))]);const n=new V3().crossVectors(a,b);if(n.lengthSq()<1e-14)n.copy(Pt[k(i,j)]).sub(mid[j]);n.normalize();sg+=n.dot(c.subVectors(Pt[k(i,j)],mid[j]));Nm.push(n)}
  const f=(o.flip?-1:1)*(sg<0?-1:1);if(f<0)Nm.forEach(n=>n.negate());
  const uv=(i,j)=>[mix(U0,U1,i/nu),mix(V0,V1,j/nv)],m2=(i,j)=>[i/nu*MU,j/nv*MV],shade=o.ao||(()=>1),tri=(p,q,s)=>f>0?G.I.push(p,q,s):G.I.push(p,s,q);
  const O=[],In=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++)O.push(pushV(G,Pt[k(i,j)],Nm[k(i,j)],uv(i,j),m2(i,j),shade(i/nu,j/nv),Wt[k(i,j)],ix));
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){tri(O[k(i,j)],O[k(i+1,j)],O[k(i+1,j+1)]);tri(O[k(i,j)],O[k(i+1,j+1)],O[k(i,j+1)])}
  if(th){const q=new V3();for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){q.copy(Pt[k(i,j)]).addScaledVector(Nm[k(i,j)],-th);In.push(pushV(G,q,a.copy(Nm[k(i,j)]).negate(),uv(i,j),m2(i,j),.30,Wt[k(i,j)],ix))}
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const p=In[k(i,j)],q2=In[k(i+1,j)],r=In[k(i+1,j+1)],s=In[k(i,j+1)];if(f>0)G.I.push(p,r,q2,p,s,r);else G.I.push(p,q2,r,p,r,s)}
    /* rolled edges */
    const edge=(list,inward)=>{const E=list.map(([i,j])=>{const p=Pt[k(i,j)],n=Nm[k(i,j)],t=inward(i,j).normalize(),e=new V3().copy(p).addScaledVector(n,-th*.5).addScaledVector(t,th*.55);return{o:O[k(i,j)],n:In[k(i,j)],e:pushV(G,e,t,uv(i,j),m2(i,j),.85,Wt[k(i,j)],ix),t,p:e}});for(let q=0;q<E.length-1;q++){const A=E[q],B=E[q+1];for(const [s,u] of [['o','e'],['e','n']]){const ids=[A[s],B[s],B[u],A[u]],v=(i)=>new V3(G.P[i*3],G.P[i*3+1],G.P[i*3+2]),nn=v(ids[1]).sub(v(ids[0])).cross(v(ids[3]).sub(v(ids[0])));const w=s==='o'?A.t.clone().add(Nm[0].clone().multiplyScalar(0)):A.t;nn.dot(w)>=0?G.I.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]):G.I.push(ids[0],ids[2],ids[1],ids[0],ids[3],ids[2])}}};
    const row=(j)=>Array.from({length:nu+1},(_,i)=>[i,j]),col=(i)=>Array.from({length:nv+1},(_,j)=>[i,j]);
    if(o.v0!==false)edge(row(0),(i,j)=>new V3().subVectors(Pt[k(i,0)],Pt[k(i,1)]));if(o.v1!==false)edge(row(nv),(i,j)=>new V3().subVectors(Pt[k(i,nv)],Pt[k(i,nv-1)]));
    if(!closed){edge(col(0),(i,j)=>new V3().subVectors(Pt[k(0,j)],Pt[k(1,j)]));edge(col(nu),(i,j)=>new V3().subVectors(Pt[k(nu,j)],Pt[k(nu-1,j)]))}}
  return G;
}
/* join pieces into one skinned geometry */
function join(L){const n=L.reduce((s,q)=>s+q.P.length/3,0),g=new THREE.BufferGeometry(),A=(k,s,T=Float32Array)=>{const a=new T(n*s);let o=0;for(const q of L){a.set(q[k],o);o+=q[k].length}return new THREE.BufferAttribute(a,s)};g.setAttribute('position',A('P',3));g.setAttribute('normal',A('N',3));g.setAttribute('uv',A('U',2));g.setAttribute('uv1',A('M',2));g.setAttribute('color',A('C',3));g.setAttribute('skinIndex',A('B',4,Uint16Array));g.setAttribute('skinWeight',A('W',4));const I=[];let v=0;for(const q of L){for(const i of q.I)I.push(i+v);v+=q.P.length/3}g.setIndex(I);return g}
/* any plain shape, riding on one bone or on weights given by a function */
function ride(ix,g,w,o={}){const G=blankSkin(),p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv,a=new V3(),b=new V3();for(let i=0;i<p.count;i++){a.fromBufferAttribute(p,i);b.fromBufferAttribute(n,i);pushV(G,a,b,u?[u.getX(i),u.getY(i)]:[0,0],u?[u.getX(i)*(o.k||1),u.getY(i)*(o.k||1)]:[0,0],o.ao===undefined?1:o.ao,typeof w==='function'?w(a):[[w,1]],ix)}const c=g.index?g.index.count:p.count;for(let i=0;i<c;i++)G.I.push(g.index?g.index.getX(i):i);return G}
return {weave,WEAVES,toNormal,noise,ridge,PATTERNS,pattern,folds,seam,stitch,shadeBand,shell,join,ride,hex,fr};
})();
