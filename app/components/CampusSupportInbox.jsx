'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import AvatarPicker,{AvatarVisual,avatarUrl} from './CampusAvatarPicker';
import CampusSheet from './CampusSheet';
import SupportConversation from './SupportConversation';
import './CampusSupportInbox.css';

const AWAY='campus-support-away';
const FIELDS='user_id,display_name,university,phone,avatar_choice,avatar_path,avatar_updated_at';
const QUICK=[['Je vérifie','Bonjour, merci pour ton message. Je vérifie et je reviens vers toi tout de suite.'],['Demander une photo','Peux-tu m’envoyer une photo ou une capture d’écran pour que je comprenne mieux ?'],['N° de commande','Peux-tu me donner le numéro de ta commande ? Tu le trouves dans Mon compte, puis Achats.'],['C’est réglé ?','Est-ce que tout est réglé pour toi ?']].map(([label,text])=>({label,text}));
const since=value=>{
 const minutes=Math.max(0,Math.round((Date.now()-new Date(value))/60000));
 if(minutes<1)return 'à l’instant';if(minutes<60)return minutes+' min';if(minutes<1440)return Math.floor(minutes/60)+' h';
 return new Date(value).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
};
const Face=({sb,person,size='chat',label})=><AvatarVisual choice={person?.avatar_choice} photoUrl={person?.avatar_choice==='custom'?avatarUrl(sb,person.avatar_path,person.avatar_updated_at):null} size={size} label={label||person?.display_name||'Étudiant'}/>;
export const readAway=()=>{try{return localStorage.getItem(AWAY)==='1'}catch{return false}};

/* Actif dans tout l'ERP : signale que l'agent est en ligne et compte les questions en attente. */
export function SupportPresence({sb,userId,away,onCount}){
 const report=useRef(onCount);report.current=onCount;
 useEffect(()=>{
  if(!sb||!userId)return;
  const beat=()=>{if(document.visibilityState==='visible')sb.rpc('campus_support_heartbeat',{p_available:!away}).then(()=>{},()=>{})};
  beat();const timer=setInterval(beat,60000);
  document.addEventListener('visibilitychange',beat);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',beat)};
 },[sb,userId,away]);
 useEffect(()=>{
  if(!sb||!userId)return;let live=true;
  const count=()=>sb.from('campus_support_threads').select('id').gt('staff_unread',0).limit(200).then(({data,error})=>{if(live&&!error)report.current(data?.length||0)},()=>{});
  count();const timer=setInterval(count,30000);
  const channel=sb.channel('campus-support-count').on('postgres_changes',{event:'*',schema:'public',table:'campus_support_threads'},count).subscribe();
  window.addEventListener('campus:support-read',count);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('campus:support-read',count);sb.removeChannel(channel)};
 },[sb,userId]);
 return null;
}

export default function CampusSupportInbox({sb,user,roleLabel,away,onAwayChange,onOpenStudent}){
 const [threads,setThreads]=useState([]),[people,setPeople]=useState({}),[loading,setLoading]=useState(true),[missing,setMissing]=useState(false),[view,setView]=useState('open'),[query,setQuery]=useState(''),[activeId,setActiveId]=useState(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[name,setName]=useState('');
 const known=useRef(new Set());
 const me=people[user.id]||{user_id:user.id};
 const load=useCallback(async()=>{
  const {data,error}=await sb.from('campus_support_threads').select('id,student_id,agent_id,status,last_body,last_role,last_message_at,staff_unread,student_unread').not('last_message_at','is',null).order('last_message_at',{ascending:false}).limit(200);
  setLoading(false);
  if(error){setMissing(/does not exist|schema cache|42P01|PGRST205/i.test(error.message+error.code));if(!/schema cache|does not exist/i.test(error.message))setNotice('Les discussions n’ont pas pu être chargées. Nouvel essai automatique.');return}
  setMissing(false);setThreads(data||[]);
  const ids=[...new Set([user.id,...(data||[]).flatMap(t=>[t.student_id,t.agent_id])].filter(id=>id&&!known.current.has(id)))];
  if(ids.length){
   const {data:found,error:failed}=await sb.from('campus_profiles').select(FIELDS).in('user_id',ids);
   if(!failed){ids.forEach(id=>known.current.add(id));setPeople(old=>({...old,...Object.fromEntries((found||[]).map(p=>[p.user_id,p]))}))}
  }
 },[sb,user.id]);
 useEffect(()=>{
  load();const timer=setInterval(()=>{if(document.visibilityState==='visible')load()},15000);
  const channel=sb.channel('campus-support-inbox').on('postgres_changes',{event:'*',schema:'public',table:'campus_support_threads'},load).subscribe();
  window.addEventListener('campus:support-read',load);
  return()=>{clearInterval(timer);window.removeEventListener('campus:support-read',load);sb.removeChannel(channel)};
 },[load]); // eslint-disable-line react-hooks/exhaustive-deps
 // Le bouton retour du téléphone ferme la discussion avant de quitter la section.
 useEffect(()=>{const back=e=>setActiveId(e.state?.thread||null);window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back)},[]);
 useEffect(()=>{
  if(!activeId||!window.matchMedia('(max-width:900px)').matches)return;
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  return()=>{document.body.style.overflow=overflow};
 },[activeId]);
 function openThread(id){
  if(id===activeId)return;
  try{window.history[activeId?'replaceState':'pushState']({campusTab:'support',student:null,thread:id},'','/?tab=support')}catch{}
  setActiveId(id);setNotice('');
 }
 function closeThread(){if(window.history.state?.thread)window.history.back();else setActiveId(null)}
 async function change(args,message){
  setBusy(true);
  const {error}=await sb.rpc('campus_support_update',{p_thread:activeId,...args});
  setNotice(error?error.message:message);await load();setBusy(false);
 }
 async function saveName(e){
  e.preventDefault();const clean=name.trim().replace(/\s+/g,' ').slice(0,100);
  if(clean.length<2)return;
  setBusy(true);
  const {error}=await sb.from('campus_profiles').upsert({user_id:user.id,display_name:clean},{onConflict:'user_id'});
  setBusy(false);
  if(error){setNotice('Le nom n’a pas pu être enregistré : '+error.message);return}
  setPeople(old=>({...old,[user.id]:{...me,display_name:clean}}));setEditing(false);setNotice('Profil d’agent enregistré.');
 }
 const plain=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),q=plain(query.trim());
 const views={open:['À répondre',t=>t.status==='open'&&t.last_role==='student'],waiting:['Répondues',t=>t.status==='open'&&t.last_role==='staff'],resolved:['Réglées',t=>t.status==='resolved']};
 const found=useMemo(()=>threads.filter(t=>!q||plain([people[t.student_id]?.display_name,people[t.student_id]?.phone,t.last_body].join(' ')).includes(q)),[threads,people,q]);
 const shown=found.filter(views[view][1]),active=threads.find(t=>t.id===activeId)||null,student=active?people[active.student_id]:null;
 if(missing)return <div className="support-setup"><h2>Une dernière étape pour ouvrir l’assistance</h2><p>Les tables de discussion ne sont pas encore créées. Exécute le fichier <strong>campus-support-center.sql</strong> dans Supabase, rubrique SQL Editor, puis reviens ici.</p><button type="button" className="button" onClick={load}>Vérifier à nouveau</button></div>;
 return <div className={'support-inbox'+(active?' has-active':'')}>
  <section className="support-side">
   <div className="support-me"><button type="button" onClick={()=>{setName(me.display_name||'');setEditing(true)}} aria-label="Modifier mon profil d’agent"><Face sb={sb} person={me} label="Mon profil d’agent"/><i className={away?'':'on'}/></button><div><strong>{me.display_name||'Ajoute ton nom'}</strong><button type="button" onClick={()=>{setName(me.display_name||'');setEditing(true)}}>Modifier mon profil</button></div>
    <button type="button" role="switch" aria-checked={!away} className="support-switch" onClick={()=>onAwayChange(!away)}><i/>{away?'Absent':'En ligne'}</button></div>
   <div className="order-views support-views" role="tablist" aria-label="Filtrer les discussions">{Object.entries(views).map(([id,[label,test]])=><button key={id} type="button" role="tab" aria-selected={view===id} className={view===id?'active':''} onClick={()=>setView(id)}>{label}<b>{found.filter(test).length}</b></button>)}</div>
   <input type="search" className="order-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom, téléphone ou message" aria-label="Rechercher une discussion"/>
   {notice&&<p className="support-inbox-notice" role="status">{notice}</p>}
   {loading?<p className="support-empty">Chargement…</p>:!shown.length?<p className="support-empty">{q?'Aucun résultat ici.':view==='open'?'Tout le monde a reçu une réponse.':view==='waiting'?'Aucune discussion en cours.':'Aucune discussion réglée.'}</p>:
   <ul className="support-threads">{shown.map(t=>{const p=people[t.student_id];return <li key={t.id}><button type="button" className={(t.id===activeId?'active ':'')+(t.staff_unread?'unread':'')} onClick={()=>openThread(t.id)}><Face sb={sb} person={p}/><span><strong>{p?.display_name||'Étudiant'}</strong><em>{t.last_role==='staff'?'Équipe : ':''}{t.last_body}</em></span><span><small>{since(t.last_message_at)}</small>{t.staff_unread>0&&<b>{t.staff_unread}</b>}</span></button></li>})}</ul>}
  </section>
  <section className="support-thread">{!active?<p className="support-empty">Choisis une discussion pour répondre.</p>:<>
   <div className="support-thread-head"><button type="button" className="support-back" onClick={closeThread} aria-label="Retour aux discussions"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
    <button type="button" className="support-who" onClick={()=>onOpenStudent?.(active.student_id)} disabled={!onOpenStudent}><Face sb={sb} person={student}/><span><strong>{student?.display_name||'Étudiant'}</strong><small>{[student?.university,student?.phone].filter(Boolean).join(' · ')||'Profil non rempli'}</small></span></button>
    <button type="button" className="support-resolve" disabled={busy} onClick={()=>change({p_status:active.status==='resolved'?'open':'resolved'},active.status==='resolved'?'Discussion rouverte.':'Discussion réglée.')}>{active.status==='resolved'?'Rouvrir':'Réglé'}</button></div>
   {active.agent_id!==user.id&&<div className="support-owner"><span>{active.agent_id?'Suivi par '+(people[active.agent_id]?.display_name||'un autre agent'):'Personne ne suit cette discussion'}</span><button type="button" disabled={busy} onClick={()=>change({p_take:true},'Tu suis maintenant cette discussion.')}>Prendre en charge</button></div>}
   <SupportConversation key={active.id} sb={sb} threadId={active.id} asStaff quick={QUICK} autoFocus/>
  </>}</section>
  <CampusSheet open={editing} onClose={()=>setEditing(false)} title="Mon profil d’agent">
   <p className="support-profile-help">Voici le nom et la photo que les étudiants voient quand tu leur réponds.</p>
   <AvatarPicker sb={sb} user={user} profile={me} onSaved={data=>setPeople(old=>({...old,[user.id]:{...me,...data}}))}/>
   <form className="support-profile-form" onSubmit={saveName}><label htmlFor="agent-name">Nom affiché</label><input id="agent-name" value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={100} placeholder="Ex. Patrick de CAMPUS"/><button className="button" disabled={busy}>Enregistrer</button><small>{roleLabel}</small></form>
  </CampusSheet>
 </div>;
}
