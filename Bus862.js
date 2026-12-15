// Bus 862 Widget 1.1 — Scriptable
const VERSION='1.1', STOP='20801', LINE='862';
const ENDPOINT='https://bus.gov.il/WebApi/api/passengerinfo/GetRealtimeBusLineListByBustop/'+STOP+'/he/false';
const STRIDE='https://open-bus-stride-api.hasadna.org.il/gtfs_ride_stops/list';
function parseArrivals(rows,now){
 if(typeof rows==='string')rows=JSON.parse(rows);
 if(!Array.isArray(rows))throw Error('Live format');
 const times=[];
 for(const r of rows){
  if(String(r.Shilut??r.shilut??'').trim()!==LINE)continue;
  const list=Array.isArray(r.MinutesToArrivalList)&&r.MinutesToArrivalList.length?r.MinutesToArrivalList:[r.MinutesToArrival];
  for(const raw of list){
   if(raw==null||typeof raw==='boolean'||String(raw).trim()==='')continue;
   const m=Number(raw);if(Number.isFinite(m)&&m>=0&&m<=180)times.push(now+m*60000);
  }
 }
 return [...new Set(times)].sort((a,b)=>a-b);
}
function parseSchedule(rows,now){
 if(!Array.isArray(rows))throw Error('Schedule format');
 return [...new Set(rows.filter(r=>String(r.gtfs_route__route_short_name??'').trim()===LINE).map(r=>Date.parse(r.arrival_time)).filter(t=>Number.isFinite(t)&&t>=now&&t<=now+120*60000))].sort((a,b)=>a-b);
}
async function json(url,headers={}){
 const r=new Request(url);r.timeoutInterval=7;
 r.headers={'Accept':'application/json','Cache-Control':'no-cache','Accept-Language':'he-IL,he;q=0.9',...headers};
 const data=await r.loadJSON();if(r.response.statusCode!==200)throw Error('HTTP '+r.response.statusCode);
 return data;
}
async function live(){
 const rows=await json(ENDPOINT,{'Referer':'https://bus.gov.il/','User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
 const checked=Date.now();return {times:parseArrivals(rows,checked),checked,source:'live'};
}
async function schedule(){
 const now=Date.now(),end=now+120*60000;
 const a=new Date(now),b=new Date(end);
 const day=new Date(now-86400000).toISOString().slice(0,10),last=new Date(end+86400000).toISOString().slice(0,10);
 const q='?limit=500&gtfs_stop__code='+STOP+'&gtfs_stop__date_from='+day+'&gtfs_stop__date_to='+last+'&arrival_time_from='+encodeURIComponent(a.toISOString().replace(/\.\d+Z$/,'Z'))+'&arrival_time_to='+encodeURIComponent(b.toISOString().replace(/\.\d+Z$/,'Z'))+'&order_by='+encodeURIComponent('arrival_time asc');
 const rows=await json(STRIDE+q);return {times:parseSchedule(rows,Date.now()),checked:Date.now(),source:'schedule'};
}
async function getData(){
 const errors=[];
 try{const d=await live();if(d.times.length)return d;}catch(e){errors.push('MOT: '+String(e));}
 try{return await schedule();}catch(e){errors.push('GTFS: '+String(e));}
 return {times:[],checked:Date.now(),source:'error',error:errors.join(' | ')};
}
const dyn=(a,b)=>Color.dynamic(new Color(a),new Color(b));
const fg=dyn('172B34','F3F7FA'),muted=dyn('65747D','A9BAC3'),bg=dyn('EDF4F6','15242C');
const format=new DateFormatter();format.locale='he_IL';format.dateFormat='HH:mm';
function minutes(t,now){return Math.max(0,Math.ceil((t-now)/60000));}
function render(data){
 const w=new ListWidget();w.backgroundColor=bg;w.setPadding(7,8,7,8);w.spacing=0;
 w.refreshAfterDate=new Date(Date.now()+60000);
 // Always provide a full-widget tap fallback, independently of interactive controls.
 w.url='scriptable:///run?scriptName='+encodeURIComponent(Script.name())+'&refresh=1';
 const box=w.addStack();box.layoutVertically();box.centerAlignContent();box.spacing=0;
 function line(value,size,color=fg,bold=false){
  const r=box.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;r.addSpacer();
  const t=r.addText(value);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=color;t.centerAlignText();t.lineLimit=1;t.minimumScaleFactor=0.8;r.addSpacer();return t;
 }
 line('קו 862',17,fg,true);line('רק״ל אבא הלל',11,muted);
 line('לחנה וסע ראשל״צ',9,muted);box.addSpacer();
 const now=Date.now(),times=data.times.filter(t=>t>=now-60000);
 if(data.source==='error'){
  line('אין חיבור לנתונים',13,fg,true);line('לחץ לרענון',10,muted);
 }else if(!times.length){
  line('—',27,muted,true);line('אין נסיעה ב־120 דק׳',10,muted);
 }else{
  const m=minutes(times[0],now),accent=data.source==='schedule'?dyn('996515','FFD07C'):m<=3?dyn('B35B19','FFC078'):dyn('08796B','72E1C7');
  line(m===0?'עכשיו':String(m),m===0?24:34,accent,true);
  line(data.source==='schedule'?'דק׳ לפי לוח זמנים':'דקות עד ההגעה',10,fg);
  if(times.length>1)line('אחריו: '+minutes(times[1],now)+' דק׳',9,muted);
 }
 box.addSpacer();
 line((data.source==='error'?'ניסיון ':'עודכן ')+format.string(new Date(data.checked))+' · v'+VERSION,9,muted);
 if(typeof box.setAction==='function'){try{box.setAction('רענון זמני הגעה',{id:'refresh'});}catch(e){}}
 if(typeof w.addRefreshButton==='function'){try{w.addRefreshButton('↻ רענון');}catch(e){line('↻ רענון',10,muted);}}
 else line('↻ רענון',10,muted);
 return w;
}
const data=await getData();if(data.error)console.log(data.error);
const w=render(data);Script.setWidget(w);
if(!config.runsInWidget)await w.presentSmall();
