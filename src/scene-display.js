// The shared note is the durable, selectable anchor. All presentation helpers
// are local-only, locked, and hit-transparent; they never enter the shared scene.
import OBR,{buildImage,buildText,buildShape} from '@owlbear-rodeo/sdk';
import {KEY,PALETTES,isGMCard,PADDING,FONT_SIZE} from './model.js';
import {BASE} from './native.js';
import {sourceFromItem,measureScene} from './ui-shared.js';
import {cardLayout} from './card-layout.js';
import {cardWorldPoint} from './geometry.js';
import {cardDepths} from './card-depth.js';
import {decodeRich} from './rich-source.js';
import {toNativeRich,richToPlain} from './markdown.js';

export const DISPLAY_KEY='club.gm-cards/display';
const eyeSize=56,eyeInset=6;
function ratio(item,dpi){return dpi/(item.grid?.dpi||160);}
function centerOffset(item,x,y,dpi){
  const f=ratio(item,dpi),r=(item.rotation||0)*Math.PI/180;
  const a=x*f*item.scale.x,b=y*f*item.scale.y;
  return {x:item.position.x+Math.cos(r)*a-Math.sin(r)*b,y:item.position.y+Math.sin(r)*a+Math.cos(r)*b};
}
function pixelOffset(item,point,dpi){
  const r=(item.rotation||0)*Math.PI/180,f=ratio(item,dpi);
  const x=point.x-item.position.x,y=point.y-item.position.y;
  return {x:(Math.cos(r)*x+Math.sin(r)*y)/(f*item.scale.x),y:(-Math.sin(r)*x+Math.cos(r)*y)/(f*item.scale.y)};
}
function eyeCenter(item){
  return {x:item.image.width-(item.grid?.offset?.x??item.image.width/2)-eyeSize*.5+eyeInset,
          y:-(item.grid?.offset?.y??item.image.height/2)-eyeSize*.25};
}
export function isEyeHit(item,point,dpi){
  if(!isGMCard(item)||!point)return false;
  const p=pixelOffset(item,point,dpi),c=eyeCenter(item);
  return Math.abs(p.x-c.x)<=eyeSize/2+5&&Math.abs(p.y-c.y)<=eyeSize/2+5;
}
function identity(item,kind,depth,position=item.position){
  return x=>x.name('GM Cards · '+kind).position(position).rotation(item.rotation).scale(item.scale)
    .layer(item.layer).zIndex(depth[kind==='eye'?3:kind.startsWith('text')?2:kind.startsWith('cell')?1:0])
    .visible(true).locked(true).disableHit(true).disableAutoZIndex(true)
    .attachedTo(item.id).disableAttachmentBehavior(['VISIBLE','LOCKED','COPY'])
    .metadata({[DISPLAY_KEY]:{id:item.id,kind}});
}
function displayFor(item,gm,dpi,depth,layoutForItem){
  if(!gm&&!item.visible)return [];
  const p=PALETTES[item.metadata[KEY].color],f=ratio(item,dpi),w=item.image.width,h=item.image.height;
  // The original is still fully interactive. The opaque, text-free local
  // mirror replaces its translucent (or blank) native presentation.
  const paper=identity(item,'paper',depth)(buildImage(item.image,item.grid)).build();
  const {rich,font,layout}=layoutForItem(item),result=[paper];
  const style=(size,bold=false)=>({fontFamily:'Roboto',fontWeight:bold?700:400,fontSize:size*f,lineHeight:1.38,
    textAlign:'LEFT',textAlignVertical:'TOP',padding:0,fillColor:p.ink,fillOpacity:1,strokeColor:p.ink,strokeOpacity:0,strokeWidth:0});
  // Very large legacy notes keep a single safe fallback rather than thousands of local objects.
  if(layout.runs.length+layout.cells.length>320){
    const native=toNativeRich(rich);
    result.push(identity(item,'text:0',depth,cardWorldPoint(item,PADDING,PADDING,dpi))(buildText()).text({
      type:'RICH',richText:native,plainText:richToPlain(native),width:(w-PADDING*2)*f,height:Math.max(1,h-PADDING*2)*f,style:style(font)
    }).build());
  }else{
    // Owlbear rectangles and text both use their upper-left origin.
    layout.cells.forEach((c,i)=>{
      result.push(identity(item,'cell:'+i,depth,cardWorldPoint(item,c.x,c.y,dpi))(buildShape())
        .shapeType('RECTANGLE').width(c.w*f).height(c.h*f).fillColor(p.ink).fillOpacity(c.header ? .12 : c.alt ? .045 : 0)
        .strokeColor(p.ink).strokeOpacity(.32).strokeWidth(Math.max(.5,f)).build());
    });
    layout.runs.forEach((r,i)=>{
      const leaf={text:r.text,...(r.bold?{bold:true}:{}),...(r.italic?{italic:true}:{}),...(r.underline?{underline:true}:{})};
      result.push(identity(item,'text:'+i,depth,cardWorldPoint(item,r.x,r.y,dpi))(buildText()).text({
        type:r.italic||r.underline?'RICH':'PLAIN',richText:[{type:'paragraph',children:[leaf]}],plainText:r.text,
        // Each run is already a single wrapped line. AUTO prevents Owlbear
        // from wrapping it again using slightly different font metrics.
        width:'AUTO',height:'AUTO',style:style(r.size,r.bold)
      }).build());
    });
  }
  if(gm){
    const c=eyeCenter(item),image={url:new URL('cards/'+(item.visible?'toggle-eye-v2.png':'toggle-eye-off-v2.png'),BASE).href,width:128,height:128,mime:'image/png'};
    const grid={dpi:(item.grid?.dpi||160)*128/eyeSize,offset:{x:64,y:64}};
    result.push(identity(item,'eye',depth,centerOffset(item,c.x,c.y,dpi))(buildImage(image,grid)).build());
  }
  return result;
}
const key=i=>{const x=i.metadata?.[DISPLAY_KEY];return x?.id&&x?.kind?x.id+':'+x.kind:null;};
const fields=['name','position','rotation','scale','layer','zIndex','visible','locked','disableHit','disableAutoZIndex','attachedTo','disableAttachmentBehavior','metadata','image','grid','text','textItemType','width','height','shapeType','style'];
// Ignore unrelated token changes; reuse immutable layout and presentation
// for unchanged cards. Anchor transforms remain native Owlbear transforms.
const contentKey=i=>JSON.stringify([i.text?.type,i.text?.richText,i.text?.plainText,i.text?.style?.fontSize,i.metadata[KEY].source,i.metadata[KEY].revision,i.image.width]);
const geometryKey=i=>JSON.stringify([i.position,i.rotation,i.scale,i.layer,i.zIndex,i.visible,i.metadata[KEY].color,i.image,i.grid]);
export function createDisplaySync(){
  let queued=null,running=false,closed=false,generation=0,lastApplied=null;
  const cache=new Map();
  function snapshot(items,gm,dpi){
    const cards=items.filter(i=>isGMCard(i)&&(gm||i.visible)).sort((a,b)=>a.id.localeCompare(b.id));
    const depths=cardDepths(cards);
    const entries=cards.map(item=>({item,depth:depths.get(item.id),content:contentKey(item),geometry:geometryKey(item)}));
    return {entries,gm,dpi,signature:JSON.stringify([gm,dpi,entries.map(e=>[e.item.id,e.content,e.geometry,e.depth])]),generation};
  }
  function desiredFor({entries,gm,dpi}){
    const seen=new Set(),desired=[];
    for(const {item,content,geometry,depth} of entries){
      seen.add(item.id);
      let entry=cache.get(item.id);
      try{
        if(!entry||entry.content!==content){
          const rich=decodeRich(sourceFromItem(item)),font=item.text?.style?.fontSize||FONT_SIZE;
          entry={content,rich,font,layout:cardLayout(rich,item.image.width,font,measureScene)};
          cache.set(item.id,entry);
        }
        const transform=JSON.stringify([gm,dpi,geometry,depth]);
        if(entry.transform!==transform){entry.display=displayFor(item,gm,dpi,depth,()=>entry);entry.transform=transform;}
        desired.push(...entry.display);
      }catch(e){cache.delete(item.id);console.warn('GM Cards note:',item.id,e);}
    }
    for(const id of cache.keys())if(!seen.has(id))cache.delete(id);
    return desired;
  }
  async function reconcile(state){
    const valid=()=>!closed&&state.generation===generation;
    if(state.signature===lastApplied||!valid()||!await OBR.scene.isReady()||!valid())return;
    const before=(await OBR.scene.local.getItems()).filter(i=>key(i));
    if(!valid())return;
    lastApplied=null;
    const desired=desiredFor(state);
    const wanted=new Map(desired.map(i=>[key(i),i])),existing=new Map(),deleted=[];
    for(const item of before){
      const k=key(item),fresh=wanted.get(k);
      if(existing.has(k)||!fresh||item.type!==fresh.type)deleted.push(item.id);else existing.set(k,item);
    }
    if(deleted.length)await OBR.scene.local.deleteItems(deleted);
    if(!valid())return;
    const add=[],old=[],next=new Map();
    for(const [k,fresh] of wanted){
      const item=existing.get(k);if(!item){add.push(fresh);continue;}
      const difference=Object.fromEntries(fields.filter(prop=>fresh[prop]!==undefined&&JSON.stringify(item[prop])!==JSON.stringify(fresh[prop])).map(prop=>[prop,fresh[prop]]));
      if(Object.keys(difference).length){old.push(item);next.set(item.id,difference);}
    }
    // If access changed mid-request, reconcile the newer state first.
    const accessChanged=()=>queued&&(queued.gm!==state.gm||(!state.gm&&state.entries.some(e=>!queued.entries.some(n=>n.item.id===e.item.id))));
    if(accessChanged())return;
    if(old.length)await OBR.scene.local.updateItems(old,draft=>{for(const item of draft)Object.assign(item,next.get(item.id));});
    if(!valid()||accessChanged())return;
    if(add.length)await OBR.scene.local.addItems(add);
    if(valid())lastApplied=state.signature;
  }
  async function drain(){
    if(running)return;running=true;
    try{while(queued&&!closed){const state=queued;queued=null;try{await reconcile(state);}catch(e){console.warn('GM Cards display:',e);}}}
    finally{running=false;}
  }
  return {sync(items,gm,dpi=160){if(closed)return;const state=snapshot(items,gm,dpi);if(!running&&state.signature===lastApplied)return;queued=state;void drain();},
    reset(){generation++;queued=null;lastApplied=null;cache.clear();},stop(){closed=true;generation++;queued=null;cache.clear();}};
}
