/* His measurements, so clothes can be cut to fit: where his head, body, arms and legs are and which bones
   move them. Measured from his own model with the arms eased down, the way he mostly stands. Patterns are
   drafted on a standard size; Y, S and grow grade them to him. Also the fabrics, the small hard parts such
   as buttons and buckles, and the yarn for hair. */
window.Form=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,V3,rng,canvas}=Kit,{weave,ride,hex}=Cloth,PI=Math.PI,TAU=PI*2,sin=Math.sin,cos=Math.cos,abs=Math.abs,sgn=Math.sign;
const el=(d)=>d*PI/180,v=(x,y,z)=>new V3(x,y,z),sup=(c,e)=>sgn(c)*Math.pow(abs(c),2/e);
/* a smooth curve through rows of [key, value, value...] */
const along=(T,k)=>(x)=>{let i=0;const n=T.length;while(i<n-2&&T[i+1][0]<x)i++;const a=T[Math.max(0,i-1)],b=T[i],c=T[i+1],d=T[Math.min(n-1,i+2)],t=cl((x-b[0])/(c[0]-b[0]),0,1),m1=(c[k]-a[k])/(c[0]-a[0]||1)*(c[0]-b[0]),m2=(d[k]-b[k])/(d[0]-b[0]||1)*(c[0]-b[0]),t2=t*t,t3=t2*t;return(2*t3-3*t2+1)*b[k]+(t3-2*t2+t)*m1+(-2*t3+3*t2)*c[k]+(t3-t2)*m2};
const straight=(T)=>(x)=>{let i=0;while(i<T.length-2&&T[i+1][0]<x)i++;const a=T[i],b=T[i+1];return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])};

/* ---------- bones ---------- */
const EASE=.80,BONES=['spine00','spine01','sternum','neck_1','head_1','l_arm_1','l_elbow_1','r_arm_1','r_elbow_1','l_leg_1','l_knee_1','l_ankle_1','r_leg_1','r_knee_1','r_ankle_1'];
/* extra bones for things that hang and swing: [hangs from, x, y, z] */
const LOOSE={cape_1:['sternum',0,.88,-.20],cape_2:['cape_1',0,.70,-.235],cape_3:['cape_2',0,.52,-.27],tail_1:['spine00',0,.455,-.18],tail_2:['tail_1',0,.44,-.29],tail_3:['tail_2',0,.47,-.40],tail_4:['tail_3',0,.55,-.49],tip_1:['head_1',0,1.90,-.05],tip_2:['tip_1',0,2.10,-.07],l_ear:['head_1',.19,1.83,-.03],r_ear:['head_1',-.19,1.83,-.03]};
const NAMES=[...BONES,...Object.keys(LOOSE)],IX={};NAMES.forEach((n,i)=>{IX[n]=i});IX.hips=IX.spine00;
/* the same piece for the other side */
const FLIP=NAMES.map(n=>n[1]==='_'?IX[(n[0]==='l'?'r':'l')+n.slice(1)]:IX[n]);
function mirror(G){const o={};for(const k in G)o[k]=Array.from(G[k]);for(let i=0;i<o.P.length;i+=3){o.P[i]*=-1;o.N[i]*=-1}for(let i=0;i<o.B.length;i++)o.B[i]=FLIP[o.B[i]];for(let i=0;i<o.I.length;i+=3){const t=o.I[i+1];o.I[i+1]=o.I[i+2];o.I[i+2]=t}return o}
/* his own bones, plus the loose ones, with the cutting pose as their resting place */
function skeleton(P){const B=[],I=[],M={},R=new THREE.Matrix4(),T=new THREE.Matrix4(),q=new V3();
  for(const n of BONES){const m=P.bindInv[n].clone().invert();if(/_(arm|elbow)_/.test(n)){const s=n[0]==='l'?1:-1,j=q.setFromMatrixPosition(P.bindInv[n[0]+'_arm_1'].clone().invert());R.makeTranslation(j.x,j.y,j.z).multiply(T.makeRotationZ(-EASE*s)).multiply(T.makeTranslation(-j.x,-j.y,-j.z));m.premultiply(R)}M[n]=m;B.push(P.bones[n]);I.push(m.clone().invert())}
  const loose={};for(const n in LOOSE){const [p,x,y,z]=LOOSE[n],b=new THREE.Bone();b.name=n;b.position.set(x,y,z).applyMatrix4(M[p].clone().invert());(loose[p]||P.bones[p]).add(b);loose[n]=b;M[n]=M[p].clone().multiply(T.makeTranslation(b.position.x,b.position.y,b.position.z));B.push(b);I.push(M[n].clone().invert())}
  return{skel:new THREE.Skeleton(B,I),loose,bind:M}}
/* a point of his resting model, moved to the cutting pose. w: how much of it belongs to that arm */
const SHL=[.164,.865,-.062];
function ease(p,side,w){if(!w)return p;const c=cos(EASE),s=-side*sin(EASE),x=p.x-side*SHL[0],y=p.y-SHL[1];p.x+=w*(x*c-y*s-x);p.y+=w*(x*s+y*c-y);return p}

/* ---------- which bones move each spot ---------- */
const wTorso=(y)=>{const h=1-smooth(.40,.72,y),s=smooth(.46,.78,y)*(1-h*.2),n=smooth(.925,1.01,y);return[['spine00',h],['spine01',Math.max(0,1-h-s)],['sternum',s*(1-n)],['neck_1',s*n]]};
const wArm=(s)=>{const a=smooth(-.045,.085,s),b=smooth(.11,.30,s);return[['sternum',1-a],['l_arm_1',a*(1-b)],['l_elbow_1',b]]};
const wLeg=(y)=>{const a=smooth(.50,.33,y),b=smooth(.36,.12,y),c=smooth(.20,.03,y);return[['spine00',1-a],['l_leg_1',a*(1-b)],['l_knee_1',a*b*(1-c)],['l_ankle_1',a*b*c]]};

/* ---------- body: height, half width, depth in front, depth behind ---------- */
const ZC=-.03,RING=[/* below his seat this goes round both legs */[0,.348,.180,.125],[.10,.328,.155,.105],[.20,.311,.143,.090],[.30,.299,.138,.086],[.35,.284,.140,.092],[.40,.255,.148,.108],[.42,.238,.156,.122],[.44,.210,.168,.137],[.46,.190,.176,.147],[.50,.185,.183,.157],[.56,.187,.183,.161],[.62,.186,.180,.163],[.68,.184,.175,.164],[.74,.181,.168,.165],[.80,.178,.160,.163],[.84,.175,.153,.158],[.87,.169,.140,.152],[.89,.158,.116,.145],[.91,.141,.090,.135],[.93,.118,.076,.120],[.95,.092,.070,.100],[.97,.082,.074,.090],[1.0,.086,.086,.092]];
const gw=along(RING,1),gf=along(RING,2),gb=along(RING,3),girth=(y)=>[gw(y),gf(y),gb(y)];
/* a spot on his body: a goes round from the back (0) past his left side to the front (PI) */
const bodyP=(a,y,off=0,o=new V3())=>{const s=sin(a),c=cos(a);return o.set(sup(s,2.2)*(gw(y)+off),y,ZC-sup(c,2.2)*((c>0?gb(y):gf(y))+off))};

/* ---------- arms: s runs from the shoulder to the wrist at WR ---------- */
const AA=EASE+.2475,AX=[cos(AA),-sin(AA),0],SH=[SHL[0],SHL[1],0],WR=.391,armR=along([[-.08,.050],[0,.060],[.06,.062],[.10,.063],[.14,.068],[.18,.074],[.22,.080],[.26,.084],[.30,.087],[.35,.089],[.40,.088],[.44,.090]],1),armZ=(s)=>SHL[2]-.036*s;
/* a=0 faces his body, a=PI faces out */
const armP=(s,a,off,o=new V3())=>{const r=armR(s)+off,c=cos(a)*r+.027*(1-smooth(.02,.13,s)),d=sin(a)*r;return o.set(SH[0]+AX[0]*s+AX[1]*c,SH[1]+AX[1]*s-AX[0]*c,armZ(s)+d)};

/* ---------- legs ---------- */
const LEG=[[0,.224,.124,.152],[.05,.222,.116,.134],[.10,.220,.108,.123],[.15,.217,.102,.116],[.20,.213,.098,.112],[.25,.210,.095,.110],[.30,.205,.094,.108],[.35,.194,.090,.100],[.40,.184,.071,.084],[.46,.158,.046,.060]],legX=along(LEG,1),legW=along(LEG,2),legD=along(LEG,3);
const legP=(y,a,off,o=new V3())=>o.set(legX(y)+sin(a)*(legW(y)+off),y,-.002-cos(a)*(legD(y)+off));

/* ---------- head: how far the surface is from the middle, every 15 degrees round and 10 up ---------- */
const HC=v(0,1.41,-.03),HT=[[437,438,440,441,440,438,436,434,432,430,430,430,430],[417,418,420,422,425,428,430,432,432,431,430,428,427],[418,418,420,422,426,434,442,446,442,436,431,426,424],[428,428,429,432,436,444,455,464,451,441,434,429,427],[438,438,440,444,450,457,463,462,457,447,436,429,425],[438,440,445,450,456,460,463,466,462,448,435,425,421],[431,434,441,448,451,451,453,460,457,444,430,420,415],[407,409,417,425,432,434,437,446,448,437,425,416,412],[385,388,395,404,414,421,426,437,440,432,422,414,410],[374,376,383,393,406,416,424,435,439,433,423,415,412],[377,379,387,398,410,420,429,441,447,442,433,425,421],[396,400,409,420,429,434,441,454,462,460,452,443,439],[429,433,441,448,454,456,462,474,483,483,474,464,459],[461,461,463,468,475,482,487,495,499,495,483,471,464],[451,454,458,465,472,478,482,485,485,480,472,465,461],[445,447,450,454,458,461,463,463,462,460,457,453,452],[443,444,445,446,447,449,449,449,449,448,447,446,445],[442,442,442,442,442,442,442,442,442,442,442,442,442]];
const cub=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
function headR(az,e){let x=abs(Math.atan2(sin(az),cos(az)))/(PI/12),y=cl(e*18/PI+8,0,17);const i=Math.min(11,x|0),j=Math.min(16,y|0),u=x-i,w=y-j,H=(r,c)=>HT[cl(r,0,17)][c<0?-c:c>12?24-c:c],row=(r)=>cub(H(r,i-1),H(r,i),H(r,i+1),H(r,i+2),u);return cub(row(j-1),row(j),row(j+1),row(j+2),w)/1000}
const _a=v(0,0,0),_b=v(0,0,0);
const headAt=(az,e,o)=>{const r=headR(az,e),c=cos(e);return o.set(sin(az)*c*r,sin(e)*r,cos(az)*c*r).add(HC)};
const headN=(az,e)=>{const d=.06,E=cl(e,-1.50,1.48),p=headAt(az+d,E,new V3()).sub(headAt(az-d,E,_a)),q=headAt(az,E+d,new V3()).sub(headAt(az,E-d,_b));return p.cross(q).normalize()};
/* a spot on his head: az round from the front, e up from the middle, off away from it */
const headP=(az,e,off=0,o=new V3())=>{headAt(az,e,o);return off?o.addScaledVector(headN(az,e),off):o};
const headU=(x,y,z,off=0,o)=>headP(Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z)),off,o);
const azel=(p)=>[Math.atan2(p.x-HC.x,p.z-HC.z),Math.atan2(p.y-HC.y,Math.hypot(p.x-HC.x,p.z-HC.z))];
function outside(p,off){const [a,e]=azel(p),d=_a.copy(p).sub(HC).length(),m=headR(a,e)+off;if(d<m)p.sub(HC).multiplyScalar(m/Math.max(d,1e-4)).add(HC);return p}

/* ---------- grading: a height, arm length or looseness on the standard pattern, on him ---------- */
const Y=straight([[0,0],[.05,.03],[.10,.06],[.19,.13],[.285,.215],[.33,.26],[.43,.400],[.468,.443],[.50,.475],[.59,.550],[.79,.745],[.90,.868],[.955,.925],[1.0,.965],[1.04,1.005]]),S=(s)=>s*1.04,grow=1.18;
/* the standard pattern's own arm and leg, to tell how loose a sleeve or trouser leg was drawn */
const armStd=()=>.041,legStd=(y)=>mix(.074,.050,smooth(.46,.30,y));

/* ---------- materials ---------- */
const std=(o)=>new THREE.MeshStandardMaterial(o),D2=THREE.DoubleSide,texOf=(c)=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t};
/* what cloth can be made of: weave, how coarse, bump, roughness, then sheen, metal and varnish */
const STUFF={jersey:{w:'jersey',k:2.4,n:.6,r:.88,sh:.35},rib:{w:'rib',k:2.2,n:.6,r:.9,sh:.3},weave:{w:'weave',k:2.6,n:.8,r:.82,sh:.3},fuzz:{w:'fuzz',k:2.2,n:.9,r:.95,sh:.6},
  felt:{w:'felt',k:2.6,n:.9,r:.97,sh:.55},knit:{w:'knit',k:3,n:.85,r:.92,sh:.55},denim:{w:'denim',k:2.6,n:1,r:.88,sh:.15},cord:{w:'cord',k:2.2,n:1.5,r:.86,sh:.6},leather:{w:'leather',k:2.4,n:.7,r:.42,sh:0,cc:.35,e:1.15},satin:{w:'jersey',k:2.4,n:.12,r:.34,sh:.9,e:1},nylon:{w:'nylon',k:1.7,n:.34,r:.42,sh:0,cc:.25,e:1},card:{w:'card',k:2.2,n:1,r:.94,sh:0},sack:{w:'sack',k:2.6,n:1.4,r:.96,sh:.2},foil:{w:'nylon',k:1.5,n:.5,r:.24,m:.92,sh:0,e:1.5},sequin:{w:'sequin',k:2.4,n:1.2,r:.24,m:.72,sh:0,e:1.7},rubber:{w:'nylon',k:2,n:.05,r:.2,sh:0,cc:1,e:1.2}};
const CLOTHS=[['','As made'],['felt','Felt'],['knit','Wool'],['denim','Denim'],['cord','Corduroy'],['leather','Leather'],['satin','Satin'],['nylon','Puffy nylon'],['rubber','Rubber'],['sack','Sackcloth'],['card','Cardboard'],['foil','Foil'],['sequin','Sequins']];
const grains={},grain=(w,k)=>grains[w+k]||(grains[w+k]=(()=>{const n=weave(w).clone();n.channel=1;n.repeat.multiplyScalar(1/k);n.userData={keep:1};n.needsUpdate=true;return n})());
/* cloth: painted picture on the sheet, woven bumps at true size. ALT: the cloth you picked for this piece instead */
let ALT='';
function fabric(c,w,o={}){const q=ALT&&STUFF[ALT]?STUFF[ALT]:Object.assign({},STUFF[w]||STUFF.jersey,o);const m=new THREE.MeshPhysicalMaterial({map:c?texOf(c):null,normalMap:grain(q.w,q.k),normalScale:new THREE.Vector2(q.n,q.n),roughness:q.r,metalness:q.m||0,vertexColors:true,envMapIntensity:q.e===undefined?.7:q.e,sheen:q.sh||0,sheenRoughness:.55,sheenColor:new THREE.Color(o.sc||'#9a94a6'),clearcoat:q.cc||0,clearcoatRoughness:.3});return m}
/* small hard parts: each point carries its own colour, roughness and shine */
let hardM=null;const hard=()=>hardM||(hardM=std({vertexColors:true,envMapIntensity:1.1}),hardM.onBeforeCompile=(s)=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vRM;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRM=uv;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vRM;').replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vRM.x;').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vRM.y;')},hardM.defines={USE_UV:''},hardM);
class Bits{constructor(){this.L=[]}add(g,w,c,o={}){const G=ride(IX,g,w),k=Kit.shade(c,o.k||1);for(let i=0;i<G.P.length/3;i++){G.U[i*2]=o.r===undefined?.5:o.r;G.U[i*2+1]=o.m||0;G.C[i*3]=k.r;G.C[i*3+1]=k.g;G.C[i*3+2]=k.b}this.L.push(G);if(o.both)this.L.push(mirror(G));return this}
  tube(p,rad,w,c,o={}){return this.add(Kit.taper(p.map(q=>q.isVector3?q.toArray():q),rad,o.flat||1,o.n||14,o.s||8),w,c,o)}
  ball(r,p,w,c,o={}){const g=new THREE.SphereGeometry(r,o.s||14,o.s2||10);if(o.sc)g.scale(...o.sc);if(o.q)g.applyQuaternion(o.q);g.translate(p.x,p.y,p.z);return this.add(g,w,c,o)}
  box(w,h,d,p,b,c,o={}){const g=Kit.rbox(w,h,d,o.b||Math.min(w,h,d)*.3,o.nb||2,o.puff||0);if(o.rx)g.rotateX(o.rx);if(o.rz)g.rotateZ(o.rz);if(o.ry)g.rotateY(o.ry);if(o.q)g.applyQuaternion(o.q);g.translate(p.x,p.y,p.z);return this.add(g,b,c,o)}
  rod(a,b,r,w,c,o={}){const d=new V3().subVectors(b,a),g=new THREE.CapsuleGeometry(r,d.length(),4,o.s||8);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),d.normalize()));g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);return this.add(g,w,c,o)}
  ring(R,r,p,w,c,o={}){const g=new THREE.TorusGeometry(R,r,o.rs||8,o.seg||28,o.arc||TAU);if(o.pre)g.rotateZ(o.pre);if(o.sc)g.scale(...o.sc);if(o.rx)g.rotateX(o.rx);if(o.ry)g.rotateY(o.ry);if(o.rz)g.rotateZ(o.rz);if(o.q)g.applyQuaternion(o.q);g.translate(p.x,p.y,p.z);return this.add(g,w,c,o)}
  /* any flat outline, given some depth */
  slab(pts,depth,p,w,c,o={}){const s=new THREE.Shape();if(o.spline)s.splineThru(pts.map(q=>new THREE.Vector2(...q)));else pts.forEach((q,i)=>i?s.lineTo(...q):s.moveTo(...q));const b=o.b||Math.min(.006,depth*.3),g=new THREE.ExtrudeGeometry(s,{depth:Math.max(.0005,depth-2*b),bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:2,curveSegments:o.cs||18});g.translate(0,0,-(depth-2*b)/2);if(o.q)g.applyQuaternion(o.q);g.translate(p.x,p.y,p.z);return this.add(g,w,c,o)}}
const facing=(n)=>new THREE.Quaternion().setFromUnitVectors(v(0,0,1),n);

/* ---------- yarn hair: each lock is a bent, tapered length of wool. aT runs root to tip, aR differs per lock ---------- */
const BufferUtil=(g)=>{g.deleteAttribute('uv');g.deleteAttribute('normal');return THREE.BufferGeometryUtils.mergeVertices(g)};
class Locks{constructor(){this.seams=[];this.P=[];this.U=[];this.T=[];this.R=[];this.I=[];this.K=[];this.r=rng(5)}
  lock(root,dir,len,w,o={}){const n=o.n||7,bend=o.bend||v(0,0,0),pts=[],cu=o.curl||0,cf=o.cf||2,rnd=this.r();for(let i=0;i<=n;i++){const t=i/n,p=root.clone().addScaledVector(dir,len*t).addScaledVector(bend,len*t*t);if(cu){const a=t*cf*TAU+rnd*TAU;p.x+=cos(a)*cu*smooth(0,.4,t);p.z+=sin(a)*cu*smooth(0,.4,t)}if(o.free!==1)outside(p,(o.gap||.012)+w*(o.flat||.42)*.5);pts.push(p)}return this.sweep(pts,w,o)}
  /* pts: [az, el, off] in degrees on the head, or points in space */
  path(P,w,o={}){const C=new THREE.CatmullRomCurve3(P.map(q=>q.isVector3?q:headP(el(q[0]),el(q[1]),q[2])),false,'centripetal'),n=o.n||9;return this.sweep(C.getPoints(n),w,{...o,n})}
  sweep(pts,w,o={}){const n=pts.length-1,sd=o.s||8,flat=o.flat||.55,base=this.P.length/3,join=this.seams.push([base,n,sd]),rnd=this.r(),tw=o.twist||0,fat=o.fat||.35,tip=o.tip||.03,T=new V3(),N=new V3(),B=new V3(),q=new V3();let L=0;for(let i=1;i<=n;i++)L+=pts[i].distanceTo(pts[i-1]);
    for(let i=0;i<=n;i++){const t=i/n;T.subVectors(pts[Math.min(n,i+1)],pts[Math.max(0,i-1)]).normalize();N.subVectors(pts[i],o.c||HC).normalize();N.addScaledVector(T,-N.dot(T)).normalize();B.crossVectors(T,N);if(tw){const a=tw*t;q.copy(N).multiplyScalar(cos(a)).addScaledVector(B,sin(a));B.crossVectors(T,q);N.copy(q)}const pr=(t<fat?mix(o.root||.62,1,smooth(0,fat,t)):mix(1,tip,Math.pow((t-fat)/(1-fat),o.pw||1.6)));for(let j=0;j<=sd;j++){const a=j/sd*TAU;this.P.push(pts[i].x+(B.x*cos(a)+N.x*sin(a)*flat)*w*.5*pr,pts[i].y+(B.y*cos(a)+N.y*sin(a)*flat)*w*.5*pr,pts[i].z+(B.z*cos(a)+N.z*sin(a)*flat)*w*.5*pr);this.U.push(j/sd*Math.max(2,Math.round(w*34)),t*L*14+rnd*3);this.T.push(t*(o.k||1));this.R.push(rnd)}}
    for(let i=0;i<n;i++)for(let j=0;j<sd;j++){const a=base+i*(sd+1)+j,b=a+sd+1;this.I.push(a,a+1,b+1,a,b+1,b)}return this}
  curl(p,R,o={}){/* one pompom-like curl */const g=new THREE.SphereGeometry(R,o.s||11,o.s2||8),b=this.P.length/3,rnd=this.r(),q=new V3(),m=BufferUtil(g),A=m.attributes.position,k=m.index;for(let i=0;i<A.count;i++){q.fromBufferAttribute(A,i);const l=1+.16*sin(q.x/R*3.1+rnd*20)*cos(q.y/R*2.7+rnd*9)+.10*sin(q.z/R*6+q.y/R*5+rnd*30);this.P.push(p.x+q.x*l,p.y+q.y*l,p.z+q.z*l);this.U.push(q.x*40+rnd*5,q.y*40+q.z*30);this.T.push(o.t===undefined?cl(.5+q.y/R*.35,0,1):o.t);this.R.push(rnd)}for(let i=0;i<k.count;i++)this.I.push(b+k.getX(i));this.K.push([b,this.P.length/3,p.clone()]);return this}
  /* scalp: covers the head above a hairline, combed in strands up to the crown. f(az) gives where it starts */
  cap(f,off=.018,o={}){return this.comb((s)=>{const a=s*TAU-PI;return[a,f(a)]},o.to||[0,PI/2-.001],o.strands||54,off,{...o,f})}
  /* strands of wool lying flat on his head, from an edge line to where they are tied. edge(s) and to: [round, up] */
  comb(edge,to,n,off,o={}){if(o.f)this.hairline=o.f;const nv=o.nv||11,d=([a,e])=>new V3(sin(a)*cos(e),sin(e),cos(a)*cos(e)),E=d(to),A=new V3(),p=new V3(),q=new V3(),end=o.end||.985,t0=o.t===undefined?.14:o.t;
    for(let i=0;i<n;i++){const rnd=.5+(this.r()-.5)*(o.mixed===undefined?1:o.mixed),b=this.P.length/3;for(let c=0;c<3;c++){A.copy(d(edge((i+c*.5)/n)));const w=Math.acos(cl(A.dot(E),-1,1)),sw=Math.sin(w)||1e-4;for(let j=0;j<=nv;j++){const t=j/nv*end,x=Math.sin((1-t)*w)/sw,y=Math.sin(t*w)/sw;q.copy(A).multiplyScalar(x).addScaledVector(E,y).normalize();const lift=off*(c===1?1.42:.86)*smooth(-.02,.10,t)-.004*(1-smooth(0,.05,t));headP(Math.atan2(q.x,q.z),Math.asin(cl(q.y,-1,1)),lift,p);this.P.push(p.x,p.y,p.z);this.U.push(c*.75+rnd*3,t*w*6+rnd*5);this.T.push(t0+t*(o.dt===undefined?.22:o.dt)+(c===1?.05:0));this.R.push(rnd)}}
      const m=nv>>1,g=(c,j)=>new V3().fromArray(this.P,(b+c*(nv+1)+j)*3),o0=g(0,m),out=g(2,m).sub(o0).cross(g(0,m+1).sub(o0)).dot(o0.clone().sub(HC))>0;
      for(let c=0;c<2;c++)for(let j=0;j<nv;j++){const a=b+c*(nv+1)+j,k=a+nv+1;if(out)this.I.push(a,k,k+1,a,k+1,a+1);else this.I.push(a,k+1,k,a,a+1,k+1)}}return this}
  geo(under){/* under: hat line; anything above it is pressed flat */if(under){const p=new V3(),q=new V3(),whole=new Map();for(const [a,b,c] of this.K){const l=under(c)>.35?1:0;for(let i=a;i<b;i++)whole.set(i,l)}for(let i=0;i<this.P.length;i+=3){if(whole.get(i/3)===0)continue;p.set(this.P[i],this.P[i+1],this.P[i+2]);const l=under(p);if(l>0){const [a,e]=azel(p);headP(a,e,.003,q);p.lerp(q,Math.min(1,l));this.P[i]=p.x;this.P[i+1]=p.y;this.P[i+2]=p.z}}}
    const g=new THREE.BufferGeometry(),F=(a,n)=>new THREE.Float32BufferAttribute(a,n);g.setAttribute('position',F(this.P,3));g.setAttribute('uv',F(this.U,2));g.setAttribute('aT',F(this.T,1));g.setAttribute('aR',F(this.R,1));g.setIndex(this.I);g.computeVertexNormals();/* each lock is rolled from a strip: smooth over the join */const A=g.attributes.normal.array;for(const [b,n,sd] of this.seams)for(let i=0;i<=n;i++){const a=(b+i*(sd+1))*3,c=a+sd*3,x=A[a]+A[c],y=A[a+1]+A[c+1],z=A[a+2]+A[c+2],l=1/(Math.hypot(x,y,z)||1);A[a]=A[c]=x*l;A[a+1]=A[c+1]=y*l;A[a+2]=A[c+2]=z*l}
    /* lit as one soft shape: lean every strand's facing towards straight out from his head, so a light behind him does not catch each thin edge */
    const tuft=new Float32Array(A.length/3).fill(.64);for(const [a,b] of this.K)tuft.fill(.30,a,b);for(let i=0;i<A.length;i+=3){const k=tuft[i/3],px=this.P[i]-HC.x,py=(this.P[i+1]-HC.y)*smooth(.62,1.25,this.P[i+1]),pz=this.P[i+2]-HC.z,l=1/(Math.hypot(px,py,pz)||1),s=A[i]*px+A[i+1]*py+A[i+2]*pz<0?-1:1;const x=A[i]*(1-k)*(s<0?.35:1)+px*l*k,y=A[i+1]*(1-k)*(s<0?.35:1)+py*l*k,z=A[i+2]*(1-k)*(s<0?.35:1)+pz*l*k,m=1/(Math.hypot(x,y,z)||1);A[i]=x*m;A[i+1]=y*m;A[i+2]=z*m}return g}}
/* wool in two colours, darker at the roots, with a little sway */
function yarnMat(a,b,o={}){const u={cA:{value:new THREE.Color(a)},cB:{value:new THREE.Color(b)},sway:{value:new V3()},kT:{value:o.t===undefined?.60:o.t}},n=weave('yarn').clone();n.repeat.set(1,1);n.userData={keep:1};n.needsUpdate=true;const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.93,normalMap:n,normalScale:new THREE.Vector2(.9,.9),envMapIntensity:.55,sheen:.22,sheenRoughness:.7,sheenColor:new THREE.Color(b).lerp(new THREE.Color(0xffffff),.2)});
  m.userData.u=u;m.onBeforeCompile=(s)=>{Object.assign(s.uniforms,u);s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aT;attribute float aR;varying float vT;varying float vR;uniform vec3 sway;').replace('#include <begin_vertex>','#include <begin_vertex>\nvT=aT;vR=aR;transformed+=sway*aT*aT;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vT;varying float vR;uniform vec3 cA;uniform vec3 cB;uniform float kT;').replace('#include <map_fragment>','float st=texture2D(normalMap,vNormalMapUv).x-.5;diffuseColor.rgb=mix(cA,cB,smoothstep(kT-.42,kT+.36,vT+(vR-.5)*.34));diffuseColor.rgb*=(.84+.26*vR)*(.46+.54*smoothstep(-.02,.30,vT))*(1.+.5*st);')};m.customProgramCacheKey=()=>'yarn1';return m}
/* hairline: high over the face, low at the back */
const hairline=(az)=>{const a=abs(az);return el(a<.62?mix(44,37,a/.62):a<1.35?mix(37,4,(a-.62)/.73):mix(4,-34,smooth(1.35,2.5,a)))};

return{set alt(k){ALT=k||''},el,v,sup,along,straight,facing,EASE,BONES,LOOSE,NAMES,IX,mirror,skeleton,ease,wTorso,wArm,wLeg,ZC,girth,bodyP,AX,SH,WR,armR,armZ,armP,legX,legW,legD,legP,HC,headR,headAt,headN,headP,headU,azel,outside,Y,S,grow,armStd,legStd,std,texOf,STUFF,CLOTHS,fabric,hard,Bits,Locks,yarnMat,hairline};
})();
