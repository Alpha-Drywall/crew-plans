// Phase 2: tools that change Alpha Operations. Rules for every one of them:
//  * confirm=false (the default) only reads and returns a preview of exactly what would be written; nothing changes.
//  * confirm=true writes that same thing (the preview and the write are built by the same plan function).
//  * office users only (checked in handler.js on every request) and the caller's own token, so RLS decides like in the app.
//  * nothing is ever deleted, overwritten wholesale, emailed or sent to a GC. Takeoff ops that remove things are refused.
const BUCKET = 'files';
const UPLOAD_MAX = 25 * 1024 * 1024;
const CONFIRM = { type: 'boolean', description: 'false (default): only show what would change. true: make the change. Show the user the preview and get their OK first.' };
const HEX = /^#[0-9a-fA-F]{6}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isoNow = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export function registerWrites(tool, H) {
  const { A, rows, findJob, officeList, allJobs, jobRef, currentSheets, takeoffData, str, clean, day, JOB_ARG, ANY_ARG } = H;
  const W = { write: true }, WD = { write: true, destructive: true };
  const by = ctx => (ctx.office && ctx.office.name ? ctx.office.name : 'Office') + ' (Claude)';
  const preview = (plan, extra) => Object.assign({ preview: true, confirmed: false, nothing_changed: true, would: plan.summary }, plan.show || {}, extra || {}, { next: 'Show this to the user. If they OK it, call again with the same arguments and confirm=true.' });
  const done = (plan, extra) => Object.assign({ done: true, summary: plan.summary }, extra || {});
  async function one(q) { const r = await q; if (r.error) throw new Error(r.error.message || String(r.error)); return r.data; }
  const textArg = (d, max) => ({ type: 'string', description: d, maxLength: max || 300 });
  function rowsArg(v, name, maxRows) { // [{key: text|number|bool}] from Claude, tidied like the app's readRows (text up to 300)
    if (v == null) return undefined;
    if (!Array.isArray(v)) throw new Error(name + ' must be a list.');
    return v.slice(0, maxRows || 50).map(o => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(name + ' rows must be objects.'); const r = {};
      for (const k of Object.keys(o).slice(0, 12)) { const x = o[k]; if (!/^[a-z_]{1,30}$/i.test(k)) continue; if (typeof x === 'number' && Number.isFinite(x)) r[k] = x; else if (typeof x === 'boolean') { if (x) r[k] = true; } else if (x != null && String(x).trim()) r[k] = String(x).trim().slice(0, 300); }
      return r; }).filter(o => Object.keys(o).length);
  }

  /* ---------- create_bid ---------- */
  tool('create_bid', 'Create a bid',
    'Create a new bid in Alpha Operations (like the New bid button), e.g. after reading a GC\'s bid invite email: name, GCs, bid date, the BID TRANSFER folder name and estimator. confirm=false (default) previews; confirm=true creates it. Warns about (and refuses unless allow_duplicate) a bid with the same name. Never emails anyone.',
    { name: textArg('Bid / project name, as Alpha names it (e.g. "TownePlace Suites Idaho Falls").', 120),
      gcs: { type: 'array', description: 'General contractors invited: [{name, email?}] (optional).', items: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } }, required: ['name'] } },
      bid_date: textArg('Bid date, YYYY-MM-DD (optional).'), bid_folder: textArg('Folder name in BID TRANSFER (default: the bid name).'),
      estimator: textArg('Estimator (an office user\'s name). Default: you.'), note: textArg('A note to log on the bid, e.g. where the invite came from (optional).', 500),
      allow_duplicate: { type: 'boolean', description: 'Create it even if a bid with this name exists (default false).' }, confirm: CONFIRM }, ['name'],
    async (a, ctx) => {
      const name = String(a.name).trim().slice(0, 120); if (!name) throw new Error('Missing name.');
      const bd = day(a.bid_date, 'bid_date');
      const office = await officeList(ctx);
      let pm = ctx.office.id;
      if (a.estimator) { const k = String(a.estimator).trim().toLowerCase(); const o = office.find(x => String(x.name || '').toLowerCase() === k) || office.find(x => String(x.name || '').toLowerCase().split(/\s+/)[0] === k.split(/\s+/)[0]);
        if (!o) throw new Error('Unknown estimator "' + a.estimator + '". Office users: ' + office.map(x => x.name).join(', ')); pm = o.id; }
      const G = (a.gcs || []).map(g => { if (!g || !String(g.name || '').trim()) throw new Error('Every GC needs a name.'); const e = String(g.email || '').trim(); if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Bad email for ' + g.name + ': ' + e); return clean({ name: String(g.name).trim().slice(0, 120), email: e.slice(0, 200) || undefined }); }).slice(0, 30);
      const row = { name, gc_name: G.map(g => g.name).join(', ').slice(0, 120), bid_date: bd, bid_folder: String(a.bid_folder || name).trim().slice(0, 300), stage: 'bid', pm };
      if (G.length === 1 && G[0].email) row.gc_email = G[0].email;
      if (G.length > 1 && G.some(g => g.email)) row.bid_gcs = G;
      if (a.note) row.bid_notes = [{ at: ctx.today, by: by(ctx), text: String(a.note).slice(0, 500) }];
      const k = name.toLowerCase(), dups = (await allJobs(ctx)).filter(j => String(j.name || '').trim().toLowerCase() === k && !A.bidDeleted(j)).map(jobRef);
      const plan = { summary: 'Create bid "' + name + '"' + (row.gc_name ? ' for ' + row.gc_name : '') + (bd ? ', bid date ' + bd : '') + ', estimator ' + (office.find(o => o.id === pm) || {}).name + ', folder "' + row.bid_folder + '".', show: { row, same_name: dups.length ? dups : undefined } };
      if (!a.confirm) return preview(plan, dups.length ? { warning: 'A job or bid with this name already exists. Use allow_duplicate=true only if this really is a different bid.' } : {});
      if (dups.length && !a.allow_duplicate) throw new Error('A job or bid named "' + name + '" already exists: ' + JSON.stringify(dups) + '. Nothing created.');
      let d;
      try { d = await one(ctx.db.from('jobs').insert(row).select('id,name').single()); }
      catch (e) { if (row.bid_gcs && /bid_gcs/.test(e.message)) { delete row.bid_gcs; d = await one(ctx.db.from('jobs').insert(row).select('id,name').single()); } else throw e; }
      ctx._jobs = null;
      return done(plan, { bid: { id: d.id, name: d.name } });
    }, W);

  /* ---------- add_sheets (two steps: upload, then register) ---------- */
  tool('add_sheets', 'Add plan sheets',
    'Add plan sheets to a job or bid. The app stores each sheet as a JPEG page image (about 150-200 dpi, long side 6000 px or less) plus a small thumbnail (long side 480 px). ' +
    'Step 1, step="upload": list the sheets (name like "A101 FLOOR PLAN", image width/height in px, paper size in inches). With confirm=true you get a one-time signed upload URL per image (valid about 2 hours): PUT each JPEG to its URL with Content-Type: image/jpeg. Nothing shows in the app yet. ' +
    'Step 2, step="register" with the same sheets including the ids from step 1: checks every image arrived, then (confirm=true) adds the sheets at the end of the list as current sheets. Never replaces or removes a sheet.',
    { job_or_bid: ANY_ARG, step: { type: 'string', enum: ['upload', 'register'], description: '"upload" (get upload URLs) or "register" (add the uploaded sheets to the app).' },
      sheets: { type: 'array', description: 'Up to 60 sheets: [{id (from step 1, register only), name, width_px, height_px, paper_w_in?, paper_h_in?, scale_text?}].',
        items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, width_px: { type: 'integer' }, height_px: { type: 'integer' }, paper_w_in: { type: 'number' }, paper_h_in: { type: 'number' }, scale_text: { type: 'string' } }, required: ['name', 'width_px', 'height_px'] } },
      confirm: CONFIRM }, ['job_or_bid', 'step', 'sheets'],
    async (a, ctx) => {
      const j = await findJob(ctx, a.job_or_bid, 'any');
      if (!a.sheets.length || a.sheets.length > 60) throw new Error('Give 1 to 60 sheets.');
      const L = a.sheets.map((s, i) => { if (!s || typeof s !== 'object') throw new Error('Sheet ' + (i + 1) + ' is not an object.');
        const nm = String(s.name || '').trim().slice(0, 80), w = Math.round(+s.width_px), h = Math.round(+s.height_px);
        if (!nm) throw new Error('Sheet ' + (i + 1) + ' needs a name.');
        if (!(w >= 200 && w <= 12000 && h >= 200 && h <= 12000)) throw new Error(nm + ': width_px and height_px must be 200 to 12000.');
        const pw = s.paper_w_in == null ? null : +s.paper_w_in, ph = s.paper_h_in == null ? null : +s.paper_h_in;
        if ((pw != null && !(pw > 0 && pw < 100)) || (ph != null && !(ph > 0 && ph < 100))) throw new Error(nm + ': paper size is in inches (e.g. 36 x 24).');
        if (a.step === 'register' && !(UUIDish(s.id))) throw new Error(nm + ': register needs the id from step 1.');
        return clean({ id: a.step === 'register' ? s.id : undefined, name: nm, w, h, pw, ph, scale_text: s.scale_text ? String(s.scale_text).slice(0, 300) : undefined }); });
      const dir = j.id + '/sheets/';
      if (a.step === 'upload') {
        const plan = { summary: 'Get upload URLs for ' + L.length + ' sheet image(s) on ' + j.name + '. Nothing is added to the app until step="register".', show: { sheets: L.map(s => ({ name: s.name, size_px: s.w + ' x ' + s.h })) } };
        if (!a.confirm) return preview(plan);
        const st = ctx.db.storage.from(BUCKET), out = [];
        for (const s of L) { const id = uuid(); const u1 = await one(st.createSignedUploadUrl(dir + id + '.jpg')), u2 = await one(st.createSignedUploadUrl(dir + id + '_t.jpg'));
          out.push({ id, name: s.name, image_upload_url: u1.signedUrl, thumb_upload_url: u2.signedUrl }); }
        return done(plan, { uploads: out, how: 'PUT each JPEG (image, then thumbnail) to its URL with header Content-Type: image/jpeg, then call add_sheets with step="register", the same sheets and these ids. Max 25 MB per image.' });
      }
      // register: every image and thumbnail must be there, JPEG, not too big
      const have = new Map();
      for (const f of (await one(ctx.db.storage.from(BUCKET).list(j.id + '/sheets', { limit: 10000 }))) || []) have.set(f.name, f);
      const missing = [];
      for (const s of L) for (const f of [s.id + '.jpg', s.id + '_t.jpg']) { const o = have.get(f), m = o && o.metadata;
        if (!o) missing.push(s.name + ' (' + f + ')'); else if (m && ((m.mimetype && m.mimetype !== 'image/jpeg') || +m.size > UPLOAD_MAX)) missing.push(s.name + ' (' + f + ' is not a JPEG under 25 MB)'); }
      const existing = await rows(ctx.db.from('sheets').select('id,sort').eq('job_id', j.id));
      const taken = L.filter(s => existing.some(x => x.id === s.id)).map(s => s.name);
      if (taken.length) throw new Error('Already added: ' + taken.join(', ') + '. Nothing changed.');
      let sort = existing.reduce((m, x) => Math.max(m, +x.sort || 0), 0);
      const R = L.map(s => clean({ id: s.id, job_id: j.id, name: s.name, path: dir + s.id + '.jpg', thumb_path: dir + s.id + '_t.jpg', w: s.w, h: s.h, pw: s.pw, ph: s.ph, scale_text: s.scale_text, sort: ++sort, group_id: s.id, rev: 1, is_current: true }));
      const plan = { summary: 'Add ' + R.length + ' sheet(s) to ' + j.name + ' after the ' + existing.length + ' already there.', show: { rows: R, missing_uploads: missing.length ? missing : undefined } };
      if (!a.confirm) return preview(plan);
      if (missing.length) throw new Error('These images are not uploaded yet: ' + missing.join('; ') + '. Nothing added.');
      await one(ctx.db.from('sheets').insert(R));
      return done(plan, { sheets: R.map(r => ({ id: r.id, name: r.name })) });
    }, W);
  const UUIDish = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

  /* ---------- set_takeoff ---------- */
  const SHAPE_K = ['line', 'poly', 'count', 'frame'];
  function tidyOps(ops, data, sheetIds) {
    if (!Array.isArray(ops) || !ops.length) throw new Error('ops must be a non-empty list.');
    if (ops.length > 3000) throw new Error('At most 3000 ops per call.');
    const items = new Set((data.items || []).map(x => x.id)), out = [];
    let newItems = 0, chItems = 0, newShapes = 0, chShapes = 0, scales = 0;
    const shapes = new Map((data.shapes || []).map(s => [s.id, s]));
    ops.forEach((o, i) => {
      const at = 'op ' + (i + 1) + ': ';
      if (!o || typeof o !== 'object') throw new Error(at + 'not an object.');
      if (o.t === 'del_item' || o.t === 'del_shape' || o.t === 'sent' || (o.t === 'scale' && !o.v)) throw new Error(at + o.t + ' is not allowed: the connector never removes takeoff items, marks or scales, or sends to the bid sheet. Ken does that in the app.');
      if (o.t === 'item') {
        const v = o.v || {}; if (!ID.test(String(v.id || ''))) throw new Error(at + 'item needs an id (letters, digits, - or _).');
        const it = { id: String(v.id) };
        for (const k of ['code', 'desc']) if (v[k] != null) it[k] = String(v[k]).slice(0, 200);
        if (v.sec != null) { if (!A.TK_SECS.includes(v.sec)) throw new Error(at + 'sec must be one of ' + A.TK_SECS.join(', ')); it.sec = v.sec; }
        if (v.unit != null) { if (!['LF', 'SF', 'EA'].includes(v.unit)) throw new Error(at + 'unit must be LF, SF or EA.'); it.unit = v.unit; }
        for (const k of ['h', 'w']) if (v[k] != null) { if (!(+v[k] >= 0 && +v[k] < 200)) throw new Error(at + k + ' must be a number of feet / inches.'); it[k] = +v[k]; }
        if (v.color != null) { if (!HEX.test(v.color)) throw new Error(at + 'color must look like #1e88e5.'); it.color = v.color.toLowerCase(); }
        if (v.fr != null) { if (typeof v.fr !== 'object' || Array.isArray(v.fr) || JSON.stringify(v.fr).length > 2000) throw new Error(at + 'fr must be a layout settings object.'); it.fr = JSON.parse(JSON.stringify(v.fr)); }
        if (!items.has(it.id)) { if (!it.unit) it.unit = 'LF'; if (!it.sec) it.sec = 'INTERIOR'; newItems++; items.add(it.id); } else chItems++;
        out.push({ t: 'item', v: it });
      } else if (o.t === 'shape') {
        const v = o.v || {}; if (!ID.test(String(v.id || ''))) throw new Error(at + 'shape needs an id.');
        const old = shapes.get(String(v.id));
        const s = { id: String(v.id), by: 'Claude' };
        if (!old || v.item != null) { if (!items.has(String(v.item))) throw new Error(at + 'item ' + v.item + ' does not exist (add it with an item op first).'); s.item = String(v.item); }
        if (!old || v.sheet != null) { if (!sheetIds.has(String(v.sheet))) throw new Error(at + 'sheet ' + v.sheet + ' is not a current sheet of this job.'); s.sheet = String(v.sheet); }
        if (!old || v.k != null) { if (!SHAPE_K.includes(v.k)) throw new Error(at + 'k must be ' + SHAPE_K.join(', ')); s.k = v.k; }
        const k = s.k || old.k;
        if (!old || v.p != null) { const p = v.p; const min = k === 'count' ? 2 : k === 'line' ? 4 : 6;
          if (!Array.isArray(p) || p.length % 2 || p.length < min || p.length > 4000 || !p.every(x => typeof x === 'number' && x >= 0 && x <= 1)) throw new Error(at + 'p must be ' + (min / 2) + '+ points as [x,y,...] from 0 to 1 of the sheet.'); s.p = p.slice(); }
        if (v.deduct != null) s.deduct = !!v.deduct;
        if (v.h != null) { if (!(+v.h > 0 && +v.h < 200)) throw new Error(at + 'h is feet.'); s.h = +v.h; }
        if (v.arc != null) s.arc = v.arc; // tidied by tkApply (tkArcClean), as in the app
        if (k === 'frame') { if (v.o != null) { if (!Array.isArray(v.o) || !v.o.every(x => Array.isArray(x) && x.every(n => typeof n === 'number' && n >= 0 && n <= 1))) throw new Error(at + 'o = openings, lists of 0-1 corners.'); s.o = v.o; }
          if (v.dir != null) { if (!['auto', 'edge', 'ang'].includes(v.dir)) throw new Error(at + 'dir must be auto, edge or ang.'); s.dir = v.dir; }
          if (v.edge != null) s.edge = Math.max(0, Math.floor(+v.edge) || 0); if (v.ang != null) s.ang = +v.ang || 0; }
        if (v.note != null) s.note = String(v.note).slice(0, 300);
        old ? chShapes++ : newShapes++;
        out.push({ t: 'shape', v: s });
      } else if (o.t === 'scale') {
        if (!sheetIds.has(String(o.sheet))) throw new Error(at + 'sheet ' + o.sheet + ' is not a current sheet of this job.');
        const v = o.v; if (!(+v.fpp > 0 && +v.fpp < 10)) throw new Error(at + 'scale v.fpp = feet per image pixel (use the sheet\'s printed scale and paper size).');
        out.push({ t: 'scale', sheet: String(o.sheet), v: clean({ fpp: +v.fpp, label: v.label ? String(v.label).slice(0, 60) : undefined, how: v.how ? String(v.how).slice(0, 20) : 'preset', by: 'Claude' }) }); scales++;
      } else throw new Error(at + 't must be item, shape or scale.');
    });
    return { ops: out, counts: { new_items: newItems, changed_items: chItems, new_marks: newShapes, changed_marks: chShapes, scales } };
  }
  const rowKey = r => r.sec + '|' + r.code + '|' + r.desc + '|' + r.unit + '|' + (r.h || '');
  function rowDiff(before, after) {
    const b = new Map(before.map(r => [rowKey(r), r.qty])), a2 = new Map(after.map(r => [rowKey(r), r.qty])), out = [];
    for (const r of after) { const q0 = b.get(rowKey(r)); if (q0 !== r.qty) out.push(clean({ section: r.sec, code: r.code, desc: r.desc, unit: r.unit, height_ft: r.h, qty_before: q0 == null ? 0 : q0, qty_after: r.qty })); }
    for (const r of before) if (!a2.has(rowKey(r))) out.push(clean({ section: r.sec, code: r.code, desc: r.desc, unit: r.unit, qty_before: r.qty, qty_after: 0 }));
    return out;
  }
  tool('set_takeoff', 'Add to a takeoff',
    'Add or change takeoff items, marks and sheet scales on a job or bid, with the same ops as the app\'s alphaTakeoff.apply: ' +
    '{t:"item",v:{id,code,desc,sec,unit:"LF"|"SF"|"EA",h,w,color,fr?}}, {t:"shape",v:{id,item,sheet,k:"line"|"poly"|"count"|"frame",p:[x,y,...] (0-1 of the sheet image),deduct?,arc?,h?,o?,dir?,edge?,ang?}}, {t:"scale",sheet,v:{fpp (feet per image pixel),label}}. ' +
    'Marks are saved as drawn by Claude. Removing items, marks or scales is not allowed, and Send to bid sheet stays in the app. confirm=false (default) shows the bid sheet rows that would change; confirm=true saves (merged with anyone else\'s edits, like the app).',
    { job_or_bid: ANY_ARG, ops: { type: 'array', description: 'The takeoff ops (see the tool description). Ids are yours to pick (letters, digits, - _; a UUID is fine); reuse an id to change that item / mark.', items: { type: 'object' } }, confirm: CONFIRM }, ['job_or_bid', 'ops'],
    async (a, ctx) => {
      const j = await findJob(ctx, a.job_or_bid, 'any');
      const [tk, sheets] = await Promise.all([takeoffData(ctx, j.id), currentSheets(ctx, j.id)]);
      const T = tidyOps(a.ops, tk.data, new Set(sheets.map(s => s.id)));
      const before = A.tkRows(tk.data, sheets), after = A.tkRows(A.tkApply(tk.data, T.ops), sheets);
      const plan = { summary: 'Takeoff on ' + j.name + ': ' + Object.entries(T.counts).filter(e => e[1]).map(e => e[1] + ' ' + e[0].replace('_', ' ')).join(', ') + '.', show: { changes: T.counts, bid_sheet_rows_that_change: rowDiff(before, after) } };
      if (!a.confirm) return preview(plan);
      for (let tries = 0; tries < 5; tries++) { // same save as the app's tkFlush: re-read, apply, write only if nobody saved in between
        const r = await rows(ctx.db.from('takeoffs').select('data,rev').eq('job_id', j.id).limit(1)), row = r[0];
        const nd = A.tkApply(row ? row.data : {}, T.ops), who = ctx.user.email || by(ctx);
        const res = row ? await ctx.db.from('takeoffs').update({ data: nd, rev: row.rev + 1, updated_at: isoNow(), updated_by: who }).eq('job_id', j.id).eq('rev', row.rev).select('rev')
          : await ctx.db.from('takeoffs').insert({ job_id: j.id, data: nd, rev: 1, updated_by: who }).select('rev');
        if (res.error && res.error.code !== '23505') throw new Error(res.error.message);
        if (!res.error && res.data && res.data.length) return done(plan, { rev: res.data[0].rev, rows: A.tkRows(nd, sheets).length, note: 'Anyone with this takeoff open sees it after their next save or reopening it.' });
      }
      throw new Error('Someone else is saving this takeoff. Try again in a moment. Nothing changed.');
    }, WD);

  /* ---------- draft_rfi_from_pin (no write) ---------- */
  tool('draft_rfi_from_pin', 'Draft an RFI from a pin',
    'Draft RFI text from a pin (an Issue or Question dropped on a plan sheet in the app): project, sheet, where on the sheet, the question and who raised it. Returns text only; nothing is saved or sent. Give the pin id, or the job plus words from the pin.',
    { job_or_bid: ANY_ARG, pin: textArg('The pin\'s id, or words from its text.'), to: textArg('Who the RFI is to (default: the job\'s GC).') }, ['job_or_bid', 'pin'],
    async (a, ctx) => {
      const j = await findJob(ctx, a.job_or_bid, 'any');
      const P = await rows(ctx.db.from('pins').select('*').eq('job_id', j.id));
      const k = String(a.pin).trim().toLowerCase();
      let m = P.filter(p => p.id === a.pin); if (!m.length) m = P.filter(p => String(p.text || '').toLowerCase().includes(k));
      if (!m.length) throw new Error('No pin on ' + j.name + ' matches "' + a.pin + '". Pins: ' + JSON.stringify(P.slice(0, 15).map(p => ({ id: p.id, kind: p.kind, text: str(p.text, 80) }))));
      if (m.length > 1) throw new Error(m.length + ' pins match. Use one id: ' + JSON.stringify(m.slice(0, 15).map(p => ({ id: p.id, kind: p.kind, text: str(p.text, 80) }))));
      const p = m[0], sh = (await rows(ctx.db.from('sheets').select('id,name').eq('id', p.sheet_id)))[0];
      const where = (+p.x >= 0 && +p.y >= 0) ? (p.x < .34 ? 'left' : p.x > .66 ? 'right' : 'center') + ' ' + (p.y < .34 ? 'top' : p.y > .66 ? 'bottom' : 'middle') + ' of the sheet (' + Math.round(p.x * 100) + '% across, ' + Math.round(p.y * 100) + '% down)' : '';
      const people = await officeList(ctx); const who = (people.find(o => o.user_id === p.user_id) || {}).name || '';
      const to = a.to || H.gcs(j) || 'General Contractor';
      const text = ['RFI DRAFT (not sent)', 'Project: ' + j.name, 'To: ' + to, 'From: Alpha Drywall' + (ctx.office.name ? ', ' + ctx.office.name : ''), 'Date: ' + ctx.today,
        'Subject: ' + str(String(p.text || 'Question').split(/[.\n?]/)[0], 80), '', 'Reference: sheet ' + (sh ? sh.name : '?') + (where ? ', ' + where : ''), '',
        'Question:', String(p.text || '').trim() || '(no text on the pin)', '', (p.photos && p.photos.length ? p.photos.length + ' photo(s) on the pin in Alpha Operations. ' : '') + 'Raised' + (who ? ' by ' + who : '') + (p.created_at ? ' on ' + String(p.created_at).slice(0, 10) : '') + '.',
        '', 'Please respond with direction or a clarification. Any added work will be priced as a change order.'].join('\n');
      return { pin: clean({ id: p.id, kind: p.kind, status: p.status }), sheet: sh ? sh.name : undefined, rfi_text: text, note: 'Text only. Nothing was saved or sent.' };
    });

  /* ---------- add_daily_report ---------- */
  tool('add_daily_report', 'Add a daily report',
    'Add a daily report to a job as you (the signed-in office user), for a day you have no report on yet: supervisor name, weather, work done, problems, subs\' progress, trade damage, workforce by trade, equipment and materials. Never emailed to the GC, never replaces an existing report. No signature or PDF is made: open it in the app and Save to make the PDF. confirm=false (default) previews.',
    { job: JOB_ARG, date: textArg('YYYY-MM-DD (default today).'), supervisor: textArg('Supervisor name on the report (default: you).', 60), weather: textArg('Weather.', 80),
      work: textArg('Work done.', 3000), problems: textArg('Problems / delays.', 3000), sub_progress: textArg('Other subs\' progress.', 3000), trade_damage: textArg('Damage by other trades.', 3000),
      workforce: { type: 'object', description: 'Head count by trade, e.g. {"Foreman":1,"Framer":4,"Drywall":2}.' },
      equipment: { type: 'array', description: 'Equipment rows, e.g. [{"text":"Scissor lift","qty":2}].', items: { type: 'object' } },
      materials: { type: 'array', description: 'Materials / deliveries rows, e.g. [{"text":"FBM delivery, 120 sheets 5/8 X"}].', items: { type: 'object' } }, confirm: CONFIRM }, ['job'],
    async (a, ctx) => {
      const j = await findJob(ctx, a.job, 'any'), d = day(a.date, 'date') || ctx.today;
      if (d > ctx.today) throw new Error('That date is in the future.');
      const wf = {}; for (const [k, v] of Object.entries(a.workforce || {})) { const n = Math.floor(Number(v)); if (!/^[A-Za-z ]{1,20}$/.test(k) || !(n >= 0 && n <= 500)) throw new Error('workforce must be like {"Framer":4}.'); if (n) wf[k] = n; }
      const row = clean({ job_id: j.id, user_id: ctx.user.id, date: d, name: String(a.supervisor || ctx.office.name || '').trim().slice(0, 60), crew: Object.values(wf).reduce((s, n) => s + n, 0) || undefined,
        weather: a.weather && String(a.weather).trim(), work: a.work && String(a.work).trim(), problems: a.problems && String(a.problems).trim(), sub_progress: a.sub_progress && String(a.sub_progress).trim(), trade_damage: a.trade_damage && String(a.trade_damage).trim(),
        workforce: Object.keys(wf).length ? wf : undefined, equipment: rowsArg(a.equipment, 'equipment'), materials: rowsArg(a.materials, 'materials') });
      if (!row.work && !row.problems && !row.materials) throw new Error('Say what work was done (or problems / materials).');
      row.send_gc = false; row.updated_at = isoNow();
      const ex = await rows(ctx.db.from('logs').select('id').eq('job_id', j.id).eq('user_id', ctx.user.id).eq('date', d).limit(1));
      const plan = { summary: 'Add a daily report for ' + j.name + ' on ' + d + ' as ' + row.name + '. Not emailed to the GC.', show: { row: Object.assign({}, row, { updated_at: undefined }) } };
      if (ex.length) throw new Error('You already have a report on ' + j.name + ' for ' + d + '. Change it in the app; the connector never replaces reports.');
      if (!a.confirm) return preview(plan);
      const r = await one(ctx.db.from('logs').insert(row).select('id').single());
      return done(plan, { report_id: r.id });
    }, W);

  /* ---------- add_change_order_note ---------- */
  tool('add_change_order_note', 'Log a change order note',
    'Log a change order note on a job or bid (shows in the job\'s notes in the app, marked as from Claude): CO number, description, amount and status. It only adds a note; it doesn\'t change the contract amount, billing or pay app. confirm=false (default) previews.',
    { job_or_bid: ANY_ARG, description: textArg('What changed (scope, location, cause).', 400), co_number: textArg('CO number, e.g. "3" (optional).', 20),
      amount: { type: 'number', description: 'Amount in dollars (optional; negative for a credit).' }, status: { type: 'string', enum: ['proposed', 'submitted', 'approved', 'rejected', 'pending'], description: 'Status (default proposed).' }, confirm: CONFIRM }, ['job_or_bid', 'description'],
    async (a, ctx) => {
      const j = await findJob(ctx, a.job_or_bid, 'any');
      if (a.amount != null && !(Math.abs(a.amount) < 1e8)) throw new Error('amount looks wrong.');
      const amt = a.amount == null ? '' : (a.amount < 0 ? '-$' : '$') + Math.abs(Math.round(a.amount * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const text = ('Change order' + (a.co_number ? ' #' + String(a.co_number).replace(/^#/, '') : '') + ' (' + (a.status || 'proposed') + ')' + (amt ? ' ' + amt : '') + ': ' + String(a.description).trim()).slice(0, 500);
      const note = { at: ctx.today, by: by(ctx), text };
      const plan = { summary: 'Add this note to ' + j.name + ': "' + text + '"', show: { note } };
      if (!a.confirm) return preview(plan);
      const cur = (await rows(ctx.db.from('jobs').select('id,bid_notes').eq('id', j.id)))[0];
      if (!cur) throw new Error('Could not read the job.');
      const arr = (Array.isArray(cur.bid_notes) ? cur.bid_notes : []).concat([note]); // append only, like the app's Add note
      await one(ctx.db.from('jobs').update({ bid_notes: arr }).eq('id', j.id).select('id'));
      ctx._jobs = null;
      return done(plan, { notes_on_job: arr.length });
    }, W);

  /* ---------- add_expense (the app's Expenses: table public.expenses, docs/expenses.sql) ---------- */
  const EXP_CATS = ['Gas', 'Materials', 'Meals', 'Lodging', 'Tools', 'Other'];
  tool('add_expense', 'Add an expense',
    'Turn in an expense for yourself in Alpha Operations\' Expenses, like the app\'s receipt form: date, amount, vendor, category (Gas, Materials, Meals, Lodging, Tools, Other), paid with the company card or your own money, job, note. ' +
    'No receipt photo is attached (add it in the app if needed). It shows under your name; you can change it in the app for 7 days. confirm=false (default) previews.',
    { date: textArg('YYYY-MM-DD (default today).'), amount: { type: 'number', description: 'Dollars, more than 0 and up to 50,000, e.g. 123.45.' }, vendor: textArg('Who was paid (e.g. FBM, LKL, Maverik).', 80),
      category: { type: 'string', enum: EXP_CATS, description: 'Category.' }, paid_with: { type: 'string', enum: ['card', 'own'], description: '"card" = company card (default), "own" = your own money (to be paid back).' },
      job: { type: 'string', description: 'The job it\'s for (optional): id, number or part of the name.' }, note: textArg('Note (optional).', 500), confirm: CONFIRM }, ['amount', 'vendor', 'category'],
    async (a, ctx) => {
      if (!(a.amount > 0 && a.amount <= 50000)) throw new Error('amount must be more than 0 and at most 50,000.');
      const d = day(a.date, 'date') || ctx.today; if (d > ctx.today) throw new Error('That date is in the future.');
      const vendor = String(a.vendor).trim().slice(0, 80); if (!vendor) throw new Error('Missing vendor.');
      const j = a.job ? await findJob(ctx, a.job, 'job') : null;
      // user_id, created_at and updated_at are set by the database (expenses_stamp trigger) from the caller's login
      const row = { user_name: String(ctx.office.name || '').slice(0, 60), date: d, amount: Math.round(a.amount * 100) / 100, vendor, category: a.category, paid_with: a.paid_with || 'card',
        job_id: j ? j.id : null, job_name: j ? String(j.name || '').slice(0, 160) : '', note: a.note ? String(a.note).trim().slice(0, 500) : '' };
      const plan = { summary: 'Turn in $' + row.amount.toFixed(2) + ' at ' + vendor + ' (' + row.category + ', ' + (row.paid_with === 'own' ? 'own money' : 'company card') + ') on ' + d + (j ? ' for ' + j.name : '') + ' as ' + (row.user_name || 'you') + '.', show: { row } };
      if (!a.confirm) return preview(plan);
      const r = await ctx.db.from('expenses').insert(row).select('id').single();
      if (r.error) throw new Error(/expenses/.test(r.error.message) && /exist|schema cache/.test(r.error.message) ? 'Expenses is not set up in the database yet (run docs/expenses.sql). Nothing saved.' : r.error.message);
      return done(plan, { expense_id: r.data.id });
    }, W);
}
