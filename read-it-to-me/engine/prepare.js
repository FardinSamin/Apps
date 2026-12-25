import {MARK_ON,MARK_OFF} from './pdf-text.js';

export const KINDS={text:'Text',heading:'Headings',caption:'Figure and table captions',footnote:'Footnotes and side notes',table:'Tables and figure labels',equation:'Equations',reference:'List of references'};
export const DEFAULT_SKIP={citations:true,caption:false,footnote:true,table:true,equation:false,reference:true};

const NAME="(?:(?:van|von|de|der|den|del|della|di|da|la|le|el|al|bin|ten|ter|dos|du)\\s+|[Dd]['’])*[A-ZÀ-ÞŁŚŽČ][\\w.’'À-ÿ-]*(?:\\s+(?:van|von|de|der|del|la|le)?\\s*[A-ZÀ-Þ][\\w.’'À-ÿ-]*){0,3}";
const YEAR='(?:1[6-9]|20)\\d\\d[a-z]?(?:\\s*[,/–-]\\s*(?:(?:1[6-9]|20)\\d\\d)?[a-z]?)*|in press|forthcoming|n\\.d\\.';
const ONE=new RegExp(`^(?:(?:[Ss]ee|also|e\\.g\\.|cf\\.|[Cc]ompare|reviewed in|but see|for (?:a )?reviews?,?(?: see)?)[,:]?\\s+)*${NAME}(?:\\s*(?:,|,?\\s*(?:and|&))\\s*${NAME})*(?:,?\\s+et\\s+al\\.?|,?\\s+and (?:others|colleagues))?,?\\s+\\(?(?:${YEAR})\\)?(?:,?\\s*(?:pp?|ch|chap|sec|vol|fig|table)\\.?\\s*[\\dIVX–.-]+(?:\\s*[–-]\\s*\\d+)?|:\\s*\\d+(?:[–-]\\d+)?)*$`);
const isCitation=inside=>{
  const parts=inside.split(/\s*;\s*/).filter(Boolean);
  let named=false;
  return parts.length>0&&parts.every((p,i)=>{if(i&&named&&new RegExp(`^(?:${YEAR})$`).test(p))return true;const ok=ONE.test(p)&&!/^(?:In|By|Since|From|Until|During|Before|After|About|Around|Early|Late|Spring|Summer|Autumn|Fall|Winter|January|February|March|April|May|June|July|August|September|October|November|December|Figure|Fig|Table|Section|Chapter|Equation|Version|Study|Experiment|Phase|Wave|Year|Round)\b/.test(p);named||=ok;return ok;});
};
const NUMBERS=/\s*\[(\d{1,3}[a-z]?(?:\s*[-–—,;]\s*\d{1,3}[a-z]?)*(?:,\s*(?:p|pp|Sec|Fig|Ch|Thm)\.\s*[\d–-]+)?)\]/g;
const LEAN=/\b(?:in|see|from|by|of|to|and|or|with|than|as|following|using|ref|refs|reference|references|cf|per|both|on|between|also|like|unlike|extends?|uses?|follows?|improves? on|proposed in)\.?$/i;

export function quietParts(text,{citations=true}={}) {
  const found=[];
  if(citations){
    for(const m of text.matchAll(NUMBERS)){
      const before=text.slice(0,m.index).trimEnd();
      if(!before||LEAN.test(before))continue;
      if(/\b(?:range|interval|between|bounds?|values?|scale|set|vector|CI)\s*(?:of|=)?$|[=∈:]$/i.test(before)||/^\s*\[0\b/.test(m[0]))continue;
      found.push([m.index,m.index+m[0].length]);
    }
    for(const m of text.matchAll(/\s*\(([^()]{4,400}(?:\([12]\d{3}[a-z]?\)[^()]*)*)\)/g))if(isCitation(m[1].trim()))found.push([m.index,m.index+m[0].length]);
  }
  for(let i=text.indexOf(MARK_ON);i>=0;i=text.indexOf(MARK_ON,i+1)){
    const end=text.indexOf(MARK_OFF,i),inside=text.slice(i+1,end<0?undefined:end);
    const head=text.slice(0,i).trimEnd(),at=/(?:^|\D)(?:1[6-9]|20)\d\d$/.test(head)&&/^[\d,–\s]{1,3}$/.test(inside)?'':head.at(-1)||'',word=/([A-Za-zÀ-ÿ]+)$/.exec(text.slice(0,i))?.[1]||'';
    const unit=/^(?:k|c|m|µ|n)?(?:m|s|g|L|Hz|W|J|N)$/.test(word);
    if(/^[\d,;\s–*†‡§¶a-e-]+$/.test(inside)&&!/\d/.test(at)&&!(unit&&/^[-–−]?\d$/.test(inside.trim())))found.push([i,end<0?text.length:end+1]);
  }
  found.sort((a,b)=>a[0]-b[0]);
  return found.filter((f,i)=>!i||f[0]>=found[i-1][1]);
}

const swaps=[
  [/https?:\/\/\S*[^\s.,;:)\]]|\bwww\.\S*[^\s.,;:)\]]/g,'a web link'],
  [/\bdoi:?\s*10\.\S+/gi,'a D O I'],[/\b10\.\d{4,9}\/\S+/g,'a D O I'],
  [/\bet\s+al\./g,'et al'],[/\be\.\s?g\.,?/g,'for example,'],[/\bi\.\s?e\.,?/g,'that is,'],[/\bcf\./g,'compare'],[/\bvs\.?(?=\s)/g,'versus'],[/\betc\./g,'et cetera'],[/\bw\.r\.t\./g,'with respect to'],
  [/\bFigs?\.\s*(?=S?\d)/g,m=>/^Figs/.test(m)?'Figures ':'Figure '],[/\bEqs?\.\s*(?=\(?\d)/g,m=>/^Eqs/.test(m)?'Equations ':'Equation '],[/\bSecs?\.\s*(?=\d)/g,'Section '],[/\bTabs?\.\s*(?=\d)/g,'Table '],[/\bRefs?\.\s*(?=\[?\d)/g,'Reference '],[/\bNo\.\s*(?=\d)/g,'Number '],[/\bapprox\./g,'approximately'],
  [/\d+(?:\s*[–—]\s*\d+)+/g,m=>{const p=m.split(/\s*[–—]\s*/);return p.join(p.length===2?' to ':' ');}],[/\s+[–—]\s+|\s*—\s*/g,', '],
  [/\s*±\s*/g,' plus or minus '],[/\s*≈\s*|(?<=\s|^)[~∼]\s*(?=\d)/g,' about '],[/\s*≤\s*/g,' at most '],[/\s*≥\s*/g,' at least '],[/\s*≠\s*/g,' is not equal to '],
  [/\s+<\s+|(?<=\w)\s*<\s*(?=[\d.])/g,' less than '],[/\s+>\s+|(?<=\w)\s*>\s*(?=[\d.])/g,' greater than '],[/\s+=\s+|(?<=\w)=(?=[−\w.-])/g,' equals '],
  [/(\d)\s*×\s*(?=\d)/g,'$1 times '],[/\s*→\s*/g,' to '],[/\s&\s/g,' and '],[/°\s?C\b/g,' degrees Celsius'],[/°\s?F\b/g,' degrees Fahrenheit'],
  [/(^|\s)[−](?=\d)/g,'$1minus '],[/•|▪|◦/g,''],
];
export function spoken(text,quiet=quietParts(text)) {
  let out='',at=0;
  for(const [a,b] of quiet){out+=text.slice(at,a)+(/[A-Za-z0-9]/.test(text[b]||'')&&!/\s$/.test(text.slice(at,a))?' ':'');at=b;}
  out+=text.slice(at);
  out=out.replace(/\[(\d{1,3})\]/g,'reference $1').replace(new RegExp('(\\d)\\s*'+MARK_ON+'\\s*([−–-]?)\\s*(\\d+)\\s*'+MARK_OFF+'(?=(.?))','g'),(_,d,sign,n,next)=>d+(sign||+n>3?' to the '+(sign?'minus ':'')+n:n==='2'?' squared':n==='3'?' cubed':' to the '+n)+(/\w/.test(next)?' ':''))
    .replace(new RegExp(MARK_ON+'\\s*([23])\\s*'+MARK_OFF+'(?=(.?))','g'),(_,n,next)=>(n==='2'?' squared':' cubed')+(/\w/.test(next)?' ':'')).replace(/[\uE000\uE001]/g,'');
  for(const [a,b] of swaps)out=out.replace(a,b);
  return out.replace(/\s+/g,' ').replace(/\s+([,;:!?]|\.(?!\d))/g,'$1').replace(/([,;:])\s*(?=[,;:]|\.(?!\d))/g,'').replace(/^[\s,;:]+/,'').trim();
}

const SHORT=/(?:\b(?:et al|e\.\s?g|i\.\s?e|cf|vs|Figs?|Eqs?|Secs?|Tabs?|Refs?|Nos?|Vols?|pp?|Ch|approx|resp|Dr|Prof|Mr|Mrs|Ms|St|Sr|Jr|Inc|Ltd|Co|Corp|Dept|Univ|Assoc|ca|viz|Thm|Def|Prop|Lem|Suppl|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|w\.r\.t|a\.k\.a|U\.S|U\.K|U\.N|D\.C|a\.m|p\.m)|(?:^|[\s(])[A-Z](?:\.\s?[A-Z])*)\.$/;
const OPENERS=/^(?:The|This|These|Those|It|We|In|However|Our|They|A|An|For|As|To|If|When|While|Although|He|She|There|Here|But|And|Thus|Therefore)\b/;
export function splitSentences(text) {
  const out=[];let from=0;
  const stop=/[.!?…]+["”’')\]]*(?:\uE000[^\uE001]*\uE001)*(?:\s*\[\d[\d,;\s–-]*\])*(?=\s+["“‘'(\[]*[A-ZÀ-Þ0-9\uE000]|\s*$)/g;
  for(let m;(m=stop.exec(text));){
    const end=m.index+m[0].length,head=text.slice(from,m.index+1),after=text.slice(end).trimStart();
    if(!after)break;
    if(m[0][0]==='.'&&SHORT.test(head)){
      if(!(/(?:et al|etc|U\.S|U\.K|a\.m|p\.m)\.$/.test(head)&&OPENERS.test(after)))continue;
    }
    if(/^\d+\.$/.test(head.trim()))continue;
    out.push(text.slice(from,end).trim());from=end;
  }
  const rest=text.slice(from).trim();if(rest)out.push(rest);
  return out;
}

export function pieces(say,limit=190) {
  const out=[];let rest=say;
  while(rest.length>limit){
    const part=rest.slice(0,limit+1);
    let cut=-1;
    for(const p of [/[;:](?=\s)/g,/,(?=\s)/g,/\s(?=(?:and|but|or|which|that|because|although|while|with|for|to|of|in)\s)/g,/\s/g]){
      for(const m of part.matchAll(p))if(m.index>limit*.35)cut=m.index+(m[0].trim()?1:0);
      if(cut>0)break;
    }
    if(cut<=0)cut=limit;
    out.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();
  }
  if(rest)out.push(rest);
  return out;
}

export function toSentences(blocks) {
  const out=[];
  blocks.forEach((b,block)=>{
    const list=['heading','equation','table'].includes(b.kind)?[b.text]:splitSentences(b.text);
    for(const text of list)if(/[\p{L}\p{N}]/u.test(text)||b.kind==='equation')out.push({text,kind:b.kind,block,page:b.page||0});
  });
  return out;
}
export function saying(s,skip=DEFAULT_SKIP) {
  if(s.kind!=='text'&&s.kind!=='heading'&&skip[s.kind])return '';
  if(s.kind==='equation')return 'Equation, on screen.';
  if(s.kind==='heading')return spoken(s.text,quietParts(s.text,{citations:skip.citations})).replace(/([^.!?:])$/,'$1.');
  const say=spoken(s.text,quietParts(s.text,{citations:skip.citations}));
  return /[\p{L}\p{N}]/u.test(say)?say:'';
}
export const clean=text=>text.replace(/[\uE000\uE001]/g,'');
