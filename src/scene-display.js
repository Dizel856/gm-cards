// The shared note is the durable, selectable anchor. All presentation helpers
// are local-only, locked, and hit-transparent; they never enter the shared scene.
import OBR,{buildImage,buildText,buildShape} from '@owlbear-rodeo/sdk';
import {KEY,PALETTES,isGMCard,PADDING,FONT_SIZE} from './model.js';
import {BASE} from './native.js';
import {sourceFromItem,measureScene} from './ui-shared.js';
import {cardLayout} from './card-layout.js';
import {cardWorldPoint} from './geometry.js';
import {decodeRich} from './rich-source.js';
import {toNativeRich,richToPlain} from './markdown.js';

export const DISPLAY_KEY='club.gm-cards/display';
const eyeSize=38,eyeInset=3;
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
  return {x:item.image.width-(item.grid?.offset?.x??item.image.width/2)-eyeInset,
          y:-(item.grid?.offset?.y??item.image.height/2)+eyeInset+eyeSize/2};
}
export function isEyeHit(item,point,dpi){
  if(!isGMCard(item)||!point)return false;
  const p=pixelOffset(item,point,dpi),c=eyeCenter(item);
  return Math.abs(p.x-c.x)<=eyeSize/2+5&&Math.abs(p.y-c.y)<=eyeSize/2+5;
}
function identity(item,kind,layer,position=item.position){
  return x=>x.name('GM Cards · '+kind).position(position).rotation(item.rotation).scale(item.scale)
    .layer(layer).zIndex(item.zIndex+(kind==='eye'?4:kind.startsWith('text')?3:kind.startsWith('cell')?2:1)*.01)
    .visible(true).locked(true).disableHit(true).disableAutoZIndex(true)
    .attachedTo(item.id).disableAttachmentBehavior(['VISIBLE','LOCKED','COPY'])
    .metadata({[DISPLAY_KEY]:{id:item.id,kind}});
}
function displayFor(item,gm,dpi){
  if(!gm&&!item.visible)return [];
  const p=PALETTES[item.metadata[KEY].color],f=ratio(item,dpi),w=item.image.width,h=item.image.height;
  // The original is still fully interactive. The opaque, text-free local
  // mirror replaces its translucent (or blank) native presentation.
  const paper=identity(item,'paper',item.layer)(buildImage(item.image,item.grid)).build();
  const rich=decodeRich(sourceFromItem(item)),font=item.text?.style?.fontSize||FONT_SIZE;
  const layout=cardLayout(rich,w,font,measureScene),result=[paper];
  const style=(size,bold=false)=>({fontFamily:'Roboto',fontWeight:bold?700:400,fontSize:size*f,lineHeight:1.38,
    textAlign:'LEFT',textAlignVertical:'TOP',padding:0,fillColor:p.ink,fillOpacity:1,strokeColor:p.ink,strokeOpacity:0,strokeWidth:0});
  // Very large legacy notes keep a single safe fallback rather than thousands of local objects.
  if(layout.runs.length+layout.cells.length>320){
    const native=toNativeRich(rich);
    result.push(identity(item,'text:0','TEXT',cardWorldPoint(item,PADDING,PADDING,dpi))(buildText()).text({
      type:'RICH',richText:native,plainText:richToPlain(native),width:(w-PADDING*2)*f,height:Math.max(1,h-PADDING*2)*f,style:style(font)
    }).build());
  }else{
    // Owlbear rectangles and text both use their upper-left origin.
    layout.cells.forEach((c,i)=>{
      result.push(identity(item,'cell:'+i,'TEXT',cardWorldPoint(item,c.x,c.y,dpi))(buildShape())
        .shapeType('RECTANGLE').width(c.w*f).height(c.h*f).fillColor(p.ink).fillOpacity(c.header ? .12 : c.alt ? .045 : 0)
        .strokeColor(p.ink).strokeOpacity(.32).strokeWidth(Math.max(.5,f)).build());
    });
    layout.runs.forEach((r,i)=>{
      const leaf={text:r.text,...(r.bold?{bold:true}:{}),...(r.italic?{italic:true}:{}),...(r.underline?{underline:true}:{})};
      result.push(identity(item,'text:'+i,'TEXT',cardWorldPoint(item,r.x,r.y,dpi))(buildText()).text({
        type:r.italic||r.underline?'RICH':'PLAIN',richText:[{type:'paragraph',children:[leaf]}],plainText:r.text,
        // Each run is already a single wrapped line. AUTO prevents Owlbear
        // from wrapping it again using slightly different font metrics.
        width:'AUTO',height:'AUTO',style:style(r.size,r.bold)
      }).build());
    });
  }
  if(gm){
    const c=eyeCenter(item),image={url:new URL('cards/'+(item.visible?'toggle-eye.png':'toggle-eye-off.png'),BASE).href,width:64,height:64,mime:'image/png'};
    const grid={dpi:(item.grid?.dpi||160)*64/eyeSize,offset:{x:32,y:32}};
    result.push(identity(item,'eye','TEXT',centerOffset(item,c.x,c.y,dpi))(buildImage(image,grid)).build());
  }
  return result;
}
const key=i=>{const x=i.metadata?.[DISPLAY_KEY];return x?.id&&x?.kind?x.id+':'+x.kind:null;};
const fields=['name','position','rotation','scale','layer','zIndex','visible','locked','disableHit','disableAutoZIndex','attachedTo','disableAttachmentBehavior','metadata','image','grid','text','textItemType','width','height','shapeType','style'];
// Coalesce movement and edits to a single local-scene reconciliation.
export function createDisplaySync(){
  let queued=null,running=false,closed=false;
  async function reconcile({items,gm,dpi}){
    if(!await OBR.scene.isReady())return;
    const before=(await OBR.scene.local.getItems()).filter(i=>key(i)),desired=items.filter(isGMCard).flatMap(item=>displayFor(item,gm,dpi));
    const wanted=new Map(desired.map(i=>[key(i),i])),existing=new Map(),deleted=[];
    for(const item of before){const k=key(item);if(existing.has(k)||!wanted.has(k))deleted.push(item.id);else existing.set(k,item);}
    // Delete stale/now-private displays before adding/updating anything.
    if(deleted.length)await OBR.scene.local.deleteItems(deleted);
    const add=[],old=[],next=new Map();
    for(const [k,fresh] of wanted){const item=existing.get(k);if(!item){add.push(fresh);continue;}if(item.type!==fresh.type){await OBR.scene.local.deleteItems([item.id]);add.push(fresh);continue;}
      const difference=Object.fromEntries(fields.filter(prop=>fresh[prop]!==undefined&&JSON.stringify(item[prop])!==JSON.stringify(fresh[prop])).map(prop=>[prop,fresh[prop]]));
      if(Object.keys(difference).length){old.push(item);next.set(item.id,difference);}
    }
    if(old.length)await OBR.scene.local.updateItems(old,draft=>{for(const item of draft)Object.assign(item,next.get(item.id));});
    if(add.length)await OBR.scene.local.addItems(add);
  }
  async function drain(){
    if(running)return;running=true;
    try{while(queued&&!closed){const state=queued;queued=null;try{await reconcile(state);}catch(e){console.warn('GM Cards display:',e);}}}
    finally{running=false;}
  }
  return {sync(items,gm,dpi=160){queued={items,gm,dpi};void drain();},stop(){closed=true;queued=null;}};
}
