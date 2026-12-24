import {assert, date, day, wall, MIN, uid, occurrences, taskBalance, overlap} from './domain.mjs';

const ceil = ms=>Math.ceil(ms/MIN)*MIN;
const len = span=>Math.round((span.end-span.start)/MIN);

export function busy(db,start,end) {
  const blocking=new Set(db.calendars.filter(c=>c.blocking).map(c=>c.id));
  return occurrences(db,start-86400000,end+86400000,true)
    .filter(e=>e.task || (e.status!=='free' && blocking.has(e.cal)))
    .map(e=>({...e,workStart:e.start,workMinutes:len(e),start:e.start-(e.before||0)*MIN,end:e.end+(e.after||0)*MIN}))
    .sort((a,b)=>a.start-b.start);
}
function windowFor(s,d) {
  const iso=d.toISODate();
  return {start:wall(iso+'T'+s.from,s.zone,'earlier'),end:wall(iso+'T'+s.to,s.zone,'later')};
}
function remaining(t,prior,extra) {
  return Math.max(0,prior.get(t.id).left-extra.filter(e=>e.task===t.id).reduce((n,e)=>n+len(e),0));
}

export function validatePlan(db,blocks,now,from,to) {
  const s=db.settings, tasks=new Map(db.tasks.map(t=>[t.id,t]));
  const existing=busy(db,from,to);
  const accepted=[], balances=new Map();
  for(const b of blocks) {
    const t=tasks.get(b.task);
    assert(t&&!t.done && b.start>=now && b.start>=from && b.end<=to && b.start<b.end &&
      (b.end-b.start)%MIN===0, 'This slot has expired or is invalid. Rebuild the plan.');
    const d=date(b.start,s.zone), win=windowFor(s,d);
    assert(s.days.includes(d.weekday)&&b.start>=win.start&&b.end<=win.end,'Outside working hours.');
    assert((!t.earliest||b.start>=t.earliest)&&(!t.due||t.soft||b.end<=t.due),'Outside task dates.');
    const others=existing.concat(accepted);
    const padded={start:b.start-(s.gap+(b.before||0))*MIN,end:b.end+(s.gap+(b.after||0))*MIN};
    assert(!others.some(e=>overlap(e,padded)),'Conflict with a busy event or required break.');
    const used=others.filter(e=>e.task&&date(e.workStart??e.start,s.zone).hasSame(d,'day'))
      .reduce((n,e)=>n+(e.workMinutes??len(e)),0);
    assert(used+len(b)<=s.cap,'Above the daily work limit.');
    if(!balances.has(t.id))balances.set(t.id,taskBalance(db,t,now));
    const left=remaining(t,balances,accepted);
    assert(len(b)<=left && (t.split ? len(b)>=Math.min(t.chunk,left) &&
      (len(b)===left||left-len(b)>=t.chunk) : len(b)===left),'Check allowed block size.');
    if(t.depends && !tasks.get(t.depends)?.done) {
      const dep=tasks.get(t.depends);
      assert(dep,'Missing prerequisite.');
      if(!balances.has(dep.id))balances.set(dep.id,taskBalance(db,dep,now));
      const previous=db.events.concat(accepted).filter(e=>e.task===dep.id && e.end>now);
      assert(previous.length && !remaining(dep,balances,accepted) &&
        previous.every(e=>e.end<=b.start),'Schedule the prerequisite first.');
    }
    checkFollowers(db,b,now);
    accepted.push(b);
  }
}

export function plan(db,now,days=7,strategy='deadline',only=null) {
  assert(Number.isInteger(days)&&days>=1&&days<=28,'Choose one to 28 days.');
  const s=db.settings, today=date(now,s.zone).startOf('day'), from=+today, to=+today.plus({days});
  const busyTimes=busy(db,from,to);
  const spans=[],loads=new Map(), blocks=[], missing=[];
  for(let i=0;i<days;i++) {
    const d=today.plus({days:i});
    if(!s.days.includes(d.weekday))continue;
    const win=windowFor(s,d), iso=d.toISODate();
    let cursor=Math.max(Math.ceil((now+MIN)/(5*MIN))*5*MIN,win.start);
    let load=0;
    for(const b of busyTimes) {
      if(b.task && date(b.workStart,s.zone).toISODate()===iso)load+=b.workMinutes;
      if(b.end+s.gap*MIN<=cursor||b.start-s.gap*MIN>=win.end)continue;
      const edge=Math.min(b.start-s.gap*MIN,win.end);
      if(edge>cursor)spans.push({start:cursor,end:edge,iso});
      cursor=Math.max(cursor,ceil(b.end+s.gap*MIN));
    }
    if(cursor<win.end)spans.push({start:cursor,end:win.end,iso});
    loads.set(iso,load);
  }
  const balances=new Map(),tasks=new Map(db.tasks.map(t=>[t.id,t]));
  for(const t of db.tasks)balances.set(t.id,{spent:0,booked:0,left:t.minutes});
  for(const a of db.sessions)if(balances.has(a.task))balances.get(a.task).left-=a.minutes;
  for(const a of db.events)if(a.task&&a.end>now)balances.get(a.task).left-=len(a);
  const cap=[...loads].reduce((sum,[iso,load])=>sum+Math.max(0,Math.min(s.cap-load,
    spans.filter(x=>x.iso===iso).reduce((n,e)=>n+len(e),0))),0);
  const deadline=t=>t.due||Infinity;
  const priority=(a,b)=>b.priority-a.priority;
  const queue=db.tasks.filter(t=>!t.done&&(!only||only===t.id)&&balances.get(t.id).left>0)
    .sort((a,b)=>(strategy==='priority'?priority(a,b):0)||deadline(a)-deadline(b)||priority(a,b)||a.id.localeCompare(b.id));
  const latest=new Map();
  for(const e of db.events)if(e.task&&e.end>now){
    const t=tasks.get(e.task);
    if(t?.depends&&!t.done)latest.set(t.depends,Math.min(e.start,latest.get(t.depends)??Infinity));
  }
  const processed=new Set();
  function schedule(t) {
    if(processed.has(t.id))return;
    processed.add(t.id);
    let earliest=Math.max(now,t.earliest||0);
    const dep=tasks.get(t.depends);
    if(dep&&!dep.done) {
      if(!only&&balances.get(dep.id).left>0)schedule(dep);
      const prev=db.events.concat(blocks).filter(e=>e.task===dep.id&&e.end>now);
      if(!prev.length||remaining(dep,balances,blocks)) {
        missing.push({task:t.id,minutes:balances.get(t.id).left,reason:'Waiting for '+dep.title});return;
      }
      earliest=Math.max(earliest,...prev.map(e=>e.end));
    }
    let left=balances.get(t.id).left;
    const limit=Math.min(t.soft?Infinity:deadline(t),latest.get(t.id)??Infinity);
    while(left>0) {
      let best=null;
      for(const slot of spans) {
        let start=ceil(Math.max(earliest,slot.start));
        if(strategy==='focus' && s.focusTime==='afternoon') {
          const noon=wall(slot.iso+'T12:00',s.zone,'earlier');
          const room=Math.min(slot.end,limit)-noon;
          if(noon>start&&room>=Math.min(left,s.cap-loads.get(slot.iso))*MIN) start=noon;
        }
        const end=Math.min(slot.end,limit);
        const room=Math.min(Math.floor((end-start)/MIN),s.cap-loads.get(slot.iso));
        const minimum=t.split?Math.min(t.chunk,left):left;
        if(room<minimum)continue;
        let take=Math.min(left,room);
        if(t.split&&take<left&&left-take<t.chunk)take=left-t.chunk;
        if(take<minimum)continue;
        const energy=(date(start,s.zone).hour<12)===(s.focusTime==='morning');
        const late=t.due && start+take*MIN>t.due;
        const cost=(late?1e13:0)+(strategy==='balance'?loads.get(slot.iso)*86400000:0)
          +(strategy==='focus'&&!energy?86400000:0)+start;
        if(!best||cost<best.cost)best={slot,start,take,cost,late};
      }
      if(!best)break;
      const {slot,start,take,late}=best,end=start+take*MIN;
      blocks.push({start,end,task:t.id,reason:late?'After soft deadline':
        strategy==='balance'?'Balance workload':strategy==='focus'?'Focus preference':strategy==='priority'?'Priority first':'Earliest fit'});
      const old=slot.start;
      slot.start=end+s.gap*MIN;
      if(old<start-s.gap*MIN)spans.push({start:old,end:start-s.gap*MIN,iso:slot.iso});
      loads.set(slot.iso,loads.get(slot.iso)+take);
      left-=take;
    }
    if(left>0)missing.push({task:t.id,minutes:left,reason:latest.has(t.id)&&latest.get(t.id)===limit?
      'Move dependent work later first':t.due&&!t.soft&&t.due<=to?'No legal slot before deadline':'No matching work window in this horizon'});
  }
  for(const t of queue)schedule(t);
  blocks.sort((a,b)=>a.start-b.start);
  validatePlan(db,blocks,now,from,to);
  return {revision:db.revision,from,to,now,blocks,missing,capacity:cap,days,strategy};
}

export function applyPlan(db,draft,blocks,now) {
  assert(db.revision===draft.revision && blocks.length,'Calendar changed. Rebuild your proposal.');
  assert(blocks.every(b=>draft.blocks.includes(b)),'Invalid proposal selection.');
  validatePlan(db,blocks,now,draft.from,draft.to);
  for(const b of blocks) {
    const t=db.tasks.find(t=>t.id===b.task);
    db.events.push({id:uid(),title:t.title,task:t.id,start:b.start,end:b.end,
      zone:db.settings.zone,cal:'focus',status:'busy',repeat:'none',reminder:-1});
  }
}

export function laterSlot(db,id,now) {
  const block=db.events.find(e=>e.id===id);
  assert(block?.task&&block.start>now,'Choose a future work block.');
  const t=db.tasks.find(x=>x.id===block.task);
  const others=db.events.filter(e=>e.id!==id);
  const next=block.end+db.settings.gap*MIN;
  const sandbox={...db,events:others,tasks:db.tasks.map(x=>x===t?{...t,
    minutes:t.minutes-taskBalance(db,t,now).left,split:false,earliest:next}:x)};
  assert(!t.done&&taskBalance(db,t,now).spent+taskBalance(db,t,now).booked<=t.minutes,'Check this task’s remaining estimate.');
  const p=plan(sandbox,now,28,'deadline',block.task);
  const slot=p.blocks[0];
  assert(slot&&len(slot)===len(block),'No later slot of this length fits in the next 28 days.');
  const patch={...block,start:slot.start,end:slot.end};
  validatePlan({...db,events:others},[patch],now,p.from,p.to);
  return patch;
}
export function checkFollowers(db,patch,now){
  const children=new Set(db.tasks.filter(t=>t.depends===patch.task&&!t.done).map(t=>t.id));
  assert(!db.events.some(e=>children.has(e.task)&&e.start<patch.end&&e.end>now),
    'Move dependent work later first.');
}
