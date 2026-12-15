// Bus 862 Widget 1.3 — Scriptable
const VERSION='1.3', STOP='20801', LINE='862';
const ENDPOINT='https://curlbus.app/'+STOP;
const MAX_REPORT_AGE=300000;
function parseTime(value){
 if(typeof value!=='string'||!value.trim()||/^(none|null)$/i.test(value))return NaN;
 const text=value.trim().replace(' ','T');
 if(/(Z|[+-]\d{2}:?\d{2})$/i.test(text))return Date.parse(text);
 // Curlbus's offset-less ISO dates refer to Israel local time.
 // Resolve using the Israel timezone instead of assuming UTC.
 const match=text.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?$/);
 if(!match)return NaN;
 const n=match.slice(1).map(Number),wall=Date.UTC(n[0],n[1]-1,n[2],n[3],n[4],n[5]||0);
 try{
  const f=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const local=t=>{const p=Object.fromEntries(f.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour%24,+p.minute,+p.second);};
  let t=wall;for(let i=0;i<3;i++)t+=wall-local(t);
  return local(t)===wall?t:NaN;
 }catch(e){return Date.parse(text);}
}
function parseLive(payload,now){
 if(typeof payload==='string')payload=JSON.parse(payload);
 if(!payload||typeof payload!=='object'||payload.errors?.length||!payload.visits||typeof payload.visits!=='object')throw Error('SIRI format');
 if(payload.stop_info?.code!=null&&String(payload.stop_info.code)!==STOP)throw Error('Wrong stop');
 const found=new Map(),diag={total:0,line:0,old:0,invalid:0};
 const groups=Array.isArray(payload.visits)?[payload.visits]:Object.values(payload.visits);
 for(const group of groups){
  if(!Array.isArray(group))continue;
  for(const v of group){
   diag.total++;
   if(String(v.line_name??'').trim()!==LINE)continue;
   diag.line++;
   if(/cancel|noReport/i.test(String(v.status??''))){diag.invalid++;continue;}
   const eta=parseTime(v.eta),seen=parseTime(v.timestamp);
   if(!Number.isFinite(eta)||eta<now-30000||eta>now+90*60000){diag.invalid++;continue;}
   if(Number.isFinite(seen)&&(seen<now-MAX_REPORT_AGE||seen>now+30000)){diag.old++;continue;}
   // SIRI's ETA is a live prediction. GPS coordinates are not necessary
   // when the source already identifies the vehicle or supplies a fresh report.
   if(!v.vehicle_ref&&!Number.isFinite(seen)){diag.invalid++;continue;}
   const key=String(v.vehicle_ref||eta),report=Number.isFinite(seen)?seen:null;
   const previous=found.get(key);
   if(!previous||(report||0)>(previous.seen||0)||((report||0)===(previous.seen||0)&&eta<previous.eta))found.set(key,{eta,seen:report});
  }
 }
 const arrivals=[...found.values()].sort((a,b)=>a.eta-b.eta);
 return {times:arrivals.map(a=>a.eta),report:arrivals[0]?.seen??null,checked:now,source:'live',diag};
}
async function getData(){
 try{
  const req=new Request(ENDPOINT);req.timeoutInterval=10;
  req.headers={'Accept':'application/json','Cache-Control':'no-cache','User-Agent':'Bus862Scriptable/1.3'};
  const raw=await req.loadString();
  if(req.response.statusCode!==200)throw Error('HTTP '+req.response.statusCode);
  let payload;try{payload=JSON.parse(raw);}catch(e){throw Error('Not JSON');}
  return parseLive(payload,Date.now());
 }catch(e){const error=String(e);return {times:[],checked:Date.now(),source:'error',error};}
}
const dyn=(a,b)=>Color.dynamic(new Color(a),new Color(b));
const fg=dyn('172B34','F3F7FA'),muted=dyn('65747D','A9BAC3'),bg=dyn('EDF4F6','15242C');
const format=new DateFormatter();format.locale='he_IL';format.dateFormat='HH:mm';
function minutes(t,now){return Math.max(0,Math.ceil((t-now)/60000));}
function render(data){
 const w=new ListWidget();w.backgroundColor=bg;w.setPadding(0,0,0,0);w.spacing=0;
 w.refreshAfterDate=new Date(Date.now()+60000);
 const box=w.addStack();box.layoutVertically();box.centerAlignContent();box.spacing=0;box.setPadding(7,8,7,8);box.size=new Size(0,0);box.backgroundColor=bg;
 // Use the entire content stack as the native action; no visible buttons.
 let native=false;
 if(typeof box.setAction==='function'){try{box.setAction('עדכון זמני הגעה',{id:'refresh'});native=true;}catch(e){console.log(String(e));}}
 if(!native)w.url='scriptable:///run?scriptName='+encodeURIComponent(Script.name())+'&refresh=1';
 function line(value,size,color=fg,bold=false){
  const r=box.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;r.addSpacer();
  const t=r.addText(value);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=color;t.centerAlignText();t.lineLimit=1;t.minimumScaleFactor=0.8;r.addSpacer();return t;
 }
 line('קו 862',17,fg,true);line('רק״ל אבא הלל',11,muted);
 line('לחנה וסע ראשל״צ',9,muted);box.addSpacer();
 const now=Date.now(),times=data.times.filter(t=>t>=now-60000);
 if(data.source==='error'){
  line('שגיאת נתונים',13,fg,true);
  const reason=(data.error||'').match(/HTTP \d+|Not JSON|SIRI format|Wrong stop/);line(reason?reason[0]:'חיבור לשרת נכשל',10,muted);
 }else if(!times.length){
  line('—',27,muted,true);line('אין תחזית חיה זמינה',10,muted);
  if(data.diag)line(data.diag.line?'דיווחי 862: '+data.diag.line+' / ישנים: '+data.diag.old:'אין דיווחים לקו 862',9,muted);
 }else{
  const m=minutes(times[0],now),accent=m<=3?dyn('B35B19','FFC078'):dyn('08796B','72E1C7');
  line(m===0?'עכשיו':String(m),m===0?24:34,accent,true);
  line('דקות להגעה · זמן אמת',10,fg);
  if(times.length>1)line('אחריו: '+minutes(times[1],now)+' דק׳',9,muted);
 }
 box.addSpacer();
 line((data.source==='error'?'ניסיון ':data.report?'דיווח ':'נבדק ')+format.string(new Date(data.report||data.checked))+' · v'+VERSION,9,muted);

 return w;
}
const data=await getData();console.log('Bus862 '+JSON.stringify(data));
const w=render(data);Script.setWidget(w);
if(!config.runsInWidget)await w.presentSmall();
