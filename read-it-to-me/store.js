import {readZip,writeZip} from './engine/zip.js';
const NAME='read-it-to-me-library',STORES=['docs','texts','files','notes'];
let connection;
const database=()=>connection??=new Promise((resolve,reject)=>{
  const no=()=>{connection=null;reject(new Error('blocked'));};
  let ask;try{ask=indexedDB.open(NAME,1);}catch{return no();}
  ask.onupgradeneeded=()=>{for(const s of STORES)ask.result.createObjectStore(s);};
  ask.onsuccess=()=>{ask.result.onversionchange=()=>{ask.result.close();connection=null;};ask.result.onclose=()=>{connection=null;};resolve(ask.result);};
  ask.onerror=ask.onblocked=no;
});
async function open(mode){
  try{return (await database()).transaction(STORES,mode);}catch(e){if(e.message==='blocked')throw e;connection=null;return (await database()).transaction(STORES,mode);}
}
async function run(mode,work){
  const t=await open(mode);
  return new Promise((resolve,reject)=>{
    let value;
    t.oncomplete=()=>resolve(value);
    t.onerror=t.onabort=()=>reject(new Error(t.error?.name==='QuotaExceededError'?'full':'failed'));
    work(Object.fromEntries(STORES.map(s=>[s,t.objectStore(s)])),x=>{value=x;});
  });
}
const all=name=>run('readonly',(s,done)=>{s[name].getAll().onsuccess=e=>done(e.target.result);});
const one=(name,id)=>run('readonly',(s,done)=>{s[name].get(id).onsuccess=e=>done(e.target.result);});
export const listDocs=()=>all('docs').then(a=>a.sort((x,y)=>y.opened-x.opened));
export const getDoc=id=>one('docs',id),getText=id=>one('texts',id),getFile=id=>one('files',id);
export const addDoc=(doc,blocks,file)=>run('readwrite',s=>{s.docs.put(doc,doc.id);s.texts.put(blocks,doc.id);if(file)s.files.put(file,doc.id);});
export const putText=(id,blocks)=>run('readwrite',s=>{s.texts.put(blocks,id);});
export const editDoc=(id,change)=>run('readwrite',s=>{s.docs.get(id).onsuccess=e=>{if(e.target.result)s.docs.put({...e.target.result,...change},id);};});
export const removeDoc=id=>run('readwrite',s=>{
  for(const n of ['docs','texts','files'])s[n].delete(id);
  s.notes.openCursor().onsuccess=e=>{const c=e.target.result;if(c){if(c.value.doc===id)c.delete();c.continue();}};
});
export const listNotes=doc=>all('notes').then(a=>a.filter(n=>!doc||n.doc===doc).sort((x,y)=>x.at-y.at));
export const putNote=n=>run('readwrite',s=>{s.notes.put(n,n.id);});
export const removeNote=id=>run('readwrite',s=>{s.notes.delete(id);});
export const eraseAll=()=>run('readwrite',s=>{for(const n of STORES)s[n].clear();});

const encode=x=>new TextEncoder().encode(JSON.stringify(x));
export async function makeBackup() {
  const docs=await listDocs(),notes=await listNotes(),files=[['library.json',encode({app:'read-it-to-me',format:1,made:new Date().toISOString(),docs,notes})]];
  for(const d of docs){
    files.push(['texts/'+d.id+'.json',encode(await getText(d.id)||[])]);
    const f=await getFile(d.id);if(f)files.push(['files/'+d.id+'.'+d.format,f]);
  }
  return writeZip(files);
}
const KINDS=new Set(['text','heading','caption','footnote','table','equation','reference']);
export async function readBackup(bytes,name='') {
  const other=/^([a-z-]+)-backup-/.exec(name)?.[1];
  const refuse=who=>{throw new Error(who?'This backup belongs to another app ('+who+'). Nothing was changed.':'This is not a Read It To Me backup. Nothing was changed.');};
  let zip,list;
  try{zip=await readZip(bytes);list=JSON.parse(await zip.text('library.json'));}
  catch{let who;try{who=JSON.parse(new TextDecoder().decode(bytes)).app;}catch{}refuse(typeof who==='string'&&who!=='read-it-to-me'?who.slice(0,40):other&&other!=='read-it-to-me'?other:'');}
  if(list?.app!=='read-it-to-me')refuse(typeof list?.app==='string'?list.app.slice(0,40):'');
  if(list.format!==1)throw new Error('This backup was made by a newer version. Update the app first. Nothing was changed.');
  const bad=()=>{throw new Error('This backup is damaged. Nothing was changed.');};
  if(!Array.isArray(list.docs)||!Array.isArray(list.notes))bad();
  const out=[];
  for(const d of list.docs){
    if(!/^[a-z0-9-]{4,80}$/.test(d?.id)||typeof d.title!=='string'||!['pdf','docx','epub','txt','md','sample'].includes(d.format))bad();
    const blocks=JSON.parse(await zip.text('texts/'+d.id+'.json')||'null');
    if(!Array.isArray(blocks)||!blocks.every(b=>KINDS.has(b?.kind)&&typeof b.text==='string'))bad();
    const doc={id:d.id,title:d.title.slice(0,300),format:d.format,added:+d.added||Date.now(),opened:+d.opened||Date.now(),place:Math.max(0,d.place|0),words:String(d.words||''),count:d.count|0,done:!!d.done,columns:[0,1,2].includes(d.columns)?d.columns:0,reading:d.reading|0,info:{pages:d.info?.pages|0,twoColumns:(d.info?.twoColumns||[]).map(Number),empty:(d.info?.empty||[]).map(Number)}};
    out.push({doc,blocks:blocks.map(b=>({kind:b.kind,text:b.text,page:b.page|0})),file:await zip.bytes('files/'+d.id+'.'+d.format)});
  }
  const ids=new Set(out.map(o=>o.doc.id));
  const notes=list.notes.filter(n=>ids.has(n?.doc)&&/^[a-z0-9-]{4,80}$/.test(n.id)).map(n=>({id:n.id,doc:n.doc,i:n.i|0,words:String(n.words||''),text:String(n.text||'').slice(0,20000),at:+n.at||0}));
  return {docs:out,notes};
}
export async function mergeBackup({docs,notes}) {
  const have=new Map((await listDocs()).map(d=>[d.id,d])),known=new Set((await listNotes()).map(n=>n.id));
  await run('readwrite',s=>{
    for(const {doc,blocks,file} of docs){
      const mine=have.get(doc.id);
      if(mine&&mine.opened>=doc.opened)continue;
      s.docs.put(doc,doc.id);s.texts.put(blocks,doc.id);if(file)s.files.put(file,doc.id);
    }
    for(const n of notes)if(!known.has(n.id))s.notes.put(n,n.id);
  });
}
const KEY='read-it-to-me:';
export const setting={
  get(k,or){try{const v=localStorage.getItem(KEY+k);return v===null?or:JSON.parse(v);}catch{return or;}},
  set(k,v){try{localStorage.setItem(KEY+k,JSON.stringify(v));}catch{}},
  clear(){try{for(const k of Object.keys(localStorage))if(k.startsWith(KEY))localStorage.removeItem(k);}catch{}},
};
