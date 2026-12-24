import demo from './demo.js';
const $=(s,r=document)=>r.querySelector(s);
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(v===null||v===undefined||v===false)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v);}e.append(...kids.flat().filter(x=>x!==null&&x!==undefined&&x!==false));return e;};
const state={scenario:'morning',app:'a',count:null,note:false};
const view=()=>demo.scenarios.find(s=>s.id===state.scenario).view;
const cardOf={NoWindow:'NoWindow',Connections:'AppsConnected',Microphone:'MicrophoneApps',Startup:'StartupAdded'};

function lines(v) {
  return el('section',{class:'card lines'},el('h3',{},'In short'),el('ul',{},v.lines.map(l=>{
    const go=l.target==='App'&&l.app?()=>pick(l.app):cardOf[l.target]?()=>open(cardOf[l.target]):l.target==='Installed'?()=>$('.changes').scrollIntoView({block:'center'}):null;
    return el('li',{},go?el('button',{type:'button',onclick:go},l.text):el('p',{},l.text));
  })));
}
function changes(v) {
  return el('section',{class:'card changes'},el('h3',{},v.changes.length?v.changes.length+(v.changes.length===1?' change':' changes')+' to look at':'Changes'),
    v.changes.length?el('ul',{},v.changes.map(c=>el('li',{},el('details',{},el('summary',{},c.title),el('p',{},c.detail))))):el('p',{},v.nothing));
}
function counts(v) {
  return el('div',{class:'counts'},v.cards.map(c=>el('button',{type:'button',class:'count'+(c.count===null?' none':''),'data-kind':c.kind,'aria-expanded':String(state.count===c.kind),onclick:()=>open(state.count===c.kind?null:c.kind,true)},
    el('b',{},c.count===null?'No number':String(c.count)),el('span',{},c.title),el('small',{},c.note))));
}
function explain(v) {
  const c=v.cards.find(x=>x.kind===state.count);if(!c)return null;
  return el('section',{class:'card explain',id:'explain'},el('h3',{},c.title),c.behind?.length?el('ul',{class:'behind'},c.behind.map(b=>el('li',{},b))):null,el('p',{},c.how),
    c.limits.length?el('ul',{class:'limitsList'},c.limits.map(x=>el('li',{},x))):null);
}
function apps(v) {
  const a=v.apps.find(x=>x.id===state.app)||v.apps[0];if(!a)return null;
  return el('div',{class:'apps'},el('ul',{class:'card appList','aria-label':'Apps'},v.apps.map(x=>el('li',{},el('button',{type:'button','data-app':x.id,'aria-current':String(x===a),onclick:()=>pick(x.id,false)},x.name,el('small',{},x.state))))),
    el('section',{class:'card',id:'app','aria-label':a.name},el('h3',{},a.name,el('span',{class:'badge'},'Invented app')),el('div',{class:'tells'},el('strong',{},'What this tells you'),el('p',{},a.takeaway)),
      a.answers.map(q=>el('details',{class:'qa'},el('summary',{},el('small',{},q.q),el('strong',{},q.seen)),el('dl',{},
        q.means?[el('dt',{},'May mean'),el('dd',{},q.means)]:null,el('dt',{},'Can’t show'),el('dd',{},q.limits),el('dt',{},'You can'),el('dd',{},q.next+(q.path?' ('+q.path+')':''))))),
      a.days.length?[el('h3',{class:'sub'},'Days it connected'),el('ul',{class:'days'},a.days.map(d=>el('li',{class:d.connected?'yes':null},el('b',{},d.day),d.connected===null?'?':d.connected?'Yes':'No')))]:null,
      a.timeline.length?[el('h3',{class:'sub'},'The morning in order'),el('ol',{class:'timeline'},a.timeline.map(t=>el('li',{},el('time',{},t.time),el('span',{},t.text))))]:null,
      el('p',{class:'sub'},el('button',{type:'button',class:'plain',id:'noteButton','aria-expanded':String(state.note),onclick:()=>{state.note=!state.note;draw('#noteButton');}},state.note?'Hide the note':'Show the note you could give a helper')),
      state.note?el('div',{class:'note',tabindex:'0',role:'region','aria-label':'Note about '+a.name},a.note):null));
}
function draw(focus) {
  const s=demo.scenarios.find(x=>x.id===state.scenario),v=s.view;
  $('#when').textContent=v.day+' · '+v.checks;
  $('#stage').replaceChildren(s.id==='morning'?'':el('p',{class:'why',role:'status'},s.why),el('div',{class:'grid'},lines(v),changes(v),counts(v),explain(v),apps(v)));
  if(focus)$(focus)?.focus({preventScroll:true});
}
function open(kind,stay){state.count=kind;draw(kind?`[data-kind=${kind}]`:null);if(kind&&!stay)$('#explain')?.scrollIntoView({block:'center'});}
function pick(id,go=true){state.app=id;state.note=false;draw(`[data-app="${id}"]`);if(go)$('#app').scrollIntoView({block:'start'});}

const choose=$('#scenario');
choose.append(...demo.scenarios.map(s=>el('option',{value:s.id},s.id==='morning'?'Nothing is missing':s.title)));
choose.addEventListener('change',()=>{state.scenario=choose.value;state.count=null;state.note=false;draw();});
draw();

const names=$('#names'),box=$('#name');
function look() {
  const q=box.value.trim().toLowerCase().replace(/\.exe$/,'').replace(/\s+/g,'');
  if(!q)return names.replaceChildren();
  const hit=demo.glossary.filter(g=>(g.name.toLowerCase().replace(/\s+/g,'')+' '+g.file.toLowerCase()).includes(q));
  names.replaceChildren(hit.length?el('ul',{},hit.slice(0,6).map(g=>el('li',{},el('strong',{},g.name),' ',el('small',{},g.file),el('p',{},g.purpose),el('a',{href:g.source,rel:'noopener'},'Microsoft’s page')))):
    el('p',{},'Not in this short list. That says nothing about the program: most names are missing, because only those with a page by Microsoft were added.'),
    hit.length?el('p',{},el('small',{},'This describes what the program is for. It can’t check that the file on your PC is the real one. Read on '+demo.reviewed+'.')):'');
}
box.addEventListener('input',look);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
