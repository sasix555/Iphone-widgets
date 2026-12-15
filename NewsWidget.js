// News Widget 3.2 — Scriptable, iPhone home screen
// Optional widget parameter: ynet / n12 / kan / rotter / calcalist / themarker (initial source)
const NEWS_VERSION = '3.2';
// One fixed font for every news headline, independent of source, length or widget family.
const HEADLINE_FONT = 15;
const HEADLINE_LINE_HEIGHT = Math.ceil(HEADLINE_FONT*1.27);
const sources = [
 {id:'ynet',name:'ynet',color:['B91C28','FF7474'],feed:'https://www.ynet.co.il/Integration/StoryRss1854.xml',home:'https://www.ynet.co.il/news/flash'},
 {id:'n12',name:'N12',color:['2256A4','8CB6FF'],domain:'mako.co.il/news',home:'https://www.mako.co.il/news-dailynews'},
 {id:'kan',name:'כאן 11',color:['08796B','65D6C2'],home:'https://www.kan.org.il/newsflash/',kanFlash:true},
 {id:'rotter',name:'רוטר',color:['925710','E8B46F'],feed:'https://rotter.net/rss/rotternews.xml',home:'https://rotter.net/news.php?nws=1'},
 {id:'calcalist',name:'כלכליסט',color:['A52D32','F58C90'],feed:'https://www.calcalist.co.il/GeneralRSS/0,16335,L-3674,00.xml',domain:'calcalist.co.il',home:'https://www.calcalist.co.il/allnews'},
 {id:'themarker',name:'דה מרקר',color:['197A43','85D99E'],feed:'https://www.themarker.com/srv/tm-all-articles',domain:'themarker.com',home:'https://www.themarker.com/'},
 {id:'shopping',name:'צרכנות',color:['8055B5','C4A3FA'],shopping:true,home:'https://t.me/s/AliBuy4'}
];
const shoppingChannels=[{id:'AliBuy4',name:'AliBuy'},{id:'ineeditil',name:'I Need It'},{id:'KSPcoil',name:'KSP'}];
const fm=FileManager.local(), path=fm.joinPath(fm.documentsDirectory(),'news-widget-v22-hebrew-cache.json');
let cache={}; try {if(fm.fileExists(path)) cache=JSON.parse(fm.readString(path));}catch(e){}
// Discard old Kan programme headlines; only verified flash-format results are retained.
if(cache.kan&&cache.kan.mode!=='מבזקי כאן')delete cache.kan;
const dyn=(a,b)=>Color.dynamic(new Color(a),new Color(b));
const fg=dyn('20242C','F5F6F8'), muted=dyn('626977','A8AFBC'), bg=dyn('F1F3F7','17191F'), panel=dyn('FFFFFF','252830');
const clean=s=>String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(_,v)=>{const m={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};try{return v[0]==='#'?String.fromCodePoint(v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):parseInt(v.slice(1),10)):m[v.toLowerCase()]||'';}catch(e){return '';}}).replace(/\s+/g,' ').trim();
const valid=u=>/^https?:\/\//i.test(u||'');
function rss(xml){const out=[];for(const m of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)){const b=m[2];const field=n=>{const a=b.match(new RegExp('<'+n+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+n+'>','i'));return a?clean(a[1]):'';};const title=field('title'), url=field('link')||((b.match(/<link\b[^>]*href=["']([^"']+)/i)||[])[1]);const d=Date.parse(field('pubDate')||field('published')||field('updated')||field('dc:date'));if(title&&valid(url))out.push({title,url,date:Number.isFinite(d)?d:null});}return out;}
// Read raw bytes, not the HTTP client's inferred character encoding.
const hebrewCount=t=>(String(t||'').match(/[\u05D0-\u05EA]/g)||[]).length;
function decodeHebrewFeed(data,url,headers={}){
 const read=enc=>{try{return data.toRawString(enc)||'';}catch(e){return '';}};
 const utf=read('UTF-8'), legacy=read('windows-1255'), iso=read('ISO-8859-8');
 const header=Object.keys(headers).find(k=>k.toLowerCase()==='content-type');
 const hint=(header?String(headers[header]):'')+' '+(utf||legacy||iso).slice(0,350);
 const rotter=/rotter\.net/i.test(url);
 // A correct UTF-8 Hebrew document wins over a conflicting legacy declaration.
 if(utf&&hebrewCount(utf)>0&&!utf.includes('\uFFFD'))return utf;
 if(/iso-8859-8/i.test(hint)&&hebrewCount(iso)>0)return iso;
 if((rotter||/1255|iso-8859-8/i.test(hint)||!hebrewCount(utf))&&hebrewCount(legacy)>0)return legacy;
 return utf||legacy||iso||read();
}
async function fetchText(url,extraHeaders={}){
 const r=new Request(url);r.timeoutInterval=8;
 r.headers={'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1','Accept':'application/rss+xml, application/xml, text/html, */*','Accept-Language':'he-IL,he;q=0.9,en;q=0.5',...extraHeaders};
 const data=await r.load();if(r.response.statusCode>=400)throw Error('HTTP '+r.response.statusCode);
 const t=decodeHebrewFeed(data,url,r.response.headers||{});if(!t)throw Error('Empty response');return t;
}
const hebrewItems=items=>items.filter(x=>hebrewCount(x.title)>0&&!/[\u0400-\u04FF]{3,}/.test(x.title)&&!x.title.includes('\uFFFD'));
function google(s){return 'https://news.google.com/rss/search?q='+encodeURIComponent('site:'+(s.domain||s.home.split('/')[2])+' when:2d')+'&hl=he&gl=IL&ceid=IL:he';}
// Kan's newsflash listing is loaded asynchronously, separately from TV programmes.
// Parse only flash rows, never the programmes listing or broad Google results.
function tagMatches(html,cls){
 return [...html.matchAll(/<[a-z][\w:-]*\b[^>]*\bclass\s*=\s*(["'])(.*?)\1[^>]*>/gis)].filter(m=>m[2].split(/\s+/).includes(cls));
}
function kanItems(html,s){
 const blocks=tagMatches(html,'f-news__item'), out=[];
 for(let i=0;i<blocks.length;i++){
  const row=html.slice(blocks[i].index, i+1<blocks.length?blocks[i+1].index:html.length);
  const header=tagMatches(row,'accordion-header')[0];
  if(!header)continue;
  const h=row.slice(header.index);
  const holder=tagMatches(h,'flex-grow-1').find(m=>m[2].split(/\s+/).includes('d-flex'));
  if(!holder)continue;
  const content=h.slice(holder.index+holder[0].length);
  const span=content.match(/<span\b[^>]*>([\s\S]*?)<\/span>/i);
  const title=span?clean(span[1]):'';
  const tm=tagMatches(row,'time')[0];
  const stamp=tm?clean(row.slice(tm.index+tm[0].length).split(/<\//)[0]):'';
  const t=stamp.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/);
  if(!title||!t||title.length<4)continue;
  const anchor=tagMatches(row,'card-link').find(m=>/^<a\b/i.test(m[0]));
  const href=anchor&&anchor[0].match(/\bhref\s*=\s*(["'])(.*?)\1/i);
  let url=href?clean(href[2]):s.home;
  if(url.startsWith('/')&&!url.startsWith('//'))url='https://www.kan.org.il'+url;
  if(!valid(url))url=s.home;
  out.push({title,url,date:null,time:t[0].padStart(5,'0')});
 }
 return out;
}
async function loadKan(s){
 const page=await fetchText(s.home);
 const shell=tagMatches(page,'flash-page')[0];
 const id=(shell&&shell[0].match(/\bdata-page-id\s*=\s*["'](\d+)["']/i))||page.match(/\bdata-page-id\s*=\s*["'](\d+)["']/i);
 if(!id)throw Error('Kan flash page ID missing');
 const endpoint='https://www.kan.org.il/umbraco/surface/NewsFlashSurface/GetNews?timeZone=Asia%2FJerusalem&currentPageId='+id[1]+'&isMobileApp=false';
 const html=await fetchText(endpoint,{'Referer':s.home,'X-Requested-With':'XMLHttpRequest','Accept':'text/html, */*'});
 return kanItems(html,s);
}
function uniqueItems(items){const seen=new Set();return hebrewItems(items).filter(x=>{if(seen.has(x.title))return false;seen.add(x.title);return true;});}
// Read two newest public posts per Telegram channel.
function telegramItems(html,ch){
 const tags=[...html.matchAll(/<div\b[^>]*\bdata-post\s*=\s*(["'])([A-Za-z0-9_]+)\/(\d+)\1[^>]*>/gi)];
 const byId=new Map();
 for(let i=0;i<tags.length;i++){
  const tag=tags[i];if(tag[2].toLowerCase()!==ch.id.toLowerCase())continue;
  const block=html.slice(tag.index,i+1<tags.length?tags[i+1].index:html.length);
  const holder=tagMatches(block,'tgme_widget_message_text')[0];
  let title='';
  if(holder){
   const raw=block.slice(holder.index+holder[0].length).split(/<\/div\s*>/i)[0];
   title=clean(raw.replace(/<br\s*\/?>/gi,' ')).replace(/https?:\/\/[^\s]+/gi,' ').replace(/\s+/g,' ').trim();
  }
  if(!title)title='עדכון ללא טקסט – לצפייה בפוסט בטלגרם';
  const dt=block.match(/<time\b[^>]*\bdatetime\s*=\s*(["'])(.*?)\1/i);
  const date=dt?Date.parse(dt[2]):NaN;
  const id=Number(tag[3]);if(!Number.isSafeInteger(id))continue;
  byId.set(id,{title,url:'https://t.me/'+ch.id+'/'+id,date:Number.isFinite(date)?date:null,channel:ch.name,postId:id});
 }
 return [...byId.values()].sort((a,b)=>b.postId-a.postId).slice(0,2);
}
async function loadShopping(s){
 const results=await Promise.all(shoppingChannels.map(async ch=>{
  const key='telegram:'+ch.id;
  try{
   const html=await fetchText('https://t.me/s/'+ch.id,{'Accept':'text/html, */*'});
   const items=telegramItems(html,ch);
   if(!items.length)throw Error('No Telegram posts found');
   const result={items,updated:Date.now(),stale:items.length<2};cache[key]=result;
   return {ch,...result,cached:false};
  }catch(e){
   console.log(ch.id+': '+e);
   return {ch,...(cache[key]||{items:[],updated:null}),stale:true,cached:true};
  }
 }));
 const items=[];
 for(const result of results){
  items.push(...result.items.slice(0,2).map(item=>({...item,cached:result.cached})));
  for(let i=result.items.length;i<2;i++)items.push({
   title:result.items.length?'לא זמין עדכון נוסף':'לא ניתן לטעון עדכון מהערוץ',
   channel:result.ch.name,url:'https://t.me/'+result.ch.id,date:null,unavailable:true
  });
 }
 const dates=results.map(r=>r.updated).filter(Boolean);
 const result={items,updated:dates.length?Math.min(...dates):null,stale:results.some(r=>r.stale),mode:'Telegram'};
 cache[s.id]=result;return {...s,...result};
}
function displayTitle(item,fallback='—'){if(!item)return fallback;return item.channel?item.channel+' · '+item.title:item.title;}
async function load(s){if(s.shopping)return loadShopping(s);let items=[],mode='RSS';
 try{if(s.kanFlash){items=await loadKan(s);mode='מבזקי כאן';}else if(s.feed)items=rss(await fetchText(s.feed));}catch(e){console.log(s.id+': '+e);}
 items=uniqueItems(items);
 // Reject obsolete financial RSS entries, and use Google News only for non-Kan sources.
 if(s.id==='calcalist'||s.id==='themarker')items=items.filter(x=>x.date&&x.date>Date.now()-7*86400000);
 if(!s.kanFlash&&items.length<6){try{const fallback=uniqueItems(rss(await fetchText(google(s))));if(fallback.length>items.length){items=fallback;mode='Google News';}}catch(e){console.log(s.id+' fallback: '+e);}}
 if(items.length){if(items.every(x=>x.date))items.sort((a,b)=>b.date-a.date);const result={items:items.slice(0,8),updated:Date.now(),mode,stale:false};cache[s.id]=result;return {...s,...result};}
 return {...s,...(cache[s.id]||{items:[],updated:null,mode:''}),stale:true};}

const family=config.widgetFamily||((args.queryParameters||{}).family)||'extraLargePortrait';
const param=String(args.widgetParameter||'').trim().toLowerCase();
const key='news-widget-v2-'+family+'-'+(sources.some(s=>s.id===param)?param:'default');
const statePath=fm.joinPath(fm.documentsDirectory(),key+'.json');
let selected=sources.some(s=>s.id===param)?param:'ynet';
try{if(fm.fileExists(statePath)){const v=JSON.parse(fm.readString(statePath));if(sources.some(s=>s.id===v))selected=v;}}catch(e){}
const action=args.widgetAction&&args.widgetAction.id;
const query=args.queryParameters||{};
const target=action||query.tab;
if(sources.some(s=>s.id===target)){selected=target;try{fm.writeString(statePath,JSON.stringify(selected));}catch(e){}}
const source=sources.find(s=>s.id===selected);
// Fast switching uses a recent cached feed; normal renders refresh the active source.
let current;
if(target&&target!=='refresh'&&cache[selected]&&Date.now()-cache[selected].updated<300000){current={...source,...cache[selected],stale:source.shopping?!!cache[selected].stale:false};}
else current=await load(source);
try{fm.writeString(path,JSON.stringify(cache));}catch(e){}
const df=new DateFormatter();df.locale='he_IL';df.dateFormat='HH:mm';
const dateLabel=new DateFormatter();dateLabel.locale='he_IL';dateLabel.dateFormat='dd/MM HH:mm';
const time=x=>x.time||(x.date?(new Date(x.date).toDateString()===new Date().toDateString()?df:dateLabel).string(new Date(x.date)):'');
const runURL=id=>'scriptable:///run?scriptName='+encodeURIComponent(Script.name())+'&tab='+encodeURIComponent(id)+'&family='+encodeURIComponent(family);
// Four news sources, two financial sources and one shopping tab.
// Wide refresh button in the rightmost slot on Hebrew iOS.
function drawRefresh(row,height,width,small){
 const button=row.addStack();button.layoutVertically();button.size=new Size(width,height);
 button.centerAlignContent();button.cornerRadius=7;button.backgroundColor=dyn('ECEEF3','282B32');
 button.setPadding(0,0,0,0);button.spacing=0;button.addSpacer();
 const line=button.addStack();line.layoutHorizontally();line.centerAlignContent();line.addSpacer();
 const accent=dyn(...sourceForSelected().color), iconSize=Math.max(10,Math.min(19,height-6,width-6));
 let drawn=false;
 try{if(typeof SFSymbol!=='undefined'){
  const symbol=SFSymbol.named('arrow.clockwise');const image=line.addImage(symbol.image);
  image.imageSize=new Size(iconSize,iconSize);image.tintColor=accent;drawn=true;
 }}catch(e){}
 if(!drawn){const icon=line.addText('↻');icon.font=Font.boldSystemFont(iconSize);icon.textColor=accent;icon.lineLimit=1;}
 line.addSpacer();button.addSpacer();
 if(typeof button.setAction==='function')button.setAction('רענון חדשות',{id:'refresh'});else if(!small)button.url=runURL('refresh');
}
function drawTabs(w,width,height,font,small=false){
 const groups=[sources.slice(0,4),sources.slice(4)];
 const labels={ynet:'Y',n12:'12',kan:'כאן',rotter:'רוטר',calcalist:'כלכליסט',themarker:'מרקר',shopping:'צרכנות'};
 for(let i=0;i<groups.length;i++){
  const row=w.addStack();row.layoutHorizontally();row.centerAlignContent();row.spacing=3;
  const refreshWidth=i===1?Math.floor((width-9)*(small?0.25:0.29)):0;
  const count=groups[i].length,tw=Math.floor((width-9-refreshWidth)/count);
  // First child appears on the physical right in the user's mirrored Hebrew UI.
  if(i===1)drawRefresh(row,height,refreshWidth,small);
  for(const s of [...groups[i]].reverse()){
   const t=row.addStack();t.layoutVertically();t.size=new Size(tw,height);t.centerAlignContent();t.cornerRadius=7;t.setPadding(1,1,1,1);
   const active=s.id===selected;t.backgroundColor=active?dyn(...s.color):dyn('ECEEF3','282B32');
   t.addSpacer();const line=t.addStack();line.layoutHorizontally();line.centerAlignContent();line.addSpacer();
   const label=line.addText(small?labels[s.id]:s.name);label.font=Font.semiboldSystemFont(font);label.textColor=active?dyn('FFFFFF','17191F'):fg;label.lineLimit=1;label.minimumScaleFactor=0.8;label.centerAlignText();
   line.addSpacer();t.addSpacer();
   if(typeof t.setAction==='function')t.setAction(s.name,{id:s.id});else if(!small)t.url=runURL(s.id);
  }
  if(i===0)w.addSpacer(4);
 }
}
// Draw the header in physical coordinates so Hebrew UI mirroring cannot move
// the timestamp away from the upper-left corner. Title remains exactly centered.
function drawTitle(w,width,height,font,small=false){
 const ctx=new DrawContext();ctx.size=new Size(width,height);ctx.opaque=false;ctx.respectScreenScale=true;
 const dark=Device.isUsingDarkAppearance(),side=small?29:46;
 const ink=new Color(dark?'F5F6F8':'20242C'),sub=new Color(dark?'A8AFBC':'626977');
 ctx.setFont(Font.boldSystemFont(font));ctx.setTextColor(ink);ctx.setTextAlignedCenter();
 const th=Math.ceil(font*1.32);
 ctx.drawTextInRect('\u200F'+(small?'חדשות':'מרכז החדשות')+'\u200F',new Rect(side,Math.max(0,Math.floor((height-th)/2)),Math.max(1,width-side*2),th));
 ctx.setTextColor(sub);ctx.setTextAlignedLeft();
 const stamp=(current.stale?'! ':'')+(current.updated?df.string(new Date(current.updated)):'--:--');
 const a=small?8:10,b=small?7:9,ah=small?11:13,bh=small?10:12,y=Math.max(0,Math.floor((height-ah-bh)/2));
 ctx.setFont(Font.systemFont(a));ctx.drawTextInRect('\u200E'+stamp+'\u200E',new Rect(0,y,side,ah));
 ctx.setFont(Font.systemFont(b));ctx.drawTextInRect('\u200Ev'+NEWS_VERSION+'\u200E',new Rect(0,y+ah,side,bh));
 const image=w.addImage(ctx.getImage());image.imageSize=new Size(width,height);image.centerAlignImage();
}
// Native stack text alignment alone does not align wrapped lines.
function wrapRTL(str,size,width){
 const measure=t=>Array.from(t).reduce((n,c)=>n+(/\s/.test(c)?0.30:/[\u05D0-\u05EA]/.test(c)?0.60:/[MW@%]/.test(c)?0.86:/[ilI.,'!:]/.test(c)?0.32:0.57),0)*size;
 const cap=Math.max(size,width*0.90),lines=[];let line='';
 for(const word of String(str||'—').trim().split(/\s+/)){
  if(!word)continue;
  if(line&&measure(line+' '+word)>cap){lines.push(line);line='';}
  if(measure(word)>cap){
   for(const ch of Array.from(word)){if(line&&measure(line+ch)>cap){lines.push(line);line='';}line+=ch;}
  }else line+=(line?' ':'')+word;
 }
 if(line)lines.push(line);
 return lines.length?lines:['—'];
}
// A single image per headline gives a physical right edge independent of the
// system's mirrored Stack layout. Native text drawing retains Hebrew bidi shaping.
function rtlHeadline(parent,str,width,accent,maxLines=0,maxHeight=0,stampText=''){
 const w=Math.max(35,Math.floor(width)),dotSize=5,gap=6;
 const stampWidth=stampText?43:0, textX=stampWidth, bodyWidth=Math.max(20,w-dotSize-gap-textX-2);
 const all=wrapRTL(str,HEADLINE_FONT,bodyWidth);
 const lh=HEADLINE_LINE_HEIGHT;
 const capacity=Math.max(1,Math.min(maxLines||100,maxHeight?Math.floor((maxHeight-2)/lh):100));
 const lines=all.slice(0,capacity);
 // Reserve room for the ellipsis rather than changing font size.
 if(lines.length<all.length){
  let last=lines[lines.length-1];
  while(last.length>1 && wrapRTL(last+'…',HEADLINE_FONT,bodyWidth).length>1)last=Array.from(last).slice(0,-1).join('').trimEnd();
  lines[lines.length-1]=last+'…';
 }
 const height=lines.length*lh+2;
 const ctx=new DrawContext();ctx.size=new Size(w,height);ctx.opaque=false;ctx.respectScreenScale=true;
 const dark=Device.isUsingDarkAppearance();
 ctx.setFont(Font.systemFont(HEADLINE_FONT));
 ctx.setTextColor(new Color(dark?'F5F6F8':'20242C'));ctx.setTextAlignedRight();
 for(let i=0;i<lines.length;i++){
  ctx.drawTextInRect('\u200F'+lines[i]+'\u200F',new Rect(textX,i*lh,bodyWidth,lh+2));
 }
 // Draw the marker at the physical right edge, alongside the first text line.
 ctx.setFillColor(new Color(sourceForSelected().color[dark?1:0]));
 ctx.fillEllipse(new Rect(w-dotSize-1,Math.round((lh-dotSize)/2),dotSize,dotSize));
 if(stampText){
  ctx.setFont(Font.systemFont(10));ctx.setTextColor(new Color(dark?'A8AFBC':'626977'));ctx.setTextAlignedLeft();
  ctx.drawTextInRect(stampText,new Rect(0,Math.max(0,Math.floor((height-14)/2)),stampWidth-3,14));
 }
 const image=parent.addImage(ctx.getImage());image.imageSize=new Size(w,height);
 return image;
}
function renderCompact(f){
 const small=f==='small', large=f==='large';
 const w=new ListWidget();w.backgroundColor=bg;w.setPadding(8,9,8,9);w.spacing=0;w.refreshAfterDate=new Date(Date.now()+300000);w.url=runURL(selected);
 
 function text(p,str,size,color=fg,bold=false,lines=1){const t=p.addText(str);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);t.textColor=color;t.lineLimit=lines;t.minimumScaleFactor=0.75;t.rightAlignText();return t;}
 const full=largeMetrics().width, width=small?Math.floor((full-12)/2)-20:full-20;
 const titleHeight=26,tabHeight=small?15:16;
 drawTitle(w,width,titleHeight,small?11:14,small);w.addSpacer(3);
 const items=current.items.slice(0,6);
 // Fixed 15pt text needs a full line; reserve the bottom control area first.
 const estimatedHeight=Math.floor((full-12)/2);
 const rowBudget=estimatedHeight-16-titleHeight-(2*tabHeight+4)-3-3-2;
 const limit=Math.max(1,Math.min(small?3:4,Math.floor((rowBudget+2)/(HEADLINE_LINE_HEIGHT+6))));
 for(let i=0;i<limit;i++){
  const item=items[i];const r=w.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;r.backgroundColor=panel;r.cornerRadius=4;r.setPadding(large?5:1,3,large?5:1,3);
  if(item&&!small)r.url=item.url;
  rtlHeadline(r,displayTitle(item),width-6,dyn(...sourceForSelected().color),1,0,small?'':item?(time(item)||'—'):'—');
  if(i<limit-1)w.addSpacer(2);
 }
 w.addSpacer();w.addSpacer(3);
 drawTabs(w,width,tabHeight,small?8:10,small);
 return w;
}
// Large layout: six full-width rows and five full-height tap targets.
// Use standard iPhone widget measurements; leave a small safety margin for iOS variations.
function largeMetrics(){
 const screen=Device.screenSize(); const sw=Math.round(Math.min(screen.width,screen.height));
 const sh=Math.round(Math.max(screen.width,screen.height));
 const sizes={"320x568":[292,311],"375x667":[321,324],"375x812":[329,345],"390x844":[338,354],"393x852":[338,354],"402x874":[344,364],"414x896":[360,379],"428x926":[364,382],"430x932":[364,382],"440x956":[376,392]};
 const m=sizes[sw+'x'+sh]||[Math.max(290,sw-56),Math.max(310,sw-40)];
 return {width:m[0],height:m[1]};
}
function renderLarge(){
 const w=new ListWidget();w.backgroundColor=bg;w.spacing=0;
 w.refreshAfterDate=new Date(Date.now()+300000);w.url=runURL(selected);
 const m=largeMetrics(), pad=8, inner=m.width-2*pad-2;
 const tabHeight=24, titleHeight=28;
 const rowHeight=Math.floor((m.height-2*pad-titleHeight-2*tabHeight-4-5-5-5*3-3)/6);
 w.setPadding(pad,pad,pad,pad);
 const accent=dyn(...sources.find(s=>s.id===selected).color);
 function txt(p,str,size,color=fg,bold=false,lines=1,scale=0.95){
  const t=p.addText(str);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);
  t.textColor=color;t.lineLimit=lines;t.minimumScaleFactor=scale;t.rightAlignText();return t;
 }
 drawTitle(w,inner,titleHeight,18);w.addSpacer(5);
 const items=current.items.slice(0,6);
 for(let i=0;i<6;i++){
  const item=items[i],r=w.addStack();r.layoutHorizontally();r.centerAlignContent();r.spacing=0;r.size=new Size(0,rowHeight);r.backgroundColor=panel;r.cornerRadius=7;r.setPadding(1,6,1,5);
  if(item)r.url=item.url;
  rtlHeadline(r,displayTitle(item,i===0?'אין עדכונים זמינים':'—'),inner-6-5-2,accent,2,rowHeight-2,item?(time(item)||'—'):'—');
  if(i<5)w.addSpacer(3);
 }
 // Any rounding remainder stays above the controls, not below them.
 w.addSpacer();w.addSpacer(5);
 drawTabs(w,inner,tabHeight,12);
 return w;
}
// Portrait layout: conservative vertical budget, adaptive headline sizes and rows.
// iPhone widget dimensions are estimated from screen points, not reported by config.
function portraitMetrics(){
 const d=Device.screenSize(), sw=Math.min(d.width,d.height), sh=Math.max(d.width,d.height);
 const outerW=Math.floor(sw*0.87), outerH=Math.floor(Math.min(sh*0.635,outerW*1.57));
 const top=22, bottom=17, side=15, head=28, tabs=64, gap1=5, gap2=6, gapRow=5;
 const width=outerW-2*side-4;
 const budget=outerH-top-bottom-head-tabs-gap1-gap2-5*gapRow-6;
 return {width,budget,top,bottom,side,head,tabs,gap1,gap2,gapRow};
}
// Allocate extra whole text lines to the longest headlines where space permits.
 // Every row receives at least one line at the exact same font size.
function planPortraitRows(items,m){
 const labels=Array.from({length:6},(_,i)=>items[i]?items[i].title:i===0?'אין עדכונים בעברית':'—');
 const contentWidth=m.width-4-5-6-2, lh=HEADLINE_LINE_HEIGHT, overhead=18;
 const desired=labels.map(t=>wrapRTL(t,HEADLINE_FONT,contentWidth).length);
 const allocated=labels.map(()=>1);
 let remaining=m.budget-6*(overhead+lh);
 while(remaining>=lh){
  const candidates=allocated.map((n,i)=>({i,n,left:desired[i]-n})).filter(x=>x.left>0).sort((a,b)=>a.n-b.n||b.left-a.left||a.i-b.i);
  if(!candidates.length)break;
  allocated[candidates[0].i]++;remaining-=lh;
 }
 const heights=allocated.map(n=>overhead+n*lh);
 // Use the remaining height as whitespace; never scale down the news font.
 if(remaining>0){const extra=Math.floor(remaining/6);for(let i=0;i<6;i++)heights[i]+=extra+(i<remaining%6?1:0);}
 return labels.map((title,i)=>({title,height:heights[i],lines:allocated[i]}));
}
function renderPortrait(){
 const w=new ListWidget();w.backgroundColor=dyn('FAFAFC','17191F');w.spacing=0;
 const m=portraitMetrics();w.setPadding(m.top,m.side,m.bottom,m.side);
 w.refreshAfterDate=new Date(Date.now()+300000);w.url=runURL(selected);
 const accent=dyn(...sourceForSelected().color), rule=dyn('E1E3E9','3A3D45');
 function tx(p,str,size,color=fg,bold=false,lines=1,scale=1){
  const t=p.addText(str);t.font=bold?Font.boldSystemFont(size):Font.systemFont(size);
  t.textColor=color;t.lineLimit=lines;t.minimumScaleFactor=scale;t.rightAlignText();return t;
 }
 drawTitle(w,m.width,m.head,20);w.addSpacer(m.gap1);
 const items=current.items.slice(0,6), plan=planPortraitRows(items,m);
 for(let i=0;i<6;i++){
  const item=items[i], spec=plan[i];
  const r=w.addStack();r.layoutVertically();r.size=new Size(m.width,spec.height);r.spacing=2;r.setPadding(1,2,1,2);
  if(item)r.url=item.url;
  // One full-width title, with the timestamp above it rather than beside it.
  const meta=r.addStack();meta.layoutHorizontally();meta.centerAlignContent();meta.size=new Size(m.width-4,12);
  const metaText=item?(item.channel?item.channel+' · '+(item.unavailable?'לא זמין':(time(item)||'שעה לא זמינה')+(item.cached?' · מטמון':'')):(time(item)||'שעה לא זמינה')):' ';
  tx(meta,metaText,10,muted,false,1,0.95).leftAlignText();meta.addSpacer();
  rtlHeadline(r,spec.title,m.width-4,accent,spec.lines,spec.height-16);
  // Only use fixed gaps. No flexible spacer inside a headline's height budget.
  if(i<5){w.addSpacer(2);const line=w.addStack();line.size=new Size(m.width,1);line.backgroundColor=rule;w.addSpacer(2);}
 }
 // Pin navigation and the integrated refresh button to the bottom.
 w.addSpacer();w.addSpacer(m.gap2);
 drawTabs(w,m.width,(m.tabs-4)/2,14);
 return w;
}
function sourceForSelected(){return sources.find(s=>s.id===selected);}
function render(f){return f==='extraLargePortrait'?renderPortrait():f==='large'||f==='extraLarge'?renderLarge():renderCompact(f);}

async function preview(f){
 const v=render(f);if(f==='extraLargePortrait'&&typeof v.presentExtraLargePortrait==='function')await v.presentExtraLargePortrait();
 else if(f==='small')await v.presentSmall();else if(f==='medium')await v.presentMedium();else await render('large').presentLarge();
}
const w=render(family);Script.setWidget(w);
if(!config.runsInWidget&&query.tab){await preview(family);}
else if(!config.runsInWidget){
 const a=new Alert();a.title='מרכז החדשות '+NEWS_VERSION;a.message='בחר מקור לתצוגה מקדימה';for(const s of sources)a.addAction(s.name);a.addCancelAction('סגור');
 const i=await a.presentAlert();if(i>=0){selected=sources[i].id;current=await load(sources[i]);try{fm.writeString(path,JSON.stringify(cache));}catch(e){}
 const b=new Alert();b.title='גודל תצוגה';const fs=['extraLargePortrait','large','medium','small'];for(const f of ['גדול במיוחד – אנכי (iOS 27)','גדול','בינוני','קטן'])b.addAction(f);b.addCancelAction('סגור');
 const j=await b.presentAlert();if(j>=0){const f=fs[j];try{fm.writeString(fm.joinPath(fm.documentsDirectory(),'news-widget-v2-'+f+'-default.json'),JSON.stringify(selected));}catch(e){}await preview(f);}}
}

