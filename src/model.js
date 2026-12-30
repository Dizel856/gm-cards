import {sizeFactor} from './rich-source.js';
export const KEY='club.gm-cards/v1';
export const SCENE_LAYOUT=4;
export const WIDTH=560;
export const PADDING=22;
export const FONT_SIZE=22;
export const WIDTHS=[560,800,1120,1440];
export const HEIGHTS=[92,104,120,140,160,180,200,225,250,280,310,345,380,420,460,510,560,620,680,750,820,910,1000,1120,1240,1390,1540,1740,1940,2200,2460,2800,3200,3700,4200];
export const PALETTES={
  red:{label:'Бой', full:'Боевые', paper:'#f38b9e',ink:'#32101c', accent:'#a92141', symbol:'⚔'},
  yellow:{label:'Детали', full:'Информация',paper:'#f8e16a',ink:'#302709',accent:'#88700a',symbol:'◆'},
  orange:{label:'Нарратив',full:'Нарратив',paper:'#ffa25a',ink:'#3a1e0c',accent:'#a44813',symbol:'✦'},
  purple:{label:'Товары',full:'Торговля',paper:'#c3a1f1',ink:'#28163e',accent:'#7040a6',symbol:'◇'},
};
export const FONT_SIZES=[18,22,26,30];
export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function estimateHeight(rich,fontSize,measure,width=WIDTH){
  let h=PADDING*2;
  function wrap(text,size,available,bold=false){
    let lines=0;
    for(const line of text.split('\n')){
      let row='',count=1;
      for(const word of line.match(/\S+\s*|\s+/g)||[]){
        if(measure(row+word,size,bold)<=available){row+=word;continue;}
        if(row){count++;row='';}
        if(measure(word,size,bold)<=available){row=word;continue;}
        for(const char of word){if(row&&measure(row+char,size,bold)>available){count++;row='';}row+=char;}
      }
      lines+=count;
    }
    return Math.max(lines,1);
  }
  const textOf=n=>'text'in n?n.text:(n.children??[]).map(textOf).join('');
  const visit=(n,indent=0)=>{
    if(n.type==='table'){
      const columns=Math.max(1,n.children[0]?.children.length??1),cellWidth=Math.max(24,(width-PADDING*2-indent)/columns-fontSize*.7);
      for(const row of n.children){const lines=Math.max(1,...row.children.map(c=>wrap(textOf(c),fontSize,cellWidth,c.children.some(x=>x.bold))));h+=lines*fontSize*1.38+fontSize*.65;}
      h+=fontSize*.35;return;
    }
    if(n.type==='bulleted-list'||n.type==='numbered-list'){n.children.forEach(c=>visit(c,indent+fontSize*1.55));h+=fontSize*.2;return;}
    const factor=n.type==='heading-one'?1.8:n.type==='heading-two'?1.45:1,s=fontSize*factor*Math.max(1,...(n.children??[]).map(c=>sizeFactor(c.size)));
    const bold=String(n.type).startsWith('heading')||n.children?.some(c=>c.bold);
    h+=wrap(textOf(n),s,width-PADDING*2-indent-4,bold)*s*(factor===1?1.38:1.3)+fontSize*.18;
  };
  rich.forEach(n=>visit(n));
  return Math.ceil(h);
}
export function chooseHeight(required){return HEIGHTS.find(h=>h>=required)??null;}
export function layoutFor(rich,fontSize,measure,manualWidth=null,domMeasure=null){
  const candidates=manualWidth?[clamp(Number(manualWidth)||WIDTH,320,1800)]:WIDTHS;
  let result;
  for(const width of candidates){
    const measured=domMeasure?.(rich,width,fontSize);
    const actual=measured>0?Math.ceil(measured):estimateHeight(rich,fontSize,measure,width);
    // The demo uses natural CSS height, never this rounded value. Native texture
    // heights have tight buckets, with only a modest guard for renderer differences.
    const nativeHeight=chooseHeight(Math.ceil(actual*1.045+5));
    result={width,actual,height:nativeHeight};
    if(manualWidth||actual<=width*1.05)break;
  }
  return result;
}
export function cardName(plain,color){
  const s=plain.split('\n').map(x=>x.trim()).find(Boolean)||'Без названия';
  return (PALETTES[color]?.full??'Карточка')+' · '+s.slice(0,70);
}
export const isGMCard=item=>item?.type==='IMAGE'&&item?.metadata?.[KEY]?.v===1&&Object.hasOwn(PALETTES,item.metadata[KEY].color);
export function configFor(color,fontSize,rich,height,plain,base,width=WIDTH,manualWidth=null){
  const p=PALETTES[color];
  return {
    name:cardName(plain,color),
    image:{width,height,mime:'image/png',url:new URL('cards/'+color+'-'+width+'x'+height+'.png',base).href},
    text:{type:'RICH',richText:rich,plainText:plain,width,height,
      style:{padding:PADDING,fontFamily:'Roboto',fontSize,fontWeight:400,textAlign:'LEFT',textAlignVertical:'TOP',fillColor:p.ink,fillOpacity:1,strokeColor:p.paper,strokeOpacity:1,strokeWidth:0,lineHeight:1.38}},
    textItemType:'TEXT',
    metadata:{[KEY]:{v:1,color,layout:SCENE_LAYOUT,manualWidth}},
  };
}
