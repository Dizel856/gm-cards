import OBR from '@owlbear-rodeo/sdk';
import {UI_CHANNEL,requireGM} from './native.js';
import {fillPalette} from './card-controls.js';
const $=id=>document.getElementById(id);
let pending=null,timer=null;
function notice(message,error=false){const el=$('paletteNotice');el.hidden=!message;el.textContent=message;el.classList.toggle('error',error);}
function disabled(value){for(const b of $('paletteColors').querySelectorAll('button'))b.disabled=value;}
async function place(color){
  if(pending)return;
  try{await requireGM();const nonce=crypto.randomUUID();pending=nonce;disabled(true);notice('Размещаем карточку…');
    await OBR.broadcast.sendMessage(UI_CHANNEL,{kind:'place',color,nonce},{destination:'LOCAL'});
    if(pending===nonce)timer=setTimeout(()=>{if(pending===nonce){pending=null;disabled(false);notice('Фоновый модуль не ответил. Попробуй ещё раз.',true);}},4000);
  }catch(e){pending=null;disabled(false);notice(e.message||String(e),true);}
}
fillPalette($('paletteColors'),place);
function status(gm,scene){const el=$('paletteStatus');el.textContent=gm?(scene?'Подключено · Мастер':'Открой сцену'):'Только для мастера';el.dataset.state=gm&&scene?'ready':'waiting';$('paletteSection').hidden=!gm||!scene;notice(gm&&!scene?'Открой сцену, чтобы разместить карточку.':'');}
if(OBR.isAvailable)OBR.onReady(async()=>{
  try{
    let gm=await OBR.player.getRole()==='GM',scene=await OBR.scene.isReady();status(gm,scene);
    OBR.scene.onReadyChange(value=>{scene=value;status(gm,scene);});
    OBR.player.onChange(player=>{const next=player.role==='GM';if(next!==gm){gm=next;status(gm,scene);}});
    OBR.broadcast.onMessage(UI_CHANNEL,({data})=>{
      if(data?.nonce!==pending)return;clearTimeout(timer);pending=null;disabled(false);
      if(data.kind==='placement-ready')notice('Кликни на столе. Esc — отмена.');
      else if(data.kind==='placement-error')notice(data.message||'Не удалось начать размещение.',true);
      else notice('');
    });
  }catch(e){notice(e.message||String(e),true);}
});
else{location.replace(new URL('index.html',location.href).href);}
