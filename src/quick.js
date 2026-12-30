import OBR from '@owlbear-rodeo/sdk';
import {paintEye} from './visibility.js';
import {mountToolbar,focusEnd} from './editor-toolbar.js';
import {isGMCard,KEY,PALETTES,FONT_SIZE,PADDING,SCENE_LAYOUT} from './model.js';
import {stateFor,sourceFromItem} from './ui-shared.js';
import {writeExisting,nativeWidth,requireGM,QUICK_ID,toggleNativeVisibility} from './native.js';
import {storeDraft,readDraft,clearDraft} from './quick-draft.js';
const $=id=>document.getElementById(id), input=$('quickText'), width=$('quickWidth'),done=$('done'),status=$('quickStatus');
let item,last='',timer=null,pending=Promise.resolve(),closing=false,draft=null;
const snapshot=()=>JSON.stringify([input.value,width.value]);
function show(s,error=false){status.textContent=s;status.classList.toggle('error',error);}
const eye=$('quickEye');
$('quickToolbar').append(mountToolbar(input,{onChange:schedule}));input.disabled=true;
const params=new URLSearchParams(location.search);
const number=(k,fallback)=>{const n=Number(params.get(k));return n>0&&Number.isFinite(n)?n:fallback;};
const maxW=number('maxW',900),maxH=number('maxH',650),ratio=number('ratio',.6);
let popupW=number('w',340),popupH=0,resizeTimer=null;
function paintPaper(state){
  const p=PALETTES[state.color];const shell=document.querySelector('.quick-shell');
  for(const [key,value] of Object.entries({paper:p.paper,ink:p.ink,accent:p.accent,symbol:'"'+p.symbol+'"'}))shell.style.setProperty('--note-'+key,value);
  const target=Math.min(maxW,Math.max(Math.min(340,maxW),Math.ceil(state.width*ratio)));
  const factor=target/state.width;
  input.style.fontSize=(state.fontSize*factor)+'px';
  input.style.padding=Math.max(10,PADDING*factor)+'px';
  input.style.minHeight=Math.min(Math.max(64,(state.nativeHeight||state.actual)*factor),Math.max(64,maxH-78))+'px';
  input.style.maxHeight=Math.max(64,maxH-78)+'px';
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(async()=>{
    if(closing)return;
    try{
      if(Math.abs(target-popupW)>2){popupW=target;await OBR.popover.setWidth(QUICK_ID,target);}
      const toolbar=document.querySelector('.quick-tools').getBoundingClientRect().height||78;
      const height=Math.min(maxH,Math.max(150,Math.ceil(toolbar+Math.max(input.scrollHeight,input.getBoundingClientRect().height,(state.nativeHeight||state.actual)*factor))));
      if(Math.abs(height-popupH)>2){popupH=height;await OBR.popover.setHeight(QUICK_ID,height);}
    }catch(e){console.warn('GM Cards editor sizing:',e);}
  },60);
}
function paintCurrent(){if(item)paintPaper(stateFor(input.value,item.metadata[KEY].color,item.text.style.fontSize||FONT_SIZE,width.value?Number(width.value):null));}

function schedule(){if(!item||closing)return;paintCurrent();draft=storeDraft(item.id,input.value,width.value?Number(width.value):null);clearTimeout(timer);show('Изменения…');timer=setTimeout(()=>flush(),150);}
eye.addEventListener('click',async()=>{if(!item)return;eye.disabled=true;try{item.visible=await toggleNativeVisibility(item.id);paintEye(eye,item.visible);}catch(e){show(e.message||String(e),true);}finally{eye.disabled=false;}});
function flush(){
  clearTimeout(timer);timer=null;
  if(!item)return Promise.resolve(false);
  const signature=snapshot(),md=input.value,manual=width.value?Number(width.value):null;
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
async function finish(){if(closing)return;closing=true;done.disabled=true;
  // Freeze editing while the final snapshot is being written.
  input.disabled=true;width.disabled=true;const ok=await flush();
  if(ok){try{await OBR.popover.close(QUICK_ID);return;}catch(e){show(e.message||String(e),true);}}
  closing=false;done.disabled=false;input.disabled=false;width.disabled=false;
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
    const c=PALETTES[item.metadata[KEY].color];$('quickTitle').textContent=c.full;
    input.value=sourceFromItem(item);width.value=nativeWidth(item)??'';last=item.metadata[KEY].layout===SCENE_LAYOUT?snapshot():'';
    const recovered=readDraft(item.id);if(recovered){input.value=recovered.md;width.value=recovered.width??'';draft=recovered;flush();}
    input.disabled=false;width.disabled=false;done.disabled=false;eye.disabled=false;paintCurrent();if(item.metadata[KEY].layout!==SCENE_LAYOUT&&!recovered)flush();
    if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(()=>{if(!closing)paintCurrent();});observer.observe(document.querySelector('.quick-tools'));}paintEye(eye,item.visible);show('Автосохранение');
    focusEnd(input);
  }catch(e){show(e.message||String(e),true);done.disabled=false;done.onclick=()=>OBR.popover.close(QUICK_ID);}
});
