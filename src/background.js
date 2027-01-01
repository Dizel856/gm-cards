import OBR from '@owlbear-rodeo/sdk';
import {KEY,WIDTHS,isGMCard,configFor,chooseHeight,SCENE_LAYOUT} from './model.js';
import {TOOL_ID,MODE_ID,openQuick,nativeWidth,BASE,preflight,toggleNativeVisibility} from './native.js';
import {measureScene,stateFor,sourceFromItem} from './ui-shared.js';
import {resizeFromCorner} from './geometry.js';
import {richToPlain,markdownToRich} from './markdown.js';
import {cardLayout} from './card-layout.js';
import {decodeRich} from './rich-source.js';
import {createDisplaySync,isEyeHit} from './scene-display.js';
import {installDraftRecovery} from './quick-draft.js';
const icon=new URL('icon.svg',BASE).href;
const previous=new Map(),timers=new Map();
const signature=i=>JSON.stringify([i.text.type,i.text.type==='RICH'?i.text.richText:i.text.plainText,i.text.style.fontSize]);
async function notifyError(error){try{await OBR.notification.show('GM Cards: '+(error.message||error),'ERROR');}catch{}}
async function fitNativeEdit(id,expected,growOnly=false){
  try{
    if(await OBR.player.getRole()!=='GM'||!await OBR.scene.isReady())return;
    const [item]=await OBR.scene.items.getItems([id]);
    if(!isGMCard(item)||signature(item)!==expected)return;
    const rich=item.text.type==='RICH'?item.text.richText:markdownToRich(item.text.plainText);
    const font=item.text.style.fontSize;
    const width=nativeWidth(item),source=sourceFromItem(item);
    let p;
    if(growOnly){
      // Existing notes only grow when needed. Keep their current width
      // and top-left position rather than rearranging the master's scene.
      if(!WIDTHS.includes(item.image.width))return;
      const needed=chooseHeight(cardLayout(decodeRich(source),item.image.width,font,measureScene).height+4);
      if(!needed||needed<=item.image.height)return;
      p={width:item.image.width,height:needed};
    }else{
      const state=stateFor(source,item.metadata[KEY].color,font,width);p={width:state.width,height:state.nativeHeight};
    }
    if(!p.height)return;
    const conf=configFor(item.metadata[KEY].color,font,rich,p.height,richToPlain(rich),BASE,p.width,width);
    if(item.image.url===conf.image.url&&item.text.width===p.width&&item.text.height===p.height&&item.metadata[KEY].layout===SCENE_LAYOUT)return;
    await preflight(conf.image.url);
    // Re-read before writing: a native editor or another GM may have changed the card.
    const [latest]=await OBR.scene.items.getItems([id]);
    if(!isGMCard(latest)||signature(latest)!==expected||latest.image.url!==item.image.url)return;
    const dpi=await OBR.scene.grid.getDpi();
    await OBR.scene.items.updateItems([latest],items=>{for(const it of items){
      if(it.image.width!==p.width||it.image.height!==p.height)it.position=resizeFromCorner(it,p.width,p.height,dpi);
      it.image=conf.image;it.grid={...it.grid,offset:{x:p.width/2,y:p.height/2}};
      it.text={...it.text,width:p.width,height:p.height};it.metadata={...it.metadata,[KEY]:{...it.metadata[KEY],layout:SCENE_LAYOUT}};
    }});
  }catch(e){console.warn('GM Cards fit:',e);}
}
function track(items){
  const seen=new Set();
  for(const item of items.filter(isGMCard)){
    seen.add(item.id);const sig=signature(item),before=previous.get(item.id);
    previous.set(item.id,{sig,url:item.image.url,width:item.text.width,height:item.text.height});
    // One-time compatibility check for previously saved cards; no resize
    // if the updated scene layout already fits the old paper.
    if(!before&&item.metadata[KEY].layout!==SCENE_LAYOUT){
      timers.set(item.id,setTimeout(()=>{timers.delete(item.id);fitNativeEdit(item.id,sig,true);},600));
    }
    // Only re-fit native text edits. Our own writes update image & text geometry together.
    if(before&&before.sig!==sig&&before.url===item.image.url&&before.width===item.text.width&&before.height===item.text.height){
      clearTimeout(timers.get(item.id));
      timers.set(item.id,setTimeout(()=>{timers.delete(item.id);fitNativeEdit(item.id,sig);},850));
    }
  }
  for(const id of previous.keys())if(!seen.has(id)){previous.delete(id);clearTimeout(timers.get(id));timers.delete(id);}
}
const display=createDisplaySync();
let gm=false,gridDpi=160,sceneItems=[],registered=false,working=false,lastEye={id:null,at:0};
function sync(items){sceneItems=items;display.sync(items,gm,gridDpi);if(gm)track(items);}
function eyeTarget(e){
  if(isGMCard(e.target))return isEyeHit(e.target,e.pointerPosition,gridDpi)?e.target:null;
  if(e.target)return null;
  return sceneItems.filter(i=>isEyeHit(i,e.pointerPosition,gridDpi)).sort((a,b)=>b.zIndex-a.zIndex)[0]??null;
}
async function registerGM(){
  if(registered)return;registered=true;
  try{
    await OBR.tool.create({id:TOOL_ID,icons:[{icon,label:'GM Cards · движение и двойной клик',filter:{roles:['GM']}}],defaultMode:MODE_ID});
    await OBR.tool.createMode({id:MODE_ID,icons:[{icon,label:'Переместить, открыть редактор или нажать глазик',filter:{activeTools:[TOOL_ID],roles:['GM']}}],
      // Returning true for this filter delegates drag to Owlbear's native
      // Move tool instead of consuming the drag with a custom mode.
      preventDrag:{roles:['GM']},
      async onToolClick(_,e){
        if(!gm||e.transformer)return true;
        const item=eyeTarget(e);if(!item)return true;
        if(lastEye.id===item.id&&Date.now()-lastEye.at<300)return false;
        lastEye={id:item.id,at:Date.now()};
        try{await toggleNativeVisibility(item.id);await OBR.player.select([item.id],true);}catch(error){notifyError(error);}
        return false;
      },
      async onToolDoubleClick(_,e){
        if(!gm||!isGMCard(e.target))return true;
        if(eyeTarget(e))return false;
        try{await openQuick(e.target,e.pointerPosition);}catch(error){notifyError(error);}
        return false;
      }});
  }catch(e){notifyError(e);}
  try{
    await OBR.contextMenu.create({id:'club.gm-cards/quick-menu',icons:[{icon,label:'GM Cards · текст',filter:{min:1,max:1,roles:['GM'],every:[{key:['metadata',KEY,'v'],value:1}]}}],
      onClick(context){const item=context.items[0];if(gm&&isGMCard(item))openQuick(item,context.selectionBounds.center).catch(notifyError);}});
  }catch(e){notifyError(e);}
  try{
    await OBR.contextMenu.create({id:'club.gm-cards/visibility',icons:[false,true].map(visible=>({icon:new URL(visible?'eye.svg':'eye-off.svg',BASE).href,label:visible?'Скрыть карточку от игроков':'Показать карточку игрокам',filter:{min:1,max:1,roles:['GM'],every:[{key:['metadata',KEY,'v'],value:1},{key:'visible',value:visible}]}})),
      onClick(context){const item=context.items[0];if(gm&&isGMCard(item))toggleNativeVisibility(item.id).catch(notifyError);}});
  }catch(e){notifyError(e);}
}
OBR.onReady(async()=>{
  gm=await OBR.player.getRole()==='GM';
  const drafts=installDraftRecovery();
  async function init(){
    display.reset();previous.clear();for(const timer of timers.values())clearTimeout(timer);timers.clear();drafts.reset();
    if(!await OBR.scene.isReady()){sceneItems=[];return;}
    gridDpi=await OBR.scene.grid.getDpi();
    const items=await OBR.scene.items.getItems();
    sync(items);if(gm)drafts.recover(items);
  }
  try{
    if(gm)await registerGM();
    OBR.scene.items.onChange(sync);
    OBR.scene.onReadyChange(()=>init().catch(console.warn));
    OBR.scene.grid.onChange(grid=>{if(grid.dpi&&grid.dpi!==gridDpi){gridDpi=grid.dpi;display.sync(sceneItems,gm,gridDpi);}});
    OBR.player.onChange(player=>{
      const next=player.role==='GM';if(gm===next)return;gm=next;
      if(gm){registerGM().catch(console.warn);drafts.recover(sceneItems);}
      else drafts.reset();
      display.sync(sceneItems,gm,gridDpi);
    });
    await init();
  }catch(e){console.warn(e);}
});
