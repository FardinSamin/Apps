export const { DateTime: DT } = globalThis.luxon;
export const MIN = 60000;
export const uid = () => crypto.randomUUID();
export const date = (ms, zone) => DT.fromMillis(ms, { zone });
export const day = (iso, zone) => DT.fromISO(iso, { zone });
export const assert = (ok, why) => { if (!ok) throw new Error(why); };
export const overlap = (a,b) => a.start < b.end && b.start < a.end;
export const duration = n => [Math.floor(n/60) ? Math.floor(n/60)+'h' : '', n%60 ? (n%60)+'m' : ''].filter(Boolean).join(' ') || '0m';
export const colors = ['#6554db','#158577','#2874c7','#c55d35','#c13b7b','#997024','#537539','#6b7280'];
export const repeats = {none:'Never',day:'Daily',weekdays:'Weekdays',week:'Weekly',month:'Monthly',year:'Yearly'};
export function initial(zone) {
  return {schema:1,revision:0, events:[],tasks:[],sessions:[],history:[],templates:[],timer:null,
    calendars:['Personal','Work','Focus'].map((name,i)=>({id:['home','work','focus'][i], name,
      color:colors[i], visible:true, blocking:true})),
    settings:{zone,second:'',days:[1,2,3,4,5],from:'09:00',to:'17:00',cap:360,gap:10,
      first:1,clock24:false,theme:'system',focusTime:'morning',density:'normal',view:'timeGridWeek'}};
}
export function wall(iso,zone,fold='reject') {
  const d=day(iso,zone);
  assert(d.isValid && d.toFormat("yyyy-MM-dd'T'HH:mm")===iso.slice(0,16),
    'This time does not exist in the selected time zone. Choose another time.');
  const choices=d.getPossibleOffsets().sort((a,b)=>a.toMillis()-b.toMillis());
  assert(choices.length===1 || fold!=='reject','This time occurs twice. Choose the first or second occurrence under More options.');
  return choices[fold==='later'?choices.length-1:0].toMillis();
}
export function bounds(event,zone) {
  if(!event.day) return {start:event.start,end:event.end};
  return {start:+day(event.day,zone),end:+day(event.endDay,zone)};
}
function validText(x,length) { return typeof x==='string' && x.trim() && x.length<=length; }
const time=x=>Number.isSafeInteger(x) && x>=-2208988800000 && x<7258118400000;
const civil=x=>typeof x==='string' && /^\d{4}-\d\d-\d\d$/.test(x) && day(x,'UTC').isValid;
const inside=(x,l,h)=>Number.isInteger(x)&&x>=l&&x<=h;
export function verify(db) {
  assert(db?.schema===1&&inside(db.revision,0,2147483646),'Unsupported calendar format.');
  assert(['tasks','events','history','calendars','sessions','templates'].every(k=>Array.isArray(db[k])) &&
    !Object.hasOwn(db,'__proto__'),'Invalid calendar collections.');
  const s=db.settings;
  assert(typeof s?.zone==='string'&&typeof s.second==='string'&&Array.isArray(s.days)
    && [0,1].includes(s.first)&&['light','dark','system'].includes(s.theme)
    && ['normal','compact'].includes(s.density)&&['morning','afternoon'].includes(s.focusTime)
    && ['timeGridDay','timeGridWeek','dayGridMonth','workWeek','rolling','listWeek','multiMonthYear','quarter'].includes(s.view)
    && typeof s.clock24==='boolean','Invalid preferences.');
  assert(day('2026-01-01',s.zone).isValid && (!s.second||day('2026-01-01',s.second).isValid),'Invalid time zone.');
  const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
  assert(clock.test(s.from)&&clock.test(s.to)&&s.from<s.to&&s.days.length&&s.days.every(n=>inside(n,1,7))
    && inside(s.cap,1,1440)&&inside(s.gap,0,180),'Check your work hours, days, limit and breaks.');
  const ids=new Set(), calendars=new Set(), tasks=new Map();
  assert(db.calendars.length>0 && db.calendars.length<=50 && db.events.length<=30000 &&
    db.tasks.length<=5000 && db.history.length<=100 && Array.isArray(db.sessions),'Calendar limits exceeded.');
  for(const a of [...db.calendars,...db.tasks,...db.events]) {
    assert(typeof a.id==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(a.id)&&!ids.has(a.id),'Duplicate or invalid identifier.');
    ids.add(a.id);
    if(a.title!==undefined) assert(validText(a.title,240),'Please enter a short title.');
  }
  for(const c of db.calendars) {
    assert(validText(c.name,50)&&typeof c.visible==='boolean'&&typeof c.blocking==='boolean'&&typeof c.color==='string'&&/^#[0-9a-f]{6}$/i.test(c.color),'Invalid calendar.');
    calendars.add(c.id);
  }
  assert(['home','focus','work'].every(k=>calendars.has(k)),'Missing built-in calendar.');
  for(const t of db.tasks) {
    assert((!t.steps||typeof t.steps==='string') && (!t.project||typeof t.project==='string') &&
      (!t.done||time(t.done)) && (!t.routine||['day','week','month'].includes(t.routine)) &&
      inside(t.reminder??-1,-1,10080),'Invalid task details.');
    assert(validText(t.title,240)&&inside(t.minutes,1,6000)&&inside(t.priority,1,3)
      && (!t.earliest||time(t.earliest)) && (!t.due||time(t.due))
      && (!t.split||inside(t.chunk,5,t.minutes)),'Check task duration, priority and minimum block.');
    assert(!t.due || !t.earliest || t.due>t.earliest,'Deadline must follow the earliest start.');
    tasks.set(t.id,t);
  }
  for(const t of db.tasks) {
    const path=new Set([t.id]);
    for(let id=t.depends;id;id=tasks.get(id).depends) {
      assert(tasks.has(id)&&!path.has(id),'Task dependencies are missing or form a cycle.');
      path.add(id);
    }
  }
  for(const e of db.events) {
    assert(validText(e.title,240)&&calendars.has(e.cal)&&(!e.task||tasks.has(e.task)),'Missing event title, calendar or task.');
    assert((!e.attachments||Array.isArray(e.attachments)&&e.attachments.every(x=>validText(x.name,255)&&
      typeof x.bytes==='string'&&x.bytes.length<=2666668&&/^[a-zA-Z0-9+/]*={0,2}$/.test(x.bytes))) &&
      (!e.status||['tentative','busy','free','away'].includes(e.status)),'Invalid event data.');
    assert(time(e.start)&&time(e.end)&&e.start<e.end && e.end-e.start<=367*86400000,'End must follow the start, within one year.');
    assert(!e.day||(civil(e.day)&&civil(e.endDay)&&e.day<e.endDay),'Invalid all-day dates.');
    assert(typeof e.zone==='string' && date(e.start,e.zone).isValid,'Unknown time zone.');
    assert(Object.hasOwn(repeats,e.repeat)&&(!e.until||civil(e.until))&&(!e.every||inside(e.every,1,366))
      &&(!e.count||inside(e.count,1,100000))&&(!e.excluded||e.excluded.every(civil)),'Invalid repetition rule.');
    assert(!e.task || (!e.day && e.repeat==='none'),'Work blocks must be individual timed events.');
    assert(inside(e.before??0,0,1440)&&inside(e.after??0,0,1440)&&inside(e.reminder??-1,-1,10080),'Invalid reminder or buffer.');
  }
  for(const row of db.sessions)assert(time(row.at)&&inside(row.minutes,1,6000)&&validText(row.title,240),'Invalid time entry.');
  for(const row of db.history)assert(time(row.at)&&validText(row.label,240),'Invalid history.');
  assert(Array.isArray(db.sets??[])&&(db.sets||[]).every(x=>validText(x.title,60)&&Array.isArray(x.visible)
    &&x.visible.every(id=>calendars.has(id))),'Invalid calendar set.');
  for(const row of db.templates)assert(validText(row.title,240)&&calendars.has(row.cal)&&inside(row.length,1,528480),'Invalid template.');
  if(db.timer)assert(validText(db.timer.title,240)&&(!db.timer.task||tasks.has(db.timer.task))
    &&(!db.timer.start||time(db.timer.start))&&Number.isSafeInteger(db.timer.elapsed)&&db.timer.elapsed>=0,'Invalid timer.');
  assert((db.snoozes??[]).every(x=>time(x.at)&&validText(x.title,240))&&Array.isArray(db.dismissed??[])
    &&Array.isArray(db.importStops??[]),'Invalid reminders or imports.');
  return db;
}

export function occurrences(db,start,end,all=false) {
  const {zone}=db.settings, rows=[];
  assert(start<end && end-start<=740*86400000,'Select a smaller calendar range.');
  const visible=new Set(db.calendars.filter(c=>all||c.visible).map(c=>c.id));
  let budget=240000;
  for (const e of db.events) {
    if(!visible.has(e.cal))continue;
    const range=bounds(e,zone);
    if(range.start>=end)continue;
    if(e.repeat==='none') {
      if(range.end>start)rows.push({...e,...range,key:e.id});
      continue;
    }
    const z=e.day?zone:e.zone;
    const anchor=date(range.start,z);
    const days=e.day?Math.round(date(range.end,z).diff(anchor,'days').days):0;
    const step=e.every||1;
    const unit={day:'days',weekdays:'days',week:'weeks',month:'months',year:'years'}[e.repeat];
    const first=date(start-(range.end-range.start)-86400000,z);
    let i=e.count?0:Math.max(0,Math.floor(first.diff(anchor,unit).get(unit)/step)-1);
    let count=0;
    const excluded=new Set(e.excluded);
    for(;;i++) {
      assert(--budget>=0,'Too many repeating events in this range. Narrow the date range.');
      let d=anchor.plus({[unit]:step*i});
      if(!d.isValid||+d>=end||(e.until&&d.toISODate()>e.until))break;
      if((e.repeat==='weekdays' && d.weekday>5)||(['month','year'].includes(e.repeat)&&d.day!==anchor.day))continue;
      if(!e.day&&(d.hour!==anchor.hour||d.minute!==anchor.minute))continue;
      if(e.count && ++count>e.count)break;
      const iso=d.toISODate();
      if(excluded.has(iso))continue;
      const finish=days?+d.plus({days}):+d+range.end-range.start;
      if(finish<=start)continue;
      rows.push({...e,start:+d,end:finish,day:days?iso:null,endDay:days?date(finish,z).toISODate():null,
        key:e.id+'@'+iso, original:iso});
    }
  }
  return rows.sort((a,b)=>a.start-b.start||b.end-a.end||a.id.localeCompare(b.id));
}

export function changeEvent(db, occurrence, patch, scope='one') {
  const original=db.events.find(e=>e.id===occurrence.id);
  assert(original,'The event was changed. Try again.');
  assert(!original.source || patch===null,'Imported items are read-only. Edit the original calendar.');
  const clean=patch ? {...patch} : null;
  if(clean){delete clean.key;delete clean.original;}
  if(!patch&&original.source&&!original.rec) {
    db.events=db.events.filter(e=>!e.source||e.uid!==original.uid);
    return;
  }
  if(occurrence.original && scope!=='series') {
    const iso=occurrence.original;
    if(scope==='following') {
      const first=original.day||date(original.start,original.zone).toISODate();
      if(iso===first)db.events=db.events.filter(e=>e.id!==original.id);
      else original.until=day(iso,'UTC').minus({days:1}).toISODate();
      if(clean) {
        clean.excluded=(original.excluded||[]).filter(x=>x>=iso);
        if(clean.count) throw Error('Edit counted series as a whole or change one occurrence.');
      }
    } else {
      original.excluded=[...new Set([...(original.excluded||[]),iso])];
      if(clean) Object.assign(clean,{repeat:'none',count:null,until:'',excluded:[]});
    }
    if(clean) db.events.push({...clean,id:uid()});
  } else if(clean) Object.assign(original,clean);
  else db.events=db.events.filter(e=>e.id!==original.id);
}

export function taskBalance(db,t,now) {
  const spent=db.sessions.filter(x=>x.task===t.id).reduce((n,x)=>n+x.minutes,0);
  const booked=db.events.filter(e=>e.task===t.id && e.end>now).reduce((n,e)=>n+(e.end-e.start)/MIN,0);
  return {spent,booked,left:Math.max(0,Math.ceil(t.minutes-spent-booked))};
}

export function alarms(db,now) {
  const zone=db.settings.zone;
  const eligible={...db,events:db.events.filter(e=>e.reminder>=0)};
  const rows=occurrences(eligible,now-86400000,now+67*86400000,true)
    .map(e=>({id:e.key,at:(e.day?wall(e.day+'T09:00',zone,'earlier'):e.start)-e.reminder*MIN,title:e.title}));
  for(const t of db.tasks) if(!t.done && t.due && t.reminder>=0)
    rows.push({id:t.id,at:t.due-t.reminder*MIN,title:t.title});
  const live=new Set([...db.events,...db.tasks.filter(t=>!t.done)].map(x=>x.id));
  return rows.concat((db.snoozes||[]).filter(x=>!x.owner||live.has(x.owner))).filter(x=>x.at>now-86400000&&x.at<=now+60*86400000).sort((a,b)=>a.at-b.at);
}

export function nextRound(t,now) {
  const from=now.startOf('day').plus({[t.routine+'s']:1});
  let due=null;
  if(t.due){
    const {hour,minute}=date(t.due,now.zoneName);
    due=+(hour||minute?from.set({hour,minute}):from.plus({days:1}));
  }
  return {earliest:+from,due};
}

export function removeTask(db,id) {
  assert(!db.tasks.some(t=>t.depends===id),'Another task depends on this one. Remove that dependency first.');
  assert(db.timer?.task!==id,'Stop the active timer first.');
  db.tasks=db.tasks.filter(t=>t.id!==id);
  db.events=db.events.filter(e=>e.task!==id);
}
