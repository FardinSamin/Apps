import {sealed,checkSecret,deriveKey,seal,saltOf,open,LIMIT} from './seal.mjs';

const ID='scheduler';
let listener=()=>{}, vault=null, revision=0, idle=Date.now(), times=[], tab=crypto.randomUUID();
export const onSignal=fn=>{listener=fn;};
const channel='BroadcastChannel' in window?new BroadcastChannel(ID+':changes'):null;

export const note={
  get(k){try{return localStorage.getItem(ID+':'+k);}catch{return null;}},
  set(k,v){try{v===null?localStorage.removeItem(ID+':'+k):localStorage.setItem(ID+':'+k,String(v));}catch{}},
};
export const inSample=()=>note.get('sample')==='1';
const current=()=>inSample()?'sample':'current';

let connection;
const lost=()=>new Error('The browser lost its connection to storage. Nothing was changed. Try again. If that fails, copy what you typed, then close Scheduler fully and open it again.');
function database() {
  if(connection)return connection;
  const mine=connection=new Promise((resolve,reject)=>{
    let ask,late=false;
    const fail=e=>{if(connection===mine)connection=null;reject(e);};
    const blocked=()=>fail(new Error('This browser is not letting Scheduler save here. Private windows and strict settings can cause this.'));
    const timer=setTimeout(()=>{late=true;fail(lost());},8000);
    try{ask=indexedDB.open(ID+'-vault',1);}catch{clearTimeout(timer);return queueMicrotask(blocked);}
    ask.onupgradeneeded=()=>ask.result.createObjectStore('records');
    ask.onsuccess=()=>{
      clearTimeout(timer);
      const db=ask.result;
      if(late)return db.close();
      const drop=()=>{if(connection===mine)connection=null;};
      db.onversionchange=()=>{db.close();drop();};db.onclose=drop;
      resolve(db);
    };
    ask.onerror=()=>{clearTimeout(timer);if(ask.error?.name==='UnknownError')fail(lost());else blocked();};
    ask.onblocked=()=>{clearTimeout(timer);late=true;blocked();};
  });
  return mine;
}
async function transaction(mode) {
  for(let again=false;;again=true){
    const used=database(),db=await used;
    try{return db.transaction('records',mode,mode==='readwrite'?{durability:'strict'}:undefined);}
    catch(e){
      if(connection===used)connection=null;
      if(again)throw lost();
    }
  }
}
async function records(mode,work) {
  const t=await transaction(mode);
  return new Promise((resolve,reject)=>{
    const store=t.objectStore('records');
    let value,why;
    const stop=e=>{why=e;t.abort();};
    t.oncomplete=()=>resolve(value);
    t.onabort=()=>{
      const name=t.error?.name;
      if(!why&&name!=='QuotaExceededError')connection=null;
      reject(why||(name==='QuotaExceededError'?new Error('This device has no room left for Scheduler. Nothing was changed.'):
        name==='UnknownError'?lost():new Error('The browser could not save. Nothing was changed.')));
    };
    work(store,x=>{value=x;},stop);
  });
}
export const readRecord=key=>records('readonly',(s,done)=>{s.get(key).onsuccess=e=>done(e.target.result);});
export const hasOwn=async()=>!!await readRecord('current')||!!await readRecord('previous');

async function decode(record,secret) {
  if(!record.sealed)return record.data;
  if(secret!==undefined&&secret!==null){
    if(secret.length<12)throw new Error('That passphrase does not open this calendar.');
    const fresh=await deriveKey(secret,saltOf(record.data));
    let json;
    try{json=await open(record.data,fresh);}catch{throw new Error('That passphrase does not open this calendar.');}
    vault=fresh;
    return json;
  }
  if(!vault)throw new Error('Locked');
  try{return await open(record.data,vault);}catch{vault=null;throw new Error('Locked');}
}
async function start(secret) {
  const record=await readRecord(current());
  if(!record){
    if(!inSample()&&await readRecord('previous'))throw new Error('The saved calendar is missing, but an earlier version is here.');
    revision=0;vault=null;
    return {json:null,secure:false,previous:false};
  }
  const json=await decode(record,secret);
  if(!record.sealed)vault=null;
  revision=record.revision;idle=Date.now();
  return {json,secure:record.sealed,previous:!inSample()&&!!await readRecord('previous')};
}
async function save(json,password) {
  const sample=inSample(),next=JSON.parse(json).revision;
  if(password){checkSecret(password);if(sample)throw new Error('The sample cannot have a passphrase.');}
  const lockWith=password?await deriveKey(password):vault;
  const record=lockWith?{revision:next,sealed:true,data:await seal(json,lockWith)}:{revision:next,sealed:false,data:json};
  if(!password&&vault!==lockWith)throw new Error('Locked');
  await records('readwrite',(s,done,stop)=>{
    const key=current(),ask=s.get(key);
    ask.onsuccess=()=>{
      const old=ask.result;
      if((old?.revision??0)!==revision||next!==revision+1||!password&&old&&old.sealed!==record.sealed){
        setTimeout(()=>listener('changed'));
        return stop(new Error('Another tab saved first. Its changes are loaded now, so please do that again.'));
      }
      if(!sample){
        if(password)s.delete('previous');else if(old)s.put(old,'previous');
      }
      s.put(record,key);
    };
  });
  vault=lockWith;revision=next;idle=Date.now();
  channel?.postMessage({tab,sample});
  if(!sample){
    if(!note.get('since'))note.set('since',Date.now());
    note.set('changes',Number(note.get('changes')||0)+1);
    if(note.get('asked')!=='1'){note.set('asked',1);navigator.storage?.persist?.().catch(()=>{});}
  }
  return {secure:!!vault};
}
channel?.addEventListener('message',({data})=>{
  if(data.locked){if(vault){vault=null;listener('locked');}}
  else if(data.sample===inSample()||data.restart)listener(data.restart?'restart':'changed');
});
export const tellTabs=what=>channel?.postMessage({tab,...what});

function pick(accept) {
  return new Promise((resolve,reject)=>{
    const input=document.createElement('input');
    input.type='file';input.accept=accept;input.hidden=true;input.id='filePicker';
    const finish=fn=>{input.remove();fn();};
    input.addEventListener('cancel',()=>finish(()=>resolve(null)));
    input.addEventListener('change',()=>{
      const file=input.files[0];
      finish(()=>file?file.arrayBuffer().then(b=>resolve({name:file.name,bytes:new Uint8Array(b)}),()=>reject(new Error('The browser could not read that file.'))):resolve(null));
    });
    document.body.append(input);input.click();
  });
}
const apple=()=>navigator.standalone===true&&!!navigator.canShare;
export async function handOver(name,bytes,type='application/octet-stream') {
  if(!apple())return download(name,bytes,type);
  const data={files:[new File([bytes],name,{type})]};
  if(!navigator.canShare(data))return download(name,bytes,type);
  const share=()=>navigator.share(data).then(()=>true,e=>{if(e.name==='AbortError')return false;throw e;});
  try{return await share();}catch(e){if(e.name!=='NotAllowedError')throw e;return host.shareAgain(share);}
}
function download(name,bytes,type) {
  const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.hidden=true;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  return true;
}
function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
const stampDay=()=>{const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');};

export async function readBackup(file,secret) {
  if(file.bytes.length>LIMIT+65536)throw new Error('This file is too large to be a Scheduler backup.');
  if(!sealed(file.bytes)){
    let other;
    try{const x=JSON.parse(new TextDecoder().decode(file.bytes));other=x.app||x.id||x.appId;}catch{}
    other=typeof other==='string'&&other!==ID?other:/^([a-z-]+)-backup-/.exec(file.name)?.[1];
    throw new Error(other&&other!==ID?'This backup belongs to another app ('+other.slice(0,40)+'). Nothing was changed.':
      'This is not a Scheduler backup. Choose a file ending in .sched. Nothing was changed.');
  }
  checkSecret(secret);
  try{return await open(file.bytes,await deriveKey(secret,saltOf(file.bytes)));}
  catch{throw new Error('The passphrase is wrong, or the file is damaged. Nothing was changed.');}
}
const jobs={
  start:()=>start(), unlock:f=>start(f.secret), active:()=>{idle=Date.now();return true;},
  lock(){vault=null;tellTabs({locked:true});return true;},
  save:f=>save(f.json,f.password),
  alarms(f){times=f.times;return false;},
  async openIcs(){
    const f=await pick('.ics,text/calendar');
    if(!f)return null;
    if(f.bytes.length>2_000_000)throw new Error('This file is too large. Export a shorter period.');
    try{return new TextDecoder('utf-8',{fatal:true}).decode(f.bytes);}catch{throw new Error('This is not a readable calendar file.');}
  },
  async attach(){
    const f=await pick('');
    if(!f)return null;
    if(f.bytes.length>2_000_000)throw new Error('Too large');
    return {name:f.name,bytes:toBase64(f.bytes)};
  },
  saveFile:f=>handOver(f.name,Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0))),
  export:f=>handOver(f.name||'scheduler-calendar-'+stampDay()+'.ics',f.text,'text/calendar'),
  async backup(f){
    checkSecret(f.secret);
    if(!await handOver('scheduler-backup-'+stampDay()+'.sched',await seal(f.json,await deriveKey(f.secret))))return false;
    note.set('backup',Date.now());note.set('changes',0);note.set('later',null);
    return true;
  },
  async restore(f){const file=await pick('.sched');return file?readBackup(file,f.secret):null;},
  async previous(){const r=await readRecord('previous');if(!r)throw new Error('There is no earlier version.');
    try{return await decode(r);}catch{throw new Error('The earlier version needs the passphrase it was saved with.');}},
  async adopt(f){
    const db=JSON.parse(f.json);
    await records('readwrite',s=>{s.put({revision:db.revision,sealed:false,data:f.json},'current');});
    tellTabs({restart:true});return true;
  },
  async erase(){
    await records('readwrite',s=>{s.delete('current');s.delete('previous');});
    vault=null;for(const k of ['since','changes','backup','later','asked','alerts','install'])note.set(k,null);
    tellTabs({restart:true});return true;
  },
  async sample(f){await records('readwrite',s=>{s.put({revision:JSON.parse(f.json).revision,sealed:false,data:f.json},'sample');});return true;},
};
let queue=Promise.resolve();
export function bridge(cmd,fields={}) {
  const work=()=>jobs[cmd](fields);
  if(['openIcs','attach','restore','backup','export','saveFile'].includes(cmd))return Promise.resolve().then(work);
  const run=queue.then(work);queue=run.catch(()=>{});return run;
}

setInterval(()=>{
  const time=Date.now();
  if(vault&&time-idle>=15*60000){vault=null;listener('locked');}
  if(times.some(t=>t<=time)){
    times=times.filter(t=>t>time);
    alertNow();listener('due');
  }
},1000);
async function alertNow() {
  if(!('Notification' in window)||Notification.permission!=='granted'||note.get('alerts')==='0')return;
  const options={body:'A calendar reminder is due.',tag:ID+'-due',icon:'icon-192.png'};
  try{const r=await navigator.serviceWorker?.getRegistration();if(r?.active)return void r.showNotification('Scheduler',options);}catch{}
  try{new Notification('Scheduler',options);}catch{}
}

const small=()=>innerWidth<=775;
export const host={
  keys:{n:'event',N:'task','/':'search',c:'capture'}, control:{k:'search',z:'undo'},
  opening:view=>small()&&['timeGridWeek','workWeek','multiMonthYear','quarter'].includes(view)?'rolling':view,
  openingPage:()=>small()?'today':'calendar',
  notice:()=>'', todayNotice:()=>'', tabs:()=>'', settingRows:()=>'', lockHelp:()=>'', reminderHelp:()=>'', broken:()=>false,
  words:{
    where:'Calendars and tasks stay in this browser. There is no account.',
    open:'Not encrypted in this browser. Set a passphrase',
    sealed:'Passphrase set · locks after 15 idle minutes',
    vault:'Set a passphrase',
    footer:'Scheduler for the browser · Clearing this site’s data deletes the calendar. Only a backup brings it back.',
    backup:'One file with everything, including attachments',
    alarmState:()=>'Only while Scheduler is open',
    alarmHelp:(_,count)=>'Alerts ring only while Scheduler is open in this browser. A closed page cannot ring.'+(count?' '+count+' coming up in the next 60 days.':''),
    passphrase:'Scheduler locks after 15 idle minutes, and whenever the page is closed.',
    shortcuts:[['N','New event'],['Shift N','New task'],['C','Quick capture'],['/','Search and commands'],['Ctrl Z','Undo last edit'],
      ['T','Today'],['D / W / M','Day, week, month'],['← / →','Move back or forward'],['Esc','Close dialog']]
  }
};
