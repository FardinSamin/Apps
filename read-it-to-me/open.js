import {readPages} from './engine/pdf-text.js';
import {readZip} from './engine/zip.js';
import {readDocx,readEpub,readPlain} from './engine/office.js';
export const MAX=75*1024*1024;
let library;
const pdfjs=()=>library??=import('./pdf.min.mjs').then(p=>{p.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',import.meta.url).href;return p;});
export async function openPdf(bytes) {
  const lib=await pdfjs();
  const task=lib.getDocument({data:bytes.slice(),isEvalSupported:false,enableXfa:false,verbosity:0});
  try{return await task.promise;}
  catch(e){
    if(e?.name==='PasswordException')throw new Error('This PDF needs a password. Save a copy without one, then open that.');
    throw new Error('This PDF is damaged or is not a PDF.');
  }
}
export async function pdfBlocks(bytes,{columns=0,onPage=()=>{}}={}) {
  const pdf=await openPdf(bytes);
  try{
    if(pdf.numPages>1200)throw new Error('This PDF has more than 1,200 pages. Split it, then open a part.');
    const pages=[];
    for(let n=1;n<=pdf.numPages;n++){
      onPage(n,pdf.numPages);
      const page=await pdf.getPage(n),view=page.getViewport({scale:1}),text=await page.getTextContent();
      pages.push({width:view.width,height:view.height,items:text.items.filter(i=>i.str).map(i=>{
        const [a,b,c,d,e,f]=view.transform,[p,q,r,s,x,y]=i.transform,ax=a*p+c*q,ay=b*p+d*q;
        return {str:i.str,x:a*x+c*y+e,y:b*x+d*y+f,w:i.width,size:Math.hypot(r,s),font:i.fontName,level:Math.abs(ay)<Math.abs(ax)*.2&&ax>0};
      }).filter(i=>i.level)});
      page.cleanup();
    }
    const {blocks,info}=readPages(pages,{columns});
    let title='';try{title=((await pdf.getMetadata()).info?.Title||'').trim();}catch{}
    return {blocks,info,title};
  }finally{pdf.loadingTask?.destroy?.();}
}
export async function readFile(file,onPage) {
  if(!file.size)throw new Error('This file is empty.');
  if(file.size>MAX)throw new Error('This file is larger than 75 MB.');
  let bytes;try{bytes=new Uint8Array(await file.arrayBuffer());}catch{throw new Error('The browser could not read this file.');}
  const head=String.fromCharCode(...bytes.subarray(0,1024)),name=file.name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').trim(),ext=/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase();
  let format,found;
  if(head.includes('%PDF-')){format='pdf';found=await pdfBlocks(bytes,{onPage});}
  else if(head.startsWith('PK\x03\x04')){
    const zip=await readZip(bytes);
    if(zip.has('word/document.xml')){format='docx';found=await readDocx(zip);}
    else if(zip.has('META-INF/container.xml')){format='epub';found=await readEpub(zip);}
    else throw new Error(zip.has('library.json')?'This is a backup. Use Restore, under Settings.':'This is not a kind of file the app can open. It opens PDF, DOCX, EPUB, TXT and Markdown.');
  } else if(head.startsWith('\xD0\xCF\x11\xE0'))throw new Error('This is an old Word file or a protected one. Save it as .docx, then open that.');
  else if(['txt','md','markdown','text'].includes(ext)||file.type.startsWith('text/plain')){format=ext==='md'||ext==='markdown'?'md':'txt';found=readPlain(bytes,format==='md');}
  else throw new Error('This is not a kind of file the app can open. It opens PDF, DOCX, EPUB, TXT and Markdown.');
  const info={pages:0,twoColumns:[],empty:[],...found.info},words=found.blocks.reduce((n,b)=>n+b.text.length,0);
  if(format==='pdf'&&words<40*Math.max(1,info.pages/4))throw new Error('The pages of this PDF are pictures, probably scans, so there are no words to read. Run it through text recognition (OCR) first, then open the result.');
  if(!words)throw new Error('There is no text in this file.');
  const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].slice(0,16).map(x=>x.toString(16).padStart(2,'0')).join('');
  const fromFile=/[\w)] [\w(]/.test(found.title)&&!/\.(?:docx?|tex|pdf|dvi|indd|qxd)\b|^(?:microsoft word|untitled|title|manuscript|template|layout)/i.test(found.title)&&found.title;
  const firstHead=found.blocks.slice(0,6).find(b=>b.kind==='heading'&&b.text.length>12)?.text.replace(/[\uE000][^\uE001]*\uE001/g,'');
  return {id,format,title:(fromFile||firstHead||name||'Untitled').slice(0,300),blocks:found.blocks,info,bytes};
}
