import {MARK_ON,MARK_OFF} from './pdf-text.js';
const fail=why=>{throw new Error(why);};
const squeeze=s=>s.replace(/\s+/g,' ').trim();
const parse=(text,type='application/xml')=>{const d=new DOMParser().parseFromString(text,type);return d.querySelector('parsererror')?null:d;};
const kids=(e,name)=>[...e.children].filter(c=>c.localName===name);

export async function readDocx(zip) {
  const doc=parse(await zip.text('word/document.xml')||'');
  const body=doc&&[...doc.documentElement.children].find(e=>e.localName==='body');
  if(!body)fail('This Word file is damaged.');
  const styles=new Map(),sheet=zip.has('word/styles.xml')&&parse(await zip.text('word/styles.xml'));
  if(sheet)for(const s of sheet.getElementsByTagNameNS('*','style')){
    const id=s.getAttributeNS(s.namespaceURI,'styleId'),name=kids(s,'name')[0]?.getAttributeNS(s.namespaceURI,'val')||'';styles.set(id,name.toLowerCase());
  }
  const text=p=>{
    let out='';
    const walk=e=>{for(const c of e.children){
      if(['del','moveFrom','instrText','pPr','rPr','drawing','pict','object','AlternateContent'].includes(c.localName))continue;
      if(c.localName==='t')out+=c.textContent;
      else if(c.localName==='tab'||c.localName==='br'||c.localName==='cr')out+=' ';
      else if(c.localName==='noBreakHyphen')out+='-';
      else if(c.localName==='footnoteReference'||c.localName==='endnoteReference')out+=MARK_ON+'*'+MARK_OFF;
      else if(c.localName==='r'){
        const raised=c.getElementsByTagNameNS('*','vertAlign')[0]?.getAttributeNS(c.namespaceURI,'val')==='superscript',n=out.length;
        walk(c);if(raised&&out.length>n&&!out.slice(n).includes(MARK_ON))out=out.slice(0,n)+MARK_ON+out.slice(n)+MARK_OFF;
      }
      else if(c.localName==='oMath'||c.localName==='oMathPara')out+=' '+squeeze([...c.getElementsByTagNameNS('*','t')].map(x=>x.textContent).join(''))+' ';
      else walk(c);
    }};
    walk(p);return squeeze(out);
  };
  const blocks=[];let refs=false;
  const each=parent=>{for(const e of parent.children){
    if(e.localName==='p'){
      const t=text(e);if(!t)continue;
      const id=e.getElementsByTagNameNS('*','pStyle')[0],style=id?styles.get(id.getAttributeNS(id.namespaceURI,'val'))||'':'';
      const head=/^(?:heading \d|title|subtitle)$/.test(style);
      if(head)refs=/^(?:[\d.]+\s*)?(?:references|bibliography|works cited|literature cited)$/i.test(t);
      const only=e.getElementsByTagNameNS('*','oMathPara').length&&!e.getElementsByTagNameNS('*','r').length;
      blocks.push({kind:head?'heading':only?'equation':/caption/.test(style)?'caption':refs||/bibliography/.test(style)?'reference':'text',text:t,page:0});
    } else if(e.localName==='tbl'){
      for(const row of kids(e,'tr')){const t=kids(row,'tc').map(c=>squeeze([...c.getElementsByTagNameNS('*','p')].map(text).join(' '))).filter(Boolean).join(', ');if(t)blocks.push({kind:'table',text:t,page:0});}
    } else if(['sdt','sdtContent','ins','moveTo','customXml'].includes(e.localName))each(e);
  }};
  each(body);
  if(zip.has('word/footnotes.xml')){
    const notes=parse(await zip.text('word/footnotes.xml'));
    if(notes)for(const n of notes.getElementsByTagNameNS('*','footnote'))if(!n.getAttributeNS(n.namespaceURI,'type')){const t=squeeze([...n.getElementsByTagNameNS('*','p')].map(text).join(' ').replaceAll(MARK_ON+'*'+MARK_OFF,''));if(t)blocks.push({kind:'footnote',text:t,page:0});}
  }
  const core=zip.has('docProps/core.xml')&&parse(await zip.text('docProps/core.xml'));
  return {blocks,title:core&&squeeze(core.getElementsByTagNameNS('*','title')[0]?.textContent||'')||''};
}

const BLOCK=new Set('p div section article main aside header footer h1 h2 h3 h4 h5 h6 li blockquote pre tr caption figcaption dt dd table ul ol dl figure body hr'.split(' '));
const NEVER=new Set('head script style svg nav noscript iframe video audio canvas object picture img template'.split(' '));
export function readMarkup(root) {
  const blocks=[];let now='',kind='text';
  const flush=()=>{const t=squeeze(now);now='';if(t)blocks.push({kind,text:t,page:0});};
  const walk=(e,inherited)=>{for(const n of e.childNodes){
    if(n.nodeType===3){now+=n.nodeValue;continue;}
    if(n.nodeType!==1)continue;
    const name=n.localName.toLowerCase();
    if(NEVER.has(name)||n.hasAttribute('hidden'))continue;
    if(name==='br'){now+=' ';continue;}
    if(name==='math'){now+=' '+squeeze(n.getAttribute('alttext')||n.textContent)+' ';continue;}
    const type=n.getAttributeNS('http://www.idpf.org/2007/ops','type')||n.getAttribute('epub:type')||n.getAttribute('role')||'';
    if(name==='sup'||/noteref/.test(type)){now+=MARK_ON+squeeze(n.textContent)+MARK_OFF;continue;}
    if(!BLOCK.has(name)){walk(n,inherited);continue;}
    flush();
    const next=/^h[1-6]$/.test(name)?'heading':/^(?:fig)?caption$/.test(name)?'caption':name==='tr'?'table':/(?:foot|end)notes?\b/.test(type)&&!/ref/.test(type)?'footnote':/bibliography/.test(type)?'reference':inherited;
    const before=kind;kind=next;
    if(name==='tr')now=[...n.children].map(c=>squeeze(c.textContent)).filter(Boolean).join(', ');else walk(n,next);
    flush();kind=before;
  }};
  walk(root,'text');flush();
  return blocks;
}
const resolve=(base,href)=>{
  const out=base.split('/').slice(0,-1);
  for(const p of decodeURIComponent(href.split(/[?#]/)[0]).split('/')){if(p==='..')out.pop();else if(p&&p!=='.')out.push(p);}
  return out.join('/');
};
export async function readEpub(zip) {
  if(zip.has('META-INF/encryption.xml')&&/EncryptedData/.test(await zip.text('META-INF/encryption.xml'))&&!/obfuscation|adobe\.com\/pdf\/enc/i.test(await zip.text('META-INF/encryption.xml')))fail('This book is copy-protected, so it can only be opened by the shop’s own app.');
  const box=parse(await zip.text('META-INF/container.xml')||''),path=box?.getElementsByTagNameNS('*','rootfile')[0]?.getAttribute('full-path');
  const opf=path&&parse(await zip.text(path)||'');
  if(!opf)fail('This EPUB is damaged.');
  const items=new Map([...opf.getElementsByTagNameNS('*','item')].map(i=>[i.getAttribute('id'),i]));
  const blocks=[];
  for(const ref of opf.getElementsByTagNameNS('*','itemref')){
    const item=items.get(ref.getAttribute('idref'));
    if(!item||/\bnav\b/.test(item.getAttribute('properties')||'')||!/html/.test(item.getAttribute('media-type')||''))continue;
    const text=await zip.text(resolve(path,item.getAttribute('href')));if(!text)continue;
    const doc=parse(text,'application/xhtml+xml')||new DOMParser().parseFromString(text,'text/html'),body=doc.getElementsByTagName('body')[0];
    if(body)blocks.push(...readMarkup(body));
  }
  return {blocks,title:squeeze(opf.getElementsByTagNameNS('*','title')[0]?.textContent||'')};
}
export function readPlain(bytes,markdown=false) {
  let text;
  const wide=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':null;
  if(!wide&&bytes.subarray(0,4096).includes(0))fail('This is not a text file.');
  try{text=new TextDecoder(wide||'utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('windows-1252').decode(bytes);}
  const blocks=[];let title='',refs=false;
  for(const part of text.replace(/\r\n?/g,'\n').replace(/^---\n[\s\S]*?\n---\n/,'').split(/\n\s*\n/)){
    let lines=part.split('\n').map(l=>l.trim()).filter(Boolean);
    while(lines.length){
      const mark=/^(#{1,6})\s+(.*)/.exec(lines[0]);
      if(mark){const t=mark[2].replace(/#+$/,'').trim();title||=t;refs=/^(?:references|bibliography)$/i.test(t);blocks.push({kind:'heading',text:t,page:0});lines=lines.slice(1);continue;}
      const next=lines.findIndex((l,i)=>i&&/^(?:#{1,6}\s|[-*•]\s|\d+[.)]\s)/.test(l)),own=next<0?lines:lines.slice(0,next);
      let t=own.join(' ').replace(/([a-z])- (?=[a-z])/g,'$1-');
      if(markdown)t=t.replace(/^(?:[-*]|\d+[.)])\s+/,'').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\((?:[^)]*)\)/g,'$1').replace(/(\*\*|__|\*|`)(.+?)\1/g,'$2');
      t=squeeze(t);if(t)blocks.push({kind:refs?'reference':'text',text:t,page:0});
      lines=next<0?[]:lines.slice(next);
    }
  }
  return {blocks,title};
}
