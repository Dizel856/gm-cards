import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {markdownToRich,richToMarkdown,richToPlain} from '../src/markdown.js';
import {WIDTH,WIDTHS,HEIGHTS,PALETTES,estimateHeight,chooseHeight,layoutFor,configFor,KEY} from '../src/model.js';
test('ChatGPT Markdown: headings, strong/emphasis, lists, line breaks, no literal markup',()=>{
  const rich=markdownToRich('# Герой\n\n**Раны:** 4\n*Шок:* 3\n\n- Нож\n- Фонарь\n\n1. Первый\n2. Второй\n\n---\n\n~~Старое~~');
  const plain=richToPlain(rich);
  assert.equal(rich[0].type,'heading-one');
  assert(rich.some(n=>n.children.some(c=>c.bold)));
  assert(rich.some(n=>n.children.some(c=>c.italic)));
  assert(rich.some(n=>n.type==='bulleted-list'));
  assert(rich.some(n=>n.type==='numbered-list'));
  assert(!plain.includes('**'));assert(!plain.includes('~~'));
  assert.match(plain,/Раны: 4\nШок: 3/);
  assert.match(plain,/• Фонарь/);
  assert.match(plain,/2\. Второй/);
  assert.match(plain,/Старое/);
  assert.equal(richToPlain(markdownToRich(richToMarkdown(rich))),plain);
});
test('Cyrillic, HTML entities and nested marks',()=>{
  const rich=markdownToRich('***Скрытый текст*** &amp; 5\n\n> цитата\n\n- **Первый**\n  - второй');
  assert(rich[0].children.some(c=>c.bold&&c.italic));
  assert(richToPlain(rich).includes('Скрытый текст & 5'));
  assert(richToPlain(rich).includes('второй'));
});
test('Card grows for long text without shrinking font and rejects oversize',()=>{
  const measure=(str,font)=>[...str].length*font*.58;
  const small=chooseHeight(estimateHeight(markdownToRich('**Раны:** 4'),22,measure));
  const large=chooseHeight(estimateHeight(markdownToRich('Описание локации. '.repeat(45)),22,measure));
  assert(small<large);
  assert.equal(chooseHeight(estimateHeight(markdownToRich('Длинный текст '.repeat(5000)),22,measure)),null);
});
test('Every generated background has exact pixel dimensions and every palette resolves',()=>{
  for(const color of Object.keys(PALETTES))for(const w of WIDTHS)for(const h of HEIGHTS){
    const path='dist/cards/'+color+'-'+w+'x'+h+'.png';
    assert(existsSync(path),path);
    const png=readFileSync(path);
    assert.equal(png.readUInt32BE(16),w,path);
    assert.equal(png.readUInt32BE(20),h,path);
    const c=configFor(color,22,markdownToRich('**A**'),h,'A','https://test.github.io/gm-cards/',w);
    assert.equal(c.image.url,'https://test.github.io/gm-cards/cards/'+color+'-'+w+'x'+h+'.png');
    assert.equal(c.text.style.fontSize,22);
    assert.equal(c.metadata[KEY].color,color);
  }
});
test('Manifest uses absolute HTTPS URLs for the deployed GitHub Pages subdirectory',()=>{
  const m=JSON.parse(readFileSync('dist/manifest.json','utf8'));
  assert.equal(m.manifest_version,1);
  const base='https://dizel856.github.io/gm-cards/';
  const resources=[[m.icon,'icon.svg'],[m.action.icon,'action-icon.svg'],[m.action.popover,'palette.html'],[m.background_url,'background.html']];
  for(const [url,path] of resources){
    assert.equal(url,base+path+'?v='+m.version);
    assert(existsSync('dist/'+path),path);
  }
});

test('Auto layout widens longer notes; short notes use compact height and fixed font',()=>{
  const measure=(str,font)=>[...str].length*font*.53;
  const one=layoutFor(markdownToRich('**Привет**'),22,measure);
  const long=layoutFor(markdownToRich(('## Заголовок\n\nТекст заметки. '.repeat(28))),22,measure);
  assert.equal(one.width,560);assert(one.height<=120);assert(long.width>one.width);
  const narrow=layoutFor(markdownToRich('Слово '.repeat(100)),22,measure,560);
  const wide=layoutFor(markdownToRich('Слово '.repeat(100)),22,measure,1120);
  assert(wide.actual<narrow.actual);assert(wide.height<narrow.height);
});
test('Tables retain cells, alignment and local fragment sizes; native fallback uses only native blocks',async()=>{
  const {toNativeRich}=await import('../src/markdown.js');
  const rich=markdownToRich('| Товар | Цена |\n| --- | ---: |\n| **<big>Меч</big>** | <small>10</small> |');
  assert.equal(rich[0].type,'table');assert.equal(rich[0].align[1],'right');
  assert.equal(rich[0].children[1].children[0].children[0].size,'large');
  assert.equal(rich[0].children[1].children[0].children[0].bold,true);
  assert.equal(rich[0].children[1].children[1].children[0].size,'small');
  const native=toNativeRich(rich);
  assert(native.every(n=>n.type==='paragraph'));assert(!JSON.stringify(native).includes('"size"'));
  assert.equal(markdownToRich(richToMarkdown(native))[0].type,'table');
});

test('Saturated palette preserves AAA text contrast across every category',()=>{
  const luminance=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  for(const [key,palette] of Object.entries(PALETTES)){
    const contrast=(luminance(palette.paper)+.05)/(luminance(palette.ink)+.05);
    assert(contrast>=7,key+' contrast: '+contrast);
  }
  assert(luminance(PALETTES.yellow.paper)-luminance(PALETTES.orange.paper)>.15);
  const blue=hex=>parseInt(hex.slice(-2),16);
  assert(blue(PALETTES.red.paper)-blue(PALETTES.orange.paper)>50);
});
