import * as store from './store.js';
import {setting} from './store.js';
import {Player,voices,hasOnline,onVoices} from './player.js';
import {toSentences,saying,quietParts,clean,DEFAULT_SKIP,KINDS} from './engine/prepare.js';
import {MARK_ON,MARK_OFF,READING} from './engine/pdf-text.js';
import {readFile,pdfBlocks,openPdf} from './open.js';
import {sample} from './sample.js';
import {HOME_PAGE,SIGN_IN_ADDRESS} from './settings.js';

const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  play:'M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z',pause:'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z',
  back:'M15 5l-7 7 7 7',prev:'M18 6l-7 6 7 6zM7 6v12',next:'M6 6l7 6-7 6zM17 6v12',list:'M4 6h16M4 12h11M4 18h14',mark:'M6 4h12v16l-6-4.5L6 20z',
  page:'M6 3h8l4 4v14H6zM14 3v4h4',tune:'M4 7h9M19 7h1M4 17h3M13 17h7M16 4.5v5M10 14.5v5',close:'M6 6l12 12M18 6L6 18',more:'M5 12h.01M12 12h.01M19 12h.01',
  add:'M12 5v14M5 12h14',lock:'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',down:'M12 5v13M6 13l6 6 6-6',trash:'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',gear:'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 3v2.5M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800',
};
const FILLED=new Set(['play','pause']);
const ico=(n,size=20)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" ${FILLED.has(n)?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'}><path d="${paths[n]}"/></svg>`;
const button=(act,label,{icon='',cls='',id='',title=''}={})=>`<button type="button" class="${cls}" data-act="${act}" data-id="${h(id)}"${title?` title="${h(title)}"`:''}>${icon?ico(icon):''}${label?`<span>${h(label)}</span>`:''}</button>`;
const tool=(act,icon,label,{cls='',id='',size=22}={})=>`<button type="button" class="tool ${cls}" data-act="${act}" data-id="${h(id)}" aria-label="${h(label)}" title="${h(label)}">${ico(icon,size)}</button>`;

const S={view:'library',doc:null,sentences:[],say:[],total:[],notes:[],skip:{...DEFAULT_SKIP,...setting.get('skip',{})},follow:true,file:null,side:null,unsaved:false};
const app=$('#app');
let player=null;
const minutes=sec=>{const m=Math.round(sec/60);return sec<=0?'finished':m<1?'under a minute':m<60?`about ${m} min`:`about ${Math.floor(m/60)} h${m%60?' '+m%60+' min':''}`;};

let toastTimer;
function toast(text,action='',act='',id='') {
  const t=$('#toast');t.innerHTML=`<span>${h(text)}</span>${action?`<button type="button" data-act="${act}" data-id="${h(id)}">${h(action)}</button>`:''}`;t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),action?7000:4200);
}
function dialog(title,body,{foot='',cls=''}={}) {
  const d=document.createElement('dialog');d.className=cls;d.setAttribute('aria-label',title);
  d.innerHTML=`<header><h2>${h(title)}</h2>${tool('close','close','Close')}</header><div class="body">${body}</div>${foot?`<footer>${foot}</footer>`:''}`;
  document.body.append(d);d.addEventListener('close',()=>d.remove());d.addEventListener('click',e=>{if(e.target===d)d.close();});
  d.showModal();return d;
}
const tell=(title,...text)=>dialog(title,text.map(t=>`<p>${h(t)}</p>`).join(''),{foot:button('close','OK',{cls:'main'})});
const ask=(title,text,yes,danger=false)=>new Promise(done=>{
  const d=dialog(title,`<p>${h(text)}</p>`,{foot:button('close','Cancel',{cls:'plain'})+`<button type="button" class="${danger?'danger':'main'}" data-yes>${h(yes)}</button>`});let ok=false;
  $('[data-yes]',d).onclick=()=>{ok=true;d.close();};d.addEventListener('close',()=>done(ok));
});
const explain=e=>e.message==='full'?'This device has no room left for more documents.':e.message==='blocked'||e.message==='failed'?'This browser is not letting the app save here. Private windows can cause this.':e.message;

const allApps=()=>HOME_PAGE?`<a class="tool allApps" href="${h(HOME_PAGE)}" aria-label="All apps" title="All apps"><svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="2.5" y="2.5" width="6.4" height="6.4" rx="1.8"/><rect x="11.1" y="2.5" width="6.4" height="6.4" rx="1.8"/><rect x="2.5" y="11.1" width="6.4" height="6.4" rx="1.8"/><rect x="11.1" y="11.1" width="6.4" height="6.4" rx="1.8" opacity=".45"/></svg></a>`:'';
const account=document.createElement('div');account.className='account';
if(SIGN_IN_ADDRESS){
  document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:'login.css'}));
  import('./login.js').then(({mountLogin})=>mountLogin({app:'read-it-to-me',name:'Read It To Me',api:SIGN_IN_ADDRESS,slot:account})).catch(()=>{});
}
const PRIVATE=SIGN_IN_ADDRESS?'Files stay on this device. Signing in never sends them.':'Files stay on this device. The app has no way to send them anywhere.';

const progress=d=>d.done?100:d.count?Math.min(99,Math.round(100*d.place/d.count)):0;
const quietToast=()=>$('#toast').classList.remove('show');
async function library() {
  closeReader();quietToast();S.view='library';document.title='Read It To Me';
  let docs=[],trouble='';
  try{docs=await store.listDocs();}catch(e){trouble=explain(e);}
  if(S.view!=='library')return;
  const own=docs.filter(d=>d.format!=='sample'),first=docs.find(d=>!d.done&&d.place>0);
  const row=d=>`<li><button type="button" class="doc" data-act="read" data-id="${d.id}"><span class="spine ${d.format}">${h(d.format==='sample'?'TRY':d.format)}</span><span class="what"><strong>${h(d.title)}</strong>
    <small>${d.done?'Finished':d.place?'At '+progress(d)+'%':'Not started'}${d.info?.pages?' · '+d.info.pages+(d.info.pages===1?' page':' pages'):''}</small><span class="bar" aria-hidden="true"><i style="width:${progress(d)}%"></i></span></span></button>${tool('docMenu','more','More for '+d.title,{id:d.id})}</li>`;
  app.className='library';
  app.innerHTML=`<header class="top">${allApps()}<div class="brand"><img src="icon.svg" alt="" width="34" height="34"><span>Read It To Me</span></div><span class="space"></span>${tool('settings','gear','Settings')}</header>
    <main>${trouble?`<p class="alert" role="alert">${h(trouble)} You can still open and hear a file.</p>`:''}
    ${docs.length?`<div class="lead"><h1>${first?'Carry on listening':'Your library'}</h1>${button('open','Open a file',{icon:'add',cls:first?'soft':'main'})}</div>
      ${first?`<button type="button" class="resume" data-act="read" data-id="${first.id}" data-play="1"><span class="disc">${ico('play',30)}</span><span><strong>${h(first.title)}</strong><q>${h(first.words||'')}…</q><small>At ${progress(first)}%</small></span></button><h2>All documents</h2>`:''}
      <ul class="docs">${docs.map(row).join('')}</ul>`
    :`<section class="hello"><h1>Hear the paper.<br>Skip the clutter.</h1><p>Open a paper and listen. Citations, page headers and footnotes stay on the page, but you do not have to hear them. Your place is kept, to the sentence.</p>
      <div class="acts">${button('open','Open a file',{icon:'add',cls:'main big'})}${button('trySample','Listen to a short sample',{icon:'play',cls:'soft big'})}</div>
      <p class="fine">PDF, Word, EPUB, text or Markdown. You can also drop a file here.</p></section>`}
    ${docs.length&&!own.length?'':docs.length&&!docs.some(d=>d.format==='sample')?`<p class="fine">${button('trySample','How to listen to a paper, a short sample',{cls:'link'})}</p>`:''}
    <p class="private">${ico('lock',17)} ${PRIVATE}</p></main>`;
  if(SIGN_IN_ADDRESS)$('.space').after(account);
}
let opening=false;
async function openFiles(files) {
  if(opening||!files?.length)return;opening=true;
  const wait=dialog('Opening','<p id="step" role="status">Reading the file</p><div class="wait"><i></i></div>');let last=null;
  try{
    for(const f of files){
      try{
        const r=await readFile(f,(n,of)=>{const s=$('#step',wait);if(s)s.textContent=`Reading page ${n} of ${of}`;const b=$('.wait i',wait);if(b)b.style.width=100*n/of+'%';});
        const old=await store.getDoc(r.id).catch(()=>null);
        if(old){last={id:r.id};if(files.length===1)toast('You already have this one. Here is your place.');continue;}
        const doc={id:r.id,title:clean(r.title),format:r.format,added:Date.now(),opened:Date.now(),place:0,words:'',count:toSentences(r.blocks).length,done:false,columns:0,reading:READING,info:r.info};
        try{await store.addDoc(doc,r.blocks,r.bytes);last={id:r.id};navigator.storage?.persist?.().catch(()=>{});}
        catch(e){last={id:r.id,held:{doc,blocks:r.blocks,file:r.bytes}};toast(explain(e)+' It will be gone when you leave.');}
      }catch(e){wait.close();tell('“'+f.name.slice(0,80)+'” was not opened',e.message);if(files.length===1)return;}
    }
  }finally{opening=false;if(wait.open)wait.close();}
  if(last&&files.length===1)await read(last.id,{held:last.held});else library();
}

const wordsOf=i=>clean(S.sentences[i]?.text||'').slice(0,90);
const findPlace=(i,words)=>near(S.sentences,i,words);
function near(sentences,i,words) {
  const last=Math.max(0,sentences.length-1);
  if(!words||clean(sentences[i]?.text||'').slice(0,90)===words)return Math.min(i,last);
  const find=test=>{let best=-1;sentences.forEach((s,n)=>{if(test(clean(s.text))&&(best<0||Math.abs(n-i)<Math.abs(best-i)))best=n;});return best;};
  const parts=words.split(' '),runs=[words.slice(0,40),words.slice(0,24)];
  for(let n=1;n+4<=parts.length;n++)runs.push(parts.slice(n,n+4).join(' '));
  for(const [n,run] of runs.entries()){if(run.length<12&&n)continue;const best=find(t=>n?t.includes(run):t.startsWith(run));if(best>=0)return best;}
  return Math.min(i,last);
}
function measure() {
  S.say=S.sentences.map(s=>saying(s,S.skip));
  let n=0;S.total=S.say.map(x=>n+=x.length);S.all=n;
}
function sentenceHtml(s,i) {
  const quiet=quietParts(s.text,{citations:S.skip.citations}),out=[];let at=0;
  const text=x=>h(x).replaceAll(MARK_ON,'<sup>').replaceAll(MARK_OFF,'</sup>');
  for(const [a,b] of quiet){out.push(text(s.text.slice(at,a)),`<span class="quiet">${text(s.text.slice(a,b))}</span>`);at=b;}
  out.push(text(s.text.slice(at)));
  return `<span class="s${S.say[i]?'':' quiet'}" data-i="${i}">${out.join('')}</span>`;
}
function textHtml() {
  let out='',block=-1,page=0;
  const tag=k=>k==='heading'?'h2':'p';
  S.sentences.forEach((s,i)=>{
    if(s.block!==block){
      if(block>=0)out+=`</${tag(S.sentences[i-1].kind)}>`;
      if(s.page&&s.page!==page){page=s.page;out+=`<div class="pageNo" data-page="${page}">${S.doc.format==='pdf'?`<button type="button" data-act="page" data-id="${page}">Page ${page}</button>`:''}</div>`;}
      out+=`<${tag(s.kind)} class="${s.kind}">`;block=s.block;
    } else out+=' ';
    out+=sentenceHtml(s,i);
  });
  return out+(S.sentences.length?`</${tag(S.sentences.at(-1).kind)}>`:'');
}
async function read(id,{play=false,held=null}={}) {
  const found=held||{doc:await store.getDoc(id),blocks:await store.getText(id)};
  if(!found.doc||!found.blocks){toast('That document is no longer here.');return library();}
  if(!held&&found.doc.format==='pdf'&&(found.doc.reading|0)<READING)await readAgain(found);
  closeReader();
  Object.assign(S,{view:'reader',doc:found.doc,blocks:found.blocks,unsaved:!!held,held,sentences:toSentences(found.blocks),follow:true,notes:held?[]:await store.listNotes(id)});
  measure();
  const place=findPlace(S.doc.place,S.doc.words);
  S.doc.opened=Date.now();if(!held)store.editDoc(id,{opened:S.doc.opened}).catch(()=>{});
  document.title=S.doc.title+' · Read It To Me';
  const two=S.doc.info?.twoColumns?.length,empty=S.doc.info?.empty||[];
  app.className='reader';
  app.innerHTML=`<header class="top">${tool('library','back','Back to your library')}<strong class="name">${h(S.doc.title)}</strong>
      ${tool('contents','list','Sections')}${S.doc.format==='pdf'?tool('page','page','Show the original page',{cls:'pageTool'}):''}${tool('notes','mark','Bookmarks and notes')}${tool('listening','tune','Listening and page')}</header>
    <div class="stage"><main class="paper" tabindex="0" aria-label="Text of the document"><article lang="en">
      ${two&&!S.doc.columns?`<aside class="hint"><p><strong>Two columns found</strong> on ${two===S.doc.info.pages?'every page':two===1?'one page':two+' pages'}. If sentences run into each other, change it.</p>${button('listening','Change',{cls:'link'})}${tool('hideHint','close','Hide this',{size:17})}</aside>`:''}
      ${empty.length?`<aside class="hint"><p><strong>No words on page ${empty.slice(0,12).join(', ')}${empty.length>12?' and others':''}.</strong> It may be a picture, or blank.</p></aside>`:''}
      <div id="text">${textHtml()}</div><p class="end">The end</p></article></main><section id="side" hidden></section></div>
    ${button('follow','Back to the voice',{icon:'down',cls:'follow'})}
    <footer class="player" aria-label="Player"><div class="line" aria-hidden="true"><i></i></div>
      <button type="button" class="who" data-act="voice"><small>Voice</small><span id="voiceName">Choose</span></button>
      <div class="keys">${tool('prev','prev','Back one sentence',{size:26})}<button type="button" class="go" data-act="toggle" aria-label="Play">${ico('play',30)}</button>${tool('next','next','Forward one sentence',{size:26})}</div>
      <div class="right"><span id="left"></span><button type="button" class="rate" data-act="rate" aria-label="Speed"></button>${tool('bookmark','mark','Bookmark this sentence')}</div></footer>`;
  player=new Player({say:(i,exact)=>S.say[i]||(exact?saying(S.sentences[i],{}):''),count:()=>S.sentences.length,onPlace,onState,onProblem});
  player.at=place;player.rate=setting.get('rate',1);player.pace=setting.get('pace',14);
  chooseVoice();look();markNotes();show(place,true);onState();progressLine();
  const paper=$('.paper');let touched=false;
  for(const e of ['wheel','touchmove','keydown'])paper.addEventListener(e,()=>{touched=true;},{passive:true});
  paper.addEventListener('scroll',()=>{if(touched){touched=false;S.follow=visible();followButton();}},{passive:true});
  paper.focus({preventScroll:true});
  if(play)player.play();
}
async function readAgain(found) {
  const {doc}=found,wait=dialog('Reading this paper again','<p role="status">The app now reads PDFs better. Your place and notes are kept.</p><div class="wait"><i></i></div>');
  try{
    const bytes=await store.getFile(doc.id);if(!bytes)return;
    const {blocks,info}=await pdfBlocks(bytes,{columns:doc.columns||0,onPage:(n,of)=>{const b=$('.wait i',wait);if(b)b.style.width=100*n/of+'%';}});
    if(!blocks.length)return;
    const was=doc.count||toSentences(found.blocks).length,sentences=toSentences(blocks),place=near(sentences,Math.round(doc.place/Math.max(1,was)*sentences.length),doc.words);
    const change={info,reading:READING,count:sentences.length,place,words:doc.words?clean(sentences[place]?.text||'').slice(0,90):''};
    await store.putText(doc.id,blocks);await store.editDoc(doc.id,change);
    found.blocks=blocks;Object.assign(doc,change);
  }catch{/* The text it had still works. */}
  finally{wait.close();}
}
function closeReader() {
  if(player){setting.set('pace',player.pace);player.close();player=null;}
  release();S.pdf?.then?.(p=>p?.loadingTask?.destroy?.()).catch(()=>{});S.pdf=null;S.side=null;S.doc=null;$$('dialog').forEach(d=>d.close());
}
const now=()=>$('.s.now');
const visible=()=>{const e=now(),p=$('.paper');if(!e||!p)return true;const a=e.getBoundingClientRect(),b=p.getBoundingClientRect();return a.bottom>b.top+10&&a.top<b.bottom-10;};
const followButton=()=>$('.follow')?.classList.toggle('show',!S.follow&&!visible());
function show(i,jump=false) {
  now()?.classList.remove('now');
  const e=$(`.s[data-i="${i}"]`);if(!e)return;
  e.classList.add('now');
  if(!S.follow){followButton();return;}
  const p=$('.paper'),a=e.getBoundingClientRect(),b=p.getBoundingClientRect();
  if(jump||a.top<b.top+b.height*.12||a.bottom>b.top+b.height*.7)p.scrollTo({top:p.scrollTop+a.top-b.top-b.height*.3,behavior:jump||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
}
function onPlace(i) {
  const page=S.sentences[i]?.page;
  S.doc.place=i;S.doc.words=wordsOf(i);S.doc.done=false;S.doc.count=S.sentences.length;S.doc.opened=Date.now();
  if(!S.unsaved)store.editDoc(S.doc.id,{place:i,words:S.doc.words,done:false,count:S.doc.count,opened:S.doc.opened}).catch(()=>{});
  show(i);progressLine();
  if(S.side==='page'&&page)drawPage(page);
  if(player.playing)channel?.postMessage({playing:me});
}
function progressLine() {
  if(!player)return;
  const before=S.total[player.at-1]||0,rest=S.all-before;
  $('.player .line i').style.width=(S.all?100*before/S.all:0)+'%';
  const time=minutes(rest/player.speed);
  $('#left').textContent=S.doc.done?'Finished':innerWidth<641?time.replace('about ','≈ ').replace('under a minute','< 1 min'):time+(rest?' left':'');
  $('.rate').textContent=player.rate.toFixed(player.rate%1&&player.rate*10%1?2:1).replace(/\.0$/,'')+'×';
}
function onState() {
  const b=$('.go');if(!b||!player)return;
  b.innerHTML=ico(player.playing?'pause':'play',30);b.setAttribute('aria-label',player.playing?'Pause':'Play');b.classList.toggle('on',player.playing);
  player.playing?hold():release();
}
function onProblem(why) {
  if(why==='end'){
    S.doc.done=true;S.doc.place=Math.max(0,S.sentences.length-1);if(!S.unsaved)store.editDoc(S.doc.id,{done:true}).catch(()=>{});
    progressLine();toast('That was the end.','From the start','restart');return;
  }
  if(why==='none'||!voices({online:true}).length)return noVoice();
  if(why==='blocked')return toast('The browser stopped the sound. Press play again.');
  const d=dialog('The voice went silent','<p>It was asked twice and said nothing. Your place is kept.</p><p>Try another voice, or close and open the app.</p>',{foot:button('close','Close',{cls:'plain'})+button('voice','Choose another voice',{cls:'main'})});return d;
}
function noVoice() {
  const a=navigator.userAgent,how=/android/i.test(a)?'On Android: Settings, then search for “text-to-speech”, and install voice data.':/iphone|ipad|macintosh/i.test(a)?'On Apple devices: Settings > Accessibility > Spoken Content (or Read & Speak) > Voices.':/windows/i.test(a)?'On Windows: Settings > Time & language > Speech > Add voices. Then restart the browser.':'On Linux, install a speech engine such as speech-dispatcher with a voice, then restart the browser.';
  tell('No voice on this device yet',hasOnline()?'This browser only has online voices. They send each sentence to a company, so they are off. You can allow them under Voice.':'The app speaks with the voices of your device, and this browser offers none.',how,'You can still read the text here, and your place is kept.');
}
const channel='BroadcastChannel' in window?new BroadcastChannel('read-it-to-me:tabs'):null,me=Math.random().toString(36);
channel?.addEventListener('message',({data})=>{if(data.playing&&data.playing!==me&&player?.playing){player.pause();toast('Paused, because another tab is reading.');}});
let awake=null;
async function hold(){if(!setting.get('awake',true)||awake)return;try{awake=await navigator.wakeLock?.request('screen');awake?.addEventListener('release',()=>{awake=null;});}catch{}}
function release(){awake?.release?.();awake=null;}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&player?.playing)hold();
  if(document.hidden)for(const n of S.notes||[])if(n.timer)keepNote(n);
});

const allowed=()=>({online:setting.get('online',false)});
function chooseVoice() {
  if(!player)return;
  const list=voices(allowed()),want=setting.get('voice',null);
  player.voice=list.find(v=>v.voiceURI===want)||list[0]||null;
  $('#voiceName').textContent=player.voice?voiceName(player.voice):'None found';
}
const voiceName=v=>v.name.replace(/^(?:Microsoft|Google|Apple)\s+/,'').replace(/\s*(?:Online\s*)?\(Natural\)/,'').replace(/\s+-\s+.*$/,'').trim();
const languageName=code=>{try{return new Intl.DisplayNames(['en'],{type:'language'}).of(code.replace('_','-'))||code;}catch{return code;}};
onVoices(()=>{chooseVoice();if($('#voices'))voiceList();});
function voiceList() {
  const list=voices(allowed()),box=$('#voices');if(!box)return;
  const english=list.filter(v=>/^en/i.test(v.lang)),rest=list.filter(v=>!/^en/i.test(v.lang));
  const row=v=>`<li><label><input type="radio" name="voice" value="${h(v.voiceURI)}" ${v===player?.voice?'checked':''}><span><strong>${h(voiceName(v))}</strong><small>${h(languageName(v.lang))}${v.localService===false?' · online':''}</small></span></label>${button('tryVoice','Hear it',{id:v.voiceURI,cls:'link'})}</li>`;
  box.innerHTML=(english.length?`<ul>${english.map(row).join('')}</ul>`:'')+(rest.length?`<details ${english.length?'':'open'}><summary>Other languages (${rest.length})</summary><ul>${rest.map(row).join('')}</ul></details>`:'')||'<p>This browser offers no voice of its own.</p>';
}

let drawn=0,job=null,drawing=0;
async function drawPage(n) {
  const side=$('#side');if(!side||S.side!=='page'||drawn===n)return;
  drawn=n;const turn=++drawing;
  $('#pageNow').textContent='Page '+n+(S.doc.info?.pages?' of '+S.doc.info.pages:'');
  try{
    S.pdf??=(async()=>{const bytes=S.held?.file||await store.getFile(S.doc.id);if(!bytes)throw new Error('The original file is not here.');return openPdf(bytes);})();
    const pdf=await S.pdf,page=await pdf.getPage(Math.min(Math.max(1,n),pdf.numPages));
    if(turn!==drawing||S.side!=='page')return;
    const room=$('.sheet',side).clientWidth-24,base=page.getViewport({scale:1}),scale=Math.min(3,room/base.width*Math.min(2,devicePixelRatio||1)*setting.get('zoom',1)),view=page.getViewport({scale});
    const canvas=document.createElement('canvas');canvas.width=view.width;canvas.height=view.height;canvas.style.width=room*setting.get('zoom',1)+'px';canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Original page '+n);
    job?.cancel?.();job=page.render({canvas,viewport:view});await job.promise;
    if(turn===drawing&&S.side==='page')$('.sheet',side).replaceChildren(canvas);
  }catch(e){if(turn===drawing&&e?.name!=='RenderingCancelledException')$('.sheet',side).innerHTML=`<p>${h(e.message||'This page could not be drawn.')}</p>`;}
}
function side(kind,title,html) {
  const s=$('#side');
  if(S.side===kind&&kind!=='page'||!kind){S.side=null;s.hidden=true;s.innerHTML='';app.classList.remove('sided');return false;}
  S.side=kind;s.hidden=false;app.classList.add('sided');
  s.innerHTML=`<header><h2 ${kind==='page'?'id="pageNow"':''}>${h(title)}</h2>${tool('closeSide','close','Close')}</header>${html}`;return true;
}

function markNotes(){$$('.s.kept').forEach(e=>e.classList.remove('kept'));for(const n of S.notes){n.at_=findPlace(n.i,n.words);$(`.s[data-i="${n.at_}"]`)?.classList.add('kept');}}
function notesHtml() {
  return S.notes.length?`<ol class="notes">${[...S.notes].sort((a,b)=>a.at_-b.at_).map(n=>`<li><button type="button" class="quote" data-act="jump" data-id="${n.at_}">${h(n.words)}${n.words.length>=90?'…':''}</button>
    <textarea data-note="${n.id}" rows="2" aria-label="Note" placeholder="Add a note">${h(n.text)}</textarea>${button('dropNote','Remove',{id:n.id,cls:'link'})}</li>`).join('')}</ol><p class="sideFoot">${button('copyNotes','Copy all as text',{cls:'soft'})}</p>`
    :'<p class="empty">Nothing kept yet. Press the bookmark in the player, and the sentence being read is kept here.</p>';
}
const redrawNotes=()=>{if(S.side==='notes'){S.side=null;side('notes','Bookmarks and notes',notesHtml());}};

function look() {
  document.documentElement.dataset.page=setting.get('page','paper');
  document.documentElement.style.setProperty('--read',setting.get('size',19)+'px');
}
const choice=(name,value,options)=>`<div class="choice" role="radiogroup">${options.map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}" ${String(v)===String(value)?'checked':''}><span>${h(l)}</span></label>`).join('')}</div>`;
const toggle=(name,label,on,small='')=>`<label class="switch"><span>${h(label)}${small?`<small>${h(small)}</small>`:''}</span><input type="checkbox" role="switch" name="${name}" ${on?'checked':''}></label>`;

const actions={
  close:(_,b)=>b.closest('dialog').close(), library, closeSide:()=>side(''), hideHint:(_,b)=>b.closest('.hint').remove(),
  open(){$('#picker').click();},
  async trySample(){
    const doc={id:'sample-listen',title:sample.title,format:'sample',added:Date.now(),opened:Date.now(),place:0,words:'',count:toSentences(sample.blocks).length,done:false,columns:0,info:{pages:0,twoColumns:[],empty:[]}};
    try{if(!await store.getDoc(doc.id))await store.addDoc(doc,sample.blocks);await read(doc.id,{play:true});}catch{await read(doc.id,{play:true,held:{doc,blocks:sample.blocks}});}
  },
  read:(id,b)=>read(id,{play:!!b.dataset.play}),
  toggle(){if(S.doc.done&&!player.playing)return actions.restart();S.follow=true;if(!player.voice){chooseVoice();if(!player.voice)return noVoice();}player.toggle();show(player.at);followButton();},
  restart(){S.follow=true;S.doc.done=false;player.piece=0;player.play(0);},
  next(){step(1);}, prev(){step(-1);},
  jump(id){go(+id);if(innerWidth<900)side('');},
  follow(){S.follow=true;show(player.at,true);followButton();},
  rate(){
    const d=dialog('Speed',`<div class="speed"><output>${player.rate}×</output><input type="range" min="0.6" max="2" step="0.05" value="${player.rate}" aria-label="Speed"></div>${choice('speed',player.rate,[[.8,'0.8×'],[1,'1×'],[1.2,'1.2×'],[1.5,'1.5×'],[2,'2×']])}<p class="fine">Not every voice can go to 2×. In studies, understanding fell slightly with speed, most when there was only sound.</p>`);
    let wait;const set=v=>{player.rate=Math.round(v*100)/100;setting.set('rate',player.rate);$('output',d).textContent=player.rate+'×';$('[type=range]',d).value=v;$$('[name=speed]',d).forEach(r=>{r.checked=+r.value===player.rate;});progressLine();clearTimeout(wait);wait=setTimeout(()=>player?.change(),250);};
    d.addEventListener('input',e=>{if(e.target.type==='range'||e.target.name==='speed')set(+e.target.value);});
  },
  voice(_,b){
    b?.closest('dialog')?.close();
    const online=setting.get('online',false);
    const d=dialog('Voice',`<p class="fine">These voices belong to your device. Better ones can often be added in its settings, under speech or accessibility.</p><div id="voices"></div>
      ${hasOnline()||online?toggle('online','Also show online voices',online,'They send each sentence to the company that runs the voice. Leave this off for private papers.'):''}`);
    voiceList();
    d.addEventListener('change',e=>{
      if(e.target.name==='voice'){setting.set('voice',e.target.value);chooseVoice();player.pace=14;player.change();}
      if(e.target.name==='online'){setting.set('online',e.target.checked);chooseVoice();voiceList();player.change();}
    });
  },
  tryVoice(id){
    const v=voices(allowed()).find(x=>x.voiceURI===id);if(!v)return;
    player.pause();speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(S.say[player.at]?.slice(0,160)||'This is how I sound when I read a paper to you.');u.voice=v;u.lang=v.lang;u.rate=player.rate;window.trial=u;setTimeout(()=>speechSynthesis.speak(u),60);
  },
  contents(){
    const heads=S.sentences.map((s,i)=>({s,i})).filter(x=>x.s.kind==='heading');let here=-1;heads.forEach((x,n)=>{if(x.i<=player.at)here=n;});
    side('contents','Sections',heads.length?`<ol class="heads">${heads.map((x,n)=>`<li><button type="button" data-act="jump" data-id="${x.i}" ${n===here?'aria-current="true"':''}><span>${h(clean(x.s.text))}</span><small>${S.all?Math.round(100*(S.total[x.i-1]||0)/S.all)+'%':''}</small></button></li>`).join('')}</ol>`:'<p class="empty">No section titles were found in this document.</p>');
  },
  addNote(id){quietToast();S.side=null;side('notes','Bookmarks and notes',notesHtml());$(`[data-note="${id}"]`)?.focus();},
  notes(){quietToast();side('notes','Bookmarks and notes',notesHtml());},
  page(id){
    const n=+id||S.sentences[player.at]?.page||1;
    if(S.side==='page'&&!id)return side('');
    drawn=0;side('page','Page '+n,`<div class="sheet" tabindex="0" role="region" aria-label="Original page"><p>Drawing the page</p></div><nav>${tool('pageStep','back','Page before',{id:-1})}${button('zoom','Larger',{cls:'soft'})}${tool('pageStep','back','Page after',{id:1,cls:'flip'})}</nav>`);drawPage(n);
  },
  pageStep(id){drawPage(Math.min(S.doc.info.pages,Math.max(1,drawn+ +id)));},
  zoom(_,b){const z=setting.get('zoom',1);setting.set('zoom',z>=2?1:z+.5);const n=drawn;drawn=0;drawPage(n);$('span',b).textContent=setting.get('zoom',1)>=2?'Fit':'Larger';},
  async bookmark(){
    const i=player.at,there=S.notes.find(n=>n.at_===i);
    if(there)return toast('This sentence is already kept.','Open its note','addNote',there.id);
    const n={id:crypto.randomUUID(),doc:S.doc.id,i,words:wordsOf(i),text:'',at:Date.now()};
    try{if(!S.unsaved)await store.putNote(n);S.notes.push(n);markNotes();redrawNotes();if(S.side!=='notes')toast('Kept.','Add a note','addNote',n.id);}catch(e){toast(explain(e));}
  },
  async dropNote(id){const n=S.notes.find(x=>x.id===id);await store.removeNote(id);S.notes=S.notes.filter(x=>x.id!==id);S.dropped=n;markNotes();redrawNotes();toast('Removed.','Undo','undoNote');},
  async undoNote(){const n=S.dropped;if(!n)return;S.dropped=null;await store.putNote({id:n.id,doc:n.doc,i:n.i,words:n.words,text:n.text,at:n.at});S.notes.push(n);markNotes();redrawNotes();},
  async copyNotes(){
    const text=S.doc.title+'\n\n'+[...S.notes].sort((a,b)=>a.at_-b.at_).map(n=>'“'+clean(S.sentences[n.at_]?.text||n.words)+'”'+(S.sentences[n.at_]?.page?' (page '+S.sentences[n.at_].page+')':'')+(n.text?'\n'+n.text:'')).join('\n\n');
    try{await navigator.clipboard.writeText(text);toast('Copied.');}catch{save(new Blob([text],{type:'text/plain'}),'notes.txt');}
  },
  listening(){
    const pdf=S.doc.format==='pdf';
    const d=dialog('Listening and page',`<h3>Skip while reading aloud</h3>${toggle('citations','Citations',S.skip.citations,'(Lind, 2021) and [4, 7]')}${['footnote','caption','table','equation','reference'].map(k=>toggle(k,KINDS[k],S.skip[k],k==='equation'?'Otherwise: “Equation, on screen”':'')).join('')}
      <p class="fine">Skipped parts stay on the page in grey. Tap one to hear it once.</p>
      ${pdf?`<h3>Columns in this PDF</h3>${choice('columns',S.doc.columns,[[0,'Automatic'],[1,'One'],[2,'Two']])}<p class="fine">Change this if sentences run into each other.</p>`:''}
      <h3>Page</h3>${choice('page',setting.get('page','paper'),[['paper','Paper'],['sepia','Sepia'],['night','Night']])}
      <label class="size">Text size<input type="range" name="size" min="15" max="30" value="${setting.get('size',19)}"></label>
      ${toggle('awake','Keep the screen on while reading',setting.get('awake',true),'Most phones stop the voice when they lock.')}`);
    d.addEventListener('input',e=>{if(e.target.name==='size'){setting.set('size',+e.target.value);look();}});
    d.addEventListener('change',async e=>{
      const {name,value,checked}=e.target;
      if(name in S.skip){S.skip[name]=checked;setting.set('skip',S.skip);redraw();}
      if(name==='page'){setting.set('page',value);look();}
      if(name==='awake'){setting.set('awake',checked);checked&&player.playing?hold():release();}
      if(name==='columns'){d.close();await reorder(+value);}
    });
  },
  settings(){
    const made=setting.get('backup',0);
    dialog('Settings',`<h3>Your library</h3><p>${made?'Last backup: '+new Date(made).toLocaleDateString(undefined,{dateStyle:'long'})+'.':'No backup yet.'} If this browser’s data is cleared, your places and notes go with it. Safari may do that after seven days of use without a visit, unless the app is installed.</p>
      <div class="acts">${button('backup','Save a backup',{cls:'main'})}${button('restore','Restore',{cls:'soft'})}${S.install?button('install','Install the app',{cls:'soft'}):''}</div>
      <h3>Privacy</h3><p>Files, places and notes stay in this browser. ${SIGN_IN_ADDRESS?'The page may only connect to the sign-in, and never sends them there.':'The page is not allowed to connect to anything.'} Only online voices send text away, and they are off unless you allow them.</p>
      <h3>Limits</h3><p>PDFs do not store the order of reading, so the app works it out and can be wrong. Pictures, scans and equations are not read. A closed page or a locked phone stops the voice.</p>
      <p class="acts">${button('eraseAll','Erase everything here',{cls:'dangerText'})}<a href="licenses.txt" target="_blank" rel="noopener">Licenses</a></p>`);
  },
  async backup(_,b){const d=b?.closest('dialog');toast('Making the backup');const file=await store.makeBackup();save(file,'read-it-to-me-backup-'+new Date().toLocaleDateString('sv')+'.zip');setting.set('backup',Date.now());d?.close();toast('Backup saved to your downloads.');},
  restore(_,b){b?.closest('dialog')?.close();$('#restorer').click();},
  async install(_,b){b.closest('dialog').close();const p=S.install;S.install=null;await p.prompt();},
  async eraseAll(_,b){b.closest('dialog').close();if(await ask('Erase everything?','Every document, place and note is deleted from this browser. Files you saved elsewhere are not touched. This cannot be undone.','Erase',true)){await store.eraseAll();setting.clear();S.skip={...DEFAULT_SKIP};look();library();}},
  async docMenu(id){
    const doc=await store.getDoc(id);if(!doc)return;
    const d=dialog('Document',`<label class="field">Title<input name="title" maxlength="300" value="${h(doc.title)}"></label><div class="acts">${button('fromStart','Start again',{id,cls:'soft'})}${button('removeDoc','Remove',{id,cls:'dangerText'})}</div>`,{foot:button('close','Done',{cls:'main'})});
    d.addEventListener('close',async()=>{const t=$('[name=title]',d).value.trim();if(t&&t!==doc.title){await store.editDoc(id,{title:t});if(S.view==='library')library();}});
  },
  async fromStart(id,b){b.closest('dialog').close();await store.editDoc(id,{place:0,words:'',done:false});read(id);},
  async removeDoc(id,b){b.closest('dialog').close();const doc=await store.getDoc(id);if(await ask('Remove “'+doc.title.slice(0,80)+'”?','Its place and notes are removed too. The file you opened it from is not touched.','Remove',true)){await store.removeDoc(id);library();}},
};
function go(i,exact=false) {
  S.follow=true;S.doc.done=false;
  if(player.playing)return player.play(i,{exact});
  const n=exact?i:player.next(i,1)<0?i:player.next(i,1);player.at=n;player.piece=0;onPlace(n);show(n,true);followButton();
}
function step(way) {
  let n=player.next(player.at+way,way);
  if(way<0&&player.playing&&player.piece>0)n=player.at;
  if(n<0)n=way<0?player.next(0,1):player.at;
  go(Math.max(0,n));
}
function redraw() {
  const p=$('.paper'),top=now()?.getBoundingClientRect().top;
  measure();$('#text').innerHTML=textHtml();markNotes();
  const e=$(`.s[data-i="${player.at}"]`);e?.classList.add('now');if(e&&top!==undefined)p.scrollTop+=e.getBoundingClientRect().top-top;
  progressLine();player.change();
}
async function reorder(columns) {
  player.pause();
  const bytes=S.held?.file||await store.getFile(S.doc.id);if(!bytes)return toast('The original file is not here.');
  toast('Working out the order again');
  const {blocks,info}=await pdfBlocks(bytes,{columns}),words=wordsOf(player.at),old=player.at/Math.max(1,S.sentences.length);
  S.blocks=blocks;S.sentences=toSentences(blocks);measure();
  S.doc.columns=columns;S.doc.info=info;S.doc.count=S.sentences.length;
  player.at=findPlace(Math.round(old*S.sentences.length),words);player.piece=0;
  if(!S.unsaved){await store.putText(S.doc.id,blocks);await store.editDoc(S.doc.id,{columns,info,count:S.doc.count,place:player.at,words:wordsOf(player.at)});}
  $('.hint')?.remove();$('#text').innerHTML=textHtml();markNotes();show(player.at,true);progressLine();toast('Done. Your place was kept.');
}
function save(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}

document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');
  if(b){try{await actions[b.dataset.act]?.(b.dataset.id,b);}catch(err){toast(explain(err));}return;}
  const s=e.target.closest('.s');
  if(s&&player&&!String(getSelection())){
    if(!player.voice)chooseVoice();
    const i=+s.dataset.i;S.follow=true;
    if(player.voice)player.play(i,{exact:true});else go(i,true);
  }
});
document.addEventListener('input',e=>{const id=e.target.dataset?.note;if(!id)return;const n=S.notes.find(x=>x.id===id);if(!n)return;n.text=e.target.value;clearTimeout(n.timer);n.timer=setTimeout(()=>keepNote(n),300);});
const keepNote=n=>{clearTimeout(n.timer);n.timer=0;if(!S.unsaved)store.putNote({id:n.id,doc:n.doc,i:n.i,words:n.words,text:n.text,at:n.at}).catch(e=>toast(explain(e)));};
document.addEventListener('focusout',e=>{const n=S.notes.find(x=>x.id===e.target.dataset?.note);if(n)keepNote(n);});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&S.side&&!$('dialog[open]')){side('');return;}
  if(!player||$('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select'))return;
  if(e.target.closest('button,a')&&(e.key===' '||e.key==='Enter'))return;
  const act={' ':'toggle',k:'toggle',ArrowRight:'next',ArrowLeft:'prev',b:'bookmark',c:'contents',p:S.doc.format==='pdf'?'page':''}[e.key];
  if(act){e.preventDefault();actions[act]('',null);}
});
$('#picker').addEventListener('change',e=>{const f=[...e.target.files];e.target.value='';openFiles(f);});
$('#restorer').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const b=await store.readBackup(new Uint8Array(await f.arrayBuffer()),f.name);
    if(await ask('Restore this backup?',`${b.docs.length} ${b.docs.length===1?'document':'documents'} and ${b.notes.length} ${b.notes.length===1?'note':'notes'} are added to what is here. Where both have a document, the newer place is kept.`,'Restore')){await store.mergeBackup(b);library();toast('Restored.');}
  }catch(err){tell('Not restored',explain(err));}
});
addEventListener('dragover',e=>{if(e.dataTransfer?.types?.includes('Files')){e.preventDefault();document.body.classList.add('drop');}});
addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drop');});
addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drop');openFiles([...e.dataTransfer.files]);});
addEventListener('beforeinstallprompt',e=>{e.preventDefault();S.install=e;});
addEventListener('pagehide',()=>{if(player)setting.set('pace',player.pace);globalThis.speechSynthesis?.cancel();});
addEventListener('unhandledrejection',e=>toast(explain(e.reason||{})||'Something went wrong. Your place is kept.'));
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
globalThis.speechSynthesis?.cancel();
look();library();
