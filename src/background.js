import OBR from '@owlbear-rodeo/sdk';
import {KEY,WIDTHS,isGMCard,layoutFor,configFor} from './model.js';
import {TOOL_ID,MODE_ID,openQuick,nativeWidth,BASE,preflight,toggleNativeVisibility} from './native.js';
import {measure,domMeasure} from './ui-shared.js';
import {richToPlain,markdownToRich} from './markdown.js';
const icon=new URL('icon.svg',BASE).href;
const previous=new Map(),timers=new Map();
const signature=i=>JSON.stringify([i.text.type,i.text.type==='RICH'?i.text.richText:i.text.plainText,i.text.style.fontSize]);
async function notifyError(error){try{await OBR.notification.show('GM Cards: '+(error.message||error),'ERROR');}catch{}}
async function fitNativeEdit(id,expected){
  try{
    if(await OBR.player.getRole()!=='GM'||!await OBR.scene.isReady())return;
    const [item]=await OBR.scene.items.getItems([id]);
    if(!isGMCard(item)||signature(item)!==expected)return;
    const rich=item.text.type==='RICH'?item.text.richText:markdownToRich(item.text.plainText);
    const font=item.text.style.fontSize;
    const width=nativeWidth(item),p=layoutFor(rich,font,measure,width,domMeasure);
    if(!p.height)return;
    const conf=configFor(item.metadata[KEY].color,font,rich,p.height,richToPlain(rich),BASE,p.width,width);
    if(item.image.url===conf.image.url&&item.text.width===p.width&&item.text.height===p.height)return;
    await preflight(conf.image.url);
    // Re-read before writing: a native editor or another GM may have changed the card.
    const [latest]=await OBR.scene.items.getItems([id]);
    if(!isGMCard(latest)||signature(latest)!==expected||latest.image.url!==item.image.url)return;
    await OBR.scene.items.updateItems([latest],items=>{for(const it of items){
      it.image=conf.image;it.grid={...it.grid,offset:{x:p.width/2,y:p.height/2}};
      it.text={...it.text,width:p.width,height:p.height};it.metadata={...it.metadata,...conf.metadata};
    }});
  }catch(e){console.warn('GM Cards fit:',e);}
}
function track(items){
  const seen=new Set();
  for(const item of items.filter(isGMCard)){
    seen.add(item.id);const sig=signature(item),before=previous.get(item.id);
    previous.set(item.id,{sig,url:item.image.url,width:item.text.width,height:item.text.height});
    // Only re-fit native text edits. Our own writes update image & text geometry together.
    if(before&&before.sig!==sig&&before.url===item.image.url&&before.width===item.text.width&&before.height===item.text.height){
      clearTimeout(timers.get(item.id));
      timers.set(item.id,setTimeout(()=>{timers.delete(item.id);fitNativeEdit(item.id,sig);},850));
    }
  }
  for(const id of previous.keys())if(!seen.has(id)){previous.delete(id);clearTimeout(timers.get(id));timers.delete(id);}
}
OBR.onReady(async()=>{
  if(await OBR.player.getRole()!=='GM')return;
  try{
    await OBR.tool.create({id:TOOL_ID,icons:[{icon,label:'GM Cards · двойной клик',filter:{roles:['GM']}}],defaultMode:MODE_ID});
    await OBR.tool.createMode({id:MODE_ID,icons:[{icon,label:'Редактировать карточку двойным кликом',filter:{activeTools:[TOOL_ID],roles:['GM']}}],
      async onToolDoubleClick(_,e){
        if(!isGMCard(e.target))return true;
        try{await openQuick(e.target,e.pointerPosition);}catch(error){notifyError(error);}
        return false;
      }});
  }catch(e){notifyError(e);}
  try{
    await OBR.contextMenu.create({id:'club.gm-cards/quick-menu',icons:[{icon,label:'GM Cards · текст',filter:{min:1,max:1,roles:['GM'],every:[{key:['metadata',KEY,'v'],value:1}]}}],
      onClick(context){const item=context.items[0];if(isGMCard(item))openQuick(item,context.selectionBounds.center).catch(notifyError);}});
  }catch(e){notifyError(e);}
  try{
    await OBR.contextMenu.create({id:'club.gm-cards/visibility',icons:[false,true].map(visible=>({icon:new URL(visible?'eye.svg':'eye-off.svg',BASE).href,label:visible?'Скрыть карточку от игроков':'Показать карточку игрокам',filter:{min:1,max:1,roles:['GM'],every:[{key:['metadata',KEY,'v'],value:1},{key:'visible',value:visible}]}})),
      onClick(context){const item=context.items[0];if(isGMCard(item))toggleNativeVisibility(item.id).catch(notifyError);}});
  }catch(e){notifyError(e);}
  async function init(){previous.clear();for(const timer of timers.values())clearTimeout(timer);timers.clear();if(await OBR.scene.isReady())track(await OBR.scene.items.getItems());}
  try{await init();OBR.scene.items.onChange(track);OBR.scene.onReadyChange(()=>init().catch(console.warn));}catch(e){console.warn(e);}
});
