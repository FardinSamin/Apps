import ICAL from './ical.js';
import {S,$,$$,h,ico,icon,field,select,check,pair,btn,dialog,confirmAction,actions,settings,local,fmt,
  cal,task,zones,commit,bridge,clearView,toast,handle,now,host} from './common.mjs';
import {verify,day,MIN,uid,occurrences} from './domain.mjs';
import {preview,importRows,exportCalendar} from './calendar-file.mjs';
import {taskRow,eventRow,views} from './calendar.mjs';

const setting=(label,detail,act,ic)=>`<button class="setting" data-act="${act}">${ico(ic,20)}<span class="grow"><strong>${h(label)}</strong><small>${h(detail)}</small></span>${ico('chevron-right',16)}</button>`;
export function preferences() {
  const p=settings();
  return `<main class="page"><div class="wrap"><div class="pageTitle"><h2>Preferences</h2><p>${host.words.where}</p></div>
    <div class="columns"><section class="sheet"><h3>Workspace</h3>
    ${setting('Appearance & time zones',p.zone+' · '+p.theme,'display','palette')}
    ${setting('Work hours & breaks',p.from+' to '+p.to,'rules','sliders-horizontal')}
    ${setting('Calendars & templates',S.db.calendars.length+' calendars','calendars','layers')}
    ${setting('Calendar sets','Save or apply a group of visible calendars','sets','layers-2')}
    ${setting('Reminders',S.pending?host.words.alarmState(S.native):'No upcoming reminders','alerts','bell')}
    ${setting('Keyboard shortcuts','Search, capture and navigate','shortcuts','keyboard')}</section>
    <section class="sheet"><h3>Privacy & data</h3>
    ${setting('Vault protection',S.secure?host.words.sealed:host.words.open,'password','shield-check')}
    ${setting('Encrypted backup',host.words.backup,'backup','archive')}
    ${setting('Restore backup','Review before replacing this vault','restore','archive-restore')}
    ${S.previous?setting('Previous saved version','Preview a local recovery snapshot','previous','history'):''}
    ${setting('Import calendar','Preview a read-only ICS file','import','calendar-plus')}
    ${setting('Export calendar','Selected local events as plaintext ICS','export','calendar-arrow-up')}
    ${setting('Activity','Last 100 local changes','history','clock-3')}
    ${host.settingRows(setting)}</section></div>
    <p class="hint">${host.words.footer}</p>
    </div></main>`;
}
actions.display=()=>{
  const s=settings();
  dialog('Appearance & time zones',select('Calendar time zone','zone',zones(s.zone),s.zone)+
    select('Opening view','view',Object.entries(views),s.view)+
    select('Second time zone','second',[['','None'],...zones(s.zone)],s.second)+
    pair(select('Theme','theme',[['system','System'],['light','Light'],['dark','Dark']],s.theme),
      select('Density','density',[['normal','Comfortable'],['compact','Compact']],s.density))+
    pair(select('Week starts','first',[[1,'Monday'],[0,'Sunday']],s.first),select('Time format','clock24',[['false','12 hours'],['true','24 hours']],s.clock24)),
    'Save',async f=>{
      await commit('Display updated',db=>Object.assign(db.settings,f,{first:+f.first,clock24:f.clock24==='true'}));
      if(f.view!==s.view)S.mode=f.view;
      S.anchor=day(S.anchor.toISODate(),f.zone);S.mini=S.anchor;S.render();
    });
};
actions.rules=()=>{
  const s=settings();
  dialog('Work hours & breaks',`<label>Working days</label><div class="weekdays">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,i)=>check(day,'wd'+(i+1),s.days.includes(i+1))).join('')}</div>
    ${pair(field('Start','from',s.from,'time','required'),field('Finish','to',s.to,'time','required'))}
    ${pair(field('Daily cap · minutes','cap',s.cap,'number','required min=1 max=1440'),field('Break · minutes','gap',s.gap,'number','required min=0 max=180'))}
    ${select('Preferred focus time','focusTime',[['morning','Morning'],['afternoon','Afternoon']],s.focusTime)}
    <p class="hint">Time outside these hours is protected from the planner. Add a busy calendar event to protect a break or personal time.</p>`,
    'Save',f=>commit('Planning rules updated',db=>Object.assign(db.settings,{from:f.from,to:f.to,cap:+f.cap,gap:+f.gap,focusTime:f.focusTime,
      days:[1,2,3,4,5,6,7].filter(n=>f['wd'+n])})));
};
actions.calendars=()=>{
  dialog('Calendars & templates',S.db.calendars.map(c=>`<div class="row"><strong class="grow">${h(c.name)}</strong>
    ${icon('editCal','pencil','Edit',c.id)}${!['home','focus','work','inbound'].includes(c.id)?icon('removeCal','trash-2','Delete calendar',c.id):''}</div>`).join('')+
    btn('editCal','Add calendar','plus','link')+
    S.db.templates.map((t,i)=>`<div class="row">${btn('template',t.title,'copy','plain grow',i)}${icon('removeTemplate','trash-2','Remove template',i)}</div>`).join(''));
};
actions.editCal=(id,b)=>{b.closest('dialog').close();actions.color(id);};
actions.removeCal=async(id,b)=>{
  if(S.db.events.some(e=>e.cal===id)||S.db.templates.some(e=>e.cal===id))throw Error('Move the events and templates first.');
  await commit('Calendar removed',db=>{db.calendars=db.calendars.filter(x=>x.id!==id);for(const set of db.sets||[])set.visible=set.visible.filter(x=>x!==id);});
  b.closest('dialog').close();actions.calendars();
};
actions.removeTemplate=async(id,b)=>{
  await commit('Template removed',db=>db.templates.splice(+id,1));b.closest('dialog').close();actions.calendars();
};
actions.shortcuts=()=>dialog('Keyboard shortcuts',
  host.words.shortcuts
   .map(([k,v])=>`<div class="row spread"><span>${v}</span><kbd>${k}</kbd></div>`).join(''));
actions.history=()=>dialog('Activity',S.db.history.map(x=>`<div class="row spread"><strong>${h(x.label)}</strong><small>${local(x.at).toFormat('LLL d, HH:mm')}</small></div>`).join('')||'<p>No recent activity.</p>');
const pass=(twice=true)=>field('Passphrase','secret','','password','autocomplete="off" minlength="12" maxlength="512" autofocus required')+
  (twice?field('Confirm passphrase','again','','password','autocomplete="off" required'):'');
function verifyPass(f){if(f.again!==f.secret)throw Error('Passphrases do not match.');}
actions.password=()=>dialog('Vault passphrase',`<p>Require a passphrase when opening Scheduler. ${host.words.passphrase} Keep a separate encrypted backup. A forgotten passphrase cannot be reset.</p>
  ${pass()}<small>Use 12 or more characters. The earlier automatic recovery copy will be cleared.</small>`,
  'Enable and lock',async f=>{
    verifyPass(f);
    await commit('Vault protected',()=>{},{password:f.secret,undo:false});
    await actions.lock();
  });
actions.lock=async()=>{
  if(!S.secure)return actions.password();
  await bridge('lock');S.signal('locked');
};
actions.backup=()=>dialog('Encrypted backup','<p>Save every calendar, task, attachment and preference. Use a unique backup passphrase of at least 12 characters. Store it separately.</p>'+pass(),
  'Choose location',async f=>{
    verifyPass(f);
    if(!await bridge('backup',{secret:f.secret,json:JSON.stringify(S.db)}))return false;
    toast('Encrypted backup saved');
  });
async function restore(json) {
  const data=verify(JSON.parse(json));
  if(!await confirmAction('Replace this calendar?',data.events.length+' event records, '+data.tasks.length+' tasks and '+data.sessions.length+
    ' time logs will replace your current data. This is not a merge. Make a backup first.','Replace'))return false;
  await commit('Backup restored',db=>{
    for(const key of Object.keys(db))delete db[key];
    Object.assign(db,data);
  });
  S.mode=settings().view;S.anchor=now();S.mini=S.anchor;S.project='';S.only='';actions.view('calendar');
}
actions.restore=()=>dialog('Restore encrypted backup','<p>Enter the backup passphrase, then choose the .sched file.</p>'+pass(false),'Preview backup',async f=>{
  const json=await bridge('restore',{secret:f.secret});
  if(!json)return false;
  return await restore(json);
});
actions.previous=async()=>restore(await bridge('previous'));
actions.import=async()=>{
  const text=await bridge('openIcs');
  if(!text)return;
  const p=preview(ICAL,text,S.db);
  dialog('Review import',`<p>${p.rows.length} changes · ${p.skipped} unchanged or unsupported</p>
    <p>Imported events are read-only. No replies will be sent. Invitations, alarms, links and remote content are not activated.</p>
    ${p.warnings.map(w=>`<p class="warning">${h(w)}</p>`).join('')}
    ${p.rows.slice(0,100).map(e=>`<div class="row spread"><strong>${h(e.title)}</strong><small>${e.remove?'Cancellation':local(e.start).toFormat('DDD')}</small></div>`).join('')}
    ${p.rows.length>100?'<p>Only the first 100 changes are listed.</p>':''}`,p.rows.length?'Import':'',
    ()=>commit('Calendar imported',db=>importRows(db,p)));
};
actions.export=()=>dialog('Export events',
  `<p class="warning">This creates a readable ICS file with titles, times, notes and locations. Imported calendars, attachments and task data are excluded.</p>
    ${select('Calendar','cal',S.db.calendars.filter(c=>c.id!=='inbound').map(c=>[c.id,c.name]),'home')}`,
  'Review export',async f=>{
    const rows=S.db.events.filter(x=>!x.source&&x.cal===f.cal&&!x.task);
    if(!rows.length)throw Error('No local events in this calendar.');
    if(!await confirmAction('Save plaintext file?',rows.length+' event records from '+cal(f.cal).name+'. Only save to a location you trust.','Choose location'))return false;
    if(!await bridge('export',{text:exportCalendar(rows,Date.now(),{sequence:S.db.revision})}))return false;
    toast('Calendar exported');
  });
actions.alerts=()=>{
  const time=Date.now();
  const due=S.queue.filter(x=>x.at<=time&&!S.db.dismissed?.includes(x.id+'@'+x.at));
  const upcoming=S.queue.filter(x=>x.at>time);
  const row=(a,i)=>`<div class="row"><div class="grow"><strong>${h(a.title)}</strong><small>${local(a.at).toFormat('ccc, LLL d')} · ${fmt(local(a.at))}</small></div>
    ${a.at<=time?icon('snooze','alarm-clock-plus','Snooze 10 minutes',i)+icon('dismiss','check','Dismiss',i):''}</div>`;
  const d=dialog('Reminders',`<p class="hint">${!upcoming.length?'No upcoming reminders.':host.words.alarmHelp(S.native,S.pending)}</p>${host.alarmExtra?.()||''}
    <h4>Due in the last day</h4>${due.map(row).join('')||'<p>Nothing due.</p>'}
    <h4>Coming up</h4>${upcoming.slice(0,64).map(row).join('')||'<p>Add a reminder when you create an event or task.</p>'}`);
  for(const b of $$('[data-act=snooze],[data-act=dismiss]',d))b.onclick=async()=>{
    const x=due[+b.dataset.id];
    await commit('Reminder updated',db=>{
      db.dismissed=[...(db.dismissed||[]),x.id+'@'+x.at].slice(-500);
      db.snoozes=(db.snoozes||[]).filter(x=>x.at>Date.now());
      if(b.dataset.act==='snooze')db.snoozes.push({...x,owner:x.owner||x.id.split('@')[0],id:uid(),at:Date.now()+10*MIN});
    });d.close();actions.alerts();
  };
};
actions.search=()=>{
  const d=dialog('Search & commands',field('Search events, tasks and notes','search','','search','autofocus placeholder="Type to search…"')+'<div id="results"></div>');
  const results=$('#results',d);
  const find=q=>{
    const match=x=>[x.title,x.notes,x.location,x.project].join(' ').toLowerCase().includes(q);
    results.innerHTML=q?S.db.events.filter(match).slice(0,40).map(e=>`<button data-act="entry" data-id="${e.id}" class="setting">${ico('calendar')}<div><strong>${h(e.title)}</strong><small>${local(e.start).toFormat('DDD')} · ${h(cal(e.cal).name)}</small></div></button>`).join('')+
      S.db.tasks.filter(match).slice(0,40).map(t=>taskRow(t,true)).join(''):
      `<div class="stack">${btn('capture','Quick capture','sparkles','plain')+btn('event','New event','calendar-plus','plain')+btn('task','New task','list-plus','plain')+
      btn('view','Plan my week','wand-sparkles','plain','planner')+btn('view','Settings','settings-2','plain','settings')}</div>`;
    if(!results.innerHTML)results.innerHTML='<p>No matches found.</p>';
    lucide.createIcons();
  };
  $('[name=search]',d).oninput=e=>find(e.target.value.toLowerCase().trim());find('');
};
actions.sets=()=>{
  dialog('Calendar sets',`<p>Save the calendars currently visible together. Busy periods keep their planning rules when hidden.</p>
    ${(S.db.sets||[]).map((x,i)=>`<div class="row">${btn('useSet',x.title,'layers','plain grow',i)}${icon('removeSet','trash-2','Delete set',i)}</div>`).join('')}
    ${field('Name for this view','name','','text','autofocus required maxlength="60" placeholder="Work week"')}`,
    'Save current view',async f=>{
      const title=f.name.trim();
      if(!title)throw Error('Enter a name.');
      await commit('Calendar set saved',db=>{
        db.sets??=[];
        if(db.sets.some(x=>x.title.toLowerCase()===title.toLowerCase()))throw Error('Choose a different name.');
        db.sets.push({title,visible:db.calendars.filter(c=>c.visible).map(c=>c.id)});
      });
    });
};
actions.useSet=async(id,b)=>{
  await commit('Calendar set applied',db=>{
    for(const c of db.calendars)c.visible=db.sets[id].visible.includes(c.id);
  });
  b.closest('dialog').close();actions.view('calendar');
};
actions.removeSet=async(id,b)=>{
  await commit('Calendar set deleted',db=>db.sets.splice(+id,1));
  b.closest('dialog').close();actions.sets();
};
