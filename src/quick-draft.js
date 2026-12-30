import OBR from '@owlbear-rodeo/sdk';
import {localRead,localWrite,sourceFromItem,stateFor} from './ui-shared.js';
import {KEY,FONT_SIZE,isGMCard,WIDTHS} from './model.js';
import {nativeWidth,writeExisting} from './native.js';
// The draft goes to the same local client only: never broadcast a GM's text
// to other players. The hidden background frame can commit it even if the
// popover is closed by Owlbear before its debounce timer fires.
const PREFIX='gm-cards:quick-draft:1:';
export const DRAFT_CHANNEL='club.gm-cards/quick-draft';
export const draftKey=id=>PREFIX+id;
function send(data){try{OBR.broadcast.sendMessage(DRAFT_CHANNEL,data,{destination:'LOCAL'}).catch(()=>{});}catch{}}
export function storeDraft(id,md,width){
  const draft={id,md,width,nonce:crypto.randomUUID(),at:Date.now()};
  localWrite(draftKey(id),draft);
  send({kind:'draft',draft});
  return draft;
}
export function readDraft(id){return localRead(draftKey(id),null);}
export function clearDraft(draft){
  if(!draft)return;
  const persisted=readDraft(draft.id);
  if(persisted?.nonce===draft.nonce)try{localStorage.removeItem(draftKey(draft.id));}catch{}
  send({kind:'ack',id:draft.id,nonce:draft.nonce});
}
const valid=d=>d&&typeof d.id==='string'&&typeof d.md==='string'&&typeof d.nonce==='string'&&Number.isFinite(d.at)&&(d.width===null||WIDTHS.includes(d.width));
export function installDraftRecovery(){
  const pending=new Map(),timers=new Map(),acks=new Map();
  let serial=Promise.resolve();
  function clear(id){clearTimeout(timers.get(id));timers.delete(id);pending.delete(id);}
  function schedule(draft){
    if(!valid(draft)||acks.get(draft.id)===draft.nonce)return;
    const prior=pending.get(draft.id);if(prior&&prior.at>draft.at)return;
    pending.set(draft.id,draft);clearTimeout(timers.get(draft.id));
    timers.set(draft.id,setTimeout(()=>{serial=serial.catch(()=>{}).then(()=>apply(draft));},600));
  }
  async function apply(draft){
    if(pending.get(draft.id)?.nonce!==draft.nonce||acks.get(draft.id)===draft.nonce)return;
    try{
      if(await OBR.player.getRole()!=='GM'||!await OBR.scene.isReady())return;
      const [item]=await OBR.scene.items.getItems([draft.id]);if(!isGMCard(item)){clear(draft.id);return;}
      // A newer edit may have arrived while the scene item was being read.
      if(pending.get(draft.id)?.nonce!==draft.nonce||acks.get(draft.id)===draft.nonce)return;
      const persisted=readDraft(draft.id);if(persisted&&persisted.nonce!==draft.nonce){schedule(persisted);return;}
      if(sourceFromItem(item)!==draft.md||nativeWidth(item)!==draft.width){
        const state=stateFor(draft.md,item.metadata[KEY].color,item.text.style.fontSize||FONT_SIZE,draft.width);
        await writeExisting(item.id,state,draft.md);
      }
      clearDraft(draft);if(pending.get(draft.id)?.nonce===draft.nonce)clear(draft.id);
      acks.set(draft.id,draft.nonce);
    }catch(e){console.warn('GM Cards draft recovery:',e);}
  }
  function recover(items){for(const item of items.filter(isGMCard)){const draft=readDraft(item.id);if(valid(draft))schedule(draft);}}
  OBR.broadcast.onMessage(DRAFT_CHANNEL,({data})=>{
    if(data?.kind==='draft')schedule(data.draft);
    else if(data?.kind==='ack'&&typeof data.id==='string'){
      acks.set(data.id,data.nonce);if(pending.get(data.id)?.nonce===data.nonce)clear(data.id);
    }
  });
  window.addEventListener('storage',event=>{
    if(!event.key?.startsWith(PREFIX))return;
    if(event.newValue){try{schedule(JSON.parse(event.newValue));}catch{}}
    else {const id=event.key.slice(PREFIX.length);try{const old=JSON.parse(event.oldValue);if(pending.get(id)?.nonce===old?.nonce)clear(id);}catch{}}
  });
  return {recover,reset(){for(const id of pending.keys())clear(id);acks.clear();}};
}
