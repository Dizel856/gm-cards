import {markdownToRich} from './markdown.js';
export const PREFIX='GM-CARDS-RICH:1\n';
export const encodeRich=rich=>PREFIX+JSON.stringify(rich);
export function decodeRich(source){
  if(typeof source==='string'&&source.startsWith(PREFIX)){
    try{const data=JSON.parse(source.slice(PREFIX.length));if(Array.isArray(data))return data;}catch{}
  }
  return markdownToRich(source);
}
export const sizeStep=value=>value==='small'?-1:value==='large'?1:Math.max(-2,Math.min(3,Number(value)||0));
export const sizeFactor=value=>[.64,.8,1,1.25,1.56,1.95][sizeStep(value)+2];
