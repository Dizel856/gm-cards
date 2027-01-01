import OBR from '@owlbear-rodeo/sdk';
import {paintEye} from './visibility.js';
import {cardControls,fillPalette} from './card-controls.js';
import {mountToolbar,focusEnd} from './editor-toolbar.js';
import {KEY,WIDTH,PADDING,WIDTHS,PALETTES,FONT_SIZE,clamp,isGMCard} from './model.js';
import {renderRich,stateFor,localRead,localWrite,sourceFromItem} from './ui-shared.js';
import {createNative,writeExisting,nativeWidth,requireGM,TOOL_ID,setNativeVisibility,changeNativeColor} from './native.js';

const $=id=>document.getElementById(id),body=$('body'),widthSelect=$('width'),visible=$('visible'),save=$('save'),remove=$('remove'),load=$('load'),newBtn=$('new');
const demo=!OBR.isAvailable,modern=demo&&!new URLSearchParams(location.search).has('legacy'),prefKey='gm-cards:preferences:1',demoKey='gm-cards:demo:1';
const prefs=localRead(prefKey,{});
let color=Object.hasOwn(PALETTES,prefs.color)?prefs.color:'red',editing=null,ready=demo,gm=demo,busy=false,sceneReady=demo,previewState=null;
let fontSize=FONT_SIZE,manualWidth=null,inlineEditing=null,autoTimer=null,autoPending=Promise.resolve(),autoDirty=false,autoInFlight=0,selectionEpoch=0;
let demoCards=localRead(demoKey,[]);if(!Array.isArray(demoCards))demoCards=[];
demoCards=demoCards.filter(c=>c&&typeof c.id==='string'&&Object.hasOwn(PALETTES,c.color)&&typeof c.md==='string'&&Number.isFinite(c.x)&&Number.isFinite(c.y))
  .map(c=>({...c,fontSize:Number.isFinite(c.fontSize)?clamp(c.fontSize,14,40):FONT_SIZE,scale:Number.isFinite(c.scale)?clamp(c.scale,.35,2):.6,manualWidth:Number.isFinite(c.manualWidth)?clamp(c.manualWidth,320,1800):null,minHeight:Number.isFinite(c.minHeight)?clamp(c.minHeight,0,8000):null}));
function setStatus(message,state){const el=$('statusLine');el.textContent=message;el.dataset.state=state;}
function notice(msg='',err=false){$('notice').textContent=msg;$('notice').hidden=!msg;$('notice').classList.toggle('error',err);}
function savePrefs(){localWrite(prefKey,{color});}
function persistDemo(){if(!localWrite(demoKey,demoCards))notice('Не удалось сохранить тестовый стол в браузере.',true);}
function setWidthField(value){
  manualWidth=value||null;
  widthSelect.querySelector('option[data-custom]')?.remove();
  if(manualWidth&&!WIDTHS.includes(manualWidth)){
    const option=document.createElement('option');option.dataset.custom='1';option.value=String(manualWidth);option.textContent='Ручная';widthSelect.append(option);
  }
  widthSelect.value=manualWidth?String(manualWidth):'';
}
const rendered=new WeakMap();
function decorate(target,state,ratio=1,placeholder=false){
  const p=PALETTES[state.color];
  Object.assign(target.style,{color:p.ink,backgroundColor:p.paper,width:state.width*ratio+'px',padding:PADDING*ratio+'px',fontSize:state.fontSize*ratio+'px',minHeight:'0',height:'auto'});
  target.style.setProperty('--note-accent',p.accent);target.style.setProperty('--note-symbol',JSON.stringify(p.symbol));
  if(rendered.get(target)===state.rich&&!target.querySelector('.inline-editor'))return;
  rendered.set(target,state.rich);renderRich(state.rich,target);
  if(placeholder&&!state.plain.trim()){
    const ph=document.createElement('p');ph.className='card-placeholder';ph.textContent=target.id==='previewCard'?'Текст карточки появится здесь.':'Двойной клик — добавить текст';target.replaceChildren(ph);
  }
}
function paintCard(card,c,content,st=stateFor(c.md,c.color,c.fontSize,c.manualWidth)){
  decorate(content,st,c.scale,true);content.style.minHeight=c.minHeight?c.minHeight*c.scale+'px':'0';
  card.style.width=st.width*c.scale+'px';card.style.left=c.x+'px';card.style.top=c.y+'px';if(modern)card.classList.toggle('actions-below',c.y-($('board').scrollTop||0)<60);
}
function resizePreview(){
  const w=$('preview').clientWidth-18;
  if(w>0&&previewState)$('previewCard').style.zoom=String(Math.min(1,w/previewState.width));
}
const canFit=state=>!!(demo?state?.height:state?.nativeHeight);
function updateButtons(){
  const allowed=ready&&gm&&sceneReady&&!busy;
  save.disabled=!allowed||!canFit(previewState);remove.disabled=!allowed||!editing;load.disabled=!allowed;newBtn.disabled=busy;
  save.hidden=!!editing;save.textContent=busy?'Создание…':'Добавить карточку';
  remove.hidden=!editing;newBtn.hidden=!editing;
  $('formTitle').textContent=editing?'Настройки карточки':'Новая карточка';
  body.disabled=!gm||busy;widthSelect.disabled=!gm||busy;visible.disabled=!gm||busy;
  document.querySelectorAll('.swatch').forEach(b=>b.disabled=!gm||busy);
}
function updatePreview(){
  document.querySelectorAll('.swatch').forEach(b=>{b.setAttribute('aria-checked',String(b.dataset.color===color));b.tabIndex=b.dataset.color===color?0:-1;});
  previewState=stateFor(body.value,color,fontSize,manualWidth);
  decorate($('previewCard'),previewState,1,true);
  $('heightLabel').textContent=canFit(previewState)?'Размер по тексту':'Слишком длинный текст';
  $('heightLabel').style.color=canFit(previewState)?'':'#ffb3b4';
  resizePreview();updateButtons();
}
function createColorButtons(){
  $('colors').setAttribute('role','radiogroup');
  for(const [id,p] of Object.entries(PALETTES)){
    const b=document.createElement('button');b.type='button';b.className='swatch';b.dataset.color=id;
    b.setAttribute('role','radio');b.setAttribute('aria-label',p.full);b.setAttribute('aria-checked','false');
    b.style.setProperty('--paper',p.paper);b.style.setProperty('--ink',p.ink);
    const symbol=document.createElement('span');symbol.className='symbol';symbol.textContent=p.symbol;symbol.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.textContent=p.label;b.append(symbol,label);
    b.addEventListener('click',()=>{color=id;savePrefs();updatePreview();applySettings('color');});
    b.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const keys=Object.keys(PALETTES);color=keys[(keys.indexOf(color)+(['ArrowRight','ArrowDown'].includes(e.key)?1:keys.length-1))%keys.length];
      updatePreview();savePrefs();applySettings('color');document.querySelector('[data-color="'+color+'"]').focus();
    });$('colors').append(b);
  }
}
function highlight(){document.querySelectorAll('.board-card').forEach(el=>el.classList.toggle('selected',el.dataset.id===editing));}
function resetForm(clear=true){
  flushAuto();selectedStamp=null;editing=null;visible.checked=false;fontSize=FONT_SIZE;setWidthField(null);if(clear)body.value='';
  updatePreview();if(demo)highlight();
}
function loadForm(data){
  const newCard=editing!==data.id;
  if(newCard)flushAuto();
  const sameText=!newCard&&body.value===data.md;
  if(!newCard&&sameText&&color===data.color&&fontSize===(data.fontSize||FONT_SIZE)&&visible.checked===data.visible&&manualWidth===(data.manualWidth||null))return;
  editing=data.id;color=data.color;fontSize=data.fontSize||FONT_SIZE;if(!sameText)body.value=data.md;visible.checked=data.visible;setWidthField(data.manualWidth);
  updatePreview();if(demo)highlight();notice('');
}
let selectedStamp=null;
const itemStamp=i=>JSON.stringify([i.id,i.metadata[KEY].color,i.metadata[KEY].manualWidth,i.metadata[KEY].source,i.metadata[KEY].revision,i.visible,i.text.type,i.text.style.fontSize,i.text.richText,i.text.plainText]);
function loadItem(item){const stamp=itemStamp(item);if(item.id===editing&&stamp===selectedStamp)return;selectedStamp=stamp;loadForm({id:item.id,color:item.metadata[KEY].color,fontSize:item.text.style.fontSize||FONT_SIZE,md:sourceFromItem(item),visible:item.visible,manualWidth:nativeWidth(item)});}
async function loadSelected(silent=false,knownSelection=null){
  if(!ready||!gm||!sceneReady)return;
  if(demo){if(!silent)notice('Кликни на карточку тестового стола для настроек.');return;}
  const epoch=++selectionEpoch;
  try{
    if(!silent)await flushAuto();
    const ids=knownSelection??await OBR.player.getSelection();if(epoch!==selectionEpoch)return;
    if(ids?.length!==1){if(silent&&editing)resetForm();if(!silent)notice('Выбери одну карточку GM Cards на сцене.',true);return;}
    const [item]=await OBR.scene.items.getItems(ids);if(epoch!==selectionEpoch)return;
    if(!isGMCard(item)){if(silent&&editing)resetForm();if(!silent)notice('Выбранный объект не является карточкой GM Cards.',true);return;}
    if(silent&&item.id===editing&&(autoDirty||autoInFlight||document.activeElement===body))return;
    if(!silent)selectedStamp=null;loadItem(item);
  }catch(e){if(!silent)notice('Не удалось прочитать карточку: '+(e.message||e),true);}
}
function applySettings(field){
  if(!editing||!ready||!gm||!sceneReady)return;
  if(demo){
    const c=demoCards.find(c=>c.id===editing);if(!c)return;
    if(field==='text'&&!previewState.height){notice('Слишком длинная карточка. Раздели текст.',true);return;}
    Object.assign(c,{color,visible:visible.checked,manualWidth, ...(field==='text'?{md:body.value}:{})});
    const card=$('board').querySelector('[data-id="'+c.id+'"]');
    if(card){if(inlineEditing!==c.id)paintCard(card,c,card.querySelector('.card-content'));paintEye(card.querySelector('.card-visibility'),c.visible);}
    persistDemo();notice('');return;
  }
  selectedStamp=null;autoDirty=autoDirty||field==='text';clearTimeout(autoTimer);
  if(field==='text')autoTimer=setTimeout(()=>flushAuto(),250);
  else flushAuto(field);
}
function flushAuto(field='text'){
  clearTimeout(autoTimer);autoTimer=null;
  if(demo||!editing||(!autoDirty&&field==='text'))return autoPending;
  const id=editing,md=body.value,v=visible.checked,col=color,w=manualWidth,f=fontSize,dirty=autoDirty;
  autoDirty=false;autoInFlight++;
  autoPending=autoPending.catch(()=>{}).then(async()=>{
    try{
      await requireGM();const [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))return;
      // Visibility alone writes only visibility, so it never replaces newer text.
      if(field==='visible'&&!dirty){await setNativeVisibility(id,v);}
      else if(field==='color'&&!dirty){await changeNativeColor(id,col);}
      else{
        const source=dirty?md:sourceFromItem(item),nextColor=field==='color'||dirty?col:item.metadata[KEY].color,nextWidth=field==='width'||dirty?w:nativeWidth(item);
        await writeExisting(id,stateFor(source,nextColor,f,nextWidth),source,{...(field==='visible'?{visible:v}:{})});
      }
      if(editing===id)notice('');
    }catch(e){notice('Не удалось применить настройки: '+(e.message||e),true);}
    finally{autoInFlight--;}
  });return autoPending;
}
async function nativeSave(state,md){
  {
    const id=await createNative(state,md,visible.checked);editing=id;
    notice('Карточка на сцене. Перетащи её или дважды кликни для текста.');
    // The GM Cards mode delegates drags to Owlbear's native move tool.
    try{await OBR.tool.activateTool(TOOL_ID);}catch{}
  }
}
function demoSave(state,md){
  let c=demoCards.find(c=>c.id===editing);
  if(c)Object.assign(c,{color,fontSize:state.fontSize,md,visible:visible.checked,manualWidth:state.manualWidth});
  else{
    const board=$('board'),n=demoCards.length;
    c={id:globalThis.crypto?.randomUUID?.()??String(Date.now()),color,fontSize:state.fontSize,md,visible:visible.checked,manualWidth:state.manualWidth,scale:.6,x:26+(n%4)*54+(board.scrollLeft||0),y:26+(n%4)*38+(board.scrollTop||0)};demoCards.push(c);
  }
  editing=c.id;persistDemo();renderBoard();notice('Карточка на столе. Двойной клик — редактировать текст.');
}
async function handleSave(){
  if(save.disabled||busy||editing)return;
  const md=body.value,state=stateFor(md,color,fontSize,manualWidth);
  if(!canFit(state)){notice('Слишком длинный текст. Раздели его на несколько карточек.',true);return;}
  busy=true;notice('');updateButtons();
  try{if(demo)demoSave(state,md);else await nativeSave(state,md);savePrefs();}
  catch(e){notice('Не удалось сохранить: '+(e.message||String(e)),true);}
  finally{busy=false;updateButtons();}
}
async function handleDelete(){
  if(!editing||busy||!window.confirm('Удалить эту карточку?'))return;
  const id=editing;busy=true;updateButtons();
  try{
    if(demo){demoCards=demoCards.filter(c=>c.id!==id);persistDemo();renderBoard();}
    else{await flushAuto();await requireGM();const [current]=await OBR.scene.items.getItems([id]);if(!isGMCard(current))throw Error('Карточка не найдена в сцене.');await OBR.scene.items.deleteItems([id]);try{localStorage.removeItem('gm-cards:source:1:'+id);}catch{}}
    resetForm();notice('Карточка удалена.');
  }catch(e){notice('Не удалось удалить: '+(e.message||e),true);}
  finally{busy=false;updateButtons();}
}
function frameBatch(fn){
  let handle=null,latest=null;
  const raf=window.requestAnimationFrame?.bind(window)??(cb=>setTimeout(cb,16));
  const cancel=window.cancelAnimationFrame?.bind(window)??clearTimeout;
  function apply(){handle=null;if(latest){const event=latest;latest=null;fn(event);}}
  const move=event=>{latest=event;if(handle===null)handle=raf(apply);};
  move.flush=()=>{if(handle!==null)cancel(handle);apply();};return move;
}
function makeHandles(card,c,content){
  for(const dir of ['n','ne','e','se','s','sw','w','nw']){
    const sx=dir.includes('e')?1:dir.includes('w')?-1:0,sy=dir.includes('s')?1:dir.includes('n')?-1:0,corner=!!(sx&&sy);
    const h=document.createElement('button');h.type='button';h.className='resize-handle handle-'+dir+(dir==='e'?' width-handle':dir==='se'?' scale-handle':'');
    h.setAttribute('aria-label',(corner?'Масштабировать карточку и текст':sx?'Изменить ширину':'Изменить высоту')+' · '+dir);
    h.title=h.getAttribute('aria-label');card.append(h);
    function begin(){
      const st=stateFor(c.md,c.color,c.fontSize,c.manualWidth);
      const box=card.getBoundingClientRect(),w=st.width*c.scale,ht=box.height||Math.max(st.actual,c.minHeight||0)*c.scale;
      return {x:c.x,y:c.y,scale:c.scale,width:st.width,w,ht,minHeight:c.minHeight};
    }
    function resize(start,dx,dy){
      if(corner){
        const factor=1+(dx*sx*start.w+dy*sy*start.ht)/(start.w**2+start.ht**2);
        c.scale=clamp(start.scale*factor,.35,2);
      }else if(sx)c.manualWidth=Math.round(clamp(start.width+dx*sx/start.scale,320,1800));
      else{
        const st=stateFor(c.md,c.color,c.fontSize,c.manualWidth);
        const ideal=Math.max(st.actual,(start.ht+dy*sy)/start.scale);
        c.minHeight=ideal<=st.actual+2?null:Math.min(8000,ideal);
      }
      const st=stateFor(c.md,c.color,c.fontSize,c.manualWidth);paintCard(card,c,content,st);
      const newW=st.width*c.scale,newH=card.getBoundingClientRect().height||Math.max(st.actual,c.minHeight||0)*c.scale;
      c.x=sx<0?Math.max(0,start.x+start.w-newW):start.x;
      c.y=sy<0?Math.max(0,start.y+start.ht-newH):start.y;
      card.style.left=c.x+'px';card.style.top=c.y+'px';if(modern)card.classList.toggle('actions-below',c.y-($('board').scrollTop||0)<60);
    }
    h.addEventListener('pointerdown',e=>{
      if(e.button!==0||inlineEditing)return;e.preventDefault();e.stopPropagation();loadForm(c);
      const start=begin(),px=e.clientX,py=e.clientY;try{h.setPointerCapture(e.pointerId);}catch{}
      const move=frameBatch(ev=>resize(start,ev.clientX-px,ev.clientY-py));
      function up(){move.flush();window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);persistDemo();loadForm(c);}
      window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    });
    h.addEventListener('keydown',e=>{
      const d={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]}[e.key];if(!d)return;
      e.preventDefault();e.stopPropagation();resize(begin(),...d);persistDemo();loadForm(c);
    });
  }
}
function openInline(c,card){
  if(inlineEditing)return;
  loadForm(c);inlineEditing=c.id;card.classList.add('is-editing');
  const content=card.querySelector('.card-content');
  const input=document.createElement('div');input.className='inline-editor';input.setAttribute('aria-label','Текст карточки');input.dataset.placeholder='Вставь текст или напиши заметку…';
  const bar=mountToolbar(input,{onChange:changed});input.value=c.md;
  const actions=document.createElement('div');actions.className='inline-hint';actions.textContent='Ctrl+Enter или Esc · Готово';
  rendered.delete(content);content.replaceChildren(bar,input,actions);
  let finished=false;
  function resize(){
    const st=stateFor(input.value,c.color,c.fontSize,c.manualWidth);
    content.style.width=st.width*c.scale+'px';card.style.width=st.width*c.scale+'px';

  }
  function finish(){
    if(finished)return;
    const st=stateFor(input.value,c.color,c.fontSize,c.manualWidth);
    if(!st.height){notice('Слишком длинная карточка. Раздели текст.',true);input.focus();return;}
    c.md=input.value;persistDemo();finished=true;inlineEditing=null;card.classList.remove('is-editing');
    card.removeEventListener('focusout',onBlur);card.removeEventListener('keydown',onKey);document.removeEventListener('pointerdown',outside,true);
    paintCard(card,c,content,st);loadForm(c);notice(modern?'':'Текст сохранён.');
  }
  function changed(){resize();if(stateFor(input.value,c.color,c.fontSize,c.manualWidth).height){c.md=input.value;persistDemo();}}
  function onBlur(e){if(e.relatedTarget&&card.contains(e.relatedTarget))return;finish();}
  function outside(e){if(!card.contains(e.target))finish();}

  function onKey(e){
    if(finished)return;e.stopPropagation();
    if(((e.ctrlKey||e.metaKey)&&e.key==='Enter')||e.key==='Escape'){e.preventDefault();finish();}
  }
  card.addEventListener('keydown',onKey);
  input.addEventListener('blur',onBlur);card.addEventListener('focusout',onBlur);document.addEventListener('pointerdown',outside,true);
  resize();focusEnd(input);
}
let armedColor=null;
function armDemo(color){
  armedColor=color;$('board').classList.toggle('placing',!!color);
  for(const tile of $('demoPaletteColors').children)tile.classList.toggle('armed',tile.dataset.color===color);
  notice(color?'Кликни на столе · Esc — отмена':'');
}
function demoPosition(e){
  const board=$('board'),rect=board.getBoundingClientRect();
  return {x:e.clientX-rect.left+board.scrollLeft,y:e.clientY-rect.top+board.scrollTop};
}
function createAt(kind,point,md=''){
  if(!Object.hasOwn(PALETTES,kind)||inlineEditing)return;
  armDemo(null);const st=stateFor(md,kind,FONT_SIZE,null);
  const c={id:globalThis.crypto?.randomUUID?.()??String(Date.now()),color:kind,fontSize:FONT_SIZE,md,visible:false,manualWidth:null,scale:.6,
    x:Math.max(0,point.x-st.width*.3),y:Math.max(0,point.y-st.actual*.3)};
  demoCards.push(c);editing=c.id;persistDemo();renderBoard();
  const element=$('board').querySelector('[data-id="'+c.id+'"]');if(element)openInline(c,element);
}
function renderBoard(){
  const board=$('board');board.querySelectorAll('.board-card').forEach(e=>e.remove());$('emptyBoard').hidden=demoCards.length>0;
  for(const c of demoCards){
    const card=document.createElement('article');card.className='board-card'+(c.id===editing?' selected':'');card.dataset.id=c.id;card.tabIndex=0;
    card.setAttribute('aria-label',PALETTES[c.color].full+' — карточка. Двойной клик для текста.');
    const content=document.createElement('div');content.className='card-content note-content';
    card.append(content);paintCard(card,c,content);
    const flag=document.createElement('button');flag.type='button';flag.className='card-visibility';paintEye(flag,c.visible);card.append(flag);
    flag.addEventListener('pointerdown',e=>e.stopPropagation());flag.addEventListener('mousedown',e=>e.preventDefault());flag.addEventListener('dblclick',e=>e.stopPropagation());flag.addEventListener('click',e=>{e.stopPropagation();c.visible=!c.visible;paintEye(flag,c.visible);persistDemo();if(editing===c.id)visible.checked=c.visible;else loadForm(c);});
    if(modern){
      const controls=cardControls({
        onEdit:()=>{if(inlineEditing===c.id){card.querySelector('.inline-editor')?.focus();return;}openInline(c,card);},
        onEye:()=>{c.visible=!c.visible;paintEye(flag,c.visible);controls.paint(c.color,c.visible);if(editing===c.id)visible.checked=c.visible;persistDemo();},
        onColor:next=>{
          if(!Object.hasOwn(PALETTES,next))return;
          c.color=next;const p=PALETTES[next];card.setAttribute('aria-label',p.full+' — карточка. Двойной клик для текста.');
          if(inlineEditing===c.id){Object.assign(content.style,{color:p.ink,backgroundColor:p.paper});content.style.setProperty('--note-accent',p.accent);content.style.setProperty('--note-symbol',JSON.stringify(p.symbol));}
          else paintCard(card,c,content);
          controls.paint(c.color,c.visible);if(editing===c.id)color=next;persistDemo();
        },
        onDelete:()=>{
          if(inlineEditing===c.id){card.querySelector('.inline-editor')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));}
          if(!window.confirm('Удалить эту карточку?'))return;
          demoCards=demoCards.filter(x=>x.id!==c.id);if(editing===c.id)editing=null;persistDemo();renderBoard();
        }
      });
      controls.paint(c.color,c.visible);
      controls.root.addEventListener('pointerdown',e=>e.stopPropagation());
      controls.root.addEventListener('mousedown',e=>e.preventDefault());
      controls.root.addEventListener('dblclick',e=>e.stopPropagation());
      controls.root.addEventListener('click',e=>e.stopPropagation());
      flag.addEventListener('click',()=>controls.paint(c.color,c.visible));
      card.append(controls.root);
    }
    makeHandles(card,c,content);
    card.addEventListener('dblclick',e=>{if(!e.target.closest('.resize-handle,.card-actions-bar,.card-visibility')&&!inlineEditing){e.preventDefault();openInline(c,card);}});
    card.addEventListener('keydown',e=>{if(e.target===card&&e.key==='Enter'){e.preventDefault();openInline(c,card);}});
    card.addEventListener('pointerdown',e=>{
      if(e.button!==0||e.target.closest('.resize-handle,.card-actions-bar')||inlineEditing)return;
      // A simple click must not replace the DOM, otherwise the second click never fires.
      loadForm(c);
      const sx=e.clientX,sy=e.clientY,ox=c.x,oy=c.y;let moved=false;
      const move=frameBatch(ev=>{const dx=ev.clientX-sx,dy=ev.clientY-sy;if(Math.abs(dx)+Math.abs(dy)>4&&!moved){moved=true;try{card.setPointerCapture(e.pointerId);}catch{}}
        if(moved){c.x=Math.max(0,ox+dx);c.y=Math.max(0,oy+dy);card.style.transform='translate3d('+(c.x-ox)+'px,'+(c.y-oy)+'px,0)';card.classList.add('dragging');}});
      function up(){move.flush();card.classList.remove('dragging');card.style.transform='';card.style.left=c.x+'px';card.style.top=c.y+'px';if(modern)card.classList.toggle('actions-below',c.y-($('board').scrollTop||0)<60);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);if(moved)persistDemo();}
      window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    });
    card.addEventListener('click',e=>{if(!inlineEditing&&!e.target.closest('.resize-handle,.card-actions-bar'))loadForm(c);});
    board.append(card);
  }
}
body.before(mountToolbar(body,{onChange:()=>{updatePreview();applySettings('text');}}));
body.addEventListener('blur',()=>flushAuto());
widthSelect.addEventListener('change',()=>{manualWidth=widthSelect.value?Number(widthSelect.value):null;updatePreview();applySettings('width');});
visible.addEventListener('change',()=>{updateButtons();applySettings('visible');});save.addEventListener('click',handleSave);
newBtn.addEventListener('click',()=>{resetForm();notice('');});load.addEventListener('click',()=>loadSelected());remove.addEventListener('click',handleDelete);
document.addEventListener('keydown',e=>{if(!inlineEditing&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();if(editing)flushAuto();else handleSave();}});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(resizePreview).observe($('preview'));else window.addEventListener('resize',resizePreview);
$('previewCard').classList.add('note-content');
$('advanced').addEventListener('toggle',resizePreview);
createColorButtons();updatePreview();
if(demo){
  document.body.classList.add('demo');setStatus('Демонстрация вне Owlbear','demo');$('demoBoard').hidden=false;load.hidden=true;
  $('hint').textContent='Двойной клик — текст прямо на столе. Боковая панель нужна только для создания и настроек.';
  $('example').addEventListener('click',()=>{resetForm();$('advanced').open=true;body.value='## Гаррет Вейл\n\n**Раны:** 4 · **Шок:** 3\n\n- Защита: 2\n- Стойкость: 4\n- Оружие: нож\n\n---\n\n*При серьёзном ранении пытается сбежать.*';updatePreview();});
  const board=$('board');
  if(modern){
    document.body.classList.add('modern');$('editor').hidden=true;$('demoPalette').hidden=false;
    fillPalette($('demoPaletteColors'),armDemo,{drag:true});
    $('example').hidden=true;
    $('emptyBoard').textContent='Выбери цвет карточки или перетащи её сюда.';
    board.addEventListener('pointerdown',e=>{
      if(!armedColor||e.button!==0)return;
      e.preventDefault();e.stopPropagation();createAt(armedColor,demoPosition(e));
    },true);
    board.addEventListener('dragover',e=>{if(Array.from(e.dataTransfer.types).includes('application/x-gm-card')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
    board.addEventListener('drop',e=>{const kind=e.dataTransfer.getData('application/x-gm-card');if(Object.hasOwn(PALETTES,kind)){e.preventDefault();createAt(kind,demoPosition(e));}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&armedColor){e.preventDefault();armDemo(null);}});
  }
  board.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('.board-card'))return;
    const x=e.clientX,y=e.clientY,left=board.scrollLeft,top=board.scrollTop;
    let moving=false;
    function move(ev){if(Math.abs(ev.clientX-x)+Math.abs(ev.clientY-y)>4){moving=true;board.classList.add('panning');}if(moving){board.scrollLeft=left+x-ev.clientX;board.scrollTop=top+y-ev.clientY;}}
    function up(){if(modern&&!moving){editing=null;highlight();}board.classList.remove('panning');window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);}
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
  });
  renderBoard();
}else{
  const timeout=setTimeout(()=>{if(!ready)notice('Owlbear не ответил. Проверь подключение расширения и открой сцену.',true);},8000);
  OBR.onReady(async()=>{clearTimeout(timeout);try{
    ready=true;gm=(await OBR.player.getRole())==='GM';sceneReady=await OBR.scene.isReady();setStatus(gm?(sceneReady?'Подключено · Мастер':'Открой сцену'):'Роль игрока',gm&&sceneReady?'ready':'waiting');
    $('editor').hidden=!gm;$('restricted').hidden=gm;if(gm&&sceneReady)await loadSelected(true);
    OBR.scene.onReadyChange(value=>{sceneReady=value;resetForm(false);setStatus(gm?(value?'Подключено · Мастер':'Открой сцену'):'Роль игрока',gm&&value?'ready':'waiting');updateButtons();});
    OBR.player.onChange(player=>{gm=player.role==='GM';$('editor').hidden=!gm;$('restricted').hidden=gm;setStatus(gm?(sceneReady?'Подключено · Мастер':'Открой сцену'):'Роль игрока',gm&&sceneReady?'ready':'waiting');updateButtons();if(gm&&sceneReady&&Array.isArray(player.selection)&&!(player.selection.length===1&&player.selection[0]===editing))loadSelected(true,player.selection);});
    OBR.scene.items.onChange(items=>{if(editing&&!autoDirty&&!autoInFlight&&document.activeElement!==body){const item=items.find(i=>i.id===editing);if(isGMCard(item))loadItem(item);}});updateButtons();
  }catch(e){notice('Ошибка подключения: '+(e.message||e),true);ready=false;updateButtons();}});
}
