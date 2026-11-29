// Seed data for the layout tests: three foremen's crews planned on six jobs for the board's two weeks, and this pay period's time cards. Dates are relative to today.
(function(){
  const iso=d=>d.toISOString().slice(0,10);
  const t=new Date();t.setUTCHours(12,0,0,0);
  const dow=t.getUTCDay();const mon=new Date(t);mon.setUTCDate(t.getUTCDate()+(dow===0?1:dow===6?2:1-dow));
  const add=(d,n)=>{const x=new Date(d);x.setUTCDate(x.getUTCDate()+n);return iso(x)};
  const crews={'Juan Perez':['Juan Perez','Luis Garcia','Carlos Ruiz','Miguel Torres','Jose Ramirez'],
    'Dave Miller':['Dave Miller','Tyler Jensen','Brandon Smith','Kyle Olsen'],
    'Mario Lopez':['Mario Lopez','Pedro Sanchez','Raul Hernandez','Diego Flores','Oscar Morales','Ricardo Vega']};
  const jobs=['11111111-1111-4111-8111-111111111111','j331','j318','j322','j325','j327'];
  const plan={};
  const crewJob={'Juan Perez':[0,1],'Dave Miller':[2],'Mario Lopez':[3,4,5]};
  Object.keys(crews).forEach(fm=>{crews[fm].forEach((n,i)=>{for(let w=0;w<2;w++)for(let d=0;d<5;d++){if((i+d+w)%9===8)continue;const js=crewJob[fm];const j=jobs[js[(i+w)%js.length]];const day=add(mon,w*7+d);((plan[j]=plan[j]||{})[day]=plan[j][day]||[]).push(n)}})});
  window.__seedBudget=Object.keys(plan).map(j=>({job_id:j,labor:{lookahead:plan[j]},lookahead:plan[j]}));
  window.__seedRoster=[].concat(...Object.values(crews)).map(n=>({name:n,active:true}));
  const ps=(()=>{const a=Date.parse('2026-09-30T12:00:00Z');const k=Math.floor((t-a)/864e5/14)*14;const x=new Date(a);x.setUTCDate(x.getUTCDate()+k);return iso(x)
  const vend=['Home Depot','Maverik','FBM','LKL Associates','Chevron','Lowe\'s','Holiday Inn Express','Subway'],cats=['Materials','Gas','Materials','Materials','Gas','Tools','Lodging','Meals'],ppl=[['u-office','Ken'],['u-fm0','Juan Perez'],['u-fm1','Dave Miller'],['u-fm2','Mario Lopez']];
  window.__seedExp=Array.from({length:18},(_,i)=>{const p=ppl[i%4],j=i%3?jobs[i%6]:null;return {id:'e'+i,user_id:p[0],user_name:p[1],date:add(t,-i*2),amount:(17.5+i*23.37).toFixed(2),vendor:vend[i%8],category:cats[i%8],paid_with:i%3?'card':'own',
    job_id:j,job_name:j?{'11111111-1111-4111-8111-111111111111':'330 - U OF U OR5 HYBRID ROOM UPGRADE',j331:'331 - NORDIC VALLEY WWTP',j318:'318 - IFA ELKO',j322:'322 - RIVERTON HIGH SCHOOL ADDITION',j325:'325 - POCATELLO MEDICAL OFFICE BUILDING',j327:'327 - TOWNEPLACE SUITES IDAHO FALLS'}[j]:null,note:'',created_at:add(t,-i*2)+'T15:00:00Z',deleted_at:null}});
  const J0='11111111-1111-4111-8111-111111111111',SN=['A0.01 - COVER SHEET','A1.01 - FIRST FLOOR PLAN','A1.02 - SECOND FLOOR PLAN','A2.01 - REFLECTED CEILING PLAN','A3.01 - BUILDING SECTIONS','A5.01 - WALL TYPES','A6.01 - DOOR SCHEDULE','A8.01 - INTERIOR ELEVATIONS','S1.01 - FOUNDATION PLAN','S2.01 - ROOF FRAMING PLAN'];
  window.__seedSheets=SN.map((n,i)=>({id:'js'+i,job_id:J0,name:n,path:J0+'/sheets/js'+i+'.jpg',thumb_path:J0+'/sheets/js'+i+'_t.jpg',w:3600,h:2400,sort:i+1,is_current:true,pw:36,ph:24}));
  window.__seedLogs=[0,1,1,2,3,3,4].map((d,i)=>({id:'lg'+i,job_id:J0,date:add(t,-d-1),author:'u-fm'+(i%3),author_name:['Juan Perez','Dave Miller','Mario Lopez'][i%3],crew:3+i%4,weather:['Clear 41°','Snow 28°','Cloudy 35°'][i%3],
    work:['Hung board level 2 corridors and stairwell','Framed soffits in OR5, backing for medical gas','Taped and first coat on level 1'][i%3],problems:i%2?'Waiting on MEP above ceiling in rooms 210-214':'',created_at:add(t,-d-1)+'T23:00:00Z'}));
})();
  const jn={'11111111-1111-4111-8111-111111111111':'330','j331':'331','j318':'318','j322':'322','j325':'325','j327':'327'};
  window.__seedCards=Object.keys(crews).map((fm,k)=>({id:'tc'+k,owner:'u-fm'+k,foreman:fm,period_start:ps,status:'draft',
    workers:crews[fm].map(n=>({name:n,rate:'',days:Array.from({length:12},(_,d)=>d<3?[{job:jn[jobs[crewJob[fm][0]]],code:'100',hrs:'8'}]:[])}))}));

  const vend=['Home Depot','Maverik','FBM','LKL Associates','Chevron','Lowe\'s','Holiday Inn Express','Subway'],cats=['Materials','Gas','Materials','Materials','Gas','Tools','Lodging','Meals'],ppl=[['u-office','Ken'],['u-fm0','Juan Perez'],['u-fm1','Dave Miller'],['u-fm2','Mario Lopez']];
  window.__seedExp=Array.from({length:18},(_,i)=>{const p=ppl[i%4],j=i%3?jobs[i%6]:null;return {id:'e'+i,user_id:p[0],user_name:p[1],date:add(t,-i*2),amount:(17.5+i*23.37).toFixed(2),vendor:vend[i%8],category:cats[i%8],paid_with:i%3?'card':'own',
    job_id:j,job_name:j?{'11111111-1111-4111-8111-111111111111':'330 - U OF U OR5 HYBRID ROOM UPGRADE',j331:'331 - NORDIC VALLEY WWTP',j318:'318 - IFA ELKO',j322:'322 - RIVERTON HIGH SCHOOL ADDITION',j325:'325 - POCATELLO MEDICAL OFFICE BUILDING',j327:'327 - TOWNEPLACE SUITES IDAHO FALLS'}[j]:null,note:'',created_at:add(t,-i*2)+'T15:00:00Z',deleted_at:null}});
  const J0='11111111-1111-4111-8111-111111111111',SN=['A0.01 - COVER SHEET','A1.01 - FIRST FLOOR PLAN','A1.02 - SECOND FLOOR PLAN','A2.01 - REFLECTED CEILING PLAN','A3.01 - BUILDING SECTIONS','A5.01 - WALL TYPES','A6.01 - DOOR SCHEDULE','A8.01 - INTERIOR ELEVATIONS','S1.01 - FOUNDATION PLAN','S2.01 - ROOF FRAMING PLAN'];
  window.__seedSheets=SN.map((n,i)=>({id:'js'+i,job_id:J0,name:n,path:J0+'/sheets/js'+i+'.jpg',thumb_path:J0+'/sheets/js'+i+'_t.jpg',w:3600,h:2400,sort:i+1,is_current:true,pw:36,ph:24}));
  window.__seedLogs=[0,1,1,2,3,3,4].map((d,i)=>({id:'lg'+i,job_id:J0,date:add(t,-d-1),author:'u-fm'+(i%3),author_name:['Juan Perez','Dave Miller','Mario Lopez'][i%3],crew:3+i%4,weather:['Clear 41°','Snow 28°','Cloudy 35°'][i%3],
    work:['Hung board level 2 corridors and stairwell','Framed soffits in OR5, backing for medical gas','Taped and first coat on level 1'][i%3],problems:i%2?'Waiting on MEP above ceiling in rooms 210-214':'',created_at:add(t,-d-1)+'T23:00:00Z'}));
})();
