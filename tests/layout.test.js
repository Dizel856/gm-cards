import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cardLayout} from '../src/card-layout.js';
import {cardWorldPoint,resizeFromCorner,screenRect} from '../src/geometry.js';
import {markdownToRich} from '../src/markdown.js';
import {HEIGHTS,chooseHeight} from '../src/model.js';
const measure=(s,size,bold)=>Array.from(s).length*size*(bold?.58:.53);
test('Card layout wraps long unbroken Cyrillic words, respects cell boundaries and ends below every run',()=>{
  const r=markdownToRich('## Название\n\n| Товар | Цена |\n| --- | --- |\n| '+('Длинно'.repeat(70))+' | 25 зм |\n\n**Финал**');
  const p=cardLayout(r,560,22,measure);
  assert.equal(p.cells.length,4);
  for(const run of p.runs){
    assert(run.x>=22);
    assert(run.x+run.width<=560-22+.01);
    assert(run.y+run.size*1.38<=p.height);
  }
  assert(p.cells[2].h>p.cells[0].h);
  assert(chooseHeight(p.height+4)>=p.height);
  assert(HEIGHTS.every((x,i)=>i===0||x>HEIGHTS[i-1]));
});
test('Preserve top-left when resizing under nonuniform scale, rotation and non-default scene grid DPI',async()=>{
  const item={image:{width:560,height:120},grid:{dpi:160,offset:{x:280,y:60}},rotation:27,scale:{x:1.3,y:.7},position:{x:800,y:-250}};
  const corner=cardWorldPoint(item,0,0,200),position=resizeFromCorner(item,800,380,200);
  const next={...item,image:{width:800,height:380},grid:{...item.grid,offset:{x:400,y:190}},position};
  const nextCorner=cardWorldPoint(next,0,0,200);
  assert(Math.hypot(corner.x-nextCorner.x,corner.y-nextCorner.y)<1e-8);
  const rect=await screenRect(next,200,async p=>({x:p.x*.5+300,y:p.y*.5+200}));
  assert(rect.width>0&&rect.height>0);
});

test('Run width is measured as a whole, and very narrow cells still contain graphemes',()=>{
  // Simulate non-additive glyph spacing and ligatures unlike the old stub.
  const kerning=(s,size,bold)=>Array.from(s).length*size*.52-(s.match(/AV/g)||[]).length*size*.07;
  const rich=markdownToRich('AV'.repeat(180));
  const p=cardLayout(rich,560,22,kerning);
  assert.equal(p.runs.map(r=>r.text).join(''),'AV'.repeat(180));
  for(const run of p.runs){
    assert(Math.abs(run.width-kerning(run.text,run.size,run.bold))<.001);
    assert(run.x+run.width<=538+.001);
  }
  const r=[{type:'table',children:[{children:Array.from({length:40},()=>({children:[{text:'Ж'}]}))}]}];
  const q=cardLayout(r,560,22,kerning);
  for(let i=0;i<q.runs.length;i++){
    const c=q.cells[i],run=q.runs[i];
    assert(run.x>=c.x&&run.x+run.width<=c.x+c.w+.001);
  }
});
