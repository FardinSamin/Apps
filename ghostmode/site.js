import demo from './demo.js';
import settings from './settings.js';
const $=(s,r=document)=>r.querySelector(s);
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(v===null||v===undefined||v===false)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k in e&&typeof v!=='string')e[k]=v;else e.setAttribute(k,v);}e.append(...kids.flat().filter(x=>x!==null&&x!==undefined&&x!==false));return e;};
const state={scenario:'morning',tab:'answer',app:'a',count:null,note:false};
const current=()=>demo.scenarios.find(s=>s.id===state.scenario);
const cardOf={NoWindow:'NoWindow',Connections:'AppsConnected',Microphone:'MicrophoneApps',Startup:'StartupAdded'};
const tabs=[['answer','Answer'],['apps','Each app'],['changes','Changes'],['numbers','Numbers']];

const more=q=>el('dl',{},q.means?[el('dt',{},'May mean'),el('dd',{},q.means)]:null,el('dt',{},'Can’t show'),el('dd',{},q.limits),el('dt',{},'You can'),el('dd',{},q.next+(q.path?' ('+q.path+')':'')));
function answer(v) {
  const quill=v.apps.find(a=>a.id==='a'),q=quill?.answers.find(x=>x.q==='Is it still running?');
  return [q?el('section',{class:'card asked'},el('p',{class:'q'},'Is Quill Notes still running?'),el('h3',{id:'said'},q.seen),more(q),el('button',{type:'button',class:'plain',onclick:()=>pick('a')},'More about Quill Notes')):null,
    el('section',{class:'card lines'},el('h3',{},'What GhostMode tells Robin, in short'),el('ul',{},v.lines.map(l=>{
      const go=l.target==='App'&&l.app?()=>pick(l.app):cardOf[l.target]?()=>number(cardOf[l.target]):l.target==='Installed'?()=>show('changes'):null;
      return el('li',{},go?el('button',{type:'button',onclick:go},l.text):el('p',{},l.text));
    })))];
}
const changes=v=>[el('section',{class:'card changes'},el('h3',{},v.changes.length?'What is different since the earlier checks':'Changes'),
  v.changes.length?el('ul',{},v.changes.map(c=>el('li',{},el('details',{class:'qa'},el('summary',{},el('strong',{},c.title)),el('p',{},c.detail))))):el('p',{},v.nothing))];
const numbers=v=>[el('div',{class:'counts'},v.cards.map(c=>{const on=state.count===c.kind;return el('section',{class:'card count'+(c.count===null?' none':''),'data-card':c.kind},
  el('button',{type:'button','data-kind':c.kind,'aria-expanded':String(on),onclick:()=>{state.count=on?null:c.kind;draw(`[data-kind=${c.kind}]`);}},el('b',{},c.count===null?'No number':String(c.count)),el('span',{},c.title,el('small',{},c.note))),
  on?el('div',{class:'explain'},c.behind?.length?el('ul',{class:'behind'},c.behind.map(b=>el('li',{},b))):null,el('p',{},c.how),c.limits.length?el('ul',{class:'limitsList'},c.limits.map(x=>el('li',{},x))):null):null);}))];
function apps(v) {
  const a=v.apps.find(x=>x.id===state.app)||v.apps[0];if(!a)return [el('p',{class:'card'},'No app could be named here.')];
  return [el('div',{class:'apps'},el('ul',{class:'card appList','aria-label':'Apps'},v.apps.map(x=>el('li',{},el('button',{type:'button','data-app':x.id,'aria-current':String(x===a),onclick:()=>pick(x.id)},x.name,el('small',{},x.state))))),
    el('section',{class:'card',id:'app','aria-label':a.name},el('h3',{},a.name),el('p',{class:'tells'},a.takeaway),
      a.answers.map(q=>el('details',{class:'qa'},el('summary',{},el('small',{},q.q),el('strong',{},q.seen)),more(q))),
      a.days.length?[el('h4',{},'Days it was seen connecting'),el('ul',{class:'days'},a.days.map(d=>el('li',{class:d.connected?'yes':null},el('b',{},d.day),d.connected===null?'?':d.connected?'Yes':'No')))]:null,
      a.timeline.length?[el('h4',{},'The morning in order'),el('ol',{class:'timeline'},a.timeline.map(t=>el('li',{},el('time',{},t.time),el('span',{},t.text))))]:null,
      el('button',{type:'button',class:'plain',id:'noteButton','aria-expanded':String(state.note),onclick:()=>{state.note=!state.note;draw('#noteButton');}},state.note?'Hide the note':'Show a note for someone who helps Robin'),
      state.note?el('div',{class:'note',tabindex:'0',role:'region','aria-label':'Note about '+a.name},a.note):null))];
}
const panels={answer,apps,changes,numbers};

const tablist=el('div',{class:'tabs',role:'tablist','aria-label':'What to look at'},tabs.map(([id,name])=>el('button',{type:'button',role:'tab',id:'tab-'+id,'aria-controls':'panel',onclick:()=>show(id)},name)));
tablist.addEventListener('keydown',e=>{
  const at=tabs.findIndex(t=>t[0]===state.tab),to={ArrowRight:at+1,ArrowLeft:at-1,Home:0,End:tabs.length-1}[e.key];
  if(to===undefined)return;e.preventDefault();show(tabs[(to+tabs.length)%tabs.length][0],true);
});
const panel=el('div',{id:'panel',role:'tabpanel',tabindex:'0'}),why=el('p',{id:'why',role:'status'});
const choose=el('select',{id:'scenario',onchange:()=>{state.scenario=choose.value;state.count=null;state.note=false;draw();}},demo.scenarios.map(s=>el('option',{value:s.id},s.id==='morning'?'Everything could be read':s.title)));
$('#stage').replaceChildren(tablist,panel,el('div',{class:'harder'},el('label',{for:'scenario'},'What does GhostMode say when it can’t read something? Choose a case.'),choose,why));

function draw(focus) {
  const s=current(),v=s.view;
  $('#when').textContent=' · '+v.day.split(', ').pop();
  for(const b of tablist.children){const on=b.id==='tab-'+state.tab;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;}
  $('#tab-changes').textContent=v.changes.length?`Changes (${v.changes.length})`:'Changes';
  panel.setAttribute('aria-labelledby','tab-'+state.tab);
  panel.replaceChildren(...panels[state.tab](v).filter(Boolean));
  why.textContent=(s.id==='morning'?'':s.why+' ')+`${v.checks}. ${v.coverage.replace(/^Showing the latest check only\. /,'')}`;
  if(focus)$(focus)?.focus({preventScroll:true});
}
/** Opens a tab. When its top is out of view, the page goes back to it, so nobody lands in the middle. */
function show(tab,byKey) {
  state.tab=tab;draw(byKey?'#tab-'+tab:null);
  const top=tablist.getBoundingClientRect().top;if(top<$('.top').offsetHeight||top>innerHeight*.6)$('.frame').scrollIntoView({block:'start'});
}
function number(kind){state.count=kind;show('numbers');$(`[data-kind=${kind}]`).focus({preventScroll:true});$(`[data-card=${kind}]`).scrollIntoView({block:'nearest'});}
function pick(id){state.app=id;state.note=false;show('apps');$(`[data-app="${id}"]`).focus({preventScroll:true});$(`[data-app="${id}"]`).scrollIntoView({block:'nearest',inline:'center'});}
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
const tries=$('#tries');tries.hidden=false;
tries.append(...['Runtime Broker','Service Host','COM Surrogate','Antimalware Service Executable'].filter(n=>demo.glossary.some(g=>g.name===n)).map(n=>el('button',{type:'button',onclick:()=>{box.value=n;look();}},n)));

if(settings.server){
  const {mountLogin}=await import('./login.js');
  document.head.append(el('link',{rel:'stylesheet',href:'login.css'}));
  $('#account').hidden=false;
  $('#keeps').textContent='This page counts nobody. If you sign in, it talks to the sign-in server, and your browser remembers that you did. The demo needs no account. The links to Microsoft open its own site.';
  mountLogin({app:'ghostmode',name:'GhostMode',api:settings.server,slot:$('#account')});
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(r=>r.update()).catch(()=>{});
