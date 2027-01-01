import OBR from '@owlbear-rodeo/sdk';
import {paintEye} from './visibility.js';
import {mountToolbar,focusEnd} from './editor-toolbar.js';
import {isGMCard,KEY,PALETTES,FONT_SIZE,PADDING,SCENE_LAYOUT} from './model.js';
import {stateFor,sourceFromItem} from './ui-shared.js';
import {writeExisting,nativeWidth,requireGM,QUICK_ID,toggleNativeVisibility,changeNativeColor,UI_CHANNEL} from './native.js';
import {storeDraft,readDraft,clearDraft} from './quick-draft.js';
const $=id=>document.getElementById(id), input=$('quickText'), width=$('quickWidth'),done=$('done'),status=$('quickStatus');
let item,last='',timer=null,pending=Promise.resolve(),closing=false,draft=null;
const snapshot=()=>JSON.stringify([input.value,width.value]);
function show(s,error=false){status.textContent=s;status.classList.toggle('error',error);status.dataset.state=error?'error':s==='Сохранено'?'saved':s==='Сохранение…'||s==='Изменения…'?'saving':'idle';}
const eye=$('quickEye'),category=$('quickColor');
$('quickToolbar').append(mountToolbar(input,{onChange:schedule}));input.disabled=true;
const params=new URLSearchParams(location.search);
const number=(k,fallback)=>{const n=Number(params.get(k));return n>0&&Number.isFinite(n)?n:fallback;};
const maxW=number('maxW',900),maxH=number('maxH',650),ratio=number('ratio',.6);
let popupW=number('w',340),popupH=0,resizeTimer=null,layoutTimer=null,latestState=null,sizing=false,sizeQueued=false;
const tools=document.querySelector('.quick-tools'),shell=document.querySelector('.quick-shell');
function queueSize(){
  if(closing||!latestState)return;
  sizeQueued=true;clearTimeout(resizeTimer);resizeTimer=setTimeout(resizePopup,35);
}
async function resizePopup(){
  if(sizing||closing)return;
  sizing=true;
  try{
    while(sizeQueued&&!closing){
      sizeQueued=false;const state=latestState;
      const target=Math.min(maxW,Math.max(Math.min(340,maxW),Math.ceil(state.width*ratio))),factor=target/state.width;
      if(Math.abs(target-popupW)>2){await OBR.popover.setWidth(QUICK_ID,target);popupW=target;}
      if(closing)break;
      const toolbar=tools.getBoundingClientRect().height||78,available=Math.max(64,maxH-toolbar);
      const paperH=(state.nativeHeight||state.actual)*factor;
      input.style.fontSize=(state.fontSize*factor)+'px';
      input.style.padding=Math.max(10,PADDING*factor)+'px';
      input.style.minHeight=Math.min(Math.max(64,paperH),available)+'px';
      input.style.maxHeight=available+'px';
      const height=Math.min(maxH,Math.max(150,Math.ceil(toolbar+Math.max(input.scrollHeight,input.getBoundingClientRect().height,paperH))));
      if(Math.abs(height-popupH)>2){await OBR.popover.setHeight(QUICK_ID,height);popupH=height;}
    }
  }catch(e){console.warn('GM Cards editor sizing:',e);}
  finally{sizing=false;}
}
function paintPaper(state){
  latestState=state;
  const p=PALETTES[state.color];
  for(const [key,value] of Object.entries({paper:p.paper,ink:p.ink,accent:p.accent,symbol:'"'+p.symbol+'"'}))shell.style.setProperty('--note-'+key,value);
  queueSize();
}
function paintCurrent(md=input.value){if(item)paintPaper(stateFor(md,item.metadata[KEY].color,item.text.style.fontSize||FONT_SIZE,width.value?Number(width.value):null));}
function schedule(value){
  if(!item||closing)return;
  const md=typeof value==='string'?value:input.value;
  draft=storeDraft(item.id,md,width.value?Number(width.value):null);
  clearTimeout(layoutTimer);layoutTimer=setTimeout(()=>paintCurrent(md),45);
  clearTimeout(timer);show('Изменения…');timer=setTimeout(()=>flush(),150);
}
eye.addEventListener('click',async()=>{if(!item)return;eye.disabled=true;try{item.visible=await toggleNativeVisibility(item.id);paintEye(eye,item.visible);}catch(e){show(e.message||String(e),true);}finally{eye.disabled=false;}});
category.addEventListener('change',()=>{
  if(!item||closing)return;
  const next=category.value;category.disabled=true;const saved=flush();
  // A new text write queues after this colour operation, never overwrites it.
  pending=saved.then(async ok=>{
    try{
      if(!ok)throw Error('Сначала сохрани текст.');
      await changeNativeColor(item.id,next);
      item.metadata[KEY].color=next;$('quickTitle').textContent=PALETTES[next].full;
      paintCurrent();show('Сохранено');return true;
    }catch(e){category.value=item.metadata[KEY].color;show(e.message||String(e),true);return false;}
    finally{if(!closing)category.disabled=false;}
  });
});

function flush(){
  clearTimeout(timer);timer=null;
  if(!item)return Promise.resolve(false);
  const md=input.value,signature=JSON.stringify([md,width.value]),manual=width.value?Number(width.value):null;
  const savedDraft=draft;
  pending=pending.catch(()=>false).then(async()=>{
    if(signature===last){clearDraft(savedDraft);return true;}
    try{
      const [latest]=await OBR.scene.items.getItems([item.id]);if(!isGMCard(latest))throw Error('Карточка не найдена.');
      const state=stateFor(md,latest.metadata[KEY].color,latest.text.style.fontSize||FONT_SIZE,manual);
      show('Сохранение…');await writeExisting(item.id,state,md);last=signature;clearDraft(savedDraft);
      show(snapshot()===last?'Сохранено':'Изменения…');return true;
    }catch(e){show(e.message||String(e),true);return false;}
  });
  return pending;
}
async function finish(){if(closing)return;closing=true;clearTimeout(resizeTimer);clearTimeout(layoutTimer);done.disabled=true;
  // Freeze editing while the final snapshot is being written.
  input.disabled=true;width.disabled=true;category.disabled=true;const ok=await flush();
  if(ok){try{await OBR.broadcast.sendMessage(UI_CHANNEL,{kind:'show-actions',id:item.id},{destination:'LOCAL'}).catch(()=>{});await OBR.popover.close(QUICK_ID);return;}catch(e){show(e.message||String(e),true);}}
  closing=false;done.disabled=false;input.disabled=false;width.disabled=false;category.disabled=false;paintCurrent();
}

input.addEventListener('blur',()=>{if(!closing)flush();});
width.addEventListener('change',schedule);
done.addEventListener('click',finish);
document.addEventListener('keydown',e=>{if(e.key==='Escape'||((e.ctrlKey||e.metaKey)&&e.key==='Enter')){e.preventDefault();e.stopPropagation();finish();}},true);
window.addEventListener('blur',()=>{if(item&&!closing)flush();});
OBR.onReady(async()=>{
  try{
    await requireGM();
    const id=new URLSearchParams(location.search).get('card');if(!id)throw Error('Карточка не выбрана.');
    [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
    const c=PALETTES[item.metadata[KEY].color];$('quickTitle').textContent=c.full;category.value=item.metadata[KEY].color;
    input.value=sourceFromItem(item);width.value=nativeWidth(item)??'';last=item.metadata[KEY].layout===SCENE_LAYOUT?snapshot():'';
    const recovered=readDraft(item.id);if(recovered){input.value=recovered.md;width.value=recovered.width??'';draft=recovered;flush();}
    input.disabled=false;width.disabled=false;category.disabled=false;done.disabled=false;eye.disabled=false;paintCurrent();if(item.metadata[KEY].layout!==SCENE_LAYOUT&&!recovered)flush();
    if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(queueSize);observer.observe(document.querySelector('.quick-tools'));}paintEye(eye,item.visible);show('Автосохранение');
    focusEnd(input);
  }catch(e){show(e.message||String(e),true);done.disabled=false;done.onclick=()=>OBR.popover.close(QUICK_ID);}
});
