/* Light in the pod. Where light lands was worked out ahead of time and saved in light/, kept apart by where
   it comes from: the strip round the window, the strip along the floor, the strip on the arch, the lamp, and
   the windows. A mood is then just five colours, so changing it costs nothing. If those files cannot be
   loaded the pod keeps its plain lights. */
window.Glow=(()=>{'use strict';
const {clamp:cl,lerp:mix,smooth,V3,canvas,rng}=Kit,PI=Math.PI,VS=THREE.ShaderChunk;
const LAMP=[0,5.38,-1.1],BOX={x0:-6,x1:6,y0:.12,y1:5.6,z0:-4.55,z1:5.2,n:[13,6,10]};
const dot3=()=>{const t=new THREE.Data3DTexture(new Uint16Array(4),1,1,1);t.type=THREE.HalfFloatType;t.format=THREE.RGBAFormat;t.minFilter=t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t};
const C=[0,1,2,3,4].map(()=>new THREE.Color(0,0,0)),U={uGO:{value:0},uGC:{value:C},tGA:{value:null},tGB:{value:null},uV0:{value:dot3()},uV1:{value:dot3()},uV2:{value:dot3()},uVa:{value:new V3()},uVb:{value:new V3(1,1,1)},uGS:{value:1}};

/* ---------- every lit surface: fixed ones read the saved light, moving ones look it up where they are ---------- */
VS.shadowmap_pars_vertex+=`
#ifdef GLOW_MAP
attribute vec2 aLU;varying vec2 vLU;
#endif
#ifdef GLOW_VERT
attribute vec4 aL;attribute float aK;varying vec4 vL;varying float vK;
#endif`;
VS.shadowmap_vertex+=`
#ifdef GLOW_MAP
vLU=aLU;
#endif
#ifdef GLOW_VERT
vL=aL;vK=aK;
#endif`;
VS.lights_pars_begin+=`
uniform float uGO,uGS;uniform vec3 uGC[5],uVa,uVb;uniform mediump sampler3D uV0,uV1,uV2;
#ifdef GLOW_MAP
varying vec2 vLU;uniform sampler2D tGA,tGB;
void glowAt(out vec3 s,out float l,out float w){vec3 a=texture2D(tGA,vLU).rgb,b=texture2D(tGB,vLU).rgb;s=a*a*8.;l=b.r*b.r*8.;w=b.g*b.g*8.;}
#endif
#ifdef GLOW_VERT
varying vec4 vL;varying float vK;
void glowAt(out vec3 s,out float l,out float w){s=vL.rgb;l=vL.a;w=vK;}
#endif
vec3 glowVol(vec3 p,vec3 n){vec3 q=(p-uVa)*uVb;vec4 a=texture(uV0,q),b=texture(uV1,q),c=texture(uV2,q);return max(vec3(0.),a.rgb*.886227+1.023328*(vec3(a.a,b.rg)*n.y+vec3(b.ba,c.r)*n.z+c.gba*n.x));}`;
{const all=VS.lights_fragment_begin,i=all.indexOf('IncidentLight directLight;'),head=all.slice(0,i),tail=all.slice(i),end='#endif\n#if defined( RE_IndirectSpecular )';if(i<0||!tail.includes(end))console.warn('light code has moved');
VS.lights_fragment_begin=head+`
#if defined(GLOW_MAP)||defined(GLOW_VERT)
float gs=1.;
#if defined(USE_SHADOWMAP)&&NUM_SPOT_LIGHT_SHADOWS>0
{SpotLightShadow q=spotLightShadows[0];gs=getShadow(spotShadowMap[0],q.shadowMapSize,q.shadowIntensity,q.shadowBias,q.shadowRadius,vSpotLightCoord[0]);}
#endif
vec3 gA;float gL,gW;glowAt(gA,gL,gW);vec3 iblIrradiance=vec3(0.);
vec3 irradiance=(uGC[0]*gA.r+uGC[1]*gA.g+uGC[2]*gA.b)*mix(1.,gs,.34*uGS)+uGC[3]*gL*mix(1.,gs,.90*uGS)+uGC[4]*gW*mix(1.,gs,.38*uGS)+(uGC[0]+uGC[1]+uGC[2]+uGC[3]+uGC[4])*.065;
float gO=clamp(dot(irradiance,vec3(.5))+.12,0.,1.);vec3 radiance=vec3(0.),clearcoatRadiance=vec3(0.);
#else
`+tail.replace(end,'\tif(uGO>0.)irradiance+=glowVol(((vec4(geometryPosition,1.)-viewMatrix[3])*viewMatrix).xyz,transformNormalByInverseViewMatrix(geometryNormal,viewMatrix))*uGO;\n'+end)+'\n#endif\n'}
{const k='iblIrradiance += getIBLIrradiance( geometryNormal );',m=VS.lights_fragment_maps;if(!m.includes(k))console.warn('reflection code has moved');VS.lights_fragment_maps=m.replace(k,'iblIrradiance += getIBLIrradiance( geometryNormal )*max(0.,1.-uGO);')+`
#if defined(GLOW_MAP)||defined(GLOW_VERT)
radiance*=gO;clearcoatRadiance*=gO;iblIrradiance=vec3(0.);
#endif`}
/* hand the shared numbers to every material, whatever else that material changes about its own drawing */
{const M=THREE.Material.prototype,own=new WeakMap(),none=()=>{};Object.defineProperty(M,'onBeforeCompile',{configurable:true,get(){const f=own.get(this)||none;if(f.wrapped)return f;let w=f['~w'];if(!w){w=function(s,r){if(!this||!this.isShaderMaterial)Object.assign(s.uniforms,U);return f.call(this,s,r)};w.wrapped=true;w.toString=()=>f.toString();f['~w']=w}return w},set(f){own.set(this,f)}})}

/* ---------- moods ---------- */
/* each: colour and strength of window strip, floor strip, arch strip, lamp, windows; then how bright the view, reflections, dust and glow are */
const MOODS=[
  ['day','Day',{a:['#ffd9b0',0],b:['#ffd9b0',0],c:['#fff0dc',.85],l:['#ffd6a0',.80],w:['#fff2df',2.0],view:1,env:.60,fill:.60,rim:.40,ex:1.14,bloom:.17,fog:'#2a2118',vig:.12,air:1.0}],
  ['cozy','Cozy',{a:['#ff7a34',1.6],b:['#ff6a2a',.20],c:['#c79bff',.62],l:['#ffbd80',1.5],w:['#7f98ff',.62],view:.42,tint:'#b59cff',env:.60,fill:.55,rim:1.1,ex:1.36,bloom:.44,fog:'#160f16',vig:.30,air:1.35}],
  ['neon','Neon',{a:['#ff2a5c',3.2],b:['#10d2e6',1.5],c:['#7a5cff',1.55],l:['#ffa858',.42],w:['#6a7cff',.26],view:.40,tint:'#7468ee',env:.75,fill:.62,rim:1.7,ex:1.40,bloom:.55,fog:'#100a1c',vig:.30,air:1.5}],
  ['moon','Moonlight',{a:['#7fb0ff',.35],b:['#4f8cff',.40],c:['#86a4ff',.75],l:['#ffb871',.75],off:1,w:['#86a8ff',1.7],view:.85,tint:'#4a74ee',env:.65,fill:.50,rim:1.5,ex:1.40,bloom:.38,fog:'#0a1020',vig:.32,air:1.4}],
  ['party','Party',{a:['#ff3f8a',3.0],b:['#ffd23f',1.5],c:['#3fa8ff',1.6],l:['#ffae5e',.10],w:['#7a5cff',.24],view:.40,tint:'#7f68ee',env:.75,fill:.62,rim:1.7,ex:1.40,bloom:.58,fog:'#120a20',vig:.28,air:1.5,party:1}]];
const DRESS=new Set(['custom','costumes','materials']),NIGHT=new Set(['lake','city','snow','moon']),TINT={room:'#ffffff',lake:'#7f9fe0',desert:'#ffa070',city:'#c07ae0',snow:'#7fe0d0',beach:'#f2f8ff',moon:'#a0b0d0'};
const now={c:[0,1,2,3,4].map(()=>new THREE.Color(0,0,0)),view:1,env:.5,fill:.5,rim:.4,ex:1.2,bloom:.3,vig:.1,air:1,t:0};let goal=null,on=false,glows=[],L=null,spot=null,rim=null,strips=[],late=0,moving=1,shot=0;
const MIN=[2.6,1.3,1.1];const moodOf=(id)=>(MOODS.find(m=>m[0]===id)||MOODS[1]);
const col=(h,k,out)=>out.set(h).multiplyScalar(k);
/* what the room should look like for the saved choices */
function aim(){const m=moodOf(S.light)[2],own=S.strips||{},lamp=S.lamp&&!S.dim,view=TINT[S.view]||'#ffffff',g={...m,c:[]};for(const [i,k] of ['a','b','c','l','w'].entries()){const q=new THREE.Color();col(own[k]||m[k][0],own[k]?Math.max(m[k][1],MIN[i]):m[k][1]*(k==='l'?(lamp?1:0):1),q);if(k==='w')q.multiply(new THREE.Color(view));g.c.push(q)}
  /* the lamp turned off in a lamp-lit mood leaves a little light behind, so nobody stands in the dark */
  if(!lamp&&!m.off&&m.l[1]>.5)for(const i of [0,1,2])g.c[i].multiplyScalar(1.25);g.v=NIGHT.has(S.view)?mix(m.view,1,.72):m.view;g.tn=new THREE.Color(m.tint||'#ffffff');/* the painted side panels */g.sd=g.tn.clone().multiplyScalar(m.view);if(S.view!=='room')g.tn.lerp(new THREE.Color(1,1,1),.65);goal=g;moving=1}

/* ---------- the parts that never move ---------- */
const flat=[],fixed=[];let ATLAS=1024,HIGH=0;const res=(o,x0,x1,y0,y1,r,hole)=>({o,x0,x1,y0,y1,w:Math.round((x1-x0)*r),h:Math.round((y1-y0)*r),hole});
/* carpet: small loops of wool, seamless, in whatever colour the floor is */
function carpet(c){return canvas(512,512,(g,w,h)=>{const r=rng(5),b=new THREE.Color(c);g.fillStyle=c;g.fillRect(0,0,w,h);const at=(x,y,f)=>{for(const dx of [0,-w,w])for(const dy of [0,-h,h])if(x+dx>-60&&x+dx<w+60&&y+dy>-60&&y+dy<h+60)f(x+dx,y+dy)};for(let i=0;i<34;i++){const x=r()*w,y=r()*h,R=50+r()*90,k=r()<.5?'0,0,0':'255,246,225';at(x,y,(X,Y)=>{const q=g.createRadialGradient(X,Y,0,X,Y,R);q.addColorStop(0,`rgba(${k},.045)`);q.addColorStop(1,`rgba(${k},0)`);g.fillStyle=q;g.fillRect(X-R,Y-R,R*2,R*2)})}for(let i=0;i<9000;i++){const x=r()*w,y=r()*h,l=r();g.strokeStyle=l<.5?`rgba(0,0,0,${.05+r()*.10})`:`rgba(255,248,230,${.03+r()*.08})`;g.lineWidth=1.6;g.beginPath();g.arc(x,y,1.6+r()*1.4,r()*6,r()*6+2.6);g.stroke()}void b})}
function shapeUp(){
  /* the floor used to stop short of the back wall and end in front of you; now it runs from wall to camera */
  const F=(x,z)=>[x,-z],P=[[-4.6,-4.72],[-7.2,2.45],[-7.2,9.6],[7.2,9.6],[7.2,2.45],[4.6,-4.72]].map(([x,z])=>F(x,z)),sh=new THREE.Shape();sh.moveTo(...P[0]);P.slice(1).forEach(p=>sh.lineTo(...p));sh.closePath();const fg=new THREE.ShapeGeometry(sh),uv=fg.attributes.uv,q=fg.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,q.getX(i)/2.1,q.getY(i)/2.1);floor.geometry.dispose();floor.geometry=fg;
  props.lamp.traverse(o=>{const q=o.geometry&&o.geometry.parameters;if(!q||o.geometry.type!=='SphereGeometry')return;if(q.radius>.3){o.rotation.x=0;o.position.y=-.60;o.scale.set(1,.92,1);props.shade=o}else{o.position.y=-.60;o.scale.setScalar(.86);props.lampBulb=o}});
  const {pts,arc}=paths();const glow=(i,geo)=>{const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xffffff,fog:false}));m.name='strip'+i;m.castShadow=m.receiveShadow=false;pod.add(m);strips.push({m,i})};
  const tube=(p,closed,n,r=.026)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p,closed,'catmullrom',.1),n,r,6,closed);glow(0,tube(pts.a,true,120));for(const p of pts.b)glow(1,tube(p,false,Math.max(2,Math.round(p[0].distanceTo(p[p.length-1])*3)),.022));glow(2,tube(arc,false,90,.03))}
function paths(){const rr=(w,h,r,z,cy)=>{const p=[],x=w/2,y=h/2;for(const [cx,cy2,a0] of [[x-r,-y+r,-PI/2],[x-r,y-r,0],[-x+r,y-r,PI/2],[-x+r,-y+r,PI]])for(let i=0;i<=8;i++){const a=a0+i/8*PI/2;p.push(new V3(cx+Math.cos(a)*r,cy+cy2+Math.sin(a)*r,z))}return p};
  const a=rr(6.05,4.40,.70,-4.585,2.95),b=[[new V3(-3.44,.372,-4.525),new V3(3.44,.372,-4.525)]];for(const s of [-1,1])b.push([new V3(s*3.47,.372,-4.44),new V3(s*5.95,.372,2.36)]);
  const arc=new THREE.CatmullRomCurve3([[-5.83,.05],[-5.78,3.36],[-3.50,5.09],[0,5.62],[3.50,5.09],[5.78,3.36],[5.83,.05]].map(([x,y])=>new V3(x,y,2.27))).getPoints(60);return{pts:{a,b},arc}}
/* sort the room into flat pieces, which get a patch of the light picture, and the rest, which is lit at its corners */
function sortOut(){
  pod.updateMatrixWorld(true);const skip=new Set([props.lamp,props.bulb,props.plant,props.bunting,...props.planets]),inSkip=(o)=>{while(o&&o!==pod){if(skip.has(o))return true;o=o.parent}return false};
  const hole=(cx,cy,w,h)=>[cx-w/2,cx+w/2,cy-h/2,cy+h/2];flat.push(res(floor,-7.3,7.3,-9.7,4.8,34),res(wall,-3.62,3.62,0,6,40,hole(0,2.95,5.7,4.05)));
  for(const o of surfaces)if(o!==wall&&o!==floor&&o.material===wallMat)flat.push(res(o,-3.84,3.84,0,5.86,38,hole(0,2.9,7.544-1.15,3.95)));flat.push(res(ceiling,-6.2,6.2,-3.8,3.8,18));
  let x=1,y=1,row=0;for(const p of flat.slice().sort((a,b)=>b.h-a.h||b.w-a.w)){if(x+p.w+2>ATLAS){x=1;y+=row+2;row=0}p.x=x;p.y=y;x+=p.w+2;row=Math.max(row,p.h)}HIGH=y+row+1;
  const F=new Set(flat.map(p=>p.o));pod.traverse(o=>{if(!o.isMesh||F.has(o)||o===rug||o.name.startsWith('strip')||inSkip(o)||!o.material.isMeshStandardMaterial)return;
    /* long boxes need corners along their length for light to change over them */
    const q=o.geometry.parameters;if(o.geometry.type==='BoxGeometry'&&Math.max(q.width,q.height,q.depth)>.6){const n=(v)=>Math.max(1,Math.min(40,Math.round(v/.22)));o.geometry.dispose();o.geometry=new THREE.BoxGeometry(q.width,q.height,q.depth,n(q.width),n(q.height),n(q.depth))}fixed.push(o)})}
/* where a spot on a flat piece is in the light picture */
const spotOn=(p,x,y)=>[(p.x+.5+cl((x-p.x0)/(p.x1-p.x0),0,1)*(p.w-1))/ATLAS,(p.y+.5+cl((y-p.y0)/(p.y1-p.y0),0,1)*(p.h-1))/ATLAS];
const mapped=(geo,p,f)=>{const a=geo.attributes.position,o=new Float32Array(a.count*2);for(let i=0;i<a.count;i++){const [u,v]=f?f(a.getX(i),a.getY(i),a.getZ(i)):spotOn(p,a.getX(i),a.getY(i));o[i*2]=u;o[i*2+1]=v}geo.setAttribute('aLU',new THREE.BufferAttribute(o,2))};
const use=(m,k)=>{m.defines=Object.assign({},m.defines,{[k]:''});m.needsUpdate=true};

/* ---------- loading ---------- */
let P0=null;const pic=(u)=>new Promise((ok,no)=>new THREE.TextureLoader().load(u,t=>{t.flipY=false;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;ok(t)},undefined,()=>no(new Error('no '+u))));
let files=null;const fetchAll=()=>files||(files=Promise.all([fetch('assets/play/light/light.bin').then(r=>{if(!r.ok)throw new Error('no light');return r.arrayBuffer()}),pic('assets/play/light/a.webp'),pic('assets/play/light/b.webp')]));fetchAll().catch(()=>{});
async function load(){
  const [b,ta,tb]=await fetchAll(),h=new Uint32Array(b,0,4);let n=0;for(const o of fixed)n+=o.geometry.attributes.position.count;if(h[0]!==n)throw new Error('light does not match the room: '+h[0]+' '+n);
  const V=new Uint8Array(b,16,n*5);let v0=0;for(const o of fixed){const c=o.geometry.attributes.position.count,A=new Float32Array(c*4),K=new Float32Array(c),q=(i)=>{const x=V[i]/255;return x*x*8};for(let i=0;i<c;i++){const k=(v0+i)*5;for(let e=0;e<4;e++)A[i*4+e]=q(k+e);K[i]=q(k+4)}o.geometry.setAttribute('aL',new THREE.BufferAttribute(A,4));o.geometry.setAttribute('aK',new THREE.BufferAttribute(K,1));v0+=c}
  P0=new Float32Array(b,16+Math.ceil(n*5/4)*4,BOX.n[0]*BOX.n[1]*BOX.n[2]*20);U.tGA.value=ta;U.tGB.value=tb;return h}
/* light in the air, for everything that moves */
let vol=null;function air(){const [nx,ny,nz]=BOX.n,N=nx*ny*nz;if(!vol){vol=[0,1,2].map(()=>{const t=new THREE.Data3DTexture(new Uint16Array(N*4),nx,ny,nz);t.type=THREE.HalfFloatType;t.format=THREE.RGBAFormat;t.minFilter=t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=t.wrapR=THREE.ClampToEdgeWrapping;t.unpackAlignment=1;return t});U.uV0.value=vol[0];U.uV1.value=vol[1];U.uV2.value=vol[2];const s=['x','y','z'].map((k,i)=>[BOX[k+0],BOX[k+1],BOX.n[i]]);s.forEach(([a,b,n],i)=>{const step=(b-a)/(n-1);U.uVa.value.setComponent(i,a-step/2);U.uVb.value.setComponent(i,1/(step*n))})}
  /* people and things keep more of their own colour than the walls do: their soft light is only part tinted, the edge light stays vivid */
  const soft=C.map(c=>{const l=c.r*.30+c.g*.50+c.b*.20;return[mix(c.r,l*1.12,.86),mix(c.g,l,.86),mix(c.b,l*.80,.86)]}),H=THREE.DataUtils.toHalfFloat,D=vol.map(t=>t.image.data),q=new Float32Array(12);for(let i=0;i<N;i++){const o=i*20;q.fill(0);for(let m=0;m<4;m++)for(let k=0;k<5;k++){const e=P0[o+m*5+k],c=soft[k];q[m*3]+=e*c[0];q[m*3+1]+=e*c[1];q[m*3+2]+=e*c[2]}
    /* light from one side only would go below zero on the far side, so keep it gentler than that */
    for(let e=0;e<3;e++){const l=Math.hypot(q[3+e],q[6+e],q[9+e]),x=q[e]*.60;if(l>x){const s=x/Math.max(1e-6,l);q[3+e]*=s;q[6+e]*=s;q[9+e]*=s}}
    for(let e=0;e<12;e++)D[e>>2][i*4+(e&3)]=H(q[e])}vol.forEach(t=>{t.needsUpdate=true})}

/* ---------- turning it on ---------- */
let views=null,sheen=null,caust=null;
function start(){
  U.uGO.value=1;on=true;for(const p of flat){mapped(p.o.geometry,p);use(p.o.material,'GLOW_MAP');p.o.receiveShadow=true;p.o.castShadow=false}
  {const p=flat[0];rug.updateMatrixWorld(true);const v=new V3();mapped(rug.geometry,p,(x,y,z)=>{v.set(x,y,z).applyMatrix4(rug.matrixWorld);return spotOn(p,v.x,-v.z)});use(rug.material,'GLOW_MAP');rug.castShadow=false}
  for(const m of new Set(fixed.map(o=>o.material)))use(m,'GLOW_VERT');
  /* the painted-on corner shadows and the old lamps are no longer needed */
  pod.children.forEach(o=>{if(o.isMesh&&o.material.map===aoTex)o.visible=false});scene.children.forEach(o=>{if(o.isHemisphereLight)o.visible=false});[key,warm,cool].forEach(l=>{l.visible=false;l.castShadow=false});
  spot=new THREE.SpotLight(0xffffff,0,0,1.02,.5,2);spot.position.set(...LAMP);spot.target.position.set(LAMP[0],0,LAMP[2]);const s=TIER==='high'?2048:TIER==='med'?1536:768;spot.castShadow=true;spot.shadow.mapSize.set(s,s);spot.shadow.camera.near=.9;spot.shadow.camera.far=9;spot.shadow.bias=-.0009;spot.shadow.normalBias=.03;spot.shadow.radius=TIER==='high'?6:4;scene.add(spot,spot.target);
  rim=new THREE.DirectionalLight(0xffffff,0);rim.position.set(-.35,2.6,-6);scene.add(rim);fill.position.set(2.2,2.6,8);renderer.shadowMap.type=THREE.PCFShadowMap;
  views=[...surfaces.filter(o=>o!==centerGlass&&o.material.isMeshBasicMaterial).map(o=>o.material)];pod.children.forEach(o=>{if(o.isMesh&&o.material.isMeshBasicMaterial&&o.material.map&&Math.abs(o.position.z+6.05)<.01)views.push(o.material)});
  if(props.cone){const m=props.cone.material;m.uniforms.uK={value:1};m.uniforms.uC={value:new THREE.Color(1,.8,.52)};m.fragmentShader=m.fragmentShader.replace('uniform float uTime;','uniform float uTime;uniform float uK;uniform vec3 uC;').replace('vec3(1.,.8,.52)*a','uC*a*uK');m.needsUpdate=true}
  /* window light moving on the carpet follows the windows */caust=fxMats.find(m=>m.fragmentShader.includes('caust('))||null;if(caust){caust.uniforms.uK={value:1};caust.uniforms.uC={value:new THREE.Color(1,.82,.55)};caust.fragmentShader=caust.fragmentShader.replace('uniform float uTime;','uniform float uTime;uniform float uK;uniform vec3 uC;').replace('vec3(1.,.82,.55)*v*mask*.20','uC*v*mask*.20*uK');caust.needsUpdate=true}
  /* the shine across the window glass fades with the view too */sheen=pod.children.find(o=>o.isMesh&&o.material.isShaderMaterial&&Math.abs(o.position.z+4.655)<.002);if(sheen){sheen=sheen.material;sheen.uniforms.uK={value:1};sheen.fragmentShader=sheen.fragmentShader.replace('void main(){','uniform float uK;void main(){').replace('vec3(.75,.86,1.)*a','vec3(.75,.86,1.)*a*uK');sheen.needsUpdate=true}
  /* little lamps outside the window dim with the view */pod.traverse(o=>{const m=o.isMesh&&o.material;if(m&&m.emissive&&m.emissiveIntensity>.5&&o!==props.lampBulb&&o!==props.shade&&o.getWorldPosition(new V3()).z<-4.8)glows.push([m,m.emissiveIntensity])});
  dust();grade();aim();for(let i=0;i<5;i++)now.c[i].copy(goal.c[i]);Object.assign(now,{view:goal.v,env:goal.env,fill:goal.fill,rim:goal.rim,ex:goal.ex,bloom:goal.bloom,vig:goal.vig,air:goal.air});now.tn=goal.tn.clone();now.sd=goal.sd.clone();now.fog=new THREE.Color(goal.fog);put(true)}
/* soft round specks in place of little squares */
function dust(){const c=canvas(64,64,(g)=>{const q=g.createRadialGradient(32,32,0,32,32,32);q.addColorStop(0,'rgba(255,255,255,1)');q.addColorStop(.35,'rgba(255,255,255,.55)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,64,64)}),t=new THREE.CanvasTexture(c);for(const p of [motes,sparkles]){p.material.map=t;p.material.blending=THREE.AdditiveBlending;p.material.size*=1.25;p.material.needsUpdate=true}}
/* a little contrast, colour and darker corners at the very end */
let G=null;function grade(){if(!composer)return;const o=composer.passes[composer.passes.length-1];G={uG:{value:new THREE.Vector4(1.04,1.05,.1,.018)},uGT:{value:0}};Object.assign(o.uniforms,G);o.material.fragmentShader=o.material.fragmentShader.replace('void main() {','uniform vec4 uG;uniform float uGT;void main() {').replace(/}\s*$/,`{vec3 c=gl_FragColor.rgb;float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,uG.y);c=mix(c,c*c*(3.-2.*c),(uG.x-1.)*4.);vec2 q=vUv-.5;c*=1.-uG.z*smoothstep(.10,.75,dot(q,q)*1.7);c+=(fract(sin(dot(gl_FragCoord.xy+uGT,vec2(12.9898,78.233)))*43758.5453)-.5)*uG.w;gl_FragColor.rgb=c;}}`);o.material.needsUpdate=true}
/* put the present colours on everything */
const w0=new THREE.Color();
function put(all){
  const st=stage*stage*(3-2*stage);for(let i=0;i<5;i++)C[i].copy(now.c[i]).multiplyScalar(1-.45*st);air();for(const {m,i} of strips){const c=now.c[i],k=Math.max(c.r,c.g,c.b,1e-4),p=Math.min(1,k*1.7);/* blue and violet look dimmer to the eye, so they are pushed harder to glow as much */const e=cl(.40/(.2126*c.r/k+.7152*c.g/k+.0722*c.b/k),1,2.7),q=(x)=>.05+p*(Math.pow(x/k,1.4)*1.9*e+.06);m.material.color.setRGB(q(c.r),q(c.g),q(c.b))}
  const l=now.c[3];spot.color.copy(l).multiplyScalar(1/Math.max(1e-4,l.r,l.g,l.b));spot.intensity=Math.max(l.r,l.g,l.b)*LK*(1-.35*st);const a=now.c[0],b=now.c[2];rim.color.setRGB(a.r*.9+now.c[4].r*.5+l.r*.18,a.g*.9+now.c[4].g*.5+l.g*.18,a.b*.9+now.c[4].b*.5+l.b*.18);rim.intensity=now.rim;
  fill.color.setRGB(b.r+l.r*.35+now.c[4].r*.25,b.g+l.g*.35+now.c[4].g*.25,b.b+l.b*.35+now.c[4].b*.25).lerp(w0.setRGB(1,.80,.58),.92).lerp(w0.setRGB(1,.955,.90),st*.88);fill.intensity=now.fill*1.6+st*1.15;U.uGO.value=now.air;
  renderer.toneMappingExposure=now.ex;if(window.__bloom)__bloom.strength=now.bloom;if(G)G.uG.value.z=now.vig;scene.environmentIntensity=now.env;scene.fog.color.copy(now.fog);scene.background.copy(now.fog).multiplyScalar(.7);
  const v=now.view,t=now.tn;for(const m of views)m.color.copy(now.sd);backdrop.material.color.setHex(S.view==='room'?0xd9c8ae:0xffffff);backdrop.material.color.r*=t.r*v;backdrop.material.color.g*=t.g*v;backdrop.material.color.b*=t.b*v;
  if(sheen)sheen.uniforms.uK.value=Math.min(1,v*v*1.1);if(caust){const k=Math.max(now.c[4].r,now.c[4].g,now.c[4].b)*.42;caust.uniforms.uK.value=Math.min(1,k);caust.uniforms.uC.value.copy(now.c[4]).multiplyScalar(.42/Math.max(1e-4,k))}
  if(props.cone){const k=Math.max(l.r,l.g,l.b);props.cone.material.uniforms.uK.value=k*(v<.6?1.5:.9);props.cone.material.uniforms.uC.value.copy(l).multiplyScalar(1/Math.max(1e-4,k))}
  if(props.lampBulb){const k=Math.max(l.r,l.g,l.b);for(const [o,a,b] of [[props.lampBulb,1.15,.03],[props.shade,.035,0]]){o.material.emissive.copy(l).multiplyScalar(1/Math.max(1e-4,k));o.material.emissiveIntensity=k*a+b}}
  for(const [m,i] of glows)m.emissiveIntensity=i*Math.min(1,v*1.15);
  motes.material.color.copy(l).lerp(w0.set('#ffe6c8'),.5);if(all){renderer.shadowMap.needsUpdate=true;shot=2}}
/* reflections: a picture of the room in every direction, taken again when the light settles */
let cube=null,cc=null,pm=null,env=null;function reflect(){const hide=[player,motes,sparkles,...pod.children.filter(o=>o===props.cone)].filter(o=>o.visible);hide.forEach(o=>{o.visible=false});if(!cube){cube=new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});cc=new THREE.CubeCamera(.1,60,cube);cc.position.set(0,1.5,.4);pm=new THREE.PMREMGenerator(renderer)}cc.update(renderer,scene);const t=pm.fromCubemap(cube.texture);if(env)env.dispose();env=t;scene.environment=t.texture;scene.environmentIntensity=now.env;hide.forEach(o=>{o.visible=true})}
let stage=0;let LK=75;const tmp=new THREE.Color(),w1=new THREE.Color(),SHOW=['#ff2a6c','#8a4cff','#18c8ff','#ffa62e','#ff4a3a','#3f6cff'];
function step(dt,t){
  if(!on)return;if(shot>0&&--shot===0)reflect();
  const want=popitOpen&&DRESS.has(popitView)?1:0;if(stage!==want){stage+=cl(want-stage,-dt*2.6,dt*2.6);moving=1}
  if(goal.party){/* slow drift through a few good colours, with a push on each beat */const e=Math.sin(t*3.2)*.5+.5,n=SHOW.length;for(let i=0;i<3;i++){const q=t*.16+i*1.7,j=Math.floor(q),f=smooth(.55,1,q-j);tmp.set(SHOW[j%n]).lerp(w1.set(SHOW[(j+1)%n]),f);goal.c[i].copy(tmp).multiplyScalar(MOODS[4][2]['abc'[i]][1]*(.70+.55*(i===1?1-e:e)))}moving=1}
  if(!moving)return;const k=1-Math.exp(-dt*(goal.party?9:6));let d=0;for(let i=0;i<5;i++){const a=now.c[i],b=goal.c[i];d+=Math.abs(a.r-b.r)+Math.abs(a.g-b.g)+Math.abs(a.b-b.b);a.lerp(b,k)}for(const [q,g] of [['view','v'],['env','env'],['fill','fill'],['rim','rim'],['ex','ex'],['bloom','bloom'],['vig','vig'],['air','air']]){d+=Math.abs(now[q]-goal[g]);now[q]+=(goal[g]-now[q])*k}now.tn.lerp(goal.tn,k);now.sd.lerp(goal.sd,k);now.fog.lerp(w0.set(goal.fog),k);
  if(!goal.party&&d<.004&&(stage===0||stage===1)){moving=0;for(let i=0;i<5;i++)now.c[i].copy(goal.c[i]);put(true)}else put(false)}
/* the first character's model has its triangles wound backwards, so light from the front counted as light from
   behind. Turn them the right way round, once, so lamps fall on the side of him they shine on */
function faceOut(model){model.traverse(o=>{const g=o.isSkinnedMesh&&o.geometry;if(!g||g.userData.out||!g.index)return;g.userData.out=1;const p=g.attributes.position,n=g.attributes.normal,x=g.index,a=new V3(),b=new V3(),c=new V3(),m=new V3();let s=0;for(let i=0;i<x.count;i+=3*Math.max(1,x.count/900|0)){a.fromBufferAttribute(p,x.getX(i));b.fromBufferAttribute(p,x.getX(i+1)).sub(a);c.fromBufferAttribute(p,x.getX(i+2)).sub(a);m.fromBufferAttribute(n,x.getX(i));s+=Math.sign(b.cross(c).dot(m))}if(s>=0)return;for(let i=0;i<x.count;i+=3){const t=x.getX(i+1);x.setX(i+1,x.getX(i+2));x.setX(i+2,t)}x.needsUpdate=true})}
/* choose a mood, or a colour of your own for one strip */
function setMood(id){const m=moodOf(id);S.light=m[0];S.strips={};S.dim=!!m[2].off;/* moonlight starts with the lamp off */if(on)aim()}
function setStrip(k,c){S.strips=Object.assign({},S.strips,{[k]:c});if(on)aim()}
/* light picture spot for a flat sticker lying on a wall or the floor */
function under(p,n){if(!on)return null;const v=new V3(),w=new V3();for(const q of flat){const o=q.o;v.copy(p);o.worldToLocal(v);if(Math.abs(v.z)>.07||v.x<q.x0||v.x>q.x1||v.y<q.y0||v.y>q.y1)continue;if(q.hole&&v.x>q.hole[0]&&v.x<q.hole[1]&&v.y>q.hole[2]&&v.y<q.hole[3])continue;w.copy(n).transformDirection(o.matrixWorld.clone().invert());if(Math.abs(w.z)>.9)return q}return null}
const lay=(geo,m,q)=>{const v=new V3();mapped(geo,q,(x,y,z)=>{v.set(x,y,z).applyMatrix4(m.matrixWorld);q.o.worldToLocal(v);return spotOn(q,v.x,v.y)})};
const soon=(ms)=>new Promise(r=>setTimeout(r,ms));
/* get the drawing code ready before the room is shown, so the first seconds do not stutter */
async function warmUp(){if(!renderer.compileAsync)return;const old=renderer.getRenderTarget();try{renderer.setRenderTarget(composer?composer.readBuffer:null);const p=renderer.compileAsync(scene,camera);renderer.setRenderTarget(old);await Promise.race([p,soon(3000)])}catch(e){renderer.setRenderTarget(old)}}
async function init(){S.light=S.light||'neon';shapeUp();sortOut();try{await Promise.race([load(),soon(6000).then(()=>{throw new Error('light took too long')})]);start();await warmUp()}catch(e){console.warn('plain lights:',e.message);on=false;strips.forEach(q=>{q.m.visible=false})}}
return{MOODS,init,step,faceOut,aim,setMood,setStrip,under,lay,carpet,U,flat,fixed,strips,paths,BOX,LAMP,ATLAS,get HIGH(){return HIGH},get on(){return on},get now(){return now},get goal(){return goal},reflect,shapeUp,sortOut,set LK(v){LK=v},get LK(){return LK},put,air,get spot(){return spot},get rim(){return rim}};
})();
