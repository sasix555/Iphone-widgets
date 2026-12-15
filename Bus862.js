// Bus 862 Widget 1.5 — Scriptable
const VERSION='1.5', STOP='20801', LINE='862';
const ENDPOINT='https://curlbus.app/'+STOP;
const MAX_REPORT_AGE=300000;
const FRESH_REPORT_AGE=120000;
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
 return {times:arrivals.map(a=>a.eta),arrivals:arrivals.map(a=>({eta:a.eta,report:a.seen})),report:arrivals[0]?.seen??null,checked:now,source:'live',diag};
}
// Current official route planner API; only isRealTime forecasts are accepted.
const MOT='https://api.bus.gov.il/prod/mot-scheduler-prod/api/he/';
const UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
async function requestJSON(url,headers={}){
 const req=new Request(url);req.timeoutInterval=6;
 req.headers={'Accept':'application/json','Cache-Control':'no-cache','User-Agent':UA,...headers};
 const raw=await req.loadString();
 if(req.response.statusCode!==200)throw Error('HTTP '+req.response.statusCode);
 try{return JSON.parse(raw);}catch(e){throw Error('Not JSON');}
}
function israelDay(now){
 const f=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const p=Object.fromEntries(f.formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;
}
async function mot(path,params){
 const q=Object.entries(params).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
 const r=await requestJSON(MOT+path+'?'+q,{'Referer':'https://route.bus.gov.il/','Origin':'https://route.bus.gov.il'});
 if(!r||typeof r!=='object'||r.success===false||!Object.prototype.hasOwnProperty.call(r,'data'))throw Error('MOT format');
 return r.data;
}
function motRoutes(data){
 if(!data||!Array.isArray(data.routesInStop))throw Error('Routes format');
 return [...new Set(data.routesInStop.filter(r=>String(r.routeName??'').trim()===LINE&&r.routeDesc).map(r=>String(r.routeDesc)))];
}
function motTimes(data,now){
 if(!data||typeof data!=='object'||!data[STOP]||!Array.isArray(data[STOP].stopTimes))throw Error('Times format');
 const times=[];
 for(const r of data[STOP].stopTimes){
  if(!(r.isRealTime===true||r.isRealTime===1||r.isRealTime==='true'))continue;
  if(r.minutesToArrival==null||String(r.minutesToArrival).trim()===''||typeof r.minutesToArrival==='boolean')continue;
  const m=Number(r.minutesToArrival);
  if(Number.isFinite(m)&&m>=0&&m<=90)times.push(now+m*60000);
 }
 return [...new Set(times)].sort((a,b)=>a-b);
}
async function getMOT(){
 const routeData=await mot('Stops/RefreshStopTimesAtStop',{stopCode:STOP,day:israelDay(Date.now())});
 const routes=motRoutes(routeData);
 if(!routes.length)return {times:[],checked:Date.now(),source:'live',provider:'MOT',diag:{line:0,old:0}};
 const all=await Promise.all(routes.map(async routeDesc=>{
  try{const d=await mot('Calendar/GetRouteCalendarAtStopsByStopCodes',{stopCodes:STOP,routeDesc});return {times:motTimes(d,Date.now())};}
  catch(e){return {error:String(e)};}
 }));
 const good=all.filter(x=>!x.error);
 if(!good.length)throw Error(all[0].error);
 const times=[...new Set(good.flatMap(x=>x.times))].sort((a,b)=>a-b);
 if(!times.length&&good.length!==all.length)throw Error('Partial MOT response');
 return {times,checked:Date.now(),source:'live',provider:'MOT',diag:{line:times.length,old:0}};
}
async function getCurl(){
 const d=parseLive(await requestJSON(ENDPOINT),Date.now());return {...d,provider:'SIRI'};
}
// Compare actual report timestamps, not the moment a request was received.
// MOT marks forecasts as realtime but does not expose a verified vehicle timestamp
// in the fields used by this client. Never substitute checked for report.
function chooseLive(all,now){
 const good=all.filter(x=>!x.error);
 const active=good.map(d=>{
  const arrivals=(d.arrivals||d.times.map((eta,i)=>({eta,report:i===0?d.report??null:null})))
   .filter(a=>Number.isFinite(a.eta)&&a.eta>=now-30000&&(!Number.isFinite(a.report)||(a.report>=now-MAX_REPORT_AGE&&a.report<=now+30000)))
   .sort((a,b)=>a.eta-b.eta);
  return {...d,arrivals,times:arrivals.map(a=>a.eta),report:arrivals[0]?.report??null};
 }).filter(d=>d.times.length);
 const fresh=active.filter(d=>Number.isFinite(d.report)&&now-d.report<=FRESH_REPORT_AGE).sort((a,b)=>b.report-a.report);
 // Prefer a demonstrably fresh vehicle report. Otherwise retain the official
 // live estimate if available; an undated response is not evidence of freshness.
 const chosen=fresh[0]||active.find(d=>d.provider==='MOT')||active.sort((a,b)=>(b.report||0)-(a.report||0))[0];
 if(chosen){
  const alternate=active.find(d=>d.provider!==chosen.provider);
  return {...chosen,comparedAt:now,alternate:alternate?{provider:alternate.provider,eta:alternate.times[0],report:alternate.report}:null,
   difference:alternate?Math.round(Math.abs(chosen.times[0]-alternate.times[0])/60000):null};
 }
 if(good.length)return {...good[0],times:[],report:null,otherError:all.find(x=>x.error)?.error};
 return {times:[],checked:now,source:'error',error:all.map(x=>x.provider+': '+x.error).join(' | ')};
}
async function getData(){
 const wrap=async(fn,name)=>{try{return await fn();}catch(e){return {error:String(e),provider:name};}};
 const all=await Promise.all([wrap(getMOT,'MOT'),wrap(getCurl,'SIRI')]);
 return chooseLive(all,Date.now());
}
const dyn=(a,b)=>Color.dynamic(new Color(a),new Color(b));
const fg=dyn('172B34','F3F7FA'),muted=dyn('65747D','A9BAC3'),bg=dyn('EDF4F6','15242C');
const format=new DateFormatter();format.locale='he_IL';format.dateFormat='HH:mm';
format.timeZone='Asia/Jerusalem';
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
  const reasons=(data.error||'').match(/HTTP \d+|Not JSON|MOT format|SIRI format|Routes format|Times format|Wrong stop/g)||[];line(reasons.length?reasons.join(' / '):'חיבור לשרת נכשל',9,muted);
 }else if(!times.length){
  line('—',27,muted,true);line('אין תחזית חיה זמינה',10,muted);
  line(data.provider==='MOT'?'משרד התחבורה':'SIRI',9,muted);
 }else{
  const m=minutes(times[0],now),accent=m<=3?dyn('B35B19','FFC078'):dyn('08796B','72E1C7');
  line(m===0?'עכשיו':String(m),m===0?23:34,accent,true);
  line(m===0?'הגעה צפויה · זמן אמת':'דקות להגעה · זמן אמת',10,fg);
  const etaText='צפי '+format.string(new Date(times[0]));
  line(etaText+(times.length>1?' · הבא '+minutes(times[1],now)+' דק׳':''),10,muted);
  if(Number.isFinite(data.report)){
   const age=Math.max(0,Math.floor((now-data.report)/60000));
   line('דיווח '+format.string(new Date(data.report))+(now-data.report>FRESH_REPORT_AGE?' · ישן':''),
    9,now-data.report>FRESH_REPORT_AGE?dyn('B35B19','FFC078'):muted);
  }else{
   line('שעת דיווח לא זמינה',9,dyn('996515','FFD07C'));
  }
  if(data.difference!=null&&data.difference>=3)line('פער בין מקורות: '+data.difference+' דק׳',9,dyn('996515','FFD07C'));
 }
 box.addSpacer();
 line((data.source==='error'?'ניסיון ':'נבדק ')+format.string(new Date(data.checked))+' · '+(data.provider?data.provider+' · ':'')+'v'+VERSION,9,muted);

 return w;
}
const data=await getData();console.log('Bus862 '+JSON.stringify(data));
const w=render(data);Script.setWidget(w);
if(!config.runsInWidget)await w.presentSmall();
