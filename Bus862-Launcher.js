// Bus 862 — permanent updater
const url="https://raw.githubusercontent.com/sasix555/Iphone-widgets/main/Bus862.js";
const fm=FileManager.local();
const path=fm.joinPath(fm.documentsDirectory(),"bus862-runtime.js");
const AsyncFn=Object.getPrototypeOf(async function(){}).constructor;
const compile=s=>{
 if(!/^\/\/ Bus 862 Widget \d+\.\d+/.test(s))throw Error("Invalid script");
 return new AsyncFn(s);
};
let old=null;
try{if(fm.fileExists(path))old=fm.readString(path);}catch(e){}
let fresh=null;
try{
 const req=new Request(url);req.timeoutInterval=4;
 const s=await req.loadString();
 if(req.response.statusCode!==200)throw Error("HTTP "+req.response.statusCode);
 compile(s);fresh=s;
}catch(e){console.log(String(e));}
let done=false;
for(const s of [...new Set([fresh,old].filter(Boolean))]){
 try{await compile(s)();done=true;try{fm.writeString(path,s);}catch(e){}break;}catch(e){console.log(String(e));}
}
if(!done){
 const w=new ListWidget();w.addText("קו 862");w.addText("לא ניתן לטעון את הקוד");
 const b=w.addStack();b.addText("↻ נסה שוב");
 if(typeof b.setAction==="function")b.setAction("רענון",{id:"refresh"});
 else w.url="scriptable:///run?scriptName="+encodeURIComponent(Script.name());
 Script.setWidget(w);if(!config.runsInWidget)await w.presentSmall();
}
Script.complete();
