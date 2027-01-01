import OBR,{buildImage} from '@owlbear-rodeo/sdk';
import {KEY,configFor,isGMCard,WIDTHS,FONT_SIZE,PALETTES,cardName} from './model.js';
import {rememberSource,sharedSource,sourceFromItem} from './ui-shared.js';
import {cardWorldPoint,resizeFromCorner,screenRect} from './geometry.js';
export const BASE=new URL('./',location.href);
export const QUICK_ID='club.gm-cards/quick-edit';
export const TOOL_ID='club.gm-cards/tool';
export const MODE_ID='club.gm-cards/tool/edit';
export const PLACE_MODE_ID='club.gm-cards/tool/place';
export const ACTIONS_ID='club.gm-cards/card-actions';
export const UI_CHANNEL='club.gm-cards/ui';
export const VERSION='0.9.0';
export function nativeWidth(item){const w=item.metadata?.[KEY]?.manualWidth;return WIDTHS.includes(w)?w:null;}
export async function requireGM(){
  if(await OBR.player.getRole()!=='GM'||!await OBR.scene.isReady())throw Error('Открой сцену в роли мастера.');
}
const imageChecks=new Map();
export async function preflight(url){
  if(imageChecks.has(url))return imageChecks.get(url);
  const checked=new Promise((resolve,reject)=>{
    const img=new Image(),timer=setTimeout(()=>reject(Error('Не загрузился фон карточки. Проверь папку cards/ на хостинге.')),5000);
    img.onload=()=>{clearTimeout(timer);resolve();};
    img.onerror=()=>{clearTimeout(timer);reject(Error('Фон карточки недоступен. Проверь папку cards/ на хостинге.'));};img.src=url;
  });
  if(imageChecks.size>=64)imageChecks.delete(imageChecks.keys().next().value);
  imageChecks.set(url,checked);
  try{await checked;}catch(e){if(imageChecks.get(url)===checked)imageChecks.delete(url);throw e;}
}
export async function writeExisting(id,state,md,options={}){
  await requireGM();
  if(!state.nativeHeight)throw Error('Слишком большая карточка: разбей текст на несколько заметок.');
  const conf=configFor(state.color,state.fontSize,state.nativeRich,state.nativeHeight,state.nativePlain,BASE,state.width,state.manualWidth);
  await preflight(conf.image.url);
  const [item]=await OBR.scene.items.getItems([id]);
  if(!isGMCard(item))throw Error('Карточка больше не находится на открытой сцене.');
  const dpi=await OBR.scene.grid.getDpi();
  rememberSource(id,md,state.nativeRich);
  await OBR.scene.items.updateItems([item],items=>{
    for(const it of items){
      if(it.image.width!==state.width||it.image.height!==state.nativeHeight)it.position=resizeFromCorner(it,state.width,state.nativeHeight,dpi);
      it.image=conf.image;it.text=conf.text;it.name=conf.name;it.textItemType='TEXT';
      it.grid={...it.grid,offset:{x:state.width/2,y:state.nativeHeight/2}};
      it.metadata={...it.metadata,...conf.metadata,[KEY]:{...conf.metadata[KEY],revision:(it.metadata[KEY].revision||0)+1,source:(options.visible??it.visible)?sharedSource(md,state.nativeRich)??null:null}};
      if(typeof options.visible==='boolean')it.visible=options.visible;
    }
  });
}
export async function changeNativeColor(id,color){
  await requireGM();const p=PALETTES[color];if(!p)throw Error('Неизвестный цвет.');
  const [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
  const url=new URL('cards/'+color+'-'+item.image.width+'x'+item.image.height+'.png',BASE).href;
  await preflight(url);
  const [latest]=await OBR.scene.items.getItems([id]);if(!isGMCard(latest))throw Error('Карточка не найдена.');
  if(latest.image.width!==item.image.width||latest.image.height!==item.image.height)throw Error('Размер карточки изменился. Повтори выбор цвета.');
  await OBR.scene.items.updateItems([latest],items=>{for(const it of items){
    it.image={...it.image,url};it.text={...it.text,style:{...it.text.style,fillColor:p.ink,strokeColor:p.paper}};
    it.name=cardName(it.text.plainText||'',color);it.metadata={...it.metadata,[KEY]:{...it.metadata[KEY],color}};
  }});
}
export async function setNativeVisibility(id,wanted){
  await requireGM();const [item]=await OBR.scene.items.getItems([id]);if(!isGMCard(item))throw Error('Карточка не найдена.');
  const visible=typeof wanted==='boolean'?wanted:!item.visible;
  const source=sourceFromItem(item);
  if(item.text.type==='RICH')rememberSource(id,source,item.text.richText);
  await OBR.scene.items.updateItems([item],items=>{for(const it of items){
    it.visible=visible;
    it.metadata={...it.metadata,[KEY]:{...it.metadata[KEY],source:visible&&it.text.type==='RICH'?sharedSource(source,it.text.richText)??null:null}};
  }});
  return visible;
}
export const toggleNativeVisibility=id=>setNativeVisibility(id);

export async function createNative(state,md,visible=false,at=null){
  await requireGM();
  if(!state.nativeHeight)throw Error('Слишком большая карточка.');
  const conf=configFor(state.color,state.fontSize,state.nativeRich,state.nativeHeight,state.nativePlain,BASE,state.width,state.manualWidth);
  await preflight(conf.image.url);
  let position=at;
  if(!position){const [w,h]=await Promise.all([OBR.viewport.getWidth(),OBR.viewport.getHeight()]);position=await OBR.viewport.inverseTransformPoint({x:w*.55,y:h*.48});}
  const item=buildImage(conf.image,{dpi:160,offset:{x:state.width/2,y:state.nativeHeight/2}})
    .name(conf.name).layer('NOTE').textItemType('TEXT').text(conf.text).position(position).visible(visible).metadata({...conf.metadata,[KEY]:{...conf.metadata[KEY],source:visible?sharedSource(md,state.nativeRich)??null:null}}).locked(false).build();
  rememberSource(item.id,md,state.nativeRich);await OBR.scene.items.addItems([item]);
  try{await OBR.player.select([item.id],true);}catch{}
  return item.id;
}
export async function openQuick(item,point){
  if(!isGMCard(item))return false;
  await requireGM();
  const [dpi,vw,vh]=await Promise.all([OBR.scene.grid.getDpi(),OBR.viewport.getWidth(),OBR.viewport.getHeight()]);
  const rect=await screenRect(item,dpi,p=>OBR.viewport.transformPoint(p));
  const toolbar=78,margin=8;
  const width=Math.min(Math.max(160,vw-2*margin),Math.max(Math.min(340,vw-2*margin),Math.ceil(rect.width)));
  const left=Math.max(margin,Math.min(rect.left,vw-width-margin));
  const top=Math.max(margin,Math.min(rect.top-toolbar,vh-toolbar-100-margin));
  const maxH=Math.max(150,vh-top-margin);
  const height=Math.min(maxH,Math.max(toolbar+80,Math.ceil(rect.height)+toolbar));
  const url=new URL('quick.html',BASE);url.searchParams.set('card',item.id);url.searchParams.set('v',VERSION);
  for(const [k,v] of Object.entries({w:width,h:rect.height,maxW:vw-left-margin,maxH,ratio:rect.width/item.image.width}))url.searchParams.set(k,String(v));
  await OBR.popover.open({id:QUICK_ID,url:url.href,width,height,hidePaper:true,
    anchorReference:'POSITION',anchorPosition:{left,top},
    anchorOrigin:{horizontal:'LEFT',vertical:'TOP'},
    transformOrigin:{horizontal:'LEFT',vertical:'TOP'},
    disableClickAway:false,marginThreshold:margin});
  await OBR.popover.close(ACTIONS_ID).catch(()=>{});
  return true;
}

// A compact contextual toolbar uses the native selection; it doesn't intercept
// dragging or change the user's active tool.
export async function cardActionsPosition(item,dpi){
  const [vw,vh,rect]=await Promise.all([OBR.viewport.getWidth(),OBR.viewport.getHeight(),screenRect(item,dpi,p=>OBR.viewport.transformPoint(p))]);
  if(rect.left+rect.width<0||rect.left>vw||rect.top+rect.height<0||rect.top>vh)return null;
  const w=Math.min(304,vw-16),h=48;if(w<200)return null;
  const left=Math.max(8,Math.min(rect.left,vw-w-8));
  const top=rect.top>=h+10?rect.top-h-8:Math.max(8,Math.min(rect.top+rect.height+8,vh-h-8));
  return {width:w,height:h,left,top};
}
export async function openCardActions(item,box){
  if(!isGMCard(item)||!box)return false;
  const url=new URL('card-actions.html',BASE);url.searchParams.set('card',item.id);url.searchParams.set('v',VERSION);
  await OBR.popover.open({id:ACTIONS_ID,url:url.href,width:box.width,height:box.height,hidePaper:true,
    anchorReference:'POSITION',anchorPosition:{left:box.left,top:box.top},
    anchorOrigin:{horizontal:'LEFT',vertical:'TOP'},transformOrigin:{horizontal:'LEFT',vertical:'TOP'},
    disableClickAway:false,marginThreshold:8});
  return true;
}
