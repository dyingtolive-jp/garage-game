/* How the character moves: poses, moves and moods for the rig, dragging the head and hands about,
   and the rule that hands never end up inside the head. The model itself is untouched. */
window.Body=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,V3}=Kit,PI=Math.PI,sin=Math.sin,cos=Math.cos,abs=Math.abs,max=Math.max,min=Math.min;
/* his own sizes: how far hands stay from the middle of his head, and how far down sitting is */
const K={clear:.52,mid:new V3(0,1.42,0),floor:-.27,chair:-.30,flop:.24};
/* look: 1 while he is being dressed. bulk: how far thick sleeves hold his arms out. hat: how far a tall hat keeps hands away */
const fit={look:0,bulk:0};
/* arm: [raise, forward, swing, elbow bend]   leg: [lift, knee, outward] */
const ARM=(u,f=0,s=0,e=.2)=>[u,f,s,e],LEG=(l=0,k=0,o=0)=>[l,k,o];
const rest=()=>({x:0,y:0,z:0,rx:0,ry:0,rz:0,sq:1,hx:0,hy:0,hz:0,sx:0,sy:0,sz:0,L:ARM(-1.12),R:ARM(-1.12),lL:LEG(),lR:LEG(),rate:14});

const MOVES=[['wave','Wave'],['dance','Dance'],['cheer','Cheer'],['spin','Spin'],['jump','Jump'],['flip','Flip'],['bow','Bow'],['sit','Sit down'],['nap','Nap'],['flop','Flop'],['march','March'],['shiver','Shiver'],['laugh','Laugh'],['shrug','Shrug']];
const MOODS=[['calm','Calm'],['happy','Happy'],['sad','Sad'],['angry','Grumpy'],['scared','Scared'],['sleepy','Sleepy'],['love','In love'],['silly','Silly']];
/* seconds each move lasts; 0 keeps going until something else happens */
const LEN={wave:2.2,dance:6,cheer:2.4,spin:1.5,jump:.8,flip:.95,bow:1.7,sit:0,nap:0,flop:4.5,march:5,shiver:2.4,laugh:2.6,shrug:1.5};

/* where every joint wants to be. o: {t, v (0..1 of full speed), walk, air, vy, move, mt (seconds into
   the move), mood, ease (menu open), carry, seat (0 none, 1 floor, 2 chair), music} */
function target(o){
  const p=rest(),t=o.t,mood=o.mood||'calm',v=o.v||0,w=o.walk||0,b=sin(t*2.1);
  /* breathing and small shifts of weight */
  p.sq=1+b*.012;p.y=b*.006;p.L[0]+=sin(t*1.7)*.04;p.R[0]+=sin(t*1.7+.4)*.04;p.hx=sin(t*.9)*.03;p.hy=sin(t*.6)*.09;p.hz=sin(t*1.4)*.035;p.rz=sin(t*.8)*.012;
  if(mood==='happy'){p.y=abs(sin(t*3.4))*.025;p.hz=sin(t*3.4)*.09;p.hx-=.06;p.L[0]=p.R[0]=-.92+sin(t*3.4)*.05}
  else if(mood==='sad'){p.hx=.34+b*.02;p.sx=.13;p.L[0]=p.R[0]=-1.34;p.hy=sin(t*.35)*.12;p.sq=.985+b*.01}
  else if(mood==='angry'){p.hx=.13;p.sx=.06;p.L=ARM(-.86,.15,0,.75);p.R=ARM(-.86,.15,0,.75);p.hz=sin(t*9)*.012;p.sq=1+sin(t*5)*.012}
  else if(mood==='scared'){p.rz=sin(t*38)*.012;p.L=ARM(-.25,1.25,0,.6);p.R=ARM(-.25,1.25,0,.6);p.hx=.05;p.hy=sin(t*2.3)*.42;p.sq=.965;p.lL[1]=p.lR[1]=.12}
  else if(mood==='sleepy'){const n=(t*.28)%1,d=smooth(.1,.75,n)*(1-smooth(.8,.88,n));p.hx=.08+d*.42;p.hz=d*.16;p.sx=d*.08;p.L[0]=p.R[0]=-1.28;p.sq=1+sin(t*1.3)*.02}
  else if(mood==='love'){p.rz=sin(t*1.9)*.055;p.hz=-sin(t*1.9)*.16;p.L=ARM(-.35,1.3,0,.8);p.R=ARM(-.35,1.3,0,.8);p.hx=-.05}
  else if(mood==='silly'){p.hz=sin(t*2.6)*.30;p.hy=cos(t*1.3)*.25;p.rz=sin(t*5.2)*.04;p.L[0]=-.75+sin(t*5.2)*.25;p.R[0]=-.75-sin(t*5.2)*.25}
  /* walking and running */
  if(v>.06&&!o.air){
    const k=min(1,v*1.25),s=sin(w),c=cos(w),run=smooth(.6,1,v);p.rate=24;p.y=abs(s)*(.045+.04*run)*k;p.rz=-s*.045*k;p.rx=(.05+.10*run)*k*(mood==='sad'?.4:1);p.sy=s*.14*k;p.hy=-s*.09*k;p.hz=s*.05*k;p.hx=(mood==='sad'?.30:-.04*run);
    p.lL=LEG(-s*.62*k,max(0,c)*.75*k);p.lR=LEG(s*.62*k,max(0,-c)*.75*k);
    const a=mood==='angry'?.95:.62+.25*run;p.L=ARM(-1.0+run*.22,.12,s*a*k,.25+run*.55);p.R=ARM(-1.0+run*.22,.12,-s*a*k,.25+run*.55);
    if(mood==='scared'){p.L=ARM(.75+s*.12,0,0,0);p.R=ARM(.75-s*.12,0,0,0)}
    if(mood==='angry'){p.y*=.5;p.hx=.12}if(mood==='sad'){p.L=ARM(-1.34,0,s*.25,.1);p.R=ARM(-1.34,0,-s*.25,.1);p.sx=.12}
  }
  /* held still while things are stuck on him */
  if(o.still){const q=rest();q.L=ARM(-.72,.06,0,.12);q.R=ARM(-.72,.06,0,.12);q.rate=10;return q}
  if(o.air){const up=cl((o.vy||0)/6,-1,1);p.rate=18;p.sq=1+up*.07;p.rx=.04-up*.05;p.L=ARM(.15-up*.55,.1,0,.15);p.R=ARM(.15-up*.55,.1,0,.15);p.lL=LEG(.35+up*.25,.55);p.lR=LEG(-.10+up*.15,.35);p.hx=-up*.10}
  if(o.seat){const f=o.seat===1;p.y=f?K.floor:K.chair;p.lL=LEG(1.42,f?.12:.95,.10);p.lR=LEG(1.42,f?.12:.95,.10);p.L=ARM(-1.02,.35,0,.35);p.R=ARM(-1.02,.35,0,.35);p.rate=11;if(o.music&&o.seat===2){p.hz+=sin(t*3.6)*.07;p.lR[1]+=max(0,sin(t*7.2))*.12}}
  if(o.carry){p.L=ARM(-.10,1.28,0,.25);p.R=ARM(-.10,1.28,0,.25);p.rate=max(p.rate,16)}
  const m=o.move,e=o.mt||0;
  if(m==='wave'){p.R=ARM(.72+sin(e*11)*.26,0,.10,.1);p.rz=.05;p.hz=-.12;p.hx=-.06;p.rate=22}
  else if(m==='cheer'){const s=sin(e*9);p.L=ARM(.82+s*.12,0,0,0);p.R=ARM(.82-s*.12,0,0,0);p.y=abs(sin(e*6.5))*.20;p.sq=1+cos(e*13)*.045;p.hx=-.10;p.lL[1]=p.lR[1]=max(0,.25-p.y)*.9;p.rate=24}
  else if(m==='dance'){const q=e*6.4,s=sin(q),bar=((e*6.4/(PI*4))|0)%3;p.rate=22;p.y=abs(s)*.09;p.sq=1+cos(q*2)*.035;p.hz=-s*.17;p.sz=s*.10;p.lL=LEG(max(0,s)*.5,max(0,s)*.7,max(0,s)*.12);p.lR=LEG(max(0,-s)*.5,max(0,-s)*.7,max(0,-s)*.12);
    if(bar===0){p.L=ARM(-.25+s*.75,.15,0,.3);p.R=ARM(-.25-s*.75,.15,0,.3);p.ry=sin(q*.5)*.45}else if(bar===1){p.L=ARM(-.2,1.15,s*.5,.5);p.R=ARM(-.2,1.15,-s*.5,.5);p.sy=s*.4}else{p.L=ARM(.70+s*.18,0,0,0);p.R=ARM(.70+s*.18,0,0,0);p.rz=s*.13;p.ry=e*0}}
  else if(m==='spin'){p.ry=smooth(0,1.35,e)*PI*4;p.L=ARM(-.05,0,0,0);p.R=ARM(-.05,0,0,0);p.y=sin(cl(e/1.4,0,1)*PI)*.10;p.lR=LEG(.25,.6);p.rate=60;p.wrap=1}
  else if(m==='jump'){p.L=ARM(.55);p.R=ARM(.55)}
  else if(m==='flip'){const k=smooth(.10,.80,e);p.rx=-PI*2*k;p.L=ARM(e<.45?.6:-.3,.6,0,.6);p.R=ARM(e<.45?.6:-.3,.6,0,.6);p.lL=p.lR=LEG(1.0*sin(k*PI),1.0*sin(k*PI));p.lift=sin(cl((e-.06)/.80,0,1)*PI)*.95;p.pivot=.92;p.rate=70;p.wrap=1}
  else if(m==='bow'){const k=sin(cl(e/1.7,0,1)*PI);p.sx=.55*k;p.hx=.30*k;p.rx=.16*k;p.L=ARM(-1.0,.95*k,0,.9*k);p.R=ARM(-1.12+.75*k,-.35*k,.35*k,0);p.lR=LEG(-.30*k,.10)}
  else if(m==='sit'){p.y=K.floor;p.lL=LEG(1.45,.10,.16);p.lR=LEG(1.45,.10,.16);p.L=ARM(-1.0,-.35,.35,0);p.R=ARM(-1.0,-.35,.35,0);p.sx=-.05;p.rate=10;p.hx-=.05;p.lL[1]+=max(0,sin(t*2.4))*.10;p.lR[1]+=max(0,-sin(t*2.4))*.10}
  else if(m==='nap'){const s=sin(t*1.5);p.rx=-PI/2*smooth(0,.55,e);p.y=.30*smooth(0,.55,e);p.L=ARM(-.95,.55,0,1.1);p.R=ARM(-.25,-.10,0,.1);p.sq=1;p.sx=0;p.hx=.05+s*.03;p.hz=.18;p.hy=.25;p.lL=LEG(.10,.05,.12);p.lR=LEG(.42+s*.02,.75,.02);p.rate=9;p.lie=1}
  else if(m==='flop'){p.rx=PI/2*smooth(.12,.5,e)*(1-smooth(4.0,4.5,e));p.y=K.flop*smooth(.12,.5,e)*(1-smooth(4.0,4.5,e));p.L=ARM(.25,0,0,0);p.R=ARM(.25,0,0,0);p.hy=.55;p.hx=-.12;p.lL=LEG(-.12,.10,.16);p.lR=LEG(-.12,.10,.16);p.rate=26;p.lie=1}
  else if(m==='march'){const s=sin(e*6.2);p.y=abs(s)*.03;p.lL=LEG(max(0,s)*1.15,max(0,s)*1.2);p.lR=LEG(max(0,-s)*1.15,max(0,-s)*1.2);p.L=ARM(-1.08,.1,s*.95,.3);p.R=ARM(-1.08,.1,-s*.95,.3);p.hx=-.12;p.sx=-.05;p.rate=26}
  else if(m==='shiver'){p.rz=sin(e*48)*.022;p.L=ARM(-.45,1.35,0,.95);p.R=ARM(-.45,1.35,0,.95);p.sq=.95;p.hx=.10;p.hz=sin(e*40)*.03;p.lL[1]=p.lR[1]=.22;p.rate=50}
  else if(m==='laugh'){const s=sin(e*21);p.sq=1+s*.03;p.sx=-.12+s*.03;p.hx=-.26;p.L=ARM(-.95,1.0,0,1.1);p.R=ARM(-.95,1.0,0,1.1);p.y=abs(s)*.02;p.rate=34}
  else if(m==='shrug'){const k=smooth(0,.25,e)*(1-smooth(1.05,1.4,e));p.L=ARM(-1.12+k*.90,.35*k,0,-.0);p.R=ARM(-1.12+k*.90,.35*k,0,0);p.hz=k*.22;p.hx=-k*.04;p.rate=18}
  /* thick sleeves hold his arms away from his sides */
  if(fit.bulk)for(const a of [p.L,p.R])if(a[0]<-.55)a[0]+=fit.bulk*smooth(-.55,-1.0,a[0]);
  const q=o.ease||0;if(q>0&&!o.seat&&!m){const n=(a,z)=>mix(a,z,q),w=sin(t*.9),d=fit.look;
    /* menu open: hands together in front, chin up, facing you. Being dressed: stands easy with one hand on the string, so the clothes can be seen */
    const L=[mix(.8,-.62+w*.02,d),mix(1.2,.55,d),mix(.2,.05,d),mix(0,.75,d)],R=[mix(.8,-.92-fit.bulk*-.6,d),mix(1.2,-.02,d),mix(.2,.06,d),mix(0,.22,d)];p.L=p.L.map((a,i)=>n(a,L[i]));p.R=p.R.map((a,i)=>n(a,R[i]));p.hx=n(p.hx,mix(-.42,-.10,d));p.hy=n(p.hy,d*(.06+w*.06));p.hz=n(p.hz,d*.05);p.sx=n(p.sx,0);if(d)p.lR=[n(p.lR[0],0),n(p.lR[1],.05),n(p.lR[2],.04)]}
  return p;
}
const FLAT=['x','y','z','rx','ry','rz','sq','hx','hy','hz','sx','sy','sz'],LIST=['L','R','lL','lR'];
/* ease from one pose toward another, faster or slower depending on the move */
function follow(c,p,dt){const a=1-Math.exp(-p.rate*dt);for(const k of FLAT)c[k]+=(p[k]-c[k])*a;for(const k of LIST)for(let i=0;i<c[k].length;i++)c[k][i]+=(p[k][i]-c[k][i])*a;c.lift=p.lift||0;c.pivot=p.pivot||0;c.lie=(c.lie||0)+((p.lie||0)-(c.lie||0))*a;return c}

const A=new V3(),B=new V3(),C=new V3(),D=new V3(),q1=new THREE.Quaternion(),q2=new THREE.Quaternion(),UP0=new V3(.968,-.246,-.09).normalize();
function headMid(P,out){const b=P.bones.head_1;if(!b||!P.headBindInv)return P.root.localToWorld(out.copy(K.mid));return out.copy(K.mid).applyMatrix4(P.headBindInv).applyMatrix4(b.matrixWorld)}
/* turn an arm in world space so the hand points at a spot */
function aim(arm,to,k=1){arm.getWorldPosition(A);const wrist=arm.userData.wrist;wrist.getWorldPosition(B);B.sub(A).normalize();C.copy(to).sub(A).normalize();q1.setFromUnitVectors(B,C);if(k<1)q1.slerp(q2.identity(),1-k);arm.getWorldQuaternion(q2);q2.premultiply(q1);arm.parent.getWorldQuaternion(q1).invert();arm.quaternion.copy(q1.multiply(q2));arm.updateMatrixWorld(true)}
function clearance(P){if(!P.ready)return 99;P.root.updateWorldMatrix(true,true);headMid(P,D);const s=P.root.getWorldScale(C).y;let m=99;for(const n of ['l_wrist_1','r_wrist_1'])m=min(m,P.bones[n].getWorldPosition(A).distanceTo(D)/s);return m}
/* if a hand is inside the head, swing that arm out until it is not */
function keepClear(P){headMid(P,D);for(const [a,w,s] of [['l_arm_1','l_wrist_1',1],['r_arm_1','r_wrist_1',-1]]){const arm=P.bones[a],wrist=P.bones[w];for(let i=0;i<8;i++){const h=wrist.getWorldPosition(new V3());if(h.distanceTo(D)>=K.clear+.004)break;const o=h.clone().sub(D);if(o.lengthSq()<1e-5)o.set(s,-.3,.3);P.root.worldToLocal(o.add(D));o.x+=s*.03;o.y-=.05;P.root.localToWorld(o);o.sub(D).normalize().multiplyScalar(K.clear+.05).add(D);aim(arm,o)}}}

/* put a pose on the bones. pup: {head:[x,y,z], hL:V3|null, hR:V3|null, k} from dragging */
function apply(P,p,pup){
  if(!P.ready)return;const B0=P.bones,r=P.root,s=p.sq,q=1/Math.sqrt(s);r.scale.set(q,s,q);
  const pv=p.pivot||0;r.rotation.set(p.rx,p.ry,p.rz);r.position.set(p.x,p.y+(p.lift||0)+pv-pv*cos(p.rx),p.z-pv*sin(p.rx));
  if(p.lie)r.position.z+=p.lie*(p.rx<0?.85:-.85)*abs(sin(p.rx));
  const S1=B0.spine01,S2=B0.sternum;if(S1){S1.rotation.set(p.sx*.5,p.sy*.4,p.sz*.5);S2.rotation.set(p.sx*.5,p.sy*.6,p.sz*.5)}
  const h=pup&&pup.head,k=pup?pup.k:0,hx=h?mix(p.hx,h[0],k):p.hx,hy=h?mix(p.hy,h[1],k):p.hy,hz=h?mix(p.hz,h[2],k):p.hz;B0.neck_1.rotation.set(hx*.3,hy*.3,hz*.3);B0.head_1.rotation.set(hx*.7,hy*.7,hz*.7);
  [['l',p.L,1],['r',p.R,-1]].forEach(([n,a,m])=>{const arm=B0[n+'_arm_1'],el=B0[n+'_elbow_1'];arm.rotation.order='XYZ';arm.rotation.set(a[2],-m*a[1],m*a[0]);el.rotation.set(0,-m*a[3],0);arm.userData.wrist=B0[n+'_wrist_1']});
  [['l',p.lL,1],['r',p.lR,-1]].forEach(([n,a,m])=>{B0[n+'_leg_1'].rotation.set(-a[0],0,m*a[2]);B0[n+'_knee_1'].rotation.set(a[1],0,0);B0[n+'_ankle_1'].rotation.set(cl(a[0]-a[1],-.5,.35)*(p.lie?0:.55),0,0)});
  r.updateWorldMatrix(true,true);
  if(pup){if(pup.hL)aim(B0.l_arm_1,pup.hL,pup.k);if(pup.hR)aim(B0.r_arm_1,pup.hR,pup.k)}
  keepClear(P);
}
return {MOVES,MOODS,LEN,fit,HEAD_CLEAR:K.clear,rest,target,follow,apply,clearance,headMid,aim};
})();
