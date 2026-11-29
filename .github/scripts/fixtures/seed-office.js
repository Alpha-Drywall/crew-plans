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
  const ps=(()=>{const a=Date.parse('2026-09-30T12:00:00Z');const k=Math.floor((t-a)/864e5/14)*14;const x=new Date(a);x.setUTCDate(x.getUTCDate()+k);return iso(x)})();
  const jn={'11111111-1111-4111-8111-111111111111':'330','j331':'331','j318':'318','j322':'322','j325':'325','j327':'327'};
  window.__seedCards=Object.keys(crews).map((fm,k)=>({id:'tc'+k,owner:'u-fm'+k,foreman:fm,period_start:ps,status:'draft',
    workers:crews[fm].map(n=>({name:n,rate:'',days:Array.from({length:12},(_,d)=>d<3?[{job:jn[jobs[crewJob[fm][0]]],code:'100',hrs:'8'}]:[])}))}));
})();
