import {DT,date,day,MIN,verify,initial,alarms} from './domain.mjs';
import {bridge,onSignal,host} from './host.mjs';
export {bridge,host};

export const S={db:null,view:'calendar',anchor:null,mini:null,mode:'timeGridWeek',calendar:null,
  panel:innerWidth>1170,collapsed:innerWidth<955,secure:false,queue:[],draft:null,days:7,strategy:'deadline',
  taskFilter:'open',project:'',filter:'',undo:null,focus:null,writing:false,locked:true};
export const $=(s,r=document)=>r.querySelector(s);
export const $$=(s,r=document)=>[...r.querySelectorAll(s)];
export const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const ico=(name,n=18)=>`<i data-lucide="${name}" width="${n}" height="${n}" aria-hidden="true"></i>`;
export const btn=(act,label,icon='',cls='',id='')=>`<button type="button" class="${cls}" data-act="${act}" data-id="${h(id)}">${icon?ico(icon):''}${h(label)}</button>`;
export const icon=(act,name,label,id='',cls='')=>`<button type="button" class="icon ${cls}" title="${h(label)}" aria-label="${h(label)}" data-act="${act}" data-id="${h(id)}">${ico(name)}</button>`;
export const choices=(pairs,key)=>pairs.map(([v,l])=>`<option value="${h(v)}" ${String(v)===String(key)?'selected':''}>${h(l)}</option>`).join('');
export const field=(label,name,value='',type='text',attributes='')=>`<label>${h(label)}<input type="${type}" name="${name}" value="${h(value)}" ${attributes}></label>`;
export const select=(label,name,pairs,key)=>`<label>${h(label)}<select name="${name}">${choices(pairs,key)}</select></label>`;
export const check=(label,name,value)=>`<label class="check"><input type="checkbox" name="${name}" ${value?'checked':''}>${h(label)}</label>`;
export const notes=value=>`<label>Notes<textarea name="notes" rows="3" maxlength="8000" placeholder="Add details…">${h(value)}</textarea></label>`;
export const pair=(x,y)=>`<div class="pair">${x}${y}</div>`;
export const icons=()=>lucide.createIcons({attrs:{'stroke-width':1.8}});
export const settings=()=>S.db.settings;
export const now=()=>date(Date.now(),settings().zone);
export const local=ms=>date(ms,settings().zone);
export const fmt=t=>t.toFormat(settings().clock24?'HH:mm':'h:mm a');
export const dtval=d=>d.toFormat("yyyy-MM-dd'T'HH:mm");
export const task=id=>S.db.tasks.find(t=>t.id===id);
export const cal=id=>S.db.calendars.find(c=>c.id===id);
export const zones=z=>[...new Set([z,Intl.DateTimeFormat().resolvedOptions().timeZone,'UTC',...Intl.supportedValuesOf('timeZone')])].map(v=>[v,v.replaceAll('_',' ')]);
export const actions={};
let toastTimer;
onSignal(action=>S.signal?.(action));
export function toast(message,undo=false) {
  const t=$('#toast');
  t.innerHTML=h(message)+(undo?btn('undo','Undo','','textbtn'):'');
  t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),4600);
}
export function handle(error) {
  const top=$$('dialog[open]').at(-1);
  const box=top && $('.error',top);
  const message=error?.message||String(error);
  if(box){box.textContent=message;box.hidden=false;box.scrollIntoView({block:'nearest'});}
  else toast(message);
}
export function dialog(title,body,submit,fn,extra='',wide=false) {
  const d=document.createElement('dialog');
  if(wide)d.className='wide';
  d.setAttribute('aria-label',title);
  d.innerHTML=`<form autocomplete="off"><header><h2>${h(title)}</h2>${icon('close','x','Close')}</header>
    <section>${body}<div class="error" role="alert" hidden></div></section>
    ${submit||extra?`<footer>${extra}<span class="grow"></span>${btn('close','Cancel','','plain')}${submit?`<button class="primary" type="submit">${h(submit)}</button>`:''}</footer>`:''}</form>`;
  document.body.append(d);
  d.addEventListener('close',()=>{
    d.remove();
    if(S.rang&&!S.locked&&!$('dialog[open]')){S.rang=false;actions.alerts();}
  });
  if(fn)d.addEventListener('input',e=>{if(e.target.type!=='password')d.dataset.touched='true';});
  d.oncancel=ev=>{
    if(d.dataset.working||d.dataset.touched)ev.preventDefault();
    if(d.dataset.touched&&!d.dataset.working)leave(d);
  };
  d.querySelector('form').onsubmit=async ev=>{
    ev.preventDefault();
    if(!fn||d.dataset.working)return;
    const data=Object.fromEntries(new FormData(ev.target));
    d.dataset.working='true';
    const submit=$('[type=submit]',d);
    if(submit)submit.disabled=true;
    try { if(await fn(data,d)!==false)d.close(); }catch(err){handle(err);}
    finally{delete d.dataset.working;if(submit)submit.disabled=false;}
  };
  icons();d.showModal();
  $('[autofocus]',d)?.focus();
  return d;
}
async function leave(d) {
  if(d.dataset.asking)return;
  d.dataset.asking='true';
  if(await confirmAction('Discard what you typed?','This form has not been saved.','Discard'))d.close();
  delete d.dataset.asking;
}
export function confirmAction(title,body,ok='Confirm') {
  return new Promise(resolve=>{
    const d=dialog(title,`<p>${h(body)}</p>`,ok,()=>{resolve(true);});
    d.addEventListener('close',()=>resolve(false));
  });
}
actions.close=(_,b)=>{
  const d=b.closest('dialog');
  if(d.dataset.working)return;
  if(b.classList.contains('icon')&&d.dataset.touched)return leave(d);
  d.close();
};
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');
  if(!b||b.disabled)return;
  try{await actions[b.dataset.act]?.(b.dataset.id,b,e);}catch(err){handle(err);}
});

export const dueNow=()=>S.queue.filter(x=>x.at<=Date.now()&&!S.db.dismissed?.includes(x.id+'@'+x.at));
export const bellLabel=()=>{const n=dueNow().length;return n?'Reminders, '+n+' due':'Reminders';};
export function markBell() {
  const b=$('.bell');
  if(!b||!S.db)return;
  b.classList.toggle('due',dueNow().length>0);b.title=bellLabel();b.setAttribute('aria-label',b.title);
}
export async function refreshAlarms() {
  if(!S.db)return;
  const current=Date.now();
  S.queue=alarms(S.db,current);
  const times=[...new Set(S.queue.map(a=>a.at).filter(at=>at>current))].slice(0,64);
  S.pending=times.length;markBell();
  S.native=await bridge('alarms',{times});
}
export async function commit(label,mutate,{password,undo=true}={}) {
  if(S.writing||!S.db)throw Error('Please wait for saving to finish.');
  const before=S.db, draft=structuredClone(before);
  S.writing=true;
  try {
    mutate(draft);
    draft.revision=before.revision+1;
    draft.history=[{at:Date.now(),label},...draft.history].slice(0,100);
    verify(draft);
    const json=JSON.stringify(draft);
    if(new TextEncoder().encode(json).length>24*1024*1024)throw Error('This vault is full. Remove attachments first.');
    const reply=await bridge('save',{json,password});
    if(S.locked)throw Error('Your calendar has been locked.');
    S.previous=before.revision>0&&!password;
    S.secure=reply.secure;
    S.undo=undo?before:null;
    S.db=draft;
    S.draft=null;
    S.render();
    toast(label,undo);
    try {await refreshAlarms();}catch {toast('Saved. Open Settings to check reminders.');}
  } finally {S.writing=false;}
}
actions.undo=async()=>{
  if(!S.undo)return toast('No change to undo');
  const old=S.undo;
  await commit('Change undone',db=>{const history=db.history;Object.keys(db).forEach(k=>delete db[k]);Object.assign(db,structuredClone(old),{history});},{undo:false});
};
export async function unlock(secret) {
  const data=await bridge(secret?'unlock':'start',{secret});
  S.db=verify(data.json?JSON.parse(data.json):initial(Intl.DateTimeFormat().resolvedOptions().timeZone));
  S.secure=data.secure;S.previous=data.previous;S.locked=false;S.test=data.test;
  S.anchor=now().startOf('day');S.mini=S.anchor;S.mode=host.opening(settings().view);S.view=host.openingPage();
  S.render();await refreshAlarms();
}
export function clearView() {
  S.locked=true;S.rang=false;S.pending=0;S.only='';
  S.calendar?.destroy();
  Object.assign(S,{db:null,calendar:null,queue:[],undo:null,draft:null,project:'',filter:'',focus:null,view:'calendar'});
  $$('dialog').forEach(d=>d.close());
  $('#toast').replaceChildren();$('#toast').className='';
  $('#app').replaceChildren();
}
