// Bus 862 Widget 1.0 — Scriptable
const VERSION='1.0';
const STOP='20801', LINE='862';
const ENDPOINT='https://bus.gov.il/WebApi/api/passengerinfo/GetRealtimeBusLineListByBustop/'+STOP+'/he/false';

function parseArrivals(rows, now){
 if(!Array.isArray(rows))throw Error('Unexpected arrival response');
 const times=[];
 for(const r of rows){
  if(String(r.Shilut??'').trim()!==LINE)continue;
  const list=Array.isArray(r.MinutesToArrivalList)&&r.MinutesToArrivalList.length?r.MinutesToArrivalList:[r.MinutesToArrival];
  for(const raw of list){
   if(raw===null||raw===undefined||typeof raw==='boolean'||String(raw).trim()==='')continue;
   const m=Number(raw);
   if(Number.isFinite(m)&&m>=0&&m<=180)times.push(now+m*60000);
  }
 }
 return [...new Set(times)].sort((a,b)=>a-b);
}
async function fetchArrivals(){
 const req=new Request(ENDPOINT);
 req.timeoutInterval=9;
 req.headers={'Accept':'application/json','Accept-Language':'he-IL,he;q=0.9','Cache-Control':'no-cache'};
 const rows=await req.loadJSON();
 if(req.response.statusCode!==200)throw Error('HTTP '+req.response.statusCode);
 const checked=Date.now();
 return {times:parseArrivals(rows,checked),checked};
}
const dyn=(a,b)=>Color.dynamic(new Color(a),new Color(b));
const fg=dyn('172B34','F3F7FA'), muted=dyn('65747D','A9BAC3');
const bg=dyn('EDF4F6','15242C');
const format=new DateFormatter();format.locale='he_IL';format.dateFormat='HH:mm';
function minutes(t,now){return Math.max(0,Math.ceil((t-now)/60000));}
function render(data,error){
 const w=new ListWidget();w.backgroundColor=bg;w.setPadding(10,10,10,10);w.spacing=0;
 w.refreshAfterDate=new Date(Date.now()+60000);
 const box=w.addStack();box.layoutVertically();box.centerAlignContent();box.spacing=0;
 function line(value,size,color=fg,bold=false){
  const r=box.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;r.addSpacer();
  const t=r.addText(value);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=color;t.centerAlignText();t.lineLimit=1;t.minimumScaleFactor=0.85;r.addSpacer();return t;
 }
 line('קו 862',19,fg,true);box.addSpacer(2);
 line('רק״ל אבא הלל',12,muted);box.addSpacer(1);
 line('לחנה וסע ראשל״צ',10,muted);
 box.addSpacer();
 const now=Date.now(), times=data?data.times.filter(t=>t>=now-60000):[];
 if(error){
  line('אין מידע',23,fg,true);line('נסה לרענן',11,muted);
 }else if(!times.length){
  line('—',36,muted,true);line('אין תחזית זמינה',12,muted);
 }else{
  const m=minutes(times[0],now), accent=m<=3?dyn('B35B19','FFC078'):dyn('08796B','72E1C7');
  line(m===0?'עכשיו':String(m),m===0?29:42,accent,true);
  line(m===0?'צפי הגעה לתחנה':'דקות עד ההגעה',12,fg);
  if(times.length>1){box.addSpacer(3);line('אחריו: '+minutes(times[1],now)+' דק׳',10,muted);}
 }
 box.addSpacer();
 line(data&&!error?'עודכן '+format.string(new Date(data.checked)):'לא התקבל עדכון',10,muted);
 box.addSpacer(2);
 line('↻ רענון · v'+VERSION,10,muted);
 if(typeof box.setAction==='function')box.setAction('רענון זמני הגעה',{id:'refresh'});
 else w.url='scriptable:///run?scriptName='+encodeURIComponent(Script.name());
 return w;
}
let data=null,error=false;
try{data=await fetchArrivals();}catch(e){console.log('Bus 862: '+e);error=true;}
const w=render(data,error);
Script.setWidget(w);
if(!config.runsInWidget)await w.presentSmall();
