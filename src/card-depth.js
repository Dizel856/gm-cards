// Owlbear orders depth *within* a layer. Every visible part of a card must
// occupy the same layer and a small, disjoint depth interval after its anchor.
export function cardDepths(cards){
  const result=new Map(),layers=new Map();
  for(const card of cards){const layer=card.layer;const list=layers.get(layer)??[];list.push(card);layers.set(layer,list);}
  for(const list of layers.values()){
    list.sort((a,b)=>(a.zIndex-b.zIndex)||a.id.localeCompare(b.id));
    for(let i=0;i<list.length;){
      let end=i+1;while(end<list.length&&list[end].zIndex===list[i].zIndex)end++;
      const base=list[i].zIndex,count=end-i;
      const gap=end<list.length?list[end].zIndex-base:Infinity;
      const step=Math.min(.01,gap/(count*5+1));
      for(let j=i;j<end;j++)result.set(list[j].id,Array.from({length:4},(_,k)=>base+((j-i)*5+k+1)*step));
      i=end;
    }
  }
  return result;
}
