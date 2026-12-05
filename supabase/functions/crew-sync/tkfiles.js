/* supabase/functions/crew-sync/tkfiles.js: takeoff job files in the job's SharePoint folder (crew-sync actions takeoff_file_save / _list / _get, office only).
   The app's "Download job file" saves the takeoff (one .json, kind 'takeoff') into <job folder>/TAKEOFF FILES; "Load job file" lists and reads them back.
   The job folder is the same one Send to bid sheet and Add plans from job folder use (resolvePlanFolder in index.ts).
   A same-named file is never overwritten: SharePoint gives the new one another name. Only .json files in TAKEOFF FILES can be read back.
   Loading
     Deno (crew-sync/index.ts: import './tkfiles.js')  -> globalThis.TkFiles
     Node / tests (require)                             -> module.exports
   g = the Graph helper from index.ts (drive, req, children, download, encPath given separately); fail(code, message, status) makes the error to throw. */
(function () {
  const SUB = 'TAKEOFF FILES', MAX = 15 * 1048576;
  /** a safe file name, always .json */
  function fileName(n) {
    return (String(n || '').replace(/[\\/:*?"<>|#%]+/g, '-').replace(/\s+/g, ' ').trim().replace(/\.json$/i, '').slice(0, 120) || 'TAKEOFF') + '.json';
  }
  async function run(g, encPath, fail, folder, action, body) {
    const dr = await g.drive(), sub = folder.path + '/' + SUB;
    if (action === 'takeoff_file_save') {
      const text = String((body && body.text) || '');
      if (!text || text.length > MAX) throw fail('bad_file', 'The takeoff file is empty or too big.', 400);
      let j = null; try { j = JSON.parse(text); } catch (e) { j = null; }
      if (!j || j.kind !== 'takeoff') throw fail('bad_file', 'That is not a takeoff job file.', 400);
      const it = await g.req('PUT', '/drives/' + dr + '/root:/' + encPath(sub + '/' + fileName(body.name)) + ':/content?@microsoft.graph.conflictBehavior=rename',
        new TextEncoder().encode(text), { 'Content-Type': 'application/json' });
      return { name: it && it.name, web_url: it && it.webUrl, path: sub };
    }
    let list = [];
    try { list = await g.children(sub); } catch (e) { if (!/-> 404/.test(String((e && e.message) || e))) throw e; }
    const files = list.filter((x) => x.file && /\.json$/i.test(x.name)).map((x) => ({ id: x.id, name: x.name, lastModified: x.lastModifiedDateTime || null }))
      .sort((a, b) => String(b.lastModified || '').localeCompare(String(a.lastModified || '')));
    if (action === 'takeoff_file_list') return { path: sub, files };
    if (action === 'takeoff_file_get') {
      const f = files.find((x) => x.id === String((body && body.item_id) || ''));
      if (!f) throw fail('no_file', "That file is not in the job folder's TAKEOFF FILES folder.", 404);
      return { name: f.name, text: new TextDecoder().decode(await g.download(f.id)) };
    }
    throw fail('bad_action', 'Unknown takeoff file action.', 400);
  }
  const api = { SUB, MAX, fileName, run };
  globalThis.TkFiles = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
