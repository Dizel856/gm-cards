import OBR from '@owlbear-rodeo/sdk';
import {isGMCard,KEY} from './model.js';
import {requireGM,openQuick,changeNativeColor,toggleNativeVisibility,ACTIONS_ID} from './native.js';
import {cardControls} from './card-controls.js';
const id=new URLSearchParams(location.search).get('card');
let item=null,busy=false;
async function action(fn){
  if(!item||busy)return;
  busy=true;controls.disable(true);
  try{await requireGM();const [latest]=await OBR.scene.items.getItems([id]);if(!isGMCard(latest))throw Error('Карточка не найдена.');await fn(latest);}
  catch(e){await OBR.notification.show('GM Cards: '+(e.message||e),'ERROR').catch(()=>{});}
  finally{busy=false;controls.disable(false);}
}
const controls=cardControls({
  onEdit:()=>action(latest=>openQuick(latest,latest.position)),
  onEye:()=>action(async latest=>{item={...latest,visible:await toggleNativeVisibility(id)};controls.paint(item.metadata[KEY].color,item.visible);}),
  onColor:color=>action(async latest=>{if(color===latest.metadata[KEY].color)return;await changeNativeColor(id,color);controls.paint(color,latest.visible);}),
});
document.getElementById('cardActions').append(controls.root);controls.disable(true);
OBR.onReady(async()=>{
  try{await requireGM();[item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
    controls.paint(item.metadata[KEY].color,item.visible);controls.disable(false);
    OBR.scene.items.onChange(items=>{const next=items.find(i=>i.id===id);if(!isGMCard(next)){void OBR.popover.close(ACTIONS_ID);return;}item=next;controls.paint(item.metadata[KEY].color,item.visible);});
  }catch(e){void OBR.popover.close(ACTIONS_ID);}
});
