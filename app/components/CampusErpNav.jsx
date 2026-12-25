'use client';
import {useEffect,useRef} from 'react';
import CampusPushControl from './CampusPushControl';
import './CampusErpNav.css';

/* Navigation mobile de l'ERP : barre fixe en bas + menu complet avec déconnexion. */
export default function CampusErpNav({tab,menus,main,onGo,open,onOpenChange,Icon,roleLabel,email,onLogout}){
 const panel=useRef(null);
 useEffect(()=>{
  if(!open)return;
  const overflow=document.body.style.overflow,before=document.activeElement;
  document.body.style.overflow='hidden';panel.current?.focus({preventScroll:true});
  const escape=e=>{if(e.key==='Escape')onOpenChange(false)};
  document.addEventListener('keydown',escape);
  return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',escape);before?.focus?.({preventScroll:true})};
 },[open]); // eslint-disable-line react-hooks/exhaustive-deps
 const go=id=>{onOpenChange(false);onGo(id)};
 return <>
  <nav className="erp-bottom-nav" aria-label="Navigation principale">
   {main.map(m=><button key={m.id} type="button" className={!open&&tab===m.id?'active':''} aria-current={tab===m.id?'page':undefined} onClick={()=>go(m.id)}><span><Icon name={m.icon} size={22}/>{m.count>0&&<b aria-label={m.count+' à traiter'}>{m.count>99?'99+':m.count}</b>}</span>{m.name}</button>)}
   <button type="button" className={open||!main.some(m=>m.id===tab)?'active':''} aria-expanded={open} aria-haspopup="dialog" onClick={()=>onOpenChange(!open)}><span><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></span>Menu</button>
  </nav>
  {open&&<div className="erp-menu-backdrop" onClick={e=>{if(e.target===e.currentTarget)onOpenChange(false)}}>
   <section ref={panel} tabIndex={-1} className="erp-menu-sheet" role="dialog" aria-modal="true" aria-label="Menu ERP">
    <div className="erp-menu-head"><div><strong>{roleLabel}</strong><small>{email}</small></div><button type="button" aria-label="Fermer le menu" onClick={()=>onOpenChange(false)}>×</button></div>
    <div className="erp-menu-list">{menus.map(m=><button key={m.id} type="button" className={tab===m.id?'active':''} onClick={()=>go(m.id)}><Icon name={m.icon} size={21}/><span>{m.name}</span></button>)}</div>
    <div className="erp-menu-foot"><CampusPushControl compact/><button type="button" className="erp-menu-logout" onClick={onLogout}><Icon name="logout" size={19}/>Déconnexion</button></div>
   </section>
  </div>}
 </>;
}
