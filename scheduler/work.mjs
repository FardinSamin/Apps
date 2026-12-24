import {S,$,$$,h,ico,icon,field,select,btn,dialog,actions,now,settings,local,task,cal,fmt,commit,handle,toast,host} from './common.mjs';
import {MIN,uid,occurrences,taskBalance,duration} from './domain.mjs';
import {plan,applyPlan} from './planner.mjs';
import {taskRow,eventRow} from './calendar.mjs';

const heading=(title,text,action='')=>`<div class="row pageTitle"><div class="grow"><h2>${title}</h2><p>${text}</p></div>${action}</div>`;
function filtered(){
  return S.db.tasks.filter(t=>{
    if(S.project&&t.project!==S.project)return false;
    if(S.taskFilter==='done')return t.done;
    if(t.done)return false;
    if(S.taskFilter==='overdue')return t.due&&t.due<Date.now();
    if(S.taskFilter==='inbox')return !t.project;
    if(S.taskFilter==='neglected')return t.created<Date.now()-7*86400000&&!S.db.sessions.some(x=>x.task===t.id&&x.at>=Date.now()-7*86400000)&&taskBalance(S.db,t,Date.now()).left>0;
    if(S.taskFilter==='routines')return t.routine;
    if(S.taskFilter==='waiting')return t.depends&&!task(t.depends).done;
    return true;
  }).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.priority-a.priority);
}
function empty(iconName,title,subtitle){
  return `<div class="nothing">${ico(iconName,32)}<h3>${title}</h3><p>${subtitle}</p></div>`;
}
function steps(t) {
  return t.steps?`<div class="steps">${t.steps.split('\n').map((line,i)=>`<button data-act="step" data-id="${t.id}" data-index="${i}">${ico(line.startsWith('[x] ')?'square-check':'square',15)} ${h(line.replace(/^\[x\] /,''))}</button>`).join('')}</div>`:'';
}
export function tasksView(){
  const list=filtered();
  const projects=[...new Set(S.db.tasks.map(t=>t.project).filter(Boolean))];
  return `<main class="page"><div class="wrap">${heading("Task list","Organize work, set deadlines and reserve time.",btn('task','New task','plus','primary'))}
    <div class="row spread"><div class="row tabs">${Object.entries({open:'Open',inbox:'Inbox',overdue:'Overdue',neglected:'Neglected',waiting:'Waiting',routines:'Routines',done:'Completed'}).map(([id,l])=>btn('filter',l,'',id===S.taskFilter?'active':'',id)).join('')}</div>
    ${select('Project','projectFilter',[['','All projects'],...projects.map(x=>[x,x])],S.project)}</div>
    <div class="sheet">${list.map(t=>taskRow(t)+steps(t)).join('')||empty('list-checks','Nothing here yet','New tasks and routines will appear here.')}</div>
    </div></main>`;
}
actions.step=(id,b)=>commit('Checklist updated',db=>{
  const t=db.tasks.find(t=>t.id===id);
  t.steps=t.steps.split('\n').map((x,i)=>i!==+b.dataset.index?x:x.startsWith('[x] ')?x.slice(4):'[x] '+x).join('\n');
});
actions.filter=id=>{S.taskFilter=id;S.render();};
export function todayView(){
  const d=now().startOf('day');
  const list=occurrences(S.db,+d,+d.plus({days:1}));
  const recent=S.db.events.filter(x=>x.task&&x.end<=Date.now()&&x.end>+d.minus({days:7})&&!task(x.task).done&&!x.reviewed);
  const todo=S.db.tasks.filter(t=>!t.done).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.priority-a.priority);
  return `<main class="page"><div class="wrap">${heading(d.toFormat('cccc, LLLL d'),settings().zone.replaceAll('_',' '),btn('capture','Quick capture','sparkles','primary'))}
    ${host.todayNotice()}
    <div class="columns"><section class="sheet"><h3>Agenda</h3>${list.map(eventRow).join('')||empty('sun','An open day','Your visible calendars are clear.')}
    ${btn('event','Add event','plus','link')}</section>
    <section class="sheet"><h3>Up next</h3>${todo.slice(0,6).map(t=>taskRow(t,true)).join('')||empty('check-check','All caught up','No open tasks.')}
    ${btn('view','Review plan','wand-sparkles','tint','planner')}</section></div>
    <section class="sheet"><h3>Review past work</h3><p>Confirm time spent on scheduled blocks from the past seven days.</p>
    ${recent.map(e=>`<div class="row spread">${eventRow({...e,key:e.id})}${btn('review','Log outcome','check','outline',e.id)}</div>`).join('')||'<p>Nothing awaiting review.</p>'}</section></div></main>`;
}
actions.review=id=>{
  const e=S.db.events.find(x=>x.id===id);
  dialog('Review block',`<h3>${h(e.title)}</h3>${field('Additional minutes worked','minutes',Math.round((e.end-e.start)/MIN),'number','required min=0 max=1440')}
    <p class="hint">Enter zero if missed or already timed. Mark the task complete separately.</p>`,'Record',data=>
    commit('Block reviewed',db=>{
      const row=db.events.find(x=>x.id===id);row.reviewed=true;
      if(+data.minutes)db.sessions.push({at:e.end,minutes:+data.minutes,task:e.task,title:e.title});
    }));
};
const strategies=[['deadline','Deadline first'],['priority','Priority first'],['balance','Balance workload'],['focus','Focus hours']];
export function plannerView(){
  const p=S.draft;
  const open=S.db.tasks.filter(t=>!t.done);
  return `<main class="page"><div class="wrap">${heading('Make a plan','Preview work blocks against your commitments before adding them.',btn('rules','Work hours','sliders-horizontal','outline'))}
  <div class="sheet row planning">
    ${select('Horizon','horizon',[[1,'Today'],[3,'3 days'],[7,'7 days'],[14,'14 days'],[28,'28 days']],S.days)}
    ${select('Strategy','strategy',strategies,S.strategy)}
    ${select('Scope','scope',[['','All open tasks'],...open.map(t=>[t.id,t.title])],S.only)}
    ${btn('compare','Compare','columns-2','outline')}
    ${btn('build','Preview plan','wand-sparkles','primary')}
  </div>
  ${p?`<div class="metrics">${metric('Available',duration(p.capacity))}${metric('Proposed',duration(p.blocks.reduce((n,b)=>n+(b.end-b.start)/MIN,0)))}${metric('Unscheduled',duration(p.missing.reduce((n,x)=>n+x.minutes,0)))}</div>
    <div class="sheet"><div class="row spread"><h3>Suggested blocks</h3><span class="tag">Preview only</span></div>
    ${p.blocks.map((b,i)=>`<label class="proposal row"><input type="checkbox" name="block" value="${i}" checked><div class="grow"><strong>${h(task(b.task).title)}</strong><small>${local(b.start).toFormat('ccc, LLL d')} · ${fmt(local(b.start))} – ${fmt(local(b.end))}</small></div><span class="tag">${b.reason}</span></label>`).join('')||'<p>No new blocks fit these constraints.</p>'}
    ${p.missing.map(x=>{
      const t=task(x.task);
      return `<div class="warning"><strong>${h(t.title)} · ${duration(x.minutes)} remaining</strong>
        ${t.due?`<div>Due ${local(t.due).toFormat('ccc, LLL d')} · ${fmt(local(t.due))}</div>`:''}
        <div>${h(x.reason)}</div>${btn('task','Edit task','pencil','link',t.id)}</div>`;
    }).join('')}
    <p id="selection" aria-live="polite"></p>
    <div class="row end">${btn('clearPlan','Discard','','plain')}${p.blocks.length?btn('apply','Add selected blocks','check','primary'):''}</div></div>`:
    `<section class="sheet"><h3>Open work · ${open.length}</h3><p>${settings().from}–${settings().to} · ${duration(settings().cap)} daily cap · ${settings().gap} min breaks. Hidden busy calendars still count.</p>
    ${open.map(t=>taskRow(t)).join('')||empty('calendar-range','Add a task to get started','Include an estimate and an optional deadline.')}
    ${btn('task','Add task','plus','link')}</section>`}
    </div></main>`;
}
function options(){
  S.days=+$('[name=horizon]').value;S.strategy=$('[name=strategy]').value;S.only=$('[name=scope]').value;
}
actions.compare=()=>{
  options();
  const time=Date.now();
  const runs=strategies.map(([key])=>plan(S.db,time,S.days,key,S.only||null));
  const d=dialog('Compare schedules',`<p>All options use the same free time. Choose one to preview the exact blocks.</p>
    ${runs.map((p,i)=>{
      const planned=p.blocks.reduce((n,b)=>n+(b.end-b.start)/MIN,0);
      const missing=p.missing.reduce((n,x)=>n+x.minutes,0);
      const days=new Set(p.blocks.map(b=>local(b.start).toISODate())).size;
      const start=p.blocks.length?local(p.blocks[0].start):null;
      return `<button class="setting" type="button" data-preview="${i}"><span class="grow">
        <strong>${strategies[i][1]}</strong><small>${duration(planned)} planned over ${days} days · ${duration(missing)} unscheduled</small>
        <small>${start?'Starts '+start.toFormat('ccc, LLL d')+' at '+fmt(start):'No matching slot'}</small></span>${ico('chevron-right')}</button>`;
    }).join('')}`);
  for(const b of $$('[data-preview]',d))b.onclick=()=>{
    d.close();S.draft=runs[+b.dataset.preview];S.strategy=S.draft.strategy;S.render(true);
  };
};
actions.changeOptions=()=>{
  options();
  if(S.draft){S.draft=null;S.render();}
};
actions.build=()=>{
  options();
  S.draft=plan(S.db,Date.now(),S.days,S.strategy,S.only||null);
  S.render();
};
export function updateSelection(){
  const p=S.draft, label=$('#selection');
  if(!p||!label)return;
  const selected=$$('[name=block]:checked').map(x=>p.blocks[x.value]);
  const minutes=selected.reduce((n,x)=>n+(x.end-x.start)/MIN,0);
  const total=p.blocks.reduce((n,x)=>n+(x.end-x.start)/MIN,0)+p.missing.reduce((n,x)=>n+x.minutes,0);
  label.textContent=selected.length+' of '+p.blocks.length+' selected · '+duration(minutes)+' to add · '+duration(total-minutes)+' left to schedule';
  const apply=$('[data-act=apply]');if(apply)apply.disabled=!selected.length;
}
actions.apply=async()=>{
  const p=S.draft;
  const selected=$$('[name=block]:checked').map(x=>p.blocks[x.value]);
  if(!selected.length)return toast('Select at least one block');
  await commit('Work blocks added',db=>applyPlan(db,p,selected,Date.now()));
  S.anchor=local(selected[0].start);S.mini=S.anchor;S.mode='timeGridWeek';actions.view('calendar');
};
actions.clearPlan=()=>{S.draft=null;S.render();};
const metric=(label,value)=>`<div><small>${h(label)}</small><strong>${h(value)}</strong></div>`;
export function insightsView(){
  const start=now().startOf('day').minus({days:(now().weekday-settings().first+7)%7}).plus({weeks:S.offset||0});
  const end=start.plus({days:7});
  const items=occurrences(S.db,+start,+end,true).filter(e=>!e.day&&e.status!=='free');
  const total=rows=>Math.round(rows.reduce((sum,x)=>sum+(Math.min(x.end,+end)-Math.max(x.start,+start))/MIN,0));
  const logs=S.db.sessions.filter(x=>x.at>=+start&&x.at<+end);
  const done=S.db.tasks.filter(t=>t.done>=+start&&t.done<+end);
  const actual=logs.reduce((sum,x)=>sum+x.minutes,0);
  return `<main class="page"><div class="wrap">${heading('Your week',start.toFormat('LLL d')+' – '+end.minus({days:1}).toFormat('LLL d, yyyy'),
    icon('period','chevron-left','Previous week','-1')+icon('period','chevron-right','Next week','1'))}
    <div class="metrics">${metric('Work planned',duration(total(items.filter(e=>e.task))))}${metric('Time logged',duration(actual))}${metric('Tasks completed',done.length)}</div>
    <div class="columns"><section class="sheet"><h3>Time by calendar</h3><p>Timed busy events. Overlaps count separately.</p>
    ${S.db.calendars.map(c=>{
      const n=total(items.filter(x=>x.cal===c.id));
      return `<div class="row spread"><strong>${h(c.name)}</strong><span>${duration(n)}</span></div><div class="track"><div style="background:${c.color};width:${100*n/(total(items)||1)}%"></div></div>`;
    }).join('')}</section><section class="sheet"><h3>Focus log</h3>${logs.map(x=>`<p>${h(x.title)} · ${duration(x.minutes)} · ${local(x.at).toFormat('ccc')}</p>`).join('')||'<p>No sessions this week.</p>'}
    ${btn('timer','Start timer','timer','tint')}</section></div>
    <section class="sheet"><h3>Deadline review</h3><p>${done.filter(t=>t.due&&t.done<=t.due).length} on time · ${done.filter(t=>t.due&&t.done>t.due).length} late · ${done.filter(t=>!t.due).length} without deadlines</p></section>
    </div></main>`;
}
actions.period=id=>{S.offset=(S.offset||0)+Number(id);S.render();};
export function elapsed(t){return t.elapsed+(t.start?Math.max(0,Date.now()-t.start):0);}
export function timerBar(){
  const t=S.db.timer;
  return t?`<div class="timerBar">${ico('timer')}<strong class="truncate">${h(t.title)}</strong><span id="elapsed"></span>
    ${icon('pause',t.start?'pause':'play',t.start?'Pause':'Resume')}${btn('stop','Finish','','tint')}</div>`:'';
}
export function tick(){
  const el=$('#elapsed');if(!el||!S.db?.timer)return;
  const seconds=Math.floor(elapsed(S.db.timer)/1000);
  el.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
actions.timer=id=>{
  if(S.db.timer)return toast('A focus session is already active');
  dialog('Focus timer',select('What are you working on?','task',[['','Open focus session'],...S.db.tasks.filter(x=>!x.done).map(t=>[t.id,t.title])],id),
    'Start timer',f=>commit('Session started',db=>{db.timer={title:task(f.task)?.title||'Focus',task:f.task,start:Date.now(),elapsed:0};}));
};
actions.pause=()=>commit(S.db.timer.start?'Timer paused':'Timer resumed',db=>{
  db.timer.elapsed=elapsed(db.timer);db.timer.start=db.timer.start?null:Date.now();
});
actions.stop=()=>{
  const t=S.db.timer;
  dialog('End focus session',field('Minutes to record','minutes',Math.round(elapsed(t)/MIN),'number','min="0" max="6000" required')+
    '<p>Enter zero to discard this session.</p>','Finish',f=>commit('Session ended',db=>{
      if(+f.minutes)db.sessions.push({task:t.task,title:t.title,minutes:+f.minutes,at:Date.now()});
      db.timer=null;
    }));
};
