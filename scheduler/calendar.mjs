import {S,$,$$,ico,h,btn,icon,select,actions,dialog,now,settings,local,fmt,cal,commit,handle,toast,confirmAction,host,dueNow,bellLabel} from './common.mjs';
import {date,day,MIN,occurrences,changeEvent,taskBalance,duration} from './domain.mjs';
import {eventForm} from './editors.mjs';
import {busy,validatePlan} from './planner.mjs';

export const views={timeGridDay:'Day',timeGridWeek:'Week',dayGridMonth:'Month',workWeek:'Workweek',rolling:'3 days',listWeek:'Agenda',multiMonthYear:'Year',quarter:'Quarter'};
const code={calendar:'calendar-days',today:'sun',tasks:'list-checks',planner:'wand-sparkles',insights:'chart-no-axes-combined',settings:'settings-2'};
const label={calendar:'Calendar',today:'Today',tasks:'Tasks',planner:'Planner',insights:'Insights',settings:'Settings'};
export function mini() {
  const d=S.mini.startOf('month'),offset=(d.weekday-settings().first+7)%7;
  const begin=d.minus({days:offset});
  let cells='';
  for(let i=0;i<7;i++)cells+=`<b>${begin.plus({days:i}).toFormat('ccc')[0]}</b>`;
  for(let i=0;i<Math.ceil((offset+d.daysInMonth)/7)*7;i++) {
    const v=begin.plus({days:i});
    const c=[v.month!==d.month?'faint':'',v.hasSame(now(),'day')?'current':'',v.hasSame(S.anchor,'day')?'chosen':''].join(' ');
    cells+=`<button title="${v.toFormat('DDD')}" aria-label="${v.toFormat('DDD')}" class="${c}" data-act="goto" data-id="${v.toISODate()}">${v.day}</button>`;
  }
  return `<div class="row miniHead"><strong class="grow">${d.toFormat('LLLL yyyy')}</strong>${icon('mprev','chevron-left','Previous month')}${icon('mnext','chevron-right','Next month')}</div><div class="miniGrid">${cells}</div>`;
}
export function sidebar() {
  return `<div class="rail">${host.home()}${icon('collapse','panel-left-open','Expand sidebar')}${icon('newmenu','plus','Create','','primary')}
    ${['calendar','today','tasks','planner','insights'].map(k=>icon('view',code[k],label[k],k,S.view===k?'active':'')).join('')}
    <span class="grow"></span>${icon('view',code.settings,'Settings','settings')}${icon('lock','shield-check','Vault protection')}</div><aside><div class="brand">${host.home()}${ico('calendar-check-2',24)}<strong>Scheduler</strong>${icon('collapse','panel-left-close','Collapse sidebar')}</div>
    <div class="create">${btn('event','New event','plus','primary')}${icon('newmenu','chevron-down','More ways to create')}</div>
    <nav>${['calendar','today','tasks','planner','insights'].map(k=>btn('view',label[k],code[k],S.view===k?'active':'',k)).join('')}</nav>
    <div class="mini">${mini()}</div>
    <div class="calList"><div class="row"><h4 class="grow">My calendars</h4>${icon('sets','layers','Calendar sets')}${icon('color','plus','Add calendar')}</div>
    ${S.db.calendars.map(c=>`<div class="row cal-toggle">
      <button data-act="toggle" data-id="${c.id}" class="grow" aria-pressed="${c.visible}">
      <span class="box" style="--color:${c.color}">${c.visible?ico('check',13):''}</span><span class="truncate">${h(c.name)}</span></button>
      ${icon('color','ellipsis','Edit '+c.name,c.id)}</div>`).join('')}</div>
    <div class="sideEnd">${host.account()}${btn('view','Settings',code.settings,S.view==='settings'?'active':'','settings')}
    ${btn('lock',S.secure?'Lock scheduler':host.words.vault,'shield-check','vault')}</div></aside>`;
}

export function topbar() {
  const calendar=S.view==='calendar';
  return `<header class="bar">
    <h1 id="barTitle">${calendar?S.anchor.toFormat('LLLL yyyy'):label[S.view]}</h1>
    ${calendar?`<div class="row dateNav">${icon('prev','chevron-left','Previous')+btn('jump','Today','','outline')+icon('next','chevron-right','Next')}</div>`:''}
    <span class="grow"></span>
    ${icon('search','search','Search and commands  •  Ctrl K')}
    ${calendar?`<div class="seg">${['timeGridDay','timeGridWeek','dayGridMonth'].map(k=>btn('mode',views[k],'',S.mode===k?'active':'',k)).join('')}
    ${icon('moreviews','chevron-down','More calendar views','','extraView')}</div>`:''}
    ${icon('alerts','bell',bellLabel(),'',dueNow().length?'bell due':'bell')}
    ${calendar?icon('panel',S.panel?'panel-right-close':'panel-right-open','Toggle day details'):''}
    </header>`;
}
function monthTitle(fc){
  const v=fc.view;
  const a=local(+v.currentStart),b=local(+v.currentEnd-1);
  if(S.mode==='multiMonthYear')return a.toFormat('yyyy');
  if(innerWidth<=775&&S.mode!=='timeGridDay')return a.hasSame(b,'month')?a.toFormat(a.year===now().year?'LLL':'LLL yy'):a.toFormat('LLL')+'–'+b.toFormat('LLL');
  if(S.mode==='timeGridDay')return S.anchor.toFormat(innerWidth<=775?'LLL d':'LLL d, yyyy');
  if(a.year!==b.year)return a.toFormat('LLL yy')+' – '+b.toFormat('LLL yy');
  if(a.month!==b.month)return a.toFormat('LLL')+' – '+b.toFormat('LLL yyyy');
  return a.toFormat('LLLL yyyy');
}
export function scheduleView() {
  return `<main class="schedule"><div id="grid"></div>${S.panel?`<div id="detail">${brief(S.anchor)}</div>`:''}</main>`;
}
export function eventRow(e) {
  return `<button class="eventRow" data-act="entry" data-id="${h(e.key)}" style="--color:${cal(e.cal).color}">
    <span class="stripe"></span><span class="grow"><strong class="truncate">${h(e.title)}</strong><small>${e.day?'All day':fmt(local(e.start))+' – '+fmt(local(e.end))}${e.source?' · Imported':''}</small></span>
    ${e.task?ico('list-checks',15):e.repeat!=='none'?ico('repeat',15):''}</button>`;
}
export function taskRow(t,compact=false) {
  const left=taskBalance(S.db,t,Date.now()).left;
  const info=[t.project||'Inbox',t.due?'Due '+local(t.due).toFormat('LLL d'):'',left?duration(left):'Allocated'].filter(Boolean).map(h).join(' · ');
  return `<div class="taskRow ${t.done?'finished':''}">${icon('done',t.done?'circle-check':'circle',t.done?'Reopen task':'Complete task',t.id,'importance'+t.priority)}
    <button class="taskText grow" data-act="task" data-id="${t.id}"><strong class="truncate">${h(t.title)}</strong>
    <small class="truncate ${!t.done&&t.due&&t.due<Date.now()?'late':''}">${info}</small></button>
    ${compact||t.done?'':`<span class="tag">${['','Low','Normal','High'][t.priority]}</span>
    ${icon('timer','timer','Start focus timer',t.id)}${icon('manual','calendar-plus','Schedule work',t.id)}`}</div>`;
}
export function brief(d){
  const left=d.startOf('day'),right=left.plus({days:1});
  const entries=occurrences(S.db,+left,+right);
  const tasks=S.db.tasks.filter(t=>!t.done).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.priority-a.priority);
  return `<div class="brief"><div class="row"><h3 class="grow">${d.hasSame(now(),'day')?'Today':d.toFormat('cccc')}</h3>${icon('briefEvent','plus','Add event')}</div>
    <div class="sub">${d.toFormat('cccc, LLLL d')}</div>
    ${entries.length?`<div class="entries">${entries.map(eventRow).join('')}</div>`:`<div class="emptyArt">
    <svg viewBox="0 0 216 82" aria-hidden="true"><circle cx="143" cy="40" r="23" fill="#f8bd6a"/>
    <path d="M0 61 Q43 27 100 52 T216 36 V82 H0Z" fill="#d1cbfc"/>
    <path d="M0 42 Q42 35 79 62 T166 64 L216 63 V82 H0Z" fill="#b1a7f3"/>
    <path d="M0 73 Q74 87 125 57 T216 53 V82 H0Z" fill="#897de0"/>
    <path d="M42 30q5 -4 10 0q5 -5 10 -1M68 20q4 -3 8 0q4 -4 8 -1" fill="none" stroke="#897de0" stroke-width="1.6" stroke-linecap="round"/></svg>
    <strong>No events scheduled</strong>${btn('briefEvent','Add an event','plus','link')}</div>`}
    <div class="rule"></div><div class="row"><h3 class="grow">Tasks <span class="count">${tasks.length}</span></h3>${icon('task','plus','Add task')}</div>
    <form id="quickTask" class="quick">${ico('plus',17)}<input required maxlength="240" name="title" placeholder="Add a task" aria-label="Add a task"></form>
    ${tasks.slice(0,5).map(t=>taskRow(t,true)).join('')}
    ${tasks.length>5?btn('view','All tasks','arrow-right','link','tasks'):''}
    ${btn('view','Plan my week','wand-sparkles','tint planBtn','planner')}
    <div class="grow"></div>${S.db.timer?'':btn('timer','Start focus timer','timer','outline focusBtn')}
    </div>`;
}

function getEvent(key){
  const [id,iso]=key.split('@'),e=S.db.events.find(x=>x.id===id);
  if(!iso)return e;
  const d=day(iso,e.day?settings().zone:e.zone);
  return occurrences(S.db,+d,+d.plus({days:1}),true).find(x=>x.key===key);
}
actions.entry=(key,b)=>{b?.closest('dialog')?.close();const e=getEvent(key);if(e)eventForm(e);};
async function moved(info){
  const x=info.event,e=getEvent(x.id),a=+x.start,b=+x.end,all=x.allDay;
  info.revert();
  if(!e||!b||e.source)return;
  const patch={...e,start:a,end:b,day:all?local(a).toISODate():null,endDay:all?local(b).toISODate():null};
  if(e.task){
    const base={...S.db,events:S.db.events.filter(y=>y.id!==e.id)};
    validatePlan(base,[patch],Date.now(),+local(a).startOf('day'),+local(a).endOf('day')+1);
  }
  const from=a-(e.before||0)*MIN,to=b+(e.after||0)*MIN;
  const conflict=e.status!=='free'&&busy(S.db,from,to).some(o=>o.id!==e.id&&o.start<to&&o.end>from);
  if(!await confirmAction('Change this occurrence?',e.title+' · '+local(a).toFormat('ccc, LLL d')+(all?' • All day':' • '+fmt(local(a))+' – '+fmt(local(b)))+
    (conflict?' • Overlaps another event.':''),'Apply'))return;
  await commit('Time changed',db=>changeEvent(db,e,patch,'one'));
}
export function mountGrid(scroll) {
  const s=settings(),today=now(),hour=Math.max(6,Math.min(15,today.hour-3));
  const workStart=Number(s.from.slice(0,2));
  const baseHour=today.hour>18||today.hour<7?Math.max(0,workStart-1):Math.min(hour,Math.max(workStart,today.hour-5));
  const seconds=scroll??Math.max(0,baseHour*3600-900);
  const displayTime=s.clock24?{hour:'2-digit',minute:'2-digit',hour12:false}:{hour:'numeric',minute:'2-digit',omitZeroMinute:true,meridiem:'short'};
  const fc=new FullCalendar.Calendar($('#grid'),{
    initialView:S.mode,initialDate:S.anchor.toISODate(),headerToolbar:false,timeZone:s.zone,firstDay:s.first,
    views:{workWeek:{type:'timeGridWeek',weekends:false},rolling:{type:'timeGrid',duration:{days:3}},quarter:{type:'multiMonth',duration:{months:3}}},
    height:'100%',expandRows:false,nowIndicator:true,scrollTime:{seconds},scrollTimeReset:false,stickyHeaderDates:true,
    eventShortHeight:42,longPressDelay:450,selectable:true,selectMirror:true,editable:true,forceEventDuration:true,
    slotDuration:'00:15',slotLabelInterval:'01:00',snapDuration:'00:15',dayMaxEvents:true,eventTimeFormat:displayTime,displayEventEnd:innerWidth>=1450||innerWidth>775&&['timeGridDay','rolling'].includes(S.mode),
    slotLabelFormat:displayTime,allDayText:'All day',eventDisplay:'block',navLinks:true,
    dayHeaderContent:info=>{
      if(['dayGridMonth','multiMonthYear','quarter'].includes(info.view.type))return info.text;
      const d=local(+info.date);
      if(info.view.type==='listWeek')return d.toFormat('cccc, LLL d');
      return {html:`<span class="dayName">${d.toFormat('ccc')}</span><span class="dayNum">${d.day}</span>`};
    },
    slotLabelContent: info=>{
      const d=local(+info.date);
      return {html:`<span>${h(fmt(d))}</span>${s.second?`<small>${h(fmt(d.setZone(s.second)))}</small>`:''}`};
    },
    events: (range,ok,bad)=>{
      try {
        const rows=occurrences(S.db,+range.start,+range.end);
        const conflicts=new Set();
        let last;
        for(const e of rows)if(!e.day&&e.status!=='free'){
          if(last&&last.end>e.start){conflicts.add(last.key);conflicts.add(e.key);}
          if(!last||last.end<e.end)last=e;
        }
        ok(rows.map(e=>{
          const c=cal(e.cal);
          return {id:e.key,title:(conflicts.has(e.key)?'⚠ ':'')+e.title,start:e.day||new Date(e.start),
            end:e.endDay||new Date(e.end),allDay:!!e.day,editable:!e.source,
            backgroundColor:c.color+'21',borderColor:c.color,textColor:c.color,
            classNames:e.status==='free'?['free']:[],extendedProps:{location:e.location}};
        }));
      }catch(err){bad(err);handle(err);}
    },
    eventDidMount:info=>{info.el.title=info.event.title+(info.event.extendedProps.location?' · '+info.event.extendedProps.location:'');},
    eventClick:info=>actions.entry(info.event.id,info.el),
    dateClick:info=>queueMicrotask(()=>{
      if(!$('dialog[open]'))eventForm(null,{start:+info.date,day:info.allDay?info.dateStr:null});
    }),
    select:info=>{
      if($('dialog[open]'))return;
      eventForm(null,{start:+info.start,end:+info.end,day:info.allDay?info.startStr:null,endDay:info.allDay?info.endStr:null});
      fc.unselect();
    },
    navLinkDayClick:d=>actions.goto(local(+d).toISODate()),
    eventDrop:info=>moved(info).catch(handle),eventResize:info=>moved(info).catch(handle),
    datesSet:()=>{if($('#barTitle'))$('#barTitle').textContent=monthTitle(fc);}
  });
  S.calendar=fc;
  fc.render();
  const axis=$('.fc-timegrid-axis-frame');
  if(axis)axis.title=s.zone;
  const form=$('#quickTask');
  if(form)form.onsubmit=ev=>{
    ev.preventDefault();
    const title=form.elements.title.value.trim();
    if(title)commit('Task added',db=>db.tasks.push({id:crypto.randomUUID(),title,project:'',minutes:60,
      priority:2,chunk:25,split:true,created:Date.now()})).catch(handle);
  };
}
actions.toggle=id=>commit('Calendar visibility changed',db=>{
  const c=db.calendars.find(c=>c.id===id);c.visible=!c.visible;
});
actions.briefEvent=()=>eventForm(null,{start:+S.anchor.startOf('day').plus({hours:9})});
actions.goto=iso=>{S.anchor=day(iso,settings().zone);S.mini=S.anchor;S.mode='timeGridDay';S.view='calendar';S.render(true);};
actions.mode=(mode,b)=>{b?.closest('dialog')?.close();S.mode=mode;S.render(true);};
actions.moreviews=()=>dialog('Calendar views',`<div class="stack">${Object.entries(views).map(([id,title])=>
  btn('mode',title,S.mode===id?'check':'calendar-days','plain',id)).join('')}</div>`);
actions.jump=()=>{S.anchor=now();S.mini=S.anchor;S.render(true);};
for(const [key,step] of [['prev',-1],['next',1]]){
  actions[key]=()=>{
    const delta={timeGridDay:{days:step},multiMonthYear:{years:step},quarter:{months:3*step},dayGridMonth:{months:step},rolling:{days:3*step}};
    S.anchor=S.anchor.plus(delta[S.mode]||{weeks:step});S.mini=S.anchor;S.render(true);
  };
  actions['m'+key]=()=>{S.mini=S.mini.plus({months:step});$('.mini').innerHTML=mini();lucide.createIcons();};
}
actions.collapse=()=>{S.collapsed=!S.collapsed;if(!S.collapsed&&innerWidth<1110)S.panel=false;S.render();};
actions.panel=()=>{S.panel=!S.panel;if(S.panel&&innerWidth<1110)S.collapsed=true;S.render();};
actions.newmenu=()=>dialog('Create',`<div class="stack">${btn('event','New event','calendar-plus','plain')}
  ${btn('task','New task','list-plus','plain')}${btn('capture','Quick capture','sparkles','plain')}
  ${btn('view','Plan time','wand-sparkles','plain','planner')}</div>`);
