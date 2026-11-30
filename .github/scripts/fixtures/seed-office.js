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
  // won bids across 8 years for the Summary's $ won by year chart (only when the test asks: window.__wantWon)
  window.__seedWon=window.__wantWon?[].concat(...[2019,2020,2021,2022,2023,2024,2025,2026].map((y,k)=>[0,1,2].map(i=>({id:'w'+y+i,name:'WON JOB '+y+'-'+(i+1),stage:'bid',pm:['o1','o2','o3'][i],gc_name:['Okland','Layton','Big-D'][i],
    bid_date:y+'-0'+(3+i*2)+'-15',bid_status:'won',bid_amount:String(900000+k*450000+i*700000),created_at:y+'-01-10'})))):[];
  // a bigger office (window.__wantBig): 20 more jobs with long names, 24 open bids due over the next weeks, more receipts and sheets
  const BIGN=['GATEWAY TOWER TENANT IMPROVEMENT LEVELS 4 THROUGH 9','ST. GEORGE REGIONAL HOSPITAL EMERGENCY DEPARTMENT EXPANSION','LEHI TECH CAMPUS BUILDING C','BOISE STATE UNIVERSITY STUDENT UNION RENOVATION','OGDEN MIDDLE SCHOOL','PARK CITY MOUNTAIN LODGE','TWIN FALLS JUSTICE CENTER','PROVO CITY LIBRARY ANNEX','IDAHO NATIONAL LAB OFFICE BUILDING 4','HERRIMAN APARTMENTS PHASE 2','ELKO CONVENTION CENTER','LOGAN REGIONAL MEDICAL OFFICE BUILDING','SANDY CITY HALL REMODEL','MOAB HOTEL','POCATELLO AIRPORT TERMINAL','DRAPER DISTRIBUTION CENTER OFFICES','BRIGHAM CITY FIRE STATION 2','CEDAR CITY UNIVERSITY HOUSING','MURRAY HIGH SCHOOL AUDITORIUM','WEST VALLEY CHURCH ADDITION'];
  const CITY=['Salt Lake City, UT','St. George, UT','Lehi, UT','Boise, ID','Ogden, UT','Park City, UT','Twin Falls, ID','Provo, UT','Idaho Falls, ID','Herriman, UT'];
  window.__seedBig=window.__wantBig?BIGN.map((n,i)=>({id:'jb'+i,name:(300+i)+' - '+n,addr:CITY[i%10],stage:'job',pm:['o1','o2','o3'][i%3],created_at:'2026-0'+(1+i%9)+'-0'+(1+i%9)})).concat(
    BIGN.map((n,i)=>({id:'bb'+i,name:n.replace(/ (PHASE|LEVELS).*/,'')+(i%4===0?' - BID PACKAGE 2 INTERIORS':''),stage:'bid',pm:['o1','o2','o3',null][i%4],gc_name:['Okland Construction','Layton Construction','Big-D Construction','Jacobsen Construction','Hughes General Contractors'][i%5]+(i%3===0?', Wadman Corporation':''),
      bid_date:add(t,(i*2)-6),bid_amount:i%3?String(180000+i*97350):null,bid_status:i<4?'submitted':'open',created_at:'2026-10-01'}))):[];
  if(window.__wantBig){window.__seedExtraExp=Array.from({length:16},(_,i)=>({id:'xe'+i,user_id:'u-fm'+(i%3),user_name:['Juan Perez','Dave Miller','Mario Lopez'][i%3],date:add(t,-40-i*3),amount:(12+i*41.3).toFixed(2),vendor:['Sherwin-Williams','White Cap','Home Depot Pro','Sunbelt Rentals'][i%4],category:['Materials','Tools','Materials','Equipment'][i%4],paid_with:i%2?'card':'own',job_id:'jb'+i,job_name:(300+i)+' - '+BIGN[i]}))}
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
  if(window.__wantBig&&window.__seedSheets)['A1.03 - THIRD FLOOR PLAN','A1.04 - FOURTH FLOOR PLAN','A2.02 - SECOND FLOOR REFLECTED CEILING PLAN','A2.03 - THIRD FLOOR RCP','A3.02 - WALL SECTIONS','A4.01 - ENLARGED PLANS','A5.02 - PARTITION TYPES AND DETAILS','A6.02 - FINISH SCHEDULE','A7.01 - STAIR DETAILS','A8.02 - INTERIOR ELEVATIONS','S3.01 - FRAMING DETAILS','M1.01 - MECHANICAL PLAN','E1.01 - LIGHTING PLAN','FP1.01 - FIRE PROTECTION'].forEach((n,k)=>{const i=10+k,J='11111111-1111-4111-8111-111111111111';window.__seedSheets.push({id:'js'+i,job_id:J,name:n,path:J+'/sheets/js'+i+'.jpg',thumb_path:J+'/sheets/js'+i+'_t.jpg',w:3600,h:2400,sort:i+1,is_current:true,pw:36,ph:24})});
  // job cost sheets and pay apps for the Dashboard (window.__wantBig): budget / used hours by trade code, contract lines, last billed month
  if(window.__wantBig&&window.__seedBudget){const lab=k=>{const b=[900+k*130,500+k*70,400+k*60],f=[.35,.6,.82,.95,1.08,.5,.2,.7][k%8];
      return {hpd:10,hours:{'112':b[0],'122':b[1],'132':b[2]},cost:{history:[{date:add(t,-6),used:{'112':Math.round(b[0]*Math.min(1.15,f+.1)),'122':Math.round(b[1]*f),'132':Math.round(b[2]*Math.max(0,f-.25))}}]},
        billing:{lines:[{n:'Framing',v:180000+k*42000},{n:'Hanging',v:90000+k*21000},{n:'Finishing',v:110000+k*18000}],history:k%5===4?[]:[{period:'2026-10',pcts:[Math.round(f*70),Math.round(f*50),Math.round(f*20)]}]}}};
    window.__seedBudget.forEach((b,k)=>{Object.assign(b.labor,lab(k))});
    for(let k=0;k<20;k+=2)window.__seedBudget.push({job_id:'jb'+k,labor:lab(k+6)})}
})();
