import { date, wall, day, assert, uid } from './domain.mjs';

const token={day:'DAILY',week:'WEEKLY',month:'MONTHLY',year:'YEARLY'};
const zones={'Eastern Standard Time':'America/New_York','Pacific Standard Time':'America/Los_Angeles',
  'Central Standard Time':'America/Chicago','Mountain Standard Time':'America/Denver','GMT Standard Time':'Europe/London'};
function local(prop, fallback) {
  const value=prop.getFirstValue().toString();
  const zone=value.endsWith('Z')?'UTC':prop.getParameter('tzid')||fallback;
  const z=Object.hasOwn(zones,zone)?zones[zone]:zone;
  assert(day('2025-01-01',z).isValid,'Unknown time zone');
  return {zone:z,iso:value.slice(0,10),all:prop.type==='date',
    ms:prop.type==='date'?+day(value,z):wall(value.replace(/Z$/,''),z,'earlier')};
}

export function preview(ICAL,text,db) {
  assert(text.length<=2_000_000 && (text.match(/BEGIN:/ig)||[]).length<=6000,'This file is too large.');
  const parsed=new ICAL.Component(ICAL.parse(text.replace(/^\uFEFF/,'')));
  assert(parsed.name==='vcalendar','Choose a valid iCalendar file.');
  const events=parsed.getAllSubcomponents('vevent');
  const warnings=[], rows=[], known=new Map(db.events.filter(e=>e.source).map(e=>[e.source,e]));
  const stops=new Map((db.importStops||[]).map(x=>[x.source,x]));
  const keys=new Set();
  let skipped=0;
  for(const v of events) {
    try {
      const get=k=>v.getFirstPropertyValue(k);
      const field=k=>v.getFirstProperty(k);
      const identity=get('uid');
      assert(identity && identity.length<=512,'Missing or invalid UID');
      const recurrence=field('recurrence-id');
      const rec=recurrence?local(recurrence,db.settings.zone):null;
      const source=JSON.stringify([identity,rec?.iso||'']);
      assert(!keys.has(source),'Duplicate identifier in file');
      keys.add(source);
      const old=known.get(source);
      const seq=Number(get('sequence')||0);
      const stamp=get('dtstamp')?.toString()||'';
      assert(Number.isSafeInteger(seq)&&seq>=0,'Invalid sequence');
      const stop=stops.get(source),series=rec&&stops.get(JSON.stringify([identity,'']));
      if([stop,series].some(x=>x&&(x.seq>seq||x.seq===seq&&x.stamp>=stamp))||
        old&&(old.seq>seq||old.seq===seq&&old.stamp>stamp)){skipped++;continue;}
      const canceled=String(get('status')).toUpperCase()==='CANCELLED'||String(parsed.getFirstPropertyValue('method')).toUpperCase()==='CANCEL';
      if(canceled){
        rows.push({remove:true,source,uid:identity,rec:rec?.iso,seq,stamp,title:old?.title||get('summary')||'Canceled entry'});
        continue;
      }
      assert(field('dtstart'),'Missing start');
      const begin=local(field('dtstart'),db.settings.zone);
      const end=field('dtend')?local(field('dtend'),begin.zone):null;
      const dur=get('duration')?.toSeconds()||0;
      if(begin.all&&dur)assert(dur%86400===0,'All-day duration must consist of complete days');
      const finish=end?.ms??(dur?(begin.all?+date(begin.ms,begin.zone).plus({days:dur/86400}):begin.ms+dur*1000):begin.all?+date(begin.ms,begin.zone).plus({days:1}):begin.ms);
      assert(finish>begin.ms && (!end||begin.all===end.all),'Invalid or missing duration');
      assert(!field('rdate')&&!field('exrule')&&v.getAllProperties('rrule').length<=1,'Unsupported recurrence dates');
      const ev={id:old?.id||uid(),source,uid:identity,rec:rec?.iso,seq,stamp,cal:'inbound',
        title:String(get('summary')||'Untitled').slice(0,240),zone:begin.zone,start:begin.ms,end:finish,
        notes:String(get('description')||'').slice(0,8000),location:String(get('location')||'').slice(0,500),
        status:get('transp')==='TRANSPARENT'?'free':'busy',repeat:'none',reminder:-1,excluded:[]};
      if(begin.all){ev.day=begin.iso;ev.endDay=end?.iso||date(finish,begin.zone).toISODate();}
      if(!begin.all&&!field('dtstart').getParameter('tzid') && begin.zone!=='UTC')
        warnings.push('Floating times use '+begin.zone+'.');
      const r=get('rrule');
      if(r) {
        const parts=r.parts||{};
        const by=parts.BYDAY||[];
        assert(Object.keys(parts).every(k=>k==='BYDAY'),'Advanced repeat pattern');
        ev.repeat=Object.keys(token).find(k=>token[k]===r.freq);
        if(by.length===5 && [...by].sort().join(',')==='FR,MO,TH,TU,WE' && r.interval===1 &&
          ['DAILY','WEEKLY'].includes(r.freq))ev.repeat='weekdays';
        else assert(!by.length || (r.freq==='WEEKLY' && by.length===1 &&
          by[0]===date(begin.ms,begin.zone).setLocale('en').toFormat('ccc').slice(0,2).toUpperCase()),'Multiple or ordinal weekdays');
        assert(ev.repeat,'Unsupported frequency');
        ev.every=r.interval;
        ev.count=r.count;
        if(r.until) {
          const val=r.until.toString();
          const until=day(val,begin.zone);
          ev.until=(val.length>10&&until.toFormat('HH:mm:ss')<date(begin.ms,begin.zone).toFormat('HH:mm:ss')?
            until.minus({days:1}):until).toISODate();
        }
      }
      for(const p of v.getAllProperties('exdate')) for(const x of p.getValues())
        ev.excluded.push(day(x.toString(),begin.zone).toISODate());
      if(old&&JSON.stringify(old)===JSON.stringify(ev)){skipped++;continue;}
      rows.push(ev);
    } catch(err) {skipped++;warnings.push(err.message||'Unsupported entry');}
  }
  if(parsed.getAllSubcomponents('vtodo').length)warnings.push('Task entries were skipped.');
  return {rows,warnings:[...new Set(warnings)].slice(0,10),skipped,base:db.revision};
}

export function importRows(db,staging) {
  assert(db.revision===staging.base,'Calendar changed. Preview the file again.');
  if(!db.calendars.some(c=>c.id==='inbound'))
    db.calendars.push({id:'inbound',name:'Imported',visible:true,blocking:true,color:'#bd5e37'});
  const records=new Map(staging.rows.map(e=>[e.source,e]));
  db.importStops??=[];
  for(const row of staging.rows) {
    if(row.remove) {
      db.importStops=db.importStops.filter(x=>x.source!==row.source);
      db.importStops.push({source:row.source,seq:row.seq,stamp:row.stamp,rec:row.rec,uid:row.uid});
    } else {
      const stop=db.importStops.find(x=>x.source===row.source);
      if(stop && (row.seq<stop.seq||row.seq===stop.seq&&row.stamp<=stop.stamp))records.delete(row.source);
      else if(stop) db.importStops=db.importStops.filter(x=>x!==stop);
    }
  }
  const removed=new Set(staging.rows.filter(e=>e.remove&&!e.rec).map(e=>e.uid));
  db.events=db.events.filter(e=>!records.has(e.source)&&!(e.source&&removed.has(e.uid)));
  for(const row of staging.rows)if(removed.has(row.uid)&&row.rec)records.delete(row.source);
  db.events.push(...[...records.values()].filter(e=>!e.remove));
  const parents=new Map(db.events.filter(e=>e.source&&!e.rec).map(e=>[e.uid,e]));
  for(const e of [...db.events,...db.importStops])if(e.rec&&parents.has(e.uid)){
    const x=parents.get(e.uid);
    if(!x.excluded.includes(e.rec))x.excluded.push(e.rec);
  }
}

const esc=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[;,]/g,x=>'\\'+x);
const stamp=d=>d.toFormat("yyyyMMdd'T'HHmmss");
function fold(line) {
  const encoder=new TextEncoder();
  let n=0,out='';
  for(const c of line) {
    const size=encoder.encode(c).length;
    if(n+size>75){out+='\r\n ';n=1;}
    out+=c;n+=size;
  }
  return out;
}
export function exportCalendar(events,now,{sequence=0,utc=false}={}) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Scheduler//EN','CALSCALE:GREGORIAN'];
  for(const e of events) {
    const z=utc&&e.repeat==='none'?'UTC':e.zone;
    const start=date(e.start,z),end=date(e.end,z);
    const timePart=z==='UTC'?':':';TZID='+z+':';
    const suffix=z==='UTC'?'Z':'';
    lines.push('BEGIN:VEVENT','UID:'+esc(e.uid||e.id+'@scheduler.local'),'DTSTAMP:'+stamp(date(now,'UTC'))+'Z','SUMMARY:'+esc(e.title));
    if(sequence)lines.push('SEQUENCE:'+sequence);
    if(e.day)lines.push('DTSTART;VALUE=DATE:'+e.day.replaceAll('-',''),'DTEND;VALUE=DATE:'+e.endDay.replaceAll('-',''));
    else lines.push('DTSTART'+timePart+stamp(start)+suffix,'DTEND'+timePart+stamp(end)+suffix);
    if(e.location)lines.push('LOCATION:'+esc(e.location));
    if(e.notes)lines.push('DESCRIPTION:'+esc(e.notes));
    if(e.status==='free')lines.push('TRANSP:TRANSPARENT');
    if(e.repeat!=='none'){
      let r=e.repeat==='weekdays'?'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR':'FREQ='+token[e.repeat];
      if(e.every>1)r+=';INTERVAL='+e.every;
      if(e.until)r+=';UNTIL='+(e.day?e.until.replaceAll('-',''):stamp(day(e.until,z).endOf('day').toUTC())+'Z');
      else if(e.count)r+=';COUNT='+e.count;
      lines.push('RRULE:'+r);
      for(const x of e.excluded||[])lines.push(e.day?'EXDATE;VALUE=DATE:'+x.replaceAll('-',''):
        'EXDATE'+timePart+x.replaceAll('-','')+'T'+start.toFormat('HHmmss')+suffix);
    }
    if(e.reminder>=0){
      const minutes=(e.day?540:0)-e.reminder;
      lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+esc(e.title),
        'TRIGGER:'+(minutes<0?'-':'')+'PT'+Math.abs(minutes)+'M','END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  return [...lines,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
