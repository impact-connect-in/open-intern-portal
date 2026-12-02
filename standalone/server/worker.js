// Open Intern Portal: standalone server for Cloudflare Workers + D1.
// Same API as the WordPress plugin. Settings come from wrangler.toml [vars] and secrets.
const TB = (env, n) => String(env.TABLE_PREFIX || '').replace(/[^a-z0-9_]/gi, '') + n;
const SEC = 1000, HOUR = 3600, DAY = 86400;
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const ok = (x = {}) => ({ ok: true, ...x });
const fail = (m) => ({ ok: false, message: m });
const today = (off = 0) => new Date(Date.now() + off * SEC).toISOString().slice(0, 10);
const t = (v, n) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const key = (k) => String(k).toLowerCase().replace(/[^a-z0-9_-]/g, '');
const email = (v) => { const e = String(v ?? '').trim().toLowerCase(); return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(e) && e.length < 190 ? e : ''; };
const https = (v) => { try { const u = new URL(String(v ?? '').trim()); return u.protocol === 'https:' ? u.toString() : ''; } catch (e) { return ''; } };
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const uid = (p) => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'; let s = p; for (let i = 0; i < 8; i++) s += c[rnd(c.length)]; return s; };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hash(env, v) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.SECRET || 'change-me'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(v)));
}
const FB_DEFAULT = [['onboard', 'How was your onboarding?', 'Think about signing in, the agreement and finding your work. How did it feel?'], ['culture', 'How do you find the work culture here?', ''], ['first', 'How was your first experience of the work?', ''], ['time', 'How long did it take you to understand and complete your first task? Why did it take that long?', ''], ['reduce', 'Can that time be reduced? If yes, how?', ''], ['stuck', 'Did you get stuck anywhere? If yes, what helped you?', ''], ['better', 'What is one thing we can do better for the next interns?', '']];
const TEST_DEFAULT = {
  1: ['List the areas or tasks you have worked on so far. Check your work log.', 'Pick one problem or challenge you faced. What was it and how did you handle it?', 'From memory, write the standard checks or steps you follow on every task.', 'Pick one day from your work log. What did you do that day and what did you find?', 'What will you work on next, and how will you do it better?'],
  2: ['Summarise your whole internship in 5 to 8 lines.', 'List the 3 most useful things you delivered. Why does each one matter?', 'Which of your suggestions was used? How do you know?', 'Pick one day from your work log. What did you learn from it?', 'If the next intern repeats your work, what should they do differently?', 'What did this internship teach you about real work? Please be honest.'],
};
function jsonEnv(v, d) { try { const j = JSON.parse(v); return j && typeof j === 'object' ? j : d; } catch { return d; } }
function ovr(env) { return env.__c && typeof env.__c === 'object' ? env.__c : {}; }
async function loadContent(env) { try { env.__c = JSON.parse((await kvGet(env, 'content')) || '{}') || {}; } catch (e) { env.__c = {}; } }
function fbQs(env) { const o = ovr(env).feedback; if (Array.isArray(o) && o.length) return o; return fbQs0(env); }
function fbQs0(env) { const j = jsonEnv(env.FEEDBACK_QUESTIONS, null); return Array.isArray(j) && j.length ? j.slice(0, 12).map((x, i) => (Array.isArray(x) ? [t(x[0] || 'q' + i, 20), t(x[1], 300), t(x[2] || '', 300)] : ['q' + i, t(x, 300), ''])).filter((x) => x[1]) : FB_DEFAULT; }
function testHours(env) { const o = ovr(env).tests; if (o && Array.isArray(o.hours) && o.hours.length === 2) return o.hours; return testHours0(env); }
function testHours0(env) { const a = String(env.TEST_HOURS || '60,120').split(/[\s,]+/).map(Number).filter((n) => n > 0).slice(0, 2); return a.length ? a : [60, 120]; }
function testQs(env, n) { const o = ovr(env).tests; if (o && Array.isArray(o[n]) && o[n].length) return o[n]; return testQs0(env, n); }
function testQs0(env, n) { const j = jsonEnv(env.TEST_QUESTIONS, {}); const l = Array.isArray(j[n]) ? j[n].map((q) => t(q, 300)).filter(Boolean).slice(0, 10) : []; return l.length ? l : TEST_DEFAULT[n]; }
const sumHrs = (s) => (s.updates || []).reduce((a, u) => a + Number(u.hrs || 0), 0);
/* Quiz: replaceable sample. Override with QUIZ_QUESTIONS and QUIZ_GUIDE (JSON) in your own settings. */
const QUIZ_DEFAULT = {"guide": [{"t": "1. Logging your work", "p": "Log your work on the day you do it. Each entry has a date, the hours (1 to 12), a short title, what you did, and a proof link. Do not log a future date. If you made a mistake, edit the entry instead of adding a second one for the same day."}, {"t": "2. Proof and honesty", "p": "Proof must be a link the reviewer can open, such as a shared document, a page you worked on or a folder of your output. Log only the hours you really worked. Never copy someone else's work as your own. If you are stuck, say so early."}, {"t": "3. Communication", "p": "Use the comment box in the portal or the official support email for questions. Reply to reviewer comments within two working days. Be polite and specific. Tell your reviewer before a long gap in your work."}, {"t": "4. Privacy and safety", "p": "Never share your login code with anyone. Do not put other people's phone numbers, ID numbers or private details in your proof or reports. Do not upload identity documents to the portal. Log out on shared devices."}, {"t": "5. Reports and your college", "p": "When your hours are complete you write a short project report with a link, a summary and what you learned. Your college reviews it and may give marks. The organisation then approves it and issues your certificate. Your college can see your work log and test reports."}], "qs": [{"q": "What goes into every work log entry?", "o": ["Only a title", "Date, hours, title, what you did and a proof link", "A photo of yourself"], "a": 1, "g": "1. Logging your work"}, {"q": "Can you log a date in the future?", "o": ["Yes, to save time", "Only on weekends", "No"], "a": 2, "g": "1. Logging your work"}, {"q": "You made a mistake in an entry. What do you do?", "o": ["Edit that entry", "Add a second entry for the same day", "Ignore it"], "a": 0, "g": "1. Logging your work"}, {"q": "How many hours can one entry carry?", "o": ["1 to 12", "Any number", "Exactly 8"], "a": 0, "g": "1. Logging your work"}, {"q": "What makes a good proof link?", "o": ["A link the reviewer can open and see your output", "A link to a random website", "No link is needed"], "a": 0, "g": "2. Proof and honesty"}, {"q": "How many hours should you log?", "o": ["More than you worked, to finish early", "Only the hours you really worked", "The same every day"], "a": 1, "g": "2. Proof and honesty"}, {"q": "You find useful text online. What do you do?", "o": ["Paste it as your own work", "Use it only with a clear credit and your own words", "Delete your log"], "a": 1, "g": "2. Proof and honesty"}, {"q": "You are stuck on a task for two days. What is best?", "o": ["Say so early and ask for help", "Stay silent", "Stop logging"], "a": 0, "g": "2. Proof and honesty"}, {"q": "Where should you ask questions?", "o": ["The portal comment box or the official support email", "Any personal social media chat", "Nowhere"], "a": 0, "g": "3. Communication"}, {"q": "How soon should you reply to a reviewer comment?", "o": ["Within two working days", "After a month", "Never"], "a": 0, "g": "3. Communication"}, {"q": "You will be away for a week. What do you do?", "o": ["Tell your reviewer before the gap", "Say nothing", "Log fake hours"], "a": 0, "g": "3. Communication"}, {"q": "A good message to a reviewer is:", "o": ["Polite and specific", "Angry", "One word"], "a": 0, "g": "3. Communication"}, {"q": "A friend asks for your login code. You:", "o": ["Share it", "Never share it", "Share half of it"], "a": 1, "g": "4. Privacy and safety"}, {"q": "Can you put other people's phone numbers in your proof?", "o": ["Yes", "Only on Fridays", "No"], "a": 2, "g": "4. Privacy and safety"}, {"q": "Should you upload identity documents to the portal?", "o": ["Yes, always", "No", "Only your college ID"], "a": 1, "g": "4. Privacy and safety"}, {"q": "You finished on a shared computer. What now?", "o": ["Log out", "Leave it open", "Share the code"], "a": 0, "g": "4. Privacy and safety"}, {"q": "What does the project report need?", "o": ["A link, a summary and what you learned", "Only a title", "A photo"], "a": 0, "g": "5. Reports and your college"}, {"q": "Who reviews your report first?", "o": ["Your college", "A stranger", "Nobody"], "a": 0, "g": "5. Reports and your college"}, {"q": "What can your college see?", "o": ["Your work log and test reports", "Your private messages", "Your bank details"], "a": 0, "g": "5. Reports and your college"}, {"q": "When do you get your certificate?", "o": ["After the college and the organisation both approve your report", "On day one", "Never"], "a": 0, "g": "5. Reports and your college"}]};
function quizDef(env) {
  const o = ovr(env).quiz;
  if (o && Array.isArray(o.qs) && o.qs.length) { const z = quizDef0(env); return { ...z, qs: o.qs, guide: Array.isArray(o.guide) ? o.guide : z.guide, pass: Math.min(o.qs.length, Math.max(1, o.pass || z.pass)) }; }
  return quizDef0(env);
}
function quizDef0(env) {
  const g = jsonEnv(env.QUIZ_GUIDE, null), q = jsonEnv(env.QUIZ_QUESTIONS, null);
  const qs = Array.isArray(q) && q.length ? q.slice(0, 50).filter((x) => x && Array.isArray(x.o) && x.o.length >= 2 && Number.isInteger(x.a) && x.a >= 0 && x.a < x.o.length).map((x) => ({ q: t(x.q, 300), o: x.o.slice(0, 5).map((o) => t(o, 200)), a: x.a, g: t(x.g || '', 120) })) : QUIZ_DEFAULT.qs;
  const guide = Array.isArray(g) && g.length ? g.slice(0, 20).map((x) => ({ t: t(x.t, 120), p: t(x.p, 2000) })) : QUIZ_DEFAULT.guide;
  const pass = Math.min(qs.length, Math.max(1, parseInt(env.QUIZ_PASS || '16', 10) || 16));
  const on = String(env.QUIZ_REQUIRED || 'yes').toLowerCase() !== 'no';
  const exempt = String(env.QUIZ_EXEMPT_IDS || '').split(/[\s,]+/).filter(Boolean);
  return { qs, guide, pass, on, exempt };
}
function effContent(env) { const z = quizDef(env); return { quiz: { pass: z.pass, guide: z.guide, qs: z.qs }, feedback: fbQs(env), tests: { hours: testHours(env), 1: testQs(env, 1), 2: testQs(env, 2) } }; }
function cleanContent(c) {
  const out = {}; c = c && typeof c === 'object' ? c : {};
  if (c.quiz && Array.isArray(c.quiz.qs)) {
    const qs = c.quiz.qs.slice(0, 50).map((x) => ({ q: t(x && x.q, 300), o: (Array.isArray(x && x.o) ? x.o : []).slice(0, 5).map((o) => t(o, 200)).filter(Boolean), a: Number(x && x.a), g: t((x && x.g) || '', 120) })).filter((x) => x.q);
    for (const x of qs) if (x.o.length < 2 || !Number.isInteger(x.a) || x.a < 0 || x.a >= x.o.length) return { error: 'Each question needs 2 to 5 options and one correct answer.' };
    if (qs.length) { const guide = (Array.isArray(c.quiz.guide) ? c.quiz.guide : []).slice(0, 20).map((x) => ({ t: t(x && x.t, 120), p: t(x && x.p, 2000) })).filter((x) => x.t || x.p); out.quiz = { pass: Math.min(qs.length, Math.max(1, parseInt(c.quiz.pass, 10) || 1)), guide, qs }; }
  }
  if (Array.isArray(c.feedback)) { const f = c.feedback.slice(0, 12).map((x, i) => [t(x && x[0], 20) || 'k' + i, t(x && x[1], 300), t((x && x[2]) || '', 300)]).filter((x) => x[1]); if (f.length) out.feedback = f; }
  if (c.tests && typeof c.tests === 'object') {
    const h = (Array.isArray(c.tests.hours) ? c.tests.hours : []).map((n) => parseInt(n, 10));
    const l1 = (Array.isArray(c.tests[1]) ? c.tests[1] : []).slice(0, 10).map((q) => t(q, 300)).filter(Boolean), l2 = (Array.isArray(c.tests[2]) ? c.tests[2] : []).slice(0, 10).map((q) => t(q, 300)).filter(Boolean);
    if (h.length === 2 && h[0] > 0 && h[1] > h[0] && h[1] <= 1000 && l1.length && l2.length) out.tests = { hours: h, 1: l1, 2: l2 }; else if (h.length) return { error: 'Test hours must be two numbers, the second larger than the first, and each test needs questions.' };
  }
  return { out };
}
const quizOk = (env, s) => { const z = quizDef(env); return !z.on || !!(s.quiz && s.quiz.pass) || z.exempt.includes(s.id); };
const cfg = (env) => ({
  org: env.ORG_NAME || 'Your Organisation', short: env.ORG_SHORT || env.ORG_NAME || 'Your Organisation',
  support: env.SUPPORT_EMAIL || '', admins: String(env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,]+/).filter(Boolean),
  hpc: parseInt(env.HOURS_PER_CREDIT || '30', 10), target: parseInt(env.TARGET_HOURS || '90', 10),
});
function publicConfig(env) {
  const c = cfg(env); const o = {
    orgName: c.org, orgShort: c.short, supportEmail: c.support, logoUrl: env.LOGO_URL || '', about: env.ABOUT || '', programmes: env.PROGRAMMES || '',
    primaryColor: env.PRIMARY_COLOR || '#0b6aa2', theme: env.THEME || 'auto', handbookUrl: env.HANDBOOK_URL || '', handbookTitle: env.HANDBOOK_TITLE || '',
    handbookLine: env.HANDBOOK_LINE || '', agreementText: env.AGREEMENT_TEXT || '', targetHours: c.target, hoursPerCredit: c.hpc, quiz: (() => { const z = quizDef(env); return { on: z.on, pass: z.pass, guide: z.guide, qs: z.qs.map((x) => ({ q: x.q, o: x.o, g: x.g })) }; })(), feedbackQuestions: fbQs(env), testHours: testHours(env), testQuestions: { 1: testQs(env, 1), 2: testQs(env, 2) },
  };
  if (env.APPLY_FIELDS) { try { o.applyFields = JSON.parse(env.APPLY_FIELDS); } catch (e) { /* ignore bad JSON */ } }
  if (o.theme === 'auto') delete o.theme;
  return o;
}

/* ---------- database helpers ---------- */
const row = (r) => { let d = {}; try { d = JSON.parse(r.data) || {}; } catch (e) { /* keep empty */ } d.id = r.id; return d; };
async function get(env, id) { if (!id) return null; const r = await env.DB.prepare(`SELECT * FROM ${TB(env, 'records')} WHERE id=?`).bind(id).first(); return r ? row(r) : null; }
async function find(env, kind, em = null, college = null) {
  let q = `SELECT * FROM ${TB(env, 'records')} WHERE kind=?`; const a = [kind];
  if (em !== null) { q += ' AND email=?'; a.push(em.toLowerCase()); }
  if (college !== null) { q += ' AND college_id=?'; a.push(college); }
  q += ' ORDER BY created ASC LIMIT 2000';
  return (await env.DB.prepare(q).bind(...a).all()).results.map(row);
}
async function put(env, id, kind, em, college, data, isNew = false) {
  const d = { ...data }; delete d.id; const js = JSON.stringify(d);
  if (isNew) await env.DB.prepare(`INSERT INTO ${TB(env, 'records')} (id,kind,email,college_id,data,created) VALUES (?,?,?,?,?,?)`).bind(id, kind, (em || '').toLowerCase(), college || '', js, new Date().toISOString()).run();
  else await env.DB.prepare(`UPDATE ${TB(env, 'records')} SET email=?,college_id=?,data=? WHERE id=?`).bind((em || '').toLowerCase(), college || '', js, id).run();
}
async function kvGet(env, k) { const r = await env.DB.prepare(`SELECT v,exp FROM ${TB(env, 'kv')} WHERE k=?`).bind(k).first(); if (!r) return null; if (r.exp && r.exp < Date.now() / 1000) return null; return r.v; }
async function kvSet(env, k, v, ttl = 0) { await env.DB.prepare(`INSERT INTO ${TB(env, 'kv')} (k,v,exp) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, exp=excluded.exp`).bind(k, String(v), ttl ? Math.floor(Date.now() / 1000) + ttl : 0).run(); }
async function limit(env, k, max, secs) {
  const kk = 'rl:' + (await hash(env, k)); const n = parseInt((await kvGet(env, kk)) || '0', 10);
  if (n >= max) return false;
  const r = await env.DB.prepare(`SELECT exp FROM ${TB(env, 'kv')} WHERE k=?`).bind(kk).first();
  const exp = r && r.exp > Date.now() / 1000 ? r.exp : Math.floor(Date.now() / 1000) + secs;
  await env.DB.prepare(`INSERT INTO ${TB(env, 'kv')} (k,v,exp) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, exp=excluded.exp`).bind(kk, String(n + 1), exp).run();
  return true;
}

/* ---------- mail: any free mail API with your own sender ---------- */
async function mailStats(env) { try { return JSON.parse((await kvGet(env, 'mail_stats')) || '') || { sent: 0, failed: 0, last_fail: null }; } catch (e) { return { sent: 0, failed: 0, last_fail: null }; } }
const RT = (env) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.MAIL_REPLY_TO || '') ? env.MAIL_REPLY_TO : '');
async function mail(env, to, subject, body) {
  const st = await mailStats(env); let good = false, why = '';
  try {
    const p = (env.MAIL_PROVIDER || '').toLowerCase(), from = env.MAIL_FROM || '', fromName = env.MAIL_FROM_NAME || cfg(env).org;
    if (!to) { why = 'no recipient'; }
    else if (p === 'log' && env.ALLOW_LOG_MAIL === 'yes') { await env.DB.prepare(`INSERT INTO ${TB(env, 'maillog')} (at,to_addr,subject,body) VALUES (?,?,?,?)`).bind(new Date().toISOString(), to, subject, body).run(); good = true; }
    else if (!env.MAIL_API_KEY || !from) { why = 'mail is not set up (MAIL_PROVIDER, MAIL_API_KEY, MAIL_FROM)'; }
    else if (p === 'resend') {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + env.MAIL_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: fromName + ' <' + from + '>', to: [to], subject, ...(RT(env) ? { reply_to: RT(env) } : {}), text: body }) });
      good = r.ok; if (!good) why = 'HTTP ' + r.status;
    } else if (p === 'brevo') {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.MAIL_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ sender: { email: from, name: fromName }, to: [{ email: to }], subject, ...(RT(env) ? { replyTo: { email: RT(env) } } : {}), textContent: body }) });
      good = r.ok; if (!good) why = 'HTTP ' + r.status;
    } else if (p === 'mailersend') {
      const r = await fetch('https://api.mailersend.com/v1/email', { method: 'POST', headers: { authorization: 'Bearer ' + env.MAIL_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: { email: from, name: fromName }, to: [{ email: to }], ...(RT(env) ? { reply_to: { email: RT(env) } } : {}), subject, text: body }) });
      good = r.ok; if (!good) why = 'HTTP ' + r.status;
    } else { why = 'unknown MAIL_PROVIDER'; }
  } catch (e) { why = 'network error'; }
  if (good) st.sent++; else { st.failed++; st.last_fail = { at: new Date().toISOString().slice(0, 16).replace('T', ' '), to, subject, why }; }
  await kvSet(env, 'mail_stats', JSON.stringify(st));
  return good;
}

/* ---------- sessions ---------- */
async function session(env, req) {
  const h = req.headers.get('authorization') || '';
  if (!/^bearer /i.test(h)) return null;
  const tok = h.slice(7).trim();
  const r = await env.DB.prepare(`SELECT * FROM ${TB(env, 'auth')} WHERE kind='token' AND hash=? AND expires>?`).bind(await hash(env, tok), Math.floor(Date.now() / 1000)).first();
  return r ? { role: r.role, id: r.ref, email: r.email } : null;
}
async function who(env, em, role, cid) {
  if (role === 'admin') return cfg(env).admins.includes(em) ? em : '';
  if (role === 'intern') { const x = await find(env, 'student', em); return x.length ? x[0].id : ''; }
  if (role === 'college') {
    for (const c of await find(env, 'college')) {
      const ems = (c.emails || []).map((e) => String(e).toLowerCase()); ems.push(String(c.email || '').toLowerCase());
      if (c.suspended) continue;
      if (cid && c.cid && c.cid === cid && ems.includes(em)) return c.id;
    }
  }
  return '';
}
const clientIp = (req) => req.headers.get('cf-connecting-ip') || '';

/* ---------- public routes ---------- */
async function apply(env, req, p) {
  if (!(await limit(env, 'apply' + clientIp(req), 5, HOUR))) return fail('Too many tries. Please try again in an hour.');
  const em = email(p.email), name = t(p.name, 80);
  if (!em || name.length < 3) return fail('Enter your full name and a valid email.');
  if ((await find(env, 'student', em)).length) return fail('This email has already applied.');
  const form = {};
  if (p.form && typeof p.form === 'object') for (const [k, v] of Object.entries(p.form).slice(0, 80)) form[key(k)] = t(v, 600);
  const c = cfg(env);
  const st = { phone: String(p.phone || '').replace(/[^0-9+]/g, ''), applied: today(), name, email: em, type: 'Intern', college: '', area: t(form.area_w || '', 80), credits: 0, hours: c.target, status: 'applied', decl: false, work: '', start: '', updates: [], report: '', closure: null, note: t(form.college || '', 150), form };
  await put(env, uid('S'), 'student', em, '', st, true);
  await mail(env, c.support, 'New internship application: ' + name, `A new application was received from ${name} (${em}).\nOpen the portal admin to review it.`);
  return ok();
}
async function code(env, req, p) {
  const em = email(p.email), role = ['intern', 'college', 'admin'].includes(p.role) ? p.role : '';
  if (!em || !role) return fail('Enter a valid email.');
  if (!(await limit(env, 'code' + em, parseInt(env.CODE_EMAIL_LIMIT || '5', 10), HOUR)) || !(await limit(env, 'codeip' + clientIp(req), parseInt(env.CODE_IP_LIMIT || '20', 10), HOUR))) return fail('Too many codes asked. Try again later.');
  const ref = await who(env, em, role, String(p.cid || '').trim().toUpperCase());
  if (ref) { // same answer whether or not the email is known
    const cd = String(100000 + rnd(900000));
    await env.DB.prepare(`INSERT INTO ${TB(env, 'auth')} (kind,hash,email,role,ref,expires) VALUES ('code',?,?,?,?,?)`).bind(await hash(env, em + '|' + role + '|' + cd), em, role, ref, Math.floor(Date.now() / 1000) + 600).run();
    await mail(env, em, cfg(env).org + ' login code', `Your login code is ${cd}. It works for 10 minutes. If you did not ask for it, ignore this mail.`);
  }
  return ok();
}
async function verify(env, req, p) {
  const em = email(p.email), role = String(p.role || ''), cd = String(p.code || '').replace(/\D/g, '');
  if (!em || cd.length !== 6) return fail('Wrong code.');
  if (!(await limit(env, 'ver' + em, 10, HOUR))) return fail('Too many tries. Ask for a new code later.');
  const now = Math.floor(Date.now() / 1000);
  const r = await env.DB.prepare(`SELECT * FROM ${TB(env, 'auth')} WHERE kind='code' AND hash=? AND expires>?`).bind(await hash(env, em + '|' + role + '|' + cd), now).first();
  if (!r) return fail('Wrong code.');
  await env.DB.prepare(`DELETE FROM ${TB(env, 'auth')} WHERE id=?`).bind(r.id).run();
  const b = new Uint8Array(30); crypto.getRandomValues(b); const tok = hex(b);
  await env.DB.prepare(`INSERT INTO ${TB(env, 'auth')} (kind,hash,email,role,ref,expires) VALUES ('token',?,?,?,?,?)`).bind(await hash(env, tok), em, role, r.ref, now + 3 * DAY).run();
  await env.DB.prepare(`DELETE FROM ${TB(env, 'auth')} WHERE expires<?`).bind(now).run();
  return ok({ token: tok });
}
async function forgotCid(env, req, p) {
  const em = email(p.email);
  if (em && (await limit(env, 'fc' + em, 3, HOUR))) for (const c of await find(env, 'college')) if ((c.emails || []).map((e) => String(e).toLowerCase()).includes(em)) await mail(env, em, cfg(env).org + ' College ID', 'Your College ID is ' + c.cid + '.');
  return ok();
}
async function logout(env, req) {
  const h = req.headers.get('authorization') || '';
  if (/^bearer /i.test(h)) await env.DB.prepare(`DELETE FROM ${TB(env, 'auth')} WHERE kind='token' AND hash=?`).bind(await hash(env, h.slice(7).trim())).run();
  return ok();
}

/* ---------- state ---------- */
async function stateFor(env, me) {
  let students = [], colleges = [];
  if (me.role === 'admin') { students = await find(env, 'student'); colleges = await find(env, 'college'); }
  else if (me.role === 'college') { students = (await find(env, 'student', null, me.id)).map((x) => { const y = { ...x }; delete y.feedback; return y; }); const c = await get(env, me.id); colleges = c ? [c] : []; }
  else { let s = await get(env, me.id); if (s && s.type === 'Intern' && !quizOk(env, s)) { s = { ...s, wkLocked: true }; delete s.work; delete s.prevWork; delete s.pprog; } students = s ? [s] : []; if (s && s.college) { const c = await get(env, s.college); if (c) colleges = [{ id: c.id, name: c.name }]; } }
  const admins = me.role === 'admin' ? cfg(env).admins.map((e) => ({ email: e, name: e })) : [];
  const out = { me: { role: me.role === 'intern' ? 'student' : me.role, id: me.id }, students, colleges, admins, app: null };
  if (me.role === 'admin') { out.mail = await mailStats(env); out.content = effContent(env); }
  return out;
}

/* ---------- actions ---------- */
async function act(env, req, me, p) {
  const a = String(p.action || ''), id = String(p.id || ''), pl = p.payload && typeof p.payload === 'object' ? p.payload : {};
  const c0 = cfg(env), org = c0.org, isAdmin = me.role === 'admin', out = {};
  const mine = me.role === 'intern' ? await get(env, me.id) : null;
  let stu = null; if (id && a !== 'addcol') stu = await get(env, id);
  const saveS = (s) => put(env, s.id, 'student', s.email, s.college, s);
  const saveC = (c) => put(env, c.id, 'college', c.email, '', c);
  const isMyCollege = (s) => me.role === 'college' && s && s.college === me.id;
  switch (a) {
    case 'upd': case 'edt': {
      if (!mine || mine.status !== 'working') return fail('You can log work after work is allocated.');
      const hrs = parseFloat(pl.hrs || 0), date = String(pl.date || ''), title = t(pl.title, 120), done = t(pl.done, 1500), link = https(pl.proof);
      if (!(hrs > 0 && hrs <= 12) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !title || !done || !link) return fail('Add the date, hours (1 to 12), a title, the description and an https proof link.');
      if (date > today(14 * HOUR)) return fail('You cannot log a future date.');
      const ups = mine.updates || []; const found = ups.findIndex((u) => u.date === date);
      if (a === 'upd' && found >= 0) return fail('You already logged this date.');
      if (a === 'edt' && found < 0) return fail('That entry was not found.');
      const tcRaw = String(pl.tc == null ? '' : pl.tc).trim(); if (tcRaw !== '' && (!/^\d{1,3}$/.test(tcRaw) || Number(tcRaw) > 200)) return fail('Test cases must be a whole number from 0 to 200.');
      const entry = { date, hrs, title, done, proof: { link } }; if (tcRaw !== '') entry.tc = Number(tcRaw);
      if (a === 'edt') { const old = ups[found]; entry.cm = old.cm || []; entry.h = [...(old.h || []), { at: today(), hrs: old.hrs || 0, title: old.title || '', done: old.done || '' }]; ups[found] = entry; } else ups.push(entry);
      ups.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)); mine.updates = ups; await saveS(mine); break;
    }
    case 'cmt': {
      if (!stu || !(isAdmin || isMyCollege(stu))) return fail('Not allowed.');
      const text = t(pl.text, 300), date = String(pl.date || ''); if (!text) return fail('Write a comment first.');
      let who = 'Admin'; if (!isAdmin) { const c = await get(env, me.id); who = c ? c.name : 'College'; }
      let found = false;
      (stu.updates || []).forEach((u) => { if (u.date === date) { const cm = u.cm || []; cm.push({ by: isAdmin ? 'admin' : 'college', who, at: today(), t: text }); u.cm = cm.slice(-20); found = true; } });
      if (!found) return fail('That entry was not found.');
      await saveS(stu); break;
    }
    case 'decl': {
      if (!mine) return fail('Not allowed.');
      const name = t(pl.name, 80); if (name.length < 3) return fail('Type your full name.');
      mine.decl = true; const cr = parseInt(pl.credits || 0, 10);
      if (!mine.credits && cr >= 1 && cr <= 8) { mine.credits = cr; mine.hours = cr * c0.hpc; }
      if (['applied', 'listed'].includes(mine.status)) mine.status = 'review';
      await saveS(mine); break;
    }
    case 'orient': {
      if (!mine) return fail('Not allowed.');
      const m = String(pl.m || ''); if (!/^[A-Za-z0-9_-]{1,40}$/.test(m)) return fail('Not allowed.');
      const od = Array.isArray(mine.orient) ? mine.orient : []; if (!od.includes(m) && od.length < 200) od.push(m);
      mine.orient = od; await saveS(mine); break;
    }
    case 'cagr': {
      if (me.role !== 'college') return fail('Not allowed.');
      const c = await get(env, me.id), nm = t(pl.name, 80), rl = t(pl.role, 60);
      if (!c || nm.length < 3 || !rl) return fail('Add your name and role.');
      c.agr = { name: nm, role: rl, date: today() }; await saveC(c);
      await mail(env, c0.support, 'College agreement approved: ' + c.name, `${nm} (${rl}) approved the agreement for ${c.name}.`); break;
    }
    case 'cadd': case 'aadd': {
      const cidn = a === 'cadd' ? (me.role === 'college' ? me.id : '') : (isAdmin ? String(pl.college_id || '') : '');
      const c = cidn ? await get(env, cidn) : null;
      if (!c || !c.cid) return fail('Not allowed.');
      if (a === 'cadd' && !c.agr) return fail('Approve the college agreement first.');
      let added = 0, skipped = 0;
      for (const r0 of (Array.isArray(pl.rows) ? pl.rows : []).slice(0, 50)) {
        const r = r0 && typeof r0 === 'object' ? r0 : {}; const em = email(r.email), nm = t(r.name, 80), ph = String(r.phone || '').replace(/[^0-9+]/g, '');
        if (!em || nm.length < 3 || ph.length < 8 || (await find(env, 'student', em)).length) { skipped++; continue; }
        const f = {}; for (const [k, v] of Object.entries(r)) if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) f[key(k)] = t(v, 200);
        await put(env, uid('S'), 'student', em, c.id, { phone: ph, applied: today(), name: nm, email: em, type: 'Intern', college: c.id, area: t(r.course || 'To be allocated', 80), credits: 0, hours: c0.target, status: 'listed', decl: false, work: '', start: '', updates: [], report: '', closure: null, form: f }, true);
        await mail(env, em, org + ': you were added', 'Your college added you to the internship portal. Log in on the portal page with this email and sign the student agreement.'); added++;
      }
      out.added = added; out.skipped = skipped; break;
    }
    case 'cmark': {
      if (!stu || !isMyCollege(stu)) return fail('Not allowed.');
      const mk = t(pl.marks, 20), rk = t(pl.remarks, 600); if (!mk && !rk) return fail('Write the marks or a remark.');
      stu.cmark = { marks: mk, remarks: rk, date: today() }; await saveS(stu); break;
    }
    case 'exitreq': {
      if (!mine || ['withdrawn', 'ended_early', 'completed'].includes(mine.status)) return fail('Not allowed.');
      const rs = t(pl.reason, 400); if (rs.length < 5) return fail('Write the reason.');
      mine.exitReq = { kind: 'withdraw', by: 'student', reason: rs, date: today(), stage: mine.college ? 'college' : 'org' }; await saveS(mine);
      await mail(env, c0.support, 'Exit request: ' + mine.name, 'The intern asked to withdraw. Open the portal admin.'); break;
    }
    case 'exit': {
      if (!stu || !(isAdmin || isMyCollege(stu))) return fail('Not allowed.');
      const kind = String(pl.kind || ''), rs = t(pl.reason, 400);
      if (kind === 'mentor') { if (!isAdmin) return fail('Not allowed.'); stu.mentor = rs; await saveS(stu); break; }
      if (!['withdraw', 'orgend', 'mutual'].includes(kind) || rs.length < 5) return fail('Choose the kind and write a reason.');
      stu.exit = { kind, by: isAdmin ? 'admin' : 'college', reason: rs, date: today() }; stu.status = kind === 'withdraw' ? 'withdrawn' : 'ended_early'; delete stu.exitReq; await saveS(stu);
      await mail(env, stu.email, org + ': internship closed', 'Your internship was closed. Reason: ' + rs); break;
    }
    case 'exitok': case 'exitno': {
      if (!stu || !stu.exitReq) return fail('Not allowed.');
      const xq = stu.exitReq, role = isAdmin ? 'admin' : isMyCollege(stu) ? 'college' : '';
      if (!role || !((xq.stage === 'college' && role === 'college') || (xq.stage === 'org' && role === 'admin'))) return fail('Not allowed.');
      if (a === 'exitno') delete stu.exitReq;
      else if (role === 'college') stu.exitReq.stage = 'org';
      else { stu.exit = { kind: 'withdraw', by: 'admin', reason: xq.reason, date: today() }; stu.status = 'withdrawn'; delete stu.exitReq; }
      await saveS(stu); await mail(env, stu.email, org + ': exit request update', 'Your exit request was updated.'); break;
    }
    case 'logo': {
      const c = me.role === 'college' ? await get(env, me.id) : isAdmin ? await get(env, String(pl.college_id || '')) : null, d = String(pl.data || '');
      if (!c || d.length > 150000 || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d)) return fail('Use a PNG or JPEG logo under 150 KB.');
      c.logo = d; await saveC(c); break;
    }
    case 'cver': case 'cunver': case 'csusp': {
      if (!isAdmin) return fail('Not allowed.');
      const c = await get(env, a === 'csusp' ? String(pl.college_id || id) : id); if (!c || !c.cid) return fail('College not found.');
      if (a === 'cver') c.verified = { date: today(), note: t(pl.note, 200) }; else if (a === 'cunver') delete c.verified;
      else { if (c.suspended) delete c.suspended; else c.suspended = { date: today(), reason: t(pl.reason, 300) }; }
      await saveC(c); break;
    }
    case 'addem': {
      const c = isAdmin ? await get(env, String(pl.college_id || id)) : me.role === 'college' ? await get(env, me.id) : null, ne = email(pl.email);
      if (!c || !ne) return fail('Enter a valid email.');
      const ems = [...new Set([...(c.emails || []), ne])]; if (ems.length > 6) return fail('Up to 6 emails only.');
      c.emails = ems; await saveC(c); await mail(env, ne, org + ' internship portal', `You can now log in for ${c.name} with your email and College ID ${c.cid}.`); break;
    }
    case 'testmail': {
      if (!isAdmin || !me.email) return fail('Not allowed.');
      const okm = await mail(env, me.email, org + ' test mail', 'This is a test mail from your internship portal. If you can read it, mail is set up.');
      if (!okm) { const ms = await mailStats(env); return fail('Test mail failed: ' + ((ms.last_fail && ms.last_fail.why) || 'unknown reason') + '. Check the sender address, the key and the free limit.'); }
      out.testmail = me.email; break;
    }
    case 'resend': {
      if (!isAdmin) return fail('Not allowed.');
      const c = await get(env, id);
      if (c && c.cid) { for (const e of c.emails || []) await mail(env, e, org + ' internship portal', `Your College ID is ${c.cid}. Log in on the portal page.`); }
      else if (stu) await mail(env, stu.email, org + ' internship portal', 'Log in on the portal page with this email to continue.');
      else return fail('Not found.'); break;
    }
    case 'set': {
      if (!isAdmin || !stu) return fail('Not allowed.');
      const st = String(pl.status || ''); if (!['approved', 'hold', 'rejected', 'blacklisted'].includes(st)) return fail('Not allowed.');
      stu.status = st; await saveS(stu); await mail(env, stu.email, org + ' application update', 'Your application status is now: ' + st + '.'); break;
    }
    case 'content': {
      if (!isAdmin) return fail('Not allowed.');
      if (pl.reset === true) { await kvSet(env, 'content', '{}'); await loadContent(env); break; }
      const r = cleanContent(pl.content); if (r.error) return fail(r.error);
      await kvSet(env, 'content', JSON.stringify(r.out)); await loadContent(env); break;
    }
    case 'quiz': {
      if (!mine || mine.type !== 'Intern' || !['approved', 'working'].includes(mine.status)) return fail('The quiz is not open for you now.');
      const z = quizDef(env), an = Array.isArray(pl.answers) ? pl.answers : [];
      if (an.length !== z.qs.length) return fail('Answer all questions.');
      let sc = 0; const wrong = []; z.qs.forEach((x, i) => { if (Number(an[i]) === x.a) sc++; else wrong.push(i); });
      const o = mine.quiz || { attempts: 0 }; o.attempts = (o.attempts || 0) + 1; o.score = sc; o.at = today();
      if (sc >= z.pass && !o.pass) { o.pass = true; o.passAt = today(); }
      mine.quiz = o; await saveS(mine);
      out.quiz = { score: sc, total: z.qs.length, pass: sc >= z.pass, wrong }; break;
    }
    case 'alloc': {
      if (!isAdmin || !stu) return fail('Not allowed.');
      const work = t(pl.work, 800), start = String(pl.start || ''); if (!work || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return fail('Add work details and a start date.');
      if (!quizOk(env, stu)) return fail('This intern has not passed the quiz yet.');
      if ((stu.updates || []).length && pl.reviewed !== true) return fail('Confirm that the earlier work proof was reviewed.');
      if (stu.work) stu.prevWork = [...(stu.prevWork || []), { work: stu.work, start: stu.start, at: stu.allocAt || '' }].slice(-20);
      Object.assign(stu, { work, start, allocAt: today(), status: 'working' }); await saveS(stu);
      await mail(env, stu.email, org + ': your work is allocated', `Work: ${work}\nStart date: ${start}`); break;
    }
    case 'fin': {
      if (!mine || mine.status !== 'working') return fail('Not allowed.');
      const tot = (mine.updates || []).reduce((s, u) => s + (parseFloat(u.hrs) || 0), 0);
      if (tot < parseFloat(mine.hours)) return fail('You have ' + (parseFloat(mine.hours) - tot) + ' hours left. Finish all hours first.');
      mine.status = 'wrapup'; await saveS(mine); break;
    }
    case 'rvc': case 'rva': {
      const w = a === 'rvc' ? 'C' : 'A';
      if (!stu || stu.status !== 'wrapup') return fail('Not allowed.');
      if (w === 'A' && !isAdmin) return fail('Not allowed.'); if (w === 'C' && !isMyCollege(stu)) return fail('Not allowed.');
      const note = t(pl.note, 400), rt = parseInt(pl.rating || 0, 10); if (note.length < 5 || rt < 1 || rt > 5) return fail('Write a short review.');
      stu['rev' + w] = { rating: rt, note, date: today() };
      if (stu.revA && (stu.revC || !stu.college)) { stu.status = 'report'; await mail(env, stu.email, org + ': write your project report', 'Both reviews are in. You can now write your project report.'); }
      await saveS(stu); break;
    }
    case 'feedback': {
      if (!mine || mine.type !== 'Intern' || mine.status !== 'working' || !(mine.updates || []).length) return fail('Feedback opens after you log your first work.');
      if (mine.feedback && mine.feedback.a) return fail('You already sent this.');
      const an = {}; for (const [k] of fbQs(env)) { const v = t(pl[k], 600); if (v.length < 3) return fail('Please answer every question. A line or two is enough.'); an[k] = v; }
      mine.feedback = { at: today(), a: an }; await saveS(mine); break;
    }
    case 'test': {
      if (!mine || mine.type !== 'Intern' || mine.status !== 'working') return fail('Not allowed.');
      const hs = testHours(env), n = Number(pl.n) === 2 ? 2 : 1, need = hs[n - 1] || hs[0], tot = sumHrs(mine), done = mine.tests || [];
      if (n === 2 && !done.some((x) => x.n === 1)) return fail('Send the first test first.');
      if (done.some((x) => x.n === n)) return fail('You already sent this test.');
      if (tot < need) return fail(`This test opens at ${need} logged hours.`);
      const qs = testQs(env, n), qa = [], an = pl.answers && typeof pl.answers === 'object' ? pl.answers : {};
      for (let i = 0; i < qs.length; i++) { const v = t(an['q' + i], 800); if (v.length < 10) return fail('Answer every question, a few lines each. This report goes to your college.'); qa.push({ q: qs[i], a: v }); }
      const rec = { n, need, at: today(), hours: tot, qa, sent: '' };
      const col = mine.college ? await get(env, mine.college) : null;
      if (col) {
        const to = [...new Set([...(col.emails || []), col.email].map((e) => String(e || '').toLowerCase()).filter(Boolean))];
        const body = `${org}: ${need}-hour test report\n\nIntern: ${mine.name} (${mine.email})\nHours logged: ${tot}\n\n` + qa.map((x, i) => `Q${i + 1}. ${x.q}\n${x.a}`).join('\n\n');
        let any = false; for (const e of to) { try { if (await mail(env, e, `${org}: ${need}-hour test report for ${mine.name}`, body)) any = true; } catch {} }
        if (any) rec.sent = today();
      }
      mine.tests = [...done, rec]; await saveS(mine); break;
    }
    case 'rep': {
      if (!mine || mine.status !== 'report') return fail('Not allowed.');
      const link = https(pl.link), sum = t(pl.summary, 1500), lrn = t(pl.learning, 1500);
      if (!link || sum.length < 10 || lrn.length < 10) return fail('Add an https report link, a summary and what you learned.');
      const f = {}; if (pl.f && typeof pl.f === 'object') for (const [k, v] of Object.entries(pl.f)) f[k] = ['string', 'number', 'boolean'].includes(typeof v) ? t(v, 600) : '';
      mine.rep = { title: t(pl.title || 'Project report', 120), link, file: '', summary: sum, learning: lrn, f, date: today() };
      mine.rpC = null; mine.rpA = null; mine.changes = ''; mine.status = 'verify'; await saveS(mine); break;
    }
    case 'rpc': case 'rpa': {
      const w = a === 'rpc' ? 'C' : 'A';
      if (!stu || stu.status !== 'verify') return fail('Not allowed.');
      if (w === 'A' && !isAdmin) return fail('Not allowed.'); if (w === 'C' && !isMyCollege(stu)) return fail('Not allowed.');
      const okk = !!pl.ok, note = t(pl.note, 400); if (!okk && note.length < 5) return fail('Tell the student what to change.');
      stu['rp' + w] = { ok: okk, note, date: today() };
      if (!okk) { stu.changes = (w === 'C' ? 'College: ' : 'Admin: ') + note; stu.status = 'report'; stu.rpC = null; stu.rpA = null; }
      await saveS(stu); break;
    }
    case 'issue': {
      if (!isAdmin || !stu || stu.status !== 'verify') return fail('Not allowed.');
      if (!(stu.rpA && stu.rpA.ok) || (stu.college && !(stu.rpC && stu.rpC.ok))) return fail('The report must be approved first.');
      const n = parseInt((await kvGet(env, 'cert_n')) || '0', 10) + 1; await kvSet(env, 'cert_n', n);
      const no = 'CERT-' + new Date().getUTCFullYear() + '-' + String(n).padStart(4, '0');
      stu.cert = { no, date: today() }; stu.doneAt = today(); stu.status = 'completed'; await saveS(stu); out.cert = no;
      await mail(env, stu.email, org + ' certificate', 'Congratulations. Your certificate number is ' + no + '.'); break;
    }
    case 'addcol': {
      if (!isAdmin) return fail('Not allowed.');
      const name = t(pl.name, 150), ems = [...new Set((Array.isArray(pl.emails) ? pl.emails : []).map(email).filter(Boolean))].slice(0, 3);
      if (!name || !ems.length) return fail('Add a name and valid emails (1 to 3).');
      const alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let cid, dup; const all = await find(env, 'college');
      do { cid = 'CID-'; for (let i = 0; i < 6; i++) cid += alpha[rnd(alpha.length)]; dup = all.some((c) => c.cid === cid); } while (dup);
      await put(env, uid('C'), 'college', ems[0], '', { name, email: ems[0], emails: ems, cid, mailed: true, agr: null }, true);
      for (const e of ems) await mail(env, e, org + ' internship portal', `Your College ID is ${cid}. Log in on the portal page with your email and this ID.`);
      out.cid = cid; break;
    }
    default: return fail('This action is not available in this version yet.');
  }
  out.state = await stateFor(env, me); return ok(out);
}

/* ---------- HTTP ---------- */
function corsHeaders(env, req) {
  const o = req.headers.get('origin'); if (!o) return {};
  const allowed = String(env.ALLOWED_ORIGINS || '').split(/[\s,]+/).filter(Boolean);
  if (allowed.includes('*') || allowed.includes(o) || o === new URL(req.url).origin) return { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS', vary: 'origin' };
  return {};
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname.replace(/\/+$/, '') || '/', cors = corsHeaders(env, req);
    const api = path.startsWith('/api/') ? path.slice(4) : null;
    if (api !== null) await loadContent(env);
    if (api === null) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const send = (o, s = 200) => J(o, s, cors);
    try {
      if (api === '/config' && req.method === 'GET') return send(publicConfig(env));
      if (api === '/state' && req.method === 'GET') { const me = await session(env, req); return me ? send(ok(await stateFor(env, me))) : send({ ok: false }, 401); }
      if (req.method !== 'POST') return send(fail('Not found.'), 404);
      let p = {}; try { p = await req.json(); } catch (e) { p = {}; } if (!p || typeof p !== 'object') p = {};
      if (api === '/apply') return send(await apply(env, req, p));
      if (api === '/code') return send(await code(env, req, p));
      if (api === '/verify') return send(await verify(env, req, p));
      if (api === '/forgot-cid') return send(await forgotCid(env, req, p));
      if (api === '/logout') return send(await logout(env, req));
      if (api === '/act') { const me = await session(env, req); return me ? send(await act(env, req, me, p)) : send({ ok: false }, 401); }
      return send(fail('Not found.'), 404);
    } catch (e) { return send(fail('Something went wrong. Please try again.'), 500); }
  },
};
