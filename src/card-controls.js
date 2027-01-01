import {PALETTES} from './model.js';
import {paintEye} from './visibility.js';
const ns='http://www.w3.org/2000/svg';
function icon(d){const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.9');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);return svg;}
export function cardControls({onEdit,onEye,onColor,onDelete}){
  const root=document.createElement('div');root.className='card-actions-bar';root.setAttribute('role','toolbar');root.setAttribute('aria-label','Действия карточки');
  const edit=document.createElement('button');edit.type='button';edit.className='card-action-edit';edit.title='Редактировать текст';edit.append(icon('m13.5 6.5 4 4 M4 20l4.5-1 12-12-4-4-12 12L4 20Z'));const label=document.createElement('span');label.textContent='Текст';edit.append(label);edit.addEventListener('click',onEdit);root.append(edit);
  const colors=document.createElement('div');colors.className='card-action-colors';colors.setAttribute('role','group');colors.setAttribute('aria-label','Цвет карточки');
  const buttons=new Map();
  for(const [id,p] of Object.entries(PALETTES)){
    const button=document.createElement('button');button.type='button';button.className='card-action-color';button.style.setProperty('--paper',p.paper);button.title=p.label;button.setAttribute('aria-label',p.label);button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>onColor(id));buttons.set(id,button);colors.append(button);
  }
  root.append(colors);
  const eye=document.createElement('button');eye.type='button';eye.className='card-action-eye';eye.addEventListener('click',onEye);root.append(eye);
  if(onDelete){const del=document.createElement('button');del.type='button';del.className='card-action-delete';del.title='Удалить карточку';del.setAttribute('aria-label',del.title);del.append(icon('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5'));del.addEventListener('click',onDelete);root.append(del);}
  return {root,paint(color,visible){for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(id===color));paintEye(eye,visible);},disable(value){for(const b of root.querySelectorAll('button'))b.disabled=!!value;}};
}
export function fillPalette(target,onClick,{drag=false}={}){
  for(const [color,p] of Object.entries(PALETTES)){
    const b=document.createElement('button');b.type='button';b.className='palette-card';b.dataset.color=color;b.setAttribute('aria-label','Новая карточка: '+p.label);
    b.style.setProperty('--paper',p.paper);b.style.setProperty('--ink',p.ink);b.style.setProperty('--card-accent',p.accent);
    const tile=document.createElement('span');tile.className='palette-symbol';tile.textContent=p.symbol;tile.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.className='palette-label';label.textContent=p.label;
    const plus=document.createElement('span');plus.className='palette-plus';plus.textContent='+';plus.setAttribute('aria-hidden','true');
    b.append(tile,label,plus);b.addEventListener('click',()=>onClick(color));
    if(drag){b.draggable=true;b.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-gm-card',color);e.dataTransfer.effectAllowed='copy';});}
    target.append(b);
  }
}
