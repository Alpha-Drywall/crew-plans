/* supabase/functions/crew-sync/talks.js: filing toolbox talks (public.safety_talks, docs/toolbox-talks.sql).
   PURE LOGIC: no network, no database. Same input -> same output.
   Loading
     Deno (crew-sync/index.ts: import './talks.js')  -> globalThis.Talks
     Node / tests (require)                           -> module.exports
   What happens to a saved talk, done by crew-sync action 'reports' (the app nudges it after Save) and the nightly 'all':
     1. its PDF is copied to  <job folder>/Safety/Toolbox Talks/Toolbox Talk – 12-9-2026 – Ladders – 331 NORDIC VALLEY – Juan.pdf
     2. when send_gc is on, the GC email on the job gets the PDF, from the daily report address.
   Status (filed_at, sent_at, file_error, file_tries) lives on the talk row; 6 failed tries and it stops (shown in the app). */
(function () {
  const SUB = 'Safety/Toolbox Talks';
  const BAD = /["*:<>?\/\\|#%\u0000-\u001f]/g;
  const TITLES = { silica: 'Silica dust', ladders: 'Ladders', scissor: 'Scissor lifts', stilts: 'Stilts', lifting: 'Lifting and carrying board',
    stacking: 'Stacking drywall', knives: 'Utility knives and hand cuts', metalcut: 'Cutting metal studs and track', pat: 'Powder-actuated tools',
    cords: 'Power tools and cords', edges: 'Open edges and floor holes', housekeeping: 'Housekeeping', eyes: 'Eyes and ears', heat: 'Heat', cold: 'Cold',
    sds: 'Chemicals and Safety Data Sheets', overhead: 'Overhead work and ceilings', deliveries: 'Deliveries and boom trucks', ppe: 'Personal protective gear',
    report: 'Report every injury and near miss' };
  /** English title of a talk (the file name is always English so the folder sorts the same for everyone). */
  function talkTitle(t) { return TITLES[t && t.topic] || String((t && t.title) || 'Toolbox talk').trim() || 'Toolbox talk'; }
  function talkNames(t, job) {
    const [y, m, d] = String(t.date).split('-');
    const jobT = String(job.name).replace(/\s*[-–]\s*/, ' ').replace(/\s+/g, ' ').trim();
    const who = String(t.leader || 'Foreman').trim() || 'Foreman';
    const title = talkTitle(t), crew = Array.isArray(t.crew) ? t.crew : [], signed = crew.filter((c) => c && c.sig).length;
    const subject = `Toolbox Talk – ${+m}/${+d}/${y} – ${title} – ${jobT}`;
    const file = `Toolbox Talk – ${+m}-${+d}-${y} – ${title} – ${jobT} – ${who}`.replace(BAD, '').slice(0, 180) + '.pdf';
    const body = `Attached is the toolbox talk "${title}" for ${jobT}, ${+m}/${+d}/${y}, given by ${who}. ${signed} of ${crew.length} crew members signed.`; // the Alpha signature is added when it is sent (mailsig.js)
    return { subject, file, body, folder: SUB, jobT, who, title };
  }
  /** Does this talk still need filing or the GC email? */
  function talkTodo(t) { return !!(t && t.pdf_path && Number(t.file_tries || 0) < 6 && (!t.filed_at || (t.send_gc && !t.sent_at))); }
  const api = { SUB, TITLES, talkTitle, talkNames, talkTodo };
  globalThis.Talks = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
