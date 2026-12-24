import {assert} from './domain.mjs';

const days={mon:1,monday:1,tue:2,tues:2,tuesday:2,wed:3,wednesday:3,thu:4,thur:4,thurs:4,thursday:4,fri:5,friday:5,sat:6,saturday:6,sun:7,sunday:7};
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const month='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const lead='(?:\\b(?:on|at|from|by|for|this)\\s+)?';
const rule=(body,flags='i')=>new RegExp(lead+body,flags);

export function capture(phrase,now) {
  let text=' '+phrase.trim()+' ',length=null,date=null,clock=null;
  const take=(pattern,use)=>{
    const m=text.match(pattern);
    if(!m||use(m)===false)return;
    text=text.slice(0,m.index)+' '+text.slice(m.index+m[0].length);
  };
  const hour=(h,min,half)=>{
    h=+h;min=+(min||0);
    assert(min<60&&(half?h>=1&&h<=12:h<24),'Check the time.');
    return (half?h%12+(half.toLowerCase()[0]==='p'?12:0):h)*60+min;
  };
  const start=now.startOf('day');
  const upcoming=(m,d)=>{
    let x=start.set({month:m,day:1});
    if(d>x.daysInMonth&&!(m===2&&d===29))return null;
    for(let i=0;i<9;i++){
      const y=x.plus({years:i});
      if(d<=y.daysInMonth&&+y.set({day:d})>=+start)return y.set({day:d});
    }
    return null;
  };
  take(rule('\\b(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm)?\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm)?\\b'),m=>{
    if(!m[6]&&!m[3]&&!(m[2]&&m[5]))return false;
    const end=hour(m[4],m[5],m[6]||(m[3]&&+m[4]<=12?m[3]:''));
    let begin=hour(m[1],m[2],m[3]||m[6]);
    if(!m[3]&&m[6]&&begin>=end)begin=hour(m[1],m[2],m[6][0].toLowerCase()==='p'?'am':'pm');
    let last=end;
    if(m[3]&&!m[6]&&last<=begin)last=(last+720)%1440;
    clock=begin;length=(last-begin+1440)%1440||null;
  });
  if(clock===null)take(rule('(?:\\b(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm)\\b|\\b(\\d{1,2}):(\\d\\d)\\b)'),m=>{clock=m[3]?hour(m[1],m[2],m[3]):hour(m[4],m[5]);});
  if(clock===null)take(rule('\\b(noon|midday)\\b'),()=>{clock=720;});
  take(rule('\\b(\\d{1,2}(?:\\.\\d{1,2})?)\\s?(?:h|hr|hrs|hours?)(?:\\s?(\\d{1,2})\\s?(?:m|min|mins)?)?\\b'),m=>{length=Math.round(m[1]*60)+ +(m[2]||0);});
  if(length===null)take(rule('\\b(\\d{1,3})\\s?(?:m|min|mins|minutes)\\b'),m=>{length=+m[1];});
  take(rule('\\b(\\d{4})-(\\d\\d)-(\\d\\d)\\b'),m=>{const d=start.set({year:+m[1],month:+m[2],day:+m[3]});if(!d.isValid||d.toISODate()!==m.slice(1).join('-'))return false;date=d;});
  if(!date)take(rule('\\b'+month+'\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b'),m=>{const d=upcoming(months.indexOf(m[1].slice(0,3).toLowerCase())+1,+m[2]);if(!d)return false;date=d;});
  if(!date)take(rule('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?'+month+'\\b'),m=>{const d=upcoming(months.indexOf(m[2].slice(0,3).toLowerCase())+1,+m[1]);if(!d)return false;date=d;});
  if(!date)take(rule('\\b(today|tonight|tomorrow)\\b'),m=>{
    const word=m[1].toLowerCase();date=start.plus({days:word==='tomorrow'?1:0});
    if(word==='tonight'&&clock===null)clock=19*60;
  });
  if(!date)take(new RegExp('(\\bon\\s+|\\bthis\\s+|\\bby\\s+|\\bnext\\s+)?\\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\\b','i'),m=>{
    const word=m[2];
    if(word.length<6&&!m[1]&&word[0]!==word[0].toUpperCase())return false;
    if(/^(sat|sun)$/i.test(word)&&!m[1]&&clock===null)return false;
    date=start.plus({days:(days[word.toLowerCase()]-now.weekday+7)%7||7});
  });
  assert(length===null||length>=1&&length<=6000,'Check the length.');
  const title=text.replace(/\s+/g,' ').replace(/\s+([,.;])/g,'$1').replace(/[\s,;–-]+$/,'').trim();
  let when;
  if(clock!==null){
    const at=d=>d.set({hour:Math.floor(clock/60),minute:clock%60});
    when=at(date||start);
    if(!date&&+when<=+now)when=at(start.plus({days:1}));
  } else if(date)when=date.hasSame(now,'day')?now.startOf('hour').plus({hours:1}):date.set({hour:9});
  else when=now.startOf('hour').plus({hours:1});
  return {title,when,length:length??60,dated:!!date||clock!==null,day:clock===null?date:null};
}
export function deadline({when,day},to,now) {
  if(!day)return when;
  const [hour,minute]=to.split(':').map(Number),end=day.set({hour,minute});
  return +end>+now?end:day.set({hour:23,minute:59});
}
