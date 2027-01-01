import OBR from '@owlbear-rodeo/sdk';
import {paintEye} from './visibility.js';
import {mountToolbar,focusEnd} from './editor-toolbar.js';
import {isGMCard,KEY,PALETTES,FONT_SIZE,SCENE_LAYOUT} from './model.js';
import {stateFor,sourceFromItem,localRead,localWrite} from './ui-shared.js';
import {writeExisting,nativeWidth,requireGM,QUICK_ID,toggleNativeVisibility,changeNativeColor,UI_CHANNEL,quickEditorBox} from './native.js';
import {storeDraft,readDraft,clearDraft} from './quick-draft.js';
const $=id=>document.getElementById(id), input=$('quickText'), width=$('quickWidth'),done=$('done'),status=$('quickStatus');
let item,last='',timer=null,pending=Promise.resolve(),closing=false,draft=null;
const snapshot=()=>JSON.stringify([input.value,width.value]);
function show(s,error=false){status.textContent=(demo?'Демо · ':'')+s;status.classList.toggle('error',error);status.dataset.state=error?'error':s==='Сохранено'?'saved':s==='Сохранение…'||s==='Изменения…'?'saving':'idle';}
const eye=$('quickEye'),category=$('quickColor');
$('quickToolbar').append(mountToolbar(input,{onChange:schedule}));input.disabled=true;
const demo=!OBR.isAvailable&&new URLSearchParams(location.search).has('demo');
const demoKey='gm-cards:editor-demo:1';
const shell=document.querySelector('.quick-shell');
// A cached background page may still open quick.html with the old compact
// dimensions. Repair the actual popover once, independently of card content.
async function ensureEditorSize(){
  const settled=await Promise.allSettled([
    OBR.viewport.getWidth(),OBR.viewport.getHeight(),
    OBR.popover.getWidth(QUICK_ID),OBR.popover.getHeight(QUICK_ID)
  ]);
  const value=(result)=>result.status==='fulfilled'&&Number.isFinite(result.value)&&result.value>0?result.value:null;
  const [vw,vh,pw,ph]=settled.map(value);
  const target=quickEditorBox(vw??1024,vh??768);
  // Check both the configured size and the real iframe: some host paths
  // reuse a popover whose actual dimensions lag behind the new manifest.
  const differs=(actual,wanted)=>actual!=null&&Math.abs(actual-wanted)>3;
  const widthMismatch=differs(pw,target.width)||differs(window.innerWidth,target.width);
  const heightMismatch=differs(ph,target.height)||differs(window.innerHeight,target.height);
  // Height comes first so the input is usable even if only one resize succeeds.
  if(heightMismatch)await OBR.popover.setHeight(QUICK_ID,target.height).catch(e=>console.warn('GM Cards editor height:',e));
  if(widthMismatch)await OBR.popover.setWidth(QUICK_ID,target.width).catch(e=>console.warn('GM Cards editor width:',e));
}
function paintCurrent(){
  if(!item)return;
  const p=PALETTES[item.metadata[KEY].color];
  for(const [key,value] of Object.entries({paper:p.paper,ink:p.ink,accent:p.accent}))shell.style.setProperty('--note-'+key,value);
}
function schedule(value){
  if(!item||closing)return;
  const md=typeof value==='string'?value:input.value;
  if(!demo)draft=storeDraft(item.id,md,width.value?Number(width.value):null);
  clearTimeout(timer);show('Изменения…');timer=setTimeout(()=>flush(),150);
}
eye.addEventListener('click',async()=>{if(!item)return;eye.disabled=true;try{item.visible=demo?!item.visible:await toggleNativeVisibility(item.id);paintEye(eye,item.visible);if(demo)saveDemo();}catch(e){show(e.message||String(e),true);}finally{eye.disabled=false;}});
category.addEventListener('change',()=>{
  if(!item||closing)return;
  const next=category.value;category.disabled=true;const saved=flush();
  // A new text write queues after this colour operation, never overwrites it.
  pending=saved.then(async ok=>{
    try{
      if(!ok)throw Error('Сначала сохрани текст.');
      if(!demo)await changeNativeColor(item.id,next);
      item.metadata[KEY].color=next;$('quickTitle').textContent=PALETTES[next].full;
      paintCurrent();if(demo)saveDemo();show('Сохранено');return true;
    }catch(e){category.value=item.metadata[KEY].color;show(e.message||String(e),true);return false;}
    finally{if(!closing)category.disabled=false;}
  });
});

function saveDemo(){
  localWrite(demoKey,{md:input.value,color:item.metadata[KEY].color,visible:item.visible,width:width.value});
}
function flush(){
  clearTimeout(timer);timer=null;
  if(!item)return Promise.resolve(false);
  if(demo){saveDemo();last=snapshot();show('Сохранено');return Promise.resolve(true);}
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
async function finish(){if(closing)return;if(demo){await flush();return;}closing=true;done.disabled=true;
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
if(demo){
  // Same editor UI as inside Owlbear, with a local example and no SDK writes.
  document.body.classList.add('quick-demo');
  const saved=localRead(demoKey,{md:'## Лавка «Старый грифон»\n\n**Торговец:** Гаррет Вейл.\n\n| Товар | Цена | Запас |\n| --- | --- | --- |\n| Длинный меч | 15 зм | 2 |\n| Лечебное зелье | 50 зм | 3 |\n\n*Торг возможен при удачной проверке.*',color:'purple',visible:false,width:''});
  item={id:'demo',metadata:{[KEY]:{color:Object.hasOwn(PALETTES,saved.color)?saved.color:'purple'}},visible:!!saved.visible};
  input.value=saved.md;category.value=item.metadata[KEY].color;width.value=saved.width??'';
  input.disabled=false;width.disabled=false;category.disabled=false;done.disabled=false;eye.disabled=false;
  last=snapshot();paintCurrent();paintEye(eye,item.visible);done.title='Сохранить демо';show('Автосохранение');focusEnd(input);
}else OBR.onReady(async()=>{
  try{
    await requireGM();
    await ensureEditorSize().catch(e=>console.warn('GM Cards editor size:',e));
    const id=new URLSearchParams(location.search).get('card');if(!id)throw Error('Карточка не выбрана.');
    [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
    const c=PALETTES[item.metadata[KEY].color];$('quickTitle').textContent=c.full;category.value=item.metadata[KEY].color;
    input.value=sourceFromItem(item);width.value=nativeWidth(item)??'';last=item.metadata[KEY].layout===SCENE_LAYOUT?snapshot():'';
    const recovered=readDraft(item.id);if(recovered){input.value=recovered.md;width.value=recovered.width??'';draft=recovered;flush();}
    input.disabled=false;width.disabled=false;category.disabled=false;done.disabled=false;eye.disabled=false;paintCurrent();if(item.metadata[KEY].layout!==SCENE_LAYOUT&&!recovered)flush();
    paintEye(eye,item.visible);show('Автосохранение');
    focusEnd(input);
  }catch(e){show(e.message||String(e),true);done.disabled=false;done.onclick=()=>OBR.popover.close(QUICK_ID);}
});
