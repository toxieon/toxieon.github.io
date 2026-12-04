/* TipDash Lab UI. Sign-in lives in auth.js only. */
(function () {
"use strict";
const APP_VERSION = "0.1.0";
const Core = window.NDLabCore;
const Config = window.NDLabConfig;
const Auth = window.NDLabAuth;
const Api = window.NDLabApi;
const Demo = window.NDLabDemo;
const Imp = window.NDLabImport;
let LOADERS;
const storage = window.localStorage;
const isSignedIn = () => !!Auth.readToken(storage);
function updateAuthUi() {
  const signed = isSignedIn();
  const hasData = Object.keys(DS).length > 0;
  const gate = document.getElementById("auth-gate");
  const shell = document.getElementById("app-shell");
  const gateMsg = document.getElementById("gate-message");
  const signout = document.getElementById("btn-signout");
  if (gate) gate.hidden = signed;
  if (shell) shell.hidden = !signed && !hasData;
  if (signout) signout.hidden = !signed;
  if (gateMsg && !signed) {
    const err = Auth.getAuthError();
    gateMsg.textContent = err ? Auth.describeAuthError(err) : "";
  }
  const discord = document.getElementById("btn-discord");
  if (discord && !discord.dataset.wired) {
    discord.href = Auth.loginUrl(location.origin);
    discord.dataset.wired = "1";
  }
}
async function finishSignIn() {
  const code = Auth.takePendingCode();
  if (code) {
    const r = await Auth.exchangeAndStore(code, storage);
    if (!r.ok) updateAuthUi();
  }
  updateAuthUi();
}
function tryDemo() {
  setRunners(Demo.generateRunners(Core), true);
  use("lab");
  tab = "overview";
  updateAuthUi();
  refresh();
}
const $=s=>document.querySelector(s);
const el=(t,a={},...k)=>{const e=document.createElement(t);for(const[x,v]of Object.entries(a)){if(x.startsWith("on"))e[x]=v;else if(x==="class")e.className=v;else if(v!==false&&v!=null)e.setAttribute(x,v===true?"":v)}e.append(...k.filter(x=>x!=null));return e};
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const fu=x=>x==null?"–":(x>0?"+":"")+x.toFixed(2)+"u";
const fd=x=>x==null?"–":(x<0?"-$":"$")+Math.abs(x).toLocaleString("en-AU",{maximumFractionDigits:0});
const fp=x=>x==null?"–":(x*100).toFixed(1)+"%";
const cls=x=>x>0?"up":x<0?"down":"";
const unit=()=>Math.max(0,Number($("#unit").value)||0);

const DS={};let active=null,view=[],tab="overview";
const S={}; /* per dataset: filters, sort, columns, group */
function addDataset(id,label,rows,demo,note){DS[id]={id,label,rows:rows.map(Core.norm),demo:!!demo,note:note||""};S[id]={f:{},q:"",sort:["date",-1],hide:null,page:0,group:"month",gsort:["profit",-1]};
 if(rows.some(r=>r.model!==undefined&&r.model==="with_price"))S[id].f.model={set:new Set(["with_price"])};
 const sel=$("#source");sel.replaceChildren(...Object.values(DS).map(d=>el("option",{value:d.id},d.label)));if(active)sel.value=active}
function use(id){active=id;$("#source").value=id;buildFilters();refresh()}
const cur=()=>DS[active];

function columns(rows){const seen=new Set();for(const r of rows.slice(0,500))for(const k in r)if(!k.startsWith("_")&&k!=="flucs_json")seen.add(k);
 const first=["date","profit","stake","odds","result","horse","venue","track","month","weekday","price_band"].filter(k=>seen.has(k));return[...first,...[...seen].filter(k=>!first.includes(k))]}
function kind(rows,k){if(k==="date")return"date";let n=0,t=0;const u=new Set();for(const r of rows){const v=r[k];if(v===""||v==null)continue;t++;if(Core.num(v)!==null)n++;if(u.size<201)u.add(String(v));}
 if(!t)return null;if(u.size<2)return null;if(n===t&&u.size>12)return"num";return u.size<=200?"set":"text"}
function applyFilters(){const d=cur();if(!d)return[];const s=S[active],q=s.q.toLowerCase(),F=Object.entries(s.f);
 return d.rows.filter(r=>{for(const[k,f]of F){const v=r[k];
   if(f.set&&f.set.size&&!f.set.has(String(v??"")))return false;
   if(f.min!=null||f.max!=null){const n=k==="date"?String(v??""):Core.num(v);if(n===null||n==="")return false;if(f.min!=null&&n<f.min)return false;if(f.max!=null&&n>f.max)return false}
   if(f.text&&!String(v??"").toLowerCase().includes(f.text))return false}
  return!q||Object.values(r).some(v=>String(v??"").toLowerCase().includes(q))})}
function buildFilters(){const box=$("#filters");box.replaceChildren();const d=cur();if(!d)return;const s=S[active];
 box.append(el("input",{placeholder:"Search every field…",value:s.q,oninput:e=>{s.q=e.target.value;s.page=0;soon()}}));
 const quick=el("div",{class:"row"});for(const[l,n]of[["7d",7],["30d",30],["90d",90],["This month",0],["All",-1]])quick.append(el("button",{onclick:()=>{if(n<0)delete s.f.date;else{const last=d.rows.reduce((a,r)=>r.date>a?r.date:a,"");s.f.date={min:n?new Date(Date.parse(last)-(n-1)*864e5).toISOString().slice(0,10):last.slice(0,7)+"-01"}}buildFilters();refresh()}},l));
 box.append(quick,el("button",{onclick:()=>{s.f={};s.q="";buildFilters();refresh()}},"Clear all filters"));
 for(const k of columns(d.rows)){const t=kind(d.rows,k);if(!t)continue;const f=s.f[k]||{};
  const det=el("details",{open:!!s.f[k]||k==="date"},el("summary",{class:s.f[k]?"on":""},k));const set=(p,v)=>{const o=s.f[k]||(s.f[k]={});if(v===null||v===""||(v.size===0))delete o[p];else o[p]=v;if(!Object.keys(o).length)delete s.f[k];det.firstChild.className=s.f[k]?"on":"";s.page=0;soon()};
  if(t==="num"||t==="date"){const mk=p=>el("input",{type:t==="date"?"date":"number",step:"any",placeholder:p,value:f[p]??"",onchange:e=>set(p,e.target.value===""?null:t==="num"?Number(e.target.value):e.target.value)});det.append(el("div",{class:"row"},mk("min"),mk("max")))}
  else if(t==="set"){const vals=[...new Set(d.rows.map(r=>String(r[k]??"")))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));const wrap=el("div",{class:"checks"});for(const v of vals){const c=el("input",{type:"checkbox",checked:!!f.set?.has(v),onchange:e=>{const x=new Set(s.f[k]?.set||[]);e.target.checked?x.add(v):x.delete(v);set("set",x)}});wrap.append(el("label",{},c," "+(v||"(blank)")))}det.append(wrap)}
  else det.append(el("input",{placeholder:"contains…",value:f.text||"",oninput:e=>set("text",e.target.value.toLowerCase()||null)}));
  box.append(det)}}
let timer;function soon(){clearTimeout(timer);timer=setTimeout(refresh,180)}

const stat=(l,v,c,sub)=>el("div",{class:"stat"},el("small",{},l),el("b",{class:c||""},v),sub?el("small",{},sub):null);
function header(st){const u=unit(),h=$("#hero"),d=cur(),isCash=active==="bankroll";
 const last=st.months[st.months.length-1];const f=isCash?fd:fu;
 h.replaceChildren(stat(isCash?"NET PROFIT ($)":"UNITS PROFIT",d?f(st.profit):"–",cls(st.profit)+" big",isCash?"":fd(st.profit*u)+" at "+fd(u)+"/u"),
  stat("Average per month",d?f(st.perMonth):"–",cls(st.perMonth),isCash?"":fd(st.perMonth*u)),
  stat(last?"Month "+last.month:"Latest month",last?f(last.profit):"–",cls(last?.profit),last&&!isCash?fd(last.profit*u):""),
  stat("ROI",fp(st.roi),cls(st.roi),st.staked!=null?st.staked.toFixed(1)+(isCash?" spent":"u staked"):""),
  stat("Bets / strike",String(st.bets),"",fp(st.strike)));
 if(isCash){h.lastChild.replaceChildren(el("small",{},"Bets (strike n/a)"),el("b",{},String(st.bets)));if(st.months.length)h.children[1].querySelector("b").textContent=fd(st.profit/st.months.length)}
 $("#demo").hidden=!d?.demo;$("#note").textContent=d?.note||""}
function svg(vals,bars,labels){const W=900,H=220,n=vals.length,ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg");s.setAttribute("viewBox",`0 0 ${W} ${H}`);if(!n)return s;
 const hi=Math.max(0,...vals),lo=Math.min(0,...vals),y=v=>12+(H-24)*(hi-v)/((hi-lo)||1),mk=(t,a,tip)=>{const e=document.createElementNS(ns,t);for(const k in a)e.setAttribute(k,a[k]);if(tip){const x=document.createElementNS(ns,"title");x.textContent=tip;e.append(x)}s.append(e);return e};
 mk("line",{x1:0,x2:W,y1:y(0),y2:y(0),stroke:"#5b6b85"});
 if(bars)vals.forEach((v,i)=>{const w=W/n;mk("rect",{x:i*w+w*.15,width:Math.min(w*.7,80),y:Math.min(y(v),y(0)),height:Math.max(1,Math.abs(y(v)-y(0))),fill:v<0?"#e5595f":"#2eaf62"},labels[i]+": "+v.toFixed(2))});
 else mk("polyline",{fill:"none",stroke:"#6aa8ff","stroke-width":2,points:vals.map((v,i)=>(n>1?i*W/(n-1):W/2)+","+y(v)).join(" ")});
 for(const[v,yy]of[[hi,11],[lo,H-2]]){const t=mk("text",{x:4,y:yy,fill:"#8fa0bd","font-size":11});t.textContent=v.toFixed(1)}return s}
function table(cols,rows,sort,onsort,fmt){const t=el("table",{},el("thead",{},el("tr",{},...cols.map(c=>el("th",{onclick:()=>onsort(c)},c+(sort[0]===c?(sort[1]<0?" ▼":" ▲"):""))))));
 t.append(el("tbody",{},...rows.map(r=>el("tr",{},...cols.map(c=>{const v=r[c];return el("td",{class:c==="profit"||c==="roi"?cls(v):""},fmt?.[c]?fmt[c](v):v==null?"":String(v))})))));return el("div",{class:"scroll"},t)}
const cmp=([k,d])=>(a,b)=>{const x=a[k],y=b[k],nx=Core.num(x),ny=Core.num(y);if(x==null||x==="")return 1;if(y==null||y==="")return-1;return d*(nx!==null&&ny!==null?nx-ny:String(x).localeCompare(String(y)))};
function flip(arr,k){return arr[0]===k?[k,-arr[1]]:[k,-1]}
const card=(t,...k)=>el("section",{},el("h2",{},t),...k);

function overview(st){const out=[];const u=unit(),cash=active==="bankroll";
 if(!st.curve.length)return[card("No settled results in this view",el("p",{},"Load data on the Data tab or loosen the filters."))];
 const end=st.curve[st.curve.length-1].date,since=(a,b)=>view.filter(r=>r.date>new Date(Date.parse(end)-a*864e5).toISOString().slice(0,10)&&r.date<=new Date(Date.parse(end)-b*864e5).toISOString().slice(0,10));
 const l30=Core.stats(since(30,0)),p30=Core.stats(since(60,30)),l7=Core.stats(since(7,0));
 let verdict=st.profit>0?"In profit":"Losing";
 let conf=st.ci?(st.ci[0]>0?"and the result is clearly above break-even.":st.ci[1]<0?"and the result is clearly below break-even.":"but it is still within normal luck of break-even."):"with too few days to judge.";
 out.push(card("How are we going?",el("p",{class:"verdict "+cls(st.profit)},`${verdict} ${cash?fd(st.profit):fu(st.profit)} over ${Math.round(st.span)} days, ${conf}`),
  el("div",{class:"grid"},stat("Last 7 days",fu(l7.profit),cls(l7.profit),"to "+end),stat("Last 30 days",fu(l30.profit),cls(l30.profit),"ROI "+fp(l30.roi)),stat("Previous 30 days",fu(p30.profit),cls(p30.profit),"ROI "+fp(p30.roi)),
   stat("Likely monthly range (95%)",st.ci?st.ci[0].toFixed(0)+" to "+st.ci[1].toFixed(0):"–","",""),stat("Worst drawdown",st.maxDD.toFixed(2),"down",""),stat("Longest losing-day run",String(st.losingDays),""),
   stat("Best day",fu(Math.max(...st.curve.map(c=>c.day))),"up"),stat("Worst day",fu(Math.min(...st.curve.map(c=>c.day))),"down"),
   stat("Best month",fu(Math.max(...st.months.map(m=>m.profit))),""),stat("Worst month",fu(Math.min(...st.months.map(m=>m.profit))),""))));
 out.push(card("Profit by month",svg(st.months.map(m=>m.profit),true,st.months.map(m=>m.month)),
  table(["month","profit","dollars","staked","roi","bets","wins"],st.months.map(m=>({...m,dollars:cash?m.profit:m.profit*u,roi:m.staked?m.profit/m.staked:null})).reverse(),["month",-1],()=>{},{profit:cash?fd:fu,dollars:fd,roi:fp,staked:v=>v.toFixed(1)}),
  el("p",{class:"hint"},"Monthly average = total profit ÷ days covered × 30.44. First and latest months may be part months.")));
 out.push(card("Running total",svg(st.curve.map(c=>c.cum),false)));return out}

function breakdown(){const s=S[active],d=cur();if(!d)return[];const keys=columns(d.rows).filter(k=>!["profit","stake"].includes(k));if(!keys.includes(s.group))s.group=keys[0];
 const g={};for(const r of view){const k=String(r[s.group]??"(blank)");(g[k]=g[k]||[]).push(r)}
 const rows=Object.entries(g).map(([k,v])=>{const t=Core.stats(v);return{group:k,profit:t.profit,roi:t.roi,bets:t.bets,wins:t.wins,strike:t.strike,staked:t.staked,per_month:t.perMonth,max_drawdown:t.maxDD}}).sort(cmp(s.gsort));
 const sel=el("select",{onchange:e=>{s.group=e.target.value;render()}},...keys.map(k=>el("option",{value:k,selected:k===s.group},k)));
 return[card("Group by any field",sel,el("p",{class:"hint"},`${rows.length} groups. Tap a heading to sort. Small groups swing on luck.`),
  table(["group","profit","roi","bets","wins","strike","staked","per_month","max_drawdown"],rows.slice(0,500),s.gsort,k=>{s.gsort=flip(s.gsort,k);render()},{profit:fu,roi:fp,strike:fp,per_month:fu,staked:v=>v==null?"–":v.toFixed(1),max_drawdown:v=>v.toFixed(2)}))]}

function rowsTab(){const s=S[active],d=cur();if(!d)return[];const all=columns(d.rows);if(!s.hide)s.hide=new Set(all.slice(14));const cols=all.filter(c=>!s.hide.has(c));
 const sorted=[...view].sort(cmp(s.sort)),pages=Math.max(1,Math.ceil(sorted.length/100));s.page=Math.min(s.page,pages-1);
 const chooser=el("details",{},el("summary",{},`Fields (${cols.length} of ${all.length})`),el("div",{class:"checks wide"},...all.map(c=>el("label",{},el("input",{type:"checkbox",checked:!s.hide.has(c),onchange:e=>{e.target.checked?s.hide.delete(c):s.hide.add(c);render();$("#main details").open=true}})," "+c))));
 return[card(`${sorted.length.toLocaleString()} rows`,chooser,table(cols,sorted.slice(s.page*100,s.page*100+100),s.sort,k=>{s.sort=flip(s.sort,k);render()}),
  el("div",{class:"row"},el("button",{onclick:()=>{s.page=Math.max(0,s.page-1);render()}},"Prev"),el("span",{},`Page ${s.page+1} of ${pages}`),el("button",{onclick:()=>{s.page++;render()}},"Next"),el("button",{onclick:()=>exportCSV(all,sorted)},"Export filtered CSV")))]}
function exportCSV(cols,rows){const q=v=>{let t=String(v??"");if(/^[=+@]|^-(?!\d)/.test(t))t="'"+t;return/[",\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t};
 const a=el("a",{href:URL.createObjectURL(new Blob([[cols.join(","),...rows.map(r=>cols.map(c=>q(r[c])).join(","))].join("\n")],{type:"text/csv"})),download:active+"-export.csv"});a.click()}

/* ===== model lab ===== */
let RUNNERS=null,runnersDemo=false,prepared=null;
const M={w:Core.FEATURES.map((f,i)=>i?0:1),c:{priceField:"pre_jump_win",market:"win",select:"top",staking:"flat",flat:1,kelly:.25,cap:3,minP:0,minEdge:-1,minOdds:1,maxOdds:1000},from:"",to:"",country:"",opt:null,n:1500};
M.w[0]=1.13;M.w[1]=-.12;
function labRaces(){if(!prepared){const p=Core.prepare(RUNNERS||[]);prepared=p}return prepared.races.filter(r=>(!M.from||r.date>=M.from)&&(!M.to||r.date<=M.to)&&(!M.country||r.R[0].country===M.country))}
function applyModel(){if(!RUNNERS)return;const res=Core.run(labRaces(),M.w,M.c,true);const keep=S.lab;addDataset("lab","Model lab bets (your tuning)",res.rows,runnersDemo,"Backtest of your current settings on past races. Not money actually bet.");if(keep)S.lab=keep}
function lab(){if(!RUNNERS)return[card("Model lab",el("p",{},"Load runner data (training CSV) on the Data tab."))];const races=labRaces(),res=Core.run(races,M.w,M.c,false);
 const change=()=>{applyModel();view=applyFilters();render()};
 const sliders=Core.FEATURES.map(([k,l],i)=>{const out=el("b",{},M.w[i].toFixed(2));return el("label",{class:"slider"},el("span",{},l),el("input",{type:"range",min:i?-1:0,max:i?1:2,step:.01,value:M.w[i],oninput:e=>{M.w[i]=+e.target.value;out.textContent=M.w[i].toFixed(2);liveLab()},onchange:change}),out)});
 const field=(l,k,opts)=>el("label",{},l,opts?el("select",{onchange:e=>{M.c[k]=e.target.value;change()}},...opts.map(([v,t])=>el("option",{value:v,selected:M.c[k]===v},t))):el("input",{type:"number",step:"any",value:M.c[k],onchange:e=>{M.c[k]=Number(e.target.value)||0;change()}}));
 const glob=(l,k,t)=>el("label",{},l,el("input",{type:t,value:M[k],onchange:e=>{M[k]=e.target.value;M.opt=null;change()}}));
 const countries=[...new Set(prepared.races.map(r=>r.R[0].country).filter(Boolean))];
 const rules=el("div",{class:"grid"},field("Price taken","priceField",[["pre_jump_win","Last price before jump"],["nine_am_win","9am price"],["open_win","Opening price"],["high_win","Day high (hindsight)"],["close_win","Closing (hindsight)"]]),
  field("Bet","market",[["win","Win"],["place","Place (closing price)"]]),field("Selection","select",[["top","Top rated runner"],["value","Biggest edge runner"],["all","Every runner passing rules"]]),
  field("Staking","staking",[["flat","Flat"],["tipbot","TipBot brackets 2/1/0.5/0"],["kelly","Fractional Kelly (100u bank)"]]),
  field("Flat stake (u)","flat"),field("Kelly fraction","kelly"),field("Kelly max stake (u)","cap"),field("Min win chance (0-1)","minP"),field("Min edge (-1 = any)","minEdge"),field("Min odds","minOdds"),field("Max odds","maxOdds"),
  glob("Races from","from","date"),glob("Races to","to","date"),el("label",{},"Country",el("select",{onchange:e=>{M.country=e.target.value;M.opt=null;change()}},el("option",{value:""},"All"),...countries.map(c=>el("option",{value:c,selected:M.country===c},c)))));
 /* literal ceiling / floor: perfect hindsight vs every flat bet losing */
 let ceil=0;for(const r of races){let b=0;for(const x of r.R)if(Core.num(x.position)===1)b=Math.max(b,(Core.num(x[M.c.priceField])||1)-1);ceil+=b}
 const opt=el("div",{},el("div",{class:"row"},el("label",{},"Trials",el("input",{type:"number",value:M.n,onchange:e=>M.n=Math.min(20000,Math.max(50,+e.target.value||1500))})),el("button",{class:"primary",id:"optbtn",onclick:search},"Find best and worst")),el("p",{id:"prog",class:"hint"}));
 if(M.opt){const row=(name,x)=>el("div",{class:"result"},el("h3",{},name),el("p",{},el("b",{class:cls(x.tr.profit)},`Tuned on older races: ${fu(x.tr.profit)} (ROI ${fp(x.tr.roi)}, ${x.tr.bets} bets)`)),el("p",{},el("b",{class:cls(x.te.profit)},`Same settings on newer, unseen races: ${fu(x.te.profit)} (ROI ${fp(x.te.roi)}, ${x.te.bets} bets)`)),el("button",{onclick:()=>{M.w=[...x.w];M.c={...x.c};change()}},"Load into sliders"));
  opt.append(row("Best return found",M.opt.best),row("Worst return found",M.opt.worst),el("p",{class:"hint"},`${M.opt.n} random settings, ${M.opt.train} races to tune and ${M.opt.test} held back. Judge a setting by the unseen figure: the tuned one is flattered by luck.`))}
 return[card("Your model right now",el("div",{class:"grid",id:"labnow"},...labStats(res,races)),el("p",{class:"hint"},`${prepared.skipped} races skipped (no result or incomplete prices). Late-scratching deductions are not applied.`)),
  card("Factor weights",...sliders,el("button",{onclick:()=>{M.w=Core.FEATURES.map((f,i)=>i?0:1);change()}},"Reset to market only")),card("Bet rules",rules),
  card("Best and worst",el("div",{class:"grid"},stat("Perfect hindsight ceiling",fu(ceil),"up","1u on every winner"),stat("Total wipe-out floor",fu(-races.length),"down","1u per race, none win")),opt)]}
function labStats(r,races){return[stat("Units",fu(r.profit),cls(r.profit),fd(r.profit*unit())),stat("ROI",fp(r.roi),cls(r.roi)),stat("Bets",String(r.bets),"",races.length+" races"),stat("Strike",fp(r.bets?r.wins/r.bets:null))]}
let raf;function liveLab(){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const races=labRaces(),r=Core.run(races,M.w,M.c,true);$("#labnow").replaceChildren(...labStats(r,races));if(active==="lab")header(Core.stats(r.rows.map(Core.norm)))})}
function search(){const races=labRaces();if(races.length<50){$("#prog").textContent="Need at least 50 settled races.";return}$("#optbtn").disabled=true;
 const cut=Math.floor(races.length*.7),tr=races.slice(0,cut),te=races.slice(cut),rnd=Core.rng(7),min=Math.max(20,Math.floor(cut*.05));let i=0,best=null,worst=null;const base={...M.c},w0=[...M.w];
 const step=()=>{const end=performance.now()+40;while(i<M.n&&performance.now()<end){const t=i===0?{w:w0,c:base}:Core.randomTrial(base,rnd);i++;const r=Core.run(tr,t.w,t.c);if(r.bets<min)continue;const x={w:t.w,c:t.c,tr:r};if(!best||r.profit>best.tr.profit)best=x;if(!worst||r.profit<worst.tr.profit)worst=x}
  const p=$("#prog");if(p)p.textContent=`Tried ${i} of ${M.n}…`;if(i<M.n)return setTimeout(step);
  if(!best){if(p)p.textContent="No setting placed enough bets. Loosen the rules.";const b=$("#optbtn");if(b)b.disabled=false;return}
  best.te=Core.run(te,best.w,best.c);worst.te=Core.run(te,worst.w,worst.c);M.opt={best,worst,n:M.n,train:tr.length,test:te.length};render()};step()}

function refresh(){view=applyFilters();render()}
function render(){header(Core.stats(view));document.querySelectorAll("nav button").forEach(b=>b.className=b.dataset.t===tab?"on":"");
 const f=tab==="overview"?()=>overview(Core.stats(view)):tab==="break"?breakdown:tab==="rows"?rowsTab:tab==="lab"?lab:dataTab;$("#main").replaceChildren(...f());$("#aside").hidden=tab==="lab"||tab==="data"}

function bank(rows) {
  bankFromRows(rows);
}
function bankFromRows(rows) {
  addDataset(
    "bankroll",
    "Bookie statements ($)",
    Imp.mapBankrollRows(rows),
    false,
    "Real dollars, monthly, complete statements only. All sports, not just horses. Daily figures and ranges are not meaningful."
  );
  use("bankroll");
}
function setRunners(rows, demo) {
  RUNNERS = rows;
  runnersDemo = demo;
  prepared = null;
  M.opt = null;
  addDataset(
    "runners",
    "Horse runners (every starter)",
    rows.map((r) => ({ ...r, date: r.race_day })),
    demo,
    "One row per horse per race. No profit until bet rules are applied: use Model lab."
  );
  applyModel();
}
async function importFile(file) {
  const t = await file.text();
  const rows = Imp.rowsFromFile(file.name, t, Core.parseCSV);
  const route = Imp.routeImport(rows);
  if (route.kind === "runners") {
    setRunners(route.rows, false);
    use("lab");
  } else if (route.kind === "bankroll") bankFromRows(route.rows);
  else {
    const id = "file" + Object.keys(DS).length;
    addDataset(id, file.name, route.rows, false, "Imported file.");
    use(id);
  }
  updateAuthUi();
}
function dataTab() {
  const log = el("div", { id: "log" });
  const say = (m, bad) => document.querySelector("#log")?.append(el("p", { class: bad ? "down" : "up" }, m));
  const live = isSignedIn()
    ? card(
        "Load live data",
        el("p", {}, "Signed in. Pick a feed to fetch from TipBot."), 
        el(
          "div",
          { class: "row" },
          ...Object.entries(LOADERS).map(([n, f]) =>
            el(
              "button",
              {
                class: "primary",
                onclick: async (e) => {
                  e.target.disabled = true;
                  try {
                    await f();
                    tab = "overview";
                    render();
                  } catch (x) {
                    say(n + ": " + x.message, true);
                    e.target.disabled = false;
                  }
                },
              },
              n
            )
          )
        ),
        log
      )
    : card(
        "Live data",
        el("p", {}, "Sign in with Discord to load owner feeds from TipBot."), 
        el("p", { class: "hint" }, "Demo data and file import work without signing in.")
      );
  const endpoints = Config.ENDPOINTS;
  return [
    live,
    card(
      "Demo or import",
      el("div", { class: "row" },
        el("button", { class: "btn", onclick: () => tryDemo() }, "Try demo data"),
        el("input", {
          type: "file",
          accept: ".csv,.json",
          onchange: async (e) => {
            try {
              await importFile(e.target.files[0]);
              tab = "overview";
              render();
            } catch (x) {
              say(x.message, true);
            }
          },
        })
      ),
      el(
        "p",
        { class: "hint" },
        "CSV or JSON: horse training export, bookie statements CSV, or any bet list with date and profit_units. Files stay in your browser."
      )
    ),
    card(
      "Where each number comes from",
      table(
        ["name", "path", "status"],
        [
          ["Racing tips", endpoints.trends, "exists (owner)"],
          ["Horse runners", endpoints.training, "exists (owner)"],
          ["Model daily stats", endpoints.modelStats, "exists, needs CORS"],
          ["All bets", endpoints.allBets + "?from=…", "TO BUILD"],
          ["Model picks", endpoints.modelPicks, "TO BUILD"],
          ["Bookie statements", "(CSV import)", "CSV import only"],
        ].map(([name, path, status]) => ({ name, path, status })),
        ["", 1],
        () => {}
      )
    ),
  ];
}
function wireChrome() {
  const src = $("#source");
  if (src) src.onchange = (e) => use(e.target.value);
  const unitEl = $("#unit");
  if (unitEl) {
    unitEl.value = store.get("lab_unit") || 10;
    unitEl.oninput = (e) => {
      store.set("lab_unit", e.target.value);
      render();
    };
  }
  document.querySelectorAll("nav button").forEach((b) => {
    b.onclick = () => {
      tab = b.dataset.t;
      if (tab === "lab" && RUNNERS) {
        active = "lab";
        $("#source").value = "lab";
        buildFilters();
      }
      view = applyFilters();
      render();
    };
  });
  const so = document.getElementById("btn-signout");
  if (so) so.onclick = () => { Auth.clearToken(storage); updateAuthUi(); render(); };
  const tryBtn = document.getElementById("btn-try-demo");
  if (tryBtn) tryBtn.onclick = () => tryDemo();
  const imp = document.getElementById("gate-import");
  if (imp) imp.onchange = async (e) => { try { await importFile(e.target.files[0]); tab = "data"; updateAuthUi(); render(); } catch (x) { alert(x.message); } };
}
function boot() {
  const loaderApi = window.NDLabLoaders.create({
    Core, Api, Auth, Config, storage, addDataset, use, setRunners, bankFromRows,
  });
  LOADERS = loaderApi.LOADERS;
  wireChrome();
  if (matchMedia("(max-width:760px)").matches) {
    const det = document.querySelector("#aside details");
    if (det) det.open = false;
  }
  finishSignIn().then(() => {
    if (Demo.isDemoHost() && Demo.isDemoQuery()) tryDemo();
    else if (isSignedIn() && LOADERS) LOADERS["Racing tips (actual)"]().catch(() => {});
    updateAuthUi();
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
})();
