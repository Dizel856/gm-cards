const paths={
  bold:'<path d="M7 12h7a4 4 0 0 1 0 8H7V4h6a4 4 0 0 1 0 8H7"/>',
  italic:'<path d="M19 4h-9M14 20H5M15 4 9 20"/>',
  underline:'<path d="M6 4v8a6 6 0 0 0 12 0V4M4 21h16"/>',
  smaller:'<path d="m3 18 6-14 6 14M5.5 12h7M17 12h5"/>',
  larger:'<path d="m3 18 6-14 6 14M5.5 12h7M17 12h5M19.5 9.5v5"/>',
  h1:'<path d="M3 5v14M13 5v14M3 12h10M17 10l3-2v12M17 20h6"/>',
  h2:'<path d="M3 5v14M12 5v14M3 12h9M16 11a3 3 0 0 1 6 0c0 2-6 5-6 8h6"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="2.2"/><path d="M3 10h18M3 15h18M12 4v16"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
};
export function toolbarIcon(key){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [name,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(name,value);
  svg.classList.add('toolbar-icon');svg.innerHTML=paths[key]??'';return svg;
}
