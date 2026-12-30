export function paintEye(button,visible){
  button.setAttribute('aria-label',visible?'Видно всем — скрыть от игроков':'Только GM — показать игрокам');
  button.title=button.getAttribute('aria-label');button.setAttribute('aria-pressed',String(visible));
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'+(visible?'':'<path d="M3 3l18 18" stroke-width="2.5"/>')+'</svg>';
}
