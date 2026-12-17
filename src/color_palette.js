/* Shared local color preferences. No document data, permissions or network. */
(() => {
 const KEY='vulpedit.colorPalette.v1',MAX=32;
 const defaults=['#111111','#ffffff','#6b7280','#c23c32','#ef4444','#f97316','#f4bf71','#facc15','#84cc16','#16a34a','#14b8a6','#06b6d4','#2563eb','#7c3aed','#db2777','#92400e'];
 const valid=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v),L=(zh,en)=>I18N.language==='en'?en:zh;
 let colors=defaults.slice();try{const saved=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(saved)&&saved.length&&saved.length<=MAX&&saved.every(valid))colors=saved.map(x=>x.toLowerCase());}catch{}
 const views=[];
 const style=document.createElement('style');style.textContent=`.color-palette{grid-column:1/-1;margin:3px 0 9px;padding:8px;border:1px solid var(--ui-border);border-radius:9px;background:var(--ui-bg)}.color-palette-grid{display:flex;flex-wrap:wrap;gap:6px}.color-palette .color-swatch{width:21px;height:21px;min-width:21px;padding:0;border:1px solid #8888;border-radius:5px;box-shadow:inset 0 0 0 1px #ffffff22}.color-palette .color-swatch:focus-visible,.color-palette .color-swatch[aria-pressed=true]{outline:2px solid var(--ui-accent,#f4bf71);outline-offset:2px}.color-palette-tools{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}.color-palette-tools button{font-size:11px;padding:3px 6px}.color-palette-note{font-size:11px;line-height:1.5;margin-top:5px;color:var(--ui-muted,var(--ui-text))}.color-palette-picker{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}`;document.head.append(style);
 function save(view){try{localStorage.setItem(KEY,JSON.stringify(colors));view.message='';}catch{view.message=L('本次可用，但瀏覽器未能記住色卡。','Available this session; browser could not save the palette.');}views.forEach(v=>v.draw());}
 document.querySelectorAll('input[type=color]').forEach(input=>{
  const box=document.createElement('div');box.className='color-palette';box.dataset.for=input.id;
  const grid=document.createElement('div');grid.className='color-palette-grid';
  const tools=document.createElement('div');tools.className='color-palette-tools';
  const add=document.createElement('button'),edit=document.createElement('button'),remove=document.createElement('button');for(const b of [add,edit,remove]){b.type='button';tools.append(b);}
  const picker=document.createElement('input');picker.type='color';picker.className='color-palette-picker';picker.tabIndex=-1;picker.setAttribute('aria-hidden','true');
  const note=document.createElement('div');note.className='color-palette-note';note.setAttribute('role','status');box.append(grid,tools,picker,note);input.closest('label').after(box);
  const view={editing:false,selected:-1,message:'',draw(){
   add.textContent=L('＋儲存目前色彩','＋Save current');add.disabled=colors.length>=MAX;edit.textContent=view.editing?L('完成','Done'):L('編輯色卡','Edit palette');edit.setAttribute('aria-pressed',String(view.editing));remove.textContent=L('刪除此色','Remove color');remove.hidden=!view.editing;remove.disabled=view.selected<0||view.selected>=colors.length||colors.length<=1;
   note.textContent=view.message||(view.editing?L('點色卡修改；所有工具共用並記住。','Click a swatch to edit. Shared and remembered across tools.'):L('共用色卡 · 儲存在本機','Shared palette · saved locally'));
   grid.replaceChildren();colors.forEach((color,index)=>{const b=document.createElement('button');b.type='button';b.className='color-swatch';b.style.backgroundColor=color;b.title=(view.editing?L('修改 ','Edit '):L('選用 ','Use '))+color;b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(view.editing?index===view.selected:color===input.value.toLowerCase()));b.onclick=()=>{view.selected=index;if(view.editing){picker.value=colors[index];remove.disabled=colors.length<=1;try{picker.showPicker();}catch{picker.click();}}else{input.value=color;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));view.draw();}};grid.append(b);});
  }};views.push(view);
  picker.addEventListener('change',()=>{if(view.selected<0||view.selected>=colors.length||!valid(picker.value))return;colors[view.selected]=picker.value.toLowerCase();save(view);});
  add.onclick=()=>{if(colors.length>=MAX)return;const value=input.value.toLowerCase();if(!colors.includes(value))colors.push(value);save(view);};
  edit.onclick=()=>{view.editing=!view.editing;view.message='';view.draw();};
  remove.onclick=()=>{if(colors.length<=1||view.selected<0||view.selected>=colors.length)return;colors.splice(view.selected,1);views.forEach(v=>v.selected=-1);save(view);};
  input.addEventListener('change',()=>view.draw());view.draw();
 });
 new MutationObserver(()=>views.forEach(v=>v.draw())).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 window.addEventListener('storage',e=>{if(e.key!==KEY)return;try{const v=e.newValue===null?defaults:JSON.parse(e.newValue);if(Array.isArray(v)&&v.length&&v.length<=MAX&&v.every(valid)){colors=v.map(x=>x.toLowerCase());views.forEach(v=>{v.selected=-1;v.draw();});}}catch{}});
})();
