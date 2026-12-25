import {S,$,$$,h,ico,icon,btn,field,dialog,confirmAction,actions,toast,icons,host,bridge} from './common.mjs';
import {note,inSample,hasOwn} from './host.mjs';
import {DT,verify} from './domain.mjs';
import {exportCalendar} from './calendar-file.mjs';
import {sampleWeek} from './sample.mjs';
import {HOME_PAGE,SIGN_IN_ADDRESS} from './settings.mjs';

const small=()=>innerWidth<=775,DAY=86400000;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let installer=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;});

/* The way back to all the apps, and the account. Both are absent unless settings.mjs names an address. */
host.home=()=>HOME_PAGE?`<a class="allApps" href="${h(HOME_PAGE)}" aria-label="All apps" title="All apps"><svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="2.5" y="2.5" width="6.4" height="6.4" rx="1.8"/><rect x="11.1" y="2.5" width="6.4" height="6.4" rx="1.8"/><rect x="2.5" y="11.1" width="6.4" height="6.4" rx="1.8"/><rect x="11.1" y="11.1" width="6.4" height="6.4" rx="1.8" opacity=".45"/></svg></a>`:'';
const slot=document.createElement('div');
host.account=()=>SIGN_IN_ADDRESS?'<div class="account"></div>':'';
host.drawn=()=>$('.account')?.append(slot);
if(SIGN_IN_ADDRESS){
  document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:'login.css'}));
  import('./login.js').then(({mountLogin})=>mountLogin({app:'scheduler',name:'Scheduler',api:SIGN_IN_ADDRESS,slot})).catch(()=>{});
}
addEventListener('beforeunload',e=>{if($('dialog[open][data-touched]'))e.preventDefault();});

/* Hooks */
host.tabs=()=>`<nav class="tabs5" aria-label="Main">${[['today','Today','sun'],['calendar','Calendar','calendar-days'],['+'],['tasks','Tasks','list-checks'],['planner','Planner','wand-sparkles']]
  .map(([id,label,pic])=>id==='+'?icon('newmenu','plus','Create','','primary'):
    `<button type="button" data-act="view" data-id="${id}" class="${S.view===id?'active':''}" ${S.view===id?'aria-current="page"':''}>${ico(pic,21)}<span>${label}</span></button>`).join('')}</nav>`;
host.notice=()=>inSample()?`<div class="notice"><span class="grow"><strong>Sample week.</strong> Everything here is invented. Try anything.</span>${btn('leaveSample','Start my own','','textbtn')}</div>`:'';
const changes=()=>Number(note.get('changes')||0);
const backupAge=()=>{const at=Number(note.get('backup')||0);return at?Math.floor((Date.now()-at)/DAY):null;};
host.todayNotice=()=>{
  if(inSample()||!changes()||Date.now()<Number(note.get('later')||0))return '';
  const age=backupAge(),since=Number(note.get('since')||Date.now());
  if(age===null?changes()<10&&Date.now()-since<7*DAY:age<7)return '';
  return `<div class="notice soft">${ico('archive',20)}<span class="grow"><strong>${age===null?'No backup yet.':'Your last backup is '+age+' days old.'}</strong>
    If this browser’s data is cleared, the calendar goes with it.</span>${btn('later','Later','','plain','backup')}${btn('backup','Back up now','','tint')}</div>`;
};
host.settingRows=setting=>setting('Keep it safe here',standalone()?'Installed on this device':'Install it, and see whether this browser keeps your data','keep','hard-drive')+
  (inSample()?setting('Start my own calendar','Leave the sample','leaveSample','log-out'):setting('Look at the sample week','An invented calendar, kept apart from yours','openSample','flask-conical')+
  setting('Erase everything','Delete this calendar from this browser','eraseAll','trash-2'));
host.lockHelp=()=>btn('forgot','Forgot the passphrase?','','link');
host.reminderHelp=existing=>`<p class="hint reminderHelp">Rings only while Scheduler is open.${existing?' '+btn('copyOut','Copy to a calendar that can ring','calendar-arrow-up','link',existing.id):''}</p>`;
Object.defineProperty(host.words,'backup',{get:()=>{
  if(inSample())return 'Only for your own calendar';
  const age=backupAge();
  return (age===null?'None yet':age===0?'Last one today':'Last one '+age+(age===1?' day':' days')+' ago')+(changes()?' · '+changes()+(changes()===1?' change':' changes')+' since':'');
}});
host.alarmExtra=()=>{
  if(!('Notification' in window))return '<p class="hint">This browser can only show them inside the page.</p>';
  if(Notification.permission==='denied')return '<p class="hint">Alerts outside the page are blocked in this browser’s site settings.</p>';
  if(Notification.permission==='granted'&&note.get('alerts')!=='0')return btn('alertsOff','Turn off alerts outside this page','bell-off','outline');
  return btn('alertsOn','Show alerts outside this page','bell-ring','tint');
};

host.shareAgain=share=>new Promise(resolve=>{
  let done=false;
  const d=dialog('Your file is ready','<p>Choose Save to Files, or send it somewhere you trust.</p>','Save file',async()=>{done=await share();});
  d.addEventListener('close',()=>resolve(done));
});

/* Actions */
actions.alertsOn=async(_,b)=>{
  const answer=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(answer==='granted')note.set('alerts',1);
  b.closest('dialog').close();actions.alerts();
  toast(answer==='granted'?'Alerts are on while Scheduler is open':'This browser did not allow alerts');
};
actions.alertsOff=(_,b)=>{note.set('alerts',0);b.closest('dialog').close();actions.alerts();};
function laterBoth(id,b){
  if(id!=='backup')return sharedLater(id,b);
  note.set('later',Date.now()+3*DAY);S.render();
}
let sharedLater;
actions.copyOut=async id=>{
  const e=S.db.events.find(x=>x.id===id);
  if(!e)throw Error('Save the event first.');
  if(!await bridge('export',{name:'scheduler-event.ics',text:exportCalendar([e],Date.now(),{sequence:S.db.revision,utc:true})}))return;
  toast('Open the saved file to add it to your other calendar. It is a copy, so later changes stay here.');
};
actions.openSample=async()=>{
  const db=sampleWeek(DT.now());
  await bridge('sample',{json:JSON.stringify(db)});
  note.set('sample',1);location.reload();
};
actions.leaveSample=()=>{note.set('sample',null);note.set('started',1);location.reload();};
actions.eraseAll=()=>{
  const d=dialog('Erase everything',`<p>This deletes every event, task, note and attachment from this browser, including the earlier version. It cannot be undone. Files you saved, such as backups, are not touched.</p>
    ${field('Type ERASE to confirm','word','','text','required autofocus autocomplete="off" autocapitalize="characters"')}`,'Erase',async f=>{
    if(f.word.trim().toUpperCase()!=='ERASE')throw Error('Type ERASE to confirm.');
    await bridge('erase');note.set('started',null);location.reload();
  });
  $('[type=submit]',d).classList.replace('primary','dangerSolid');
};
actions.keep=async()=>{
  const kept=await navigator.storage?.persisted?.().catch(()=>false);
  const ios=/iphone|ipad/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  dialog('Keep it safe here',`<div class="fact">${ico(kept?'circle-check':'circle-alert')}<p>${kept?'This browser has agreed not to clear the calendar by itself.':'This browser may clear the calendar by itself, for example when the device is short of space. Safari does it after seven days of use without opening this page, unless the app is installed.'}</p></div>
    <div class="fact">${ico(standalone()?'circle-check':'smartphone')}<p>${standalone()?'Scheduler is installed on this device.':'Installing gives it its own window and icon, and helps browsers keep the data. '+(installer?'':ios?'In Safari, open the Share menu and choose Add to Home Screen.':'Look for Install in this browser’s menu.')}</p></div>
    <div class="fact">${ico('archive')}<p>Neither replaces a backup.${inSample()?'':' '+h(host.words.backup)+'.'}</p></div>
    <div class="row wrapRow">${!kept&&navigator.storage?.persist?btn('persist','Ask to keep it','','outline'):''}${!standalone()&&installer?btn('install','Install','download','primary'):''}${inSample()?'':btn('backup','Back up now','archive','tint')}</div>`);
};
actions.persist=async(_,b)=>{
  const ok=await navigator.storage.persist();b.closest('dialog').close();
  toast(ok?'This browser will keep your calendar':'This browser did not agree. Installing the app may help.');
};
actions.install=async(_,b)=>{const p=installer;installer=null;b.closest('dialog').close();await p.prompt();};

/* Opening a backup when there is no usable calendar */
actions.openBackup=(_,b)=>{
  b?.closest('dialog')?.close();
  dialog('Restore a backup',`<p>Enter the passphrase of the backup, then choose the .sched file. Backups from the Windows app work too.</p>
    ${field('Passphrase','secret','','password','autocomplete="off" minlength="12" maxlength="512" autofocus required')}`,'Choose file',async f=>{
    const json=await bridge('restore',{secret:f.secret});
    if(!json)return false;
    const db=verify(JSON.parse(json));
    if(!await confirmAction('Open this backup?',db.events.length+' events and '+db.tasks.length+' tasks will be the calendar in this browser. What is saved here now is replaced. Set a passphrase again afterwards if you want one.','Open backup'))return false;
    await adopt(json);
  });
};
async function adopt(json){await bridge('adopt',{json});note.set('sample',null);note.set('started',1);location.reload();}
actions.forgot=()=>dialog('Forgot the passphrase?',`<p>Nobody can reset it, and there is no way in without it. If you have a backup with a different passphrase, open that. Otherwise the only choice is to erase this calendar and start again.</p>
  <div class="stack">${btn('openBackup','Restore a backup','archive-restore','outline')}${btn('eraseAll','Erase and start again','trash-2','danger')}</div>`);
host.broken=error=>{
  if(error.message==='Locked')return false;
  const storage=/not letting/.test(error.message);
  $('#app').innerHTML=`<div class="locked"><div>${ico('triangle-alert',34)}<h1>Scheduler could not open</h1>
    <p>${h(storage?error.message:'The saved calendar could not be read. Nothing has been changed or deleted.')}</p>
    ${storage?btn('retry','Try again','refresh-cw','primary'):`${btn('usePrevious','Open the earlier version','history','primary')}${btn('openBackup','Restore a backup','archive-restore','outline')}
    ${btn('eraseAll','Erase and start again','trash-2','danger')}<small>${h(error.message)}</small>`}</div></div>`;
  icons();return true;
};
actions.retry=()=>location.reload();
actions.usePrevious=async()=>{const json=await bridge('previous');verify(JSON.parse(json));await adopt(json);};

/* First visit */
function welcome() {
  const block=(top,height,color,label)=>`<i style="top:${top}%;height:${height}%;--c:${color}">${label}</i>`;
  $('#app').className='';
  $('#app').innerHTML=`<main class="welcome"><div class="intro">
    <div class="brandMark">${host.home()}${ico('calendar-check-2',24)}<strong>Scheduler</strong><span class="grow"></span>${host.account()}</div>
    <h1>See what fits before you say yes.</h1>
    <p class="lead">Put appointments and unfinished work in one week. Scheduler shows where the work can go, and you decide.</p>
    <div class="row wrapRow">${btn('openSample','Look at a sample week','','primary')}${btn('begin','Start my own','','outline')}</div>
    <ul><li>${ico('lock-keyhole',17)}<span>Everything stays in this browser. ${SIGN_IN_ADDRESS?'An account is never needed, and the calendar is never sent.':'No account, nothing sent.'}</span></li>
    <li>${ico('archive',17)}<span>Clearing the browser’s data deletes it, so save a backup now and then.</span></li>
    <li>${ico('bell',17)}<span>Reminders ring only while it is open. Keep your phone’s calendar for alarms.</span></li></ul>
    ${btn('openBackup','I have a backup','','link')}</div>
    <div class="picture" aria-hidden="true">${[['Mon',block(8,14,'#158577','Check-in')+block(30,34,'#2874c7','Report')],['Tue',block(18,20,'#158577','Seminar')+block(46,22,'#2874c7','Reading')],
      ['Wed',block(6,26,'#2874c7','Report')+block(40,16,'#6554db','Lunch')+block(64,20,'#2874c7','Report')]].map(([d,b])=>`<div><b>${d}</b><span>${b}</span></div>`).join('')}</div></main>`;
  icons();host.drawn();
}
actions.begin=()=>{note.set('started',1);$('#app').innerHTML='<div class="loading">Opening Scheduler…</div>';return launch();};

/* Starting */
let launched=false;
async function launch() {
  if(launched)return;launched=true;
  await import('./app.mjs');
  sharedLater=actions.later;actions.later=laterBoth;
  const go=actions.goto;
  actions.goto=(...a)=>{if(small())S.collapsed=true;go(...a);};
  const backup=actions.backup,password=actions.password;
  actions.backup=(...a)=>{if(inSample())throw Error('This is the sample. Start your own calendar to back it up.');a[1]?.closest('dialog')?.close();const d=backup();
    d.addEventListener('close',()=>{if(!S.locked&&!$('dialog[open]'))S.render();});return d;};
  actions.password=()=>{if(inSample())throw Error('This is the sample. Start your own calendar to protect it.');return password();};
  const signal=S.signal;
  S.signal=action=>{
    if(action==='restart')return location.reload();
    if(action==='changed')return refresh();
    signal(action);
  };
}
let waiting=false;
async function refresh() {
  if(S.locked||waiting)return;
  waiting=true;
  try{
    while(S.writing)await new Promise(r=>setTimeout(r,60));
    const data=await bridge('start');
    if(!data.json)return location.reload();
    S.db=verify(JSON.parse(data.json));S.secure=data.secure;S.previous=data.previous;S.undo=null;S.draft=null;
    const show=()=>{if(!S.locked&&!$('dialog[open]'))S.render();};
    const open=$$('dialog[open]');
    if(open.length)open.at(0).addEventListener('close',show);else show();
  }catch(e){if(e.message==='Locked')S.signal('locked');else throw e;}
  finally{waiting=false;}
}
document.addEventListener('click',e=>{if(e.target.id==='app'&&!S.collapsed&&innerWidth<925&&!S.locked){S.collapsed=true;S.render();}});
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
if(document.readyState==='complete')navigator.serviceWorker?.register('./sw.js').catch(()=>{});

try{
  if(inSample()||note.get('started')==='1'||await hasOwn())await launch();
  else welcome();
}catch(e){if(!host.broken(e))throw e;}
