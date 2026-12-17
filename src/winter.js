// Decorative layer only. No document data, export canvases or undo history are accessed.
(() => {
'use strict';
const $=s=>document.querySelector(s), root=document.documentElement, area=$('#right-thumbs'),main=$('#main'),left=$('#left-thumbs');
const read=(k,d)=>{try{const v=localStorage.getItem('vulpedit.winter.'+k);return v===null?d:JSON.parse(v);}catch{return d;}};
const save=(k,v)=>{try{localStorage.setItem('vulpedit.winter.'+k,JSON.stringify(v));}catch{}};
const prefs={gifts:read('gifts',true),snow:read('snow',false),pile:read('pile',true)};
let previous=read('previous','titanium'),frame=0,last=0,enabled=false,allowed=false,down=null,snow=[],surfaces=[],lastGeometry=-Infinity,paper=[],drag=null,anchors=[],candidate=null,scene={x:0,left:null,right:null,tree:null};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const world=new VulpeditWinterWorld(), atlas=new Image();atlas.src='assets/winter-gifts.png';
const gift=document.createElement('canvas'), flakes=document.createElement('canvas');gift.id='winter-gifts-canvas';flakes.id='winter-snow-canvas';gift.hidden=flakes.hidden=true;gift.setAttribute('aria-hidden','true');flakes.setAttribute('aria-hidden','true');document.body.append(gift,flakes);
const ctx=gift.getContext('2d'), sc=flakes.getContext('2d');const treeImage=new Image();treeImage.src='assets/winter-tree.png';
const toggle=document.createElement('button');toggle.id='winter-toggle';toggle.type='button';toggle.setAttribute('aria-pressed','false');
// Bell follows the existing monochrome outline toolbar icon convention.
toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 19a3 3 0 0 0 6 0M5 16h14l-2-3V9a5 5 0 0 0-10 0v4zM12 2v2"/></svg>';
$('#toolbar').insertBefore(toggle,$('#toolbar .toolbar-output'));
const field=document.createElement('fieldset');field.id='winter-options';const legend=document.createElement('legend');field.append(legend);const controls={};
for(const key of ['gifts','snow','pile']){const label=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');input.type='checkbox';input.id='winter-'+key;input.checked=prefs[key];input.addEventListener('change',()=>{prefs[key]=input.checked;save(key,input.checked);if(key==='gifts')world.clear();if(key==='snow'){snow=[];surfaces=[];sc.clearRect(0,0,flakes.width,flakes.height);}if(key==='pile')surfaces=[];sync();});label.append(input,span);field.append(label);controls[key]=span;}
const clear=document.createElement('button');clear.type='button';clear.id='winter-clear';clear.addEventListener('click',()=>{world.clear();snow=[];surfaces=[];draw();sc.clearRect(0,0,flakes.width,flakes.height);});const hint=document.createElement('small');field.append(clear,hint);$('#layout-settings').append(field);
function labels(){const en=root.lang==='en';toggle.title=en?'Toggle Christmas theme':'開啟／關閉聖誕介面';toggle.setAttribute('aria-label',toggle.title);legend.textContent=en?'Christmas':'聖誕介面';controls.gifts.textContent=en?'Click for gifts':'點空白處落下禮物';controls.snow.textContent=en?'Snowfall':'落雪';controls.pile.textContent=en?'Snow accumulation':'積雪';clear.textContent=en?'Clear decorations':'清空堆積';hint.textContent=reduced.matches?(en?'Motion paused by system preference.':'依系統「減少動態」設定暫停動畫。'):(en?'20 shapes · up to 64 gifts. More ornaments brighten the star.':'20 種造型 · 最多 64 件。掛越多，樹頂星星越亮。');const empty=area.querySelector('.empty-hint');if(empty)empty.dataset.winterHint=en?'Click for gifts; drag through the thick divider grip to the tree, or toss over the wall':'點空白處出現禮物；經粗分隔段拖到樹上，或向左上拋越牆';}
function setTheme(theme){const picker=$('#theme-select');picker.value=theme;picker.dispatchEvent(new Event('change',{bubbles:true}));}
toggle.addEventListener('click',()=>{if(root.dataset.theme==='winter')setTheme(previous==='winter'?'titanium':previous);else{previous=root.dataset.theme||'titanium';save('previous',previous);setTheme('winter');}sync();});
function blocked(){return document.hidden||!!$('#stamp-overlay.show, #modal-overlay.show, dialog[open]')||(typeof documentIO!=='undefined'&&documentIO.busy)||(typeof pageEdit!=='undefined'&&pageEdit.busy);}
// Owner-arranged 83 hanging points, imported 2026-12-03 for the 1024 x 1536 artwork.
// Keep source pixel coordinates: approximate rows can place hooks in empty space.
const treeNodes=[[511,261],[525,270],[536,331],[494,365],[588,360],[465,464],[554,457],[627,475],[446,571],[577,511],[660,533],[425,696],[547,660],[645,631],[353,721],[393,798],[484,837],[703,766],[604,892],[323,893],[409,980],[714,905],[682,966],[462,1054],[249,1117],[337,1131],[628,1108],[761,1163],[434,1230],[242,1263],[697,1216],[593,1305],[289,1342],[393,1414],[137,1397],[511,1459],[767,1341],[806,1438],[645,1411],[447,282],[477,276],[604,283],[436,404],[392,385],[650,376],[378,481],[341,475],[683,487],[713,477],[373,595],[326,596],[294,744],[275,711],[783,702],[219,960],[174,938],[824,836],[861,827],[877,1001],[814,1022],[325,1016],[180,1141],[139,1126],[296,836],[232,1055],[782,1094],[824,1149],[859,1195],[890,1185],[522,1157],[151,1285],[107,1286],[72,1406],[226,1450],[895,1402],[926,1323],[831,1286],[584,1010],[564,736],[499,1366],[673,709],[304,954],[341,668]].map(([x,y])=>[x/1024,y/1536]);
function geometry(){
 const r=area.getBoundingClientRect(),l=left.getBoundingClientRect(),panel=$('#left-panel').getBoundingClientRect(),x=l.left,w=Math.max(1,Math.round(Math.max(l.right,r.right)-x)),h=Math.max(1,Math.round(l.bottom));
 const changed=gift.width!==w||gift.height!==h||scene.right?.left!==r.left;
 if(changed){releaseDrag();world.clear();gift.width=w;gift.height=h;world.width=w;world.height=h;}
 gift.style.left=x+'px';gift.style.top='0px';gift.style.width=w+'px';gift.style.height=h+'px';
 const splitter=$('#splitter'),split=splitter.getBoundingClientRect(),gripHeight=parseFloat(getComputedStyle(splitter,'::after').height)||36;
 world.wall=r.width>1?{x:split.left+split.width/2-x,top:0,leftFloor:l.bottom,rightFloor:r.bottom,gateTop:split.top+(split.height-gripHeight)/2,gateBottom:split.top+(split.height+gripHeight)/2}:null;
 // CSS background uses contain, bottom-right alignment within a 360px decoration.
 const boxH=Math.min(600,innerHeight*.76),tw=Math.min(360,boxH*2/3),th=tw*1.5,tree={x:panel.right+95-tw-x,y:panel.bottom+55-th,w:tw,h:th};
 scene={x,left:l,right:r,tree};anchors=treeNodes.map(([u,v],i)=>({id:i,x:tree.x+u*tw,y:tree.y+v*th})).filter(a=>a.x>8&&a.x<l.right-x-12&&a.y>l.top+12&&a.y<l.bottom-45);
 const sw=prefs.snow?innerWidth:1,sh=prefs.snow?innerHeight:1;if(flakes.width!==sw||flakes.height!==sh){flakes.width=sw;flakes.height=sh;surfaces=[];snow=[];}
 return {width:w,height:h};
}
function hook(b){return {x:b.x+Math.sin(b.a)*b.r,y:b.y-Math.cos(b.a)*b.r};}
function nearestAnchor(b){if(!b||b.side!=='left')return null;const h=hook(b);let best=null,distance=22;for(const a of anchors){if(world.bodies.some(o=>o!==b&&o.pin?.id===a.id))continue;const d=Math.hypot(h.x-a.x,h.y-a.y);if(d<distance){best=a;distance=d;}}return best;}
function sceneClip(){ctx.beginPath();const l=scene.left,r=scene.right;if(l)ctx.rect(l.left-scene.x,l.top,l.width,l.height);if(r?.width>1)ctx.rect(r.left-scene.x,r.top,r.width,r.height);ctx.clip();}
function sync(){lastGeometry=-Infinity;enabled=root.dataset.theme==='winter';const r=enabled?geometry():{width:0,height:0};if(!enabled){gift.width=gift.height=flakes.width=flakes.height=1;}allowed=enabled&&!blocked()&&!reduced.matches;const empty=!area.querySelector('.thumb-card');if(!enabled||!prefs.gifts)world.clear();if(!empty&&world.bodies.some(b=>b.side!=='left')){releaseDrag();world.bodies=world.bodies.filter(b=>b.side==='left');}gift.hidden=!(allowed&&prefs.gifts&&(empty||world.bodies.length>0||world.fragments.length>0)&&r.width>1&&r.height>1);flakes.hidden=!(allowed&&prefs.snow);if(gift.hidden||!world.held)releaseDrag();toggle.setAttribute('aria-pressed',String(enabled));area.classList.toggle('winter-playground',enabled&&prefs.gifts&&empty&&!reduced.matches);labels();if(!enabled){snow=[];surfaces=[];sc.clearRect(0,0,flakes.width,flakes.height);}draw();request();}
function draw(){ctx.clearRect(0,0,gift.width,gift.height);const count=world.hangingCount;gift.dataset.hanging=String(count);gift.dataset.starBrightness=String(1+Math.min(count,20)*.065);ctx.save();sceneClip();if(!atlas.complete||!atlas.naturalWidth){ctx.restore();return;}const sw=atlas.naturalWidth/5,sh=atlas.naturalHeight/4;for(const b of world.bodies){ctx.save();ctx.translate(b.x,b.y);ctx.rotate(b.a);ctx.globalAlpha=Math.min(1,b.age/.35)*.85;const phase=Math.min(1,b.age/.32),pop=phase<.7?.3+phase/.7*.82:1.12-(phase-.7)/.3*.12;ctx.scale(pop,pop);const size=b.r*2.65;ctx.drawImage(atlas,(b.kind%5)*sw,Math.floor(b.kind/5)*sh,sw,sh,-size/2,-size/2,size,size);ctx.restore();if(b.age<.5){const t=b.age/.5;ctx.save();ctx.translate(b.x,b.y);ctx.strokeStyle='#efc777';ctx.lineWidth=1.8;ctx.lineCap='round';ctx.globalAlpha=(1-t)*.8;for(let i=0;i<6;i++){const a=i*Math.PI/3-.2,r=b.r+5+t*14;ctx.beginPath();ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);ctx.lineTo(Math.cos(a)*(r+5*(1-t)),Math.sin(a)*(r+5*(1-t)));ctx.stroke();}ctx.restore();}}
 for(const f of world.fragments){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.a);ctx.globalAlpha=(1-f.age/f.life)*.8;ctx.strokeStyle='#e4bd78';ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(-f.length/2,0);ctx.lineTo(f.length/2,0);ctx.stroke();ctx.restore();}
 if(drag&&candidate){ctx.save();ctx.strokeStyle='#f4d89a';ctx.globalAlpha=.8;ctx.lineWidth=.8;ctx.beginPath();ctx.arc(candidate.x,candidate.y,2.5,0,Math.PI*2);ctx.stroke();ctx.restore();}
 if(count&&treeImage.complete&&treeImage.naturalWidth&&scene.tree){const t=scene.tree,starX=t.x+t.w*.512,starY=t.y+t.h*.077,strength=Math.min(count,20)/20,g=ctx.createRadialGradient(starX,starY,1,starX,starY,12+strength*20);g.addColorStop(0,'rgba(255,219,141,'+(.08+strength*.25)+')');g.addColorStop(1,'rgba(255,219,141,0)');ctx.fillStyle=g;ctx.fillRect(starX-34,starY-34,68,68);ctx.globalAlpha=.2+strength*.7;ctx.filter='brightness('+(1+strength*.8)+')';ctx.drawImage(treeImage,treeImage.naturalWidth*.43,treeImage.naturalHeight*.035,treeImage.naturalWidth*.16,treeImage.naturalHeight*.075,t.x+t.w*.43,t.y+t.h*.035,t.w*.16,t.h*.075);ctx.filter='none';ctx.globalAlpha=1;}
 ctx.restore();
}
function snowFrame(dt,t){
 if(t-lastGeometry>1000){lastGeometry=t;paper=Array.from(document.querySelectorAll('.thumb-card canvas')).map(el=>el.closest('.thumb-card').getBoundingClientRect()).filter(r=>r.bottom>0&&r.top<innerHeight);const old=surfaces;surfaces=Array.from(document.querySelectorAll('#statusbar,#toolbar button,#layout-rail button')).map(el=>{const r=el.getBoundingClientRect();return {el,x:r.left,y:r.top,w:r.width,h:old.find(o=>o.el===el)?.h||0};}).filter(s=>s.w>0&&s.y>2);}
 while(snow.length<55)snow.push({x:Math.random()*innerWidth,y:Math.random()*innerHeight,r:.7+Math.random()*1.8,v:16+Math.random()*26,phase:Math.random()*6});
 sc.clearRect(0,0,flakes.width,flakes.height);sc.fillStyle='#f1ebdd';
 // Never paint over document thumbnails, source pages, dialogs or the page editor.
 // Cache visible thumbnail rectangles rather than reading layout every frame.
 for(const p of snow){const py=p.y;p.y+=p.v*dt;p.x+=Math.sin(t/1500+p.phase)*dt*6;let landed=false;if(prefs.pile)for(const s of surfaces){if(p.x>=s.x&&p.x<=s.x+s.w&&py<s.y&&p.y>=s.y){s.h=Math.min(4,s.h+.12);landed=true;break;}}
 if(landed||p.y>innerHeight){p.y=-8;p.x=Math.random()*innerWidth;}if(paper.some(r=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom))continue;sc.globalAlpha=.55;sc.beginPath();sc.arc(p.x,p.y,p.r,0,Math.PI*2);sc.fill();}
 if(prefs.pile){sc.globalAlpha=.5;for(const s of surfaces){sc.beginPath();sc.roundRect(s.x+3,s.y-s.h,Math.max(0,s.w-6),s.h,2);sc.fill();}}sc.globalAlpha=1;
}
function request(){if(!frame&&allowed&&((!gift.hidden&&world.awake)||prefs.snow))frame=requestAnimationFrame(tick);}
function tick(t){frame=0;if(last&&t-last<32){request();return;}if(!allowed||blocked()){last=0;return;}const dt=last?Math.min((t-last)/1000,1/30):1/60;last=t;if(!gift.hidden&&world.awake){world.step(dt);draw();}if(prefs.snow)snowFrame(dt,t);request();}
function releaseDrag(e,throwIt=false){if(!drag)return;const d=drag;drag=null;
 if(throwIt&&candidate&&world.held)world.hang(candidate);else world.release(throwIt&&performance.now()-d.time<120?d.vx:0,throwIt&&performance.now()-d.time<120?d.vy:0);
 candidate=null;if(main.hasPointerCapture(d.id))main.releasePointerCapture(d.id);area.classList.remove('winter-grabbing');main.classList.remove('winter-grabbing');down=null;draw();request();}
function emptyTarget(e){return e.target===area||e.target===left||e.target.closest('.empty-hint');}
document.addEventListener('pointerdown',e=>{
 down=null;if(e.button!==0||!emptyTarget(e))return;sync();if(gift.hidden||blocked())return;
 const x=e.clientX-scene.x,y=e.clientY,b=world.hit(x,y);
 if(b){e.preventDefault();e.stopPropagation();world.grab(b);drag={id:e.pointerId,ox:b.x-x,oy:b.y-y,x:e.clientX,y:e.clientY,time:performance.now(),vx:0,vy:0};main.setPointerCapture(e.pointerId);area.classList.add('winter-grabbing');main.classList.add('winter-grabbing');draw();request();}
 else if(area.contains(e.target)&&!area.querySelector('.thumb-card'))down={x:e.clientX,y:e.clientY,id:e.pointerId};
},true);
document.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;if(gift.hidden||blocked()){releaseDrag(e);return;}e.preventDefault();e.stopPropagation();const now=performance.now(),dt=Math.max(8,now-drag.time)/1000;drag.vx=(e.clientX-drag.x)/dt;drag.vy=(e.clientY-drag.y)/dt;drag.x=e.clientX;drag.y=e.clientY;drag.time=now;world.move(e.clientX-scene.x+drag.ox,e.clientY+drag.oy);candidate=nearestAnchor(world.held);draw();request();},{capture:true,passive:false});
document.addEventListener('pointerup',e=>{if(drag){e.preventDefault();e.stopPropagation();releaseDrag(e,true);return;}const d=down;down=null;if(!d||d.id!==e.pointerId||Math.hypot(e.clientX-d.x,e.clientY-d.y)>5||!area.contains(e.target))return;sync();if(gift.hidden||area.querySelector('.thumb-card'))return;if(world.add(e.clientX-scene.x,e.clientY)){draw();request();}else if(typeof showToast==='function')showToast(root.lang==='en'?'Clear gifts in Settings to add more.':'禮物已堆滿，可在設定中清空後繼續。');},true);
document.addEventListener('pointercancel',e=>{releaseDrag(e);down=null;},true);main.addEventListener('lostpointercapture',e=>releaseDrag(e));document.addEventListener('dragstart',e=>{if(drag)e.preventDefault();down=null;},true);
new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-theme','lang']});
new MutationObserver(sync).observe(area,{childList:true});new MutationObserver(sync).observe($('#left-thumbs'),{childList:true});new ResizeObserver(sync).observe(area);new ResizeObserver(sync).observe(left);
document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);window.addEventListener('resize',sync);atlas.onload=treeImage.onload=()=>{draw();};
// Detect existing editor/busy transitions without coupling decoration to document internals.
setInterval(()=>{const next=enabled&&!blocked()&&!reduced.matches;if(next!==allowed)sync();},300);
sync();
})();
