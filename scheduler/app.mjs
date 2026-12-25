import {S,$,$$,actions,btn,ico,icons,h,field,handle,toast,unlock,clearView,settings,now,refreshAlarms,bridge,host} from './common.mjs';
import {sidebar,topbar,scheduleView,mountGrid} from './calendar.mjs';
import {timerBar,tick,todayView,tasksView,insightsView,plannerView,updateSelection} from './work.mjs';
import {preferences} from './preferences.mjs';
import './editors.mjs';

const pages={calendar:scheduleView,today:todayView,tasks:tasksView,insights:insightsView,planner:plannerView,settings:preferences};
let dateKey='',lastSignal=0,lastUserActivity=0;
function render(reset=false) {
  if(!S.db)return;
  const slot=$('.fc-timegrid-slots tr');
  const scroll=!reset&&slot?$('.fc-timegrid-body').closest('.fc-scroller').scrollTop/slot.getBoundingClientRect().height*900:undefined;
  const oldY=$('.page')?.scrollTop||0,sideY=$('aside')?.scrollTop||0;
  S.calendar?.destroy();S.calendar=null;
  const s=settings();
  document.documentElement.dataset.theme=s.theme;
  document.documentElement.dataset.density=s.density;
  const app=$('#app');
  app.className=S.collapsed?'collapsed':'';
  app.innerHTML=sidebar()+`<div class="workspace">${topbar()}${host.notice()}${pages[S.view]()}${timerBar()}${host.tabs()}</div>`;
  if(S.view==='calendar')mountGrid(scroll);
  if($('.page')&&!reset) $('.page').scrollTop=oldY;
  $('aside').scrollTop=sideY;
  if(S.view==='planner'){
    $('.planning').onchange=actions.changeOptions;
    if(S.draft){
      $('.page').addEventListener('change',e=>{if(e.target.name==='block')updateSelection();});
      updateSelection();
    }
  }
  if(S.view==='tasks')$('[name=projectFilter]').onchange=e=>{S.project=e.target.value;render();};
  icons();host.drawn();tick();
}
S.render=render;
actions.view=(name,b)=>{
  b?.closest('dialog')?.close();
  if(!Object.hasOwn(pages,name))return;
  if(innerWidth<925)S.collapsed=true;
  S.view=name;render(true);
};
function lockScreen(msg) {
  clearView();
  $('#app').innerHTML=`<div class="locked"><div>${ico('calendar-check-2',36)}<h1>Scheduler</h1>
    <p>${h(msg==='Locked'?'Your calendar is locked.':msg)}</p><form autocomplete="off">
    ${field('Vault passphrase','password','','password','required autocomplete="off"')}
    <button type="submit" class="primary">Unlock</button><p class="error" hidden></p></form>${host.lockHelp()}</div></div>`;
  icons();$('.locked input').focus();
  $('.locked form').onsubmit=async ev=>{
    ev.preventDefault();
    const p=ev.target.elements.password.value;ev.target.reset();
    try{await unlock(p);}catch(e){lockScreen(e.message);}
  };
}
S.signal=action=>{
  if(action==='locked')lockScreen('Locked');
  if(S.locked)return;
  if(action==='create')actions.event();
  if(action==='due'){
    if($('dialog[open]'))S.rang=true;else actions.alerts();
    refreshAlarms().catch(handle);
  }
};
document.addEventListener('keydown',ev=>{
  if(S.locked||$('dialog[open]')||ev.target.closest('input,select,textarea,[contenteditable]'))return;
  const k=ev.key.toLowerCase();
  const ctrl=ev.ctrlKey||ev.metaKey;
  const own=!ctrl&&!ev.altKey&&host.keys[ev.shiftKey&&k==='n'?'N':k];
  const cmd=ctrl?host.control[ev.shiftKey&&k==='n'?'N':k]:
    ev.altKey?'':own||{t:'jump',arrowleft:'prev',arrowright:'next','?':'shortcuts'}[k];
  const mode={d:'timeGridDay',w:'timeGridWeek',m:'dayGridMonth'}[k];
  if(cmd&&(ctrl||own||S.view==='calendar'||cmd==='shortcuts')){
    ev.preventDefault();Promise.resolve(actions[cmd]('')).catch(handle);
  } else if(mode&&S.view==='calendar'&&!ctrl&&!ev.altKey)actions.mode(mode);
});
for(const t of ['keydown','pointerdown','wheel'])document.addEventListener(t,()=>{
  if(S.secure&&!S.locked&&Date.now()-lastUserActivity>30000){
    lastUserActivity=Date.now();bridge('active').catch(()=>{});
  }
},{passive:true});
setInterval(()=>{
  if(S.locked)return;
  tick();
  const key=now().toISODate();
  if(key!==dateKey||Date.now()-lastSignal>3600000){
    if(dateKey&&key!==dateKey&&!$('dialog[open]'))render();
    if(dateKey)refreshAlarms().catch(handle);
    dateKey=key;lastSignal=Date.now();
  }
},1000);
let lastWidth=innerWidth;
window.addEventListener('resize',()=>{
  const changed=innerWidth!==lastWidth;lastWidth=innerWidth;
  if(!S.locked&&changed&&innerWidth<925&&!S.collapsed){S.collapsed=true;render();}
  S.calendar?.updateSize();
});
window.addEventListener('unhandledrejection',e=>handle(e.reason));
try {
  await unlock();
  if(S.test) {
    try {
      const suite=await import('./verify.mjs');
      await suite.run();
      await bridge('test',{name:'pass',result:'All interface checks passed'});
    }catch(e){await bridge('test',{name:'fail',result:e.message+'\n'+e.stack});}
  }
}catch(e){
  if(S.db){
    $('#app').innerHTML=`<div class="loading">${h(e.message)}</div>`;
    if(S.test)await bridge('test',{name:'fail',result:e.stack});
  }else if(!host.broken(e))lockScreen(e.message);
}
