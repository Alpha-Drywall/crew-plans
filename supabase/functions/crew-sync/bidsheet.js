/* supabase/functions/crew-sync/bidsheet.js: find a bid's / job's BID SHEET in its SharePoint folder (crew-sync action bid_sheet, office only, read only).
   Used by the takeoff's "Open bid sheet" button: the app opens the returned link (Excel Online) in a new tab. Nothing here writes to SharePoint.
   Where it looks: the job folder (the same one Send to bid sheet, Add plans from job folder and job files use: resolvePlanFolder in index.ts),
   then any folder in it with BID in its name (BID DOCS, BID SHEET ...), like the MASTER QUOTES read. Newest BID SHEET .xlsx / .xlsm wins;
   templates and the "ORIGINAL BID" copy are skipped (same rule as pickBidSheet in index.ts). A sheet named after the job folder wins over other copies.
   Loading
     Deno (crew-sync/index.ts: import './bidsheet.js')  -> globalThis.BidSheet
     Node / tests (require)                              -> module.exports
   g = the Graph helper from index.ts (drive, req); folder = { id, path, webUrl } from resolvePlanFolder; fail(code, message, status) makes the error to throw. */
(function () {
  const isSheet = (f) => !!(f && f.file && /\.xls[xm]$/i.test(f.name) && /bid\s*sheet/i.test(f.name) && !/template|original/i.test(f.name));
  const norm = (x) => String(x || '').toUpperCase().replace(/^\d+\s*-\s*/, '').replace(/[^A-Z0-9]+/g, ' ').trim();
  /** the sheet for this job: one named after the job folder first (a folder can also hold a copy like "ROB NEW BID SHEET 2026"), then the newest */
  const newest = (list, job) => {
    const all = list.filter(isSheet).sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1)), w = norm(job);
    return (w && all.find((f) => norm(f.name).startsWith(w))) || all[0] || null;
  };
  async function kids(g, id) {
    const dr = await g.drive(); const out = [];
    let url = `/drives/${dr}/items/${id}/children?$select=id,name,folder,file,webUrl,lastModifiedDateTime&$top=999`;
    while (url) { const j = await g.req('GET', url); out.push(...((j && j.value) || [])); url = (j && j['@odata.nextLink']) || null; }
    return out;
  }
  async function find(g, folder, fail) {
    const top = await kids(g, folder.id);
    const job = String(folder.path || '').split('/').pop();
    let f = newest(top, job), where = '';
    if (!f) {
      for (const d of top.filter((x) => x.folder && /bid/i.test(x.name)).slice(0, 6)) {
        f = newest(await kids(g, d.id), job); if (f) { where = d.name; break; }
      }
    }
    if (!f) throw Object.assign(fail('no_sheet', `No BID SHEET .xlsx in ${folder.path}.`, 404), { folder_url: folder.webUrl || '' });
    return { file: f.name, url: f.webUrl || '', modified: f.lastModifiedDateTime || null, sub: where, folder: folder.path, folder_url: folder.webUrl || '' };
  }
  /* A bid folder that is no longer straight under BID TRANSFER (Ken, Dec 9): old bids get moved into "XXX KEN'S REVIEWED JOBS/2024/<name>"
     (or ROB'S / JOSH'S, with or without a year folder, sometimes with " REVIEWED" added to the name), and awarded or finished jobs live in
     "<no>-<name>" at the top of Shared Documents or in "X COMPLETED JOBS". moved() finds such a folder: by job number first (exact),
     then by name in the reviewed folders. null = not found. Read only. */
  const mNorm = (x) => norm(x).replace(/\s+REVIEWED$/, '').trim();
  const nameHit = (list, want) => { const w = mNorm(want); if (!w) return null; const f = list.filter((x) => x.folder);
    return f.find((x) => mNorm(x.name) === w) || f.find((x) => { const n = mNorm(x.name); return n.length > 6 && (n.startsWith(w) || w.startsWith(n)); }) || null; };
  async function kidsAt(g, encPath, path) {
    const dr = await g.drive();
    let it = null; try { it = await g.req('GET', `/drives/${dr}/root:/${encPath(path)}?$select=id,name,folder`); } catch (e) { return []; }
    return it && it.folder ? (await kids(g, it.id)).map((x) => Object.assign({ path: path + '/' + x.name }, x)) : [];
  }
  async function moved(g, encPath, base, name, jobNo) {
    if (jobNo) {
      const re = new RegExp('^0*' + jobNo + '\\s*-');
      for (const top of ['', 'X COMPLETED JOBS']) {
        const list = top ? await kidsAt(g, encPath, top) : (await kids(g, 'root')).map((x) => Object.assign({ path: x.name }, x));
        const hit = list.find((x) => x.folder && re.test(x.name)); if (hit) return hit.path;
      }
    }
    if (!name) return null;
    const owners = (await kidsAt(g, encPath, base)).filter((x) => x.folder && /^X{2,}\s/i.test(x.name));
    for (const o of owners) {
      const inside = await kidsAt(g, encPath, o.path);
      let hit = nameHit(inside.filter((x) => !/^\d{4}$/.test(x.name)), name); if (hit) return hit.path;
      for (const y of inside.filter((x) => x.folder && /^\d{4}$/.test(x.name)).sort((a, b) => (a.name < b.name ? 1 : -1))) {
        hit = nameHit(await kidsAt(g, encPath, y.path), name); if (hit) return hit.path;
      }
    }
    return null;
  }
  const api = { isSheet, newest, find, moved, nameHit };
  globalThis.BidSheet = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
