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
  const api = { isSheet, newest, find };
  globalThis.BidSheet = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
