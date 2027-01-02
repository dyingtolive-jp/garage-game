/* Puts an outfit on him. Only the pieces that changed are made again; the parts of him that are covered are
   left out, so nothing pokes through; and capes, tails, ears and hair swing as he moves. */
window.Outfit=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,V3,canvas}=Kit,{join,shell,hex}=Cloth,{IX,BONES,Bits,Locks,yarnMat,hard,fabric,v,Y,S:Sl,grow,legP,wLeg,mirror,ease,WR,SHL}=Form,PI=Math.PI,TAU=PI*2,sin=Math.sin,cos=Math.cos,abs=Math.abs;
/* every slot, in the order things are put on: [key, name, what there is] */
const SLOTS=[['jacket','Jackets',Wear.JACKETS],['top','Shirts',Wear.TOPS],['bottom','Legs',Wear.BOTTOMS],['shoes','Feet',Wear.SHOES],['hands','Hands',Extra.HANDS],['neck','Neck',Extra.NECKS],['waist','Waist',Extra.WAISTS],['back','Back',Extra.BACKS],['hat','Hats',Extra.HATS],['hair','Hair',Extra.HAIR],['specs','Glasses',Extra.SPECS],['stache','Mustache',Extra.STACHES],['nose','Nose',Extra.NOSES],['cheeks','Cheeks',Extra.CHEEKS]];
const LIST={};SLOTS.forEach(([k,,L])=>{LIST[k]=L});
/* nothing on, and the colours each slot starts with */
const BARE={};for(const [k,a,b] of [['hair','#7a3a1f','#d98a4a'],['hat','#e8413c','#f6efe4'],['specs','#1d1814','#ff8a3d'],['stache','#5b3a24','#8a5a34'],['nose','skin','#3a2418'],['cheeks','#80431f','#e8607a'],['neck','#e8413c','#ffd25e'],['top','#f6efe4','#e8413c'],['jacket','#34507f','#ffb347'],['waist','#6d4a2f','#e8b84a'],['hands','#4fa3d8','#f6efe4'],['bottom','#34507f','#34507f'],['shoes','#e8413c','#f6efe4'],['back','#2f6f73','#ffb347']])Object.assign(BARE,{[k]:'none',[k+'C']:[a,b],[k+'P']:'plain',[k+'M']:''});BARE.print='none';
/* how each piece comes before you dye it: main colour, second colour, and sometimes a pattern or a picture */
const AS={hair:{swoop:'7a3a1f d98a4a',shag:'2b140d 5f3322',spikes:'1f4f9c 4fc3ff',cloud:'2b1a14 6a4230',puffs:'d1266e ff9ac0',bob:'1d1a22 4a4458',bowl:'b5802f ffdf9a',long:'7a3a1f e0a24a',pony:'b5622a ffc97a',bun:'4a2f20 9a6a40',mohawk:'d1266e ffb04a',braids:'b5432a f08a4a',locs:'2b1a14 8a5a34',mullet:'8a6a3a e8c988',curls:'5a2a1a b5653a',buzz:'3a2a1f 6a4a34'},
  hat:{beanie:'e8413c f6efe4',bobble:'2f6f73 f6efe4',cap:'34507f ffb347',snap:'23202a ff7a2f',prop:'e8413c 4fa3d8',bucket:'7fb069 f6efe4',phones:'f6efe4 ff7a2f',bandana:'c2332f ffffff',crown:'f2c14e e8413c',helmet:'4fa3d8 23202a',tophat:'2b2732 c2183f',wizard:'4a3a8a ffd25e',pirate:'2b3044 e8b84a',cowboy:'8a5a34 3a2418',party:'ff5a8a ffd25e',chef:'ffffff e8413c',straw:'e8c988 e8413c',viking:'aab3bd f6ead4',cat:'2f2b38 ff9ac0',bear:'8a5a34 f0c8a0',bunny:'f6efe4 ff9ac0',flowers:'ff8fb0 8f7ae6',miner:'ffcf3f 3a3f45',trapper:'8a4a34 f6ead4',dino:'58a872 ff9a3a',frog:'7fb84a ffa0b0',space:'eef1f4 ff7a2f',halo:'ffd25e ffffff'},
  specs:{round:'1d1814 cfeaf6',square:'23202a 39414f',slim:'e8413c 5a1a2a',heart:'ff5a8a c2183f',star:'ffd25e ff7a2f',card:'ffffff e8413c',shield:'23202a ff7a2f',goggles:'b87a3a ffd25e',snorkel:'ff7a2f ffd25e',patch:'2b2530 2b2530',mono:'e8b84a dff4ff',hero:'5a4a9c ffb347',sleep:'5a6ab8 ffd25e'},
  stache:{curl:'3a2418 8a5a34',walrus:'8a5a34 d9b48a',pencil:'2b2018 2b2018',brush:'5b3a24 9a6a40',goatee:'b5432a f08a4a',beard:'7a3a1f c9784a',wizard:'c8c4bc ffffff'},
  nose:{clown:'e8413c ffffff',pig:'f2a0b0 a8485c',cat:'e8788c 2b2732',carrot:'ff8a2a c85a14',dog:'1d1a1e 000000'},
  cheeks:{freckles:'80431f e8607a',blush:'ef6a80 ffffff',both:'80431f ef6a80',stripes:'e8413c ffffff',stars:'ffd25e ffffff',tears:'5ab8f0 ffffff',scar:'b5485a 3a2418',hearts:'e8413c ffb0c0'},
  neck:{scarf:'e2607a ffffff',bow:'4fa3d8 ffffff',tie:'2f8f5a ffd25e',cape:'c2183f ffd25e',chain:'e8b84a e6f2ff',beads:'ff7fb6 ffd25e',medal:'4fa3d8 ffffff',phones:'f6efe4 ff7a2f',kerchief:'c2332f fff6e4',ruff:'ffd25e e8413c',bell:'2f6f73 e8b84a',choker:'2b2732 e6e2dc'},
  top:{tee:'4fa3d8 ffffff - star',long:'f6efe4 c23b3b stripe',tank:'e8413c ffffff - num',hoodie:'7b6a9c f6efe4',knit:'b5432a f6efe4',jersey:'2f8f5a ffd25e',shirt:'2fa39a ffcf5a',dress:'e8556a fff6e4',suit:'eef1f4 ff7a2f'},
  jacket:{puffer:'ff7a2f 23304f',bomber:'4a5a3a d98a4a',denim:'4a6fa5 e8413c',leather:'2b2732 e8413c',varsity:'c2183f f6efe4',flannel:'b5322f 23304f',rain:'ffcf3f 2f6f73',vest:'7fb069 f2a922',waist:'6d4a2f c98d4e',blazer:'2a3a5c c9a24a',coat:'8a2a34 23283a',lab:'ffffff 4fa3d8',poncho:'d9603a 2f6f73'},
  bottom:{baggy:'4a6a9c 4a6a9c',ripped:'6f8fb8 f6efe4',cargo:'6f7a4a 4a5232',joggers:'5a5d68 f6efe4',shorts:'e8413c f6efe4',skirt:'c2183f ffd25e',flares:'8a5a34 f2a922',dungarees:'3f6fa8 ffcf3f',tights:'f6efe4 e8413c',breeches:'2f3650 e8b84a',pjs:'8fb4e6 ffffff'},
  shoes:{hitop:'e8413c f6efe4',chunk:'f6efe4 4fa3d8',boots:'8a5a2a f2c14e',slides:'34507f e8413c',platform:'d1266e ffd25e',wellies:'ffcf3f e8413c',bunny:'ffc0d0 ffffff',skates:'ffffff e8413c',flippers:'2f8fc0 ffcf3f',socks:'7fb069 f6efe4',cowboy:'a8602f ffe0a0'},
  hands:{gloves:'ffffff e8413c',mitts:'e8413c ffffff',fingerless:'4a3020 e8b84a',bands:'ffffff e8413c',bangles:'e8b84a e6e2dc',watch:'4a3020 f6efe4',boxing:'c2183f ffffff',marigold:'ffd23f ffd23f'},
  waist:{belt:'6d4a2f e8b84a',tutu:'ff9ac0 ffffff',sash:'c2183f e8b84a',grass:'b5a04a ff7fb6',cat:'2f2b38 f6efe4',fox:'e0702a fff1d6',dino:'58a872 ff9a3a',bag:'5a4a9c ffb347',tools:'8a5a34 6d4a2f'},
  back:{pack:'e86a3a 23304f',board:'ff7a2f 6ef2c3',speaker:'3a3b46 ff7a2f',axe:'c22f3a 17131c',jet:'eef1f4 ff7a2f',balloons:'ff5a8a 4fa3d8',shell:'5f8a4a ffe0a0'}};
/* the colours, pattern, cloth and picture a piece starts with */
const fresh=(k,id)=>{const q=(AS[k]&&AS[k][id]||'').split(' '),o={C:q[1]?['#'+q[0],'#'+q[1]]:BARE[k+'C'].slice(),P:q[2]&&q[2]!=='-'?q[2]:'plain',M:''};if(k==='top')o.T=q[3]||'none';return o};
const find=(k,id)=>LIST[k].find(q=>q[0]===id)||LIST[k][0];
const copy=(o)=>JSON.parse(JSON.stringify(o));
/* fill in anything missing, and drop anything that no longer exists */
const tidy=(o)=>{const w=Object.assign(copy(BARE),o||{});for(const [k] of SLOTS){w[k]=find(k,w[k])[0];if(!Array.isArray(w[k+'C'])||w[k+'C'].length<2)w[k+'C']=copy(BARE[k+'C'])}if(!Wear.PRINTS.some(q=>q[0]===w.print))w.print='none';return w};

/* hair that hangs down past the hairline */
const HANGS=['shag','long','bob','locs','curls','mullet','cloud'];
class Rail{
  /* P: his root, bones, resting places and skin */
  constructor(P){this.P=P;const k=Form.skeleton(P);this.skel=k.skel;this.loose=k.loose;this.bind=k.bind;this.hold={};this.slots={};this.defs={};this.keys={};this.pieces={};this.live_=[];this.fx={}}
  holder(n){if(this.hold[n])return this.hold[n];const g=new THREE.Group();this.bind[n].clone().invert().decompose(g.position,g.quaternion,g.scale);(this.P.bones[n]||this.loose[n]).add(g);return this.hold[n]=g}
  /* a finished shape on him. One that belongs to a single bone just rides on it, which costs less */
  put(slot,geo,mat,soft){const B=geo.attributes.skinIndex.array,W=geo.attributes.skinWeight.array;let b=B[0],one=true;for(let i=0;i<W.length&&one;i+=4)if(W[i]<.999||B[i]!==b)one=false;let m;if(one){geo.deleteAttribute('skinIndex');geo.deleteAttribute('skinWeight');m=new THREE.Mesh(geo,mat);this.holder(Form.NAMES[b]).add(m)}else{m=new THREE.SkinnedMesh(geo,mat);m.bind(this.skel,new THREE.Matrix4());m.frustumCulled=false;this.P.root.add(m)}m.castShadow=m.receiveShadow=true;(this.pieces[slot]=this.pieces[slot]||[]).push({slot,mesh:m,bone:one?Form.NAMES[b]:null,soft});return m}
  clear(k){for(const m of this.slots[k]||[]){m.parent&&m.parent.remove(m);m.traverse(o=>{if(!o.geometry)return;o.geometry.dispose();for(const M of [].concat(o.material)){if(!M||M===hard()||M.userData.shared)continue;for(const t of ['map','normalMap','alphaMap']){const q=M[t];if(!q||q.userData&&q.userData.keep)continue;q.dispose();/* hand the painted sheet back at once: phones only allow so much of it */const c=q.image;if(c&&c.getContext)c.width=c.height=0}M.dispose()}})}this.slots[k]=[];this.pieces[k]=[]}
  make(k,S,x){const q=find(k,S[k]);if(!q[2]&&!q[3])return null;Form.alt=S[k+'M'];Wear.slim=x.slim||1;Wear.tuck=x.tuck||0;Wear.boot=x.boot||0;const B=new Bits();let d=null,pat=0;const see=new Proxy(S,{get:(o,n)=>{if(n===k+'P')pat=1;return o[n]}});try{d=q[2]&&k!=='hair'?q[2](see,B,x):{L:[]}}finally{Form.alt='';Wear.slim=1;Wear.tuck=0;Wear.boot=0}d.takesP=pat;d.soft=d.L.length>0||!!d.hand;
    const out=this.slots[k],add=(m)=>{out.push(m);return m};
    if(k==='bottom'){d.leg=Wear.legNow;Wear.legNow=null}if(k==='shoes'&&x.leg){Wear.inLeg(d.L,x.leg);Wear.inLeg(B.L,x.leg)}
    if(d.hand)d.L.push(...this.hands(d.hand));if(d.L.length){const m=add(this.put(k,join(d.L),d.m,1));if(d.m.alphaTest)m.customDepthMaterial=undefined}
    if(B.L.length)add(this.put(k,join(B.L),hard(),0));
    const head=()=>this.holder('head_1');
    if(d.lens){const m=new THREE.Mesh(d.lens,d.lm);m.renderOrder=d.flat?1:4;head().add(add(m))}
    if(d.glow){const m=new THREE.Mesh(d.glow.g,new THREE.MeshStandardMaterial({color:0x100c10,emissive:d.glow.c,emissiveIntensity:d.glow.i}));head().add(add(m))}
    for(const [b,o] of d.add||[])this.holder(b).add(add(o));
    const wool=k==='hair'?q[2]:q[3];if(wool){const L=new Locks();wool(L);d.cap=L.hairline;const C=S[k+'C'],g=L.geo(k==='hair'&&x.under),m=new THREE.Mesh(g,yarnMat(C[0],C[1]));m.castShadow=m.receiveShadow=true;head().add(add(m));d.sway=m.material.userData.u;(this.pieces[k]=this.pieces[k]||[]).push({slot:k,mesh:m,bone:'head_1',soft:1})}
    return d}
  /* gloves are his own hands, a little bigger */
  hands(off){const K=this.P.skin,out=[];if(!K)return out;for(const side of [1,-1]){const map=new Map(),G={P:[],N:[],U:[],M:[],C:[],B:[],W:[],I:[]},b=IX[side>0?'l_elbow_1':'r_elbow_1'],p=new V3(),n=new V3();const at=(i)=>{if(map.has(i))return map.get(i);const s=K.val[i],k=off*smooth(WR-.045,WR+.01,s);p.fromArray(K.pos,i*3);n.fromArray(K.nor,i*3);p.addScaledVector(n,k);ease(p,side,1);const c=cos(Form.EASE),z=-side*sin(Form.EASE),x=n.x;n.x=x*c-n.y*z;n.y=x*z+n.y*c;const a=Math.atan2(K.nor[i*3+2],K.nor[i*3+1]);G.P.push(p.x,p.y,p.z);G.N.push(n.x,n.y,n.z);G.U.push(a/TAU+.5,cl((s-WR)/.30,.0,.90));G.M.push(a*.085,s);G.C.push(1,1,1);G.B.push(b,0,0,0);G.W.push(1,0,0,0);map.set(i,G.P.length/3-1);return G.P.length/3-1};
      const I=K.index;for(let i=0;i<I.length;i+=3){const a=I[i],c=I[i+1],d=I[i+2];if(K.zone[a]!==1||K.zone[c]!==1||K.zone[d]!==1||K.pos[a*3]*side<0)continue;if(Math.min(K.val[a],K.val[c],K.val[d])<WR-.05)continue;G.I.push(at(a),at(c),at(d))}out.push(G)}return out}
  /* make a slot again only if something it depends on changed */
  run(k,dep,f){const q=JSON.stringify(dep);if(this.keys[k]===q)return false;this.keys[k]=q;this.clear(k);this.defs[k]=f()||null;return true}
  own(S,k){return[S[k],S[k+'C'],S[k+'P'],S[k+'M']]}
  set(S){this.S=S;let ch=false;const D=this.defs,go=(k,x,...dep)=>{if(this.run(k,[...this.own(S,k),...dep],()=>this.make(k,S,x)))ch=true;return D[k]};
    const J=go('jacket',{}),cover=!!J&&!J.sleeveless,bib=S.bottom==='dungarees',T=go('top',{under:cover,slim:J?.58:1,tuck:bib?1:0},S.print,cover,!!J,bib),thin=J?.58:1;
    const to=T?T.off*grow*thin:0,hasLegs=S.bottom!=='none',tall=['boots','wellies','cowboy'].includes(S.shoes),Bt=go('bottom',{o:to,tuck:T&&!bib&&!T.skirt?1:0,boot:tall},bib&&to,!!T,tall);
    const o=Math.max(.004,to+.004,J?J.off*grow:0,bib?to+.020:0),h=Math.max(hasLegs?.024:.006,to+.006,J?J.off*grow*.95:0),x={o:+o.toFixed(3),h:+h.toFixed(3)};
    const Sh=go('shoes',{leg:Bt&&Bt.leg},Bt&&Bt.leg?S.bottom:0,tall),Hd=go('hands',{});go('neck',x,x.o);go('waist',x,x.h);go('back',x,x.o);
    const sits=['phones','cat','bear','bunny','flowers','halo'].includes(S.hat)&&S.hair,Ht=go('hat',{},sits);go('hair',{under:Ht&&Ht.under},S.hat!=='none'&&S.hat);go('specs',{},S.hair,S.hat);go('stache',{});go('nose',{skin:this.skin},S.noseC.includes('skin')&&this.skin);go('cheeks',{});
    /* a sock where the shin would show */
    const bare=!Bt||Bt.skirt||(Bt.c.l||0)>.2,sock=Sh&&Sh.sock&&bare?Sh.sock:null;if(this.run('sock',[sock,S.shoesC[1]],()=>{if(!sock)return null;const G=shell(IX,(u,w,p)=>{const y=mix(.15,.285,w);legP(y,u*TAU,.011+.004*sin(w*PI),p);return wLeg(y)},24,8,{th:.008,size:[.72,.14],v0:false}),m=fabric(canvas(16,128,(g)=>{g.fillStyle=sock;g.fillRect(0,0,16,128);g.fillStyle=S.shoesC[1];g.fillRect(0,22,16,16);g.fillRect(0,50,16,16)}),'rib');this.slots.sock.push(this.put('shoes',join([G,mirror(G)]),m,1));return{}}))ch=true;
    /* what of him is out of sight */
    const c={t:[],a:0,l:9,f:0,h:0};for(const q of [T,Bt])if(q&&q.c){if(q.c.t)c.t.push([Y(q.c.t[0]),Y(q.c.t[1])]);if(q.c.a)c.a=Math.max(c.a,Sl(q.c.a));if(q.c.l!==undefined)c.l=Math.min(c.l,q.c.l)}if(cover)c.a=Math.max(c.a,Sl(.345));if(Sh&&Sh.c.f)c.f=Sh.c.f;if(Hd&&Hd.c)c.h=Hd.c.h;c.z=T||S.bottom==='dungarees'||['poncho','waist','blazer'].includes(S.jacket)||!['none','cape','ruff','choker'].includes(S.neck)?1:0;
    const Hr=D.hair,on=(p)=>Ht&&Ht.under&&Ht.under(p)>.4||Hr&&Hr.cap&&(()=>{const [a,e]=Form.azel(p);return e>Hr.cap(a)-.03||HANGS.includes(S.hair)&&Math.abs(a)>1.15&&e>-1.25})(),hair=Hr&&Hr.cap&&((p)=>{const [a,e]=Form.azel(p);return e>Hr.cap(a)+.09});if(this.run('hide',[c,S.hat,S.hair],()=>null))this.hide(c,on,hair);
    this.bulk=cover?(S.jacket==='puffer'?.26:.18):T&&T.long?.08:0;this.live_=Object.values(D).filter(d=>d&&d.live);this.sways=Object.values(D).filter(d=>d&&d.sway).map(d=>d.sway);return ch}
  /* leave out every triangle of him that is fully covered. on: what covers a spot on his head */
  hide(c,on,hair){const K=this.P.skin,p0=new V3();if(!K)return;const N=K.zone.length,H=new Uint8Array(N),E=.014;for(let i=0;i<N;i++){const z=K.zone[i],q=K.val[i];H[i]=z===3?(hair&&hair(p0.fromArray(K.pos,i*3))?1:0):z===0?(c.t.some(([a,b])=>q>a+E&&q<b-E)?1:0):z===1?(q<c.a-E||c.h&&q>WR-.01?1:0):z===2?(q>c.l+E*1.5||q<c.f-E?1:0):0}
    const p=new V3();for(const q of K.bits){const z=q.zone,w=q.val;let h;if(q.zip)h=c.z;else if(z===0)h=c.t.some(([a,b])=>w>a-.012&&w<(c.a&&Math.abs(q.c[0])>.10&&b>.7?.935:b+.006));else if(z===1)h=w<c.a+.012||c.h&&w>WR-.085;else if(z===2)h=w>c.l-.004||w<c.f+.012;else if(!q.long)h=on(p.fromArray(q.c));else{for(const i of q.v)H[i]=on(p.fromArray(K.pos,i*3))?1:0;continue}for(const i of q.v)H[i]=h?1:0}
    const I=K.index,O=K.geo.index.array;let n=0;for(let i=0;i<I.length;i+=3){const a=I[i],b=I[i+1],d=I[i+2];if(H[a]&&H[b]&&H[d])continue;O[n++]=a;O[n++]=b;O[n++]=d}K.geo.index.needsUpdate=true;K.geo.setDrawRange(0,n);this.hidden=H}
  /* things that trail behind, as springs driven by how he moves. o: {speed, air, mood, move} */
  live(dt,t,o){const f=this.fx,P=this.P,b=P.bones.sternum,h=P.bones.head_1;if(!b)return;const q=this._q||(this._q=[0,0,0,0].map(()=>new V3())),Z=this._z||(this._z=[new THREE.Quaternion()]);
    const sway=(k,bone,pull,stiff,damp,lim)=>{const s=f[k]||(f[k]={x:new V3(),v:new V3(),p:new V3(),on:0});bone.getWorldPosition(q[0]);if(!s.on){s.p.copy(q[0]);s.on=1}q[1].subVectors(q[0],s.p).multiplyScalar(1/Math.max(.008,dt));s.p.copy(q[0]);if(q[1].length()>20)q[1].set(0,0,0);P.root.getWorldQuaternion(Z[0]).invert();q[1].applyQuaternion(Z[0]).clampLength(0,7).multiplyScalar(-pull).sub(s.x);const h2=Math.min(dt,.033);s.v.addScaledVector(q[1],h2*stiff).multiplyScalar(Math.exp(-h2*damp));s.x.addScaledVector(s.v,h2).clampLength(0,lim);return s.x};
    const B=sway('body',b,.10,90,6,.9),H=sway('head',h,.032,130,9,.14),L=this.loose,run=cl((o.speed||0)/3,0,1),w=(a)=>sin(t*a);
    /* the cape lifts behind him when he runs and billows when he drops */
    for(const [n,k] of [['cape_1',.34],['cape_2',.42],['cape_3',.50]]){const i=+n[5];L[n].rotation.set(cl(-B.z*k*1.5-(B.y>0?B.y*k*1.4:0),-.10,.95)+run*.05*w(9-i)+.020*w(1.3+i*.3),0,cl(B.x*k,-.4,.4)+.02*w(1.1+i*.4))}
    const wag=o.mood==='happy'||o.mood==='silly'||o.move==='dance'||o.move==='cheer',amp=wag?.34:.11+run*.12,sp=wag?9:2.1+run*5;for(let i=1;i<5;i++)L['tail_'+i].rotation.set(cl(-B.y*.35,-.4,.4)+.04*w(1.7+i*.2)-(o.mood==='sad'?-.20:0),amp*sin(t*sp-i*.55)*(.5+i*.25)+B.x*.35,0);
    for(let i=1;i<3;i++)L['tip_'+i].rotation.set(cl(H.z*-4*i*.7,-.7,.7)+.03*w(1.6),0,cl(H.x*4*i*.7,-.7,.7)+.03*w(1.2));
    for(const s of ['l','r'])L[s+'_ear'].rotation.set(cl(H.z*-4.5-H.y*3,-.8,.8)+.03*w(1.5),0,cl(H.x*4.5,-.6,.6)+(s==='l'?-1:1)*(.02*w(1.9)+H.y*2));
    for(const u of this.sways||[])u.sway.value.copy(H);o.sway=H;for(const d of this.live_)d.live(dt,t,o)}
  drop(){for(const k in this.slots)this.clear(k);this.keys={};this.defs={}}
}
return{SLOTS,LIST,BARE,fresh,find,copy,tidy,Rail};
})();
