// GENERATED from index.html by .github/scripts/build-mcp-lib.js. Do not edit by hand: change the app, then run
//   node .github/scripts/build-mcp-lib.js
// The app's own pure functions, so the connector's numbers match the app exactly.
/* eslint-disable */
const num=(v,d=0)=>{const n=Number(v);return Number.isFinite(n)?n:d};
const tcKey=n=>String(n||'').trim().toLowerCase();
const tcOfficeCode=c=>/^\s*0*01\b|^\s*office/i.test(String(c||''));
const TC_ANCHOR='2026-09-30',TC_OFF=[0,1,2,3,5,6,7,8,9,10,12,13];
const isoAddD=(iso,d)=>{const t=new Date(iso+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+d);return t.toISOString().slice(0,10)};
function tcPeriodOf(iso){const a=Date.parse(TC_ANCHOR+'T12:00:00Z'),t=Date.parse(iso+'T12:00:00Z');return isoAddD(TC_ANCHOR,Math.floor((t-a)/864e5/14)*14)}
const tcJobNo=n=>(String(n||'').match(/^\s*(\d{3,})/)||[])[1]||'';
const tcJobShort=n=>String(n||'').replace(/^\s*\d{3,}\s*[-–]?\s*/,'').trim();
const tcHrs=l=>{const n=parseFloat(l&&l.hrs);return l&&l.kind!=='off'&&isFinite(n)&&n>0?n:0};
const tcLineNo=l=>(String((l&&l.job)||'').match(/^\s*0*(\d+)/)||[])[1]||'';
function tcIsJob(l,no,nm){if(!l||l.kind==='vac'||l.kind==='off')return false;const n=tcLineNo(l);if(no)return n===String(no).replace(/^0+(?=\d)/,'');return !n&&!!nm&&tcKey(l.name)===tcKey(nm)}
function tcLabCode(code,sup){const s=String(code||'').trim().toLowerCase();if(!s||/^0*01\b|^office/.test(s))return '';const d=(s.match(/^(\d{3})/)||[])[1]||'';
  if(d==='142'||(!d&&/clean|sup/.test(s))){const c=/clean|cln|^142\s*-?\s*c/.test(s),p=/sup|^142\s*-?\s*s/.test(s);return c&&!p?'142c':p&&!c?'142s':sup?'142s':'142c'}
  if(d==='162')return '161';if(['112','122','124','132','161','172'].includes(d))return d;
  if(!d){const w=[[/fram/,'112'],[/hang|board/,'122'],[/finish|tap/,'132'],[/insul|batt|caulk/,'161'],[/travel/,'124']].find(x=>x[0].test(s));if(w)return w[1]}
  return '172'}
const BID_ST=[['open','Open'],['submitted','Submitted'],['won','Won'],['lost','Lost'],['nobid','No bid'],['rebid','Re-bid']];
const dayDiff=(a,b)=>{const p=s=>{const [y,m,d]=String(s).split('-').map(Number);return Date.UTC(y,m-1,d)};return Math.round((p(b)-p(a))/864e5)};
const BID_NOWORD_DAYS=90;
function bidNoWord(s,bd,td,days){
  if(s!=='open'&&s!=='submitted')return s;
  if(!bd||!/^\d{4}-\d\d-\d\d/.test(String(bd))||!td)return s;
  return dayDiff(String(bd).slice(0,10),td)>days?'noword':s;
}
const bidStat=(j,td)=>bidNoWord(j.bid_status&&BID_ST.some(s=>s[0]===j.bid_status)?j.bid_status:j.stage==='job'?'won':(j.bid_date&&j.bid_date<td?'submitted':'open'),j.bid_date,td,BID_NOWORD_DAYS);
const bidPlainNotes=notes=>(Array.isArray(notes)?notes:[]).filter(n=>n&&n.kind!=='review'&&n.kind!=='claude'&&n.kind!=='credit'&&n.kind!=='link'&&n.kind!=='deleted');
const CLAUDE_ST=[['waiting','Waiting on Claude'],['split','Plans split'],['takeoff','Takeoff done'],['sheet','Bid sheet ready'],['review','Ready for your review'],['cancelled','Cancelled']];
const claudeLabel=k=>(CLAUDE_ST.find(x=>x[0]===k)||[])[1]||'';
function bidClaude(notes){let c=null,rq=null,n=0;(Array.isArray(notes)?notes:[]).forEach(x=>{if(x&&x.kind==='claude'&&claudeLabel(x.state)){c=x;if(x.req){rq=x;n++}}});
  return c?{state:c.state,label:claudeLabel(c.state),on:c.state!=='cancelled',by:c.by||'',at:c.at||'',ts:c.ts||'',note:c.req?'':(c.text||''),ask:rq?rq.text||'':'',askBy:rq?rq.by||'':'',askTs:rq?rq.ts||rq.at||'':'',n,step:CLAUDE_ST.findIndex(x=>x[0]===c.state)}:null}
const bidGcs=j=>Array.isArray(j.bid_gcs)&&j.bid_gcs.length?j.bid_gcs:String(j.gc_name||'').split(/\s*[,;]\s*/).filter(Boolean).map((n,i,a)=>({name:n,email:a.length===1?String(j.gc_email||''):''}));
const bidDay=j=>String(j.bid_date||((j.bid_status==='won'||j.stage==='job')&&j.result_date)||j.created_at||'');
function bidDeletedInfo(notes){let r=null;(Array.isArray(notes)?notes:[]).forEach(n=>{if(n&&n.kind==='deleted')r=n});return r&&!r.restored?{by:r.by||'',at:r.at||'',ts:r.ts||''}:null}
const bidDeleted=j=>!!(j&&j.stage==='bid'&&bidDeletedInfo(j.bid_notes));
function creditLines(notes){let r=null;(Array.isArray(notes)?notes:[]).forEach(n=>{if(n&&n.kind==='credit'&&Array.isArray(n.lines))r=n});if(!r)return null;
  const l=r.lines.filter(x=>x&&String(x.estimator||'').trim()&&Number.isFinite(Number(x.amount))&&Number(x.amount)>=0).map(x=>({estimator:String(x.estimator).trim(),amount:Number(x.amount)}));return l.length?l:null}
function creditWho(e,office){const t=String(e==null?'':e).trim(),o=office||[];let p=o.find(x=>x.id===t);
  if(!p&&t){const f=t.split(/\s+/)[0].toLowerCase(),fn=x=>String(x.name||'').trim().split(/\s+/)[0].toLowerCase();p=o.find(x=>String(x.name||'').trim().toLowerCase()===t.toLowerCase())||o.find(x=>fn(x)===f)||(f.length>=3?o.find(x=>fn(x).length>=3&&(fn(x).startsWith(f)||f.startsWith(fn(x)))):null)}
  return p?{id:p.id,name:p.name}:{id:'',name:t}}
const awardAmt=j=>{const a=j.bid_amount==null||j.bid_amount===''?NaN:Number(j.bid_amount);return a>0?a:null};
function awardedRows0(all,td,office,local){all=all.filter(j=>!bidDeleted(j));const sup=new Set(all.filter(j=>j.revision_of).map(j=>j.revision_of));
  return all.filter(j=>!sup.has(j.id)&&bidStat(j,td)==='won').map(j=>{const amt=awardAmt(j),ex=creditLines((Array.isArray(j.bid_notes)?j.bid_notes:[]).concat(local?local(j.id):[]));
    const lines=ex?ex.map(l=>Object.assign(creditWho(l.estimator,office),{amount:l.amount})):[Object.assign(creditWho(j.pm,office),{amount:amt})];if(!lines[0].name)lines[0].name='No estimator';
    const sum=lines.reduce((a,l)=>a+(l.amount||0),0),when=String(j.result_date||j.bid_date||j.created_at||'').slice(0,10);
    return {j,id:j.id,name:j.name||'Untitled job',gc:bidGcs(j).map(g=>g.name).join(', ')||j.gc_name||'',amt,date:j.result_date||'',when,year:+when.slice(0,4)||0,lines,explicit:!!ex,sum,diff:ex&&amt!=null?Math.round((amt-sum)*100)/100:0}})
  .sort((a,b)=>String(b.when).localeCompare(String(a.when))||a.name.localeCompare(b.name))}
function bidLink(notes){let r=null;(Array.isArray(notes)?notes:[]).forEach(n=>{if(n&&n.kind==='link'&&n.job)r=n});return r?{job:String(r.job),by:r.by||'',at:r.at||'',ts:r.ts||''}:null}
const dupJobNo=j=>{if(!j||j.stage!=='job')return '';const m=/^\s*(\d{3})\s*[-–—:.]\s*\S/.exec(j.name||'');return m?m[1]:''};
const DUP_FILL=new Set(['the','and','of','at','for','an','in','llc','inc','co','core','shell','cs']);
const DUP_DIST=/\d|^[a-z]$|^(phase|ph|bldg|building|tower|wing|north|south|east|west|lot|unit|floor|level)$/;
function dupToks(n){const s=String(n||'').toLowerCase().replace(/^\s*\d{3}\s*[-–—:.]\s*/,'').replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
  return [...new Set(s.split(' ').filter(t=>t&&!DUP_FILL.has(t)).map(t=>t.length>3&&/s$/.test(t)&&!/ss$/.test(t)?t.slice(0,-1):t))]}
const dupGcSame=(a,b)=>a.some(x=>b.some(y=>x===y||(Math.min(x.length,y.length)>=4&&(x.startsWith(y)||y.startsWith(x)))));
const dupAmtSame=(a,b)=>a!=null&&b!=null&&Math.abs(a-b)<=Math.max(1,.005*Math.max(a,b));
function dupPair(a,b){const A=a.toks,B=b.toks;if(!A.length||!B.length)return {cls:'',jac:0};
  const sa=new Set(A),sb2=new Set(B),I=A.filter(t=>sb2.has(t)).length,jac=I/(A.length+B.length-I),mn=Math.min(A.length,B.length),con=I/mn;
  if(A.filter(t=>!sb2.has(t)).concat(B.filter(t=>!sa.has(t))).some(t=>DUP_DIST.test(t)))return {cls:'',jac};
  const co=dupGcSame(a.gcs,b.gcs)||dupAmtSame(a.amt,b.amt),sn=jac>=.75,wn=jac>=.5||(con===1&&mn>=2);
  return {cls:sn&&co&&mn>=2?'strong':sn||(wn&&co)?'weak':'',jac}}
function awardedAll(all,td,office,local){const base=awardedRows0(all,td,office,local),byId={};base.forEach(r=>byId[r.id]=r);
  const ex=[],gone=new Set(),exOf=(r,reason,under)=>{gone.add(r.id);ex.push({row:r,reason,under})};
  base.forEach(r=>{r.num=dupJobNo(r.j);r.toks=dupToks(r.name);r.gcKeys=bidGcs(r.j).map(g=>gcKey(g.name)).filter(Boolean);r.possible=[];r.absorbed=[];r.link=bidLink((Array.isArray(r.j.bid_notes)?r.j.bid_notes:[]).concat(local?local(r.id):[]))});
  base.forEach(r=>{if(!r.link)return;let t=byId[r.link.job],n=0;while(t&&t.link&&byId[t.link.job]&&n++<5)t=byId[t.link.job];if(t&&t.id!==r.id&&!(t.link&&t.link.job===r.id)){exOf(r,'link',t);t.absorbed.push(r)}});
  const live=()=>base.filter(r=>!gone.has(r.id)),pair=(a,b)=>dupPair({toks:a.toks,gcs:a.gcKeys,amt:a.amt},{toks:b.toks,gcs:b.gcKeys,amt:b.amt});
  const nums=live().filter(r=>r.num);
  live().filter(r=>!r.num).forEach(r=>{let best=null;nums.forEach(n=>{const p=pair(r,n);if(p.cls==='strong'&&(!best||p.jac>best.p.jac))best={n,p}});if(best){exOf(r,'auto',best.n);best.n.absorbed.push(r)}});
  const rest=live().filter(r=>!r.num),par={};const find=x=>par[x]===x?x:(par[x]=find(par[x]));rest.forEach(r=>par[r.id]=r.id);
  for(let i=0;i<rest.length;i++)for(let k=i+1;k<rest.length;k++)if(pair(rest[i],rest[k]).cls==='strong')par[find(rest[i].id)]=find(rest[k].id);
  const cl={};rest.forEach(r=>{(cl[find(r.id)]=cl[find(r.id)]||[]).push(r)});
  const score=r=>(r.amt!=null?4:0)+(r.date?1:0)+(r.gc?1:0);
  Object.keys(cl).forEach(k=>{const g=cl[k];if(g.length<2)return;g.sort((a,b)=>score(b)-score(a)||String(b.when).localeCompare(String(a.when))||String(a.id).localeCompare(String(b.id)));g.slice(1).forEach(r=>{exOf(r,'merged',g[0]);g[0].absorbed.push(r)});g[0].merged=true});
  const L=live(),wp={};L.forEach(r=>wp[r.id]=r.id);const wf=x=>wp[x]===x?x:(wp[x]=wf(wp[x]));
  for(let i=0;i<L.length;i++)for(let k=i+1;k<L.length;k++){const a=L[i],b=L[k];if(a.num&&b.num)continue;if(pair(a,b).cls){a.possible.push(b.id);b.possible.push(a.id);wp[wf(a.id)]=wf(b.id)}}
  const gm={};L.forEach(r=>{r.dup=!!(r.possible.length||r.merged);if(r.dup)(gm[wf(r.id)]=gm[wf(r.id)]||[]).push(r)});const groups=Object.keys(gm).map(k=>gm[k]);
  return {rows:L,excluded:ex,groups,possible:groups.length}}
const awKey=n=>String(n||'').toLowerCase();
function awardedView(rows,year,est){const inP=r=>!year||r.year===year,rs=rows.filter(inP),T={n:rs.length,total:0,missing:0,list:[],est:[]};
  rs.forEach(r=>{if(r.amt==null)T.missing++;else T.total+=r.amt});
  const seen={};rows.forEach(r=>r.lines.forEach(l=>{const k=awKey(l.name);if(!seen[k])seen[k]={name:l.name,key:k,n:0,amt:0,miss:0}}));
  rs.forEach(r=>{const done={};r.lines.forEach(l=>{const k=awKey(l.name),E=seen[k];if(r.amt!=null)E.amt+=l.amount||0;if(!done[k]){done[k]=1;E.n++;if(r.amt==null)E.miss++}})});
  T.est=Object.keys(seen).map(k=>seen[k]).filter(e=>e.n>0).sort((a,b)=>b.amt-a.amt||b.n-a.n||a.name.localeCompare(b.name));
  const ek=awKey(est);T.list=ek?rs.filter(r=>r.lines.some(l=>awKey(l.name)===ek)):rs;return T}
const gcKey=n=>trkKey(String(n||'').replace(/\b(construction|constructors|contractors?|general|builders|company|co|inc|llc|corp|corporation|group)\b\.?/gi,' '))||trkKey(n);
const trkKey=n=>String(n||'').toLowerCase().replace(/^\s*\d{2,4}\s*[-–—]\s*/,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'');
const rfiNo=n=>'RFI '+String(Math.max(0,Math.round(num(n)))).padStart(3,'0');
const rfiClean=L=>(Array.isArray(L)?L:[]).filter(r=>r&&typeof r==='object'&&!Array.isArray(r)&&r.id&&num(r.n)>0);
const rfiNext=list=>rfiClean(list).reduce((m,r)=>Math.max(m,Math.round(num(r.n))),0)+1;
const rfiIsOpen=r=>!!r&&r.status!=='answered'&&r.status!=='closed';
function rfiMerge(list,rec,now){const L=rfiClean(list).map(r=>Object.assign({},r)),i=L.findIndex(r=>r.id===rec.id);
  if(i>=0){const o=L[i],r=Object.assign({},o,rec,{n:o.n,id:o.id,at:o.at||rec.at||now,by:o.by||rec.by,by_id:o.by_id||rec.by_id,upd_at:now});L[i]=r;return {list:L,rec:r}}
  const r=Object.assign({status:'draft'},rec,{n:rfiNext(L),at:rec.at||now,upd_at:now});L.push(r);return {list:L,rec:r}}
const MAT_UNITS={sheet:'sheet',sheets:'sheet',sht:'sheet',shts:'sheet',sh:'sheet',ea:'ea',each:'ea',pc:'ea',pcs:'ea',piece:'ea',pieces:'ea',stick:'ea',sticks:'ea',length:'ea',lengths:'ea',lgth:'ea',lgths:'ea',box:'box',boxes:'box',bx:'box',bxs:'box',bundle:'bundle',bundles:'bundle',bdl:'bundle',bdls:'bundle',bucket:'bucket',buckets:'bucket',bkt:'bucket',bkts:'bucket',pail:'bucket',pails:'bucket',roll:'roll',rolls:'roll',rl:'roll',rls:'roll',bag:'bag',bags:'bag',carton:'carton',cartons:'carton',ctn:'carton',ctns:'carton',case:'carton',cases:'carton',cs:'carton',lf:'lf',sf:'sf',tube:'tube',tubes:'tube',gal:'gal',gals:'gal',pallet:'pallet',pallets:'pallet',plt:'pallet'};
const MAT_SYN={stud:'stud',studs:'stud',trk:'track',trak:'track',scr:'screw',brd:'board',bd:'board',sheetrock:'board',gyp:'board',gypsum:'board',drywall:'board',gwb:'board',wallboard:'board',mud:'compound',jc:'compound',insul:'insulation',batts:'batt',sheet:'',sheets:'',sht:'',shts:'',pcs:'',pc:'',ea:'',lbs:'lb'};
const MAT_STOP=['of','the','and','w','with','for','x','a','per','to','in','inch','inches','ga'];
const matUnit=u=>{const k=String(u||'').toLowerCase().replace(/[.\s]/g,'');return MAT_UNITS[k]||k};
const matQ=v=>String(Math.round(num(v)*100)/100);
const matPO=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^po/,'');
const matPOEq=(a,b)=>!!a&&!!b&&(a===b||(Math.min(a.length,b.length)>=3&&(a.endsWith(b)||b.endsWith(a))));
const MAT_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const matDay=d=>{const [y,m,dd]=String(d||'').split('-').map(Number);return y&&m?MAT_MON[m-1]+' '+dd:String(d||'')};
const matDays=(a,b)=>{const p=s=>{const [y,m,d]=String(s).split('-').map(Number);return Date.UTC(y,m-1,d)};return Math.round((p(b)-p(a))/864e5)};
function matTok(s){
  s=String(s||'').toLowerCase().replace(/½/g,' 1/2').replace(/¼/g,' 1/4').replace(/¾/g,' 3/4').replace(/⅝/g,' 5/8').replace(/⅜/g,' 3/8').replace(/[“”″"]|''/g,' ').replace(/(\d)\s*(?:in|inch|inches)\b/g,'$1 ')
    .replace(/(\d)\s*(?:'|’|′|ft\b|feet\b|foot\b)/g,'$1ft ').replace(/(\d+)\s*-\s*(\d+\/\d+)/g,'$1-$2').replace(/(\d+)\s+(\d+\/\d+)/g,'$1-$2')
    .replace(/(\d+)\s*(?:ga|gauge|gage)\b/g,'$1ga ').replace(/\btype\s*-?\s*x\b/g,' typex ').replace(/\btype\s*-?\s*c\b/g,' typec ').replace(/#\s*(\d+)/g,' no$1 ');
  const out=s.split(/[^a-z0-9\/\-.]+/).map(t=>t.replace(/^[-.\/]+|[-.\/]+$/g,'')).filter(Boolean)
    .map(t=>MAT_SYN[t]!=null?MAT_SYN[t]:(t.length>3&&/[a-z]s$/.test(t)&&!/ss$/.test(t)?t.slice(0,-1):t)).filter(t=>t&&!MAT_STOP.includes(t));
  return [...new Set(out)]}
const matCat=t=>!/\d/.test(t)?'':/^\d+(\.\d+)?ga$/.test(t)?'ga':/ft$/.test(t)?'ft':/^no\d+$/.test(t)?'no':/^[\d\-\/.]+$/.test(t)?'size':'dim';
function matScore(d,l){if(!d.length||!l.length)return 0;const cats={};
  const add=(t,w)=>{const c=matCat(t);if(c)(cats[c]=cats[c]||[[],[]])[w].push(t)};d.forEach(t=>add(t,0));l.forEach(t=>add(t,1));
  for(const c in cats){const [a,b]=cats[c];if(a.length&&b.length&&!a.some(t=>b.includes(t)))return 0}
  const L=new Set(l);const common=d.filter(t=>L.has(t)).length;return common?(common/d.length+common/l.length)/2:0}
function matParseText(s){s=String(s||'').trim();let m=s.match(/^(\d[\d,]*(?:\.\d+)?)\s+(?:([a-z.]+)\s+)?(?:of\s+)?(.+)$/i);
  if(m){const u=m[2]&&MAT_UNITS[m[2].toLowerCase().replace(/\./g,'')]?m[2]:'';return {item:(m[2]&&!u?m[2]+' ':'')+m[3],qty:num(m[1].replace(/,/g,'')),unit:u}}
  m=s.match(/^(.+?)[\s\-–:(]+(\d[\d,]*(?:\.\d+)?)\s*([a-z.]+)\)?$/i);
  if(m&&MAT_UNITS[m[3].toLowerCase().replace(/\./g,'')])return {item:m[1].trim(),qty:num(m[2].replace(/,/g,'')),unit:m[3]};
  return {item:s,qty:0,unit:''}}
function matCalc(M,logs,day){
  const lines=((M&&M.lines)||[]).filter(l=>l&&l.item).map(l=>Object.assign({},l,{tok:matTok(l.item),got:0,ret:0,last:'',short:null,unitDiff:''}));
  const rows=[];(logs||[]).forEach(lg=>{const ms=Array.isArray(lg.materials)&&lg.materials.length?lg.materials:(lg.deliveries?[{text:lg.deliveries}]:[]);
    ms.forEach(x=>{if(!x||!(x.text||x.qty))return;const p=num(x.qty)>0||x.line?{item:String(x.text||''),qty:num(x.qty),unit:String(x.unit||'')}:matParseText(x.text);rows.push(Object.assign({},x,p,{date:String(lg.date||''),by:lg.name||''}))})});
  rows.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  const extra=[];
  rows.forEach(r=>{let ln=r.line?lines.find(l=>l.id===r.line):null;
    if(!ln){const tk=matTok(r.item);let c=lines.map(l=>({l,s:matScore(tk,l.tok)})).filter(x=>x.s>=0.5);
      const po=matPO(r.po);if(po){const c2=c.filter(x=>matPOEq(matPO(x.l.po),po));if(c2.length)c=c2}
      if(c.length){const best=Math.max(...c.map(x=>x.s));c=c.filter(x=>best-x.s<1e-6).sort((a,b)=>(num(b.l.qty)-b.l.got)-(num(a.l.qty)-a.l.got));ln=c[0].l}}
    if(!ln){extra.push(r);return}
    if(r.ret){ln.ret+=num(r.qty);return}
    ln.got+=num(r.qty);if(num(r.qty)>0)ln.last=r.date;
    if(r.unit&&ln.unit&&matUnit(r.unit)!==matUnit(ln.unit))ln.unitDiff=r.unit;
    if(r.short&&(!ln.short_ok||r.date>ln.short_ok))ln.short={date:r.date,note:r.note||'',by:r.by}});
  const flags=[];
  lines.forEach(l=>{if(l.pre){const pq=num(l.qty);if(l.got<pq)l.got=pq;if(!l.last||(l.pre.date&&l.pre.date>l.last))l.last=String(l.pre.date||'');l.short=null}});
  /* sent back (not needed): comes off both what was received and what the job needs, so the line can still be Complete; ordered keeps the PO's qty */
  lines.forEach(l=>{l.ordered=num(l.qty);const r=Math.round(num(l.ret)*100)/100;l.ret=r;if(r>0){l.qty=Math.max(0,Math.round((num(l.qty)-r)*100)/100);l.got=Math.max(0,l.got-r)}});
  lines.forEach(l=>{const q=num(l.qty),g=Math.round(l.got*100)/100;l.got=g;
    l.st=!g?(l.ret>0&&!q?'complete':'none'):!q?'got':g<q-1e-9?'partial':g>q+1e-9?'over':'complete';l.pct=q?Math.min(100,Math.round(g/q*100)):(g||l.ret>0?100:0);
    const done=l.st==='complete'||l.st==='over';if(done)l.short=null;
    l.late=!!(l.exp&&day&&l.exp<day&&!g);l.early=!!(!l.pre&&l.exp&&done&&l.last&&l.last<l.exp);const u=l.unit?' '+l.unit:'';
    if(l.short)flags.push({lvl:'short',id:l.id,t:l.item+(q?' short '+matQ(q-g)+u:' short')+' ('+(l.short.note||'backordered')+')'});
    if(l.late)flags.push({lvl:'late',id:l.id,t:l.item+': nothing delivered, expected '+matDay(l.exp)});
    if(l.st==='over')flags.push({lvl:'over',id:l.id,t:l.item+': '+matQ(g)+' delivered, '+matQ(q)+' ordered'});
    if(l.unitDiff)flags.push({lvl:'unit',id:l.id,t:l.item+': logged in '+l.unitDiff+', ordered in '+l.unit+'. Check the count.'});
    if(l.early)flags.push({lvl:'early',id:l.id,t:l.item+': all here '+matDay(l.last)+', ahead of '+matDay(l.exp)})});
  extra.forEach(r=>{if(r.short&&(!day||matDays(r.date,day)<=14))flags.unshift({lvl:'short',id:'',t:(r.item||'Material')+' short ('+(r.note||'backordered')+')'})});
  const rank={short:0,late:1,unit:2,over:3,early:4};flags.sort((a,b)=>rank[a.lvl]-rank[b.lvl]);
  return {lines,extra,flags}}
const matClean=m=>Object.assign({lines:Array.isArray(m&&m.lines)?m.lines.filter(l=>l&&l.item):[],updated_at:(m&&m.updated_at)||null,by:(m&&m.by)||null},m&&m.pos&&typeof m.pos==='object'&&!Array.isArray(m.pos)?{pos:m.pos}:{});
const matPoKey=po=>matPO(po)||'nopo';
const poKey=l=>(l.po||'')+'|'+(l.sup||'');
const poLeft=l=>Math.max(0,Math.round((num(l.qty)-num(l.got))*100)/100);
const poLineDone=l=>l.st==='complete'||l.st==='over'||!!l.pre||(!!l.short_ok&&!l.short);
function poGroups(lines){const G=new Map();(lines||[]).forEach(l=>{const k=poKey(l);if(!G.has(k))G.set(k,[]);G.get(k).push(l)});
  return [...G.entries()].map(([key,ls])=>{const done=ls.filter(poLineDone).length,any=ls.some(l=>num(l.got)>0);const ex=ls.map(l=>l.exp).filter(Boolean).sort();
    return {key,po:ls[0].po||'',sup:ls[0].sup||'',exp:ex[0]||'',lines:ls,done,total:ls.length,st:done===ls.length?'complete':any?'partial':'ordered',flag:ls.some(l=>l.short||l.late)}})}
const poSideRow=r=>!!r&&(!!r.ticket||!!r.emailed)&&!num(r.qty)&&!r.line;
function poTickets(po,M,logs){const k=matPO(po),pk=matPoKey(po),P=(M&&M.pos&&M.pos[pk])||{};
  const ids=new Set(((M&&M.lines)||[]).filter(l=>l&&matPO(l.po)===k).map(l=>String(l.id)));
  const out=new Map(),dl=[];const add=(p,o)=>{if(!p)return;const c=out.get(p)||{path:p};Object.keys(o).forEach(x=>{if(o[x]!=null&&o[x]!==''&&c[x]==null)c[x]=o[x]});out.set(p,c)};
  (Array.isArray(P.tickets)?P.tickets:[]).forEach(t=>{if(t&&t.path)add(String(t.path),{at:t.at,name:t.name,by:t.by,status:t.status,checked_at:t.checked_at,checked_by:t.checked_by,src:t.src||'office'})});
  (logs||[]).forEach(lg=>(Array.isArray(lg.materials)?lg.materials:[]).forEach(r=>{if(!r)return;
    if(r.line&&ids.has(String(r.line))){dl.push(String(r.at||lg.date||''));if(r.photo)add(String(r.photo),{at:r.at,date:lg.date,name:lg.name,src:'delivery'})}
    else if(r.ticket&&r.photo&&!r.line&&matPO(r.po)===k)add(String(r.photo),{at:r.at,date:lg.date,name:lg.name,src:'report'})}));
  return [...out.values()].map(t=>{const at=String(t.at||t.date||'');const later=!!at&&dl.some(x=>x&&x>=at);
    return Object.assign({},t,{status:t.status==='checked'||t.src==='delivery'||later?'checked':'needs check'})}).sort((a,b)=>String(a.at||a.date||'').localeCompare(String(b.at||b.date||'')))}
const poOpenLines=g=>((g&&g.lines)||[]).filter(l=>!poLineDone(l)&&(poLeft(l)>0||!!l.short));
const TK_SECS=['INTERIOR','EXTERIOR','CEILINGS','HMDFS','ALTERNATES'];
function tkArcGeo(a,m,b){
  const bx=b.x-a.x,by=b.y-a.y,mx=m.x-a.x,my=m.y-a.y,ch=Math.hypot(bx,by),d=2*(bx*my-by*mx);
  if(!(ch>0)||Math.abs(d)<1e-6*ch*ch)return null;
  const b2=bx*bx+by*by,m2=mx*mx+my*my,ux=(my*b2-by*m2)/d,uy=(bx*m2-mx*b2)/d,r=Math.hypot(ux,uy),cx=a.x+ux,cy=a.y+uy,TAU=2*Math.PI,mod=v=>((v%TAU)+TAU)%TAU;
  const t0=Math.atan2(a.y-cy,a.x-cx),tm=Math.atan2(m.y-cy,m.x-cx),t1=Math.atan2(b.y-cy,b.x-cx),ccw=mod(t1-t0),sweep=mod(tm-t0)<ccw?ccw:ccw-TAU;
  return {cx,cy,r,t0,sweep,len:Math.abs(sweep)*r,large:Math.abs(sweep)>Math.PI};
}
function tkArcPx(arc,W,H){return Array.isArray(arc)&&arc.some(Boolean)?arc.map(a=>a?{x:a[0]*W,y:a[1]*H}:null):null}
function tkArcFlat(a,m,b,maxDeg){
  const g=tkArcGeo(a,m,b);if(!g)return [b.x,b.y];const n=Math.max(2,Math.ceil(Math.abs(g.sweep)/((maxDeg||4)*Math.PI/180))),o=[];
  for(let k=1;k<n;k++){const t=g.t0+g.sweep*k/n;o.push(g.cx+g.r*Math.cos(t),g.cy+g.r*Math.sin(t))}o.push(b.x,b.y);return o;
}
function tkFlat(p,arc,W,H,closed,maxDeg){
  p=(p||[]).map(Number);const A=tkArcPx(arc,W,H);if(!A)return p.slice();const n=Math.floor(p.length/2),o=[];
  for(let i=0;i<n;i++){const a={x:p[2*i]*W,y:p[2*i+1]*H};o.push(p[2*i],p[2*i+1]);
    if(i<n-1||closed){const j=(i+1)%n,b={x:p[2*j]*W,y:p[2*j+1]*H};if(A[i]){const f=tkArcFlat(a,A[i],b,maxDeg);for(let k=0;k+3<f.length;k+=2)o.push(f[k]/W,f[k+1]/H)}}}
  return o;
}
function tkArcClean(arc,n,k){
  if(!Array.isArray(arc)||arc.length>n)return null;const o=[];
  for(let i=0;i<n;i++){const a=arc[i];o.push(Array.isArray(a)&&a.length>=2&&isFinite(+a[0])&&isFinite(+a[1])&&!(k==='line'&&i>=n-1)?[+a[0],+a[1]]:null)}
  return o.some(Boolean)?o:null;
}
function tkLenPx(p,W,H,arc){
  let L=0;const A=tkArcPx(arc,W,H);for(let i=2;i+1<p.length;i+=2){const a={x:p[i-2]*W,y:p[i-1]*H},b={x:p[i]*W,y:p[i+1]*H},g=A&&A[i/2-1]?tkArcGeo(a,A[i/2-1],b):null;L+=g?g.len:Math.hypot(b.x-a.x,b.y-a.y)}return L;
}
function tkAreaPx(p,W,H,arc){
  let a=0;const n=Math.floor(p.length/2),A=tkArcPx(arc,W,H);if(n<3&&!(n===2&&A))return 0;
  for(let i=0;i<n;i++){const j=(i+1)%n;a+=p[2*i]*W*p[2*j+1]*H-p[2*j]*W*p[2*i+1]*H}
  a/=2;/* an arc segment adds (or, bulging inward, takes off) the circular segment between its chord and the arc: r²/2 (θ − sin θ) */
  if(A)for(let i=0;i<n;i++){if(!A[i])continue;const j=(i+1)%n,pa={x:p[2*i]*W,y:p[2*i+1]*H},pb={x:p[2*j]*W,y:p[2*j+1]*H},g=tkArcGeo(pa,A[i],pb);if(!g)continue;
    const th=Math.abs(g.sweep),seg=g.r*g.r/2*(th-Math.sin(th)),cr=(pb.x-pa.x)*(A[i].y-pa.y)-(pb.y-pa.y)*(A[i].x-pa.x);a+=-Math.sign(cr)*seg}
  return Math.abs(a);
}
function tkShapeQty(sh,sheet,scale,it){
  if(!sh)return 0;if(sh.k==='count')return 1;if(scale&&scale.zones)scale=tkZoneSc(scale,sh);/* only sheets with scale zones look one up */
  if(sh.k==='frame'){const r=tkFrameOf(sh,sheet,scale,it&&it.fr);return r?r.lf:null}
  const fpp=scale&&+scale.fpp;if(!fpp||!sheet||!sheet.w||!sheet.h)return null;
  if(sh.k==='poly')return (sh.deduct?-1:1)*tkAreaPx(sh.p||[],sheet.w,sheet.h,sh.arc)*fpp*fpp;
  return tkLenPx(sh.p||[],sheet.w,sheet.h,sh.arc)*fpp;
}
function tkZnIn(x,y,p){let c=false;const n=p.length>>1;for(let i=0,j=n-1;i<n;j=i++){const xi=p[2*i],yi=p[2*i+1],xj=p[2*j],yj=p[2*j+1];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c}return c}
function tkZoneAt(scale,p){const Z=scale&&Array.isArray(scale.zones)?scale.zones:null;if(!Z||!Z.length||!Array.isArray(p)||p.length<2)return null;
  let a=1/0,b=1/0,c=-1/0,d=-1/0;for(let i=0;i+1<p.length;i+=2){a=Math.min(a,p[i]);c=Math.max(c,p[i]);b=Math.min(b,p[i+1]);d=Math.max(d,p[i+1])}const mx=(a+c)/2,my=(b+d)/2;
  for(let k=Z.length-1;k>=0;k--){const z=Z[k];if(!z||!Array.isArray(z.p)||z.p.length<6||!(+z.fpp>0))continue;if(tkZnIn(mx,my,z.p))return z;let all=true;for(let i=0;i+1<p.length&&all;i+=2)all=tkZnIn(p[i],p[i+1],z.p);if(all)return z}return null}
function tkZoneSc(scale,sh){const z=sh&&tkZoneAt(scale,sh.p);return z?{...scale,fpp:+z.fpp,label:z.label,zone:z.id}:scale}
function tkEvenUp(h,it){h=+h||0;if(h<=0)return 0;const c=Math.ceil(h-1e-9);
  const code=String(it==null?'':typeof it==='object'?it.code||'':it).toUpperCase(),desc=String(it&&typeof it==='object'?it.desc||'':'').toUpperCase();
  const open=/^\s*(?:SOFFITS?|SOFF|PONY|OPNG|OPENINGS?|BULKHEADS?|DW\d*)(?![A-Z])/.test(code)||/(?:^|\s)(?:SF|BH|PW|DW)\d{1,2}(?:\.\d+)?(?=\s|$)/.test(code)||/^\s*(?:SOFFITS?|PONY|OPENINGS?|BULKHEADS?)(?![A-Z])/.test(desc);
  return open||c%2===0?c:c+1}
function tkParseScales(text){
  let t=String(text||'').replace(/[’‘′`´]/g,"'").replace(/[”“″]|''/g,'"').replace(/⁄/g,'/');
  const uf={'½':' 1/2','¼':' 1/4','¾':' 3/4','⅛':' 1/8','⅜':' 3/8','⅝':' 5/8','⅞':' 7/8'};t=t.replace(/[½¼¾⅛⅜⅝⅞]/g,x=>uf[x]);
  const re=/(SCALE\s*:?\s*)?(?:(?<![\d/.])(1[\s-]+1\/2|\d{1,2}\/\d{1,3}|\d{1,2}(?:\.\d+)?)\s*"?\s*=\s*(\d{1,4}(?:\.\d+)?)\s*'(?:\s*-?\s*(\d{1,2})\s*")?|(?<![\d.:/])1\s*:\s*(\d{1,4})(?![\d.:]))/gi;
  const RAT=[10,16,20,24,25,30,32,40,48,50,60,64,75,96,100,120,125,128,150,192,200,240,250,300,384,400,480,500,600,1000,1200,2000,2500];
  const by={},order=[];let m,k=0,last=0;
  while((m=re.exec(t))){
    const before=t.slice(Math.max(last,m.index-140),m.index);last=m.index+m[0].length;
    let pin,ft,lbl;
    if(m[5]){const d=+m[5];if(!m[1]&&RAT.indexOf(d)<0)continue;pin=1;ft=d/12;lbl='1:'+d}
    else{const ps=m[2].trim().replace(/\s*-\s*|\s+/,' ');const pm=ps.match(/^(?:(\d+) )?(\d+)\/(\d+)$/);
      pin=pm?(+(pm[1]||0))+(+pm[3]>0?pm[2]/pm[3]:NaN):parseFloat(ps);ft=parseFloat(m[3])+(m[4]?+m[4]/12:0);
      lbl=ft===1&&!+m[4]?ps+'" = 1\'-0"':pin===1&&!+m[4]?'1" = '+m[3]+'\'-0"':ps+'" = '+m[3]+'\'-'+(m[4]||0)+'"'}
    if(!(pin>0)||!(ft>0))continue;const fpi=ft/pin;if(fpi<0.05||fpi>2000)continue;
    const key=fpi.toFixed(4),plan=/\b(?:FLOOR|PARTITION|DIMENSION|CEILING|RCP|LEVEL\s*\w{0,3}|OVERALL)\s+PLAN\b|\bFLOOR\s*PLAN\b|\bRCP\b/i.test(before)&&!/ENLARGED|DETAIL|SECTION|ELEVATION/i.test(before);
    if(!by[key]){by[key]={label:lbl,ftPerIn:fpi,count:0,lab:0,plan:0,i:k++};order.push(key)}
    by[key].count++;if(m[1])by[key].lab++;if(plan)by[key].plan++;
  }
  return order.map(x=>by[x]).sort((a,b)=>(b.plan>0)-(a.plan>0)||b.count-a.count||b.lab-a.lab||a.i-b.i).map(x=>({label:x.label,ftPerIn:x.ftPerIn,count:x.count}));
}
function tkScaleRead(text){
  const list=tkParseScales(text);
  return {best:list[0]||null,list,multi:list.length>1,nts:!list.length&&/\bN\.?\s?T\.?\s?S\b|NOT\s+TO\s+SCALE|AS\s+NOTED|AS\s+SHOWN|\bVARIES\b/i.test(String(text||''))};
}
function tkScaleTag(sc,text){
  if(sc)return (sc.label||'set')+(sc.src==='auto'?' (read from sheet'+(sc.ok?', checked':'')+')':sc.ok?' (checked)':'');
  const r=tkScaleRead(text);
  return r.best?'no scale (sheet says '+r.best.label+', paper size unknown)':r.nts?'no scale (sheet says NTS / AS NOTED)':'no scale';
}
function tkApply(data,ops){
  const d={v:1,items:[],shapes:[],scales:{},sent:{},...(data||{})};
  d.items=(d.items||[]).slice();d.shapes=(d.shapes||[]).slice();d.scales={...(d.scales||{})};d.sent={...(d.sent||{})};
  for(const o of ops||[]){
    if(o.t==='item'){const i=d.items.findIndex(x=>x.id===o.v.id);if(i>=0)d.items[i]={...d.items[i],...o.v};else d.items.push({...o.v})}
    else if(o.t==='del_item'){d.items=d.items.filter(x=>x.id!==o.id);d.shapes=d.shapes.filter(s=>s.item!==o.id)}
    else if(o.t==='shape'){const i=d.shapes.findIndex(x=>x.id===o.v.id);if((i<0||o.v.item!=null)&&!d.items.some(x=>x.id===o.v.item))continue;if(i<0&&!o.v.sheet)continue;const ns=i>=0?{...d.shapes[i],...o.v}:{...o.v};if('arc' in ns){const c=ns.k==='count'?null:tkArcClean(ns.arc,Math.floor((ns.p||[]).length/2),ns.k);if(c)ns.arc=c;else delete ns.arc}if(i>=0)d.shapes[i]=ns;else d.shapes.push(ns)}
    else if(o.t==='del_shape'){d.shapes=d.shapes.filter(s=>s.id!==o.id)}
    else if(o.t==='scale'){if(o.v)d.scales[o.sheet]=o.v;else delete d.scales[o.sheet]}
    else if(o.t==='sent'){d.sent=o.v||{}}
    else if(o.t==='shord'){if(Array.isArray(o.v)&&o.v.length)d.shOrd=o.v.slice();else delete d.shOrd}
    else if(o.t==='meas'){if(o.v&&o.v.id&&o.v.sheet&&Array.isArray(o.v.p)){d.meas=(d.meas||[]).filter(x=>x.id!==o.v.id).concat([{id:o.v.id,sheet:o.v.sheet,p:o.v.p.slice()}])}}/* Measure tool results: stay on the plan until deleted or undone */
    else if(o.t==='del_meas'){if(d.meas){d.meas=d.meas.filter(x=>x.id!==o.id);if(!d.meas.length)delete d.meas}}/* the sheets list order you set by dragging (sheet ids) */
  }
  let mx=Math.max(0,...d.items.map(x=>+x.n||0));d.items=d.items.map(x=>x.n?x:{...x,n:++mx});
  return d;
}
function tkTotals(data,sheets){
  const byId={};(sheets||[]).forEach(s=>byId[s.id]=s);const out={};
  const its={};(data.items||[]).forEach(it=>{its[it.id]=it;out[it.id]={qty:0,sheets:{},unscaled:0,shapes:0,wallSf:0}});
  (data.shapes||[]).forEach(sh=>{const t=out[sh.item];if(!t)return;const sheet=byId[sh.sheet];if(!sheet)return;const it=its[sh.item];
    const q=tkShapeQty(sh,sheet,(data.scales||{})[sh.sheet],it);t.shapes++;t.sheets[sh.sheet]=1;if(q==null)t.unscaled++;else{t.qty+=q;if(it.unit==='LF'&&sh.k!=='frame')t.wallSf+=q*tkEvenUp(+sh.h>0?sh.h:it.h,it)}});
  (data.items||[]).forEach(it=>{const t=out[it.id];t.sheets=Object.keys(t.sheets).length;if(it.unit!=='LF')t.wallSf=0});
  return out;
}
function tkHeightSplits(data,sheets){
  const byId={};(sheets||[]).forEach(s=>byId[s.id]=s);const its={};(data.items||[]).forEach(it=>its[it.id]=it);const out={};
  (data.shapes||[]).forEach(sh=>{const it=its[sh.item],sheet=byId[sh.sheet];if(!it||!sheet||it.unit!=='LF'||sh.k!=='line'||!(+sh.h>0))return;const h=tkEvenUp(sh.h,it);if(h===tkEvenUp(it.h,it))return;
    const l=out[it.id]||(out[it.id]=[]);let g=l.find(x=>x.h===h);if(!g){g={h,qty:0,unscaled:0,marks:0};l.push(g)}
    const q=tkShapeQty(sh,sheet,(data.scales||{})[sh.sheet]);g.marks++;if(q==null)g.unscaled++;else g.qty+=q});
  Object.keys(out).forEach(k=>out[k].sort((a,b)=>a.h-b.h));
  return out;
}
function tkRows(data,sheets){
  const tot=tkTotals(data,sheets);const items=(data.items||[]).slice().sort((a,b)=>TK_SECS.indexOf(a.sec)-TK_SECS.indexOf(b.sec)||(a.n||0)-(b.n||0));
  const sp=tkHeightSplits(data,sheets);const out=[];
  items.forEach(it=>{const t=tot[it.id];if(!t)return;if(it.fr){const f=tkFrItem(data,sheets,it);out.push(...tkFrRows(it,f.sum,f.un,f.cnt));return}const sec=TK_SECS.includes(it.sec)?it.sec:'INTERIOR',code=String(it.code||'').trim(),desc=String(it.desc||'').trim(),l=sp[it.id]||[];
    const qty=t.qty-l.reduce((a,g)=>a+g.qty,0),un=t.unscaled-l.reduce((a,g)=>a+g.unscaled,0);
    if(qty>1e-9)out.push({id:it.id,sec,code,desc,qty:Math.ceil(qty-1e-9),unit:it.unit||'LF',h:it.unit==='EA'?null:(+it.h>0?tkEvenUp(it.h,it):null),unscaled:un});
    l.forEach(g=>{if(g.qty>1e-9)out.push({id:it.id+'@'+g.h,sec,code,desc:(desc?desc+' ':'')+'@'+g.h+"'",qty:Math.ceil(g.qty-1e-9),unit:'LF',h:g.h,unscaled:g.unscaled,note:g.marks+' mark'+(g.marks===1?'':'s')+' at '+g.h+"' (item "+(+it.h>0?tkEvenUp(it.h,it)+"'":'no height')+')'})})});
  return out;
}
const TK_FR_DEF={mem:'600S162-43',sp:16,trk:'600T150-43',beam:'',trkAll:false,brc:'150U50-54 CRC',brMax:4,endJ:false,king:true,waste:0};
const TK_LAY_DEF={act:{tile:'2x4',main:"ACT main tee 12'",mainLen:12,t4:"ACT 4' cross tee",t2:"ACT 2' cross tee",wa:'ACT wall angle',waLen:12,wire:'Hanger wire 12ga',wireSp:4,tileCode:'ACT tile 2x4',waste:0},crc:{crc:'150U50-54 CRC',crcSp:4,crcLen:16,fc:'7/8" FC 25ga',fcSp:16,fcLen:12,per:'200T125-20',per2:'',perLen:10,wire:'Hanger wire 12ga',wireSp:4,clip:'',sfc:'',waste:0},rc:{rc:'RC-1 25ga',rcSp:16,rcLen:12,per:'',perLen:10,sfc:'',waste:0},dwg:{main:"DWG main runner 12'",mainLen:12,xt:'DWG cross tee 4\'',xtSp:16,wa:'DWG wall angle',waLen:12,wire:'Hanger wire 12ga',wireSp:4,sfc:'',waste:0}};
const TK_LAY_NAME={joists:'Joists',act:'ACT grid',crc:'CRC & furring',rc:'RC channel',dwg:'Drywall suspension'};
function tkLayPre(fr){const p=fr&&fr.preset;return p==='act'||p==='crc'||p==='rc'||p==='dwg'?p:'joists'}
function tkLayF(fr){const p=tkLayPre(fr);return p==='joists'?{...TK_FR_DEF,...(fr||{}),preset:'joists'}:{...TK_LAY_DEF[p],...(fr||{}),preset:p}}
function tkLayArea(poly,holes){
  const A=q=>{let a=0;const n=Math.floor((q||[]).length/2);for(let i=0;i<n;i++){const j=(i+1)%n;a+=q[2*i]*q[2*j+1]-q[2*j]*q[2*i+1]}return Math.abs(a)/2};
  return Math.max(0,A(poly)-(holes||[]).reduce((t,h)=>t+A(h),0));
}
function tkLayPos(lo,hi,m,bal){
  const sp=hi-lo,out=[];if(!(m>0)||!(sp>1e-6))return out;let b;
  if(bal){const r=sp-Math.floor(sp/m+1e-6)*m;b=r<1/12?m+r/2:(r+m)/2}else{const n=Math.max(1,Math.ceil((sp-1/12)/m-1e-6));b=(sp-(n-1)*m)/2}
  for(let k=0;lo+b+k*m<=hi-b+1e-6;k++)out.push(lo+b+k*m);return out;
}
function tkLayAt(lo,hi,m,org){
  const out=[];if(!(m>0)||!(hi-lo>1e-6)||!isFinite(org))return out;
  for(let k=Math.ceil((lo-org)/m-1e-9);org+k*m<hi-1/24;k++){const x=org+k*m;if(x>lo+1/24)out.push(x)}return out;
}
function tkLayCut(iv,xs,fn){const k=[iv[0]].concat(xs.filter(x=>x>iv[0]+1e-6&&x<iv[1]-1e-6),[iv[1]]);for(let i=0;i+1<k.length;i++)fn(k[i],k[i+1])}
function tkLayWires(len,sp){return Math.max(0,Math.ceil((len-1/12)/(sp>0?sp:4)-1e-6))+1}
function tkEdNear(L,x,m){let b=-1,d=m/2+1e-6;(L||[]).forEach((v,i)=>{const e=Math.abs(v-x);if(e<d){d=e;b=i}});return b}
function tkEdRuns(P,ref,m,ed){const E=ed||{},out=P.slice();(E.rm||[]).forEach(x=>{const i=tkEdNear(out,ref+(+x),m);if(i>=0)out.splice(i,1)});(E.add||[]).forEach(x=>{if(isFinite(+x))out.push(ref+(+x))});return out.sort((a,b)=>a-b)}
function tkEdAt(ed,k,ref){return ((ed||{})[k]||[]).filter(x=>isFinite(+x)).map(x=>ref+(+x)).sort((a,b)=>a-b)}
function tkLayAct(poly,holes,o){
  o=o||{};const a=+o.ang||0,two=o.tile==='2x2',out=[],cnt={wire:0};if(Math.floor((poly||[]).length/2)<3)return {segs:out,cnt};
  const R0=tkFrRot(poly,a),R=[R0],SR=[tkFrSwap(R0)],U=tkFrExt(R0,0),V=tkFrExt(R0,1);
  const add=(r,u0,v0,u1,v1,st)=>{const len=Math.hypot(u1-u0,v1-v0);if(len>1e-6){const g={r,a:tkFrUn(u0,v0,a),b:tkFrUn(u1,v1,a),len};if(st)g.st=Math.max(1,Math.ceil((len-1/24)/st-1e-6));out.push(g)}};
  const G=o.org?tkFrRot(o.org,a):null,par=v=>Math.round((v-G[1])/2)%2===0;
  const VL=G?tkLayAt(V[0],V[1],two?2:4,G[1]):tkLayPos(V[0],V[1],two?2:4,1),ref={u:G?G[0]:(U[0]+U[1])/2,v:G?G[1]:VL.length?VL[0]:V[0]},mains=tkEdRuns(VL.filter((v,i)=>!two||(G?par(v):i%2===0)),ref.v,4,o.ed),half=two?VL.filter(v=>!mains.includes(v)):[],UL=G?tkLayAt(U[0],U[1],2,G[0]):tkLayPos(U[0],U[1],2,1);
  mains.forEach(v=>tkFrClip(R,v).forEach(iv=>{add('main',iv[0],v,iv[1],v,+o.mainLen||12);cnt.wire+=tkLayWires(iv[1]-iv[0],+o.wireSp)}));
  UL.forEach(u=>tkFrClip(SR,u).forEach(iv=>tkLayCut(iv,mains,(v0,v1)=>add('t4',u,v0,u,v1))));
  half.forEach(v=>tkFrClip(R,v).forEach(iv=>tkLayCut(iv,UL,(u0,u1)=>add('t2',u0,v,u1,v))));
  const n=R0.length/2;for(let i=0;i<n;i++){const j=(i+1)%n;add('wa',R0[2*i],R0[2*i+1],R0[2*j],R0[2*j+1],+o.waLen||12)}
  return {segs:out,cnt,ref,jv:mains,sp:4};
}
function tkLayCrc(poly,holes,o){
  o=o||{};const a=+o.ang||0,out=[],cnt={wire:0,clip:0};if(Math.floor((poly||[]).length/2)<3)return {segs:out,cnt};
  const R0=tkFrRot(poly,a),HR=(holes||[]).filter(h=>h&&h.length>=6).map(h=>tkFrRot(h,a)),R=[R0].concat(HR),SR=R.map(tkFrSwap),U=tkFrExt(R0,0),V=tkFrExt(R0,1);
  const add=(r,u0,v0,u1,v1,st)=>{const len=Math.hypot(u1-u0,v1-v0);if(len>1e-6){const g={r,a:tkFrUn(u0,v0,a),b:tkFrUn(u1,v1,a),len};if(st)g.st=Math.max(1,Math.ceil((len-1/24)/st-1e-6));out.push(g)}};
  const G=o.org?tkFrRot(o.org,a):null,CV0=G?tkLayAt(V[0],V[1],+o.crcSp||4,G[1]):tkLayPos(V[0],V[1],+o.crcSp||4,0),FU=G?tkLayAt(U[0],U[1],(+o.fcSp||16)/12,G[0]):tkLayPos(U[0],U[1],(+o.fcSp||16)/12,0),fl=+o.fcLen||12,ref={u:G?G[0]:(U[0]+U[1])/2,v:G?G[1]:CV0.length?CV0[0]:V[0]},CV=tkEdRuns(CV0,ref.v,+o.crcSp||4,o.ed);
  CV.forEach(v=>tkFrClip(R,v).forEach(iv=>{add('crc',iv[0],v,iv[1],v,+o.crcLen||16);cnt.wire+=tkLayWires(iv[1]-iv[0],+o.wireSp)}));
  FU.forEach(u=>tkFrClip(SR,u).forEach(iv=>{add('fc',u,iv[0],u,iv[1],fl);cnt.clip+=CV.filter(v=>v>iv[0]-1e-9&&v<iv[1]+1e-9).length}));
  const edges=(r,k,st)=>{const n=r.length/2;for(let i=0;i<n;i++){const j=(i+1)%n;add(k,r[2*i],r[2*i+1],r[2*j],r[2*j+1],st)}};
  edges(R0,'per',+o.perLen||10);if(o.per2)edges(R0,'per2',+o.perLen||10);HR.forEach(h=>edges(h,'trim',fl));
  return {segs:out,cnt,ref,jv:CV,sp:+o.crcSp||4};
}
function tkLayRc(poly,holes,o){
  o=o||{};const a=+o.ang||0,out=[],sp=(+o.rcSp||16)/12;if(Math.floor((poly||[]).length/2)<3)return {segs:out,cnt:{}};
  const R0=tkFrRot(poly,a),R=[R0].concat((holes||[]).filter(h=>h&&h.length>=6).map(h=>tkFrRot(h,a))),U=tkFrExt(R0,0),V=tkFrExt(R0,1);
  const add=(r,u0,v0,u1,v1,st)=>{const len=Math.hypot(u1-u0,v1-v0);if(len>1e-6)out.push({r,a:tkFrUn(u0,v0,a),b:tkFrUn(u1,v1,a),len,st:Math.max(1,Math.ceil((len-1/24)/st-1e-6))})};
  const G=o.org?tkFrRot(o.org,a):null,V0=G?tkLayAt(V[0],V[1],sp,G[1]):tkLayPos(V[0],V[1],sp,0),ref={u:G?G[0]:(U[0]+U[1])/2,v:G?G[1]:V0.length?V0[0]:V[0]},RV=tkEdRuns(V0,ref.v,sp,o.ed);
  RV.forEach(v=>tkFrClip(R,v).forEach(iv=>add('rc',iv[0],v,iv[1],v,+o.rcLen||12)));
  if(o.per){const n=R0.length/2;for(let i=0;i<n;i++){const j=(i+1)%n;add('per',R0[2*i],R0[2*i+1],R0[2*j],R0[2*j+1],+o.perLen||10)}}
  return {segs:out,cnt:{},ref,jv:RV,sp};
}
function tkLayDwg(poly,holes,o){
  o=o||{};const a=+o.ang||0,out=[],cnt={wire:0};if(Math.floor((poly||[]).length/2)<3)return {segs:out,cnt};
  const R0=tkFrRot(poly,a),R=[R0].concat((holes||[]).filter(h=>h&&h.length>=6).map(h=>tkFrRot(h,a))),SR=R.map(tkFrSwap),U=tkFrExt(R0,0),V=tkFrExt(R0,1),xs=(+o.xtSp||16)/12;
  const add=(r,u0,v0,u1,v1,st)=>{const len=Math.hypot(u1-u0,v1-v0);if(len>1e-6){const g={r,a:tkFrUn(u0,v0,a),b:tkFrUn(u1,v1,a),len};if(st)g.st=Math.max(1,Math.ceil((len-1/24)/st-1e-6));out.push(g)}};
  const G=o.org?tkFrRot(o.org,a):null,MV0=G?tkLayAt(V[0],V[1],4,G[1]):tkLayPos(V[0],V[1],4,0),XU=G?tkLayAt(U[0],U[1],xs,G[0]):tkLayPos(U[0],U[1],xs,0),ref={u:G?G[0]:(U[0]+U[1])/2,v:G?G[1]:MV0.length?MV0[0]:V[0]},MV=tkEdRuns(MV0,ref.v,4,o.ed);
  MV.forEach(v=>tkFrClip(R,v).forEach(iv=>{add('main',iv[0],v,iv[1],v,+o.mainLen||12);cnt.wire+=tkLayWires(iv[1]-iv[0],+o.wireSp)}));
  XU.forEach(u=>tkFrClip(SR,u).forEach(iv=>tkLayCut(iv,MV,(v0,v1)=>add('xt',u,v0,u,v1))));
  const n=R0.length/2;for(let i=0;i<n;i++){const j=(i+1)%n;add('wa',R0[2*i],R0[2*i+1],R0[2*j],R0[2*j+1],+o.waLen||12)}
  return {segs:out,cnt,ref,jv:MV,sp:4};
}
function tkFrRot(p,a){const c=Math.cos(a),s=Math.sin(a),o=[];for(let i=0;i+1<p.length;i+=2)o.push(p[i]*c+p[i+1]*s,-p[i]*s+p[i+1]*c);return o}
function tkFrUn(u,v,a){const c=Math.cos(a),s=Math.sin(a);return [u*c-v*s,u*s+v*c]}
function tkFrIv(rings,c){
  const xs=[];rings.forEach(r=>{const n=Math.floor(r.length/2);for(let i=0;i<n;i++){const j=(i+1)%n,u0=r[2*i],v0=r[2*i+1],u1=r[2*j],v1=r[2*j+1];if((v0<=c&&c<v1)||(v1<=c&&c<v0))xs.push(u0+(c-v0)*(u1-u0)/(v1-v0))}});
  xs.sort((a,b)=>a-b);const out=[];for(let i=0;i+1<xs.length;i+=2)if(xs[i+1]-xs[i]>1e-9)out.push([xs[i],xs[i+1]]);
  return out;
}
function tkFrUnion(a,b){const l=a.concat(b).sort((x,y)=>x[0]-y[0]),out=[];l.forEach(s=>{const t=out[out.length-1];if(t&&s[0]<=t[1]+1e-9)t[1]=Math.max(t[1],s[1]);else out.push([s[0],s[1]])});return out}
function tkFrClip(rings,c){const e=1e-6;return tkFrUnion(tkFrIv(rings,c-e),tkFrIv(rings,c+e))}
function tkFrSwap(r){const o=[];for(let i=0;i+1<r.length;i+=2)o.push(r[i+1],r[i]);return o}
function tkFrExt(r,k){let lo=Infinity,hi=-Infinity;for(let i=k;i<r.length;i+=2){lo=Math.min(lo,r[i]);hi=Math.max(hi,r[i])}return [lo,hi]}
function tkFrAuto(p){
  const n=Math.floor(p.length/2);let best=0,ba=Infinity;
  for(let i=0;i<n;i++){const j=(i+1)%n,dx=p[2*j]-p[2*i],dy=p[2*j+1]-p[2*i+1];if(Math.hypot(dx,dy)<1e-9)continue;const t=Math.atan2(dy,dx),r=tkFrRot(p,t),U=tkFrExt(r,0),V=tkFrExt(r,1),A=(U[1]-U[0])*(V[1]-V[0]);
    if(A<ba-1e-9){ba=A;best=U[1]-U[0]<=V[1]-V[0]+1e-9?t:t+Math.PI/2}}
  best%=Math.PI;if(best<0)best+=Math.PI;return Math.abs(best-Math.PI)<1e-9?0:best;
}
function tkFrAngle(p,dir,edge,ang){
  const n=Math.floor(p.length/2);
  if(dir==='edge'&&edge>=0&&edge<n){const j=(edge+1)%n;return Math.atan2(p[2*j+1]-p[2*edge+1],p[2*j]-p[2*edge])}
  if(dir==='ang'&&isFinite(+ang))return +ang*Math.PI/180;
  return tkFrAuto(p);
}
function tkFrPc(len){return Math.ceil(len*12-.125)/12}
function tkFrame(poly,holes,o){
  o=o||{};const a=+o.ang||0,s=(+o.sp||16)/12,out=[];if(Math.floor((poly||[]).length/2)<3||!(s>0))return out;
  const R0=tkFrRot(poly,a),HR=(holes||[]).filter(h=>h&&h.length>=6).map(h=>tkFrRot(h,a)),R=[R0].concat(HR);const V=tkFrExt(R0,1),U=tkFrExt(R0,0);
  const add=(r,u0,v0,u1,v1)=>{const len=Math.hypot(u1-u0,v1-v0);if(len>1e-6)out.push({r,a:tkFrUn(u0,v0,a),b:tkFrUn(u1,v1,a),len})};
  const G=o.org?tkFrRot(o.org,a):null,ref={u:G?G[0]:(U[0]+U[1])/2,v:G?G[1]:V[0]},ed=o.ed||{},BU=tkEdAt(ed,'beam',ref.u);
  const line=(r,v,dv)=>tkFrClip(R,v).forEach(iv=>tkLayCut(iv,BU,(u0,u1)=>add(r,u0,v+(dv||0),u1,v+(dv||0))));
  let P=[];if(o.org){P.push(V[0]);tkLayAt(V[0],V[1],s,tkFrRot(o.org,a)[1]).forEach(v=>P.push(v));if(V[1]-P[P.length-1]>1/24)P.push(V[1])}
  else{const nk=Math.floor((V[1]-V[0])/s+1e-6);for(let k=0;k<=nk;k++)P.push(V[0]+k*s);if(V[1]-P[P.length-1]>1/24)P.push(V[1])}
  const n=R0.length/2;for(let i=0;i<n;i++){const j=(i+1)%n,v=R0[2*i+1];if(Math.abs(R0[2*j+1]-v)<1e-6&&!P.some(x=>Math.abs(x-v)<1/12))P.push(v)}
  P=tkEdRuns(P,ref.v,s,ed);P.forEach(v=>line('joist',v));
  const dbl=ed.dbl||{};Object.keys(dbl).forEach(k=>{const i=tkEdNear(P,ref.v+(+k),s),m=Math.min(4,Math.round(+dbl[k]||1));if(i<0)return;const v=P[i],sg=v>(V[0]+V[1])/2?-1:1;for(let x=1;x<m;x++)line('joist',v,sg*x*.125)});
  if(o.endJ){line('joist',V[0]);line('joist',V[1])}
  for(let i=0;i<n;i++){const j=(i+1)%n,du=R0[2*j]-R0[2*i],dv=R0[2*j+1]-R0[2*i+1];if(o.trkAll||Math.abs(dv)>Math.abs(du)*Math.tan(Math.PI/36))add('track',R0[2*i],R0[2*i+1],R0[2*j],R0[2*j+1])}
  HR.forEach(h=>{const hv=tkFrExt(h,1),hu=tkFrExt(h,0);if(hv[1]-hv[0]<1e-6||hu[1]-hu[0]<1e-6)return;
    if(o.king){line('king',hv[0]);line('king',hv[1])}
    const lo=o.king?hv[0]:Math.max(V[0],...P.filter(x=>x<=hv[0]+1e-6)),hi=o.king?hv[1]:Math.min(V[1],...P.filter(x=>x>=hv[1]-1e-6));
    add('hdr',hu[0],lo,hu[0],hi);add('hdr',hu[1],lo,hu[1],hi)});
  const br=+o.brMax||0;if(br>0){const span=U[1]-U[0],nr=Math.ceil((span-1/96)/br)-1,SR=R.map(tkFrSwap);
    for(let k=1;k<=nr;k++){const u=U[0]+k*span/(nr+1);tkFrClip(SR,u).forEach(iv=>add('br',u,iv[0],u,iv[1]))}}
  if(BU.length||(ed.blk||[]).length){const SR=R.map(tkFrSwap);BU.forEach(u=>tkFrClip(SR,u).forEach(iv=>add('beam',u,iv[0],u,iv[1])));tkEdAt(ed,'blk',ref.u).forEach(u=>tkFrClip(SR,u).forEach(iv=>add('br',u,iv[0],u,iv[1])))}
  out.ref=ref;out.jv=P;out.sp=s;return out;
}
function tkFrSum(segs,waste){
  const out={},w=1+(+waste>0?+waste:0)/100;
  (segs||[]).forEach(g=>{const t=out[g.r]||(out[g.r]={n:0,lf:0,cuts:{}});const pc=tkFrPc(g.len);t.n++;t.lf+=pc*w;if(g.st)t.st=(t.st||0)+g.st;const k=Math.round(pc*12);t.cuts[k]=(t.cuts[k]||0)+1});
  Object.keys(out).forEach(r=>{const c=out[r].cuts;out[r].cuts=Object.keys(c).map(Number).sort((x,y)=>y-x).map(k=>[k,c[k]])});
  return out;
}
function tkFrameOf(sh,sheet,scale,fr){
  if(scale&&scale.zones)scale=tkZoneSc(scale,sh);const fpp=scale&&+scale.fpp;if(!fpp||!sheet||!sheet.w||!sheet.h||!sh)return null;const pre=tkLayPre(fr),f=tkLayF(fr),kx=sheet.w*fpp,ky=sheet.h*fpp;
  const ft=q=>(q||[]).map((x,i)=>x*(i%2?ky:kx));const p0=ft(sh.p),p=sh.arc?ft(tkFlat(sh.p,sh.arc,sheet.w,sheet.h,true,3)):p0,ang=tkFrAngle(p0,sh.dir,+sh.edge,sh.ang),H=(sh.o||[]).map(ft),org=Array.isArray(sh.org)&&sh.org.length===2&&isFinite(+sh.org[0])&&isFinite(+sh.org[1])?ft(sh.org):null;
  const ed=sh.ed&&typeof sh.ed==='object'?sh.ed:null,J=pre==='joists'?tkFrame(p,H,{sp:f.sp,ang,org,ed,brMax:f.brc?f.brMax:0,trkAll:f.trkAll,endJ:f.endJ,king:f.king}):null;
  const L=pre==='act'?tkLayAct(p,H,{...f,ang,org,ed}):pre==='crc'?tkLayCrc(p,H,{...f,ang,org,ed,per2:!!String(f.per2||'').trim()}):pre==='rc'?tkLayRc(p,H,{...f,ang,org,ed,per:!!String(f.per||'').trim()}):pre==='dwg'?tkLayDwg(p,H,{...f,ang,org,ed}):{segs:J,cnt:{},ref:J.ref,jv:J.jv,sp:J.sp};
  const segs=L.segs,sum=tkFrSum(segs,f.waste);let lf=0;Object.keys(sum).forEach(r=>lf+=sum[r].lf);
  return {segs,sum,lf,ang,kx,ky,org,cnt:{...L.cnt,area:tkLayArea(p,H)},pre,ref:L.ref,jv:L.jv||[],sp:L.sp};
}
function tkFrRows(it,sum,un,cnt){
  const pre=tkLayPre(it.fr),f=tkLayF(it.fr),sec=TK_SECS.includes(it.sec)?it.sec:'CEILINGS',g=r=>sum[r]||{n:0,lf:0,st:0},out=[],C=cnt||{},wm=1+(+f.waste>0?+f.waste:0)/100,W=x=>Math.ceil((x||0)*wm-1e-9);
  const row=(k,code,desc,q,n,unit)=>{if(q>1e-9&&code&&String(code).trim()){const r={id:it.id+':'+k,sec,code:String(code).trim(),desc,qty:Math.ceil(q-1e-9),unit:unit||'LF',h:null,unscaled:un||0};if(n!=null)r.pcs=n;out.push(r)}};
  const ds=String(it.desc||'').trim();
  if(pre==='act'){const m=g('main'),wa=g('wa'),t4=g('t4'),t2=g('t2'),ta=f.tile==='2x2'?4:8;
    row('m',f.main,(ds||'ACT grid')+" – main tee @4' OC – "+W(m.st)+' pcs @'+f.mainLen+"'",m.lf,W(m.st));
    row('t4',f.t4,"4' cross tee @2' OC – "+W(t4.n)+' pcs',W(t4.n),undefined,'EA');
    if(f.tile==='2x2')row('t2',f.t2,"2' cross tee – "+W(t2.n)+' pcs',W(t2.n),undefined,'EA');
    row('wa',f.wa,'Wall angle – '+W(wa.st)+' pcs @'+f.waLen+"'",wa.lf,W(wa.st));
    row('w',f.wire,'Hanger wire @'+f.wireSp+"' along mains – "+W(C.wire)+' ea',W(C.wire),undefined,'EA');
    row('tile',f.tileCode,'ACT '+f.tile+' tile – '+W((C.area||0)/ta)+' tiles',(C.area||0)*wm,undefined,'SF');
  }else if(pre==='crc'){const c=g('crc'),fc=g('fc'),tr=g('trim'),p=g('per'),p2=g('per2');
    row('c',f.crc,(ds||'Suspended ceiling')+' – CRC '+f.crc+" @"+f.crcSp+"' OC – "+W(c.st)+' pcs @'+f.crcLen+"'",c.lf,W(c.st));
    row('fc',f.fc,'Furring '+f.fc+' @'+f.fcSp+'" OC – '+W((fc.st||0)+(tr.st||0))+' pcs @'+f.fcLen+"'"+(tr.n?' (incl. '+Math.ceil(tr.lf-1e-9)+' LF trim at openings)':''),fc.lf+tr.lf,W((fc.st||0)+(tr.st||0)));
    row('p',f.per,'Perimeter '+f.per+' – '+W(p.st)+' pcs @'+f.perLen+"'",p.lf,W(p.st));
    row('p2',f.per2,'Perimeter (2nd) '+f.per2+' – '+W(p2.st)+' pcs @'+f.perLen+"'",p2.lf,W(p2.st));
    row('w',f.wire,'Hanger wire @'+f.wireSp+"' along CRC – "+W(C.wire)+' ea',W(C.wire),undefined,'EA');
    row('cl',f.clip,'Clips / wire ties (CRC x furring) – '+W(C.clip)+' ea',W(C.clip),undefined,'EA');
  }else if(pre==='dwg'){const m=g('main'),x=g('xt'),wa=g('wa');
    row('m',f.main,(ds||'Drywall suspension')+" – main runner @4' OC – "+W(m.st)+' pcs @'+f.mainLen+"'",m.lf,W(m.st));
    row('x',f.xt,'Cross tee @'+f.xtSp+'" OC – '+W(x.n)+' pcs',x.lf,W(x.n));
    row('wa',f.wa,'Wall angle – '+W(wa.st)+' pcs @'+f.waLen+"'",wa.lf,W(wa.st));
    row('w',f.wire,'Hanger wire @'+f.wireSp+"' along mains – "+W(C.wire)+' ea',W(C.wire),undefined,'EA');
  }else if(pre==='rc'){const c=g('rc'),p=g('per');
    row('rc',f.rc,(ds||'RC channel')+' – '+f.rc+' @'+f.rcSp+'" OC – '+W(c.st)+' pcs @'+f.rcLen+"'",c.lf,W(c.st));
    row('p',f.per,'Perimeter '+f.per+' – '+W(p.st)+' pcs @'+f.perLen+"'",p.lf,W(p.st));
  }else{const j=g('joist'),kg=g('king'),t=g('track'),h=g('hdr'),b=g('br'),bm=g('beam'),own=!!String(f.beam||'').trim(),bt=own?{n:0,lf:0}:bm;
    row('j',f.mem,(ds||'Ceiling joists')+' '+f.mem+' @'+f.sp+'" OC – '+(j.n+kg.n)+' pcs'+(kg.n?' (incl. '+kg.n+' king)':''),j.lf+kg.lf,j.n+kg.n);
    row('t',f.trk,'Track '+f.trk+' – '+(t.n+h.n+bt.n)+' pcs'+(h.n?' (incl. '+h.n+' header'+(h.n===1?'':'s')+')':'')+(bt.n?' (incl. '+bt.n+' beam / header line'+(bt.n===1?'':'s')+')':''),t.lf+h.lf+bt.lf,t.n+h.n+bt.n);
    if(own)row('bm',f.beam,'Beam / header '+f.beam+' – '+bm.n+' pcs',bm.lf,bm.n);
    row('b',f.brc||(b.n?f.trk:''),'Bridging '+(f.brc||f.trk)+(f.brc&&+f.brMax?' @'+f.brMax+"' max":'')+' – '+b.n+' pcs',b.lf,b.n)}
  if(pre!=='act')row('sf',f.sfc,(ds||TK_LAY_NAME[pre])+' area',(C.area||0)*wm,undefined,'SF');
  return out;
}
function tkFrItem(data,sheets,it){
  const byId={};(sheets||[]).forEach(s=>byId[s.id]=s);const sum={},cnt={};let un=0,marks=0;
  (data.shapes||[]).forEach(sh=>{if(sh.item!==it.id||sh.k!=='frame'||!byId[sh.sheet])return;marks++;const r=tkFrameOf(sh,byId[sh.sheet],(data.scales||{})[sh.sheet],it.fr);if(!r){un++;return}
    Object.keys(r.cnt).forEach(k=>cnt[k]=(cnt[k]||0)+r.cnt[k]);Object.keys(r.sum).forEach(k=>{const a=sum[k]||(sum[k]={n:0,lf:0,cuts:[]}),b=r.sum[k];a.n+=b.n;a.lf+=b.lf;if(b.st)a.st=(a.st||0)+b.st;b.cuts.forEach(([l,c])=>{const x=a.cuts.find(y=>y[0]===l);if(x)x[1]+=c;else a.cuts.push([l,c])});a.cuts.sort((x,y)=>y[0]-x[0])})});
  return {sum,cnt,un,marks};
}

export { tkApply, tkRows, tkTotals, TK_SECS, tkScaleTag, BID_ST, bidStat, bidDeleted, bidClaude, bidGcs, bidPlainNotes, bidLink, creditLines, awardAmt, awardedAll, awardedView, bidDay, tcHrs, tcPeriodOf, isoAddD, TC_OFF, tcLineNo, tcJobNo, tcJobShort, tcIsJob, tcLabCode, tcKey, tcOfficeCode, rfiNo, rfiClean, rfiNext, rfiMerge, rfiIsOpen, matClean, matCalc, matPO, matPoKey, matQ, poGroups, poLeft, poLineDone, poOpenLines, poTickets, poSideRow };
