import {toolbarIcon} from './toolbar-icons.js';
import {markdownToRich,htmlToMarkdown} from './markdown.js';
import {decodeRich,encodeRich,sizeStep} from './rich-source.js';
import {renderRich} from './ui-shared.js';

const empty=()=>[{text:''}];
const cleanMarks=m=>({...(m.bold?{bold:true}:{}),...(m.italic?{italic:true}:{}),...(m.underline?{underline:true}:{}),...(sizeStep(m.size)?{size:sizeStep(m.size)}:{})});
const skip=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','IMG','NOSCRIPT']);
function leafMarks(el,previous={}){
  const m={...previous},tag=el.tagName,st=el.style;
  if(['B','STRONG'].includes(tag)||st?.fontWeight==='bold'||Number(st?.fontWeight)>=600)m.bold=true;
  if(['I','EM'].includes(tag)||st?.fontStyle==='italic')m.italic=true;
  if(tag==='U'||st?.textDecoration?.includes('underline'))m.underline=true;
  if(tag==='SMALL')m.size=-1;if(tag==='BIG')m.size=1;
  if(el.dataset?.gmSize!==undefined)m.size=sizeStep(el.dataset.gmSize);
  if(el.dataset?.gmMarks){try{Object.assign(m,JSON.parse(el.dataset.gmMarks));}catch{}}
  return m;
}
function marksAt(node,root){
  const chain=[];for(let el=node.parentElement;el&&el!==root;el=el.parentElement)chain.unshift(el);
  return chain.reduce((m,el)=>leafMarks(el,m),{});
}
function inline(node,marks={}){
  if(node.nodeType===3)return node.data?[{text:node.data,...cleanMarks(marks)}]:[];
  if(node.nodeType!==1||skip.has(node.tagName))return [];
  if(node.tagName==='BR')return [{text:'\n',...cleanMarks(marks)}];
  const next=leafMarks(node,marks),result=Array.from(node.childNodes).flatMap(n=>inline(n,next));
  if(['DIV','P'].includes(node.tagName)&&node.nextSibling)result.push({text:'\n'});
  return result;
}
function cellsOf(row){return Array.from(row.cells);}
function contents(el){
  const result=Array.from(el.childNodes).flatMap(n=>inline(n));
  // The browser inserts a trailing BR solely to make an empty block editable.
  if(result.length===1&&result[0].text==='\n')return empty();
  const merged=[];
  for(const item of result){const prev=merged.at(-1);
    if(prev&&JSON.stringify(cleanMarks(prev))===JSON.stringify(cleanMarks(item)))prev.text+=item.text;
    else merged.push({...item});}
  return merged.length?merged:empty();
}
export function readEditor(root){
  let result=[],loose=[];
  function flush(){if(loose.length){result.push({type:'paragraph',children:loose.flatMap(n=>inline(n))});loose=[];}}
  for(const el of root.childNodes){
    const tag=el.tagName;
    if(tag==='TABLE'){
      flush();const rows=Array.from(el.rows);const cols=Math.max(0,...rows.map(r=>r.cells.length));
      if(!cols||!rows.length)continue;
      result.push({type:'table',align:Array.from({length:cols},(_,j)=>['left','center','right'].includes(rows[0].cells[j]?.style.textAlign)?rows[0].cells[j].style.textAlign:null),children:rows.map(r=>({type:'table-row',children:Array.from({length:cols},(_,j)=>({type:'table-cell',children:r.cells[j]?contents(r.cells[j]):empty()}))}))});
    }else if(tag==='UL'||tag==='OL'){
      flush();result.push({type:tag==='UL'?'bulleted-list':'numbered-list',children:Array.from(el.children).filter(x=>x.tagName==='LI').map(li=>({type:'list-item',children:contents(li)}))});
    }else if(['P','DIV','H1','H2','H3','H4','H5','H6','BLOCKQUOTE'].includes(tag)){
      flush();result.push({type:tag==='H1'||tag==='H3'?'heading-one':tag==='H2'||/^H[4-6]$/.test(tag)?'heading-two':'paragraph',children:contents(el)});
    }else if(!skip.has(tag))loose.push(el);
  }
  flush();
  // Do not keep empty lists nor corrupt blocks.
  result=result.filter(b=>b.children?.length);
  return result.length?result:[{type:'paragraph',children:empty()}];
}
function ensureEditable(root){
  for(const el of root.querySelectorAll('p,h2,h3,li,td,th'))if(!el.textContent&&!el.querySelector('br'))el.append(document.createElement('br'));
  if(!root.childNodes.length){const p=document.createElement('p');p.append(document.createElement('br'));root.append(p);}
}
function selection(root){
  const s=window.getSelection();if(!s?.rangeCount)return null;
  const r=s.getRangeAt(0);return root.contains(r.startContainer)&&root.contains(r.endContainer)?r:null;
}
function select(r){const s=window.getSelection();s.removeAllRanges();s.addRange(r);}
function endOf(el){const r=document.createRange();r.selectNodeContents(el);r.collapse(false);select(r);}
export function focusEnd(root){
  root.focus();
  let last=root.lastElementChild;
  if(last?.tagName==='TABLE'){last=document.createElement('p');last.append(document.createElement('br'));root.append(last);}
  if(last?.matches('ul,ol'))last=last.lastElementChild;
  if(last&&last.childNodes.length===1&&last.firstChild.nodeName==='BR'){const r=document.createRange();r.setStart(last,0);r.collapse(true);select(r);}
  else endOf(last??root);
}
function textNodes(root){const t=document.createTreeWalker(root,4);const out=[];while(t.nextNode())out.push(t.currentNode);return out;}
function globalOffset(root,node,offset){const r=document.createRange();r.selectNodeContents(root);r.setEnd(node,offset);return r.toString().length;}
function restore(root,a,b){
  const nodes=textNodes(root);if(!nodes.length){endOf(root);return;}
  function point(n){for(const node of nodes){if(n<=node.length)return[node,n];n-=node.length;}return[nodes.at(-1),nodes.at(-1).length];}
  const r=document.createRange();r.setStart(...point(a));r.setEnd(...point(b));select(r);
}
function spanFor(text,marks){
  const span=document.createElement('span');
  span.dataset.gmMarks=JSON.stringify({bold:!!marks.bold,italic:!!marks.italic,underline:!!marks.underline,size:sizeStep(marks.size)});
  span.textContent=text;span.style.fontWeight=marks.bold?'700':'400';span.style.fontStyle=marks.italic?'italic':'normal';span.style.textDecoration=marks.underline?'underline':'none';span.dataset.gmSize=String(sizeStep(marks.size));return span;
}
function format(root,r,key,delta){
  if(!r||r.collapsed)return false;
  const a=globalOffset(root,r.startContainer,r.startOffset),b=globalOffset(root,r.endContainer,r.endOffset);
  let total=0;const selected=[];
  for(const node of textNodes(root)){const start=Math.max(0,a-total),end=Math.min(node.length,b-total);if(start<end)selected.push({node,start,end,marks:marksAt(node,root)});total+=node.length;}
  if(!selected.length)return false;
  const toggle=!selected.every(n=>n.marks[key]);
  for(const {node,start,end,marks} of selected){
    const next={...marks,[key]:key==='size'?sizeStep(sizeStep(marks.size)+delta):toggle};
    const frag=document.createDocumentFragment();
    if(start)frag.append(spanFor(node.data.slice(0,start),marks));
    frag.append(spanFor(node.data.slice(start,end),next));
    if(end<node.length)frag.append(spanFor(node.data.slice(end),marks));
    node.replaceWith(frag);
  }
  // Flatten inherited spans on each operation. No nested size commands or duplicate marks.
  renderRich(readEditor(root),root);ensureEditable(root);root.focus();restore(root,a,b);return true;
}
function currentCell(root,r){
  const el=r?.startContainer.nodeType===1?r.startContainer:r?.startContainer.parentElement;
  const cell=el?.closest('td,th');return cell&&root.contains(cell)?cell:null;
}
function setCell(cell){if(!cell)return;const r=document.createRange();r.selectNodeContents(cell);r.collapse(true);select(r);}
function newCell(row,at){const c=document.createElement(row.parentElement?.tagName==='THEAD'?'th':'td');c.append(document.createElement('br'));row.insertBefore(c,row.cells[at]??null);return c;}
function newRow(table,after){
  const row=document.createElement('tr'),cols=table.rows[0].cells.length;
  const body=table.tBodies[0]??table.createTBody();
  if(after?.parentElement===body)body.insertBefore(row,after.nextSibling);else body.prepend(row);
  for(let i=0;i<cols;i++)newCell(row,i);return row;
}
function tableEdit(root,cell,op){
  if(!cell)return false;const table=cell.closest('table'),row=cell.parentElement,idx=cell.cellIndex,ri=row.rowIndex;
  if(op==='row+')setCell(newRow(table,row).cells[idx]);
  if(op==='col+'){for(const r of Array.from(table.rows))newCell(r,idx+1);setCell(row.cells[idx+1]);}
  if(op==='row-'&&table.rows.length>1&&ri>0){row.remove();setCell(table.rows[Math.min(ri,table.rows.length-1)].cells[idx]);}
  if(op==='col-'&&row.cells.length>1){for(const r of Array.from(table.rows))r.cells[idx]?.remove();setCell(row.cells[Math.min(idx,row.cells.length-1)]);}
  if(op==='table-'){const p=document.createElement('p');p.append(document.createElement('br'));table.replaceWith(p);endOf(p);}
  return true;
}
function extractClipboard(e){
  const raw=e.clipboardData?.getData('text/plain')??'',html=e.clipboardData?.getData('text/html')??'';
  const markdownTable=/(^|\n)\s*\|?\s*:?-{3,}:?\s*\|/m.test(raw);
  if(html&&/<table(?:\s|>)/i.test(html)&&!markdownTable)return markdownToRich(htmlToMarkdown(html));
  if(raw.includes('\t')&&!markdownTable){
    const rows=raw.trim().split(/\r?\n/).map(r=>r.split('\t'));
    if(rows.length>1&&rows[0].length>1&&rows.every(r=>r.length===rows[0].length))
      return [{type:'table',align:[],children:rows.map(r=>({type:'table-row',children:r.map(text=>({type:'table-cell',children:[{text}]}))}))}];
  }
  if(markdownTable||/(^|\n)\s{0,3}(?:#{1,6}\s|[-*+]\s|\d+\.\s|---\s*$)|\*\*[^*]+\*\*|~~[^~]+~~/.test(raw))return markdownToRich(raw);
  if(html){
    // Read semantic markup, never inject arbitrary clipboard HTML.
    const md=htmlToMarkdown(html);if(md)return markdownToRich(md);
  }
  return markdownToRich(raw);
}
function insertRich(root,r,rich){
  if(!r){endOf(root);r=selection(root);}if(!r)return;
  const tmp=document.createElement('div');renderRich(rich,tmp);ensureEditable(tmp);
  if(!root.textContent&&!root.querySelector('table')&&root.children.length<=1){
    const nodes=Array.from(tmp.childNodes);root.replaceChildren(...nodes);ensureEditable(root);
    const last=root.lastElementChild;if(last?.tagName==='TABLE'){const p=document.createElement('p');p.append(document.createElement('br'));root.append(p);endOf(p);}else endOf(root);
    return;
  }
  const cell=currentCell(root,r);
  if(cell){
    const pasted=tmp.querySelector('table');
    if(pasted){const table=cell.closest('table'),ri=cell.parentElement.rowIndex,ci=cell.cellIndex;
      while(table.rows.length<ri+pasted.rows.length)newRow(table,table.rows[table.rows.length-1]);
      while(table.rows[0].cells.length<ci+pasted.rows[0].cells.length)for(const row of Array.from(table.rows))newCell(row,row.cells.length);
      for(const [i,row] of Array.from(pasted.rows).entries())for(const [j,c] of Array.from(row.cells).entries())table.rows[ri+i].cells[ci+j].replaceChildren(...Array.from(c.childNodes));
      setCell(table.rows[ri].cells[ci]);return;
    }
    const flat=document.createDocumentFragment();for(const [i,el] of Array.from(tmp.children).entries()){if(i)flat.append(document.createElement('br'));flat.append(...Array.from(el.childNodes));}
    r.deleteContents();const last=flat.lastChild;r.insertNode(flat);if(last){r.setStartAfter(last);r.collapse(true);select(r);}return;
  }
  if(rich.length===1&&rich[0].type==='paragraph'){
    const frag=document.createDocumentFragment();frag.append(...Array.from(tmp.firstChild.childNodes));r.deleteContents();const last=frag.lastChild;r.insertNode(frag);if(last){r.setStartAfter(last);r.collapse(true);select(r);}return;
  }
  // Insert block content at top-level, splitting the current paragraph where possible.
  let block=r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement;
  while(block&&block.parentElement!==root&&block!==root)block=block.parentElement;
  r.deleteContents();
  const nodes=Array.from(tmp.children);let anchor=block;
  if(block&&block!==root&&root.contains(block)){
    if(['P','DIV','H2','H3'].includes(block.tagName)){
      const tail=document.createRange();tail.selectNodeContents(block);try{tail.setStart(r.startContainer,r.startOffset);const after=tail.extractContents();if(after.textContent){const p=document.createElement('p');p.append(after);block.after(p);}}catch{}
    }
    block.after(...nodes);if(!block.textContent&&!block.querySelector('table'))block.remove();
  }else root.append(...nodes);
  const last=nodes.at(-1);if(last?.tagName==='TABLE'){const p=document.createElement('p');p.append(document.createElement('br'));last.after(p);endOf(p);}else if(last)endOf(last);
}
export function mountToolbar(root,{onChange}={}){
  root.classList.add('rich-edit','note-content');root.setAttribute('contenteditable','true');root.setAttribute('role','textbox');root.setAttribute('aria-multiline','true');root.spellcheck=false;root.tabIndex=0;
  const initial=root.textContent;let disabled=false,history=[],index=-1,saved=null,applying=false,refreshToolbar=()=>{};
  function render(source){renderRich(decodeRich(source),root);ensureEditable(root);root.dataset.empty=String(!root.textContent&&!root.querySelector('table'));}
  Object.defineProperty(root,'value',{get:()=>encodeRich(readEditor(root)),set:source=>{render(source);history=[encodeRich(readEditor(root))];index=0;saved=null;refreshToolbar();}});
  Object.defineProperty(root,'disabled',{get:()=>disabled,set:v=>{disabled=!!v;root.setAttribute('contenteditable',String(!disabled));root.setAttribute('aria-disabled',String(disabled));refreshToolbar();}});
  root.value=initial||'';
  const bar=document.createElement('div');bar.className='editor-toolbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Форматирование текста');
  const tablebar=document.createElement('div');tablebar.className='table-toolbar';tablebar.hidden=true;bar.append(tablebar);
  // Keep formatting state visible when the caret or selection moves.
  const toggles=new Map();
  function remember(){
    for(const b of bar.querySelectorAll('button'))b.disabled=disabled;
    const r=selection(root);if(r)saved=r.cloneRange();const cell=currentCell(root,r);
    if(tablebar.hidden===!!cell)tablebar.hidden=!cell;
    const el=r?.startContainer.nodeType===1?r.startContainer:r?.startContainer.parentElement;
    let marks=[];
    if(r&&!r.collapsed){
      const a=globalOffset(root,r.startContainer,r.startOffset),b=globalOffset(root,r.endContainer,r.endOffset);
      let offset=0;for(const node of textNodes(root)){if(a<offset+node.length&&b>offset)marks.push(marksAt(node,root));offset+=node.length;}
    }else if(r)marks=[r.startContainer.nodeType===3?marksAt(r.startContainer,root):leafMarks(r.startContainer)];
    for(const key of ['bold','italic','underline'])toggles.get(key)?.setAttribute('aria-pressed',String(marks.length>0&&marks.every(m=>m[key])));
    for(const [key,tag] of [['h1','h3'],['h2','h2'],['list','li']])toggles.get(key)?.setAttribute('aria-pressed',String(!!el?.closest(tag)&&root.contains(el.closest(tag))));
    toggles.get('table')?.setAttribute('aria-pressed',String(!!cell));
  }
  function active(){let r=selection(root);if(!r&&saved&&root.contains(saved.startContainer)&&root.contains(saved.endContainer)){select(saved);r=selection(root);}if(!r){focusEnd(root);r=selection(root);}return r;}
  const update=()=>{root.dataset.empty=String(!root.textContent&&!root.querySelector('table'));const value=root.value;if(!applying&&history[index]!==value){history=history.slice(Math.max(0,index-59),index+1);history.push(value);let size=history.reduce((sum,v)=>sum+v.length,0);while(history.length>2&&size>1000000)size-=history.shift().length;index=history.length-1;}remember();onChange?.(value);};
  function emit(){root.dispatchEvent(new Event('input',{bubbles:true}));}
  root.addEventListener('input',update);
  function run(fn){if(disabled)return;root.focus();const r=active();fn(r);remember();emit();}
  function group(label){
    const g=document.createElement('div');g.className='toolbar-group';g.setAttribute('role','group');g.setAttribute('aria-label',label);bar.insertBefore(g,tablebar);return g;
  }
  const headings=group('Заголовки'),emphasis=group('Начертание'),sizes=group('Размер текста'),structure=group('Списки и таблицы');
  function add(label,title,fn,style,container,icon=null,toggle=false){
    const b=document.createElement('button');b.type='button';b.title=title;b.setAttribute('aria-label',title);if(style)b.classList.add(style);
    if(icon)b.append(toolbarIcon(icon));else b.textContent=label;
    if(toggle){toggles.set(icon,b);b.setAttribute('aria-pressed','false');}
    b.addEventListener('click',e=>{e.stopPropagation();run(fn);});container.append(b);return b;
  }
  function mark(key,delta){return r=>{if(!format(root,r,key,delta)&&key!=='size'&&document.execCommand)document.execCommand(key,false);};}
  add('B','Жирный · Ctrl+B',mark('bold'),'format-bold',emphasis,'bold',true);
  add('I','Курсив · Ctrl+I',mark('italic'),'format-italic',emphasis,'italic',true);
  add('U','Подчёркивание · Ctrl+U',mark('underline'),'format-underline',emphasis,'underline',true);
  add('A−','Уменьшить выделенный текст',mark('size',-1),null,sizes,'smaller');add('A+','Увеличить выделенный текст',mark('size',1),null,sizes,'larger');
  function heading(tag){return r=>{if(currentCell(root,r))return;let el=r?.startContainer.nodeType===1?r.startContainer:r?.startContainer.parentElement;while(el&&el.parentElement!==root&&el!==root)el=el.parentElement;
    if(!el||el===root||!['P','DIV','H2','H3'].includes(el.tagName))return;
    const a=globalOffset(root,r.startContainer,r.startOffset),b=globalOffset(root,r.endContainer,r.endOffset);
    const next=document.createElement(el.tagName===tag.toUpperCase()?'p':tag);next.append(...Array.from(el.childNodes));el.replaceWith(next);restore(root,a,b);};}
  add('H1','Заголовок',heading('h3'),null,headings,'h1',true);add('H2','Подзаголовок',heading('h2'),null,headings,'h2',true);
  add('•','Маркированный список',r=>{if(currentCell(root,r))return;const el=r?.startContainer.nodeType===1?r.startContainer:r?.startContainer.parentElement;const li=el?.closest('li');if(li&&root.contains(li)){const list=li.parentElement;const p=document.createElement('p');p.append(...Array.from(li.childNodes));list.after(p);li.remove();if(!list.children.length)list.remove();endOf(p);return;}let block=el;while(block&&block.parentElement!==root&&block!==root)block=block.parentElement;if(!block||block===root)return;const ul=document.createElement('ul'),item=document.createElement('li');item.append(...Array.from(block.childNodes));ul.append(item);block.replaceWith(ul);endOf(item);},null,structure,'list',true);
  add('▦','Вставить таблицу',r=>{const cell=currentCell(root,r);if(cell){tablebar.hidden=false;return;}insertRich(root,r,markdownToRich('| Товар | Цена |\n| --- | --- |\n| Название | 0 |'));const table=Array.from(root.querySelectorAll('table')).at(-1);if(table)setCell(table.rows[0].cells[0]);},null,structure,'table',true);
  for(const [label,title,op] of [['+ строка','Добавить строку ниже','row+'],['+ столбец','Добавить столбец справа','col+'],['− строка','Удалить строку (кроме заголовка)','row-'],['− столбец','Удалить столбец','col-'],['×','Удалить таблицу','table-']])add(label,title,r=>tableEdit(root,currentCell(root,r),op),op==='table-'?'table-remove':null,tablebar,op==='table-'?'trash':null);
  bar.addEventListener('mousedown',e=>e.preventDefault());bar.addEventListener('pointerdown',e=>e.stopPropagation());
  root.addEventListener('mouseup',remember);root.addEventListener('keyup',remember);root.addEventListener('focus',remember);root.addEventListener('pointerdown',e=>e.stopPropagation());
  root.addEventListener('paste',e=>{if(disabled)return;e.preventDefault();insertRich(root,active(),extractClipboard(e));ensureEditable(root);emit();});
  root.addEventListener('drop',e=>e.preventDefault());
  root.addEventListener('beforeinput',e=>{
    if(!e.inputType?.startsWith('delete'))return;
    const r=selection(root);if(!r||r.collapsed)return;
    const start=currentCell(root,r);
    const endNode=r.endContainer.nodeType===1?r.endContainer:r.endContainer.parentElement;
    const end=endNode?.closest('td,th');
    if(start&&end&&start!==end&&start.closest('table')===end.closest('table')){
      e.preventDefault();const all=Array.from(start.closest('table').rows).flatMap(cellsOf),a=all.indexOf(start),b=all.indexOf(end);
      for(const c of all.slice(a,b+1)){c.replaceChildren(document.createElement('br'));}
      setCell(start);emit();
    }
  });
  root.addEventListener('keydown',e=>{
    const r=selection(root),cell=currentCell(root,r);
    if(e.key==='Tab'&&cell){e.preventDefault();const table=cell.closest('table'),cells=Array.from(table.rows).flatMap(cellsOf),i=cells.indexOf(cell);
      if(!e.shiftKey&&i===cells.length-1){setCell(newRow(table,cell.parentElement).cells[0]);emit();}else setCell(cells[Math.max(0,i+(e.shiftKey?-1:1))]);remember();return;}
    if(cell&&['Backspace','Delete'].includes(e.key)&&r?.collapsed){const a=document.createRange();a.selectNodeContents(cell);a.setEnd(r.startContainer,r.startOffset);const offset=a.toString().length;if((e.key==='Backspace'&&offset===0)||(e.key==='Delete'&&offset===cell.textContent.length)){e.preventDefault();return;}}
    if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
    const key=e.key.toLowerCase(),marks={b:'bold',i:'italic',u:'underline'};
    if(marks[key]){e.preventDefault();e.stopPropagation();run(mark(marks[key]));}
    if(key==='z'||key==='y'){e.preventDefault();e.stopPropagation();const next=index+(key==='y'||e.shiftKey?1:-1);if(next>=0&&next<history.length){applying=true;index=next;render(history[index]);focusEnd(root);emit();applying=false;}}
  });
  root.addEventListener('click',remember);
  refreshToolbar=remember;remember();
  return bar;
}
