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
const cfg = (env) => ({
  org: env.ORG_NAME || 'Your Organisation', short: env.ORG_SHORT || env.ORG_NAME || 'Your Organisation',
  support: env.SUPPORT_EMAIL || '', admins: String(env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,]+/).filter(Boolean),
  hpc: parseInt(env.HOURS_PER_CREDIT || '30', 10), target: parseInt(env.TARGET_HOURS || '90', 10),
});
function publicConfig(env) {
  const c = cfg(env); const o = {
    orgName: c.org, orgShort: c.short, supportEmail: c.support, logoUrl: env.LOGO_URL || '', about: env.ABOUT || '', programmes: env.PROGRAMMES || '',
    primaryColor: env.PRIMARY_COLOR || '#0b6aa2', theme: env.THEME || 'auto', handbookUrl: env.HANDBOOK_URL || '', handbookTitle: env.HANDBOOK_TITLE || '',
    handbookLine: env.HANDBOOK_LINE || '', agreementText: env.AGREEMENT_TEXT || '', targetHours: c.target, hoursPerCredit: c.hpc,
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
  else if (me.role === 'college') { students = await find(env, 'student', null, me.id); const c = await get(env, me.id); colleges = c ? [c] : []; }
  else { const s = await get(env, me.id); students = s ? [s] : []; if (s && s.college) { const c = await get(env, s.college); if (c) colleges = [{ id: c.id, name: c.name }]; } }
  const admins = me.role === 'admin' ? cfg(env).admins.map((e) => ({ email: e, name: e })) : [];
  const out = { me: { role: me.role === 'intern' ? 'student' : me.role, id: me.id }, students, colleges, admins, app: null };
  if (me.role === 'admin') out.mail = await mailStats(env);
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
      const entry = { date, hrs, title, done, proof: { link } };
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
    case 'alloc': {
      if (!isAdmin || !stu) return fail('Not allowed.');
      const work = t(pl.work, 800), start = String(pl.start || ''); if (!work || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return fail('Add work details and a start date.');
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
