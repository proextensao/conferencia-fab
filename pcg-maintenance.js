/* PCG maintenance gate: cache/auth transitions are not operational commands. */
(function(root){
"use strict";
function snapshotState(s){
 if(!s||s.metadata?.fromCache!==false||s.metadata?.hasPendingWrites!==false)return "unconfirmed";
 if(!s.exists)return "unavailable";
 const d=s.data();
 if(!d||typeof d.active!=="boolean"||!Number.isSafeInteger(d.version)||d.version<0)return "unavailable";
 return d.active?"active":"maintenance";
}
function createGate({show,open,resume,reload}){
 let started=false,locked=false,last=null,hidden=false;
 return function apply(state){
  if(locked||state==="unconfirmed")return;
  if(state==="active"){
   if(!started){started=true;try{open();hidden=false}catch{locked=true;show("unavailable");return}}
   else if(hidden){resume();hidden=false;}
   last="active";return;
  }
  // A temporary connection failure must never trigger a reload loop.
  // Retain an explicit suspension until a fresh server state arrives.
  if(state==="unavailable"&&last==="maintenance")return;
  if(!hidden||last!==state){show(state==="maintenance"?"maintenance":"unavailable");hidden=true;}
  last=state;
  // Only an actual server-confirmed suspension after the app was opened
  // triggers a single fresh page load, to discard its previous UI state.
  if(started&&state==="maintenance"){locked=true;reload();}
 };
}
function createMonitor({apply,setTimer,clearTimer,grace=15000}){
 let timer=null;
 function cancel(){if(timer!==null){clearTimer(timer);timer=null;}}
 function transient(){if(timer===null)timer=setTimer(()=>{timer=null;apply("unavailable")},grace);}
 return {snapshot(s){const state=snapshotState(s);if(state==="unconfirmed"){transient();return;}cancel();apply(state)},error(){cancel();apply("unavailable")},start:transient};
}
if(typeof module!=="undefined"&&module.exports)module.exports={snapshotState,createGate,createMonitor};
if(!root||!root.document)return;
const doc=root.document;
const title=doc.getElementById("pcg-maintenance-title"),message=doc.getElementById("pcg-maintenance-message"),retry=doc.getElementById("pcg-maintenance-retry");
function show(state){
 doc.documentElement.classList.add("pcg-gated");
 title.textContent=state==="maintenance"?"Sistema em manutenção":"Sistema temporariamente indisponível";
 message.textContent=state==="maintenance"?"Estamos realizando ajustes. O acesso será liberado assim que o serviço for reativado.":"Não foi possível confirmar a disponibilidade do serviço. Confira a conexão e tente novamente.";
 retry.hidden=false;
}
function reveal(){doc.documentElement.classList.remove("pcg-gated")}
retry.addEventListener("click",()=>root.location.reload());
const bootTimer=root.setTimeout(()=>show("unavailable"),15000);
root.PCGMaintenance={start(db,init){
 root.clearTimeout(bootTimer);
 const apply=createGate({show,open(){init();reveal()},resume:reveal,reload(){root.location.reload()}});
 const monitor=createMonitor({apply,setTimer:(fn,ms)=>root.setTimeout(fn,ms),clearTimer:id=>root.clearTimeout(id)});
 monitor.start();
 try{
 db.collection("controle").doc("pcg").onSnapshot({includeMetadataChanges:true},s=>monitor.snapshot(s),()=>monitor.error());
 }catch{monitor.error()}
}};
})(typeof window!=="undefined"?window:null);
