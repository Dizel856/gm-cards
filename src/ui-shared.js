import {decodeRich,sizeStep,sizeFactor} from './rich-source.js';
import {htmlToMarkdown,markdownToRich,richToPlain,richToMarkdown,toNativeRich} from './markdown.js';
import {FONT_SIZE,layoutFor,PALETTES,PADDING,KEY,chooseHeight} from './model.js';
import {cardLayout} from './card-layout.js';
export function renderInline(nodes,parent){
  for(const n of nodes??[]){
    if('text' in n){
      const span=document.createElement('span');span.textContent=n.text;
      if(n.bold)span.style.fontWeight='700';
      if(n.italic)span.style.fontStyle='italic';
      if(n.underline)span.style.textDecoration='underline';
      if(sizeStep(n.size)){span.dataset.gmSize=String(sizeStep(n.size));span.style.fontSize=sizeFactor(n.size)+'em';}
      if(n.text)parent.append(span);
    }else renderInline(n.children,parent);
  }
}
export function renderRich(rich,target){
  const fragment=document.createDocumentFragment();
  for(const n of rich){
    if(n.type==='table'){
      const table=document.createElement('table');table.className='note-table';
      const head=document.createElement('thead'),body=document.createElement('tbody');
      n.children.forEach((row,i)=>{
        const tr=document.createElement('tr');
        row.children.forEach((cell,j)=>{
          const td=document.createElement(i===0?'th':'td');if(i===0)td.scope='col';if(n.align?.[j])td.style.textAlign=n.align[j];renderInline(cell.children,td);tr.append(td);
        });(i===0?head:body).append(tr);
      });table.append(head,body);fragment.append(table);
    }else if(n.type==='bulleted-list'||n.type==='numbered-list'){
      const list=document.createElement(n.type==='numbered-list'?'ol':'ul');
      n.children.forEach(child=>{const li=document.createElement('li');renderInline(child.children,li);list.append(li);});
      fragment.append(list);
    }else{
      const element=document.createElement(n.type==='heading-one'?'h3':n.type==='heading-two'?'h2':'p');
      if('text' in n)element.textContent=n.text;else renderInline(n.children,element);
      fragment.append(element);
    }
  }
  target.replaceChildren(fragment);
}
const widthCache=new Map(),stateCache=new Map();
let ctx;
try{ctx=document.createElement('canvas').getContext('2d')}catch{}
export function measure(text,s,bold,italic=false){
  if(!ctx)return [...text].length*s*.58;
  const font=(italic?'italic ':'')+(bold?'700 ':'400 ')+s+'px Roboto, Arial, sans-serif';
  const key=font+'\0'+text,cacheable=text.length<=240;
  if(cacheable&&widthCache.has(key))return widthCache.get(key);
  if(ctx.font!==font)ctx.font=font;
  const result=ctx.measureText(text).width;
  if(cacheable){if(widthCache.size>=1800)widthCache.delete(widthCache.keys().next().value);widthCache.set(key,result);}
  return result;
}
// The host may use Roboto while the iframe falls back to Arial. Allow a
// small width margin before soft breaks; never rely on the host to wrap.
export const measureScene=(text,size,bold,italic=false)=>measure(text,size,bold,italic)*1.055;
let probe;
export function domMeasure(rich,width,fontSize){
  if(!probe){probe=document.createElement('div');probe.className='layout-probe note-content';probe.setAttribute('aria-hidden','true');document.body.append(probe);}
  Object.assign(probe.style,{width:width+'px',padding:PADDING+'px',fontSize:fontSize+'px',position:'fixed',left:'-100000px',top:'0',visibility:'hidden',pointerEvents:'none',height:'auto',minHeight:'0',maxHeight:'none',zoom:'1'});
  renderRich(rich,probe);
  return probe.getBoundingClientRect().height;
}
export function stateFor(md,color,fontSize=FONT_SIZE,manualWidth=null){
  const key=md.length<=32000?JSON.stringify([md,fontSize,manualWidth]):null;
  if(key!==null&&stateCache.has(key)){const cached=stateCache.get(key);stateCache.delete(key);stateCache.set(key,cached);return {...cached,color};}
  const rich=decodeRich(md),plain=richToPlain(rich),nativeRich=toNativeRich(rich),nativePlain=richToPlain(nativeRich);
  const layout=layoutFor(rich,fontSize,measure,manualWidth,domMeasure);
  const native=cardLayout(rich,layout.width,fontSize,measureScene);
  const state={rich,plain,nativeRich,nativePlain,color,fontSize,manualWidth,...layout,nativeHeight:chooseHeight(Math.max(native.height+4,layout.actual+2))};
  if(key!==null){if(stateCache.size>=12)stateCache.delete(stateCache.keys().next().value);stateCache.set(key,state);}
  return state;

}
document.fonts?.addEventListener?.('loadingdone',()=>{widthCache.clear();stateCache.clear();});
export function pasteMarkdown(e,textarea,onInput){
  const html=e.clipboardData?.getData('text/html'),raw=e.clipboardData?.getData('text/plain')??'';
  const explicitMarkdown=/(^|\n)\s{0,3}(?:#{1,6}\s|[-*+]\s|\d+\.\s|---\s*$)|\*\*[^*]+\*\*|~~[^~]+~~/m.test(raw)||/(^|\n)\s*\|?\s*:?-{3,}:?\s*\|/m.test(raw);
  if(html&&((/<table(?:\s|>)/i.test(html)&&!/(^|\n)\s*\|?\s*:?-{3,}:?\s*\|/m.test(raw))||(!explicitMarkdown&&/<(?:strong|b|em|i|h[1-6]|ul|ol|blockquote|pre|code|s|del|u|small|big)(?:\s|>)/i.test(html)))){
    let md=htmlToMarkdown(html);
    if(md){e.preventDefault();const a=textarea.selectionStart,b=textarea.selectionEnd;if(/<table(?:\s|>)/i.test(html)){if(a&&!textarea.value.slice(0,a).endsWith('\n\n'))md=(textarea.value[a-1]==='\n'?'\n':'\n\n')+md;if(b<textarea.value.length&&!textarea.value.slice(b).startsWith('\n\n'))md+='\n\n';}textarea.setRangeText(md,a,b,'end');onInput();return;}
  }
  if(!explicitMarkdown&&raw.includes('\t')){
    const rows=raw.trim().split(/\r?\n/).map(line=>line.split('\t'));
    const cols=rows[0]?.length??0;
    if(rows.length>1&&cols>1&&rows.every(r=>r.length===cols)){
      const row=r=>'| '+r.map(c=>c.trim().replace(/\|/g,'\\|')).join(' | ')+' |';
      const md=[row(rows[0]),row(Array(cols).fill('---')),...rows.slice(1).map(row)].join('\n');
      e.preventDefault();textarea.setRangeText(md,textarea.selectionStart,textarea.selectionEnd,'end');onInput();
    }
  }
}
const localRead=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
export const localWrite=(key,val)=>{try{localStorage.setItem(key,JSON.stringify(val));return true;}catch{return false;}};
export {localRead};
function richSignature(rich){
  function canon(n){
    if('text' in n)return {text:String(n.text),...(n.bold?{bold:true}:{}),...(n.italic?{italic:true}:{}),...(n.underline?{underline:true}:{})};
    const children=[];for(const child of (n.children??[]).map(canon)){
      const prev=children.at(-1);
      if(prev&&'text' in prev&&'text' in child&&prev.bold===child.bold&&prev.italic===child.italic&&prev.underline===child.underline)prev.text+=child.text;
      else children.push(child);
    }
    return {type:n.type,children};
  }
  return JSON.stringify((rich??[]).map(canon));
}
export function sharedSource(md,rich){const source={md,signature:richSignature(rich)};return encodeURIComponent(JSON.stringify(source)).length<=12000?source:undefined;}
export function rememberSource(id,md,rich){localWrite('gm-cards:source:1:'+id,{md,signature:richSignature(rich)});}
export function sourceFromItem(item){
  if(item.text.type==='PLAIN')return item.text.plainText||'';
  const rich=item.text.richText,saved=localRead('gm-cards:source:1:'+item.id,null);
  const shared=item.metadata?.[KEY]?.source,signature=richSignature(rich);
  if(shared&&shared.signature===signature&&typeof shared.md==='string')return shared.md;
  return saved&&(saved.signature===signature||saved.signature===JSON.stringify(rich))?saved.md:richToMarkdown(rich);
}
