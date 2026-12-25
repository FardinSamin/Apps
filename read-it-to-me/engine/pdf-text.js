export const MARK_ON='\uE000',MARK_OFF='\uE001';

const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[s.length>>1];};
const plain=s=>s.replace(/[\uE000\uE001]/g,'');
const ligatures={'ﬀ':'ff','ﬁ':'fi','ﬂ':'fl','ﬃ':'ffi','ﬄ':'ffl','ﬅ':'st','ﬆ':'st'};
const codes={'\x1B':'ff','\x1C':'fi','\x1D':'fl','\x1E':'ffi','\x1F':'ffl','\x0B':'ff','\x0C':'fi','\x0D':'fl','\x0E':'ffi','\x0F':'ffl','\x15':'–','\x16':'—','\x10':'“','\x11':'”'};
const accents={'¨':'\u0308','´':'\u0301','ˆ':'\u0302','˜':'\u0303','ˇ':'\u030C'};
const letters=s=>s.replace(/([¨´ˆ˜ˇ])\s?([A-Za-zı])/g,(all,a,c)=>{const one=((c==='ı'?'i':c)+accents[a]).normalize('NFC');return one.length===1?one:all;})
  .replace(/^(?:[A-Za-z] ){5,}[A-Za-z]$/,all=>all.replace(/ /g,''));
const tidy=s=>s.replace(/[\x0B-\x11\x15\x16\x1B-\x1F]/g,c=>codes[c]||'').replace(/[ﬀ-ﬆ]/g,c=>ligatures[c]||c).replace(/[\u0000-\u0008\u000B-\u001F\uFFFD]/g,'').replace(/[\u00A0\u2000-\u200A]/g,' ').replace(/[\u200B-\u200D\uFEFF]/g,'');

function bodySize(pages) {
  const count=new Map();
  for(const p of pages)for(const i of p.items){const k=Math.round(i.size*2)/2;count.set(k,(count.get(k)||0)+i.str.length);}
  return [...count].sort((a,b)=>b[1]-a[1])[0]?.[0]||10;
}

function segments(page,body) {
  const items=page.items.map(i=>({...i,str:tidy(i.str)})).filter(i=>i.str.trim()&&i.size>2);
  const main=[],small=[],capitals=[];
  const tall=i=>/^[A-ZÀ-Þ]$/.test(i.str.trim())&&i.size>body*2&&items.filter(o=>o!==i&&o.size<body*1.15&&o.x>=i.x+i.w-1&&o.x-i.x-i.w<body*1.5&&o.y<=i.y+body*.4&&o.y>i.y-i.size*.95).length>1;
  for(const i of items)if(tall(i))capitals.push(i);else (i.size<body*.8&&i.str.trim().length<=12?small:main).push(i);
  const rows=[];
  for(const i of main.sort((a,b)=>a.y-b.y||a.x-b.x)){
    const row=rows.findLast(r=>Math.abs(r.y-i.y)<=Math.min(r.size,i.size)*.32);
    if(row){row.items.push(i);row.size=Math.max(row.size,i.size);}else rows.push({y:i.y,size:i.size,items:[i]});
  }
  let out=[];
  const strip=[];
  for(const r of rows){
    r.items.sort((a,b)=>a.x-b.x);
    let end=null;
    for(const i of r.items){
      if(end!==null&&i.x-end>r.size*.6)strip.push([end,i.x,r]);
      end=Math.max(end??0,i.x+i.w);
    }
  }
  let split=null,most=0;
  for(let x=page.width*.3;x<=page.width*.7;x+=1){
    const n=new Set(strip.filter(g=>g[0]<=x&&g[1]>=x).map(g=>g[2])).size;
    if(n<=most)continue;
    const ends=rows.map(r=>[r.items[0].x,Math.max(...r.items.map(i=>i.x+i.w))]);
    const over=ends.filter(e=>e[0]<x-15&&e[1]>x+15).length,beside=ends.length-over;
    if(n>=2&&n>=over*.5&&n+beside>=10||n>=Math.max(6,rows.length*.25)){most=n;split=x;}
  }
  for(const r of rows){
    let s=null;
    for(const i of r.items){
      const gap=s?i.x-s.x1:0;
      if(!s||gap>Math.max(1.25*r.size,6)||gap>5&&Math.max(i.size,s.parts.at(-1).size)>1.5*Math.min(i.size,s.parts.at(-1).size)&&s.x1-s.x0>i.size||split!==null&&gap>r.size*.6&&s.x1<=split+1&&i.x>=split-1){s={x0:i.x,x1:i.x+i.w,y:i.y,size:0,parts:[]};out.push(s);}
      s.parts.push({str:i.str,x0:i.x,x1:i.x+i.w,size:i.size,font:i.font,mark:false});
      s.x1=Math.max(s.x1,i.x+i.w);
    }
  }
  for(const s of out)s.size=mainSize(s);
  const loose=[];
  for(const i of small.sort((a,b)=>a.x-b.x)){
    let best=null,near=1e9;
    for(const s of out){
      const up=s.y-i.y;
      if(up<-s.size*.45||up>s.size*.75)continue;
      const gap=Math.max(s.x0-(i.x+i.w),i.x-s.x1,0);
      if(gap<=s.size*.45&&gap+Math.abs(up)*.1<near){near=gap+Math.abs(up)*.1;best=s;}
    }
    if(best){
      best.parts.push({str:i.str,x0:i.x,x1:i.x+i.w,size:i.size,font:i.font,mark:best.y-i.y>best.size*.18});
      best.x0=Math.min(best.x0,i.x);best.x1=Math.max(best.x1,i.x+i.w);
    } else loose.push(i);
  }
  const rest=[];
  for(const i of loose.sort((a,b)=>a.y-b.y||a.x-b.x)){
    const s=rest.findLast(s=>Math.abs(s.y-i.y)<i.size*.35&&i.x-s.x1<i.size*1.3&&i.x>=s.x0);
    if(s){s.parts.push({str:i.str,x0:i.x,x1:i.x+i.w,size:i.size,font:i.font,mark:false});s.x1=i.x+i.w;}
    else rest.push({x0:i.x,x1:i.x+i.w,y:i.y,size:i.size,parts:[{str:i.str,x0:i.x,x1:i.x+i.w,size:i.size,font:i.font,mark:false}]});
  }
  out=out.concat(rest);
  for(const s of out)finish(s);
  for(const c of capitals){
    const s=out.filter(s=>s.x0>=c.x+c.w-1&&s.x0-c.x-c.w<body*1.5&&s.y>c.y-c.size*.95&&s.y<=c.y+body*.4).sort((a,b)=>a.y-b.y)[0];
    if(s)s.capital=c.str.trim();else {const own={x0:c.x,x1:c.x+c.w,y:c.y,size:c.size,parts:[{str:c.str,x0:c.x,x1:c.x+c.w,size:c.size,font:c.font,mark:false}]};finish(own);out.push(own);}
  }
  return out.filter(s=>plain(s.text).trim());
}
function mainSize(s){const n=new Map();for(const p of s.parts)n.set(p.size,(n.get(p.size)||0)+p.str.length);return [...n].sort((a,b)=>b[1]-a[1])[0][0];}
function finish(s) {
  s.parts.sort((a,b)=>a.x0-b.x0);
  let text='',end=null,mark=false;
  const fonts=new Map();
  for(const p of s.parts){
    if(p.mark!==mark){text+=p.mark?MARK_ON:MARK_OFF;mark=p.mark;}
    if(end!==null&&p.x0-end>s.size*.16&&!/\s$/.test(plain(text))&&!/^\s/.test(p.str)&&!p.mark)text+=' ';
    text+=p.str;end=p.x1;
    if(!p.mark)fonts.set(p.font,(fonts.get(p.font)||0)+p.str.trim().length);
  }
  if(mark)text+=MARK_OFF;
  s.text=letters(text.replace(/\s+/g,' ').trim());
  s.font=[...fonts].sort((a,b)=>b[1]-a[1])[0]?.[0];
}

const pattern=s=>plain(s).toLowerCase().replace(/\d+/g,'#').replace(/\s+/g,' ').trim();
const pageNumber=/^[\s–—-]*(?:page\s*)?(?:\d{1,4}|[ivxlc]{1,7})(?:\s*(?:of|\/)\s*\d{1,4})?[\s–—-]*$/i;
function removeRunning(pages) {
  const seen=new Map(),rows=new Map();
  pages.forEach((p,n)=>{
    const ys=[...new Set(p.segs.map(s=>Math.round(s.y)))].sort((a,b)=>a-b);
    rows.set(p,{first:ys[0],second:ys.find(y=>y>ys[0]+3),last:ys.at(-1),beforeLast:ys.findLast(y=>y<ys.at(-1)-3)});
    for(const s of p.segs){const k=pattern(s.text);if(!seen.has(k))seen.set(k,[]);seen.get(k).push({n,y:s.y});}
  });
  const need=pages.length<6?Math.max(2,Math.ceil(pages.length/2)):3;
  let removed=0;
  for(const [n,p] of pages.entries()){
    const {first,second,last,beforeLast}=rows.get(p);
    p.segs=p.segs.filter(s=>{
      const top=s.y<=first+2,low=s.y>=last-2;
      const edge=s.y<p.height*.2&&s.y<=(second??first)+2||s.y>p.height*.82&&s.y>=(beforeLast??last)-2;
      if(!edge)return true;
      const text=plain(s.text).trim(),places=new Set((seen.get(pattern(text))||[]).filter(a=>Math.abs(a.y-s.y)<6).map(a=>a.n));
      const apart=top&&s.y<p.height*.11&&second-first>s.size*1.7||low&&s.y>p.height*.9&&last-beforeLast>s.size*1.7;
      const turns=places.size>1&&(top||low)&&pages.length>3&&pattern(text).length>6&&[...places].every(a=>(a-n)%2===0)&&[...places].some(a=>Math.abs(a-n)===2);
      const gone=pages.length>1&&(places.size>=need||turns)&&pattern(text).length>1||pageNumber.test(text)&&(top||low)
        ||pages.length>1&&apart&&text.length<110&&/^\d{1,4}\s+\D|\D\s+\d{1,4}$/.test(text)&&!/[.!?]$/.test(text);
      if(gone)removed++;
      return !gone;
    });
  }
  return removed;
}
function removeLineNumbers(pages) {
  let removed=0;
  for(const p of pages){
    const digits=p.segs.filter(s=>/^\d{1,4}$/.test(plain(s.text)));
    for(const side of [-1,1]){
      const groups=new Map();
      for(const s of digits){const k=Math.round((side<0?s.x1:s.x0)/4);groups.set(k,[...(groups.get(k)||[]),s]);}
      for(const g of groups.values()){
        const v=g.sort((a,b)=>a.y-b.y).map(s=>Number(plain(s.text)));
        const rising=v.filter((x,i)=>i&&x>v[i-1]&&x-v[i-1]<=5).length;
        const words=p.segs.filter(s=>!g.includes(s)&&s.x1-s.x0>p.width*.3);
        if(v.length>=5&&rising>=v.length-2&&words.length&&g.every(s=>words.every(w=>side<0?s.x1<=w.x0+2:s.x0>=w.x1-2))){
          p.segs=p.segs.filter(s=>!g.includes(s));removed+=v.length;
        }
      }
    }
  }
  return removed;
}

export function findGutter(segs,width) {
  const lines=segs.filter(s=>plain(s.text).trim().length>3);
  if(lines.length<8)return null;
  let best=null;
  for(let x=width*.36;x<=width*.64;x+=1.5){
    const left=lines.filter(s=>s.x1<=x+1),right=lines.filter(s=>s.x0>=x-1),cross=lines.length-left.length-right.length;
    if(left.length<4||right.length<4)continue;
    const room=Math.min(...right.map(s=>s.x0))-Math.max(...left.map(s=>s.x1));
    const score=cross*3-Math.min(left.length,right.length)*.2-Math.min(room,20)*.05;
    if(!best||score<best.score)best={x,score,cross,left,right};
  }
  if(!best)return null;
  const {left,right,cross}=best,wide=a=>a.filter(s=>s.x1-s.x0>width*.2).length;
  if(cross>(left.length+right.length)*.45||wide(left)<3||wide(right)<3)return null;
  const range=a=>[Math.min(...a.map(s=>s.y)),Math.max(...a.map(s=>s.y))],[a,b]=range(left),[c,d]=range(right);
  if(Math.min(b,d)-Math.max(a,c)<20)return null;
  const starts=all=>{const a=all.filter(s=>s.x1-s.x0>width*.2),n=new Map();for(const s of a){const k=Math.round(s.x0/3);n.set(k,(n.get(k)||0)+1);}return Math.max(...n.values())/a.length;};
  if(starts(left)<.3||starts(right)<.3)return null;
  return best.x;
}

export function findAside(segs,width) {
  const all=[...segs].sort((a,b)=>a.y-b.y);
  let best=null;
  for(const right of [false,true])for(let at=.1;at<=.38;at+=.006){
    const x=width*(right?1-at:at);
    let run=[];
    const judge=()=>{
      const near=run.filter(s=>s.x1-s.x0>width*.48),line=median(near.map(s=>s.x0)),last=near.findLast(s=>Math.abs(s.x0-line)<3);
      if(last&&run.some(s=>s.y>last.y+last.size&&s.x1-s.x0>width*.25&&s.x0>line+width*.08))run=run.filter(s=>s.y<=last.y+last.size*2);
      const aside=run.filter(s=>right?s.x0>=x:s.x1<=x),main=run.filter(s=>!aside.includes(s)),wide=main.filter(s=>s.x1-s.x0>width*.48);
      const said=aside.filter(s=>wordy(s.text)>.5);
      if(said.length<4||wide.length<4||said.reduce((n,s)=>n+s.text.length,0)<50)return;
      const room=right?Math.min(...aside.map(s=>s.x0))-Math.max(...main.map(s=>s.x1)):Math.min(...main.map(s=>s.x0))-Math.max(...aside.map(s=>s.x1));
      if(room<5)return;
      const edge=median(wide.map(s=>s.x0));
      if(wide.filter(s=>Math.abs(s.x0-edge)<3).length<wide.length*.5)return;
      if(aside.filter(s=>main.some(m=>Math.abs(m.y-s.y)<.4)).length>aside.length*.7)return;
      const score=wide.length+aside.length+Math.min(room,20)*.05;
      if(!best||score>best.score)best={score,aside,main,above:all.filter(s=>s.y<run[0].y&&!run.includes(s)),below:all.filter(s=>s.y>=run[0].y&&!run.includes(s))};
    };
    for(const s of all){if(s.x0<x-1&&s.x1>x+1){judge();run=[];}else run.push(s);}
    judge();
  }
  return best;
}
function regions(page,columns) {
  const beside=columns?null:findAside(page.segs,page.width);
  if(!beside)return inColumns(page,columns);
  const parts=[beside.above,beside.main,beside.below].map(segs=>inColumns({...page,segs},0)),aside=beside.aside;aside.aside=true;
  return {two:parts.some(p=>p.two),list:[...parts[0].list,...parts[1].list,aside,...parts[2].list].filter(l=>l.length)};
}
function inColumns(page,columns) {
  const {segs,width}=page;
  let gutter=columns===1?null:findGutter(segs,width);
  if(!columns&&gutter===null&&page.usual){
    const x=page.usual,wide=a=>a.filter(s=>s.x1-s.x0>width*.25).length,l=segs.filter(s=>s.x1<=x+2),r=segs.filter(s=>s.x0>=x-2);
    if(wide(l)>1&&wide(r)>1&&segs.length-l.length-r.length<=(l.length+r.length)*.25)gutter=x;
  }
  if(columns===2&&gutter===null&&segs.length>1){
    const near=segs.map(s=>s.x0).filter(x=>x>width*.42&&x<width*.62);
    gutter=near.length?median(near)-3:width/2;
  }
  if(gutter===null)return {two:false,list:[segs]};
  const left=[],right=[],across=[];
  const cells=new Map();for(const s of segs){const k=[...cells.keys()].find(y=>Math.abs(y-s.y)<2)??s.y;cells.set(k,[...(cells.get(k)||[]),s]);}
  const level=[...cells].sort((a,b)=>a[0]-b[0]).map(([y,r])=>({y,r,many:r.length>3&&r.every(s=>s.x1-s.x0<width*.25)}));
  for(const c of level){
    const n=c.r.filter(s=>/^[\d.,%±()–−x-]+$/.test(plain(s.text)));
    c.row=c.many&&n.length>=c.r.length/2&&n.some(s=>s.x1<gutter)&&n.some(s=>s.x0>gutter);
  }
  for(let i=level.length-2;i>=0;i--)if(level[i+1].row&&level[i].r.length>1&&level[i+1].y-level[i].y<level[i].r[0].size*2&&level[i].r.every(s=>/^[A-ZÀ-Þ#|\d]/.test(plain(s.text))&&!/[.,;]$/.test(plain(s.text))))level[i].row=true;
  const rows=new Set(level.filter(c=>c.row).flatMap(c=>c.r));
  for(const s of segs)(rows.has(s)?across:s.x1<=gutter+3?left:s.x0>=gutter-3?right:across).push(s);
  across.sort((a,b)=>a.y-b.y);
  const list=[];
  let l=left,r=right;
  const upTo=y=>{const cut=a=>[a.filter(s=>s.y<y),a.filter(s=>s.y>=y)];const [la,lb]=cut(l),[ra,rb]=cut(r);if(la.length)list.push(la);if(ra.length)list.push(ra);l=lb;r=rb;};
  let band=null;
  for(const s of across){
    if(band&&s.y-band.at(-1).y<=Math.max(s.size,band.at(-1).size)*2.2){
      const between=x=>x.filter(q=>q.y>=band[0].y-1&&q.y<=s.y+1);
      for(const q of [...between(l),...between(r)]){band.push(q);l=l.filter(z=>z!==q);r=r.filter(z=>z!==q);}
      band.push(s);band.sort((a,b)=>a.y-b.y);continue;
    }
    upTo(s.y);band=[s];list.push(band);
  }
  if(l.length)list.push(l);if(r.length)list.push(r);
  return {two:true,list};
}

const wordy=s=>(plain(s).match(/[A-Za-zÀ-ÿ]{3,}/g)||[]).join('').length/Math.max(1,plain(s).replace(/\s/g,'').length);
const captionStart=/^(?:(?:supplementary|extended data|appendix)\s+)?(?:fig(?:ure|\.)?|table|scheme|algorithm|listing|box|chart|exhibit|plate)\s*(?:[A-Z]?\d+(?:\.\d+)*[a-z]?|[IVX]+)\s*(?:[.:|–—]|$)/i;
const referencesTitle=/^(?:\d+\.?\s+|[IVX]+\.\s+)?(?:references(?: and notes| cited)?|bibliography|works cited|literature cited|r\s?e\s?f\s?e\s?r\s?e\s?n\s?c\s?e\s?s|références(?: bibliographiques)?|bibliographie|literatur(?:verzeichnis)?|referencias(?: bibliográficas)?|bibliografía|referências|riferimenti bibliografici|bibliografia|kaynaklar|literatura)$/i;
const numbered=/^(?:\d{1,2}(?:\.\d{1,2}){0,3}\.?|[A-Z]\.(?:\d+\.?)*|[IVX]{1,5}\.)\s+[A-ZÀ-Þ]/;
const namedHead=/^(?:abstract|summary|introduction|background|related work|methods?|materials and methods|results|results and discussion|discussion|conclusions?|limitations|acknowledge?ments?|appendix(?: [A-Z])?|keywords|data availability|funding)\.?$/i;

const publisher=/^(?:Permission to make digital or hard copies|Contents lists available at|journal homepage:|(?:©|Copyright\s*(?:©|\([cC]\)|(?:held |is held )?by\b|\d{4}\b)|& (?=\d{4}))[^.]{0,60}(?:\d{4}|Verlag|Press|Elsevier|Springer|Wiley)|Received:?\s(?:in\s|on\s)?(?=.{0,20}\d).{4,40}(?:accepted|revised|published)|0?\d{3,4}-\d{3}[\dX]\/)/i;
function blocks(segs,body,font,pageNo) {
  for(const s of [...segs])if(/^(?:\d{1,2}|[*†‡§])$/.test(s.text)){
    const own=segs.find(o=>o!==s&&o.x0>s.x1&&o.x0-s.x1<o.size*3&&o.y-s.y>o.size*.1&&o.y-s.y<o.size*.8&&s.size<o.size*.85);
    if(own){own.text=MARK_ON+s.text+MARK_OFF+own.text;own.x0=s.x0;segs=segs.filter(o=>o!==s);}
  }
  const lines=[];
  for(const s of [...segs].sort((a,b)=>a.y-b.y||a.x0-b.x0)){
    const line=lines.findLast(l=>Math.abs(l.y-s.y)<=Math.min(l.size,s.size)*.35);
    if(line){line.cells.push(s);line.x0=Math.min(line.x0,s.x0);line.x1=Math.max(line.x1,s.x1);}
    else lines.push({y:s.y,size:s.size,x0:s.x0,x1:s.x1,font:s.font,cells:[s]});
  }
  if(!lines.length)return [];
  for(const l of lines){
    l.cells.sort((a,b)=>a.x0-b.x0);
    l.text=l.cells.map(c=>c.text).join(' ');
    l.size=Math.max(...l.cells.map(c=>c.size));
    l.wordy=wordy(l.text);
    l.gaps=l.cells.slice(1).map((c,i)=>[l.cells[i].x1,c.x0]);
  }
  const level=(a,b)=>!!a&&!!b&&a.gaps.some(g=>b.gaps.some(k=>Math.min(g[1],k[1])-Math.max(g[0],k[0])>a.size*.9));
  const full=lines.filter(l=>l.cells.length===1&&l.x1-l.x0>0);
  const left=median(full.map(l=>l.x0)),right=[...full.map(l=>l.x1)].sort((a,b)=>a-b)[Math.floor(full.length*.8)]||0;
  const steps=[];for(let i=1;i<lines.length;i++){const d=lines[i].y-lines[i-1].y;if(Math.abs(lines[i].size-lines[i-1].size)<1&&d>0&&d<lines[i].size*3)steps.push(d);}
  const lead=median(steps)||body*1.2;
  const mathy=l=>plain(l.text).trim().length<=3&&l.wordy===0&&!/[\].,;)]$|^(?:\d+|[•▪–—-])$/.test(plain(l.text).trim())||l.wordy<.45&&(/[=∑∫∏√≤≥≈±∂∇∈⊂×÷<>]/.test(l.text)||/\(\d+[a-z]?\)$/.test(plain(l.text))&&l.cells.length>1);
  const out=[];let b=null;
  const start=(l,kind)=>{b={kind,page:pageNo,lines:[l],size:l.size,x0:l.x0,y:l.y};out.push(b);};
  let lastBody=-1;lines.forEach((l,i)=>{if(l.size>=body*.94&&l.wordy>.4)lastBody=i;});
  lines.forEach((l,i)=>{
    const prev=lines[i-1],next=lines[i+1],text=plain(l.text).trim(),gap=prev?l.y-prev.y:0;
    const small=l.size<body*.93;
    const words=(text.match(/[A-Za-zÀ-ÿ]{2,}/g)||[]).length,open=(b?.kind==='text'||b?.kind==='caption')&&prev&&gap<lead*1.35&&Math.abs(l.size-b.size)<body*.12&&l.x0<left+l.size*2&&!/[.!?:]["”’')\]]*$/.test(plain(prev.text));
    const spans=l.x0<left+l.size*2.5&&l.x1>right-l.size*1.5;
    const running=l.wordy>.5&&!level(l,prev)&&!level(l,next)&&(l.cells.length<3||words>=l.cells.length*1.8||open&&b.kind==='text'&&b.lines.length>1||/[,(-]$/.test(text)||!!next&&next.cells.length<3&&/^[a-zà-ÿ]/.test(plain(next.text)))&&(open||spans&&(prev?.cells.length===1&&prev.wordy>.5||next?.cells.length===1&&next.wordy>.5))||open&&words>=3&&l.cells.length<=2&&!level(l,next);
    if(publisher.test(text)&&!open){start(l,'footnote');return;}
    const heading=!(l.size<=body*1.12&&next&&/^[a-zà-ÿ]/.test(plain(next.text))&&next.y-l.y<lead*1.35&&Math.abs(next.size-l.size)<.6&&l.x1>right-l.size*4)&&text.length<130&&l.cells.length<=2&&l.wordy>.45&&!/[.,;:]$/.test(text.replace(/\betc\.$/,''))&&
      (l.size>body*1.12||(l.font!==font&&l.size>=body*.95&&(numbered.test(text)||namedHead.test(text)||(gap>lead*1.35&&text.length<80&&/^[A-Z]/.test(text)&&lines[i+1]?.font===font))))||
      referencesTitle.test(text)||/^[A-Z]/.test(text)&&namedHead.test(text)&&l.font!==lines[i+1]?.font&&l.cells.length===1||(numbered.test(text)&&text.length<70&&gap>lead*1.3&&!/[.,;]$/.test(text)&&l.x1<right-l.size*3);
    if(!running&&mathy(l)||b?.kind==='equation'&&gap<lead*2.2&&l.wordy<.35&&(l.x0>left+body||l.cells.length>1)){
      if(b?.kind==='equation'&&gap<lead*3)b.lines.push(l);else start(l,'equation');return;
    }
    if(captionStart.test(text)&&(!prev||gap>lead*.9||small)&&!(b?.kind==='text'&&gap<=lead*1.25&&!small&&!/[.!?]$/.test(plain(prev.text)))){start(l,'caption');return;}
    if(!running&&l.cells.length>1&&!heading&&(l.cells.length>2||lines[i+1]?.cells.length>1||prev?.cells.length>1)){
      if(b?.kind==='table'&&gap<lead*2.6)b.lines.push(l);else start(l,'table');return;
    }
    const mark=l.text.startsWith(MARK_ON)||/^(?:\d{1,2}|[*†‡§¶])\s?[A-Z]/.test(text);
    if(l.text.startsWith(MARK_ON)||small&&i>lastBody&&mark){start(l,'footnote');return;}
    if(b?.kind==='footnote'&&Math.abs(l.size-b.size)<.6&&gap<l.size*1.5){b.lines.push(l);return;}
    if(heading){
      if(b?.kind==='heading'&&Math.abs(b.size-l.size)<.6&&gap<l.size*1.9&&!numbered.test(text)&&!namedHead.test(text))b.lines.push(l);else start(l,'heading');return;
    }
    if(!b||['heading','equation','table'].includes(b.kind)||b.kind==='footnote'){start(l,'text');return;}
    const p=plain(prev.text),ended=/[.!?:]["”’')\]]*$/.test(p);
    const base=b.lines.length>1?median(b.lines.slice(1).map(x=>x.x0)):left;
    const breakHere=gap>Math.max(lead*1.42,l.size*1.15)&&gap>lead*1.42||Math.abs(l.size-b.size)>body*.12
      ||l.x0>base+l.size*.75&&l.x0<base+l.size*5&&ended&&b.kind==='text'
      ||ended&&prev.x1<right-(right-left)*.2&&b.kind==='text'&&l.x0<=base+l.size*.5&&l.x1>prev.x1
      ||/^(?:[•▪◦‣]|\(?[a-z0-9]{1,2}\)|\[\d{1,3}\])\s/.test(text)&&l.x0<=b.x0+2&&gap>=lead*.8;
    if(breakHere)start(l,b.kind==='caption'&&gap<lead*1.3&&Math.abs(l.size-b.size)<.6?'caption':'text');else b.lines.push(l);
  });
  out.forEach((c,i)=>{
    if(c.kind!=='caption'||!/^fig/i.test(plain(c.lines[0].text)))return;
    for(let n=i-1;n>=0&&['text','table','equation'].includes(out[n].kind);n--){
      const o=out[n],t=plain(o.lines.map(l=>l.text).join(' '));
      if(o.kind!=='text')continue;
      if(/[.!?:;,]$|[a-z]{2}[.!?]\s/.test(t)||!o.lines.every(l=>(l.font!==font||l.size<body*.93)&&l.x1-l.x0<(right-left)*.85))break;
      o.kind='table';
    }
  });
  return out;
}

function joinLines(lines,vocabulary) {
  let text='';
  for(const l of lines){
    const next=l.text;
    if(!text){text=next;continue;}
    const cut=/([A-Za-zÀ-ÿ]+)[-\u00AD\u2010]$/.exec(text),go=/^([a-zà-ÿ]+)/.exec(next);
    if(cut&&go){
      const a=cut[1].toLowerCase(),b=go[1].toLowerCase();
      const keep=!text.endsWith('\u00AD')&&!vocabulary.words.has(a+b)&&(vocabulary.hyphens.has(a+'-'+b)||a.length>2&&b.length>2&&vocabulary.words.has(a)&&vocabulary.words.has(b));
      text=(keep?text.slice(0,-1)+'-':text.slice(0,-1))+next;
    } else if(/[A-Za-z]-$/.test(text)&&/^[A-Z]/.test(next)&&vocabulary.names.has(/([A-Za-zÀ-ÿ]+)-$/.exec(text)[1]+/^[A-Za-zÀ-ÿ]+/.exec(next)[0]))text=text.slice(0,-1)+next;
    else text+=(/[-–—/]$/.test(text)&&/^[A-Za-z0-9]/.test(next)&&!/\s[-–—]$/.test(text)?'':' ')+next;
  }
  return text.replace(/\u00AD/g,'').replace(/\s+([,.;:!?)\]])/g,'$1').replace(/\s+/g,' ').trim();
}
function learn(pages) {
  const words=new Set(),hyphens=new Set(),names=new Set();
  for(const p of pages)for(const s of p.segs){
    const list=plain(s.text).split(/\s+/);
    list.forEach((w,i)=>{
      const last=i===list.length-1,clean=w.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ-]+$/g,'').toLowerCase();
      if(!clean||last&&/-$/.test(w))return;
      const name=/[a-z][A-Z]/.test(w)&&/[A-Za-zÀ-ÿ]{4,}/.exec(w);if(name)names.add(name[0]);
      if(/^[a-zà-ÿ]+(?:-[a-zà-ÿ]+)+$/.test(clean))hyphens.add(clean);else if(/^[a-zà-ÿ]+$/.test(clean)&&!(i===0&&!/^[A-ZÀ-Þ]/.test(w)))words.add(clean);
    });
  }
  return {words,hyphens,names};
}

function listWithoutTitle(found) {
  if(found.some(b=>b.kind==='heading'&&referencesTitle.test(plain(b.lines.map(l=>l.text).join(' ')))))return;
  const starts=[];
  found.forEach((b,i)=>{if(b.kind!=='heading')for(const l of b.lines){const m=/^(\d{1,3})\.\s+[A-ZÀ-Þ]/.exec(plain(l.text));if(m)starts.push({n:+m[1],i});}});
  for(let s=starts.length-1;s>=0;s--){
    if(starts[s].n!==1||starts[s].i<found.length*.4)continue;
    let want=2,end=starts[s].i;
    for(const t of starts.slice(s+1))if(t.n>=want&&t.n<=want+3){want=t.n+1;end=t.i;}
    const list=found.slice(starts[s].i,end+1),years=list.flatMap(b=>b.lines).filter(l=>/\b(?:1[89]|20)\d\d\b/.test(plain(l.text))).length;
    const people=list.flatMap(b=>b.lines).filter(l=>/^\d{1,3}\.\s+(?:[A-ZÀ-Þ]\.|\S+(?:\s\S+)?,?\s+[A-ZÀ-Þ]{1,3}(?:[.,]|\s))/.test(plain(l.text))).length;
    if(want<=8||years<want*.6||people<starts.slice(s).length*.5)continue;
    for(let i=starts[s].i;i<found.length&&(i<=end||found[i].kind==='text'&&/^[a-z\d]/.test(plain(found[i].lines[0].text)));i++)if(['text','table','equation','footnote'].includes(found[i].kind))found[i].kind='reference';
    return;
  }
}

const source=t=>/\b(?:1[89]|20)\d\d[a-z]?\b|\bdoi\b|https?:|\barXiv\b|\bpp?\.\s?\d|\bin press\b|\bet al\.$|^\[\d+\]/i.test(t);
const lettered=/^(?:appendix\b|supplement|[A-Z](?:\.\d+)*\.?\s|acknowledg|about the)/i;
const capitals=/^[A-Z](?:\.\d+)*\.?\s+(?=(?:.*[A-Z]){5})[A-Z\d][A-Z\d\s:'’&()/–-]*$/;
const life=/\b(?:received|earned|obtained|holds) (?:the|his|her|their|an?) .{0,40}(?:degree|Ph\.?\s?D|B\.?\s?S|M\.?\s?S)|\bis (?:currently |now )?(?:an?|the) .{0,60}(?:professor|student|researcher|engineer|scientist|fellow|member)\b/i;
function sources(found,body) {
  const about=found.map(b=>plain(b.lines.map(l=>l.text).join(' ')).trim());
  const said=i=>{const t=about[i],n=t.split(/\s+/).length;return ['text','footnote'].includes(found[i].kind)&&n>=18&&!source(t)&&!life.test(t)&&(t.match(/\b(?:the|of|and|that|is|are|was|were|we|to|in|for|with|as|by|this|it)\b/gi)||[]).length/n>=.22;};
  let inside=false,from=0;
  found.forEach((b,i)=>{
    const t=about[i];
    if(b.kind==='heading'){
      if(referencesTitle.test(t)){inside=true;from=i;return;}
      if(inside&&(lettered.test(t)||b.size>body*1.12))inside=false;
      return;
    }
    if(!inside)return;
    if(b.lines.length<3&&t.length<90&&capitals.test(t)&&![i+1,i+2].every(n=>found[n]&&source(about[n]))){b.kind='heading';inside=false;return;}
    if(said(i)&&(t.split(/\s+/).length>=70||[1,2,3,4,5].some(n=>found[i+n]&&said(i+n)))){
      inside=false;
      for(let n=i-1;n>from&&i-n<4&&!source(about[n])&&/^[A-Z\d]/.test(about[n])&&/[.!?\]]$/.test(about[n-1]);n--)if(found[n].was)found[n].kind=found[n].was;
      return;
    }
    if((b.kind!=='footnote'||!b.lines[0].text.startsWith(MARK_ON))&&['text','footnote','table','equation'].includes(b.kind)){b.was=b.kind;b.kind='reference';}
  });
}

export const READING=3;
export function readPages(input,{columns=0}={}) {
  const body=bodySize(input);
  const pages=input.map(p=>({width:p.width,height:p.height,segs:segments(p,body)}));
  const empty=pages.flatMap((p,i)=>p.segs.reduce((n,s)=>n+plain(s.text).length,0)<8?[i+1]:[]);
  const numbers=removeLineNumbers(pages),running=removeRunning(pages),vocabulary=learn(pages);
  for(const p of pages)for(const s of p.segs)if(s.capital){
    const next=(/^[a-zà-ÿ]+/.exec(s.text)||[''])[0],apart=/^[AI]$/.test(s.capital)&&vocabulary.words.has(next)&&!vocabulary.words.has(s.capital.toLowerCase()+next);
    s.text=s.capital+(apart?' ':'')+s.text;
  }
  const fonts=new Map();
  for(const p of pages)for(const s of p.segs)if(Math.abs(s.size-body)<=.6)fonts.set(s.font,(fonts.get(s.font)||0)+s.text.length);
  const font=[...fonts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const gutters=pages.map(p=>findGutter(p.segs,p.width)).filter(x=>x!==null);
  if(gutters.length&&gutters.length>=pages.length*.4)for(const p of pages)p.usual=median(gutters);
  const found=[],twoColumns=[];
  pages.forEach((p,n)=>{
    const {two,list}=regions(p,columns);
    if(two)twoColumns.push(n+1);
    for(const r of list){
      const own=blocks(r,body,font,n+1);
      if(r.aside&&(n===0||median(r.map(s=>s.size))<body*.93))for(const b of own)b.kind='footnote';
      found.push(...own);
    }
  });
  for(let i=found.length-1;i>0;i--){
    const a=found[i-1],b=found[i];
    if(a.kind==='heading'&&b.kind==='heading'&&a.page===b.page&&a.size>body*1.4&&Math.abs(a.size-b.size)<.6&&b.y>a.lines.at(-1).y&&b.y-a.lines.at(-1).y<b.size*1.6){a.lines.push(...b.lines);found.splice(i,1);}
  }
  listWithoutTitle(found);
  sources(found,body);
  const out=[];
  for(const b of found){
    if(b.kind==='text'||b.kind==='reference'){
      let i=out.length-1;
      const skip=kinds=>{let n=out.length-1;while(n>=0&&kinds.includes(out[n].kind)&&out.length-n<60)n--;return n;};
      i=skip(['footnote','caption','table']);
      const far=skip(['footnote','caption','table','equation']);
      if(far<i&&out.slice(far+1).some(o=>o.kind==='caption')&&out[far+1].kind!=='equation'&&!/\b(?:as|by|is|are|with|where|that|have|get)$/.test(plain(out[far]?.lines.at(-1).text||'')))i=far;
      const before=out[i],end=before?.kind===b.kind?plain(before.lines.at(-1).text):'';
      if(end&&(before.page!==b.page||before!==out.at(-1)||/^[a-zà-ÿ]/.test(plain(b.lines[0].text)))&&!/[.!?:]["”’')\]\uE001]*$/.test(end)&&(/^[a-zà-ÿ(\[\d]/.test(plain(b.lines[0].text))||/[-,;(]$/.test(end)||!/^[A-Z]/.test(plain(b.lines[0].text))||/[a-z]$/.test(end))&&!(b.kind==='reference'&&/^\[\d+\]/.test(plain(b.lines[0].text)))){before.lines.push(...b.lines);continue;}
    }
    out.push(b);
  }
  const title=out.findIndex(b=>b.kind==='heading'),about=b=>plain(b.lines.map(l=>l.text).join(' '));
  out.forEach((b,i)=>{
    if(b.page>1||i>8)return;
    if(b.kind==='heading'&&/^journal homepage/i.test(out[i+1]?about(out[i+1]):'')||b.kind==='text'&&i<title&&/\(\d{4}\)\s*[\d–,\s-]+$/.test(about(b))&&about(b).length<110)b.kind='footnote';
  });
  for(const b of out)if(b.kind==='text'&&b.page===1){const t=plain(b.lines.map(l=>l.text).join(' '));if(t.length<260&&/@[\w-]+\.\w/.test(t)&&!/[a-z]{3,}[.:;]\s+[A-Z]/.test(t))b.kind='footnote';}
  const result=out.map(b=>({kind:b.kind,page:b.page,text:joinLines(b.lines,vocabulary)})).filter(b=>plain(b.text).trim());
  return {blocks:result,info:{pages:pages.length,twoColumns,empty,running,numbers}};
}
