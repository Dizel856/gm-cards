export function cardWorldPoint(item,x,y,dpi){
  const f=dpi/(item.grid?.dpi||160),r=(item.rotation||0)*Math.PI/180;
  const o=item.grid?.offset??{x:item.image.width/2,y:item.image.height/2};
  const a=(x-o.x)*f*item.scale.x,b=(y-o.y)*f*item.scale.y;
  return {x:item.position.x+Math.cos(r)*a-Math.sin(r)*b,y:item.position.y+Math.sin(r)*a+Math.cos(r)*b};
}
export function resizeFromCorner(item,width,height,dpi){
  // The top-left corner stays fixed when the text reflows.
  return cardWorldPoint(item,width/2,height/2,dpi);
}
export async function screenRect(item,dpi,transform){
  const points=await Promise.all([[0,0],[item.image.width,0],[0,item.image.height],[item.image.width,item.image.height]].map(([x,y])=>transform(cardWorldPoint(item,x,y,dpi))));
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return {left:Math.min(...xs),top:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
}
