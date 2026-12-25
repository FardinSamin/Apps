import {S,$,$$,btn,icon,ico,h,field,select,notes,check,pair,dialog,confirmAction,settings,local,fmt,dtval,
  zones,task,cal,actions,bridge,commit,toast,handle,now,host} from './common.mjs';
import {MIN,uid,day,date,wall,changeEvent,occurrences,repeats,colors,removeTask,nextRound,taskBalance,duration} from './domain.mjs';
import {capture,deadline} from './capture.mjs';
import {busy,plan,laterSlot,validatePlan} from './planner.mjs';

const minutes=[[-1,'No reminder'],[0,'At start'],[5,'5 minutes before'],[10,'10 minutes before'],[15,'15 minutes before'],[30,'30 minutes before'],[60,'1 hour before'],[1440,'1 day before']];
function attachments(list) {
  return list.map((x,i)=>`<div class="row"><span class="truncate grow">${h(x.name)}</span>${icon('getFile','download','Save attachment',i)}${icon('removeFile','x','Remove attachment',i)}</div>`).join('');
}
function nextTime() {
  const d=S.view==='calendar'?S.anchor:now();
  return d.hasSame(now(),'day')?now().startOf('hour').plus({hours:1}):d.startOf('day').plus({hours:9});
}
export function eventForm(existing=null,init={}) {
  if(existing?.source)return imported(existing);
  if(existing?.original && !init.scope) {
    const d=dialog('Edit repeating event',`<div class="stack">${btn('scope','This occurrence','calendar-days','plain','one')}
    ${btn('scope','This and following','calendar-range','plain','following')}${btn('scope','Entire series','repeat','plain','series')}</div>`);
    d.querySelectorAll('[data-act=scope]').forEach(b=>b.onclick=()=>{d.close();eventForm(existing,{...init,scope:b.dataset.id});});
    return;
  }
  if(existing&&!existing.original&&existing.repeat!=='none'&&!init.scope)init.scope='series';
  const orig=init.scope==='series'?S.db.events.find(e=>e.id===existing.id):existing;
  const focus=task(init.task||orig?.task);
  const e={id:uid(),title:focus?.title||'',cal:focus?'focus':'home',status:'busy',repeat:'none',zone:settings().zone,reminder:-1,
    ...orig,...init};
  delete e.scope;
  const start=e.start?date(e.start,e.zone):nextTime();
  const end=e.end?date(e.end,e.zone):start.plus({minutes:focus?Math.max(5,taskBalance(S.db,focus,Date.now()).left):60});
  const list=[...(e.attachments||[])];
  const single=init.scope==='one';
  const body=`${field('Title','title',e.title,'text','required maxlength="240" autofocus placeholder="Add a title"')}
    ${focus?`<p class="hint">Linked to ${h(focus.title)}. Changing a block does not move the deadline.</p>`:check('All day','all',!!e.day)}
    <div class="dates">${pair(field('Starts','start',dtval(start),'datetime-local','required'),field('Ends','end',dtval(end),'datetime-local','required'))}</div>
    <div class="days">${pair(field('First day','first',e.day||start.toISODate(),'date'),field('Last day','last',e.endDay?day(e.endDay,e.zone).minus({days:1}).toISODate():start.toISODate(),'date'))}</div>
    ${pair(select('Calendar','cal',S.db.calendars.filter(c=>c.id!=='inbound').map(c=>[c.id,c.name]),e.cal),select('Reminder','reminder',minutes,e.reminder))}
    ${host.reminderHelp(existing)}
    ${!focus&&!single?pair(select('Repeat','repeat',Object.entries(repeats),e.repeat),field('Repeat through','until',e.until,'date')):''}
    ${field('Location','location',e.location,'text','maxlength="500" placeholder="Optional"')}
    <details ${e.notes||e.before||e.after||list.length?'open':''}><summary>More options</summary>
      ${select('Time zone','zone',zones(e.zone),e.zone)}
      ${select('When clocks turn back','fold',[['reject','Ask me'],['earlier','First occurrence'],['later','Second occurrence']],e.fold)}
      ${pair(field('Preparation · min','before',e.before||0,'number','min=0 max=1440'),field('Travel after · min','after',e.after||0,'number','min=0 max=1440'))}
      ${focus?'':select('Show as','status',[['busy','Busy'],['tentative','Tentative'],['free','Free'],['away','Out of office']],e.status)}
      ${notes(e.notes)}<div class="files">${attachments(list)}</div>
      <div class="row">${btn('attach','Attach file','paperclip','plain')}${focus?'':check('Save as template','template',false)}</div>
    </details>`;
  const d=dialog(existing?(init.scope==='series'?'Edit entire series':'Edit event'):focus?'Schedule work':'New event',body,'Save',async data=>{
    const zone=data.zone;
    if(data.all&&(!data.first||!data.last))throw Error('Choose both dates.');
    const a=data.all?+day(data.first,zone):wall(data.start,zone,data.fold);
    const z=data.all?+day(data.last,zone).plus({days:1}):wall(data.end,zone,data.fold);
    if(!(z>a))throw Error('Choose an end after the start.');
    const repeat=data.repeat||'none';
    if(repeat!=='none' && data.until && data.until<date(a,zone).toISODate())throw Error('Repeat end precedes the start.');
    const updated={...e,title:data.title.trim(),cal:data.cal,location:data.location,notes:data.notes,
      start:a,end:z,day:data.all?data.first:null,endDay:data.all?date(z,zone).toISODate():null,
      before:+data.before,after:+data.after,repeat,until:repeat!=='none'?data.until:'',zone,fold:data.fold,
      status:data.status||'busy',reminder:+data.reminder,attachments:list};
    if(focus) {
      const base={...S.db,events:S.db.events.filter(x=>x.id!==e.id)};
      validatePlan(base,[updated],Date.now(),+local(a).startOf('day'),+local(a).endOf('day')+1);
    } else if(updated.status!=='free') {
      const from=a-updated.before*MIN,to=z+updated.after*MIN;
      const conflict=busy(S.db,from,to).find(o=>o.id!==e.id&&o.start<to&&o.end>from);
      if(conflict&&!await confirmAction('Time conflict','Overlaps '+conflict.title+'. Save both commitments?','Save both'))return false;
    }
    await commit(existing?'Event updated':'Event added',db=>{
      if(existing)changeEvent(db,existing,updated,init.scope);
      else db.events.push(updated);
      if(data.template)db.templates.push({title:updated.title,cal:updated.cal,notes:updated.notes,
        location:updated.location,reminder:updated.reminder,length:Math.round((z-a)/MIN)});
    });
  },(existing?btn('delete','Delete','trash-2','danger'):'')+(focus&&existing&&e.start>Date.now()?btn('later','Find later','','plain',e.id):'')+(focus?btn('work','Task','list-checks','plain',focus.id):''),true);
  const typed=name=>day($('[name='+name+']',d).value,'UTC');
  let span=dtgap();
  function dtgap(){const n=+typed('end')-+typed('start');return n>0?n:null;}
  const toggle=()=>{
    const all=$('[name=all]',d)?.checked;
    $('.dates',d).hidden=!!all;$('.days',d).hidden=!all;
    $$('[name=start],[name=end]',d).forEach(x=>x.disabled=!!all);
    const r=$('[name=repeat]',d);
    if(r)$('[name=until]',d).disabled=r.value==='none';
  };
  d.onchange=ev=>{
    toggle();
    if(ev.target.name==='first'){
      const last=$('[name=last]',d);
      if(last.value<ev.target.value)last.value=ev.target.value;
    }
    if(ev.target.name==='start') {
      const t=typed('start');
      if(t.isValid&&span)$('[name=end]',d).value=dtval(t.plus({milliseconds:span}));
    }
    if(ev.target.name==='end')span=dtgap()||span;
  };toggle();
  if(existing)$('[data-act=delete]',d).onclick=async()=>{
    if(await confirmAction('Delete event?',init.scope==='series'?'Delete the entire series?':init.scope==='following'?'Delete this and following events?':'Remove this event from your calendar?','Delete')){
      await commit('Event deleted',db=>changeEvent(db,existing,null,init.scope));d.close();
    }
  };
  const files=$('.files',d);
  $('[data-act=attach]',d).onclick=async()=>{
    try {const file=await bridge('attach');if(file){list.push(file);files.innerHTML=attachments(list);window.lucide.createIcons();}}catch{handle(Error('Choose a file smaller than 2 MB.'));}
  };
  files.onclick=async ev=>{
    const b=ev.target.closest('button');if(!b)return;
    const i=+b.dataset.id;
    if(b.dataset.act==='removeFile'){list.splice(i,1);files.innerHTML=attachments(list);lucide.createIcons();}
    else if(await confirmAction('Save attachment?','The exported file will be readable outside Scheduler.','Choose location'))await bridge('saveFile',list[i]);
  };
}
function imported(e){
  const d=dialog('Imported event',`<h2>${h(e.title)}</h2><p>${h(e.day||local(e.start).toFormat('ccc, LLL d • HH:mm'))} · ${h(e.location)}</p>
    <p class="pre">${h(e.notes)}</p><p class="hint">Read-only snapshot. Edit the source calendar and import again to refresh it.</p>`,'Remove local copy',async()=>{
    if(!await confirmAction('Remove local copy?','This removes the entire local series. The original calendar stays unchanged.','Remove'))return false;
    await commit('Local copy removed',db=>changeEvent(db,e,null,'series'));
  });
}
export function taskForm(t=null,init={}) {
  const v={id:uid(),title:'',minutes:60,priority:2,project:'',chunk:25,split:true,created:Date.now(),...t,...init};
  const d=dialog(t?'Edit task':'New task',`${field('Task','title',v.title,'text','required autofocus maxlength="240" placeholder="What needs doing?"')}
    ${pair(field('Project','project',v.project,'text','maxlength="80" list="projects" placeholder="Inbox"'),
      select('Priority','priority',[[3,'High'],[2,'Normal'],[1,'Low']],v.priority))}
    <datalist id="projects">${[...new Set(S.db.tasks.map(t=>t.project))].map(p=>`<option value="${h(p)}">`).join('')}</datalist>
    ${pair(field('Estimate · minutes','minutes',v.minutes,'number','required min=5 max=6000'),field('Deadline','due',v.due?dtval(local(v.due)):'','datetime-local'))}
    ${pair(check('Allow splitting','split',v.split),field('Minimum block · min','chunk',v.chunk,'number','min=5 max=6000'))}
    ${pair(check('Flexible deadline','soft',v.soft),select('Due reminder','reminder',minutes,v.reminder??-1))}
    <details ${v.notes||v.depends||v.earliest||v.routine||v.steps?'open':''}><summary>Details & routine</summary>
    ${pair(field('Earliest start','earliest',v.earliest?dtval(local(v.earliest)):'','datetime-local'),
      select('After completion','routine',[['','Do not repeat'],['day','Repeat daily'],['week','Repeat weekly'],['month','Repeat monthly']],v.routine))}
    ${select('Prerequisite','depends',[['','None'],...S.db.tasks.filter(x=>x.id!==v.id).map(x=>[x.id,x.title])],v.depends)}
    <label>Checklist · one step per line<textarea name="steps" maxlength="2000">${h(v.steps||'')}</textarea></label>
    ${notes(v.notes)}</details>`,'Save task',async data=>{
    const when=x=>x?wall(x,settings().zone):null;
    const edited={...v,title:data.title.trim(),minutes:+data.minutes,priority:+data.priority,project:data.project.trim(),
      due:when(data.due),earliest:when(data.earliest),soft:!!data.soft,split:!!data.split,chunk:Math.min(+data.chunk||25,+data.minutes),
      routine:data.routine,notes:data.notes,depends:data.depends,reminder:+data.reminder,steps:data.steps.trim()};
    const future=S.db.events.filter(e=>e.task===v.id&&e.end>Date.now());
    if(future.length&&edited.earliest&&future.some(x=>x.start<edited.earliest))throw Error('Move existing work after the new earliest start.');
    if(future.length&&edited.depends!==v.depends&&edited.depends&&!task(edited.depends).done)throw Error('Finish the prerequisite or remove scheduled work first.');
    if(future.length&&edited.minutes<v.minutes&&edited.minutes<taskBalance(S.db,v,Date.now()).booked)throw Error('Shorten the work blocks before reducing the estimate.');
    if(future.length&&edited.due&&!edited.soft&&future.some(x=>x.end>edited.due))throw Error('Move the scheduled work before setting this deadline.');
    await commit(t?'Task updated':'Task added',db=>{
      const row=db.tasks.find(x=>x.id===v.id);
      if(row)Object.assign(row,edited);else db.tasks.push(edited);
      for(const b of db.events)if(b.task===v.id&&b.start>Date.now())b.title=edited.title;
    });
  },t?btn('delete','Delete','trash-2','danger')+btn('manual','Schedule','calendar-plus','plain',t.id):'',true);
  if(t)$('[data-act=delete]',d).onclick=async()=>{
    if(await confirmAction('Delete this task?','Linked work blocks will be removed. Logged time is retained.','Delete')){
      try{await commit('Task removed',db=>removeTask(db,t.id));d.close();}catch(err){handle(err);}
    }
  };
}
actions.later=async(id,b)=>{
  const patch=laterSlot(S.db,id,Date.now()),rev=S.db.revision;
  const next=local(patch.start).toFormat('ccc, LLL d')+' · '+fmt(local(patch.start))+' – '+fmt(local(patch.end));
  if(!await confirmAction('Move to a later slot?',next+'. This moves the saved block only. Unsaved edits in this form will be discarded.','Move block'))return;
  await commit('Work rescheduled',db=>{
    if(db.revision!==rev)throw Error('Calendar changed. Check this slot again.');
    const base={...db,events:db.events.filter(x=>x.id!==id)};
    validatePlan(base,[patch],Date.now(),+local(patch.start).startOf('day'),+local(patch.start).endOf('day')+1);
    Object.assign(db.events.find(x=>x.id===id),patch);
  });
  b.closest('dialog').close();
  S.anchor=local(patch.start);S.mini=S.anchor;S.mode='timeGridDay';actions.view('calendar');
};
actions.manual=(id,b)=>{
  const t=task(id);
  if(!t||t.done)throw Error('Choose an open task first.');
  if(!taskBalance(S.db,t,Date.now()).left)throw Error('All estimated time is allocated. Edit a block or the estimate first.');
  const slot=plan(S.db,Date.now(),28,'deadline',id).blocks[0];
  b?.closest('dialog')?.close();
  eventForm(null,slot?{task:id,start:slot.start,end:slot.end}:{task:id});
};
actions.work=(id,b)=>{b?.closest('dialog')?.close();taskForm(task(id));};
actions.task=(id,b)=>{b?.closest('dialog')?.close();taskForm(id?task(id):null);};
actions.event=(_,b)=>{b?.closest('dialog')?.close();eventForm();};
actions.done=async (id,b)=>{
  b?.closest('dialog')?.close();
  const t=task(id);
  if(S.db.timer?.task===id)throw Error('Stop the timer first.');
  if(!t.done && t.depends&&!task(t.depends)?.done)throw Error('Complete the prerequisite first.');
  const remaining=S.db.events.filter(e=>e.task===id&&e.start>Date.now());
  if(!t.done&&remaining.length&&!await confirmAction('Finish task?', 'Remove '+remaining.length+' future work blocks?','Finish'))return;
  await commit(t.done?'Task reopened':'Task completed',db=>{
    const row=db.tasks.find(x=>x.id===id);
    row.done=row.done?null:Date.now();
    if(row.done) {
      db.events=db.events.filter(e=>e.task!==id||e.start<=Date.now());
      if(row.routine&&!db.tasks.some(x=>x.previous===id)) {
        db.tasks.push({...row,id:uid(),previous:id,created:Date.now(),done:null,steps:row.steps?.replaceAll('[x] ',''),
          ...nextRound(row,now())});
      }
    }
  });
};
actions.color=(id,b)=>{
  const current=id?cal(id):{name:'',color:colors[S.db.calendars.length%colors.length],blocking:true,visible:true,id:uid()};
  dialog(id?'Edit calendar':'New calendar',`${field('Calendar name','name',current.name,'text','required autofocus maxlength="50"')}
    <div class="row swatches">${colors.map(c=>`<label><input type="radio" name="color" value="${c}" ${c===current.color?'checked':''}><span style="background:${c}"></span></label>`).join('')}</div>
    ${check('Reserve busy time even when hidden','blocking',current.blocking)}`,'Save',async f=>{
    await commit('Calendar saved',db=>{
      const updated={...current,name:f.name.trim(),color:f.color,blocking:!!f.blocking};
      if(id)Object.assign(db.calendars.find(x=>x.id===id),updated);else db.calendars.push(updated);
    });
  });
};
actions.capture=(_,b)=>{
  b?.closest('dialog')?.close();
  const d=dialog('Quick capture',`${field('Describe an event or task','phrase','','text','autofocus autocomplete="off" placeholder="Read paper Friday 2pm 45m" required')}
    <p class="hint">Try tomorrow, Friday, Jan 12, 2pm, 2-3pm, 45m or 2h. You review it before it is saved.</p>
    ${select('Capture as','kind',[['event','Event'],['task','Task']],'event')}
    ${S.db.templates.length?'<h4>Event templates</h4>'+S.db.templates.map((x,i)=>btn('template',x.title,'copy','plain',i)).join(''):''}`,'Preview',data=>{
    const read=capture(data.phrase,now()),{title,when,length,dated}=read;
    d.close();
    if(data.kind==='event')eventForm(null,{title,start:+when,end:+when+length*MIN});
    else taskForm(null,{title,due:dated?+deadline(read,settings().to,now()):null,minutes:length});
    $$('dialog[open]').at(-1).dataset.touched='true';
  });
};
actions.template=(id,b)=>{
  const t=S.db.templates[id];b.closest('dialog').close();
  eventForm(null,{...t,start:+nextTime(),end:+nextTime()+t.length*MIN});
};
