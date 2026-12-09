var _bd=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}; /* open bids stay upcoming whatever day the tests run */
// In-memory stand-in for supabase-js v2 (layout tests): boots Alpha Operations as the office login. window.__seed* (from seed-office.js) adds job_budget, time cards, crew list and expenses.
(function(){
  const JOB='11111111-1111-4111-8111-111111111111', BID='22222222-2222-4222-8222-222222222222';
  const me={id:'u-office',email:'ken@alpha-drywall.com',is_anonymous:false};
  const db=window.__db={
    jobs:[{id:JOB,name:'330 - U OF U OR5 HYBRID ROOM UPGRADE',addr:'50 N Medical Dr, Salt Lake City',scope:null,pm:'o1',created_at:'2026-11-01',stage:'job'},
{id:'j331',name:'331 - NORDIC VALLEY WWTP',addr:'Eden, UT',stage:'job',pm:'o1',created_at:'2026-11-02'},
{id:'j318',name:'318 - IFA ELKO',addr:'Elko, NV',stage:'job',pm:'o2',created_at:'2026-08-02'},
{id:'j322',name:'322 - RIVERTON HIGH SCHOOL ADDITION',addr:'Riverton, UT',stage:'job',pm:'o2',created_at:'2026-09-02'},
{id:'j325',name:'325 - POCATELLO MEDICAL OFFICE BUILDING',addr:'Pocatello, ID',stage:'job',pm:'o3',created_at:'2026-10-02'},
{id:'j327',name:'327 - TOWNEPLACE SUITES IDAHO FALLS',addr:'Idaho Falls, ID',stage:'job',pm:'o1',created_at:'2026-10-12'},
{id:BID,name:'POSTINOS',stage:'bid',pm:'o1',gc_name:'Okland',bid_date:_bd(1),bid_folder:'POSTINO\'S',created_at:'2026-11-20'},{id:'33333333-3333-4333-8333-333333333333',name:'RIVERTON CLINIC',stage:'bid',pm:'o2',gc_name:'Layton',bid_date:_bd(9),created_at:'2026-11-21'},{id:'44444444-4444-4444-8444-444444444444',name:'OLD SCHOOL REMODEL',stage:'bid',pm:'o2',bid_date:'2026-10-02',created_at:'2026-09-21'},{id:'55555555-5555-4555-8555-555555555555',name:'MYSTERY TI',stage:'bid',pm:null,created_at:'2026-11-22'}].concat(window.__seedWon||[],window.__seedBig||[]),
    sheets:[{id:'s1',job_id:BID,name:'A1.01 - FLOOR PLAN',path:BID+'/sheets/s1.jpg',thumb_path:BID+'/sheets/s1_t.jpg',w:3600,h:2400,sort:1,is_current:true,pw:36,ph:24},
            {id:'s2',job_id:BID,name:'A1.02 - SECOND FLOOR PLAN',path:BID+'/sheets/s2.jpg',thumb_path:BID+'/sheets/s2_t.jpg',w:3600,h:2400,sort:2,is_current:true}].concat(window.__seedSheets||[]),
    takeoffs:[],marks:[],pins:[],areas:[],logs:window.__seedLogs||[],members:[],invites:[],job_budget:window.__seedBudget||[],timecards:window.__seedCards||[],crew_roster:window.__seedRoster||[],expenses:(window.__seedExp||[]).concat(window.__seedExtraExp||[]),admins:[]
  };
  window.__calls=[];
  function builder(table){
    let op='select',payload=null,filters=[],single=false,maybe=false,sel=false;
    const b={
      select(){sel=true;return b},eq(k,v){filters.push(r=>r[k]===v);return b},neq(k,v){filters.push(r=>r[k]!==v);return b},in(k,v){filters.push(r=>v.includes(r[k]));return b},like(k,v){const re=new RegExp('^'+String(v).split('%').map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$');filters.push(r=>re.test(String(r[k]==null?'':r[k])));return b},
      gte(){return b},lte(){return b},lt(){return b},gt(){return b},not(){return b},or(){return b},order(){return b},limit(){return b},range(){return b},is(){return b},filter(){return b},contains(){return b},
      maybeSingle(){maybe=true;return b},single(){single=true;return b},
      insert(v){op='insert';payload=v;return b},update(v){op='update';payload=v;return b},upsert(v){op='upsert';payload=v;return b},delete(){op='delete';return b},
      then(res,rej){return Promise.resolve(run()).then(res,rej)}
    };
    function run(){
      const t=db[table]=db[table]||[];window.__calls.push(table+':'+op);
      let rows=t.filter(r=>filters.every(f=>f(r)));let data;
      if(op==='insert'){const arr=[].concat(payload).map(x=>({id:x.id||('id'+Math.random()),created_at:new Date().toISOString(),...JSON.parse(JSON.stringify(x))}));
        if(table==='takeoffs'&&arr.some(a=>t.some(r=>r.job_id===a.job_id)))return {data:null,error:{code:'23505',message:'dup'}};t.push(...arr);data=arr}
      else if(op==='update'){rows.forEach(r=>Object.assign(r,JSON.parse(JSON.stringify(payload))));data=rows}
      else if(op==='upsert'){const arr=[].concat(payload);arr.forEach(x=>{const k=x.job_id&&table==='job_budget'?t.find(r=>r.job_id===x.job_id):(table==='office_settings'&&x.key?t.find(r=>r.key===x.key):t.find(r=>r.id&&r.id===x.id));if(k)Object.assign(k,x);else t.push({...x})});data=arr}
      else if(op==='delete'){db[table]=t.filter(r=>!rows.includes(r));data=rows}
      else data=JSON.parse(JSON.stringify(rows));
      if(single||maybe)data=data&&data.length?data[0]:null;
      return {data,error:null};
    }
    return b;
  }
  const chan={on(){return chan},subscribe(){return chan}};
  window.supabase={createClient(){return {
    auth:{getSession:async()=>({data:{session:{user:me,access_token:'x'}},error:null}),getUser:async()=>({data:{user:me},error:null}),refreshSession:async()=>({data:{},error:null}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({})},
    from:builder,
    rpc:async(n)=>({data:n==='claim_office'?true:n==='office_names'?[{id:'o1',name:'Ken',user_id:me.id},{id:'o2',name:'Rob',user_id:'u-rob'},{id:'o3',name:'Josh',user_id:'u-josh'}]:[],error:null}),
    channel(){return chan},removeChannel(){},
    storage:{from(){return {createSignedUrls:async paths=>({data:paths.map(p=>({path:p,signedUrl:'https://mock.files/'+p})),error:null}),upload:async p=>({data:{path:p},error:null}),list:async()=>({data:[]}),remove:async()=>({})}}},
    functions:{invoke:async(n,o)=>{window.__calls.push('fn:'+o.body.action);window.__lastInvoke=o.body;if(o.body.action==='takeoff')return {data:{file:'POSTINO\'S BID SHEET.xlsx',tab:'TAKEOFF',written:o.body.rows.length,updated:0,cleared:0,warnings:['test warning'],map:Object.fromEntries(o.body.rows.map((r,i)=>[r.id,{row:3+i,code:r.code}])),folder:'x',url:'https://example.com'},error:null};return {data:{},error:null}}}
  }}};
})();
