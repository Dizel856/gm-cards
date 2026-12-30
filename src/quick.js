import OBR from '@owlbear-rodeo/sdk';
import {paintEye} from './visibility.js';
import {mountToolbar,focusEnd} from './editor-toolbar.js';
import {isGMCard,KEY,PALETTES,FONT_SIZE} from './model.js';
import {stateFor,sourceFromItem} from './ui-shared.js';
import {writeExisting,nativeWidth,requireGM,QUICK_ID,toggleNativeVisibility} from './native.js';
const $=id=>document.getElementById(id), input=$('quickText'), width=$('quickWidth'),done=$('done'),status=$('quickStatus');
let item,last='',timer=null,pending=Promise.resolve(),closing=false;
const snapshot=()=>JSON.stringify([input.value,width.value]);
function show(s,error=false){status.textContent=s;status.classList.toggle('error',error);}
const eye=$('quickEye');
input.before(mountToolbar(input,{onChange:schedule}));input.disabled=true;
function schedule(){clearTimeout(timer);show('Изменения…');timer=setTimeout(()=>flush(),250);}
eye.addEventListener('click',async()=>{if(!item)return;eye.disabled=true;try{item.visible=await toggleNativeVisibility(item.id);paintEye(eye,item.visible);}catch(e){show(e.message||String(e),true);}finally{eye.disabled=false;}});
function flush(){
  clearTimeout(timer);timer=null;
  if(!item)return Promise.resolve(false);
  const signature=snapshot(),md=input.value,manual=width.value?Number(width.value):null;
  pending=pending.catch(()=>false).then(async()=>{
    if(signature===last)return true;
    try{
      const [latest]=await OBR.scene.items.getItems([item.id]);if(!isGMCard(latest))throw Error('Карточка не найдена.');
      const state=stateFor(md,latest.metadata[KEY].color,latest.text.style.fontSize||FONT_SIZE,manual);
      show('Сохранение…');await writeExisting(item.id,state,md);last=signature;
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
document.addEventListener('keydown',e=>{if(e.key==='Escape'||((e.ctrlKey||e.metaKey)&&e.key==='Enter')){e.preventDefault();finish();}});
OBR.onReady(async()=>{
  try{
    await requireGM();
    const id=new URLSearchParams(location.search).get('card');if(!id)throw Error('Карточка не выбрана.');
    [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
    const c=PALETTES[item.metadata[KEY].color];$('quickTitle').textContent=c.full;
    input.value=sourceFromItem(item);width.value=nativeWidth(item)??'';last=snapshot();
    input.disabled=false;width.disabled=false;done.disabled=false;eye.disabled=false;paintEye(eye,item.visible);show('Автосохранение');
    focusEnd(input);
  }catch(e){show(e.message||String(e),true);done.disabled=false;done.onclick=()=>OBR.popover.close(QUICK_ID);}
});
