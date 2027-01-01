import OBR from '@owlbear-rodeo/sdk';
import {KEY,WIDTHS,isGMCard,configFor,chooseHeight,SCENE_LAYOUT,PALETTES,FONT_SIZE} from './model.js';
import {TOOL_ID,MODE_ID,PLACE_MODE_ID,UI_CHANNEL,ACTIONS_ID,QUICK_ID,openQuick,openCardActions,cardActionsPosition,createNative,nativeWidth,BASE,preflight,toggleNativeVisibility} from './native.js';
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
let gm=false,gridDpi=160,sceneItems=[],registered=false,lastEye={id:null,at:0};
let placement=null,placing=false,selectedId=null,selectedGeometry=null,actionsTimer=null,actionEpoch=0,actionsKey=null,viewTimer=null,viewStamp=null,viewBusy=false;
const tell=(data)=>OBR.broadcast.sendMessage(UI_CHANNEL,data,{destination:'LOCAL'}).catch(()=>{});
const selectedItem=()=>sceneItems.find(i=>i.id===selectedId&&isGMCard(i));
const actionGeometry=i=>i?JSON.stringify([i.id,i.position,i.scale,i.rotation,i.image.width,i.image.height,i.grid,gridDpi]):null;
function stopViewMonitor(){clearInterval(viewTimer);viewTimer=null;viewStamp=null;}
function watchView(){
  if(viewTimer!==null)return;
  // There is no viewport-change event in SDK 3.1. Poll only while the
  // tiny contextual toolbar is open; never poll while just reading notes.
  viewTimer=setInterval(async()=>{
    if(viewBusy)return;viewBusy=true;
    try{
      if(!gm||!selectedId||placement||placing||await OBR.popover.getWidth(ACTIONS_ID)==null){stopViewMonitor();actionsKey=null;return;}
      const [position,scale]=await Promise.all([OBR.viewport.getPosition(),OBR.viewport.getScale()]);
      const stamp=JSON.stringify([position,scale]);
      if(viewStamp!==null&&viewStamp!==stamp)scheduleActions(true);
      viewStamp=stamp;
    }catch{stopViewMonitor();}
    finally{viewBusy=false;}
  },500);
}
function closeActions(){
  actionEpoch++;clearTimeout(actionsTimer);actionsTimer=null;actionsKey=null;stopViewMonitor();
  return OBR.popover.close(ACTIONS_ID).catch(()=>{});
}
function scheduleActions(force=false){
  if(!gm||placement||placing||!selectedId)return;
  const item=selectedItem();if(!item)return;
  const geometry=actionGeometry(item);
  if(!force&&geometry===selectedGeometry)return;
  selectedGeometry=geometry;clearTimeout(actionsTimer);
  const epoch=++actionEpoch;
  actionsTimer=setTimeout(async()=>{
    try{
      if(epoch!==actionEpoch||!gm||placement||placing)return;
      if(await OBR.popover.getWidth(QUICK_ID)!=null)return;
      const current=selectedItem();if(!current)return;
      const box=await cardActionsPosition(current,gridDpi);
      if(epoch!==actionEpoch||!gm||selectedId!==current.id||placement||placing)return;
      if(!box){await closeActions();return;}
      const key=JSON.stringify([current.id,box]);
      if(key===actionsKey&&await OBR.popover.getWidth(ACTIONS_ID)!=null)return;
      await openCardActions(current,box);
      if(epoch===actionEpoch){actionsKey=key;watchView();}
      else if(!selectedId||!gm)await closeActions();
    }catch(e){console.warn('GM Cards actions:',e);}
  },100);
}
function selectCards(ids){
  const id=Array.isArray(ids)&&ids.length===1?ids[0]:null;
  if(id===selectedId)return;
  selectedId=id;selectedGeometry=null;void closeActions();
  if(id)scheduleActions(true);
}
function sync(items){
  sceneItems=items;display.sync(items,gm,gridDpi);
  if(gm){track(items);if(selectedId&&!selectedItem()){selectedId=null;void closeActions();}else scheduleActions();}
}
async function restoreTool(request){
  if(!request)return;
  try{
    if(request.tool){await OBR.tool.activateTool(request.tool);
      if(request.mode)await OBR.tool.activateMode(request.tool,request.mode).catch(()=>{});
      else if(request.tool===TOOL_ID)await OBR.tool.activateMode(TOOL_ID,MODE_ID).catch(()=>{});
    }else await OBR.tool.activateMode(TOOL_ID,MODE_ID).catch(()=>{});
  }catch(e){console.warn('GM Cards restore tool:',e);}
}
async function cancelPlacement(restore=true){
  const request=placement;placement=null;
  if(restore)await restoreTool(request);
  if(request)await tell({kind:'placement-cancelled',nonce:request.nonce});
}
async function armPlacement(data){
  if(!gm||!Object.hasOwn(PALETTES,data.color)||!await OBR.scene.isReady())return;
  if(placing){await tell({kind:'placement-error',nonce:data.nonce,message:'Предыдущая карточка ещё создаётся. Попробуй через мгновение.'});return;}
  if(placement?.nonce===data.nonce)return;
  const prior=placement;
  try{
    const tool=prior?.tool??await OBR.tool.getActiveTool();
    const mode=prior?.mode??await OBR.tool.getActiveToolMode();
    placement={color:data.color,nonce:data.nonce,tool,mode};
    await closeActions();
    if(!prior){await OBR.tool.activateTool(TOOL_ID);await OBR.tool.activateMode(TOOL_ID,PLACE_MODE_ID);}
    await tell({kind:'placement-ready',nonce:data.nonce});
    await OBR.action.close().catch(()=>{});
    await OBR.notification.show('GM Cards: '+PALETTES[data.color].label+' — кликни на столе. Esc — отмена.','INFO').catch(()=>{});
  }catch(e){await cancelPlacement();await tell({kind:'placement-error',nonce:data.nonce,message:e.message||String(e)});notifyError(e);}
}
async function finishPlacement(event){
  const request=placement,point=event.pointerPosition;
  if(!request||placing||!gm||event.transformer||!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return false;
  placement=null;placing=true;
  try{
    await restoreTool(request);
    const state=stateFor('',request.color,FONT_SIZE,null);
    const id=await createNative(state,'',false,point);
    const [item]=await OBR.scene.items.getItems([id]);
    if(isGMCard(item)){selectedId=id;selectedGeometry=actionGeometry(item);await openQuick(item,point);}
    await tell({kind:'placement-done',nonce:request.nonce});
  }catch(e){notifyError(e);}
  finally{placing=false;}
  return false;
}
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
    await OBR.tool.createMode({id:PLACE_MODE_ID,icons:[{icon,label:'Поставить новую карточку',filter:{activeTools:[TOOL_ID],roles:['GM']}}],
      cursors:[{cursor:'crosshair'}],
      onToolClick(_,event){return finishPlacement(event);},
      onToolDragEnd(_,event){void finishPlacement(event);},
      onToolDragCancel(){void cancelPlacement();},
      onKeyDown(_,event){if(event.key==='Escape')void cancelPlacement();},
      onDeactivate(){if(placement&&!placing)void cancelPlacement(false);}
    });
  }catch(e){notifyError(e);}
  try{
    await OBR.contextMenu.create({id:'club.gm-cards/quick-menu',icons:[{icon,label:'GM Cards · редактировать',filter:{min:1,max:1,roles:['GM'],every:[{key:['metadata',KEY,'v'],value:1}]}}],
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
    await cancelPlacement(false);selectedId=null;selectedGeometry=null;await closeActions();display.reset();previous.clear();for(const timer of timers.values())clearTimeout(timer);timers.clear();drafts.reset();
    if(!await OBR.scene.isReady()){sceneItems=[];return;}
    gridDpi=await OBR.scene.grid.getDpi();
    const items=await OBR.scene.items.getItems();
    sync(items);if(gm){drafts.recover(items);selectCards(await OBR.player.getSelection());}
  }
  try{
    if(gm)await registerGM();
    OBR.scene.items.onChange(sync);
    OBR.broadcast.onMessage(UI_CHANNEL,({data})=>{if(data?.kind==='place')void armPlacement(data);else if(data?.kind==='show-actions'&&data.id===selectedId){actionsKey=null;scheduleActions(true);}});
    OBR.scene.onReadyChange(()=>init().catch(console.warn));
    OBR.scene.grid.onChange(grid=>{if(grid.dpi&&grid.dpi!==gridDpi){gridDpi=grid.dpi;display.sync(sceneItems,gm,gridDpi);scheduleActions(true);}});
    OBR.player.onChange(player=>{
      const next=player.role==='GM';if(gm===next){if(gm)selectCards(player.selection);return;}gm=next;
      if(gm){registerGM().catch(console.warn);drafts.recover(sceneItems);selectCards(player.selection);}
      else {drafts.reset();selectedId=null;void cancelPlacement(false);void closeActions();}
      display.sync(sceneItems,gm,gridDpi);
    });
    await init();
  }catch(e){console.warn(e);}
});
