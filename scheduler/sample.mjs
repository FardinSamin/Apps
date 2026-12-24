import {initial,uid,verify,MIN} from './domain.mjs';

export function sampleWeek(now) {
  const db=initial(now.zoneName),week=now.startOf('week'),n=now.weekday;
  db.settings.first=1;
  const at=(day,h,m=0)=>week.plus({days:day-1}).set({hour:h,minute:m});
  const event=(title,cal,start,length,more={})=>db.events.push({id:uid(),title,cal,start:+start,end:+start.plus({minutes:length}),
    zone:now.zoneName,status:'busy',repeat:'none',reminder:-1,...more});
  const task=(title,minutes,more)=>{const t={id:uid(),title,minutes,priority:2,project:'',chunk:25,split:true,created:+now.minus({days:3}),...more};db.tasks.push(t);return t;};
  event('Team check-in','work',at(1,9,30),30,{repeat:'weekdays'});
  event('Seminar','work',at(2,13),90,{repeat:'week',location:'Room 204'});
  event('Client review','work',at(3,11),60);
  event('Lunch with Priya','home',at(4,12,30),60,{location:'Corner cafe'});
  event('Dentist','home',at(5,15),45,{after:20});
  event('Run','home',at(2,7,15),40,{repeat:'week'});
  event('Run','home',at(4,7,15),40,{repeat:'week'});
  event('Farmers market','home',at(6,10),90);
  event('Call home','home',at(7,18),45,{repeat:'week'});
  const next=now.startOf('day').plus({days:n>=4?8-n:2});
  const report=task('Draft the quarterly report',240,{project:'Work',priority:3,due:+next.plus({days:2}).set({hour:17}),chunk:60,steps:'[x] Collect the numbers\nWrite the summary\nCheck the charts'});
  task('Read two seminar papers',120,{project:'Study',due:+next.plus({days:1}).set({hour:12}),chunk:45});
  task('Send slides for feedback',30,{project:'Work',split:false,depends:report.id});
  task('Book train tickets',15,{priority:1,split:false});
  task('Water the plants',10,{priority:1,split:false,routine:'week'});
  return verify(db);
}
