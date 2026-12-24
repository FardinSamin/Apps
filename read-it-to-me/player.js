import {pieces} from './engine/prepare.js';

const synth=globalThis.speechSynthesis;
const TOYS=/^(?:Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Deranged|Hysterical|Pipe Organ|Grandma|Grandpa|Rocko|Eddy|Flo|Reed|Sandy|Shelley|Fred|Junior|Kathy|Ralph)\b/;
const BETTER=/natural|premium|enhanced|neural|siri/i;

export function voices({online=false,language='en'}={}) {
  const list=(synth?.getVoices()||[]).filter(v=>(online||v.localService!==false)&&!TOYS.test(v.name));
  const near=v=>v.lang.toLowerCase().replace('_','-').startsWith(language.toLowerCase().slice(0,2));
  const home=(globalThis.navigator?.language||'en').toLowerCase();
  const rank=v=>(near(v)?0:100)+(BETTER.test(v.name)?0:10)+(v.lang.toLowerCase().replace('_','-')===home?0:3)+(v.default?0:1);
  return list.map((v,i)=>({v,i})).sort((a,b)=>rank(a.v)-rank(b.v)||a.i-b.i).map(x=>x.v);
}
export const hasOnline=()=>(synth?.getVoices()||[]).some(v=>v.localService===false);
export const onVoices=fn=>synth?.addEventListener?.('voiceschanged',fn);

export class Player {
  constructor({say,count,onPlace,onState,onProblem}) {
    Object.assign(this,{say,count,onPlace,onState,onProblem});
    this.at=0;this.piece=0;this.playing=false;this.voice=null;this.rate=1;this.turn=0;this.pace=14;this.failed=0;
    this.watch=setInterval(()=>this.check(),500);
  }
  get speed(){return this.pace*this.rate;}
  next(i,step){for(let n=i;n>=0&&n<this.count();n+=step)if(this.say(n))return n;return -1;}
  play(i=this.at,{piece=0,exact=false}={}) {
    if(!synth)return this.stop('none');
    const n=exact?i:this.next(i,1);
    if(n<0){this.at=Math.max(0,this.count()-1);return this.stop('end');}
    const busy=synth.speaking||synth.pending;
    this.turn++;
    if(busy)synth.cancel();
    this.at=n;this.words=pieces(this.say(n,exact)||'');this.piece=Math.min(piece,Math.max(0,this.words.length-1));
    const was=this.playing;this.playing=true;
    this.onPlace(n);if(!was)this.onState();
    if(busy){const turn=this.turn;setTimeout(()=>{if(turn===this.turn&&this.playing)this.speak();},70);}else this.speak();
  }
  speak() {
    const text=this.words[this.piece];
    if(!text)return this.play(this.at+1);
    const turn=this.turn,u=new SpeechSynthesisUtterance(text);
    if(this.voice){u.voice=this.voice;u.lang=this.voice.lang;}
    u.rate=this.rate;
    this.current=u;this.asked=Date.now();this.began=0;this.alive=0;
    u.onstart=()=>{if(turn===this.turn)this.began=this.alive=Date.now();};
    u.onboundary=()=>{if(turn===this.turn)this.alive=Date.now();};
    u.onend=()=>{
      if(turn!==this.turn||!this.playing)return;
      const took=(Date.now()-(this.began||this.asked))/1000;
      if(text.length>40&&took>.5)this.pace+=(Math.min(40,Math.max(5,text.length/took/this.rate))-this.pace)*.15;
      if(text.length>30&&took<text.length/(this.rate*300))return this.trouble();
      this.failed=0;
      if(++this.piece<this.words.length)this.speak();else this.play(this.at+1);
    };
    u.onerror=e=>{if(turn!==this.turn||!this.playing)return;if(e.error==='not-allowed')return this.stop('blocked');this.trouble();};
    synth.resume?.();synth.speak(u);
  }
  check() {
    if(!this.playing||!this.asked)return;
    const now=Date.now(),text=this.words[this.piece]||'',limit=text.length/(this.rate*this.pace)*2500+6000;
    if(!this.began?now-this.asked>9000:now-Math.max(this.began,this.alive)>limit)this.trouble();
  }
  trouble() {
    this.turn++;synth.cancel();
    if(this.failed++>=1){this.failed=0;return this.stop('silent');}
    const turn=this.turn;this.asked=0;
    setTimeout(()=>{if(turn===this.turn&&this.playing)this.speak();},400);
  }
  stop(why) {
    const was=this.playing;this.playing=false;this.turn++;this.asked=0;
    if(synth&&(synth.speaking||synth.pending))synth.cancel();
    if(was||why)this.onState();
    if(why)this.onProblem(why);
  }
  pause(){this.stop();}
  toggle(){this.playing?this.pause():this.play(this.at,{piece:this.piece});}
  change(){if(this.playing)this.play(this.at,{piece:this.piece});}
  close(){this.stop();clearInterval(this.watch);}
}
