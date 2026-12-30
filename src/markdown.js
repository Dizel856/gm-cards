import { marked } from 'marked';

const decode = (s) => String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, x) => {
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  if(x[0]!== '#') return entities[x.toLowerCase()] ?? m;
  const n=x[1].toLowerCase()==='x'?parseInt(x.slice(2),16):parseInt(x.slice(1),10);
  return n>=0 && n<=0x10ffff && !(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):m;
});
const leaf=(text, marks={})=>({text:decode(text),...marks});
const paragraph=(children)=>({type:'paragraph', children:children.length?children:[leaf('')]});
const ensure=(arr)=>arr.length?arr:[leaf('')];

function inline(tokens=[], marks={}){
  let active={...marks};
  return tokens.flatMap(t=>{
    switch(t.type){
      case 'strong':return inline(t.tokens,{...active,bold:true});
      case 'em':return inline(t.tokens,{...active,italic:true});
      case 'del':return inline(t.tokens,active);
      case 'codespan':return [leaf(t.text,active)];
      case 'br':return [leaf('\n',active)];
      case 'link':return inline(t.tokens?.length?t.tokens:[{type:'text',text:t.text||t.href}],active);
      case 'image':return [leaf(t.text||'Изображение',active)];
      case 'html':{
        const tag=t.text.trim().toLowerCase();
        // A very small allowlist of formatting tags only; never insert HTML.
        if(tag==='<u>'){active={...active,underline:true};return [];}
        if(tag==='</u>'){active={...active,underline:marks.underline};return [];}
        if(tag==='<small>'||tag==='<big>'){active={...active,size:tag==='<small>'?'small':'large'};return [];}
        if(tag==='</small>'||tag==='</big>'){active={...active,size:marks.size};return [];}
        return [leaf(t.text.replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,''),active)];
      }
      case 'escape':return [leaf(t.text,active)];
      case 'text':return t.tokens?.length?inline(t.tokens,active):[leaf(t.text,active)];
      default:return [leaf(t.text??t.raw??'',active)];
    }
  });
}

function textOf(node){return 'text' in node?node.text:(node.children??[]).map(textOf).join('');}
function block(tokens){
  const out=[];
  for(const t of tokens){
    switch(t.type){
      case 'space': {
        const newlines=(t.raw.match(/\n/g)||[]).length;
        if(newlines>1 && out.length)out.push(paragraph([leaf('')]));
        break;
      }
      case 'heading':out.push({type:t.depth===1?'heading-one':'heading-two',children:ensure(inline(t.tokens))});break;
      case 'paragraph':case 'text':out.push(paragraph(t.tokens?inline(t.tokens):[leaf(t.text)]));break;
      case 'list':{
        const children=t.items.map(li=>{
          const nodes=block(li.tokens);
          // Native Slate list items contain inline text; flatten nested blocks
          // while retaining line breaks and bullet characters.
          const content=[];
          for (const [i,n] of nodes.entries()) {
            if(i)content.push(leaf('\n'));
            if(n.type==='bulleted-list'||n.type==='numbered-list'){
              n.children.forEach((child,j)=>{
                if(j)content.push(leaf('\n'));
                content.push(leaf(n.type==='bulleted-list'?'  • ':('  '+(j+1)+'. ')),...child.children);
              });
            } else if(n.type==='table'){content.push(leaf(n.children.map(r=>r.children.map(textOf).join(' | ')).join('\n')));} else content.push(...n.children);
          }
          return {type:'list-item',children:ensure(content)};
        });
        out.push({type:t.ordered?'numbered-list':'bulleted-list',children});break;
      }
      case 'hr':out.push(paragraph([leaf('──────────────────')]));break;
      case 'blockquote':for(const n of block(t.tokens)) {
        if(n.type==='paragraph'||n.type.startsWith('heading'))out.push(paragraph([leaf('› '),...n.children]));
        else out.push(n);
      }break;
      case 'code':for(const line of t.text.split('\n'))out.push(paragraph([leaf(line)]));break;
      case 'table':{
        // Keep a real table in our card model; convert only at the native SDK boundary.
        const rows=[t.header,...t.rows].map(row=>({type:'table-row',children:row.map(c=>({type:'table-cell',children:ensure(inline(c.tokens))}))}));
        out.push({type:'table',align:t.align??[],children:rows});break;
      }
      case 'html':{
        // Never execute user HTML. Render only its text.
        const value=t.text.replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'');
        if(value.trim())out.push(paragraph([leaf(value)]));
        break;
      }
      default:if(t.raw?.trim())out.push(paragraph([leaf(t.raw)]));
    }
  }
  return out;
}
export function markdownToRich(markdown){
  const normalized=String(markdown??'').replace(/\r\n?/g,'\n');
  const nodes=block(marked.lexer(normalized,{gfm:true,breaks:true}));
  return nodes.length?nodes:[paragraph([leaf('')])];
}
export function richToPlain(rich){
  return rich.map(n=>n.type==='bulleted-list'||n.type==='numbered-list'
    ?n.children.map((c,i)=>(n.type==='bulleted-list'?'• ':(i+1)+'. ')+textOf(c)).join('\n')
    :n.type==='table'?n.children.map(r=>r.children.map(textOf).join(' | ')).join('\n'):textOf(n)).join('\n');
}
// Native Owlbear accepts only SDK-defined rich text nodes. Represent tables as
// Markdown-style rows, including the delimiter so they can be reconstructed
// even on another browser where the original Markdown is not cached.
export function toNativeRich(rich){
  const nativeLeaf=n=>{
    if(!('text' in n))return {...n,children:(n.children??[]).map(nativeLeaf)};
    const {text,bold,italic,underline}=n;
    return {text,...(bold?{bold:true}:{}),...(italic?{italic:true}:{}),...(underline?{underline:true}:{})};
  };
  return rich.flatMap(n=>{
    if(n.type!=='table')return [nativeLeaf(n)];
    const cols=n.children[0]?.children.length??1;
    const row=(r,header)=>paragraph([leaf('| '),...r.children.flatMap((cell,j)=>[
      ...(j?[leaf(' | ')]:[]),...cell.children.map(c=>nativeLeaf(header?{...c,bold:true}:c))
    ]),leaf(' |')]);
    const result=[row(n.children[0],true),paragraph([leaf('| '+Array.from({length:cols},(_,i)=>n.align?.[i]==='right'?'---:':n.align?.[i]==='center'?':---:':n.align?.[i]==='left'?':---':'---').join(' | ')+' |')])];
    for(const r of n.children.slice(1))result.push(row(r,false));
    return result;
  });
}
function inlineMD(children){
  return children.map(n=>{
    if(!('text' in n))return inlineMD(n.children);
    // Preserve text, escape Markdown control characters if added outside this addon.
    let s=n.text.replace(/([\\*_`~])/g,'\\$1');
    if(!s.trim())return s;
    if(n.bold)s='**'+s+'**';
    if(n.italic)s='*'+s+'*';
    if(n.underline)s='<u>'+s+'</u>';
    if(n.size==='small')s='<small>'+s+'</small>';
    if(n.size==='large')s='<big>'+s+'</big>';
    return s;
  }).join('');
}
export function richToMarkdown(rich){
  return rich.map(n=>{
    if('text' in n)return n.text;
    if(n.type==='table'){
      const row=r=>'| '+r.children.map(cell=>inlineMD(cell.children).replace(/\|/g,'\\|').replace(/\n/g,' ')).join(' | ')+' |';
      const cols=n.children[0]?.children.length??1;
      return [row(n.children[0]),'| '+Array.from({length:cols},(_,i)=>n.align?.[i]==='right'?'---:':n.align?.[i]==='center'?':---:':n.align?.[i]==='left'?':---':'---').join(' | ')+' |',...n.children.slice(1).map(row)].join('\n');
    }
    if(n.type==='bulleted-list'||n.type==='numbered-list')return n.children.map((c,i)=>(n.type==='bulleted-list'?'- ':(i+1)+'. ')+inlineMD(c.children).replace(/\n/g,'\n  ')).join('\n');
    const md=inlineMD(n.children);
    if(n.type==='heading-one')return '# '+md;
    if(n.type==='heading-two')return '## '+md;
    if(md==='──────────────────')return '---';
    return md;
  }).join('\n');
}

// Convert semantic clipboard HTML to editable Markdown, never inject it into the page.
export function htmlToMarkdown(html){
  const doc=new DOMParser().parseFromString(html,'text/html');
  function walk(n, depth=0){
    if(n.nodeType===3)return n.nodeValue;
    if(n.nodeType!==1)return '';
    const tag=n.tagName.toLowerCase();
    if(['script','style','iframe','object','noscript','svg'].includes(tag))return '';
    if(tag==='br')return '\n';
    if(tag==='hr')return '\n---\n';
    if(tag==='img')return n.getAttribute('alt')||'';
    if(tag==='table'){
      const rows=Array.from(n.rows??n.querySelectorAll('tr')).map(r=>Array.from(r.cells??r.querySelectorAll('th,td')).map(c=>({md:Array.from(c.childNodes).map(child=>walk(child,depth)).join('').trim().replace(/\|/g,'\\|').replace(/\s*\n\s*/g,' '),span:Math.max(1,Math.min(12,Number(c.getAttribute('colspan'))||1))})));
      const expanded=rows.map(r=>r.flatMap(c=>[c.md,...Array(c.span-1).fill('')])).filter(r=>r.length);
      if(!expanded.length)return '';
      const cols=Math.max(...expanded.map(r=>r.length));
      const row=r=>'| '+Array.from({length:cols},(_,i)=>r[i]??'').join(' | ')+' |';
      return '\n\n'+[row(expanded[0]),row(Array(cols).fill('---')),...expanded.slice(1).map(row)].join('\n')+'\n\n';
    }
    if(tag==='ul'||tag==='ol'){
      return '\n'+Array.from(n.children).filter(c=>c.tagName==='LI').map((li,i)=>{
        const content=Array.from(li.childNodes).map(c=>walk(c,depth+1)).join('').trim();
        return '  '.repeat(depth)+(tag==='ul'?'- ':(i+1)+'. ')+content;
      }).join('\n')+'\n';
    }
    let content=Array.from(n.childNodes).map(c=>walk(c,depth)).join('');
    if(!content.trim())return content;
    if(/^h[1-6]$/.test(tag))return '\n'+'#'.repeat(Math.min(2,+tag[1]))+' '+content.trim()+'\n';
    if(tag==='b'||tag==='strong'||/font-weight\s*:\s*(bold|[6-9]00)/i.test(n.getAttribute('style')||''))content='**'+content+'**';
    if(tag==='i'||tag==='em'||/font-style\s*:\s*italic/i.test(n.getAttribute('style')||''))content='*'+content+'*';
    if(tag==='s'||tag==='del'||tag==='strike')content='~~'+content+'~~';
    if(tag==='u')content='<u>'+content+'</u>';
    if(tag==='small'||tag==='big')content='<'+tag+'>'+content+'</'+tag+'>';
    if(tag==='pre')return '\n```\n'+n.textContent+'\n```\n';
    if(tag==='code' && n.parentElement?.tagName!=='PRE')return '`'+content+'`';
    if(tag==='blockquote')return '\n'+content.trim().split('\n').map(l=>'> '+l).join('\n')+'\n';
    if(['div','p','section','article','tr','li'].includes(tag))return content+'\n';
    if(tag==='td'||tag==='th')return content+' | ';
    return content;
  }
  return Array.from(doc.body.childNodes).map(n=>walk(n)).join('').replace(/\n{3,}/g,'\n\n').trim();
}
