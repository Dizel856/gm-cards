// One layout in texture pixels for measuring and drawing the scene.
// Native text positions are top-left; no center-origin text or Markdown pipes.
import {sizeFactor} from './rich-source.js';
export const CARD_PADDING=22;
export const CARD_TOP=26;
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
export function cardLayout(rich,width,font,measure){
  const runs=[],cells=[],left=CARD_PADDING,right=CARD_PADDING;
  const available=Math.max(1,width-left-right);
  let y=CARD_TOP;
  const leaves=(nodes,style={})=>(nodes??[]).flatMap(n=>'text' in n?[{...style,...n}]:leaves(n.children,style));
  function flow(nodes,x,top,w,base=font,bold=false,align='left'){
    let line=[],lineW=0,lineH=base*1.38,dy=0;
    function commit(){
      const shift=align==='center'?(w-lineW)/2:align==='right'?w-lineW:0;
      for(const r of line)runs.push({...r,x:x+r.x+Math.max(0,shift),y:top+dy+(lineH-r.size*1.38)/2});
      dy+=lineH;line=[];lineW=0;lineH=base*1.38;
    }
    const same=(a,b)=>a&&['size','bold','italic','underline'].every(k=>a[k]===b[k]);
    // Measure the combined run as actually drawn (kerning/ligatures), not
    // the sum of isolated letters. This matters for long unbroken strings.
    function advance(text,s){
      const last=line.at(-1);
      return same(last,s)?measure(last.text+text,s.size,s.bold,s.italic)-last.width:measure(text,s.size,s.bold,s.italic);
    }
    function add(text,s,m=advance(text,s)){
      const last=line.at(-1);
      if(same(last,s)){last.text+=text;last.width+=m;}
      else line.push({text,...s,x:lineW,width:m});
      lineW+=m;lineH=Math.max(lineH,s.size*1.38);
    }
    w=Math.max(1,w);
    const graphemes=text=>segmenter?Array.from(segmenter.segment(text),x=>x.segment):Array.from(text);
    for(const n of leaves(nodes)){
      const style={size:base*sizeFactor(n.size),bold:!!(bold||n.bold),italic:!!n.italic,underline:!!n.underline};
      for(const token of String(n.text).match(/\r?\n|[^\S\r\n]+|[^\s]+/gu)??[]){
        if(token.includes('\n')){commit();continue;}
        let measured=advance(token,style);
        if(lineW&&lineW+measured>w){commit();measured=advance(token,style);}
        if(!lineW&&/^\s+$/.test(token))continue;
        if(lineW+measured<=w){add(token,style,measured);continue;}
        for(const ch of graphemes(token)){
          if(lineW&&lineW+advance(ch,style)>w)commit();
          const natural=measure(ch,style.size,style.bold,style.italic);
          // An exceptionally narrow table cell can be smaller than one
          // glyph; keep that glyph inside its cell instead of spilling out.
          const fit=natural>w?{...style,size:style.size*w/natural*.98}:style;
          add(ch,fit);
        }
      }
    }
    commit();return dy;
  }
  for(const n of rich){
    if(n.type==='table'){
      const cols=Math.max(1,...n.children.map(r=>r.children.length)),cw=available/cols,pad=Math.min(font*.38,cw*.12);
      y+=font*.22;
      n.children.forEach((row,i)=>{
        let rh=font*1.38+pad*2;
        for(let j=0;j<cols;j++){
          const cell=row.children[j];
          rh=Math.max(rh,flow(cell?.children??[],left+j*cw+pad,y+pad,cw-pad*2,font,i===0,n.align?.[j])+pad*2);
        }
        for(let j=0;j<cols;j++)cells.push({x:left+j*cw,y,w:cw,h:rh,header:i===0,alt:i%2===0});
        y+=rh;
      });y+=font*.42;
    }else if(n.type==='bulleted-list'||n.type==='numbered-list'){
      n.children.forEach((child,i)=>{
        const indent=font*1.65;
        flow([{text:n.type==='numbered-list'?String(i+1)+'.':'•'}],left,y,indent,font);
        y+=flow(child.children,left+indent,y,available-indent)+font*.12;
      });y+=font*.15;
    }else{
      const factor=n.type==='heading-one'?1.8:n.type==='heading-two'?1.45:1;
      y+=flow('text' in n?[n]:n.children,left,y,available,font*factor,factor!==1)+font*.18;
    }
  }
  return {runs,cells,height:Math.ceil(y+CARD_PADDING)};
}
