/* What you can do in the pod: walk, jump, sit, grab, carry, throw, pose, stick, decorate, place things,
   change the view, play tapes and take photos. The page's own script owns the room, the character and
   the menus; this file reads its globals (player, P, S, camera, surfaces and so on) once it has run. */
window.Play=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,Q,V3,contact,canvas}=Kit,{snd,TAPES}=Sound,{ITEMS,TOYS,DECOS}=Things,{STICKERS,stickerCanvas}=Stickers,PI=Math.PI,$q=(s)=>document.querySelector(s),hyp=Math.hypot;
const THING=2.05,TOY=2.0,R=.36,TALL=1.72,STEP=.30,BACK=-4.45,FRONT=2.7,MAX_STUCK=160,MAX_THINGS=40;
/* inner face of the angled side walls at a given depth */
const sideX=(z)=>3.55+(z+4.7)*.3592;
const DEFAULTS={things:[],toys:true,tape:'embers',vol:.45,mood:'calm',dim:false,view:'room',seenTips:0,light:'neon'};
const defaults=(S)=>{for(const k in DEFAULTS)if(S[k]===undefined)S[k]=Array.isArray(DEFAULTS[k])?[]:DEFAULTS[k]};
const el=(t,a={},...k)=>{const e=document.createElement(t);for(const q in a){if(q==='on')for(const v in a.on)e.addEventListener(v,a.on[v]);else if(q==='text')e.textContent=a[q];else if(q==='cls')e.className=a[q];else e.setAttribute(q,a[q])}e.append(...k.filter(x=>x!=null));return e};

/* ---------- solid things: each is a box, or a box with its own height map ---------- */
let base=[],solid=[];const ground=(x,z,r)=>{let y=0,s0=null;for(const s of solid){if(x+r<s.x0||x-r>s.x1||z+r<s.z0||z-r>s.z1)continue;const h=s.h?s.h(x,z,r):s.y1;if(h>y){y=h;s0=s}}return [y,s0]};
function heightMap(group,x0,x1,z0,z1,n,m,fill){
  const ray=new THREE.Raycaster(),H=[],o=new V3(),d=new V3(0,-1,0);group.updateWorldMatrix(true,true);for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){o.set(mix(x0,x1,i/n),6,mix(z0,z1,j/m));ray.set(o,d);const h=ray.intersectObject(group,true)[0];H.push(h?h.point.y:0)}
  /* nothing can drop into the gap between it and the wall behind */
  if(fill)for(let i=0;i<=n;i++){let j=0;while(j<=m&&H[j*(n+1)+i]<.3)j++;if(j<=m)for(let q=0;q<j;q++)H[q*(n+1)+i]=H[j*(n+1)+i]}
  const at=(x,z)=>{if(x<x0||x>x1||z<z0||z>z1)return 0;const u=(x-x0)/(x1-x0)*n,v=(z-z0)/(z1-z0)*m,i=Math.min(n-1,u|0),j=Math.min(m-1,v|0),a=u-i,b=v-j,g=(p,q)=>H[q*(n+1)+p];return mix(mix(g(i,j),g(i+1,j),a),mix(g(i,j+1),g(i+1,j+1),a),b)};
  return {at,h:(x,z,r)=>{const k=r*.55;return Math.max(at(x,z),at(x-k,z),at(x+k,z),at(x,z-k),at(x,z+k))}};
}

/* ---------- the character's body: walking, jumping, sitting, hopping ---------- */
const me={v:new V3(),air:false,coyote:0,buffer:0,held:false,goal:null,hop:null,seat:null,carry:null,speed:0,move:null,mt:0,idle:0,step:0,on:null,talk:0,fuel:0,flap:0,fs:0};
const poseNow=Body.rest();let pup={k:0,head:null,hL:null,hR:null,on:null,keep:0};
const blocked=()=>popitOpen||mode!=='play'&&mode!=='photo';
function blockAt(x,z,y){for(const s of solid){if(x+R*.9<s.x0||x-R*.9>s.x1||z+R*.8<s.z0||z-R*.8>s.z1)continue;const h=s.h?s.h(x,z,R*.9):s.y1;if(h>y+STEP&&s.y0<y+TALL)return s}return null}
function walkTo(x,z,then){if(me.seat)stand();endMove();const zz=cl(z,BACK+.45,FRONT),L=sideX(zz)-.55;me.goal={x:cl(x,-L,L),z:zz,then,t:0,stuck:0,hops:0,lx:player.position.x,lz:player.position.z}}
function hopTo(x,y,z,then){me.goal=null;me.seat=null;endMove();const a=player.position.clone(),b=new V3(x,y,z),d=a.distanceTo(b);me.hop={a,b,t:0,d:cl(.34+d*.09,.36,.62),up:.42+Math.max(0,y-a.y)*.35,then};snd.fxp('jump')}
function stand(){const s=me.seat;if(!s)return;me.seat=null;const p=player.position,a=s.yaw||0,x=p.x+Math.sin(a)*.95,z=cl(p.z+Math.cos(a)*.95,BACK+.5,FRONT);hopTo(cl(x,-sideX(z)+.6,sideX(z)-.6),ground(x,z,R)[0],z)}
const endMove=()=>{me.move=null;me.mt=0};
function doMove(k){if(me.seat&&!['wave','cheer','laugh','shiver','shrug'].includes(k)){stand();setTimeout(()=>doMove(k),560);return}if(me.carry&&!['wave','jump'].includes(k))letGo();me.goal=null;if(k==='jump'){me.buffer=.15;me.held=true;setTimeout(()=>{me.held=false},260);return}me.move=k;me.mt=0;if(k==='flip')snd.fxp('jump');if(k==='bow'||k==='wave')snd.fxp('pop');if(k==='cheer'||k==='dance')snd.fxp('chime');hint()}
function pressJump(){me.held=true;me.buffer=.13;if(me.seat)stand()}
function movePlayer(dt){
  const p=player.position,v=me.v;let ix=joyVec.x+(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),iz=joyVec.y+(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);if(blocked()||pup.on){ix=0;iz=0}
  me.coyote-=dt;me.buffer-=dt;me.flap=0;
  if(me.hop){const h=me.hop;h.t+=dt/h.d;const k=Math.min(1,h.t);p.lerpVectors(h.a,h.b,k);p.y=mix(h.a.y,h.b.y,k)+Math.sin(k*PI)*h.up;v.set((h.b.x-h.a.x)/h.d,Math.cos(k*PI)*4,(h.b.z-h.a.z)/h.d);me.air=true;grounded=false;moving=true;if(hyp(v.x,v.z)>.4)turn(Math.atan2(v.x,v.z),dt,12);if(k>=1){me.hop=null;v.set(0,0,0);me.air=false;grounded=true;squash(-3);snd.fxp('land',.6);if(h.then)h.then()}return}
  if(me.seat){v.set(0,0,0);moving=false;grounded=true;me.air=false;me.speed=0;turn(me.seat.yaw,dt,10);if(hyp(ix,iz)>.4)stand();return}
  let wx=0,wz=0;const mag=hyp(ix,iz);
  if(mag>.14){me.goal=null;if(me.move&&LONG.has(me.move)||me.move==='bow')endMove();if(steerBasis===null)steerBasis=camYaw;const s=Math.sin(steerBasis),c=Math.cos(steerBasis),n=Math.min(1,mag);wx=(ix*c+iz*s)/mag*n;wz=(-ix*s+iz*c)/mag*n}else steerBasis=null;
  if(me.goal){const g=me.goal,dx=g.x-p.x,dz=g.z-p.z,d=hyp(dx,dz);g.t+=dt;if(d<.10||g.t>9){me.goal=null;if(g.then&&d<.7)g.then()}else{const k=Math.min(1,d*2.6);wx=dx/d*k;wz=dz/d*k;if(hyp(p.x-g.lx,p.z-g.lz)<.35*dt){g.stuck+=dt;if(g.stuck>.12&&!me.air){me.buffer=.1;me.held=true;g.stuck=-.35;if(++g.hops>3){me.goal=null;me.held=false;if(g.then&&d<1.4)g.then()}}}else if(!me.air)me.held=false;g.lx=p.x;g.lz=p.z}}
  const top=3.0,ac=(me.air?9:20)*dt;v.x+=cl(wx*top-v.x,-ac,ac);v.z+=cl(wz*top-v.z,-ac,ac);if(!wx&&!wz&&!me.air){const f=Math.exp(-dt*12);v.x*=f;v.z*=f}
  if(me.buffer>0&&(!me.air||me.coyote>0)){v.y=6.9;me.air=true;me.buffer=0;me.coyote=0;me.fuel=1.5;squash(3);snd.fxp('jump');if(LONG.has(me.move))endMove()}
  if(me.air){v.y-=(v.y>0?(me.held?17:30):24)*dt;/* keep holding jump with a cape, balloons, a jetpack or a propeller on and he comes down slowly */if(me.held&&v.y<-.5&&me.fuel>0&&!me.goal&&floats()){me.fuel-=dt;me.flap=1;v.y=Math.max(v.y,-1.05);me.fs-=dt;if(me.fs<0){me.fs=.30;snd.fxp('whoosh',.22)}}}
  /* sideways, one axis at a time, stopping at anything too tall to step onto */
  const here=blockAt(p.x,p.z,p.y);let nx=p.x+v.x*dt,nz=p.z+v.z*dt;if(!here&&blockAt(nx,p.z,p.y)){nx=p.x;v.x=0}if(!here&&blockAt(nx,nz,p.y)){nz=p.z;v.z=0}
  nz=cl(nz,BACK+.36,FRONT);const L=sideX(nz)-.52;nx=cl(nx,-L,L);p.x=nx;p.z=nz;
  const [g,s]=ground(p.x,p.z,R*.62);let ny=p.y+(me.air?v.y*dt:0);
  if(me.air){if(ny<=g&&v.y<=0&&p.y>=g-STEP-.25){const hard=-v.y;ny=g;const soft=s&&s.soft;if(soft&&hard>2.5){v.y=Math.min(8.6,hard*(me.held?.98:.35+soft*.7));me.fuel=1.5;snd.fxp('boing');squash(4)}else{v.y=0;me.air=false;squash(-Math.min(5.5,hard*.62));if(hard>1.5)snd.fxp('land',cl(hard/9,.25,1))}}}
  else if(g<p.y-.06){if(p.y-g<STEP&&v.y<=0)ny=g;else{me.air=true;me.coyote=.10;me.fuel=1.5;v.y=0}}else ny=p.y+(g-p.y)*Math.min(1,dt*18);
  p.y=Math.max(0,ny);if(p.y+1.9>5.7&&v.y>0)v.y=0;me.on=me.air?null:s;
  me.speed=hyp(v.x,v.z);grounded=!me.air;moving=me.speed>.2||me.air;velY=v.y;
  if(me.speed>.25){heading=Math.atan2(v.x,v.z);turn(heading,dt,11);me.idle=0;walkPhase+=dt*(4.6+me.speed*2.6);if(!me.air){me.step+=dt*me.speed;if(me.step>.92){me.step=0;snd.fxp('step',.8)}}}else me.idle+=dt;
}
const floats=()=>{const w=S.wear;return w.neck==='cape'||w.hat==='prop'||w.back==='balloons'||w.back==='jet'};
const LONG=new Set(['sit','nap','flop','dance','march','laugh']);
let sqv=0,sqs=1;const squash=(k)=>{sqv+=k};
function turn(a,dt,k){let d=a-player.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));player.rotation.y+=d*Math.min(1,dt*k)}
/* pose for this frame, after moving */
function posePlayer(dt,t,ease){
  if(me.move){me.mt+=dt;const n=Body.LEN[me.move];if(n&&me.mt>n){if(poseNow.ry>PI)poseNow.ry-=PI*4;if(me.move==='spin'||me.move==='flip'){poseNow.ry=0;poseNow.rx=0}if(me.move==='flip')squash(-4);endMove()}}
  const T=Body.target({t,v:me.speed/3,walk:walkPhase,air:me.air,vy:me.v.y,move:me.move,mt:me.mt,mood:S.mood,ease,carry:me.carry&&!me.carry.pull,seat:me.seat?me.seat.seat:0,still:onMe(),music:!!S.tape&&!muted});
  if(me.flap){T.L=[.20+Math.sin(t*5)*.06,.1,0,.1];T.R=[.20-Math.sin(t*5)*.06,.1,0,.1];T.rate=14}
  Body.follow(poseNow,T,dt);sqv+=((T.sq-sqs)*430-sqv*17)*dt;sqs=cl(sqs+sqv*dt,.70,1.32);const p={...poseNow,sq:sqs};
  /* look toward whatever your finger is dragging */
  const g=held&&held.held;if(g&&!pup.on){const a=player.worldToLocal(g.clone());p.hy=mix(p.hy,cl(Math.atan2(a.x,Math.max(.3,a.z)),-.8,.8),.75);p.hx=mix(p.hx,cl(-(a.y-1.4)*.35,-.4,.35),.75)}
  const want=pup.on||pup.keep>0?1:0;pup.keep-=dt;pup.k+=(want-pup.k)*(1-Math.exp(-dt*(want?16:6)));if(!pup.on&&pup.k<.02){pup.head=pup.hL=pup.hR=null}
  Body.apply(P,p,pup.k>.02?pup:null);if(P.rail)P.rail.live(dt,t,{mood:S.mood,move:me.move,speed:me.speed,air:me.air});
}

/* ---------- toys ---------- */
const toys=[];let held=null,G=0;
function makeToys(){[['ball',-2.35,.35,.95],['cubeA',2.45,.3,-.9],['cubeB',3.35,.3,.25],['duck',.95,1.7,-3.6],['ring',-3.35,.3,-1.7],['bouncy',1.5,.6,1.55]].forEach(([k,x,y,z])=>{const d=TOYS[k],q=new Q();d[2](q);const m=q.mesh(x,y,z,0,TOY,scene),r=d[0]*TOY,sh=contact(r*2.8,r*2.8,.45);scene.add(sh);toys.push({k,r,e:d[1],m,p:m.position,v:new V3(),sh,held:null,q:0,home:[x,y,z]})});showToys()}
const showToys=()=>toys.forEach(t=>{t.m.visible=t.sh.visible=S.toys});
const SIDE=[1,-1].map(s=>({n:new V3(-.9412*s,0,.3380),p:new V3(3.55*s,0,-4.7)}));
function moveToys(dt){
  if(!S.toys)return;const a=new V3(),b=new V3(),q=new THREE.Quaternion(),g=18;G=0;
  for(const t of toys){const p=t.p,v=t.v;if(t.held==='hands')continue;if(t.held){a.copy(t.held).sub(p);v.copy(a).multiplyScalar(15);if(v.length()>17)v.setLength(17)}else{v.y-=g*dt;v.multiplyScalar(1-.30*dt)}
    p.addScaledVector(v,dt);let floorish=false,under=0;const hit=(n,soft)=>{const k=v.dot(n);if(k<0){v.addScaledVector(n,-k*(1+(-k>.8?Math.max(t.e,soft||0):0)));if(-k>1.8&&t.q<=0){snd.fxp(t.k==='duck'?'squeak':'bump',cl(-k/9,.12,1));t.q=.09}}if(n.y>.6)floorish=true};
    for(const s of SIDE){const d=a.copy(p).sub(s.p).dot(s.n)-t.r;if(d<0){p.addScaledVector(s.n,-d);hit(s.n)}}
    if(p.z<BACK+t.r){p.z=BACK+t.r;hit(b.set(0,0,1))}if(p.z>FRONT+.35-t.r){p.z=FRONT+.35-t.r;hit(b.set(0,0,-1))}if(p.y>5.6-t.r){p.y=5.6-t.r;hit(b.set(0,-1,0))}if(p.y<t.r){p.y=t.r;hit(b.set(0,1,0))}
    for(const s of solid){if(p.x+t.r<s.x0||p.x-t.r>s.x1||p.z+t.r<s.z0||p.z-t.r>s.z1)continue;
      if(s.at){const h=s.at(p.x,p.z);if(h>.05){const e=.10,n=b.set((s.at(p.x-e,p.z)-s.at(p.x+e,p.z))/(2*e),1,(s.at(p.x,p.z-e)-s.at(p.x,p.z+e))/(2*e)).normalize(),d=(p.y-h)*n.y-t.r;if(d<0&&d>-1.2){p.addScaledVector(n,Math.min(.25,-d));hit(n)}under=Math.max(under,h)}continue}
      const cx=cl(p.x,s.x0,s.x1),cy=cl(p.y,s.y0,s.y1),cz=cl(p.z,s.z0,s.z1);a.set(p.x-cx,p.y-cy,p.z-cz);let d=a.length();if(d<t.r){if(d<1e-4){const o=[[s.y1-p.y,0,1,0],[p.x-s.x0,-1,0,0],[s.x1-p.x,1,0,0],[s.z1-p.z,0,0,1],[p.z-s.z0,0,0,-1]].sort((m,n)=>m[0]-n[0])[0];a.set(o[1],o[2],o[3]);d=-o[0]}else a.multiplyScalar(1/d);p.addScaledVector(a,t.r-d);hit(a,s.soft&&a.y>.6?.6+s.soft*.5:0)}if(p.x>s.x0&&p.x<s.x1&&p.z>s.z0&&p.z<s.z1&&s.y1<=p.y)under=Math.max(under,s.y1)}
    /* the character nudges and kicks */
    if(mode!=='photo')for(const [h,r] of [[.30,.30],[.72,.32],[1.42,.45]]){a.set(p.x-player.position.x,p.y-player.position.y-h,p.z-player.position.z);const d=a.length(),m=r+t.r;if(d<m&&d>1e-4&&me.move!=='nap'&&me.move!=='flop'){a.multiplyScalar(1/d);p.addScaledVector(a,m-d);const k=b.copy(v).sub(me.v).dot(a);if(k<0){v.addScaledVector(a,-k*1.5);v.y+=Math.min(2.4,-k*.5);if(-k>2){squash(-1);snd.fxp('bump',.5)}}}}
    for(const o of toys)if(o!==t&&o.held!=='hands'){a.subVectors(p,o.p);const d=a.length(),m=t.r+o.r;if(d<m&&d>1e-4){a.multiplyScalar(1/d);p.addScaledVector(a,(m-d)*.5);if(!o.held)o.p.addScaledVector(a,-(m-d)*.5);const k=b.copy(v).sub(o.v).dot(a);if(k<0){v.addScaledVector(a,-k*.75);if(!o.held)o.v.addScaledVector(a,k*.75)}}}
    if(floorish){const f=Math.exp(-dt*(t.k==='ball'||t.k==='bouncy'?.9:4.5));v.x*=f;v.z*=f;if(Math.abs(v.y)<.45)v.y=Math.max(0,v.y)}t.q-=dt;
    const sp=hyp(v.x,v.z),ev=new THREE.Euler();if(t.k[0]==='c'&&floorish&&sp<.6){ev.setFromQuaternion(t.m.quaternion);const n=(x)=>Math.round(x/(PI/2))*PI/2;q.setFromEuler(new THREE.Euler(n(ev.x),ev.y,n(ev.z)));t.m.quaternion.slerp(q,Math.min(1,dt*12))}else if((t.k==='duck'||t.k==='ring')&&floorish&&sp<.9){ev.setFromQuaternion(t.m.quaternion,'YXZ');q.setFromEuler(new THREE.Euler(0,ev.y,0));t.m.quaternion.slerp(q,Math.min(1,dt*8))}else if(sp>.03){a.set(v.z,0,-v.x).normalize();q.setFromAxisAngle(a,sp*dt/t.r);t.m.quaternion.premultiply(q)}
    if(!isFinite(p.x+p.y+p.z)){p.set(...t.home);v.set(0,0,0)}p.z=cl(p.z,BACK+t.r,FRONT+.35-t.r);p.y=cl(p.y,t.r,5.6-t.r);const LX=sideX(p.z)-t.r*1.02;p.x=cl(p.x,-LX,LX);
    if(sp+Math.abs(v.y)>.12||t.held)G=1;t.sh.position.set(p.x,under+.024,p.z);t.sh.material.opacity=.42*cl(1-(p.y-under-t.r)/2.6,.08,1)}
}
/* a carried toy sits between the hands */
function carryToy(dt){const t=me.carry;if(!t)return;const a=P.bones.l_wrist_1.getWorldPosition(new V3()),b=P.bones.r_wrist_1.getWorldPosition(new V3()),f=new V3(0,0,1).applyQuaternion(player.quaternion);a.add(b).multiplyScalar(.5).addScaledVector(f,t.r*.92+.06);a.y+=.03;if(t.pull){t.pull=Math.max(0,t.pull-dt*4.5);t.p.lerp(a,1-t.pull)}else t.p.copy(a);t.v.copy(me.v);t.m.quaternion.slerp(player.quaternion,Math.min(1,dt*10));t.sh.position.set(t.p.x,ground(t.p.x,t.p.z,.1)[0]+.024,t.p.z);t.sh.material.opacity=.25;G=1}
function grab(t){if(me.carry)letGo();endMove();me.carry=t;t.held='hands';t.pull=1;t.v.set(0,0,0);snd.fxp('pop');hint()}
function letGo(){const t=me.carry;if(!t)return;me.carry=null;t.held=null;t.v.set(Math.sin(player.rotation.y)*1.2,1.2,Math.cos(player.rotation.y)*1.2).add(me.v);snd.fxp('unpop');hint()}
function throwAt(to){const t=me.carry;if(!t)return;me.carry=null;t.held=null;const d=new V3().subVectors(to,t.p),h=hyp(d.x,d.z),T=cl(h/9,.26,.75);t.v.set(d.x/T,d.y/T+9*T,d.z/T).clampLength(0,15);if(h>.3)heading=Math.atan2(d.x,d.z);player.rotation.y=heading;me.move=null;squash(1.5);poseNow.L[2]=poseNow.R[2]=-1.1;snd.fxp('whoosh',.8);hint()}
const nearToy=()=>{if(!S.toys)return null;let b=null,m=1.25;for(const t of toys){const d=hyp(t.p.x-player.position.x,t.p.z-player.position.z)+Math.abs(t.p.y-player.position.y-.6)*.5;if(d<m){m=d;b=t}}return b};

/* ---------- objects you put down ---------- */
const things=[];const def=(id)=>ITEMS.find(i=>i[0]===id);
function buildThing(d){const e=def(d.id);if(!e)return null;const g=new THREE.Group(),m=e[2]().mesh(0,0,0,0,1,g),o=e[3]||{};if(o.lean)m.rotation.x=o.lean;const b=new THREE.Box3().setFromObject(m),w=Math.max(b.max.x-b.min.x,b.max.z-b.min.z),sh=contact(Math.min(1.1,w*1.5),Math.min(1.1,w*1.5),.5);sh.position.y=.012;g.add(sh);const t={d,g,m,o,w,h:b.max.y,wob:0,fall:0};m.traverse(q=>{q.userData.thing=t});scene.add(g);things.push(t);putThing(t);return t}
function putThing(t){const d=t.d;t.g.position.set(d.x,d.y,d.z);t.g.rotation.y=d.r||0;t.g.scale.setScalar(THING*(d.s||1))}
function setSolid(){solid=base.concat(things.filter(t=>t.o.top&&!t.drag).map(t=>{const s=THING*(t.d.s||1),w=t.o.w*s;return{x0:t.d.x-w,x1:t.d.x+w,z0:t.d.z-w,z1:t.d.z+w,y0:t.d.y,y1:t.d.y+t.o.top*s,soft:t.o.soft||0,thing:t}}))}
function removeThing(t){const i=S.things.indexOf(t.d);if(i>=0)S.things.splice(i,1);things.splice(things.indexOf(t),1);scene.remove(t.g);t.m.traverse(q=>q.geometry&&q.geometry.dispose());setSolid();stuck.filter(m=>m.userData.host===t.d.k).forEach(m=>peel(m,true));save()}
/* slide a thing along the floor and onto the tops of other things */
function dragThing(t){const r=ray.ray,skip=new Set([t]);let best=null;const tops=[...solid].filter(s=>!skip.has(s.thing));const hits=ray.intersectObjects([floor,rug,...(props.controller?[props.controller]:[]),...things.filter(q=>q!==t&&q.o.top).map(q=>q.m)],true);let x,z,y=0;if(hits.length){best=hits[0].point;x=best.x;z=best.z;y=best.y}else{const w=ray.intersectObjects(surfaces,false)[0];if(!w)return;x=w.point.x;z=w.point.z+.3;y=0}
  const w=Math.min(.55,t.w*THING*(t.d.s||1)*.45);z=cl(z,BACK+w,FRONT+.4-w);const L=sideX(z)-w-.1;x=cl(x,-L,L);let g=0;for(const s of tops)if(x>s.x0&&x<s.x1&&z>s.z0&&z<s.z1){const h=s.h?s.h(x,z,.15):s.y1;if(h<=y+.45)g=Math.max(g,h)}t.d.x=+x.toFixed(3);t.d.z=+z.toFixed(3);t.d.y=+g.toFixed(3);putThing(t)}
let kid=0;function addThing(id){if(S.things.length>=MAX_THINGS){toast('The pod is full. Put something away first.');return}/* beside him, on whichever side has room and nothing in the way */
  const p=player.position,z=cl(p.z+.25,BACK+1.7,FRONT-.3),L=sideX(z)-.8,free=(x)=>Math.abs(x)<=L&&!things.some(t=>hyp(t.d.x-x,t.d.z-z)<.9);let x=[1.35,-1.35,2.3,-2.3,3.2,-3.2].map(q=>p.x+q).find(free);if(x===undefined)x=cl(p.x+1.35,-L,L);const d={id,k:'t'+Date.now().toString(36)+(kid++),x,y:ground(x,z,.2)[0],z,r:0,s:1};S.things.push(d);const t=buildThing(d);t.fall=.5;setSolid();save();did('Put away',()=>things.includes(t)&&removeThing(t));edit({thing:t,fresh:true});snd.fxp('pop')}
function useThing(t){t.wob=1;const k=t.d.id,s=THING*(t.d.s||1);snd.fxp('tick');
  if(t.o.top){const go=()=>hopTo(t.d.x,t.d.y+t.o.top*s,t.d.z,()=>{if(k==='crate'||k==='tyre'){if(k==='crate')sit(camYaw,2)}else sit(k==='chair'?(t.d.r||0):camYaw,2)});near(t.d.x,t.d.z,1.9,go);return}
  if(k==='radio'){nextTape();return}if(k==='guitar'){[0,4,7,12].forEach((n,i)=>setTimeout(()=>snd.fxp('pop'),i*90));doMove('dance');return}if(k==='disco'){doMove('dance');return}if(k==='whale'){snd.fxp('squeak');return}near(t.d.x,t.d.z,1.2,()=>{})}
const near=(x,z,r,f)=>{const p=player.position,d=hyp(x-p.x,z-p.z);if(d<r){f();return}walkTo(x-(x-p.x)/d*r*.8,z-(z-p.z)/d*r*.8,f)};
const sit=(yaw,seat)=>{endMove();me.seat={yaw,seat};heading=yaw;hint()};

/* ---------- stickers and decorations ---------- */
const stuck=[];let texCache={};
function stickTex(d){const k=d.kind+'|'+(d.color||'');if(texCache[k])return texCache[k];let t;if(d.kind[0]==='+'){t=new THREE.CanvasTexture(stickerCanvas(d.kind.slice(1)));t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4}else t=stickerTexture(d.kind,d.color);return texCache[k]=t}
const stickMats={};const stickMat=(d,lie)=>{const k=d.kind+'|'+(d.color||'')+(lie?'|lie':'');if(stickMats[k])return stickMats[k];const m=stickMats[k]=new THREE.MeshStandardMaterial({map:stickTex(d),transparent:true,roughness:.5,envMapIntensity:.45,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,alphaTest:.08,side:THREE.DoubleSide});if(lie)m.defines.GLOW_MAP='';return m};
/* where things can stick: the pod itself, an object, or him (his skin, or one thing he is wearing) */
const shows=(d)=>d.on==='skin'||S.wear[d.on]===d.item;
function hostOf(d){if(d.host){const t=things.find(q=>q.d.k===d.host);return t&&t.g}return scene}
const basis=(n)=>{const up=Math.abs(n.y)>.92?new V3(0,0,n.y>0?-1:1):new V3(0,1,0),x=new V3().crossVectors(up,n).normalize(),y=new V3().crossVectors(n,x);return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,n))};
const meshesOf=(g,L=[])=>{g.traverse(o=>{if(o.isMesh&&!o.userData.stuck&&!(o.material&&o.material.transparent))L.push(o)});return L};
/* only the triangles close to a sticker matter, so pick those out once instead of testing the whole shape for every point */
function balls(g){if(g._balls)return g._balls;const p=g.attributes.position,ix=g.index,n=(ix?ix.count:p.count)/3|0,o=new Float32Array(n*4);for(let i=0;i<n;i++){const a=ix?ix.getX(i*3):i*3,b=ix?ix.getX(i*3+1):i*3+1,c=ix?ix.getX(i*3+2):i*3+2,x=(p.getX(a)+p.getX(b)+p.getX(c))/3,y=(p.getY(a)+p.getY(b)+p.getY(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;let r=0;for(const q of [a,b,c])r=Math.max(r,hyp(p.getX(q)-x,p.getY(q)-y,p.getZ(q)-z));o[i*4]=x;o[i*4+1]=y;o[i*4+2]=z;o[i*4+3]=r}return g._balls=o}
function nearby(targets,c,R){const out=[],l=new V3(),v=[new V3(),new V3(),new V3()],I=new THREE.Matrix4();for(const t of targets){const g=t.geometry;if(!g||!g.attributes.position||!t.visible)continue;I.copy(t.matrixWorld).invert();l.copy(c).applyMatrix4(I);const r=R*I.getMaxScaleOnAxis(),b=balls(g),p=g.attributes.position,ix=g.index,both=!t.material||t.material.side===THREE.DoubleSide?1:0;for(let i=0;i<b.length/4;i++){const x=b[i*4]-l.x,y=b[i*4+1]-l.y,z=b[i*4+2]-l.z,q=r+b[i*4+3];if(x*x+y*y+z*z>q*q)continue;for(let e=0;e<3;e++)v[e].fromBufferAttribute(p,ix?ix.getX(i*3+e):i*3+e).applyMatrix4(t.matrixWorld);out.push(v[0].x,v[0].y,v[0].z,v[1].x-v[0].x,v[1].y-v[0].y,v[1].z-v[0].z,v[2].x-v[0].x,v[2].y-v[0].y,v[2].z-v[0].z,both)}}return new Float64Array(out)}
/* how far along a line the first of those triangles is */
function castNear(T,o,d,far){let best=far;for(let i=0;i<T.length;i+=10){const ax=T[i+3],ay=T[i+4],az=T[i+5],bx=T[i+6],by=T[i+7],bz=T[i+8],px=d.y*bz-d.z*by,py=d.z*bx-d.x*bz,pz=d.x*by-d.y*bx,det=ax*px+ay*py+az*pz;if(T[i+9]?Math.abs(det)<1e-12:det<1e-12)continue;const k=1/det,sx=o.x-T[i],sy=o.y-T[i+1],sz=o.z-T[i+2],u=(sx*px+sy*py+sz*pz)*k;if(u<0||u>1)continue;const qx=sy*az-sz*ay,qy=sz*ax-sx*az,qz=sx*ay-sy*ax,w=(d.x*qx+d.y*qy+d.z*qz)*k;if(w<0||u+w>1)continue;const t=(bx*qx+by*qy+bz*qz)*k;if(t>=0&&t<best)best=t}return best<far?best:-1}
/* wrap a flat sticker over a round surface by casting a small grid of points onto it */
function wrap(geo,m,targets,host){const a=geo.attributes.position,M=new THREE.Matrix4().compose(m.position,m.quaternion,m.scale),I=M.clone().invert(),W=host.matrixWorld,Wi=W.clone().invert(),n=new V3(0,0,1).applyQuaternion(m.quaternion).transformDirection(W),v=new V3(),o=new V3(),dir=n.clone().negate(),lost=new Set(),half=.5*m.scale.x*W.getMaxScaleOnAxis(),k=half+.05,far=k*2.4,T=nearby(targets,o.copy(m.position).applyMatrix4(W).addScaledVector(n,-.2*k),hyp(half*1.4143,1.2*k));for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(M).applyMatrix4(W);o.copy(v).addScaledVector(n,k);const h=castNear(T,o,dir,far);if(h<0){lost.add(i);continue}v.copy(o).addScaledVector(dir,h).addScaledVector(n,.007).applyMatrix4(Wi).applyMatrix4(I);a.setXYZ(i,v.x,v.y,v.z)}
  if(lost.size){const ix=geo.index.array,out=[];for(let i=0;i<ix.length;i+=3)if(!lost.has(ix[i])&&!lost.has(ix[i+1])&&!lost.has(ix[i+2]))out.push(ix[i],ix[i+1],ix[i+2]);if(out.length)geo.setIndex(out)}geo.computeVertexNormals()}
/* a solid decoration, with the parts of it that move */
function solidDeco(d){const e=DECOS.find(q=>q[0]===d.deco);if(!e)return null;const o=e[3]||{},q=new Q();e[2](q);const m=q.mesh(),part=(f,z)=>{const k=new Q();f(k);return k.mesh(0,0,z||0,0,1,m)};m.userData.anim={spin:o.spin&&part(o.spin,o.z),wob:o.wob&&part(o.wob,o.z),hang:o.part&&part(o.part,o.z),dir:o.hang,eye:o.eye&&part(o.eye,.066),a:new V3(),av:new V3(),lp:new V3(),s:Math.random()*9};m.traverse(k=>{k.userData.stuck=m});return m}
/* something on him */
const putOn=(m)=>{const d=m.userData.def;if(d.deco){const h=Decal.carrier(P,d);if(!h)return false;h.add(m);const n=new V3(...d.n).normalize();m.quaternion.copy(basis(n));m.rotateZ(d.rot||0);m.scale.setScalar(d.scale||1);m.position.set(...d.at);return true}for(const b of m.userData.bits||[]){b.parent&&b.parent.remove(b);b.geometry.dispose()}const g=Decal.sticker(P,d,stickMat(d),(d.scale||1)*.62,m.userData.layer);m.userData.bits=g.userData.bits;m.userData.bits.forEach(b=>{b.userData.stuck=m});return m.userData.bits.length>0};
function buildOn(d){if(!P.skin||!shows(d))return null;const m=d.deco?solidDeco(d):new THREE.Group();if(!m)return null;m.userData.def=d;m.userData.stuck=m;m.userData.layer=stuck.length%90;if(!putOn(m)&&d.deco)return null;stuck.push(m);return m}
function buildStuck(d,rough){
  if(d.on)return buildOn(d);const host=hostOf(d);if(!host)return null;const n=new V3(...d.n).normalize();let m;
  if(d.deco){m=solidDeco(d);if(!m)return null}
  else{m=new THREE.Mesh(new THREE.PlaneGeometry(1,1,1,1),stickMat(d));m.userData.rough=rough;m.receiveShadow=true;m.renderOrder=2;m.userData.stuck=m}
  m.userData.def=d;m.userData.host=d.host;layout(m,host,n);stuck.push(m);return m;
}
function layout(m,host,n){const d=m.userData.def;if(d.on){putOn(m);return}n=n||new V3(...d.n).normalize();if(m.parent!==host)host.add(m);const hs=host===scene?1:host.getWorldScale(new V3()).x||1;m.quaternion.copy(basis(n));m.rotateZ(d.rot||0);const size=(d.scale||1)*(d.deco?1:.62)/hs;m.scale.setScalar(size);m.position.set(...d.at).addScaledVector(n,(d.deco?0:.006+(stuck.length%8)*.0011)/hs);
  if(!d.deco&&(d.host||d.curve)){host.updateWorldMatrix(true,false);const g=m.geometry,k=m===ghost||m.userData.rough?5:9;g.copy(new THREE.PlaneGeometry(1,1,k,k));m.updateMatrix();const T=d.host?meshesOf(things.find(q=>q.d.k===d.host).m):meshesOf(props.controller);wrap(g,m,T,host)}m.updateMatrixWorld(true);if(!d.deco){const q=d.host||d.curve?null:Glow.under(m.position,n);if(q)Glow.lay(m.geometry,m,q);m.material=stickMat(d,!!q)}}
/* take the shape of something stuck on out of the scene */
const strip=(m)=>{for(const b of m.userData.bits||[]){b.parent&&b.parent.remove(b);b.geometry.dispose()}m.parent&&m.parent.remove(m);if(m.userData.anim)m.traverse(q=>q.geometry&&q.geometry.dispose());else if(m.geometry)m.geometry.dispose()};
function peel(m,quiet){const d=m.userData.def,i=S.stickers.indexOf(d);if(i>=0)S.stickers.splice(i,1);stuck.splice(stuck.indexOf(m),1);strip(m);if(!quiet){save();snd.fxp('peel')}return d}
/* rebuild everything stuck on; also brings stickers from older saves up to date */
function rebuildStuck(){for(const m of stuck)strip(m);stuck.length=0;
  for(const d of S.stickers){if(!d.at){const q=new THREE.Quaternion(...(d.q||[0,0,0,1])),n=new V3(0,0,1).applyQuaternion(q);if(d.onPlayer){if(!P.parts)continue;const o=new V3(...d.p),ax=new V3(0,o.y,0),dir=o.clone().sub(ax);if(dir.lengthSq()<1e-4)dir.copy(n);dir.normalize();const h=castBind(o.clone().addScaledVector(dir,.8),dir.clone().negate());d.on='skin';if(h){d.at=h.at;d.n=h.n}else{d.at=[0,.8,.16];d.n=[0,0,1]}}else{d.at=[d.p[0]-n.x*.03,d.p[1]-n.y*.03,d.p[2]-n.z*.03];d.n=[n.x,n.y,n.z]}}
    /* stickers from before he had clothes sit on his skin */if(d.part){d.on='skin';delete d.part}buildStuck(d)}}
/* his clothes changed: put his stickers back on whatever he is wearing now. which: the slots that changed */
function redress(which){const has=(d)=>d.on&&(!which||which.has(d.on));if(!S.stickers.some(has)&&!stuck.some(m=>has(m.userData.def)))return;for(const m of stuck.slice())if(has(m.userData.def)){strip(m);stuck.splice(stuck.indexOf(m),1)}player.updateMatrixWorld(true);for(const d of S.stickers)if(has(d))buildStuck(d)}
/* cast in the character's resting shape, used for old stickers */
function castBind(o,dir){let b=null;const r=new THREE.Raycaster(o,dir);for(const k in P.parts){const m=P.parts[k],s=new THREE.Mesh(m.geometry,m.material),h=r.intersectObject(s,false)[0];if(h&&(!b||h.distance<b.distance))b={distance:h.distance,part:k,at:h.point.toArray()}}if(b)b.n=dir.clone().negate().toArray();return b}

/* split the resting body into rigid parts that ride on the bones: exact taps, and stickers that move with him */
const PART={head_1:'head',jaw_1:'head',tongue:'head',neck_1:'body',l_eye_1:'head',r_eye_1:'head',spine:'body',sternum:'body',cog:'body',root:'body',f_zipper:'body',l_shoulder:'body',r_shoulder:'body',l_arm:'lArm',r_arm:'rArm',l_elbow:'lHand',r_elbow:'rHand',l_wrist:'lHand',r_wrist:'rHand',l_leg:'lThigh',r_leg:'rThigh',l_knee:'lShin',r_knee:'rShin',l_thumb:'lHand',l_index:'lHand',l_middle:'lHand',l_ring:'lHand',l_pinkie:'lHand',l_weapon:'lHand',r_thumb:'rHand',r_index:'rHand',r_middle:'rHand',r_ring:'rHand',r_pinkie:'rHand',r_weapon:'rHand',l_ankle:'lShin',r_ankle:'rShin',l_ball:'lShin',r_ball:'rShin'},RIDE={head:'head_1',body:'sternum',lArm:'l_arm_1',rArm:'r_arm_1',lHand:'l_elbow_1',rHand:'r_elbow_1',lThigh:'l_leg_1',rThigh:'r_leg_1',lShin:'l_knee_1',rShin:'r_knee_1'};
/* the bone that really moves a spot, whichever small bone it was hung on */
const OWNER=(n)=>{const s=n[0]+'_';if(/^(root|cog|spine00)/.test(n)||/weapon_1_trail/.test(n))return'spine00';if(n==='spine01')return n;if(/^neck/.test(n))return'neck_1';if(/^(head|jaw|tongue)/.test(n)||/_eye_/.test(n))return'head_1';if(/_arm_/.test(n))return s+'arm_1';if(/_(elbow|wrist|thumb|index|middle|ring|pinkie|weapon)_/.test(n))return s+'elbow_1';if(/_leg_/.test(n))return s+'leg_1';if(/_knee_/.test(n))return s+'knee_1';if(/_(ankle|ball)_/.test(n))return s+'ankle_1';return'sternum'};
/* his skin as plain numbers, for clothes and stickers: where each point rests, which way it faces, which part it is on and how far along */
function skinOf(g,pos,part,si,sw,B){const N=part.length,nor=new Float32Array(N*3),zone=new Uint8Array(N),val=new Float32Array(N),ix=Array.from(g.index.array),seen=new Map(),key=new Int32Array(N),a=new V3(),b=new V3(),c=new V3();
  for(let i=0;i<N;i++){const k=Math.round(pos[i*3]*2e3)+','+Math.round(pos[i*3+1]*2e3)+','+Math.round(pos[i*3+2]*2e3);if(!seen.has(k))seen.set(k,i);key[i]=seen.get(k);const x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2],q=part[i];zone[i]=q==='head'?3:q==='body'?0:/Arm|Hand/.test(q)?1:2;val[i]=zone[i]===1?(Math.abs(x)-.164)*.969-(y-.865)*.245-(z+.062)*.036:y}
  for(let i=0;i<ix.length;i+=3){const [p,q,r]=[ix[i],ix[i+1],ix[i+2]];a.fromArray(pos,p*3);b.fromArray(pos,q*3).sub(a);c.fromArray(pos,r*3).sub(a);b.cross(c);for(const k of [p,q,r]){const o=key[k]*3;nor[o]+=b.x;nor[o+1]+=b.y;nor[o+2]+=b.z}}for(let i=0;i<N;i++){const o=key[i]*3,l=1/(Math.hypot(nor[o],nor[o+1],nor[o+2])||1);if(key[i]===i){nor[o]*=l;nor[o+1]*=l;nor[o+2]*=l}else for(let e=0;e<3;e++)nor[i*3+e]=nor[o+e]}
  const own=B.map(q=>Form.IX[OWNER(q.name)]),S4=new Uint16Array(N*4),W4=new Float32Array(N*4);for(let i=0;i<N;i++){const m=new Map();for(let e=0;e<4;e++){const w=sw.getComponent(i,e);if(w>0)m.set(own[si.getComponent(i,e)],(m.get(own[si.getComponent(i,e)])||0)+w)}let t=0;[...m].sort((p,q)=>q[1]-p[1]).slice(0,4).forEach(([k,w],e)=>{S4[i*4+e]=k;W4[i*4+e]=w;t+=w});for(let e=0;e<4;e++)W4[i*4+e]/=t||1}
  const K={geo:g,index:ix,pos,nor,zone,val,bits:bitsOf(pos,ix,zone,val,key)};Decal.prepare(P,K,{si:S4,sw:W4});return K}
/* his stitches and zip pull are separate little shapes: each one is listed with its middle, so clothes can cover a whole one or none of it */
function bitsOf(pos,ix,zone,val,key){const N=zone.length,up=Int32Array.from(key),f=(a)=>{while(up[a]!==a){up[a]=up[up[a]];a=up[a]}return a};for(let i=0;i<ix.length;i+=3){const a=f(ix[i]);up[f(ix[i+1])]=a;up[f(ix[i+2])]=a}
  const G=new Map();for(let i=0;i<N;i++){const k=f(i);if(!G.has(k))G.set(k,[]);G.get(k).push(i)}const out=[];for(const v of G.values()){if(v.length>300)continue;const c=[0,0,0];let t=0,z=[0,0,0,0];for(const i of v){c[0]+=pos[i*3];c[1]+=pos[i*3+1];c[2]+=pos[i*3+2];t+=val[i];z[zone[i]]++}const n=v.length,q=c.map(a=>a/n),m=z.indexOf(Math.max(...z));let s=0;if(m!==1)t=q[1]*n;else for(const i of v)if(zone[i]===1){s++}if(s){t=0;for(const i of v)if(zone[i]===1)t+=val[i];t=t/s*n}out.push({v,c:q,val:t/n,zone:m,zip:m===0&&Math.abs(q[0])<.03&&q[2]>0&&q[1]>.6,long:n>100})}return out}
function rig(model,P){
  const sm=model.getObjectByName('SackboyMesh');Glow.faceOut(model);P.root.updateWorldMatrix(true,false);P.root.updateMatrixWorld(true);const inv=P.root.matrixWorld.clone().invert();P.bindInv={};['spine00','spine01','sternum','sternum01','sternum03','l_leg_1','r_leg_1'].forEach(n=>{if(!P.bones[n])P.bones[n]=model.getObjectByName(n)});for(const n in P.bones)if(P.bones[n])P.bindInv[n]=inv.clone().multiply(P.bones[n].matrixWorld).invert();
  P.parts={};if(!sm||!sm.isSkinnedMesh)return;const g=sm.geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,B=sm.skeleton.bones,N=g.attributes.position.count,pos=new Float32Array(N*3),part=new Array(N),v=new V3();sm.skeleton.update();
  for(let i=0;i<N;i++){let m=-1,k=0;for(let c=0;c<4;c++){const w=sw.getComponent(i,c);if(w>m){m=w;k=si.getComponent(i,c)}}const n=B[k].name;part[i]=PART[n]||PART[n.replace(/_1.*$/,'')]||PART[n.replace(/\d+.*$/,'')]||'body';sm.getVertexPosition(i,v);v.applyMatrix4(sm.matrixWorld).applyMatrix4(inv);pos[i*3]=v.x;pos[i*3+1]=v.y;pos[i*3+2]=v.z}
  P.skin=skinOf(g,pos,part,si,sw,B);
  const by={},ix=P.skin.index;for(let i=0;i<ix.length;i+=3){const k=part[ix[i]];(by[k]=by[k]||[]).push(ix[i],ix[i+1],ix[i+2])}const A=new THREE.BufferAttribute(pos,3),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  for(const k in by){const used=new Map(),p2=[],i2=by[k].map(i=>{if(!used.has(i)){used.set(i,p2.length/3);p2.push(A.getX(i),A.getY(i),A.getZ(i))}return used.get(i)}),q=new THREE.BufferGeometry();q.setAttribute('position',new THREE.Float32BufferAttribute(p2,3));q.setIndex(i2);q.computeVertexNormals();const m=new THREE.Mesh(q,mat);m.visible=true;m.material=mat;m.layers.set(1);m.userData.part=k;m.name='part-'+k;P.bindInv[RIDE[k]].decompose(m.position,m.quaternion,m.scale);P.bones[RIDE[k]].add(m);P.parts[k]=m}
}
/* free what a rebuilt hat, scarf or eye was using */
function trash(o){o.traverse(m=>{if(!m.geometry)return;m.geometry.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(q=>{['map','normalMap','roughnessMap'].forEach(k=>q[k]&&q[k].dispose());q.dispose()})})}
/* where a bone sits in the resting body */
const at=(n)=>P.bindInv&&P.bindInv[n]?new V3().setFromMatrixPosition(P.bindInv[n].clone().invert()):new V3((n[0]==='l'?1:-1)*.23,/wrist/.test(n)?.48:.04,0);
/* a sleepy or loving mood borrows eyes you can already pick */
const face=(S)=>({eyes:me.move==='nap'||S.mood==='sleepy'?'sleepy':S.mood==='love'?'heart':S.eyes});
let faceWas=null;
/* a holder that rides on one bone but is laid out in resting-body coordinates, for hats, scarves and shoes */
let holders=[];function dropHolders(){holders.forEach(g=>{trash(g);g.parent&&g.parent.remove(g)});holders=[];faceWas=face(S).eyes}
function holder(bone,fallback){const b=P.bones&&P.bones[bone],m=P.bindInv&&P.bindInv[bone];if(!b||!m)return fallback;const g=new THREE.Group();m.decompose(g.position,g.quaternion,g.scale);b.add(g);holders.push(g);return g}

/* ---------- undo ---------- */
const past=[];const did=(name,undo)=>{past.push({name,undo});if(past.length>60)past.shift();syncTray()};
function undo(){const u=past.pop();if(!u){toast('Nothing to undo');return}u.undo();save();snd.fxp('unpop');syncTray()}

/* ---------- pointing and touching ---------- */
const tabs={pod:'things',stickers:'stickers'};let mode='play',tool=null,sel=null,ghost=null,last=null;const pts=new Map();let pinch=null;
const aimRay=(x,y)=>{ray.setFromCamera(new THREE.Vector2(x/innerWidth*2-1,-(y/innerHeight)*2+1),camera);ray.layers.enable(1);return ray};
const partList=()=>P.parts?Object.values(P.parts).filter(m=>m.visible&&m.geometry.attributes.position&&m.geometry.attributes.position.count):[];
const nearRay=(pad)=>{if(!S.toys)return null;let b=null,bd=1e9;const c=new V3();for(const t of toys){ray.ray.closestPointToPoint(t.p,c);if(c.distanceTo(t.p)<t.r+pad){const d=c.distanceTo(ray.ray.origin);if(d<bd){bd=d;b=t}}}return b&&{t:b,d:bd}};
/* the first thing under the finger that a sticker can go on */
function spot(){
  const list=[...surfaces,...(props.controller?meshesOf(props.controller):[]),...things.flatMap(t=>meshesOf(t.m))];const h=ray.intersectObjects(list,false)[0],b=P.skin?Decal.pick(P,ray.ray):null;if(b&&(!h||b.distance<h.distance))return{on:b.on,item:b.on==='skin'?undefined:S.wear[b.on],at:b.at.toArray(),n:b.n.toArray(),point:b.point};if(!h)return null;const o=h.object,n=h.face?h.face.normal.clone():new V3(0,0,1);
  n.transformDirection(o.matrixWorld);if(o===floor||o===rug)n.set(0,1,0);if(n.dot(ray.ray.direction)>0)n.negate();
  if(o.userData.thing){const t=o.userData.thing,w=t.g.matrixWorld.clone().invert();return{host:t.d.k,at:h.point.clone().applyMatrix4(w).toArray(),n:n.clone().transformDirection(w).toArray(),point:h.point}}
  const at=h.point.clone();return{curve:surfaces.includes(o)?0:1,at:at.toArray(),n:n.toArray(),point:h.point}
}
const round=(a,k)=>a.map(v=>+v.toFixed(k));
function placeAt(sp){const d={at:round(sp.at,4),n:round(sp.n,4),scale:tool.size,rot:tool.turn};if(sp.on){d.on=sp.on;if(sp.item)d.item=sp.item}if(sp.host)d.host=sp.host;if(sp.curve)d.curve=1;if(tool.deco)d.deco=tool.deco;else{d.kind=tool.kind;d.color=tool.color}return d}
const seen=(m,v)=>{m.visible=v;for(const b of m.userData.bits||[])b.visible=v};
function showGhost(sp){if(!sp){if(ghost)seen(ghost,false);return}const d=placeAt(sp),key=(tool.deco||tool.kind)+(tool.color||'')+'|'+(d.on||d.host||(d.curve?'c':'w'));if(ghost&&ghost.userData.key!==key){dropGhost()}if(!ghost){ghost=buildStuck(d,true);if(!ghost)return;stuck.splice(stuck.indexOf(ghost),1);ghost.userData.key=key}else{ghost.userData.def=d;layout(ghost,d.on?null:hostOf(d))}seen(ghost,true)}
function dropGhost(){if(!ghost)return;strip(ghost);ghost=null}
function stick(sp){if(!sp)return;if(S.stickers.length>=MAX_STUCK){toast('That is as many as the pod can hold. Peel one off first.');return}const d=placeAt(sp);dropGhost();S.stickers.push(d);const m=buildStuck(d);if(!m){S.stickers.pop();return}m.userData.pop=0;last=m;did('Peel',()=>stuck.includes(m)&&peel(m,true));save();snd.fxp('stick');if(d.on)squash(-1.6);syncTray();if(tool.once){const t=tool;tool=null;edit({stuck:m});void t}}
const stuckHit=()=>{const L=stuck.flatMap(m=>m.userData.bits||[m]);L.forEach(m=>{if(m.isSkinnedMesh)m.computeBoundingSphere()});const h=ray.intersectObjects(L,true)[0];return h?{m:h.object.userData.stuck,d:h.distance}:null};

function down(e){
  wake();const p={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),k:null,o:null,touch:e.pointerType!=='mouse'};pts.set(p.id,p);try{renderer.domElement.setPointerCapture(p.id)}catch(err){/* already gone */}
  if(pts.size===2){const [a,b]=[...pts.values()];if(a.k==='toy')drop();if(a.k==='aim')showGhost(null);endPup();a.k=b.k='pinch';pinch={d:hyp(a.x-b.x,a.y-b.y),z:zoom,x:(a.x+b.x)/2,y:(a.y+b.y)/2};return}if(pts.size>2)return;
  aimRay(p.x,p.y);
  if(mode==='stick'){if(tool&&tool.me&&!Decal.pick(P,ray.ray)){p.k='turn';return}if(tool&&!tool.peel){p.k='aim';p.up=0;showGhost(spot())}return}
  if(mode==='edit'){const o=sel;if(o.thing){const h=ray.intersectObject(o.thing.m,true)[0],c=screenOf(o.thing.g.position);if(h||hyp(c.x-p.x,c.y-p.y)<54){p.k='thing';p.o=o.thing}}else if(o.stuck){const h=stuckHit();if(h&&h.m===o.stuck){p.k='restick'}}return}
  if(popitOpen){p.k='turn';return}
  const t=nearRay(p.touch?.14:.05),b=ray.intersectObjects(partList(),false)[0],w=ray.intersectObjects([...(props.controller?[props.controller]:[]),...things.map(q=>q.m)],true)[0];
  if(t&&!(b&&b.distance<t.d-.1)&&!(w&&w.distance<t.d-t.t.r)&&t.t.held!=='hands'){p.k='toy';p.o=t.t;return}
  if(b&&!(w&&w.distance<b.distance)){p.k='boy';p.o=b.object.userData.part;p.at=b.point.clone();return}
  if(mode==='play'){const th=w&&w.object.userData.thing,sh=stuckHit();if(th||sh){p.hold=setTimeout(()=>{if(pts.get(p.id)!==p||p.go)return;p.k='held';snd.fxp('pop');if(navigator.vibrate)try{navigator.vibrate(12)}catch(err){/* not allowed */}if(sh&&!(w&&w.distance<sh.d-.05))edit({stuck:sh.m});else edit({thing:th})},460)}}
}
function moveP(e){
  const p=pts.get(e.pointerId);if(!p){if(mode==='stick'&&tool&&!tool.peel&&e.pointerType==='mouse'){aimRay(e.clientX,e.clientY);const n=performance.now();if(n-(tool.lt||0)>45){tool.lt=n;showGhost(spot())}}return}
  const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
  if(p.k==='pinch'){if(!pinch||pts.size<2)return;const [a,b]=[...pts.values()],d=hyp(a.x-b.x,a.y-b.y),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;zoom=cl(pinch.z*pinch.d/Math.max(24,d),.45,1.45);orbit(mx-pinch.x,my-pinch.y);pinch.x=mx;pinch.y=my;return}
  if(!p.go&&hyp(p.x-p.x0,p.y-p.y0)>8){p.go=true;clearTimeout(p.hold);if(p.k==='toy'){if(me.carry===p.o)me.carry=null;p.o.held=p.o.p.clone();held=p.o;const n=camera.getWorldDirection(new V3());n.y*=.25;n.normalize();p.plane=new THREE.Plane().setFromNormalAndCoplanarPoint(n,p.o.p);hint()}if(p.k==='boy')startPup(p)}
  if(!p.go)return;
  if(p.k==='toy'&&held===p.o){aimRay(p.x,p.y);const h=ray.ray.intersectPlane(p.plane,new V3());if(h){const r=p.o.r;h.y=cl(h.y,r,5.3);h.z=cl(h.z,BACK+r,FRONT);const L=sideX(h.z)-r;h.x=cl(h.x,-L,L);p.o.held.copy(h)}}
  else if(p.k==='aim'){if(p.touch)p.up=Math.min(58,p.up+hyp(dx,dy)*.55);const n=performance.now();if(n-(tool.lt||0)>28){tool.lt=n;aimRay(p.x,p.y-p.up);p.sp=spot();showGhost(p.sp)}}
  else if(p.k==='thing'){p.o.drag=true;aimRay(p.x,p.y);dragThing(p.o);p.moved=true}
  else if(p.k==='restick'){aimRay(p.x,p.y-(p.touch?40:0));const sp=spot();if(sp&&sel&&sel.stuck){const m=sel.stuck,d=m.userData.def;if(!p.from)p.from={...d};const q={...d};for(const k of PLACE)delete q[k];q.at=round(sp.at,4);q.n=round(sp.n,4);for(const k of ['on','item','host','curve'])if(sp[k])q[k]=sp[k];sel.stuck=moveStuck(m,q)}}
  else if(p.k==='boy')dragPup(p);
  else if(p.k==='turn')showcaseRot+=dx*.012;
  else if(!p.k&&!joyActive)orbit(dx,dy);
}
function up(e){
  const p=pts.get(e.pointerId);if(!p)return;pts.delete(p.id);clearTimeout(p.hold);const quick=!p.go&&performance.now()-p.t<600&&e.type!=='pointercancel';
  if(p.k==='pinch'){if(!pts.size)pinch=null;else[...pts.values()].forEach(q=>{q.k='done'});return}
  if(p.k==='toy'&&p.go){drop();return}if(p.k==='boy'&&p.go){endPup();return}
  if(p.k==='aim'){if(e.type==='pointercancel'){showGhost(null);return}aimRay(p.x,p.y-(p.go?p.up:0));stick(spot());return}
  if(p.k==='thing'){p.o.drag=false;if(p.moved){setSolid();save();snd.fxp('land',.5)}return}
  if(p.k==='restick'){if(p.from){const m=sel&&sel.stuck,f=p.from;if(m){const d=m.userData.def;did('Move back',()=>{const now=stuck.find(q=>q.userData.def===d);if(now)moveStuck(now,f)})}save();snd.fxp('stick')}return}
  if(quick&&p.k!=='held'&&p.k!=='done'){aimRay(p.x,p.y);tap(p)}
}
const PLACE=['on','item','host','curve','at','n'];
/* move something stuck on to another spot, which can be another surface altogether. The saved entry stays the same one */
function moveStuck(m,to){const d=m.userData.def,i=stuck.indexOf(m);strip(m);if(i>=0)stuck.splice(i,1);for(const k of PLACE)delete d[k];Object.assign(d,to);return buildStuck(d)||m}
const screenOf=(v)=>{const q=v.clone().project(camera);return{x:(q.x+1)/2*innerWidth,y:(1-q.y)/2*innerHeight}};
function orbit(dx,dy){camHome=false;camYaw=cl(camYaw-dx*.0052,-1.02,1.02);camPitch=cl(camPitch+dy*.0042,.02,.98)}
function drop(){const t=held;held=null;if(!t)return;t.held=null;const v=t.v.length();if(v>15)t.v.setLength(15);if(v>3.5)snd.fxp('whoosh',cl(v/14,.3,1))}

/* dragging the head turns and tilts it; dragging either side moves that hand */
function startPup(p){const a=player.worldToLocal(p.at.clone()),part=p.o;let w=part==='head'?'head':part[0]==='l'&&part!=='lThigh'&&part!=='lShin'?'hL':part[0]==='r'&&part!=='rThigh'&&part!=='rShin'?'hR':null;if(!w)w=a.y>1.05?'head':a.x>.06?'hL':a.x<-.06?'hR':'head';if(pup.keep<=0&&mode!=='photo')pup.head=pup.hL=pup.hR=null;pup.on=w;pup.keep=0;p.start=(pup.head||[poseNow.hx,poseNow.hy,poseNow.hz]).slice();const n=camera.getWorldDirection(new V3()).negate();p.plane=new THREE.Plane().setFromNormalAndCoplanarPoint(n,p.at);me.goal=null;hint();dragPup(p)}
function dragPup(p){if(!pup.on)return;if(pup.on==='head'){const u=Math.min(innerWidth,innerHeight)*.30,dx=(p.x-p.x0)/u,dy=(p.y-p.y0)/u,f=Math.cos(player.rotation.y-camYaw)<0?-1:1;pup.head=[cl(p.start[0]+dy*.75,-.6,.6),cl(p.start[1]+dx*.95*f,-1.1,1.1),cl(p.start[2]-dx*.40*f,-.55,.55)];return}aimRay(p.x,p.y);const h=ray.ray.intersectPlane(p.plane,new V3());if(!h)return;const f=camera.position.clone().sub(h).setY(0).normalize();h.addScaledVector(f,.18);pup[pup.on]=h.clone()}
function endPup(){if(!pup.on)return;pup.on=null;pup.keep=mode==='photo'?1e9:.9}

function tap(p){
  if(mode==='photo')return;if(mode==='edit'){if(sel.thing){dragThing(sel.thing);setSolid();save();snd.fxp('land',.5)}else done();return}
  if(mode==='stick'){if(tool.peel){const h=stuckHit();if(h){const m=h.m,d=peel(m);did('Stick back',()=>{S.stickers.push(d);buildStuck(d)})}else toast('Tap a sticker or decoration to peel it off')}return}
  if(popitOpen){return}quick(false);
  const glass=surfaces.filter(o=>o.material.opacity===0),world=ray.intersectObjects([...surfaces.filter(o=>!glass.includes(o)),...(props.controller?[props.controller]:[]),...things.map(t=>t.m)],true)[0],planets=props.planets&&ray.intersectObjects(props.planets,false)[0];
  if(p.k==='boy'&&!me.carry){poke();return}
  if(me.carry){if(p.k==='toy'&&p.o===me.carry){letGo();return}const h=world||ray.intersectObjects(glass,false)[0];if(h){throwAt(h.point);return}}
  if(p.k==='toy'){const t=p.o;near(t.p.x,t.p.z,.95,()=>{if(hyp(t.p.x-player.position.x,t.p.z-player.position.z)<2.1&&!t.held)grab(t)});return}
  if(planets&&(!world||planets.distance<world.distance)){openPanel();showView('planet');return}
  if(props.lamp&&S.lamp&&ray.intersectObject(props.lamp,true).length){dim();return}
  const o=world&&world.object;if(o&&o.userData.thing){useThing(o.userData.thing);return}
  if(o&&props.controller&&inGroup(o,props.controller)){near(0,-3.6,1.55,()=>{openPanel();showView('planet')});return}
  if(world){const q=world.point;walkTo(q.x,o===floor||o===rug?q.z:q.z+.8);mark(player.position.y,me.goal);return}
}
const inGroup=(o,g)=>{while(o){if(o===g)return true;o=o.parent}return false};
/* small ring where he is headed */
let ring=null;function mark(y,g){if(!ring){ring=new THREE.Mesh(new THREE.RingGeometry(.16,.21,32),new THREE.MeshBasicMaterial({color:0xfff6e0,transparent:true,depthWrite:false}));ring.rotation.x=-PI/2;ring.renderOrder=3;scene.add(ring)}ring.position.set(g.x,ground(g.x,g.z,.1)[0]+.035,g.z);ring.userData.t=1}
function poke(){squash(-3);snd.fxp('squeak');const M={calm:['wave','laugh','shrug','spin'],happy:['cheer','dance','spin','wave'],sad:['shrug','bow'],angry:['march','shrug'],scared:['shiver'],sleepy:['nap'],love:['wave','spin'],silly:['flip','dance','laugh','flop']}[S.mood]||['wave'];if(!me.seat&&!me.carry)doMove(M[Math.random()*M.length|0]);quick(true)}
function dim(){S.dim=!S.dim;save();light();snd.fxp('click')}

/* ---------- lights and the view outside ---------- */
let lamps=null;function light(){if(Glow.on){Glow.aim();if(props.cone)props.cone.visible=lampOn();renderer.shadowMap.needsUpdate=true;return}if(!lamps){lamps={hemi:null,key:null,bulb:[]};scene.children.forEach(o=>{if(o.isHemisphereLight)lamps.hemi=[o,o.intensity]});lamps.key=[key,key.intensity];if(props.lamp)props.lamp.traverse(o=>{if(o.material&&o.material.emissiveIntensity>1)lamps.bulb.push([o.material,o.material.emissiveIntensity])})}const d=S.dim;lamps.hemi[0].intensity=lamps.hemi[1]*(d?.42:1);lamps.key[0].intensity=lamps.key[1]*(d?.22:1);lamps.bulb.forEach(([m,i])=>{m.emissiveIntensity=d?.04:i});if(props.cone)props.cone.visible=S.lamp&&!d;renderer.shadowMap.needsUpdate=true}
const lampOn=()=>S.lamp&&!S.dim;
const VIEWS=[['room','Craft room'],['lake','Moon lake',{top:'#0b1a3d',mid:'#27467a',low:'#8fa3c8',orb:[.66,.26,.055,'#fdf4d8'],stars:1,hill:'pines',c:['#4d6899','#34507c','#1c3352'],water:['#1c3a66','#9db8e6']}],['desert','Red desert',{top:'#37295f',mid:'#c7566a',low:'#ffb56b',orb:[.32,.50,.10,'#fff0c2'],stars:.3,hill:'mesas',c:['#d97a60','#a94d49','#702f3d'],ground:'#b9603c'}],['city','City rooftops',{top:'#0d1030',mid:'#3b2a68',low:'#c0568c',orb:[.70,.20,.045,'#e9ecff'],stars:.4,hill:'city',c:['#4a3a78','#2f2856','#191a38'],ground:'#191a38'}],['snow','North lights',{top:'#071a30',mid:'#15485c',low:'#7fb7b8',orb:[.24,.20,.035,'#f2fbff'],stars:1,aurora:1,hill:'peaks',c:['#8fb9c4','#5a8b9e','#2d5568'],ground:'#dfeaf2'}],['beach','Palm beach',{top:'#3f8fd0',mid:'#9fd3e8',low:'#ffe2b8',orb:[.64,.40,.075,'#fffbe6'],hill:'islands',c:['#9cc4d2','#6fa7ae','#4b8a80'],water:['#2a8fb0','#e8fbff']}],['moon','The Moon',{top:'#05060d',mid:'#0a0c18',low:'#191c2c',orb:[.70,.26,.115,'#6fb2ee'],planet:1,stars:1.5,hill:'craters',c:['#6e6e7a','#565662','#3c3c48'],ground:'#8a8a94'}]];
function paintView(g,w,h,v){
  const r=Kit.rng(v.hill.length*31+7),k=g.createLinearGradient(0,0,0,h*.78);k.addColorStop(0,v.top);k.addColorStop(.62,v.mid);k.addColorStop(1,v.low);g.fillStyle=k;g.fillRect(0,0,w,h);
  if(v.stars)for(let i=0;i<260*v.stars;i++){g.fillStyle=`rgba(255,255,255,${.25+r()*.7})`;const s=.6+r()*r()*2.2;g.beginPath();g.arc(r()*w,r()*h*.62,s,0,7);g.fill()}
  if(v.aurora)for(let j=0;j<2;j++)for(let x=0;x<w;x+=3){const y=h*(.20+j*.08)+Math.sin(x*.011+j*2)*h*.06+Math.sin(x*.031)*h*.02,a=.22+.20*Math.sin(x*.047+j)+.12*Math.sin(x*.13),q=g.createLinearGradient(0,y-h*.20,0,y+h*.06);q.addColorStop(0,'rgba(130,80,230,0)');q.addColorStop(.6,`rgba(80,160,220,${Math.max(0,a*.6)})`);q.addColorStop(.9,`rgba(70,245,160,${Math.max(0,a)})`);q.addColorStop(1,'rgba(70,245,160,0)');g.fillStyle=q;g.fillRect(x,y-h*.20,3,h*.26)}
  const [ox,oy,or,oc]=v.orb,X=ox*w,Y=oy*h,O=or*h;const gl=g.createRadialGradient(X,Y,O*.7,X,Y,O*4.5);gl.addColorStop(0,oc+'88');gl.addColorStop(1,oc+'00');g.fillStyle=gl;g.fillRect(0,0,w,h);g.fillStyle=oc;g.beginPath();g.arc(X,Y,O,0,7);g.fill();if(v.planet){g.save();g.clip();[['#4f9a55',14],['#ffffff',18]].forEach(([c,n],j)=>{g.fillStyle=c;g.globalAlpha=j?.75:1;for(let i=0;i<n;i++){g.beginPath();g.ellipse(X+(r()-.5)*O*2,Y+(r()-.5)*O*2,O*(.12+r()*.28),O*(.05+r()*(j?.05:.16)),r(),0,7);g.fill()}});g.globalAlpha=1;const q=g.createRadialGradient(X-O*.4,Y-O*.4,O*.3,X,Y,O*1.1);q.addColorStop(0,'rgba(0,0,0,0)');q.addColorStop(1,'rgba(0,0,20,.75)');g.fillStyle=q;g.fillRect(X-O,Y-O,O*2,O*2);g.restore()}
  v.c.forEach((c,i)=>{const b=h*[.56,.64,.73][i],wob=(x,k,s)=>Math.sin(x/w*PI*2*k+s),dark=Kit.css(Kit.shade(c,.75));g.fillStyle=c;g.beginPath();g.moveTo(0,h);const prof=(x)=>{if(v.hill==='pines')return b+wob(x,2,i)*h*.030+wob(x,5,1)*h*.012;if(v.hill==='mesas'){const q=wob(x,3,i*2+1)+.4*wob(x,7,2);return b+h*.05-cl(q*3,-1,1)*h*.075}if(v.hill==='city')return h*.90;if(v.hill==='peaks'){let y=0;for(const [k,a] of [[3,.12],[7,.055],[17,.018]])y+=a*h*(1-Math.abs(((x/w*k+i*.21)%1)*2-1));return b+h*.10-y}if(v.hill==='islands')return b+h*.12-Math.max(0,wob(x,2,i*2+1)+.3*wob(x,5,1))*h*.13;return b+h*.04+wob(x,3,i)*h*.03+wob(x,8,2)*h*.012};for(let x=0;x<=w;x+=2)g.lineTo(x,prof(x));g.lineTo(w,h);g.fill();
    if(v.hill==='pines')for(let n=0;n<110-i*24;n++){const x=r()*w,H=h*(.05+r()*.06)*(.8+i*.45),y=prof(x)+h*.015;g.fillStyle=r()>.5?c:dark;g.beginPath();for(let q=0;q<4;q++){const yy=y-H*(.12+q*.22),ww=H*(.26-q*.05);g.moveTo(x,yy-H*.32);g.lineTo(x+ww,yy);g.lineTo(x-ww,yy)}g.fill()}
    if(v.hill==='peaks'){g.save();g.globalCompositeOperation='source-atop';g.restore();g.fillStyle='rgba(255,255,255,.55)';for(let x=0;x<w;x+=5){const y=prof(x);if(y<b+h*.03)g.fillRect(x,y,5,h*(.012+.03*Math.max(0,(b-y)/h*8)))}}
    if(v.hill==='city')for(let x=0;x<w;){const bw=w*(.022+r()*.042),H=h*(.10+r()*r()*.34)*(.85+i*.12),t=h*.90-H;g.fillStyle=r()>.5?c:dark;g.fillRect(x,t,bw,H+4);if(r()>.6)g.fillRect(x+bw*.4,t-h*.03,3,h*.03);for(let yy=t+8;yy<h*.90-6;yy+=12)for(let xx=x+6;xx<x+bw-7;xx+=11)if(r()<.38){g.fillStyle=['#ffd98a','#ffc46a','#9fdcff','#ff9ad0'][r()*4|0];g.globalAlpha=.5+r()*.5;g.fillRect(xx,yy,5,6);g.globalAlpha=1}x+=bw+2}
    if(v.hill==='craters')for(let n=0;n<16;n++){const x=r()*w,y=b+h*(.06+r()*.22),q=h*(.01+r()*.035);g.fillStyle=dark;g.globalAlpha=.55;g.beginPath();g.ellipse(x,y,q*1.8,q*.5,0,0,7);g.fill();g.globalAlpha=1}});
  if(v.ground){g.fillStyle=v.ground;g.fillRect(0,h*.88,w,h*.12)}if(v.water){g.fillStyle=v.water[0];g.fillRect(0,h*.80,w,h*.20);for(let i=0;i<170;i++){const y=h*(.805+r()*.19),x=r()<.45?X+(r()-.5)*w*.16:r()*w;g.fillStyle=v.water[1];g.globalAlpha=.10+r()*.38;g.fillRect(x,y,14+r()*70,1.5+r()*1.8)}g.globalAlpha=1}
}
let roomMap=null,benchG=null;const viewTex={};
function setView(id,quiet){const v=VIEWS.find(q=>q[0]===id)||VIEWS[0];S.view=v[0];if(!roomMap)roomMap=[backdrop.material.map,backdrop.material.color.getHex()];if(!benchG&&window.__benchWood)pod.children.forEach(g=>{if(g.isGroup&&g.children.some(m=>m.material===window.__benchWood))benchG=g});const room=v[0]==='room';backdrop.material.map=room?roomMap[0]:(viewTex[v[0]]||(viewTex[v[0]]=canvasTex(1100,640,(g,w,h)=>paintView(g,w,h,v[2]))));backdrop.material.color.setHex(room?roomMap[1]:0xffffff);backdrop.material.needsUpdate=true;if(Glow.on){Glow.aim();Glow.put()}if(benchG)benchG.visible=room;if(props.bulb)props.bulb.visible=room&&S.lamp;snd.place(room?null:v[0]);if(!quiet){save();snd.fxp('chime')}}

/* ---------- sound ---------- */
let awake=false;function wake(){snd.start();if(!awake){awake=true;snd.mute(muted)}}
function setTape(id){S.tape=id;save();wake();snd.play(id);snd.fxp('click')}
function nextTape(){const i=TAPES.findIndex(t=>t.id===S.tape),n=TAPES[i+1];setTape(n?n.id:null);toast(n?'Playing '+n.name:'Music off')}

/* ---------- camera: steady while you steer, closer on phones, always clear of the menus ---------- */
let zoom=1;const cam={x:0,y:1.1,z:0,d:9.4,ox:0,oy:0};
function clearArea(){const W=innerWidth,H=innerHeight;if(popitOpen){const r=(popitView==='main'?$q('#popitMain'):$q('#panel')).getBoundingClientRect();if(r.width)return popitView==='main'&&W<H?{x:0,y:0,w:W,h:Math.max(H*.40,r.top+18),low:1}:{x:0,y:0,w:Math.max(110,r.left),h:H-64}}if(mode==='stick'||mode==='edit'){const r=$q('#tray').getBoundingClientRect();return{x:0,y:0,w:W,h:r.top||H}}if(mode==='photo')return{x:0,y:0,w:W,h:H-150};return{x:0,y:0,w:W,h:H-(W<H?96:0)}}
/* sticking things on him: he stands still and close, and turns under your finger */
const onMe=()=>mode==='stick'&&!!tool&&!!tool.me;
const whereStuck=(m)=>{const b=m.userData.bits&&m.userData.bits[0];return b?player.position.clone().add(new V3(0,1,0)):m.getWorldPosition(new V3())};
function frameCamera(dt){
  const tall=innerWidth<innerHeight,p=player.position,A=clearArea(),e=popitPose*popitPose*(3-2*popitPose),k=(r)=>1-Math.exp(-r*dt);
  if(camHome&&!joyActive&&popitOpen){camYaw+=(0-camYaw)*k(3);camPitch+=((Wardrobe.frame()?.07:.16)-camPitch)*k(3)}
  let D=(tall?7.8:8.5)*zoom,lx=cl(p.x*(tall?.86:.55),-3.6,3.6),ly=1.18+p.y*.55,lz=cl(p.z*.42,-1.5,1.0);
  if(onMe()){D=(tall?2.95:2.9)*zoom;lx=p.x;ly=p.y+1.0;lz=p.z}else if(mode==='stick'){D=(tall?9.6:8.9)*zoom;lx=cl(p.x*.5,-2.6,2.6);ly=1.9;lz=-.8}else if(mode==='edit'&&sel&&(pts.size||sel.still)){D=(tall?8.2:8)*zoom;lx=cam.x;ly=cam.y;lz=cam.z}else if(mode==='edit'&&sel){const o=sel.thing?sel.thing.g.position:whereStuck(sel.stuck);D=(tall?8.2:8)*zoom;lx=cl(o.x*.8,-3.6,3.6);ly=mix(1.2,o.y,.5);lz=cl(o.z*.4,-1.6,1)}else if(mode==='photo'){D=(tall?7.4:7)*zoom;ly=1.12+p.y*.8}
  if(e>0){const T=Math.tan(camera.fov*PI/360),halfW=Math.max(.04,A.w/innerWidth*camera.aspect*T),halfH=Math.max(.04,A.h/innerHeight*T),F=Wardrobe.frame()||[A.low?.98:.95,1.10,.64],d=cl(Math.max(F[2]/halfW,F[1]/halfH),Wardrobe.frame()?1.9:4.0,9);lx=mix(lx,p.x,e);ly=mix(ly,p.y+F[0],e);lz=mix(lz,p.z,e);D=mix(D,d*cl(zoom,.6,1.2),e)}
  const q=k(5);cam.x+=(lx-cam.x)*q;cam.y+=(ly-cam.y)*q;cam.z+=(lz-cam.z)*q;cam.d+=(D-cam.d)*q;const ox=(innerWidth-A.w)/2,oy=(innerHeight-A.h)/2;cam.ox+=(ox-cam.ox)*k(7);cam.oy+=(oy-cam.oy)*k(7);
  const c=Math.cos(camPitch);camera.position.set(cam.x+Math.sin(camYaw)*c*cam.d,cam.y+Math.sin(camPitch)*cam.d,cam.z+Math.cos(camYaw)*c*cam.d);camera.lookAt(cam.x,cam.y,cam.z);if(Math.abs(cam.ox)+Math.abs(cam.oy)>.5)camera.setViewOffset(innerWidth,innerHeight,cam.ox,cam.oy,innerWidth,innerHeight);else if(camera.view&&camera.view.enabled)camera.clearViewOffset();camera.updateMatrixWorld();
}

/* ---------- every frame ---------- */
let near0=null,hintT=0;
function step(dt,t,ease){
  if(P.ready&&face(S).eyes!==faceWas)buildSackboy();
  movePlayer(dt);if((popitOpen||onMe())&&!me.seat&&!me.hop)turn((Wardrobe.turned()?PI*.86:0)+showcaseRot+camYaw,dt,7);posePlayer(dt,t,ease);moveToys(dt);carryToy(dt);
  Wardrobe.step(dt);for(const q of things){if(q.wob>0){q.wob=Math.max(0,q.wob-dt*1.6);q.m.rotation.z=Math.sin(q.wob*26)*.10*q.wob;G=1}if(q.fall>0){q.fall=Math.max(0,q.fall-dt*1.7);q.g.position.y=q.d.y+q.fall*q.fall*5;G=1;if(!q.fall){q.wob=.5;snd.fxp('land',.5)}}}
  for(const m of stuck){if(m.userData.pop<1){const k=m.userData.pop=Math.min(1,m.userData.pop+dt*6);if(!m.userData.bits)m.scale.setScalar(sizeOf(m)*(1.55-.55*k))}if(m.userData.anim)animate3(m,dt,t)}if(ghost&&ghost.userData.anim)animate3(ghost,dt,t);
  if(ring&&ring.userData.t>0){ring.userData.t-=dt*1.6;const k=Math.max(0,ring.userData.t);ring.material.opacity=k*.9;ring.scale.setScalar(1.35-k*.35);ring.visible=k>0}
  hintT-=dt;if(hintT<0){hintT=.2;const n=mode==='play'&&!popitOpen&&!me.carry&&!me.seat?nearToy():null;if(n!==near0){near0=n;hint()}}
  if(quickT>0&&(quickT-=dt)<=0)quick(false);
}
const sizeOf=(m)=>{const d=m.userData.def,h=m.parent===scene?1:m.parent.getWorldScale(new V3()).x||1;return(d.scale||1)*(d.deco?1:.62)/h};
const wq=new THREE.Quaternion(),wd=new V3(),wp=new V3();
function animate3(m,dt,t){const a=m.userData.anim;if(a.spin)a.spin.rotation.z+=dt*(2.2+me.speed*4+(m.userData.def.on&&me.air?16:0));if(a.wob||a.hang||a.eye){m.getWorldPosition(wp);if(a.lp.lengthSq())wd.subVectors(wp,a.lp).multiplyScalar(1/Math.max(dt,.008));else wd.set(0,0,0);a.lp.copy(wp);a.vel=a.vel||new V3();const ax=wd.clone().sub(a.vel);a.vel.copy(wd);a.av.addScaledVector(ax,-.10).addScaledVector(a.a,-dt*120).multiplyScalar(Math.exp(-dt*3.2));a.a.addScaledVector(a.av,dt).clampLength(0,.9);m.getWorldQuaternion(wq).invert();
    if(a.wob){const l=a.a.clone().applyQuaternion(wq);a.wob.rotation.set(-l.y*1.4+Math.sin(t*2+a.s)*.02,l.x*1.4,0)}
    if(a.hang){const u=new V3(Math.sin(t*1.1+a.s)*.05,1,0).addScaledVector(a.a,a.dir>0?.9:-.9).normalize().applyQuaternion(wq);a.hang.quaternion.setFromUnitVectors(new V3(0,1,0),u)}
    if(a.eye){const g=new V3(0,-1,0).addScaledVector(a.a,1.6).applyQuaternion(wq),l=hyp(g.x,g.y)||1,k=Math.min(1,l);a.eye.position.x+=(g.x/l*.052*k-a.eye.position.x)*Math.min(1,dt*9);a.eye.position.y+=(g.y/l*.052*k-a.eye.position.y)*Math.min(1,dt*9);a.eye.position.z=.058}}}

/* ---------- buttons on the page ---------- */
let quickT=0;
function hint(){const b=$q('#useBtn');if(!b)return;let l='',f=null;if(mode==='play'&&!popitOpen){if(me.carry){l='Throw';f=()=>{const a=player.rotation.y,p=player.position;throwAt(new V3(p.x+Math.sin(a)*4.5,.9,p.z+Math.cos(a)*4.5))}}else if(me.seat){l='Get up';f=stand}else if(near0&&!near0.held){l='Grab';f=()=>grab(near0)}else if(me.move&&LONG.has(me.move)&&me.move!=='dance'&&me.move!=='march'){l='Get up';f=()=>{endMove();squash(2)}}}b.hidden=!f;b.textContent=l;b.onclick=f?()=>{wake();f();hint()}:null}
function quick(on){const q=$q('#quick');if(!on){quickT=0;q.hidden=true;return}quickT=7;if(!q.firstChild){q.append(...Body.MOVES.map(([k,n])=>el('button',{type:'button','data-mv':k,text:n,on:{click:()=>{quickT=7;doMove(k)}}})),el('i'),...Body.MOODS.map(([k,n])=>el('button',{type:'button','data-md':k,text:n,on:{click:()=>{quickT=7;setMood(k)}}})))}q.querySelectorAll('[data-md]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.md===S.mood));q.hidden=false}
function setMood(k){S.mood=k;save();snd.fxp('pop');squash(k==='sad'?-2:2);document.querySelectorAll('[data-md]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.md===k);b.classList.toggle('on',b.dataset.md===k)})}
/* the bar for sticking, placing and changing one thing at a time */
function setMode(m){mode=m;document.body.dataset.mode=m;if(m!=='stick'){dropGhost();tool=null}if(m!=='edit')sel=null;hint();quick(false);syncTray()}
function startTool(o){tool={size:o.me?(o.deco?.62:.42):1,turn:0,peel:false,...o};if(popitOpen)closePanel();const t=tool;if(t.me){endMove();me.goal=null;if(me.seat)stand()}setMode('stick');tool=t;syncTray();if(S.seenTips<2){S.seenTips++;save();toast(t.me?'Touch him to aim, then let go. Drag beside him to turn him round.':'Touch and slide to aim, then let go to stick it',2800)}}
function edit(o){if(popitOpen)closePanel();sel=null;setMode('edit');sel=o;syncTray()}
function done(){const mine=onMe();if(sel&&sel.thing){sel.thing.drag=false;setSolid()}setMode('play');save();if(mine){openPanel();showView('custom')}}
function more(){const v=sel&&sel.thing?'pod':'stickers',mine=onMe();if(v==='pod')tabs.pod='things';if(mine)tool.me=0;done();openPanel();if(mine)Wardrobe.stickOn();showView(v)}
function syncTray(){
  const T=$q('#tray');if(!T)return;const on=mode==='stick'||mode==='edit'&&sel;T.hidden=!on;if(!on)return;const th=sel&&sel.thing,st=sel&&sel.stuck,d=th?th.d:st?st.userData.def:null,slider=(label,v,a,b,s,f)=>el('label',{},el('span',{text:label}),(()=>{const i=el('input',{type:'range',min:a,max:b,step:s,'aria-label':label});i.value=v;i.oninput=()=>f(+i.value);return i})()),btn=(t,f,c='')=>el('button',{type:'button',cls:c,text:t,on:{click:f}});
  const rows=[];if(mode==='stick'&&tool){if(tool.peel)rows.push(el('p',{text:'Tap a sticker or decoration to peel it off.'}));else rows.push(el('div',{cls:'sl'},slider('Size',tool.size,.35,2.6,.05,v=>{tool.size=v;reGhost()}),slider('Turn',tool.turn,-3.14,3.14,.05,v=>{tool.turn=v;reGhost()})));rows.push(el('div',{cls:'bt'},btn('Undo',undo),btn(tool.peel?'Stick':'Peel off',()=>{if(!tool.peel){tool.peel=true;showGhost(null)}else{tool.peel=false;if(!tool.kind&&!tool.deco){more();return}}syncTray()},tool.peel?'on':''),btn('More',more),btn('Done',done,'go')))}
  else if(d){const live=(k,f)=>v=>{const m=th||st;if(!m._u){const o=d[k];m._u=true;did('Change back',()=>{if(o===undefined)delete d[k];else d[k]=o;f();save()});setTimeout(()=>{m._u=false},900)}d[k]=v;f();save()},f=th?()=>{putThing(th);setSolid()}:()=>layout(st,d.on?null:hostOf(d));rows.push(el('div',{cls:'sl'},slider('Size',(th?d.s:d.scale)||1,th?.5:.35,th?1.9:2.6,.05,live(th?'s':'scale',f)),slider('Turn',(th?d.r:d.rot)||0,-3.14,3.14,.05,live(th?'r':'rot',f))));rows.push(el('div',{cls:'bt'},btn('Undo',undo),btn(th?'Put away':'Peel off',()=>{if(th){const c={...d};removeThing(th);did('Bring back',()=>{S.things.push(c);buildThing(c);setSolid()});snd.fxp('unpop')}else{peel(st);did('Stick back',()=>{S.stickers.push(d);buildStuck(d)})}sel=null;done()}),btn('More',more),btn('Done',done,'go')))}
  T.replaceChildren(...rows);
}
function reGhost(){if(!ghost||!ghost.visible)return;const d=ghost.userData.def;d.scale=tool.size;d.rot=tool.turn;layout(ghost,d.on?null:hostOf(d))}

return {defaults,rig,holder,dropHolders,trash,face,at,did,under:()=>ground(player.position.x,player.position.z,R*.6)[0],rebuildStuck,redress,pop:()=>squash(2.2),doMove,pressJump,releaseJump:()=>{me.held=false},setMood,startTool,edit,undo,addThing,setView,setTape,nextTape,dim,light,lampOn,showToys,wake,VIEWS,TAPES,ITEMS,DECOS,STICKERS,paintView,stickTex,hint,quick,setMode,done,step,frameCamera,poke,
  MOVES:Body.MOVES,MOODS:Body.MOODS,tabs,me,toys,things,stuck,pup,get mode(){return mode},get busy(){return G||me.speed>.05||me.air||!!me.move||pup.k>.05||!!me.hop},get camera(){return cam},get zoom(){return zoom},set zoom(v){zoom=v},get tool(){return tool},get sel(){return sel},
  use(){const b=$q('#useBtn');if(!b.hidden)b.click()},pose:(t,dt)=>posePlayer(dt,t,0),poseNow,
  init(){Wardrobe.init();
    const c=props.controller;if(c){c.updateWorldMatrix(true,true);const b=new THREE.Box3().setFromObject(c),x0=b.min.x-.06,x1=b.max.x+.06,z0=Math.min(-4.6,b.min.z-.06),z1=b.max.z+.06,m=heightMap(c,x0,x1,z0,z1,28,15,true);base.push({x0,x1,z0,z1,y0:0,y1:b.max.y,h:m.h,at:m.at,name:'controller'})}
    S.things.forEach(d=>{if(!d.k)d.k='t'+(kid++)+Math.random().toString(36).slice(2,6);buildThing(d)});setSolid();makeToys();if(S.view!=='room')setView(S.view,true);light();rebuildStuck();snd.vol=S.vol;snd.tape=S.tape;snd.pl=S.view==='room'?null:S.view;
    const cv=renderer.domElement;cv.addEventListener('pointerdown',down);cv.addEventListener('pointermove',moveP);cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);cv.addEventListener('contextmenu',e=>e.preventDefault());cv.addEventListener('wheel',e=>{e.preventDefault();zoom=cl(zoom*Math.exp(e.deltaY*.0011),.45,1.45)},{passive:false});document.addEventListener('gesturestart',e=>e.preventDefault());
    document.addEventListener('visibilitychange',()=>{if(document.hidden){drop();endPup();joyVec.x=joyVec.y=0;for(const k in keys)keys[k]=false;save()}});addEventListener('blur',()=>{for(const k in keys)keys[k]=false;me.held=false});document.body.dataset.mode='play';hint();setTimeout(()=>{$q('#title').hidden=true},4200);
  }};
})();
