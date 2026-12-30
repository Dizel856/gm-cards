// One layout in texture pixels for measuring and drawing the scene.
// Native text positions are top-left; no center-origin text or Markdown pipes.
import {sizeFactor} from './rich-source.js';
export const CARD_PADDING=22;
export const CARD_TOP=26;
export function cardLayout(rich,width,font,measure){
  const runs=[],cells=[],left=CARD_PADDING,right=CARD_PADDING;
  const available=width-left-right;
  let y=CARD_TOP;
  const leaves=(nodes,style={})=>(nodes??[]).flatMap(n=>'text' in n?[{...style,...n}]:leaves(n.children,style));
  function flow(nodes,x,top,w,base=font,bold=false,align='left'){
    let line=[],lineW=0,lineH=base*1.38,dy=0;
    function commit(){
      const shift=align==='center'?(w-lineW)/2:align==='right'?w-lineW:0;
      for(const r of line)runs.push({...r,x:x+r.x+Math.max(0,shift),y:top+dy+(lineH-r.size*1.38)/2});
      dy+=lineH;line=[];lineW=0;lineH=base*1.38;
    }
    function add(text,s){
      const m=measure(text,s.size,s.bold,s.italic);
      const last=line.at(-1);
      if(last&&['size','bold','italic','underline'].every(k=>last[k]===s[k])){
        last.text+=text;last.width+=m;
      }else line.push({text,...s,x:lineW,width:m});
      lineW+=m;lineH=Math.max(lineH,s.size*1.38);
    }
    for(const n of leaves(nodes)){
      const style={size:base*sizeFactor(n.size),bold:!!(bold||n.bold),italic:!!n.italic,underline:!!n.underline};
      for(const token of String(n.text).match(/\r?\n|[^\S\r\n]+|[^\s]+/gu)??[]){
        if(token.includes('\n')){commit();continue;}
        if(lineW&&lineW+measure(token,style.size,style.bold,style.italic)>w)commit();
        // Trim only a space introduced by a soft wrap.
        if(!lineW&&/^\s+$/.test(token))continue;
        if(measure(token,style.size,style.bold,style.italic)<=w){add(token,style);continue;}
        for(const ch of Array.from(token)){
          if(lineW&&lineW+measure(ch,style.size,style.bold,style.italic)>w)commit();
          add(ch,style);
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
