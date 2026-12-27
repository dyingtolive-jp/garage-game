/* The other character: a moth with a wardrobe. Hair, face, clothes, shoes, bags and wings each come in many
   kinds, and every piece takes your own colours, patterns and pictures. The first character is left exactly
   as he is; swapping between them keeps both looks and both sets of stickers. */
window.Moth=(()=>{'use strict';
const {clamp:cl,V3,canvas}=Kit,$q=(s)=>document.querySelector(s),$a=(s)=>[...document.querySelectorAll(s)],esc=(s)=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),pick=(a)=>a[Math.random()*a.length|0],copy=(o)=>JSON.parse(JSON.stringify(o));
const KEYS=['bones','parts','root','headBindInv','bindInv','ready'];let hero=null,box=null,mine=null,his=null,on=false;
const look=()=>S.moth.look;
/* fill in anything an older save does not have */
function tidy(){if(!S.moth||typeof S.moth!=='object')S.moth={};const m=S.moth;m.look=Object.assign({},Dress.LOOK,m.look||{});if(!Array.isArray(m.saved))m.saved=[];if(!Array.isArray(m.favs))m.favs=[];if(m.name===undefined)m.name=Looks.LOOKS[0][0]}
function make(){Hero.LAYERS.n=TIER==='low'?0:TIER==='med'?8:12;box=new THREE.Group();hero=new Dress.Hero(box);hero.set(look());box.visible=false;player.add(box);camera.layers.enable(3);mine={bones:hero.bones,parts:hero.parts,root:box,headBindInv:hero.headBindInv,bindInv:null,ready:true}}
/* hand the controls the right set of bones */
function swap(to){if(to===on)return;if(to){if(!hero)make();his={};for(const k of KEYS){his[k]=P[k];P[k]=mine[k]}}else for(const k of KEYS)P[k]=his[k];on=to;root.visible=!to;box.visible=to;Body.use(to?'moth':'sack')}
function use(who,quiet){who=who==='moth'?'moth':'sack';if(S.who===who&&on===(who==='moth'))return;S.who=who;swap(who==='moth');buildSackboy();Play.rebuildStuck();renderer.shadowMap.needsUpdate=true;if(!quiet){save();Play.pop();Play.doMove(on?'spin':'wave')}}
/* the first character's model arrives a moment after the page: let it set up as if it were alone */
const out=()=>{const was=on;swap(false);return was},back=()=>{if(S.who==='moth')swap(true)};

/* ---------- the wardrobe ---------- */
const SLOTS=[['hair','Hair'],['face','Face'],['hat','Hat'],['shades','Shades'],['top','Top'],['jacket','Jacket'],['bottom','Legs'],['shoes','Shoes'],['neck','Neck'],['back','Bag'],['hands','Hands'],['wing','Wings'],['fuzz','Fuzz']];
const LIST=(k)=>({hair:Hero.HAIR,ant:Extra.ANTS,eyes:Hero.EYES,mouth:Hero.MOUTHS,paint:Hero.PAINTS,hat:Extra.HATS,shades:Extra.SHADES,top:Wear.TOPS,jacket:Wear.JACKETS,bottom:Wear.BOTTOMS,shoes:Wear.SHOES,neck:Extra.NECKS,back:Extra.BACKS,hands:Extra.HANDS,wing:Hero.WINGS,print:Wear.PRINTS}[k]);
/* the two colours of each kind of thing, and what they are called */
const TWO={hair:['Roots','Tips'],hat:['Main','Trim'],shades:['Frame','Glass'],top:['Main','Trim'],jacket:['Main','Trim'],bottom:['Main','Trim'],shoes:['Main','Second'],neck:['Main','Second'],back:['Main','Second'],hands:['Main','Second'],wing:['Wing','Markings'],fuzz:['Fuzz','Face']},WITHPAT=['hat','top','jacket','bottom','neck'];
const FOCUS={hair:'head',face:'head',hat:'head',shades:'head',top:'chest',jacket:'chest',neck:'chest',hands:'chest',bottom:'legs',shoes:'legs',back:'back',wing:'back'};
let slot=null,which=0,sel=null;const getC=(s,i)=>{const L=look();return s==='hair'?[L.hairA,L.hairB][i]:s==='fuzz'?[L.fuzz,L.mask][i]:L[s+'C'][i]},putC=(s,i,c)=>{const L=look();if(s==='hair')return{[i?'hairB':'hairA']:c};if(s==='fuzz')return{[i?'mask':'fuzz']:c};const v=L[s+'C'].slice();v[i]=c;return{[s+'C']:v}};
/* wear something: works out what changed, keeps the way back, and moves stickers onto the new cloth */
let last={k:'',t:0};function wear(o,name){const L=look(),old={};let same=true;for(const k in o){old[k]=copy(L[k]);if(JSON.stringify(L[k])!==JSON.stringify(o[k]))same=false}if(same)return;const was=S.moth.name,k=Object.keys(o).join(),now=performance.now();if(!(last.k===k&&now-last.t<700))Play.did('Change back',()=>{Object.assign(look(),old);S.moth.name=was;dressed();if(popitOpen&&popitView!=='main')renderPanel()});last={k,t:now};Object.assign(L,copy(o));S.moth.name=name||'';save();dressed()}
function dressed(){if(!hero)return;hero.set(look());Play.settle();Play.pop();renderer.shadowMap.needsUpdate=true}
const allLooks=()=>{const m=S.moth,L=m.saved.map(q=>[q.name,q.look,true,q.pic]).concat(Looks.LOOKS.map((q,i)=>[q[0],q[1],false,i])),f=m.favs;return L.filter(q=>f.includes(q[0])).concat(L.filter(q=>!f.includes(q[0])))};
const putOn=(q)=>{sel=q;wear(q[1],q[0]);S.moth.name=q[0];save();sfxEquip();toast(q[0]+' on!')};
function keep(){const m=S.moth;let n=m.saved.length+1;while(allLooks().some(q=>q[0]==='My look '+n))n++;const name='My look '+n;m.saved.push({name,look:copy(m.look),pic:face()});m.name=name;save();sfxPlace();toast('Saved as '+name);showView('costumes')}
/* a small picture of him as he is now, for a saved look */
function face(){const p=Pics.him(box,.62,2.12);return canvas(132,132,(g)=>{const q=g.createLinearGradient(0,0,0,132);q.addColorStop(0,'#3a2450');q.addColorStop(1,'#7a3352');g.fillStyle=q;g.fillRect(0,0,132,132);g.drawImage(p,0,0,132,132)}).toDataURL('image/jpeg',.84)}
/* mix something new out of everything: one set of colours, so it still looks put together */
function surprise(){const src=pick(Looks.LOOKS)[1],pal=[...src.topC,...src.jacketC,...src.bottomC,...src.shoesC,src.hairA,src.hairB],c=()=>pick(pal),two=()=>[c(),c()],id=(k,none=0)=>{const L=LIST(k).map(q=>q[0]).filter(q=>q!=='none');return Math.random()<none?'none':pick(L)},pat=()=>Math.random()<.6?'plain':pick(Cloth.PATTERNS)[0],o={fuzz:pick(Looks.FUZZ),mask:pick(Looks.MASK),eye:pick(Looks.EYE),eyes:id('eyes'),mouth:id('mouth'),paint:id('paint',.6),hair:id('hair',.06),hairA:c(),hairB:c(),ant:id('ant',.06),antC:c(),wing:id('wing',.05),wingC:two(),hat:id('hat',.5),hatC:two(),hatP:pat(),shades:id('shades',.55),shadesC:two(),top:id('top'),topC:two(),topP:pat(),print:id('print',.4),jacket:id('jacket',.35),jacketC:two(),jacketP:pat(),bottom:id('bottom'),bottomC:two(),bottomP:pat(),shoes:id('shoes'),shoesC:two(),neck:id('neck',.55),neckC:two(),neckP:pat(),back:id('back',.6),backC:two(),hands:id('hands',.45),handsC:two()};
  if(['none','halo','phones','crown'].indexOf(o.hat)<0&&Math.random()<.5)o.shades='none';wear(o);sfxEquip();if(popitOpen&&popitView!=='main')renderPanel();Play.doMove('spin')}

/* ---------- what the menus show ---------- */
const WHO=()=>`<div class="who" role="group" aria-label="Who you are"><button class="pick ${on?'':'on'}" data-who="sack">${costumeThumb(['',S])}<span>Sack</span></button><button class="pick ${on?'on':''}" data-who="moth"><canvas data-him></canvas><span>Moth</span></button></div>`;
const tiles=(k)=>`<div class="pics gar">${LIST(k).map(q=>`<button class="pick pic" data-wear="${k}:${q[0]}" aria-label="${esc(q[1])}" title="${esc(q[1])}" aria-pressed="${look()[k]===q[0]}"><canvas></canvas></button>`).join('')}</div>`;
const dyes=(L,cur,attr)=>`<div class="dyes">${L.map(c=>`<button class="dye" data-${attr}="${c}" style="--c:${c}" aria-label="${c}" aria-pressed="${cur.toLowerCase()===c}"></button>`).join('')}<label class="dye any" aria-label="Any color"><input type="color" data-any="${attr}" value="${cur}"></label></div>`;
const sec=(t)=>`<div class="sec">${t}</div>`;
function wardrobe(){
  if(!slot)return `${WHO()}<div class="slots">${SLOTS.map(([k,n])=>`<button class="pick slot" data-slot="${k}"><canvas></canvas><span>${n}</span></button>`).join('')}</div>`;
  const i=SLOTS.findIndex(q=>q[0]===slot),nm=TWO[slot];let h=`<div class="slotbar"><button data-go="-1" aria-label="Previous">‹</button><b>${SLOTS[i][1]}</b><button data-go="1" aria-label="Next">›</button></div>`;
  if(slot==='face')return h+sec('Eyes')+tiles('eyes')+dyes(Looks.EYE,look().eye,'eye')+sec('Mouth')+tiles('mouth')+sec('Face paint')+tiles('paint');
  if(slot!=='fuzz')h+=tiles(slot);
  h+=`<div class="two">${nm.map((n,j)=>`<button class="pick ${which===j?'on':''}" data-which="${j}"><i style="--c:${getC(slot,j)}"></i>${n}</button>`).join('')}</div>`+dyes(slot==='fuzz'?(which?Looks.MASK:Looks.FUZZ):Looks.DYES,getC(slot,which),'dye');
  if(WITHPAT.includes(slot))h+=sec('Pattern')+`<div class="pics gar pat">${Cloth.PATTERNS.map(q=>`<button class="pick pic" data-pat="${q[0]}" aria-label="${esc(q[1])}" title="${esc(q[1])}" aria-pressed="${look()[slot+'P']===q[0]}"><canvas></canvas></button>`).join('')}</div>`;
  if(slot==='top')h+=sec('Picture')+tiles('print');if(slot==='hair')h+=sec('Antennae')+tiles('ant')+dyes(Looks.DYES,look().antC,'antc');
  if(slot==='fuzz')h+=sec('Eyes')+dyes(Looks.EYE,look().eye,'eye');return h}
function closet(){const L=allLooks(),per=12,pages=Math.max(1,Math.ceil(L.length/per));cosPage=cl(cosPage,0,pages-1);return `<div class="cosGrid moths">${L.slice(cosPage*per,cosPage*per+per).map((q,i)=>`<div class="cosTile ${S.moth.name===q[0]?'sel':''}"><button class="lookpic" data-look="${cosPage*per+i}" aria-label="${esc(q[0])}" style="${q[2]?`background-image:url(${q[3]})`:`background-position:${(q[3]%4)/3*100}% ${(q[3]>>2)/2*100}%`}" ${q[2]?'data-own':''}></button><button class="heart ${S.moth.favs.includes(q[0])?'fav':''}" data-lookfav="${esc(q[0])}" aria-label="Favorite">♥</button></div>`).join('')}</div>${pages>1?`<div class="dots">${Array.from({length:pages},(_,i)=>`<i data-cospage="${i}" class="${i===cosPage?'on':''}"></i>`).join('')}</div>`:''}<div class="row" style="margin-top:8px"><button class="pick" data-keep="1">Save this look</button></div>`}
/* html for one of the menus, or nothing if that menu is the same for both characters */
function html(v){if(v==='custom')return on?wardrobe():null;if(v==='costumes')return on?closet():null;if(v==='materials'&&on){slot='fuzz';which=0;return wardrobe()}return null}
const title=(v)=>!on?null:v==='custom'?'Wardrobe':v==='materials'?'Fuzz':v==='costumes'?'Looks':null;
const mini=(c,im)=>{c.width=c.height=Pics.N;c.getContext('2d').drawImage(im,0,0,c.width,c.height)};
/* small pictures that need no 3D: eyes, mouths, face paint, prints, patterns */
function flat(c,k,id){const L=look(),n=c.width=c.height=Pics.N,g=c.getContext('2d');if(k==='eyes'){g.save();g.beginPath();g.ellipse(n/2,n/2,n*.36,n*.43,0,0,7);g.clip();const t=Hero.eyeTex(id,L.eye);g.drawImage(t.image,n*.10,n*.03,n*.80,n*.94);t.dispose();g.restore()}
  else if(k==='mouth'){g.fillStyle=L.mask;g.beginPath();g.arc(n/2,n/2,n*.45,0,7);g.fill();const t=Hero.mouthTex(id);g.drawImage(t.image,n*.10,n*.24,n*.80,n*.50);t.dispose()}
  else if(k==='paint'){const q=Hero.headTex({...L,paint:id,hat:'none'}),w=q.width,h=q.height;g.save();g.beginPath();g.arc(n/2,n/2,n*.46,0,7);g.clip();g.drawImage(q,w*.36,h*.30,w*.28,h*.40,0,n*.05,n,n*.90);g.restore();q.width=1;g.fillStyle='#1a0f22';for(const s of [-1,1]){g.beginPath();g.ellipse(n/2+s*n*.21,n*.47,n*.085,n*.115,0,0,7);g.fill()}}
  else if(k==='print'){g.fillStyle=L.topC[0];g.beginPath();g.roundRect(n*.08,n*.08,n*.84,n*.84,n*.16);g.fill();if(id!=='none')Wear.print(g,id,n/2,n/2,n*.60,L.topC[1],L.topC[0])}}
function patPic(c,id){const n=c.width=c.height=Pics.N,g=c.getContext('2d'),C=look()[slot+'C'];g.save();g.beginPath();g.roundRect(n*.05,n*.05,n*.90,n*.90,n*.18);g.clip();Cloth.pattern(g,0,0,n,n,id,C[0],C[1],.30/n);g.restore()}
let redraw=0;function pictures(){clearTimeout(redraw);$a('[data-wear]').forEach(b=>{const [k,id]=b.dataset.wear.split(':'),c=b.querySelector('canvas');if(['eyes','mouth','paint','print'].includes(k))flat(c,k,id);else Pics.garment(c,k,id,look())});$a('[data-pat]').forEach(b=>patPic(b.querySelector('canvas'),b.dataset.pat))}
const marks=()=>{$a('[data-wear]').forEach(b=>{const [k,id]=b.dataset.wear.split(':');b.setAttribute('aria-pressed',look()[k]===id)});$a('[data-pat]').forEach(b=>b.setAttribute('aria-pressed',look()[slot+'P']===b.dataset.pat));if(slot&&TWO[slot])$a('[data-which]').forEach(b=>{b.classList.toggle('on',+b.dataset.which===which);b.querySelector('i').style.setProperty('--c',getC(slot,+b.dataset.which))});const cur={dye:slot&&TWO[slot]?getC(slot,which):'',eye:look().eye,antc:look().antC};for(const k in cur)$a('[data-'+k+']').forEach(b=>b.setAttribute('aria-pressed',b.dataset[k]===String(cur[k]).toLowerCase()))};
const later=()=>{clearTimeout(redraw);redraw=setTimeout(pictures,260)};
function bind(){
  const each=(q,f)=>$a(q).forEach(b=>{b.onclick=(e)=>f(b,e)}),top=()=>{$q('#panel').scrollTop=0};
  each('[data-who]',(b)=>{if((b.dataset.who==='moth')===on)return;sfxEquip();use(b.dataset.who);slot=null;renderPanel()});
  const me=$q('[data-him]');if(me){if(!hero)make();requestAnimationFrame(()=>{if(me.isConnected)mini(me,Pics.him(box,.66,2.10))})}if(!on)return;
  each('[data-slot]',(b)=>{slot=b.dataset.slot;which=0;sfxPick();renderPanel();top()});each('[data-go]',(b)=>{const i=SLOTS.findIndex(q=>q[0]===slot);slot=SLOTS[(i+ +b.dataset.go+SLOTS.length)%SLOTS.length][0];which=0;sfxPick();renderPanel();top()});
  $a('[data-slot]').forEach(b=>{const k=b.dataset.slot,c=b.querySelector('canvas'),L=look();if(k==='face')flat(c,'eyes',L.eyes);else if(k==='fuzz')flat(c,'paint','none');else Pics.garment(c,k,L[k],L)});
  each('[data-wear]',(b)=>{const [k,id]=b.dataset.wear.split(':');sfxEquip();wear({[k]:id});marks()});each('[data-pat]',(b)=>{sfxPick();wear({[slot+'P']:b.dataset.pat});marks();later()});each('[data-which]',(b)=>{which=+b.dataset.which;sfxPick();const y=$q('#panel').scrollTop;renderPanel();$q('#panel').scrollTop=y});
  const put={dye:(c)=>putC(slot,which,c),eye:(c)=>({eye:c}),antc:(c)=>({antC:c})};for(const k in put)each('[data-'+k+']',(b)=>{sfxPick();wear(put[k](b.dataset[k]));marks();later()});/* the free color picker sends a stream of colors: dress him a few times a second, not on every one */$a('[data-any]').forEach(i=>{let w=0;i.oninput=()=>{clearTimeout(w);w=setTimeout(()=>{wear(put[i.dataset.any](i.value));marks();later()},90)}});
  each('[data-look]',(b)=>{putOn(allLooks()[+b.dataset.look]);$a('.cosTile').forEach(q=>q.classList.toggle('sel',q===b.parentElement))});each('[data-lookfav]',(b)=>{const m=S.moth,n=b.dataset.lookfav;m.favs=m.favs.includes(n)?m.favs.filter(q=>q!==n):[...m.favs,n];save();sfxPick();renderPanel()});each('[data-keep]',keep);
  pictures()}
/* step back one level; false means there is nowhere further back in here */
function up(){if(!on||!slot||popitView!=='custom')return false;slot=null;sfxPick();renderPanel();return true}
const current=()=>sel&&allLooks().find(q=>q[0]===sel[0])||allLooks().find(q=>q[0]===S.moth.name)||null;
function useNow(){const q=current()||allLooks()[0];putOn(q);renderPanel();Play.doMove('spin')}
/* heart, rename, copy or delete one look */
function card(){const q=current(),T=$q('#card');if(!q){toast('Tap a look first');return}sfxPick();const m=S.moth,close=()=>{T.hidden=true},btn=(t,f,k='')=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.className=k;b.onclick=f;return b},h=document.createElement('b'),row=document.createElement('div');h.textContent=q[0];const fav=m.favs.includes(q[0]);
  row.append(btn(fav?'Take off heart':'Heart',()=>{m.favs=fav?m.favs.filter(n=>n!==q[0]):[...m.favs,q[0]];save();renderPanel();close()}));
  if(q[2]){row.append(btn('Rename',()=>{const i=document.createElement('input');i.type='text';i.value=q[0];i.maxLength=24;i.setAttribute('aria-label','New name');const ok=()=>{const n=i.value.trim();if(!n||allLooks().some(z=>z[0]===n&&n!==q[0])){toast(n?'That name is taken':'Type a name first');return}const e=m.saved.find(z=>z.name===q[0]);if(e){e.name=n;m.favs=m.favs.map(z=>z===q[0]?n:z);if(m.name===q[0])m.name=n;sel=null;save();renderPanel();sfxEquip()}close()};i.onkeydown=(e)=>{e.stopPropagation();if(e.key==='Enter')ok();if(e.key==='Escape')close()};row.replaceChildren(i,btn('Save',ok,'go'));i.focus();i.select()}),btn('Delete',()=>{const i=m.saved.findIndex(z=>z.name===q[0]);if(i<0)return;const [old]=m.saved.splice(i,1),f=m.favs.includes(old.name);m.favs=m.favs.filter(z=>z!==old.name);sel=null;save();close();sfxClose();Play.did('Bring it back',()=>{m.saved.splice(i,0,old);if(f)m.favs.push(old.name);if(popitOpen&&popitView==='costumes')renderPanel()});renderPanel();toast('Deleted. The undo arrow brings it back.')}))}
  else row.append(btn('Save a copy',()=>{putOn(q);close();keep()}));row.append(btn('Close',close));T.replaceChildren(h,row);T.hidden=false}

/* ---------- every frame ---------- */
const live=(dt,t,o)=>{if(on)hero.live(dt,t,o)};
/* where the camera should look while a menu is open: height of the middle, half height, half width */
const VIEWS={head:[1.46,.50,.50],chest:[.98,.52,.52],legs:[.34,.42,.42],back:[1.02,.86,.70],all:[1.02,1.12,.66]};
const frame=()=>!on||popitView!=='custom'&&popitView!=='materials'?null:VIEWS[slot&&FOCUS[slot]||'all'];
return{init(){tidy();if(S.who==='moth')swap(true)},use,out,back,wear,html,title,bind,up,who:WHO,surprise,keep,card,useNow,live,frame,allLooks,putOn,SLOTS,LIST,turned:()=>on&&popitView==='custom'&&FOCUS[slot]==='back',get flies(){return on&&look().wing!=='none'},get on(){return on},get hero(){return hero},get box(){return box},get slot(){return slot},set slot(v){slot=v},get which(){return which},set which(v){which=v}};
})();
