/* Stickers and decorations on him. A sticker is pressed onto one piece only, his skin or one thing he wears: it is cut
   to that piece's edges and bends with it. Spots are kept in the piece's own resting shape, so they survive any pose. */
window.Decal=(()=>{'use strict';
const {clamp:cl,V3}=Kit,{IX,BONES}=Form,abs=Math.abs,hyp=Math.hypot;
/* the things a sticker can go on: his skin, then every piece he has on */
function targets(P){const L=[];if(P.skin)L.push(P.skin.face||(P.skin.face=skinFace(P)));const R=P.rail;if(R)for(const k in R.pieces)for(const q of R.pieces[k])L.push(q.face||(q.face=clothFace(R,q)));return L}
function skinFace(P){const K=P.skin;return{on:'skin',pos:K.pos,nor:K.nor,ix:K.geo.index.array,si:K.si,sw:K.sw,skel:K.skel,bind:P.bindInv,count:()=>K.geo.drawRange.count,hold:(b)=>K.hold(b)}}
function clothFace(R,q){const a=q.mesh.geometry.attributes;return{on:q.slot,pos:a.position.array,nor:a.normal.array,ix:q.mesh.geometry.index.array,si:q.bone?null:a.skinIndex.array,sw:q.bone?null:a.skinWeight.array,bone:q.bone,skel:R.skel,inside:q.soft&&a.color?a.color.array:null,count:()=>q.mesh.geometry.index.count,hold:(b)=>R.holder(b)}}

/* where every point of a piece is right now, kept for a moment because aiming asks again and again */
const M4=new THREE.Matrix4();function posed(f,now){if(f.at&&now-f.at<70)return f.now;f.at=now;const n=f.pos.length/3,p=f.pos,o=f.now||(f.now=new Float32Array(n*3));
  if(f.bone){const e=f.hold(f.bone).matrixWorld.elements;for(let i=0;i<n*3;i+=3){const x=p[i],y=p[i+1],z=p[i+2];o[i]=e[0]*x+e[4]*y+e[8]*z+e[12];o[i+1]=e[1]*x+e[5]*y+e[9]*z+e[13];o[i+2]=e[2]*x+e[6]*y+e[10]*z+e[14]}return o}
  const B=f.skel.bones,T=f.mats||(f.mats=B.map(()=>new Float32Array(16)));B.forEach((b,i)=>M4.multiplyMatrices(b.matrixWorld,f.skel.boneInverses[i]).toArray(T[i]));
  for(let i=0;i<n;i++){const x=p[i*3],y=p[i*3+1],z=p[i*3+2];let X=0,Y=0,Z=0;for(let c=0;c<4;c++){const w=f.sw[i*4+c];if(!w)continue;const e=T[f.si[i*4+c]];X+=w*(e[0]*x+e[4]*y+e[8]*z+e[12]);Y+=w*(e[1]*x+e[5]*y+e[9]*z+e[13]);Z+=w*(e[2]*x+e[6]*y+e[10]*z+e[14])}o[i*3]=X;o[i*3+1]=Y;o[i*3+2]=Z}return o}
/* the first thing on him that a line meets, and where that is in the piece's resting shape */
function pick(P,ray,only){const now=performance.now(),O=ray.origin,D=ray.direction;let best=1e9,hit=null;for(const f of targets(P)){if(only&&f.on!==only)continue;const p=posed(f,now),I=f.ix,n=f.count(),C=f.inside;for(let i=0;i<n;i+=3){const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3;if(C&&C[a]<.31&&C[b]<.31&&C[c]<.31)continue;const ax=p[b]-p[a],ay=p[b+1]-p[a+1],az=p[b+2]-p[a+2],bx=p[c]-p[a],by=p[c+1]-p[a+1],bz=p[c+2]-p[a+2],px=D.y*bz-D.z*by,py=D.z*bx-D.x*bz,pz=D.x*by-D.y*bx,det=ax*px+ay*py+az*pz;if(abs(det)<1e-13)continue;const k=1/det,sx=O.x-p[a],sy=O.y-p[a+1],sz=O.z-p[a+2],u=(sx*px+sy*py+sz*pz)*k;if(u<0||u>1)continue;const qx=sy*az-sz*ay,qy=sz*ax-sx*az,qz=sx*ay-sy*ax,w=(D.x*qx+D.y*qy+D.z*qz)*k;if(w<0||u+w>1)continue;const t=(bx*qx+by*qy+bz*qz)*k;if(t>1e-4&&t<best){best=t;hit={f,a,b,c,u,w}}}}
  if(!hit)return null;const {f,a,b,c,u,w}=hit,s=1-u-w,q=f.pos,at=new V3(q[a]*s+q[b]*u+q[c]*w,q[a+1]*s+q[b+1]*u+q[c+1]*w,q[a+2]*s+q[b+2]*u+q[c+2]*w);return{on:f.on,f,distance:best,point:O.clone().addScaledVector(D,best),at,n:even(f,at,tri(f,a,b,c))}}
function tri(f,a,b,c){const N=f.nor,n=new V3(N[a]+N[b]+N[c],N[a+1]+N[b+1]+N[c+1],N[a+2]+N[b+2]+N[c+2]);return n.lengthSq()>1e-9?n.normalize():new V3(0,0,1)}
/* the general slope round a spot, so a fold or a seam does not tilt a sticker */
function even(f,at,n,R=.085){const p=f.pos,N=f.nor,s=n.clone();for(let i=0;i<p.length;i+=3){const x=p[i]-at.x,y=p[i+1]-at.y,z=p[i+2]-at.z;if(x*x+y*y+z*z>R*R)continue;if(N[i]*n.x+N[i+1]*n.y+N[i+2]*n.z<.25)continue;s.x+=N[i];s.y+=N[i+1];s.z+=N[i+2]}return s.normalize()}
const basis=(n)=>{const up=abs(n.y)>.92?new V3(0,0,n.y>0?-1:1):new V3(0,1,0),x=new V3().crossVectors(up,n).normalize(),y=new V3().crossVectors(n,x);return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,n))};

/* press a flat square onto one piece: keep the part of each triangle that is inside the square. Returns shapes, one per surface */
function press(P,d,size,layer){
  const n=new V3(...d.n).normalize(),q=basis(n).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0,0,1),d.rot||0)),X=new V3(1,0,0).applyQuaternion(q),Y=new V3(0,1,0).applyQuaternion(q),[ox,oy,oz]=d.at,h=size/2,deep=Math.min(h*1.25+.04,.25),R=hyp(h*1.4143,deep),lift=.0026+layer*.00035,out=[];
  for(const f of targets(P)){if(f.on!==d.on)continue;const p=f.pos,N=f.nor,I=f.ix,C=f.inside,G={p:[],n:[],u:[],b:[],w:[],i:[]},m=f.count();
    for(let i=0;i<m;i+=3){const T=[I[i],I[i+1],I[i+2]];if(C&&C[T[0]*3]<.31&&C[T[1]*3]<.31&&C[T[2]*3]<.31)continue;let near=false,face=0;const V=[];for(const t of T){const x=p[t*3]-ox,y=p[t*3+1]-oy,z=p[t*3+2]-oz,a=(x*X.x+y*X.y+z*X.z)/h,b=(x*Y.x+y*Y.y+z*Y.z)/h,c=x*n.x+y*n.y+z*n.z;if(x*x+y*y+z*z<R*R*2.2)near=true;face+=N[t*3]*n.x+N[t*3+1]*n.y+N[t*3+2]*n.z;V.push([a,b,c])}
      if(!near||face<.24)continue;if(V.every(v=>v[0]>1)||V.every(v=>v[0]<-1)||V.every(v=>v[1]>1)||V.every(v=>v[1]<-1)||V.every(v=>v[2]>deep)||V.every(v=>v[2]<-deep))continue;
      /* cut it against the four sides; each corner remembers how much of each original corner it is */
      let L=[[...V[0],1,0,0],[...V[1],0,1,0],[...V[2],0,0,1]];for(const [k,s] of [[0,1],[0,-1],[1,1],[1,-1]]){const O=[];for(let j=0;j<L.length;j++){const a=L[j],b=L[(j+1)%L.length],da=1-a[k]*s,db=1-b[k]*s;if(da>=0)O.push(a);if(da>=0!==db>=0){const t=da/(da-db);O.push(a.map((v,e)=>v+(b[e]-v)*t))}}L=O;if(L.length<3)break}if(L.length<3)continue;
      const b0=G.p.length/3;for(const v of L){let x=0,y=0,z=0,nx=0,ny=0,nz=0;const W=new Map();for(let e=0;e<3;e++){const k=v[3+e],t=T[e];if(k<=0)continue;x+=p[t*3]*k;y+=p[t*3+1]*k;z+=p[t*3+2]*k;nx+=N[t*3]*k;ny+=N[t*3+1]*k;nz+=N[t*3+2]*k;if(f.sw)for(let c=0;c<4;c++){const w=f.sw[t*4+c];if(w)W.set(f.si[t*4+c],(W.get(f.si[t*4+c])||0)+w*k)}}const l=1/(hyp(nx,ny,nz)||1);nx*=l;ny*=l;nz*=l;G.p.push(x+nx*lift,y+ny*lift,z+nz*lift);G.n.push(nx,ny,nz);G.u.push(v[0]*.5+.5,v[1]*.5+.5);if(f.sw){const S=[...W].sort((a,b)=>b[1]-a[1]).slice(0,4),s=S.reduce((a,b)=>a+b[1],0)||1;for(let c=0;c<4;c++){G.b.push(S[c]?S[c][0]:0);G.w.push(S[c]?S[c][1]/s:0)}}}
      for(let j=1;j<L.length-1;j++)G.i.push(b0,b0+j,b0+j+1)}
    if(!G.i.length)continue;const g=new THREE.BufferGeometry(),A=(a,k)=>new THREE.Float32BufferAttribute(a,k);g.setAttribute('position',A(G.p,3));g.setAttribute('normal',A(G.n,3));g.setAttribute('uv',A(G.u,2));if(f.sw){g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(G.b,4));g.setAttribute('skinWeight',A(G.w,4))}g.setIndex(G.i);out.push([f,g])}
  return out}
/* a sticker as something that can be added to him */
function sticker(P,d,mat,size,layer){const g=new THREE.Group();g.userData.bits=[];for(const [f,geo] of press(P,d,size,layer)){let m;if(f.sw){m=new THREE.SkinnedMesh(geo,mat);m.bind(f.skel,new THREE.Matrix4());m.frustumCulled=false;P.root.add(m)}else{m=new THREE.Mesh(geo,mat);f.hold(f.bone).add(m)}m.receiveShadow=true;m.renderOrder=2+layer*.01;g.userData.bits.push(m)}return g}
/* the bone that carries most of a spot, for solid decorations */
function carrier(P,d){let best=1e9,r=null;const [x,y,z]=d.at;for(const f of targets(P)){if(f.on!==d.on)continue;const p=f.pos;for(let i=0;i<p.length;i+=3){const k=(p[i]-x)**2+(p[i+1]-y)**2+(p[i+2]-z)**2;if(k<best){best=k;r=[f,i/3]}}}if(!r)return null;const [f,i]=r;if(f.bone)return f.hold(f.bone);let b=0,w=-1;for(let c=0;c<4;c++)if(f.sw[i*4+c]>w){w=f.sw[i*4+c];b=f.si[i*4+c]}return f.hold(Form.NAMES[b])}
/* numbers his skin needs for all this, worked out once: bones per point, and a skeleton in his own resting pose */
function prepare(P,K,w15){K.si=w15.si;K.sw=w15.sw;K.skel=new THREE.Skeleton(BONES.map(n=>P.bones[n]),BONES.map(n=>P.bindInv[n].clone()));const H={};K.hold=(b)=>{if(H[b])return H[b];const g=new THREE.Group();P.bindInv[b].decompose(g.position,g.quaternion,g.scale);P.bones[b].add(g);return H[b]=g}}
return{pick,sticker,carrier,basis,prepare,targets,IX};
})();
