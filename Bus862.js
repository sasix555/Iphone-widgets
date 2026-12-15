// Bus 862 Widget 1.2 — Scriptable
const VERSION='1.2', STOP='20801', LINE='862';
const ENDPOINT='https://curlbus.app/'+STOP;
const MAX_REPORT_AGE=180000;
function parseTime(value){
 if(typeof value!=='string'||!value.trim()||value==='None')return NaN;
 // SIRI offsets are explicit; reject ambiguous local timestamps rather than infer.
 if(!/(Z|[+-]\d{2}:?\d{2})$/i.test(value.trim()))return NaN;
 return Date.parse(value.trim());
}
function parseLive(payload,now){
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||payload.errors?.length||!payload.visits||typeof payload.visits!=='object')throw Error('Invalid SIRI response');
 if(payload.stop_info?.code!=null&&String(payload.stop_info.code)!==STOP)throw Error('Wrong stop');
 const found=new Map();
 for(const group of Object.values(payload.visits)){
  if(!Array.isArray(group))throw Error('Unexpected visits');
  for(const v of group){
   if(String(v.line_name??'').trim()!==LINE)continue;
   if(/cancel|noReport/i.test(String(v.status??'')))continue;
   const eta=parseTime(v.eta),seen=parseTime(v.timestamp);
   const lat=v.location?.lat,lon=v.location?.lon;
   // Require a recent report for a tracked vehicle, not a planned departure.
   if(!v.vehicle_ref||lat==null||lon==null||lat===''||lon===''||!Number.isFinite(Number(lat))||!Number.isFinite(Number(lon))||Number(lat)<29||Number(lat)>34||Number(lon)<34||Number(lon)>37)continue;
   if(!Number.isFinite(eta)||!Number.isFinite(seen)||seen<now-MAX_REPORT_AGE||seen>now+30000||eta<now-30000||eta>now+90*60000)continue;
   const key=String(v.vehicle_ref);
   const previous=found.get(key);
   if(!previous||seen>previous.seen||(seen===previous.seen&&eta<previous.eta))found.set(key,{eta,seen});
  }
 }
 const arrivals=[...found.values()].sort((a,b)=>a.eta-b.eta);
 return {times:arrivals.map(a=>a.eta),report:arrivals[0]?.seen??null,checked:now,source:'live'};
}
async function getData(){
 try{
  const req=new Request(ENDPOINT);req.timeoutInterval=9;
  req.headers={'Accept':'application/json','Cache-Control':'no-cache','User-Agent':'Bus862Scriptable/1.2'};
  const payload=await req.loadJSON();
  if(req.response.statusCode!==200)throw Error('HTTP '+req.response.statusCode);
  return parseLive(payload,Date.now());
 }catch(e){return {times:[],checked:Date.now(),source:'error',error:String(e)};}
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
  line('—',27,muted,true);line('אין תחזית חיה זמינה',10,muted);
 }else{
  const m=minutes(times[0],now),accent=m<=3?dyn('B35B19','FFC078'):dyn('08796B','72E1C7');
  line(m===0?'עכשיו':String(m),m===0?24:34,accent,true);
  line('דקות להגעה · זמן אמת',10,fg);
  if(times.length>1)line('אחריו: '+minutes(times[1],now)+' דק׳',9,muted);
 }
 box.addSpacer();
 line((data.source==='error'?'ניסיון ':data.report?'דיווח ':'נבדק ')+format.string(new Date(data.report||data.checked))+' · v'+VERSION,9,muted);
 // For small widgets keep the full-surface URL active. Native refresh is separate.
 if(typeof w.addRefreshButton==='function'){try{w.addRefreshButton('↻ רענון');}catch(e){line('↻ רענון',10,muted);}}
 else line('↻ רענון',10,muted);
 return w;
}
const data=await getData();if(data.error)console.log(data.error);
const w=render(data);Script.setWidget(w);
if(!config.runsInWidget)await w.presentSmall();
