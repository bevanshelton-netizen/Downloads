const $=(selector)=>document.querySelector(selector);
const dialog=$('#search-dialog');
$('#year').textContent=String(new Date().getFullYear());
$('#search-open').addEventListener('click',()=>dialog.showModal());
$('#menu-toggle').addEventListener('click',()=>{
 const button=$('#menu-toggle'), nav=$('#mobile-nav'), open=button.getAttribute('aria-expanded')==='true';
 button.setAttribute('aria-expanded',String(!open));nav.hidden=open;
});
$('#mobile-nav').addEventListener('click',(event)=>{
 if(event.target.closest('a')){$('#menu-toggle').setAttribute('aria-expanded','false');$('#mobile-nav').hidden=true;}
});
$('#search-submit').addEventListener('click',()=>{
 const query=$('#search-input').value.trim();
 $('#search-message').textContent=query.length<2?'Enter at least two characters.':'Search is not connected yet. IZA-TV will only return titles from its approved, rights-cleared catalogue.';
});
$('#search-input').addEventListener('keydown',(event)=>{if(event.key==='Enter'){event.preventDefault();$('#search-submit').click();}});
document.querySelectorAll('a[href^="#"]').forEach((link)=>{
 link.addEventListener('click',()=>{const target=$(link.getAttribute('href'));if(target)target.setAttribute('tabindex','-1');});
});