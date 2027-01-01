import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
import {readFileSync} from 'node:fs';
const html=readFileSync('dist/index.html','utf8'), bundle=readFileSync('dist/app.js','utf8');
const wait=async(predicate)=>{for(let i=0;i<300;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out waiting');};
function setup({storage={},isGM=true,native=false,page='index',seed=[],cardId='',modern=false,viewport={width:1000,height:800},editorDemo=false,editorSize={width:740,height:560},legacyEditor=false}={}){
  const origin='https://www.owlbear.rodeo';
  const url='https://example.github.io/gm-cards/'+page+'.html?'+(native?'obrref='+Buffer.from(origin+' room-id').toString('base64url')+'&':'')+(!modern?'legacy=1&':'')+(cardId?'card='+encodeURIComponent(cardId):'')+(editorDemo?'&demo=1':'')+(legacyEditor?'&v=0.10.0&w=348&h=72&maxW=920&maxH=710&ratio=.6':'');
  const errors=[];
  const vc=new VirtualConsole();
  vc.on('jsdomError',e=>errors.push(e));
  const dom=new JSDOM(page==='index'?html:readFileSync('dist/'+page+'.html','utf8'),{url,runScripts:'outside-only',virtualConsole:vc});
  const w=dom.window,doc=w.document;
  for(const [k,v] of Object.entries(storage))w.localStorage.setItem(k,v);
  w.HTMLCanvasElement.prototype.getContext=()=>({measureText:s=>({width:s.length*13}),font:''});
  w.confirm=()=>true;
  w.Image=class{set src(v){this.url=v;w.setTimeout(()=>this.onload?.(),0);}};
  const records=JSON.parse(JSON.stringify(seed)),localRecords=[],requests=[],reply=(id,data)=>w.dispatchEvent(new w.MessageEvent('message',{origin,data:{id,data}}));
  let selection=[],activeTool='rodeo.owlbear.tools/move',activeMode='rodeo.owlbear.tools/move/default';const popovers=new Map(),tools=new Set(),modes=new Set();
  if(native&&page==='quick'){popovers.set('club.gm-cards/quick-edit',{...editorSize});Object.defineProperty(w,'innerWidth',{value:editorSize.width,configurable:true});Object.defineProperty(w,'innerHeight',{value:editorSize.height,configurable:true});}
  w.postMessage=(message)=>{
    requests.push(message);
    let data={};const m=message.data;
    switch(message.id){
      case 'OBR_TOOL_CREATE':tools.add(m.id);break;
      case 'OBR_TOOL_MODE_CREATE':modes.add(m.id);break;
      case 'OBR_TOOL_MODE_REMOVE':modes.delete(m.id);break;
      case 'OBR_TOOL_REMOVE':tools.delete(m.id);break;
      case 'OBR_CONTEXT_MENU_CREATE':case 'OBR_BROADCAST_SEND_MESSAGE':case 'OBR_ACTION_CLOSE':break;
      case 'OBR_TOOL_GET_ACTIVE':data={id:activeTool};break;
      case 'OBR_TOOL_MODE_GET_ACTIVE':data={id:activeMode};break;
      case 'OBR_TOOL_ACTIVATE':activeTool=m.id;break;
      case 'OBR_TOOL_MODE_ACTIVATE':activeMode=m.modeId;break;
      case 'OBR_NOTIFICATION_SHOW':data={id:'notice'};break;
      case 'OBR_POPOVER_OPEN':popovers.set(m.id,m);break;
      case 'OBR_POPOVER_GET_WIDTH':data={width:popovers.get(m.id)?.width};break;
      case 'OBR_POPOVER_GET_HEIGHT':data={height:popovers.get(m.id)?.height};break;
      case 'OBR_POPOVER_SET_WIDTH':if(popovers.has(m.id)){popovers.get(m.id).width=m.width;Object.defineProperty(w,'innerWidth',{value:m.width,configurable:true});}break;
      case 'OBR_POPOVER_SET_HEIGHT':if(popovers.has(m.id)){popovers.get(m.id).height=m.height;Object.defineProperty(w,'innerHeight',{value:m.height,configurable:true});}break;
      case 'OBR_POPOVER_CLOSE':popovers.delete(m.id);break;
      case 'OBR_PLAYER_GET_ROLE':data={role:isGM?'GM':'PLAYER'};break;
      case 'OBR_SCENE_IS_READY':data={ready:true};break;
      case 'OBR_SCENE_GRID_GET_DPI':data={dpi:160};break;
      case 'OBR_PLAYER_GET_SELECTION':data={selection};break;
      case 'OBR_VIEWPORT_GET_WIDTH':data={width:viewport.width};break;
      case 'OBR_VIEWPORT_GET_POSITION':data={position:{x:0,y:0}};break;
      case 'OBR_VIEWPORT_GET_SCALE':data={scale:1};break;
      case 'OBR_VIEWPORT_GET_HEIGHT':data={height:viewport.height};break;
      case 'OBR_VIEWPORT_TRANSFORM_POINT':case 'OBR_VIEWPORT_INVERSE_TRANSFORM_POINT':data={point:m.point};break;
      case 'OBR_SCENE_ITEMS_ADD_ITEMS':records.push(...m.items);break;
      case 'OBR_SCENE_LOCAL_ADD_ITEMS':localRecords.push(...m.items);break;
      case 'OBR_SCENE_LOCAL_GET_ALL_ITEMS':case 'OBR_SCENE_LOCAL_GET_ITEMS':data={items:m.ids?localRecords.filter(r=>m.ids.includes(r.id)):localRecords};break;
      case 'OBR_SCENE_LOCAL_UPDATE_ITEMS':for(const u of m.updates)Object.assign(localRecords.find(r=>r.id===u.id),u);break;
      case 'OBR_SCENE_LOCAL_DELETE_ITEMS':for(const id of m.ids){const i=localRecords.findIndex(r=>r.id===id);if(i>=0)localRecords.splice(i,1);}break;
      case 'OBR_PLAYER_SELECT':selection=m.items;break;
      case 'OBR_SCENE_ITEMS_GET_ALL_ITEMS':case 'OBR_SCENE_ITEMS_GET_ITEMS':data={items:m.ids?records.filter(r=>m.ids.includes(r.id)):records};break;
      case 'OBR_SCENE_ITEMS_UPDATE_ITEMS':for(const u of m.updates)Object.assign(records.find(r=>r.id===u.id),u);break;
      case 'OBR_SCENE_ITEMS_DELETE_ITEMS':for(const id of m.ids){const i=records.findIndex(r=>r.id===id);if(i>=0)records.splice(i,1);}break;
      case 'OBR_SCENE_READY_SUBSCRIBE':case 'OBR_PLAYER_SUBSCRIBE':case 'OBR_SCENE_ITEMS_SUBSCRIBE':case 'OBR_SCENE_GRID_SUBSCRIBE':case 'OBR_BROADCAST_SUBSCRIBE':return;
      default:throw Error('Unexpected SDK message '+message.id);
    }
    w.setTimeout(()=>reply(message.id+'_RESPONSE'+message.nonce,data),0);
  };
  w.eval(page==='index'?bundle:readFileSync('dist/'+page+'.js','utf8'));
  if(native)reply('OBR_READY',{ref:'test-ref',userId:'gm-id'});
  const $=id=>doc.getElementById(id);
  const input=md=>{$('body').value=md;$('body').dispatchEvent(new w.Event('input',{bubbles:true}));};
  return {dom,w,$,input,records,localRecords,requests,errors,doc,reply,popovers,tools,modes,get activeTool(){return activeTool;},get activeMode(){return activeMode;}};
}
test('Standalone: pasted markdown, four colors, create, edit, save on reload, delete',async()=>{
  const one=setup();
  try{
    const {w,$,input,doc}=one;
    assert.equal($('demoBoard').hidden,false);
    input('## Заметка\n\n**Раны:** 4\n\n- Нож');
    assert.equal(doc.querySelector('#previewCard h2').textContent,'Заметка');
    assert(doc.querySelector('#previewCard span[style*="700"]'));
    doc.querySelector('[data-color="purple"]').click();
    $('save').click();
    await wait(()=>doc.querySelectorAll('.board-card').length===1);
    assert.match(doc.querySelector('.card-visibility').getAttribute('aria-label'),/Только GM/);
    $('visible').checked=true;$('visible').dispatchEvent(new w.Event('change'));input('**Изменено**');
    await wait(()=>doc.querySelector('.board-card').textContent.includes('Изменено'));
    assert.match(doc.querySelector('.card-visibility').getAttribute('aria-label'),/Видно всем/);assert($('save').hidden);
    const store=Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]));
    const reload=setup({storage:store});
    try{
      assert.equal(reload.doc.querySelectorAll('.board-card').length,1);
      assert(reload.doc.querySelector('.board-card').textContent.includes('Изменено'));
      reload.doc.querySelector('.board-card').dispatchEvent(new reload.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      reload.$('remove').click();await wait(()=>reload.doc.querySelectorAll('.board-card').length===0);
      assert.equal(reload.errors.length,0);
    }finally{reload.dom.window.close();}
    assert.equal(one.errors.length,0);
  }finally{one.dom.window.close();}
});
test('Native SDK integration via simulated Owlbear message bus: create, preserve placement on edit, visibility and delete',async()=>{
  const h=setup({native:true});
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('**Гаррет**\n\n- Раны: 4');
    h.$('save').click();
    await wait(()=>h.records.length===1 && h.$('formTitle').textContent.includes('Настройки')&&!h.$('save').disabled);
    const item=h.records[0];
    assert.equal(item.type,'IMAGE');assert.equal(item.layer,'NOTE');assert.equal(item.visible,false);
    assert.equal(item.text.type,'RICH');assert.equal(item.textItemType,'TEXT');
    assert.equal(item.text.richText[0].children[0].bold,true);
    assert.equal(item.position.x,550);assert.equal(item.position.y,384);
    const id=item.id;item.position={x:200,y:400};item.scale={x:2,y:2};const left=200-item.grid.offset.x*2,top=400-item.grid.offset.y*2;
    h.input('**Фаза 2**\n'+('Дополнительные характеристики. '.repeat(40)));
    h.$('visible').checked=true;h.$('visible').dispatchEvent(new h.w.Event('change'));
    h.doc.querySelector('[data-color="orange"]').click();
    await wait(()=>h.records[0].visible===true && h.records[0].image.url.includes('orange'));
    assert.equal(h.records[0].id,id);assert.equal(h.records[0].position.x-h.records[0].grid.offset.x*2,left);assert.equal(h.records[0].position.y-h.records[0].grid.offset.y*2,top);assert.equal(h.records[0].scale.x,2);
    assert(h.records[0].image.height>200 || h.records[0].image.width>560);
    await wait(()=>!h.$('save').disabled);
    h.$('new').click();h.$('load').click();
    await wait(()=>h.$('body').value.includes('Фаза 2'));
    assert(h.$('visible').checked);
    h.$('remove').click();
    await wait(()=>h.records.length===0);
    assert.equal(h.errors.length,0);
  }finally{h.dom.window.close();}
});
test('Player role cannot create or edit notes',async()=>{
  const h=setup({native:true,isGM:false});
  try{
    await wait(()=>h.$('statusLine').textContent==='Роль игрока');
    assert(h.$('editor').hidden);assert(h.$('save').disabled);assert(!h.$('restricted').hidden);
    assert.equal(h.records.length,0);
  }finally{h.dom.window.close();}
});
test('Clipboard semantic HTML conversion preserves bold and list text',()=>{
  const h=setup();
  try{
    const evt=new h.w.Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(evt,'clipboardData',{value:{getData:type=>type==='text/html'?'<h2>Заметка</h2><p><strong>Раны</strong>: 3</p><ul><li>Нож</li></ul>':'Заметка\nРаны: 3\nНож'}});
    h.$('body').dispatchEvent(evt);
    assert(h.$('body').querySelector('span[style*="700"]'));
    assert.equal(h.$('body').querySelector('li').textContent,'Нож');
    assert(!h.$('previewCard').textContent.includes('**'));
  }finally{h.dom.window.close();}
});

test('Create an empty card, edit by double click, auto-save on blur without panel, save by Escape',async()=>{
  const h=setup();try{
    assert(!h.$('save').disabled);h.$('save').click();
    await wait(()=>h.doc.querySelectorAll('.board-card').length===1);
    const card=h.doc.querySelector('.board-card');
    assert(card.textContent.includes('Двойной клик'));
    card.dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    const editor=h.doc.querySelector('.inline-editor');assert(editor);
    editor.value='## Новая\n\n**Текст**';editor.dispatchEvent(new h.w.Event('input',{bubbles:true}));
    editor.dispatchEvent(new h.w.Event('blur'));
    assert(!h.doc.querySelector('.inline-editor'));assert(h.doc.querySelector('.card-content h2').textContent==='Новая');
    assert.match(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].md,/"text":"Текст","bold":true/);
    h.doc.querySelector('.board-card').dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    const edit=h.doc.querySelector('.inline-editor');edit.value='Сохранено через Esc';
    edit.dispatchEvent(new h.w.KeyboardEvent('keydown',{bubbles:true,key:'Escape'}));
    assert.equal(h.doc.querySelector('.card-content p').textContent,'Сохранено через Esc');
    assert(!h.doc.querySelector('.inline-editor'));
    assert.match(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].md,/Сохранено через Esc/);
    assert.equal(h.errors.length,0);
  }finally{h.dom.window.close();}
});
test('Resize handle widens without changing font; corner changes font and dimensions together',async()=>{
  const h=setup();try{
    h.input('Текст '.repeat(30));h.$('save').click();
    await wait(()=>h.doc.querySelector('.board-card'));
    const before=parseFloat(h.doc.querySelector('.card-content').style.fontSize),w=parseFloat(h.doc.querySelector('.card-content').style.width);
    h.doc.querySelector('.width-handle').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert(parseFloat(h.doc.querySelector('.card-content').style.width)>w);
    assert.equal(parseFloat(h.doc.querySelector('.card-content').style.fontSize),before);
    const widened=parseFloat(h.doc.querySelector('.card-content').style.width);
    h.doc.querySelector('.scale-handle').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    assert(parseFloat(h.doc.querySelector('.card-content').style.fontSize)>before);
    assert(parseFloat(h.doc.querySelector('.card-content').style.width)>widened);
    assert.equal(h.doc.querySelector('.card-content').style.minHeight,'0');
  }finally{h.dom.window.close();}
});

test('Owlbear context menu opens a spacious centered editor without registering an idle tool',async()=>{
  const h=setup({native:true});let seed;
  try{await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);h.$('save').click();await wait(()=>h.records.length===1);seed=h.records;}
  finally{h.dom.window.close();}
  const bg=setup({native:true,page:'background',seed});
  try{
    await wait(()=>bg.requests.some(r=>r.id==='OBR_SCENE_ITEMS_SUBSCRIBE'));
    assert.equal(bg.tools.size,0);assert.equal(bg.modes.size,0);
    assert(bg.requests.some(r=>r.id==='OBR_CONTEXT_MENU_CREATE'&&r.data.id==='club.gm-cards/quick-menu'&&r.data.icons[0].label==='Текст карточки'));
    bg.reply('OBR_CONTEXT_MENU_EVENT_CLICK',{id:'club.gm-cards/quick-menu',context:{items:[bg.records[0]],selectionBounds:{center:{x:400,y:300}}}});
    await wait(()=>bg.requests.some(r=>r.id==='OBR_POPOVER_OPEN'));
    const pop=bg.requests.find(r=>r.id==='OBR_POPOVER_OPEN').data;
    assert(pop.url.includes('quick.html'));assert(pop.url.includes(seed[0].id));assert.equal(pop.anchorPosition.left,130);assert.equal(pop.anchorPosition.top,120);assert.equal(pop.width,740);assert.equal(pop.height,560);assert.equal(pop.hidePaper,true);assert.equal(pop.transformOrigin.horizontal,"LEFT");assert.equal(pop.disableClickAway,false);
    const oldHeight=bg.records[0].image.height;
    bg.records[0].text.richText=[{type:'paragraph',children:[{text:'Длинный текст '.repeat(300)}]}];
    bg.records[0].text.plainText='Длинный текст '.repeat(300);
    bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await wait(()=>bg.records[0].image.height>oldHeight);
  }finally{bg.dom.window.close();}
  const quick=setup({native:true,page:'quick',seed,cardId:seed[0].id});
  try{
    await wait(()=>!quick.$('quickText').disabled);
    quick.$('quickText').value='**Прямо на сцене**';
    quick.$('quickText').dispatchEvent(new quick.w.Event('input',{bubbles:true}));
    await wait(()=>quick.records[0].text.plainText==='Прямо на сцене');
    assert.equal(quick.records[0].text.richText[0].children[0].bold,true);
    assert.equal(quick.records[0].visible,false);
    quick.$('quickText').dispatchEvent(new quick.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait(()=>quick.requests.some(r=>r.id==='OBR_POPOVER_CLOSE'));
  }finally{quick.dom.window.close();}
});

function selectText(h,node,start=0,end=node.length){const r=h.doc.createRange();r.setStart(node,start);r.setEnd(node,end);const sel=h.w.getSelection();sel.removeAllRanges();sel.addRange(r);}
function clickCell(h,cell){const r=h.doc.createRange();r.selectNodeContents(cell);r.collapse(true);h.w.getSelection().removeAllRanges();h.w.getSelection().addRange(r);cell.dispatchEvent(new h.w.MouseEvent('mouseup',{bubbles:true}));}
test('Visual inline formatting uses numeric sizes, repeats/reverses with no markup and keeps selection',async()=>{
  const h=setup();try{
    h.input('Меч и посох');h.$('save').click();await wait(()=>h.doc.querySelector('.board-card'));
    h.doc.querySelector('.board-card').dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    const edit=h.doc.querySelector('.inline-editor'),bar=h.doc.querySelector('.board-card .editor-toolbar');
    assert.equal(bar.querySelectorAll('.toolbar-group').length,4);assert.equal(bar.querySelectorAll('.toolbar-group button svg').length,9);
    selectText(h,edit.querySelector('span').firstChild,0,3);
    bar.querySelector('.format-bold').click();assert.equal(edit.querySelector('span[style*="700"]').textContent,'Меч');
    assert.equal(bar.querySelector('.format-bold').getAttribute('aria-pressed'),'true');
    const plus=bar.querySelector('[aria-label="Увеличить выделенный текст"]'),minus=bar.querySelector('[aria-label="Уменьшить выделенный текст"]');
    plus.click();plus.click();minus.click();minus.click();minus.click();plus.click();
    assert.equal(edit.textContent,'Меч и посох');assert(!edit.querySelector('[data-gm-size]'));assert(!edit.querySelector('span span'));
    plus.click();assert.equal(edit.querySelector('[data-gm-size="1"]').textContent,'Меч');
    edit.dispatchEvent(new h.w.KeyboardEvent('keydown',{bubbles:true,key:'Enter',ctrlKey:true}));
    assert(!h.doc.querySelector('.inline-editor'));assert(h.doc.querySelector('.card-content span[style*="1.25em"]'));
    assert(h.doc.querySelector('.card-content span[style*="700"]'));
  }finally{h.dom.window.close();}
});
test('Real table: add column and row, edit cells, remove column, save and reopen intact',async()=>{
  const h=setup();try{
    h.input('| Товар | Цена |\n| --- | --- |\n| Меч | 5 |');h.$('save').click();await wait(()=>h.doc.querySelector('.board-card'));
    h.doc.querySelector('.board-card').dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    const edit=h.doc.querySelector('.inline-editor'),bar=h.doc.querySelector('.board-card .editor-toolbar'),table=edit.querySelector('table');
    assert(table);clickCell(h,table.rows[0].cells[1]);bar.querySelector('[aria-label="Добавить столбец справа"]').click();
    assert.equal(table.rows[0].cells.length,3);table.rows[0].cells[2].textContent='Количество';table.rows[1].cells[2].textContent='2';
    clickCell(h,table.rows[1].cells[0]);bar.querySelector('[aria-label="Добавить строку ниже"]').click();
    table.rows[2].cells[0].textContent='Лук';table.rows[2].cells[1].textContent='3';table.rows[2].cells[2].textContent='1';
    edit.dispatchEvent(new h.w.Event('input',{bubbles:true}));clickCell(h,table.rows[1].cells[1]);bar.querySelector('[aria-label="Удалить столбец"]').click();
    assert.equal(table.rows[2].cells[1].textContent,'1');
    edit.dispatchEvent(new h.w.KeyboardEvent('keydown',{bubbles:true,key:'Escape'}));
    assert.equal(h.doc.querySelector('.card-content table').rows.length,3);
    h.doc.querySelector('.board-card').dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    assert.equal(h.doc.querySelector('.inline-editor table').rows[2].cells[0].textContent,'Лук');
    assert(!h.doc.querySelector('.inline-editor').textContent.includes('|'));
  }finally{h.dom.window.close();}
});
test('Clipboard: HTML table and TSV produce editable Markdown and rendered table',async()=>{
  const h=setup();try{
    const paste=(html,raw)=>{
      const evt=new h.w.Event('paste',{bubbles:true,cancelable:true});
      Object.defineProperty(evt,'clipboardData',{value:{getData:t=>t==='text/html'?html:raw}});
      h.$('body').value='';h.$('body').dispatchEvent(evt);
    };
    paste('<table><tr><th>Товар</th><th>Цена</th></tr><tr><td><b>Меч</b></td><td>10</td></tr></table>','Товар\tЦена\nМеч\t10');
    assert.equal(h.$('body').querySelector('td span[style*="700"]').textContent,'Меч');
    assert.equal(h.doc.querySelector('#previewCard table td').textContent,'Меч');
    paste('','Товар\tЦена\nЛук\t5');
    assert.equal(h.doc.querySelector('#previewCard table td').textContent,'Лук');
    h.$('save').click();await wait(()=>h.doc.querySelector('.card-content table'));
    assert.equal(h.doc.querySelector('.card-content tbody tr').children.length,2);
  }finally{h.dom.window.close();}
});
test('All eight resize directions; west and north preserve opposite edge, corner scales, state persists',async()=>{
  const h=setup();try{
    h.input('Заметка');h.$('save').click();await wait(()=>h.doc.querySelector('.board-card'));
    const card=h.doc.querySelector('.board-card'),c=card.querySelector('.card-content');
    assert.equal(card.querySelectorAll('.resize-handle').length,8);
    const drag=(dir,dx,dy)=>{
      card.querySelector('.handle-'+dir).dispatchEvent(new h.w.MouseEvent('pointerdown',{button:0,clientX:100,clientY:100,bubbles:true}));
      h.w.dispatchEvent(new h.w.MouseEvent('pointermove',{clientX:100+dx,clientY:100+dy,bubbles:true}));
      h.w.dispatchEvent(new h.w.MouseEvent('pointerup',{bubbles:true}));
    };
    const font=parseFloat(c.style.fontSize),right=parseFloat(card.style.left)+parseFloat(card.style.width);
    drag('w',-12,0);assert(Math.abs(parseFloat(card.style.left)+parseFloat(card.style.width)-right)<1);
    assert.equal(parseFloat(c.style.fontSize),font);
    const y=parseFloat(card.style.top);drag('n',0,-12);assert(parseFloat(card.style.top)<y);assert(parseFloat(c.style.minHeight)>0);
    drag('se',50,50);assert(parseFloat(c.style.fontSize)>font);
    drag('s',0,-500);assert.equal(parseFloat(c.style.minHeight),0);
    assert.equal(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].minHeight,null);
  }finally{h.dom.window.close();}
});
test('Native table fallback is valid SDK rich text, can be restored in quick editor',async()=>{
  const h=setup({native:true});let seed,storage;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('| Товар | Цена |\n| --- | --- |\n| <big>Меч</big> | 5 |');
    h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    const item=h.records[0];assert(item.text.richText.every(n=>n.type==='paragraph'));
    assert.match(item.text.plainText,/\| Меч \| 5 \|/);
    seed=h.records;storage=Object.fromEntries(Object.keys(h.w.localStorage).map(k=>[k,h.w.localStorage.getItem(k)]));
  }finally{h.dom.window.close();}
  const q=setup({native:true,page:'quick',seed,storage,cardId:seed[0].id});
  try{
    await wait(()=>!q.$('quickText').disabled);
    assert.equal(q.$('quickText').querySelector('[data-gm-size="1"]').textContent,'Меч');
    assert(q.$('quickText').querySelector('table'));q.$('quickEye').click();await wait(()=>q.records[0].visible===true);
  }finally{q.dom.window.close();}
});
test('Instant color/visibility, direct eye control and persisted settings',async()=>{
  const h=setup();try{
    h.input('Заметка');h.$('save').click();await wait(()=>h.doc.querySelector('.board-card'));
    const card=h.doc.querySelector('.board-card'),eye=card.querySelector('.card-visibility');
    h.doc.querySelector('[data-color="purple"]').click();
    assert.equal(h.doc.querySelector('.board-card'),card);assert.equal(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].color,'purple');
    eye.click();assert(h.$('visible').checked);assert.match(eye.title,/Видно всем/);
    h.$('visible').checked=false;h.$('visible').dispatchEvent(new h.w.Event('change'));
    assert.match(eye.title,/Только GM/);assert.equal(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].visible,false);
    assert(h.$('save').hidden);
  }finally{h.dom.window.close();}
});
test('Native scene selection changes automatically populate the side panel',async()=>{
  const h=setup({native:true});try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('Первый');h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    h.$('new').click();h.input('Второй');h.doc.querySelector('[data-color="yellow"]').click();h.$('save').click();await wait(()=>h.records.length===2&&!h.$('save').disabled);
    h.reply('OBR_PLAYER_EVENT_CHANGE',{player:{role:'GM',selection:[h.records[0].id]}});
    await wait(()=>h.$('body').textContent==='Первый');
    assert.equal(h.doc.querySelector('[data-color="red"]').getAttribute('aria-checked'),'true');
    h.reply('OBR_PLAYER_EVENT_CHANGE',{player:{role:'GM',selection:[h.records[1].id]}});
    await wait(()=>h.$('body').textContent==='Второй');
    assert.equal(h.doc.querySelector('[data-color="yellow"]').getAttribute('aria-checked'),'true');
  }finally{h.dom.window.close();}
});
test('Legacy v0.3 Markdown migrates visually and keeps literal text on reload',async()=>{
  const card={id:'old',color:'purple',md:'## Товары\n\n| Товар | Цена |\n| --- | --- |\n| **Меч** | 5 |',visible:false,fontSize:22,scale:.6,x:70,y:50,manualWidth:null};
  const h=setup({storage:{'gm-cards:demo:1':JSON.stringify([card])}});let storage;
  try{
    h.doc.querySelector('.board-card').dispatchEvent(new h.w.MouseEvent('dblclick',{bubbles:true}));
    const edit=h.doc.querySelector('.inline-editor');assert(edit.querySelector('table'));assert.equal(edit.querySelector('h2').textContent,'Товары');
    edit.querySelector('td').textContent='Меч | особый **';
    edit.dispatchEvent(new h.w.Event('input',{bubbles:true}));edit.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    storage=Object.fromEntries(Object.keys(h.w.localStorage).map(k=>[k,h.w.localStorage.getItem(k)]));
  }finally{h.dom.window.close();}
  const q=setup({storage});try{assert.equal(q.doc.querySelector('.card-content td').textContent,'Меч | особый **');assert.equal(q.doc.querySelector('.card-content table').rows[1].cells.length,2);}finally{q.dom.window.close();}
});

test('GM has opaque local paper, independent visible text and a status eye for hidden cards; player never receives hidden displays',async()=>{
  const h=setup({native:true});let seed;
  try{await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);h.input('**Секрет мастера**');h.$('save').click();await wait(()=>h.records.length===1);seed=JSON.parse(JSON.stringify(h.records));}finally{h.dom.window.close();}
  const bg=setup({native:true,page:'background',seed});
  const player=setup({native:true,page:'background',seed,isGM:false});
  try{
    await wait(()=>bg.localRecords.length===3);
    await wait(()=>player.requests.some(r=>r.id==='OBR_SCENE_LOCAL_GET_ALL_ITEMS'));
    const paper=bg.localRecords.find(x=>x.metadata['club.gm-cards/display'].kind==='paper'),text=bg.localRecords.find(x=>x.type==='TEXT'),eye=bg.localRecords.find(x=>x.metadata['club.gm-cards/display'].kind==='eye');
    assert(paper.visible&&paper.locked&&paper.disableHit);assert(paper.disableAttachmentBehavior.includes('VISIBLE'));
    assert.equal(paper.attachedTo,seed[0].id);
    assert.equal(text.text.plainText,'Секрет мастера');assert.equal(text.text.richText[0].children[0].bold,true);assert.equal(text.text.style.fillOpacity,1);
    assert.equal(bg.records.length,1);assert.equal(bg.records[0].visible,false);assert.equal(player.localRecords.length,0);
    assert(!player.requests.some(r=>r.id==='OBR_TOOL_CREATE'));
    assert.equal(bg.tools.size,0);assert.equal(bg.modes.size,0);assert(eye.disableHit);
    bg.reply('OBR_CONTEXT_MENU_EVENT_CLICK',{id:'club.gm-cards/visibility',context:{items:[bg.records[0]],selectionBounds:{center:eye.position}}});
    await wait(()=>bg.records[0].visible===true);
    player.records[0].visible=true;player.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:player.records});
    await wait(()=>player.localRecords.length===2);
    assert(player.localRecords.some(x=>x.type==='TEXT'&&x.text.plainText==='Секрет мастера'));
    player.records[0].visible=false;player.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:player.records});
    await wait(()=>player.localRecords.length===0);
    bg.records[0].position={x:800,y:900};bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await wait(()=>bg.localRecords.find(x=>x.metadata['club.gm-cards/display'].kind==='paper').position.x===800);
    bg.records.splice(0,1);bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await wait(()=>bg.localRecords.length===0);
  }finally{bg.dom.window.close();player.dom.window.close();}
});
test('Outside click closes the popover and the background saves its newest draft after the editor frame is gone',async()=>{
  const h=setup({native:true});let seed;
  try{await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);h.$('save').click();await wait(()=>h.records.length===1);seed=JSON.parse(JSON.stringify(h.records));}finally{h.dom.window.close();}
  const quick=setup({native:true,page:'quick',seed,cardId:seed[0].id});
  let storage;
  try{
    await wait(()=>!quick.$('quickText').disabled);
    quick.$('quickText').value='Последняя строка перед кликом';quick.$('quickText').dispatchEvent(new quick.w.Event('input',{bubbles:true}));
    storage=Object.fromEntries(Object.keys(quick.w.localStorage).map(k=>[k,quick.w.localStorage.getItem(k)]));
    assert(Object.keys(storage).some(k=>k.startsWith('gm-cards:quick-draft:1:')));
    assert(quick.requests.some(r=>r.id==='OBR_BROADCAST_SEND_MESSAGE'&&r.data.options.destination==='LOCAL'));
  }finally{quick.dom.window.close();}
  const bg=setup({native:true,page:'background',seed,storage});
  try{await wait(()=>bg.records[0].text.plainText==='Последняя строка перед кликом'&&!bg.w.localStorage.getItem('gm-cards:quick-draft:1:'+seed[0].id));
  }finally{bg.dom.window.close();}
});

test('Scene rich table renders inside paper as separate actual cells and sized text; GM-only source does not enter metadata',async()=>{
  let seed,storage;
  const h=setup({native:true});
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('## Лавка\n\n| Товар | Цена |\n| --- | --- |\n| Меч | 15 зм |');
    h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    seed=JSON.parse(JSON.stringify(h.records));storage=Object.fromEntries(Object.keys(h.w.localStorage).map(k=>[k,h.w.localStorage.getItem(k)]));
    assert.equal(seed[0].metadata['club.gm-cards/v1'].source,null);
  }finally{h.dom.window.close();}
  seed[0].position={x:1200,y:900};seed[0].scale={x:.7,y:1.3};seed[0].rotation=90;
  const bg=setup({native:true,page:'background',seed,storage});
  try{
    await wait(()=>bg.localRecords.filter(x=>x.type==='SHAPE').length===4);
    const note=bg.records[0];
    const tags=bg.localRecords.filter(x=>x.type==='TEXT');
    assert(tags.some(x=>x.text.plainText==='Лавка'&&x.text.style.fontSize>note.text.style.fontSize));
    assert(tags.some(x=>x.text.plainText==='15 зм'));assert(tags.every(x=>!x.text.plainText.includes('|')));
    const localPoint=t=>({x:(t.position.y-note.position.y)/note.scale.x+note.grid.offset.x,
      y:-(t.position.x-note.position.x)/note.scale.y+note.grid.offset.y});
    const cells=bg.localRecords.filter(x=>x.type==='SHAPE').map(t=>({...localPoint(t),w:t.width,h:t.height}));
    // The host draws a rectangle FROM its position, not around it.
    assert(Math.abs(cells[0].x-22)<.001);
    assert(Math.abs(cells[0].x+cells[0].w-cells[1].x)<.001);
    assert(Math.abs(cells[0].y+cells[0].h-cells[2].y)<.001);
    assert(cells.every(c=>c.x+c.w<=note.image.width-22+.001&&c.y+c.h<=note.image.height-22+.001));
    for(const [i,label] of ['Товар','Цена','Меч','15 зм'].entries()){
      const text=tags.find(x=>x.text.plainText===label),point=localPoint(text),cell=cells[i];
      assert(point.x>=cell.x&&point.x<cell.x+cell.w&&point.y>=cell.y&&point.y<cell.y+cell.h,label+' is inside its own cell');
      assert.equal(text.text.width,'AUTO');assert.equal(text.text.height,'AUTO');
    }
    for(const t of tags){
      const px=(t.position.y-note.position.y)/note.scale.x+note.grid.offset.x;
      const py=-(t.position.x-note.position.x)/note.scale.y+note.grid.offset.y;
      assert(px>=21&&px<note.image.width-10,'text origin is inside the paper horizontally');
      assert(py>=20&&py<note.image.height-5,'text origin is inside the paper vertically');
    }
  }finally{bg.dom.window.close();}
});

test('Long unbroken text and wide tables retain exact host-space bounds after save and scene reload',async()=>{
  let seed,storage;
  const long='Текст'.repeat(140),header=Array.from({length:10},(_,i)=>i===0?'Товар':i===9?'Цена':'');
  const row=Array.from({length:10},(_,i)=>i===0?'Название':i===9?'0':'');
  const asRow=a=>'| '+a.join(' | ')+' |';
  const table=[asRow(header),asRow(header.map(()=> '---')),asRow(row),asRow(row.map(()=>'')),asRow(row)].join('\n');
  const h=setup({native:true});
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input(long+'\n\n'+table);h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    seed=JSON.parse(JSON.stringify(h.records));storage=Object.fromEntries(Object.keys(h.w.localStorage).map(k=>[k,h.w.localStorage.getItem(k)]));
  }finally{h.dom.window.close();}
  seed[0].position={x:900,y:900};seed[0].scale={x:.64,y:.78};
  const bg=setup({native:true,page:'background',seed,storage});
  try{
    await wait(()=>bg.localRecords.filter(x=>x.type==='SHAPE').length===40);
    const n=bg.records[0],local=t=>({x:(t.position.x-n.position.x)/n.scale.x+n.grid.offset.x,y:(t.position.y-n.position.y)/n.scale.y+n.grid.offset.y});
    const cells=bg.localRecords.filter(t=>t.type==='SHAPE').map(t=>({...local(t),w:t.width,h:t.height}));
    const tags=bg.localRecords.filter(t=>t.type==='TEXT');
    assert.equal(tags.filter(t=>local(t).y<cells[0].y).map(t=>t.text.plainText).join(''),long);
    assert(tags.every(t=>t.text.width==='AUTO'&&t.text.height==='AUTO'));
    assert(cells.every(c=>c.x>=21.99&&c.x+c.w<=n.image.width-22+.001&&c.y+c.h<=n.image.height-22+.001));
    const cols=cells.slice(0,10);
    assert(cols.every((c,i)=>!i||Math.abs(c.x-(cols[i-1].x+cols[i-1].w))<.001));
    for(const t of tags.filter(t=>local(t).y>=cells[0].y)){
      const q=local(t);
      assert(cells.some(c=>q.x>=c.x&&q.x<c.x+c.w&&q.y>=c.y&&q.y<c.y+c.h),'cell text must start in the grid');
    }
  }finally{bg.dom.window.close();}
});

test('Scene sync ignores unrelated movement and duplicate snapshots; only changed note helpers update',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('Первая карточка');h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    h.$('new').click();h.input('Вторая карточка');h.$('save').click();await wait(()=>h.records.length===2&&!h.$('save').disabled);
    seed=JSON.parse(JSON.stringify(h.records));
  }finally{h.dom.window.close();}
  const bg=setup({native:true,page:'background',seed});
  try{
    await wait(()=>bg.localRecords.length===6);
    await new Promise(r=>setTimeout(r,35));
    const localRequests=()=>bg.requests.filter(r=>r.id.startsWith('OBR_SCENE_LOCAL_')&&!r.id.endsWith('SUBSCRIBE'));
    const before=localRequests().length;
    bg.records.push({id:'other-token',type:'IMAGE',position:{x:0,y:0},metadata:{}});
    for(let i=0;i<30;i++){
      bg.records[2].position.x=i*5;
      bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    }
    await new Promise(r=>setTimeout(r,80));
    assert.equal(localRequests().length,before,'other token updates should not even read local scene');
    const ids=bg.localRecords.map(r=>r.id).sort();
    const card=bg.records[0],paper=bg.localRecords.find(r=>r.attachedTo===card.id&&r.type==='IMAGE'&&r.metadata['club.gm-cards/display'].kind==='paper');
    card.position={x:card.position.x+100,y:card.position.y+30};
    bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await wait(()=>paper.position.x===card.position.x);
    assert.deepEqual(bg.localRecords.map(r=>r.id).sort(),ids,'movement keeps helper identities');
    const updates=localRequests().filter(r=>r.id==='OBR_SCENE_LOCAL_UPDATE_ITEMS').at(-1).data.updates;
    assert(updates.every(u=>bg.localRecords.find(r=>r.id===u.id).attachedTo===card.id));
    await new Promise(r=>setTimeout(r,35));
    const after=localRequests().length;
    bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await new Promise(r=>setTimeout(r,35));
    assert.equal(localRequests().length,after);
  }finally{bg.dom.window.close();}
});

test('Selected note preserves editor DOM when the scene updates without changing its text',async()=>{
  const h=setup({native:true});
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('Сохранить позицию курсора');h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    h.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:h.records});
    await new Promise(r=>setTimeout(r,40));
    const paragraph=h.$('body').querySelector('p');
    h.records[0].position.x+=100;
    for(let i=0;i<20;i++)h.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:h.records});
    await new Promise(r=>setTimeout(r,40));
    assert.equal(h.$('body').querySelector('p'),paragraph);
    h.records[0].visible=true;
    h.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:h.records});
    await wait(()=>h.$('visible').checked);
    assert.equal(h.$('body').querySelector('p'),paragraph,'changing access must not reset content');
  }finally{h.dom.window.close();}
});

test('Quick editor retains the final rapid edit without resizing the popup',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);seed=h.records;
  }finally{h.dom.window.close();}
  const q=setup({native:true,page:'quick',seed,cardId:seed[0].id});
  try{
    await wait(()=>!q.$('quickText').disabled);
    for(let i=1;i<=18;i++){
      q.$('quickText').value='Текст '.repeat(i*3);
      q.$('quickText').dispatchEvent(new q.w.Event('input',{bubbles:true}));
    }
    q.$('quickText').value='## Финал\n\n| Товар | Цена |\n| --- | --- |\n| Меч | 15 |';
    q.$('quickText').dispatchEvent(new q.w.Event('input',{bubbles:true}));
    await wait(()=>q.records[0].text.plainText.includes('Финал'));
    assert(q.records[0].text.plainText.includes('Меч'));
    assert(q.requests.filter(r=>r.id==='OBR_SCENE_ITEMS_UPDATE_ITEMS').length<=2);
    assert.equal(q.requests.filter(r=>r.id==='OBR_POPOVER_SET_WIDTH').length,0);
    assert.equal(q.requests.filter(r=>r.id==='OBR_POPOVER_SET_HEIGHT').length,0);
    q.$('quickText').dispatchEvent(new q.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    await wait(()=>q.requests.some(r=>r.id==='OBR_POPOVER_CLOSE'));
  }finally{q.dom.window.close();}
});

test('Modern demo palette creates a new card at the chosen location, never recolors existing notes; contextual actions edit the selected card',async()=>{
  const h=setup({modern:true});
  try{
    assert(h.$('editor').hidden&&!h.$('demoPalette').hidden);
    const choose=kind=>h.doc.querySelector('#demoPaletteColors [data-color="'+kind+'"]').click();
    const place=(x,y)=>h.$('board').dispatchEvent(new h.w.MouseEvent('pointerdown',{button:0,clientX:x,clientY:y,bubbles:true,cancelable:true}));
    choose('red');assert.equal(h.doc.querySelectorAll('.board-card').length,0);
    place(500,250);
    await wait(()=>h.doc.querySelector('.inline-editor'));
    const first=h.doc.querySelector('.inline-editor');first.value='## Бой\n\n**Урон:** 4';first.dispatchEvent(new h.w.Event('input',{bubbles:true}));
    first.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(h.doc.querySelectorAll('.board-card').length,1);
    const old=JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0];
    choose('purple');assert.equal(JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'))[0].color,'red');
    place(650,360);await wait(()=>h.doc.querySelectorAll('.board-card').length===2&&h.doc.querySelector('.inline-editor'));
    const current=h.doc.querySelector('.board-card.is-editing');
    current.querySelector('.card-action-color[aria-label="Детали"]').click();
    current.querySelector('.card-action-eye').click();
    const editor=current.querySelector('.inline-editor');editor.value='| Товар | Цена |\n| --- | --- |\n| Меч | 15 |';editor.dispatchEvent(new h.w.Event('input',{bubbles:true}));
    editor.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert(current.querySelector('.card-content table'));
    const notes=JSON.parse(h.w.localStorage.getItem('gm-cards:demo:1'));
    assert.equal(notes[0].id,old.id);assert.equal(notes[0].color,'red');assert.equal(notes[1].color,'yellow');assert.equal(notes[1].visible,true);
    current.querySelector('.card-action-edit').click();assert(current.querySelector('.inline-editor'));
  }finally{h.dom.window.close();}
});

test('Production palette sends a local new placement intent rather than updating selection',async()=>{
  const p=setup({native:true,page:'palette',modern:true});
  try{
    await wait(()=>!p.$('paletteSection').hidden);
    p.doc.querySelector('[data-color="orange"]').click();
    await wait(()=>p.requests.some(r=>r.id==='OBR_BROADCAST_SEND_MESSAGE'&&r.data.channel==='club.gm-cards/ui'));
    const event=p.requests.find(r=>r.id==='OBR_BROADCAST_SEND_MESSAGE'&&r.data.channel==='club.gm-cards/ui').data;
    assert.equal(event.data.kind,'place');assert.equal(event.data.color,'orange');assert.equal(event.options.destination,'LOCAL');
    assert(!p.requests.some(r=>r.id==='OBR_SCENE_ITEMS_UPDATE_ITEMS'));
  }finally{p.dom.window.close();}
});

test('Placement mode is transient, creates at world click, restores original Move and opens card editor',async()=>{
  const b=setup({native:true,page:'background'});
  try{
    await wait(()=>b.requests.some(r=>r.id==='OBR_BROADCAST_SUBSCRIBE'&&r.data.channel==='club.gm-cards/ui'));
    assert.equal(b.tools.size,0);assert.equal(b.modes.size,0);
    const channel='OBR_BROADCAST_MESSAGE_club.gm-cards/ui';
    b.reply(channel,{data:{kind:'place',nonce:'placement-1',color:'purple'}});
    await wait(()=>b.requests.some(r=>r.id==='OBR_TOOL_MODE_ACTIVATE'&&r.data.modeId==='club.gm-cards/tool/place'));
    assert.equal(b.records.length,0);assert.equal(b.tools.size,1);assert.deepEqual([...b.modes],['club.gm-cards/tool/place']);
    b.reply('OBR_TOOL_MODE_EVENT_TOOL_CLICK',{id:'club.gm-cards/tool/place',context:{activeTool:'club.gm-cards/tool',activeMode:'club.gm-cards/tool/place',metadata:{}},event:{pointerPosition:{x:327,y:518}}});
    await wait(()=>b.records.length===1&&b.requests.some(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('quick.html')));
    const item=b.records[0];assert.equal(item.position.x,327);assert.equal(item.position.y,518);assert.equal(item.metadata['club.gm-cards/v1'].color,'purple');assert.equal(item.visible,false);
    assert.equal(b.activeTool,'rodeo.owlbear.tools/move');
    assert.equal(b.activeMode,'rodeo.owlbear.tools/move/default');
    assert.equal(b.tools.size,0);assert.equal(b.modes.size,0);
    assert.equal(b.records.length,1);
    await wait(()=>b.requests.some(r=>r.id==='OBR_BROADCAST_SEND_MESSAGE'&&r.data.data?.kind==='placement-done'));
    await new Promise(r=>setTimeout(r,30));
    b.reply(channel,{data:{kind:'place',nonce:'placement-2',color:'red'}});
    await wait(()=>b.requests.filter(r=>r.id==='OBR_TOOL_MODE_ACTIVATE'&&r.data.modeId==='club.gm-cards/tool/place').length===2);
    b.reply('OBR_TOOL_MODE_EVENT_KEY_DOWN',{id:'club.gm-cards/tool/place',context:{activeTool:'club.gm-cards/tool',activeMode:'club.gm-cards/tool/place',metadata:{}},event:{key:'Escape',code:'Escape'}});
    await wait(()=>b.activeTool==='rodeo.owlbear.tools/move'&&b.tools.size===0&&b.modes.size===0);
    assert.equal(b.records.length,1);
    // Leaving the temporary mode manually must clean it up without creating a note.
    b.reply(channel,{data:{kind:'place',nonce:'placement-3',color:'yellow'}});
    await wait(()=>b.requests.filter(r=>r.id==='OBR_TOOL_MODE_ACTIVATE'&&r.data.modeId==='club.gm-cards/tool/place').length===3);
    b.reply('OBR_TOOL_MODE_EVENT_DEACTIVATE',{id:'club.gm-cards/tool/place',context:{activeTool:'rodeo.owlbear.tools/move',metadata:{}}});
    await wait(()=>b.tools.size===0&&b.modes.size===0);
    assert.equal(b.records.length,1);
  }finally{b.dom.window.close();}
});

test('Native Move selection opens contextual actions; color and eye update targeted card, editing opens quick window',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('Первая');h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    h.$('new').click();h.input('Вторая');h.$('save').click();await wait(()=>h.records.length===2&&!h.$('save').disabled);seed=h.records;
  }finally{h.dom.window.close();}
  const bg=setup({native:true,page:'background',seed});
  try{
    await wait(()=>bg.localRecords.length>=6);
    bg.reply('OBR_PLAYER_EVENT_CHANGE',{player:{role:'GM',selection:[seed[0].id]}});
    await wait(()=>bg.requests.some(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('card-actions.html')));
    assert(!bg.requests.some(r=>r.id==='OBR_TOOL_ACTIVATE'),'selection must not change tools');
    const pop=bg.requests.find(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('card-actions.html'));
    assert(pop.data.url.includes(seed[0].id));
    bg.reply('OBR_PLAYER_EVENT_CHANGE',{player:{role:'GM',selection:[]}});
    await wait(()=>!bg.popovers.has('club.gm-cards/card-actions'));
  }finally{bg.dom.window.close();}
  const a=setup({native:true,page:'card-actions',seed,cardId:seed[0].id});
  try{
    await wait(()=>!a.doc.querySelector('.card-action-edit').disabled);
    a.doc.querySelector('.card-action-color[aria-label="Товары"]').click();await wait(()=>a.records[0].metadata['club.gm-cards/v1'].color==='purple'&&!a.doc.querySelector('.card-action-eye').disabled);
    assert.equal(a.records[1].metadata['club.gm-cards/v1'].color,'red');
    a.doc.querySelector('.card-action-eye').click();await wait(()=>a.records[0].visible&&!a.doc.querySelector('.card-action-edit').disabled);
    assert.equal(a.records[1].visible,false);
    a.doc.querySelector('.card-action-edit').click();await wait(()=>a.requests.some(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('quick.html')));
    assert(!a.requests.some(r=>r.id==='OBR_TOOL_ACTIVATE'));
  }finally{a.dom.window.close();}
});

test('Overlapping cards share their anchor layer and disjoint depth groups, including equal anchor depth',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.input('Нижняя\n\n| Товар | Цена |\n| --- | --- |\n| Меч | 15 |');h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);
    h.$('new').click();h.input('Верхняя');h.$('save').click();await wait(()=>h.records.length===2&&!h.$('save').disabled);seed=JSON.parse(JSON.stringify(h.records));
  }finally{h.dom.window.close();}
  seed[0].position={x:250,y:200};seed[1].position={x:250,y:200};
  seed[0].zIndex=100;seed[1].zIndex=101;
  const bg=setup({native:true,page:'background',seed});
  try{
    await wait(()=>bg.localRecords.length>=10);
    const parts=id=>bg.localRecords.filter(r=>r.attachedTo===id);
    assert(bg.localRecords.every(r=>r.layer==='NOTE'));
    const upper=parts(seed[1].id),lower=parts(seed[0].id);
    assert(Math.max(...lower.map(r=>r.zIndex))<Math.min(...upper.map(r=>r.zIndex)));
    assert(lower.some(r=>r.type==='SHAPE')&&lower.some(r=>r.type==='TEXT'));
    bg.records[0].zIndex=101;
    bg.reply('OBR_SCENE_ITEMS_EVENT_CHANGE',{items:bg.records});
    await wait(()=>Math.min(...parts(seed[0].id).map(r=>r.zIndex))>101);
    const sorted=[...seed].sort((a,b)=>a.id.localeCompare(b.id));
    assert(Math.max(...parts(sorted[0].id).map(r=>r.zIndex))<Math.min(...parts(sorted[1].id).map(r=>r.zIndex)));
  }finally{bg.dom.window.close();}
});

test('Quick editor changes type without losing typed content or formatting',async()=>{
  const h=setup({native:true});let seed;
  try{await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);h.$('save').click();await wait(()=>h.records.length===1&&!h.$('save').disabled);seed=h.records;}
  finally{h.dom.window.close();}
  const q=setup({native:true,page:'quick',seed,cardId:seed[0].id});
  try{
    await wait(()=>!q.$('quickText').disabled);
    q.$('quickText').value='**Заметка**';q.$('quickText').dispatchEvent(new q.w.Event('input',{bubbles:true}));
    q.$('quickColor').value='purple';q.$('quickColor').dispatchEvent(new q.w.Event('change'));
    await wait(()=>q.records[0].metadata['club.gm-cards/v1'].color==='purple'&&q.records[0].text.plainText==='Заметка');
    assert(q.records[0].text.richText[0].children[0].bold);
  }finally{q.dom.window.close();}
});


test('Editor dimensions depend only on viewport, not card scale, position or size',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.$('save').click();await wait(()=>h.records.length===1);seed=h.records;
  }finally{h.dom.window.close();}
  const open=async(viewport,card)=>{
    const bg=setup({native:true,page:'background',seed:[card],viewport});
    try{
      await wait(()=>bg.requests.some(r=>r.id==='OBR_SCENE_ITEMS_SUBSCRIBE'));
      bg.reply('OBR_CONTEXT_MENU_EVENT_CLICK',{id:'club.gm-cards/quick-menu',context:{items:bg.records,selectionBounds:{center:card.position}}});
      await wait(()=>bg.requests.some(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('quick.html')));
      const {width,height,anchorPosition}=bg.requests.find(r=>r.id==='OBR_POPOVER_OPEN'&&r.data.url.includes('quick.html')).data;
      return JSON.parse(JSON.stringify({width,height,...anchorPosition}));
    }finally{bg.dom.window.close();}
  };
  const normal=await open({width:1280,height:800},seed[0]);
  const zoomed=JSON.parse(JSON.stringify(seed[0]));zoomed.scale={x:4,y:4};zoomed.position={x:30,y:2000};zoomed.image.width=1120;zoomed.image.height=1940;
  assert.deepEqual(await open({width:1280,height:800},zoomed),normal);
  assert.deepEqual(normal,{width:740,height:560,left:270,top:120});
  const small=await open({width:330,height:420},seed[0]);
  assert(small.width<330&&small.height<420&&small.left>0&&small.top>0);
});

test('Standalone spacious editor uses local demo data and does not write to Owlbear',async()=>{
  const d=setup({page:'quick',editorDemo:true});
  try{
    assert(d.doc.body.classList.contains('quick-demo'));assert(d.$('quickText').querySelector('table'));assert(!d.$('done').disabled);
    d.$('quickText').value='**Заметка для проверки**';d.$('quickText').dispatchEvent(new d.w.Event('input',{bubbles:true}));
    d.$('done').click();await wait(()=>d.$('quickStatus').textContent.includes('Сохранено'));
    const saved=JSON.parse(d.w.localStorage.getItem('gm-cards:editor-demo:1'));
    assert(saved.md.includes('Заметка для проверки'));assert(!d.requests.some(r=>r.id.startsWith('OBR_SCENE')));
    d.$('quickColor').value='yellow';d.$('quickColor').dispatchEvent(new d.w.Event('change'));
    await wait(()=>JSON.parse(d.w.localStorage.getItem('gm-cards:editor-demo:1')).color==='yellow');
  }finally{d.dom.window.close();}
});

test('Empty new card opened by a cached legacy background repairs the 348x150 editor once and saves text',async()=>{
  const h=setup({native:true});let seed;
  try{
    await wait(()=>h.$('statusLine').textContent.includes('Подключено')&&!h.$('save').disabled);
    h.$('save').click();await wait(()=>h.records.length===1);seed=h.records;
  }finally{h.dom.window.close();}
  const q=setup({native:true,page:'quick',seed,cardId:seed[0].id,editorSize:{width:348,height:150},legacyEditor:true});
  try{
    await wait(()=>!q.$('quickText').disabled);
    const pop=q.popovers.get('club.gm-cards/quick-edit');
    assert.equal(pop.width,740);assert.equal(pop.height,560);
    assert.equal(q.w.innerWidth,740);assert.equal(q.w.innerHeight,560);
    const sizes=()=>q.requests.filter(r=>['OBR_POPOVER_SET_WIDTH','OBR_POPOVER_SET_HEIGHT'].includes(r.id)).length;
    assert.equal(sizes(),2);
    q.$('quickText').value='**Новая заметка**\n\n'+Array.from({length:15},(_,i)=>'- Строка '+i).join('\n');
    q.$('quickText').dispatchEvent(new q.w.Event('input',{bubbles:true}));
    await wait(()=>q.records[0].text.plainText.includes('Новая заметка'));
    assert.equal(sizes(),2,'typing may not resize the editor');
    assert(q.records[0].image.height>seed[0].image.height);
    q.$('done').click();await wait(()=>q.requests.some(r=>r.id==='OBR_POPOVER_CLOSE'));
  }finally{q.dom.window.close();}
});
