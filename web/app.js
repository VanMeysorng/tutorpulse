/* TutorPulse web app. Talks only to the API Gateway (same origin: /api). */
(() => {
'use strict';
const API = '/api';
const $$ = s => [...document.querySelectorAll(s)];
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
let token = store.get('tp_token'), me = null;
try { me = JSON.parse(store.get('tp_user') || 'null'); } catch (e) {}
const S = { draft: null, tab: 'sets', qi: 0, sel: '', fb: null, sets: [], timer: null, pr: null, radarSet: '', activeStudent: null, chatOpen: false, chatHistory: [], fbEdit: null, ivEdit: null, ivFilter: '', lastClass: store.get('tp_lc') };

/* ---------- helpers ---------- */
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const parts = () => location.hash.replace(/^#\/?/, '').split('/');
const show = html => { $('#app').innerHTML = S.inApp && me ? shell(html) : html; };
function toast(m, bad) { const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 4000); }
function tokenExpired(t) { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now(); } catch (e) { return true; } }
async function api(method, path, body, raw) {
  const r = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw && r.ok) return r;
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (r.status === 401 && token) { logout('Your session expired. Please log in again.'); throw new Error('expired'); }
  if (!r.ok) { const e = new Error(j.details ? j.details.map(d => `${d.field}: ${d.message}`).join('; ') : j.error || 'Request failed (' + r.status + ')'); e.status = r.status; throw e; }
  return j;
}
function setSession(t, u) { token = t; me = u; store.set('tp_token', t); store.set('tp_user', JSON.stringify(u)); updateNav(); }
function logout(msg) { token = null; me = null; store.del('tp_token'); store.del('tp_user'); stopTimer(); updateNav(); if (msg) toast(msg, true); go('#/login'); }
function updateNav() {
  const who = $('#who'), b = $('#nbtn'), loginLk = $('#loginlk');
  if (me) {
    if (who) who.innerHTML = `${esc(me.name)}<span class="badge">${esc(me.role)}</span>`;
    if (loginLk) { loginLk.textContent = 'Dashboard'; loginLk.setAttribute('href', '#/dash'); }
    if (b) { b.textContent = 'Log out'; b.setAttribute('href', '#/'); b.onclick = e => { e.preventDefault(); logout(); }; b.className = 'btn sec'; }
  } else {
    if (who) who.innerHTML = '';
    if (loginLk) { loginLk.textContent = 'Log in'; loginLk.setAttribute('href', '#/login'); loginLk.onclick = null; }
    if (b) { b.textContent = 'Get started'; b.setAttribute('href', '#/register'); b.onclick = null; b.className = 'btn'; }
  }
}
const stopTimer = () => { if (S.timer) { clearInterval(S.timer); S.timer = null; } };
const cid = () => parts()[1];
const roleName = r => ({ teacher: 'Teacher', student: 'Student', admin: 'Administrator' }[r] || r);
const bar = (v, c) => `<div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div>`;
const tag = s => `<span class="tag ${s === 'flagged' ? 'r' : s === 'watch' ? 'y' : 'g'}">${s === 'flagged' ? 'Flagged' : s === 'watch' ? 'Watch' : 'OK'}</span>`;

/* ---------- router ---------- */
/* ---------- router ---------- */
function showLanding() {
  $('#landing').style.display = ''; $('#appwrap').style.display = 'none';
  scrollTo(0, 0);
  if (typeof obs === 'function') obs();
  if (typeof window.initLad === 'function') window.initLad();
}
async function route() {
  stopTimer();
  const [p, a] = parts();
  document.body.classList.remove('nav-open');
  $$('#nav .lk a').forEach(x => x.classList.toggle('on', x.dataset.k === (!p ? 'home' : p)));
  S.inApp = false; document.body.classList.remove('app');
  if (!p) { updateChatWidget(); return showLanding(); }
  $('#landing').style.display = 'none'; $('#appwrap').style.display = 'block'; scrollTo(0, 0);
  if (p === 'features') { updateChatWidget(); return show(`<div class="public">${featuresPage()}</div>`); }
  if (p === 'pricing') { updateChatWidget(); return show(`<div class="public">${pricingPage()}</div>`); }
  if (p === 'about') { updateChatWidget(); return show(`<div class="public">${aboutPage()}</div>`); }
  if (p === 'login' || p === 'register') { updateChatWidget(); if (me) return go('#/dash'); document.body.classList.add('app'); return show(authPage(p)); }
  if (!me || !token || tokenExpired(token)) { if (me) logout('Your session expired. Please log in again.'); else go('#/login'); return; }
  document.body.classList.add('app'); S.inApp = true;
  show('<div class="card" style="color:var(--mut)">Loading…</div>');
  try {
    if (me.role !== 'admin' && p !== 'dash') S.classes = await api('GET', '/classes').catch(() => S.classes || []);
    let html;
    if (p === 'dash') html = me.role === 'teacher' ? await tDash() : me.role === 'student' ? await sDash() : await aDash();
    else if (p === 'class') html = me.role === 'student' ? await sClass(a) : await tClass(a);
    else if (p === 'set' && me.role === 'teacher') html = await tSet(a);
    else if (p === 'practice' && me.role === 'student') { S.qi = null; html = await practice(a); }
    else if (p === 'attempts' && me.role === 'student') html = await attemptsPage(a);
    else if (p === 'history') html = await history();
    else if (p === 'profile') html = await profile();
    else return go('#/dash');
    show(html);
    if (p === 'dash' && S.focusJoin) { S.focusJoin = false; const i = $('#j-code'); if (i) i.focus(); }
    if (p === 'dash' && S.newClass) { const i = $('#c-name'); if (i) i.focus(); }
    if (p === 'class' && S.tab === 'radar' && me.role !== 'student') S.timer = setInterval(refreshRadar, 6000);
  } catch (e) { if (e.message !== 'expired') show(pageHead('Something went wrong', esc(e.message)) + `<a class="btn" href="#/dash">Back to dashboard</a>`); }
  finally { updateChatWidget(); }
}

/* ---------- public pages ---------- */
const icons = {
  bolt: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--pri)" stroke-width="2" fill="none"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
  file: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--cy)" stroke-width="2" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  bulb: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--pink)" stroke-width="2" fill="none"><path d="M9 18h6m-5 3h4m-2-19a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7z"/></svg>`,
  key: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--warn)" stroke-width="2" fill="none"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M21 2l-9.6 9.6m3.6-1.6l2 2m-2-2l2-2"/></svg>`,
  radar: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--cy)" stroke-width="2" fill="none"><path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z"/><path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="16" height="16" stroke="var(--pri)" stroke-width="3" fill="none"><polyline points="20 6 9 17 4 12"/></svg>`,
  flag: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--bad)" stroke-width="2" fill="none"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  cpu: `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--pri)" stroke-width="2" fill="none"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3m6-3v3m-6 16v3m6-3v3M1 9h3m-3 6h3m16-6h3m-3 6h3"/></svg>`,
  teacher: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8m-8 4h6"/></svg>`,
  student: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M18 20V10m-6 10V4M6 20v-6"/></svg>`
};

/* Interactive Feature Page Helpers */
window.setFeatStep = function(step) {
  const colors = {
    1: { bg: 'var(--pri)', shadow: '#b6ff3c55', color: '#ffffff' },
    2: { bg: 'var(--cy)', shadow: '#38e1ff55', color: '#ffffff' },
    3: { bg: 'var(--warn)', shadow: '#fde68a', color: '#ffffff' },
    4: { bg: 'var(--pink)', shadow: '#ff4fd855', color: '#ffffff' }
  };
  [1, 2, 3, 4].forEach(s => {
    const el = document.getElementById('fstep-' + s);
    const btn = document.getElementById('fstep-btn-' + s);
    if (el) el.style.display = (s === step) ? 'block' : 'none';
    if (btn) {
      if (s === step) {
        btn.className = 'btn';
        btn.style.background = colors[s].bg;
        btn.style.color = colors[s].color;
        btn.style.boxShadow = `0 6px 28px ${colors[s].shadow}`;
        btn.style.borderColor = 'transparent';
      } else {
        btn.className = 'btn sec';
        btn.style.background = '';
        btn.style.color = '';
        btn.style.boxShadow = '';
        btn.style.borderColor = '';
      }
    }
  });
  const line = document.getElementById('feat-progress-line');
  if (line) {
    line.style.background = `linear-gradient(90deg, ${colors[step].bg} ${step * 25}%, var(--line) 0%)`;
  }
};

window.simParseFile = function() {
  const btn = document.getElementById('p-sim-btn');
  const out = document.getElementById('p-sim-out');
  if (!btn || !out) return;
  btn.disabled = true;
  btn.innerHTML = `<i class="pulse-dot g"></i> Parsing PDF Slides...`;
  setTimeout(() => {
    btn.disabled = false;
    btn.innerHTML = `${icons.file} Parse Sample Document`;
    out.style.display = 'block';
  }, 400);
};

window.simTeacherAI = function() {
  const btn = document.getElementById('t-sim-btn');
  const out = document.getElementById('t-sim-out');
  if (!btn || !out) return;
  btn.disabled = true;
  btn.innerHTML = `<i class="pulse-dot g"></i> Generating Set with Groq AI...`;
  setTimeout(() => {
    btn.disabled = false;
    btn.innerHTML = `${icons.bolt} Generate AI Question Set`;
    out.style.display = 'block';
  }, 500);
};

window.simStudentClue = function(tier) {
  const box = document.getElementById('s-clue-box');
  if (!box) return;
  if (tier === 1) {
    box.innerHTML = `<div style="text-align:left;width:100%"><b style="color:var(--warn)">Rule Recall:</b> ∫ xⁿ dx = (xⁿ⁺¹)/(n+1) + C.</div>`;
  } else if (tier === 2) {
    box.innerHTML = `<div style="text-align:left;width:100%"><b style="color:var(--cy)">Strategy:</b> Pull out 6: 6 * ∫ x² dx.</div>`;
  } else if (tier === 3) {
    box.innerHTML = `<div style="text-align:left;width:100%"><b style="color:var(--pri)">Step Setup:</b> 6 * (x³ / 3) + C = 2x³ + C.</div>`;
  }
};

window.setImpactMode = function(mode) {
  const tpBtn = document.getElementById('imp-tp');
  const tradBtn = document.getElementById('imp-trad');
  const content = document.getElementById('imp-content');
  if (!content) return;
  if (mode === 'tp') {
    if (tpBtn) tpBtn.className = 'btn';
    if (tradBtn) tradBtn.className = 'btn sec';
    content.innerHTML = `<div class="tiles" style="grid-template-columns:1fr;gap:12px">
      <div class="tile"><b style="font-size:24px;color:var(--cy)">94% Retention</b><span>Completion Rate</span></div>
      <div class="tile"><b style="font-size:24px;color:var(--pink)">Sub-Second</b><span>Telemetry Speed</span></div>
    </div>`;
  } else {
    if (tpBtn) tpBtn.className = 'btn sec';
    if (tradBtn) tradBtn.className = 'btn';
    content.innerHTML = `<div class="tiles" style="grid-template-columns:1fr;gap:12px">
      <div class="tile"><b style="font-size:24px;color:var(--warn)">45% Drop-off</b><span>Student Give-Up</span></div>
      <div class="tile"><b style="font-size:24px;color:var(--bad)">3 Days Later</b><span>Delayed Feedback</span></div>
    </div>`;
  }
};

const tick = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="var(--ok)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const ticks = xs => `<ul class="ticks">${xs.map(x => `<li>${tick}<span>${x}</span></li>`).join('')}</ul>`;
function featuresPage() {
  const block = (eyebrow, title, text, points) => `<div class="tilt"><span class="eyebrow">${eyebrow}</span><h2 style="font-size:22px;margin:0 0 8px">${title}</h2><p class="mut">${text}</p>${ticks(points)}</div>`;
  return `<div class="pg-hero"><span class="eyebrow">Features</span><h1>Everything you need to find and close learning gaps</h1><p>TutorPulse connects practice, hints and class insights in one workflow, so every lesson builds on what students actually understand.</p>
<div class="row" style="justify-content:center;margin-top:22px"><a class="btn lg" href="#/register">Create a free account</a></div></div>
<div class="cols even" style="max-width:1100px;margin:0 auto">${block('Create', 'AI drafts the practice. You stay in control.', 'Turn the materials you already use into a ready-to-publish practice set.', ['Paste notes or upload a PDF, Word document, image or text file', 'Get a cheat sheet and up to 15 questions with three hints each', 'Edit any question, answer, concept or hint before students see it', 'Multiple-choice and numeric questions'])}
${block('Practise', 'Guided hints keep students thinking', 'When students are stuck, they unlock up to three hints for each question, in order. The answer is checked on the server and never shown.', ['Hint 1 recalls the rule, hint 2 suggests a strategy, hint 3 sets up the first step', 'Cheat sheet pinned beside every question', 'Progress saved automatically; students can reset and retry', 'AI study assistant available outside practice, paused during it'])}
${block('Understand', 'Know exactly what to re-teach', 'Insights update as students practise, so you can respond in the same lesson.', ['Accuracy, attempts and hint use for each practice set', 'Question breakdown that flags concepts with high error rates', 'Student-by-question heatmap', 'CSV export for your own records'])}
${block('Support', 'Turn insights into action', 'Plan what to do about each weak concept and give individual students the help they need.', ['Interventions with priority, due date, status and outcome', 'Personal feedback with an AI-drafted starting point', 'Optional meeting invite with date, time and topic', 'Students reply directly, so you know the message landed'])}
${block('Platform', 'Built for reliability and privacy', 'TutorPulse is a cloud-native application made of independent services.', ['Seven Node.js microservices behind a single API gateway', 'Role-based access for administrators, teachers and students', 'Runs on Kubernetes with load-balanced, self-healing services', 'Data stored in MongoDB Atlas, one database per service'])}</div>
<section class="cta" style="margin-top:20px"><h2>Ready to try it with your class?</h2><a class="btn lg" href="#/register">Get started free</a></section>`;
}
function pricingPage() {
  return `<div class="pg-hero"><span class="eyebrow">Pricing</span><h1>Free for every classroom</h1><p>TutorPulse is free for teachers and students. Schools that need central management can talk to us about a school plan.</p></div>
<div class="cards3" style="max-width:1080px;margin:0 auto">
<div class="tilt price"><b>Student</b><div class="amt">Free</div><p class="mut">For learners joining a teacher's class.</p>${ticks(['Join unlimited classes', 'Guided hints and cheat sheets', 'Progress tracking and leaderboard', 'Teacher feedback and replies', 'AI study assistant'])}<a class="btn sec full" href="#/register">Sign up as a student</a></div>
<div class="tilt price pop"><b>Teacher</b><div class="amt">Free</div><p class="mut">Everything you need to run your classes.</p>${ticks(['Unlimited classes and practice sets', 'AI practice generation from your files', 'Class insights, heatmap and CSV export', 'Interventions, feedback and meeting invites'])}<a class="btn full" href="#/register">Sign up as a teacher</a></div>
<div class="tilt price"><b>School</b><div class="amt" style="font-size:30px">Custom</div><p class="mut">For departments and whole schools.</p>${ticks(['Administrator accounts and user management', 'School-wide view of every class', 'Onboarding and training for staff', 'Priority support'])}<a class="btn sec full" href="#/about">Contact us</a></div></div>
<div class="faq" style="max-width:760px;margin:48px auto 20px"><h2 style="text-align:center;margin-bottom:10px">Frequently asked questions</h2>
${[['Is TutorPulse really free?', 'Yes. Teacher and student accounts are free. A school plan is only needed for central administration and support.'], ['Which subjects does it support?', 'TutorPulse is designed for STEM subjects: mathematics, physics, chemistry and biology. Any notes you upload can be turned into practice.'], ['Do students see the answers?', 'No. Answers are checked on the server. Students get up to three hints per question instead.'], ['Can I edit what the AI generates?', 'Always. Every question, answer, concept, hint and cheat-sheet line can be edited before and after publishing.']].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
}
function aboutPage() {
  return `<div class="pg-hero"><span class="eyebrow">About</span><h1>Helping teachers see learning as it happens</h1><p>Most gaps in understanding only show up in the exam, when it is too late to fix them. TutorPulse makes them visible during practice, while there is still time to teach.</p></div>
<div class="cols even" style="max-width:1080px;margin:0 auto">
<div class="tilt"><h3 style="font-size:18px">The problem</h3><p class="mut" style="margin-top:8px">Teachers rarely have time to write enough practice, and homework results arrive too late and say too little. Students who get stuck often give up or copy an answer, so the misunderstanding stays hidden.</p></div>
<div class="tilt"><h3 style="font-size:18px">Our approach</h3><p class="mut" style="margin-top:8px">AI drafts practice from the teacher's own notes. Students get hints instead of answers, so they keep thinking. Every attempt and hint becomes data that shows teachers which concepts need attention.</p></div>
<div class="tilt"><h3 style="font-size:18px">Who it is for</h3><p class="mut" style="margin-top:8px">Secondary and pre-university STEM teachers, tutors and their students, including IGCSE and A-Level classes.</p></div>
<div class="tilt"><h3 style="font-size:18px">The project</h3><p class="mut" style="margin-top:8px">TutorPulse was designed and built by Meysorng Van, an ICT student at the American University of Phnom Penh, as a cloud computing project using microservices, Docker, Kubernetes and a cloud database.</p></div></div>
<section class="cta" style="margin-top:40px"><h2>Have a question or want TutorPulse for your school?</h2><p style="opacity:.85;margin:-8px 0 22px">Create a free account to try it, or ask your school administrator to get in touch.</p><a class="btn lg" href="#/register">Get started free</a></section>`;
}

/* ---------- UI kit ---------- */
const I = {
  home: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  users: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  out: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h11"/></svg>',
  book: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  doc: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/></svg>',
  msg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>',
  cal: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  key: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/></svg>',
  upload: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
};
const PALETTE = ['#7c5cff', '#0ea5e9', '#ec4899', '#22c55e', '#f59e0b', '#8b5cf6', '#14b8a6', '#f43f5e'];
const hue = s => PALETTE[[...String(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatar = (n, cls = '') => `<span class="avatar ${cls}" style="background:${hue(n)}">${esc(initials(n))}</span>`;
const pageHead = (title, sub, actions = '', crumbs = '') => `<div class="ph"><div>${crumbs ? `<div class="crumbs">${crumbs}</div>` : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
const crumb = (...xs) => xs.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : `<b style="color:var(--ink2);font-weight:500">${esc(t)}</b>`).join('<span>/</span>');
// Grading: every question is worth 10 points. The grade is based on the questions a student has tried,
// so it reflects how well they work, while "out of" shows the total available in the class.
const POINTS_PER_Q = 10;
const maxPoints = sets => sets.filter(s => s.published !== false).reduce((a, s) => a + (s.questions ? s.questions.length : 0), 0) * POINTS_PER_Q;
const gradeOf = r => { const tried = r && r.tried ? r.tried * POINTS_PER_Q : 0; if (!tried) return null;
  const pct = Math.round(r.score / tried * 100);
  return { pct, letter: pct >= 85 ? 'A' : pct >= 70 ? 'B' : pct >= 55 ? 'C' : pct >= 40 ? 'D' : 'F' }; };
const gradeTag = g => g ? `<span class="tag ${g.letter === 'A' || g.letter === 'B' ? 'g' : g.letter === 'C' ? 'y' : 'r'}">${g.letter}</span>` : '<span class="mut small">–</span>';
const stat = (label, value, hint = '', icon = '') => `<div class="stat"><div class="l">${icon}${label}</div><div class="v">${value}</div>${hint ? `<div class="h">${hint}</div>` : ''}</div>`;
const empty = (icon, title, text, action = '') => `<div class="empty"><div class="ic">${icon}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;
const codeChip = code => `<span class="chip">${esc(code)}<button data-a="copy" data-v="${esc(code)}" title="Copy code">Copy</button></span>`;
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';

/* ---------- app shell (sidebar layout for signed-in pages) ---------- */
function shell(html) {
  const h = location.hash, on = x => (h === x || h.startsWith(x + '/') ? 'on' : '');
  const cls = (S.classes || []);
  let nav = `<a class="nv ${h === '#/dash' ? 'on' : ''}" href="#/dash">${I.home} ${me.role === 'admin' ? 'Administration' : 'Dashboard'}</a>`;
  if (me.role !== 'admin') {
    nav += `<div class="grp">${me.role === 'teacher' ? 'My classes' : 'Enrolled classes'}</div>` +
      cls.map(c => `<a class="nv ${h === '#/class/' + c.id || (S.lastClass === c.id && /^#\/(set|practice)\//.test(h)) ? 'on' : ''}" href="#/class/${c.id}"><i class="dot" style="background:${hue(c.id)}"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span></a>`).join('') +
      `<a class="nv" href="#/dash" data-a="${me.role === 'teacher' ? 'openNewClass' : 'focusJoin'}" style="color:var(--pri)">${I.plus} ${me.role === 'teacher' ? 'New class' : 'Join a class'}</a>`;
  } else {
    nav += `<div class="grp">Manage</div><a class="nv ${h === '#/dash' && aTab === 'users' ? 'on' : ''}" href="#/dash" data-a="aTab" data-v="users">${I.users} Users</a><a class="nv ${h === '#/dash' && aTab === 'classes' ? 'on' : ''}" href="#/dash" data-a="aTab" data-v="classes">${I.book} All classes</a>`;
  }
  nav += `<div class="grp">Account</div><a class="nv ${on('#/profile')}" href="#/profile">${I.user} Profile & password</a><a class="nv ${on('#/history')}" href="#/history">${I.clock} Login history</a>`;
  return `<div class="shell"><aside class="side"><a class="lg" href="#/dash"><span class="lg-mark">${I.spark}</span><span>Tutor<b>Pulse</b></span></a>${nav}
<div class="me">${avatar(me.name)}<div style="min-width:0;flex:1"><div class="nm">${esc(me.name)}</div><div class="rl">${esc(roleName(me.role))}</div></div><button class="btn ghost sm" data-a="logout" title="Log out">${I.out}</button></div></aside>
<div class="scrim" data-a="toggleNav"></div><div class="main"><div class="mtop"><button class="btn ghost sm" data-a="toggleNav">${I.menu}</button><b>Tutor<span style="color:var(--pri)">Pulse</span></b></div><div class="content">${html}</div></div></div>`;
}

/* ---------- auth ---------- */
function authPage(m) {
  const reg = m === 'register';
  const pts = ['AI turns lesson notes into practice sets in seconds', 'Students get step-by-step hints, never the answer', 'Live Gap Radar shows exactly where the class is stuck'];
  return `<div class="auth"><div class="brand"><a class="lg" href="#/"><span class="lg-mark" style="background:rgba(255,255,255,.18)">${I.spark}</span><span>Tutor<b>Pulse</b></span></a>
<div><h2>${reg ? 'Start teaching smarter today.' : 'Welcome back to your classroom.'}</h2><p style="font-size:16px;opacity:.85">Guided practice and live class insights for STEM teachers and students.</p>
<ul>${pts.map(p => `<li><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#b6ff3c" stroke-width="2.5" stroke-linecap="round"><path d="M20 6 9 17l-5-5"/></svg>${p}</li>`).join('')}</ul></div>
<p style="opacity:.6;font-size:13px">© 2026 TutorPulse</p></div>
<div class="form"><div class="box"><a href="#/" class="small mut" style="display:inline-flex;gap:6px;align-items:center;margin-bottom:28px">${I.back} Back to home</a>
<h1>${reg ? 'Create your account' : 'Log in'}</h1><p class="mut">${reg ? 'Choose how you will use TutorPulse.' : 'Enter your email and password to continue.'}</p>
${reg ? `<label class="fl">I am a</label><div class="roles"><button type="button" data-a="pickRole" data-v="student" class="on">${I.book}<b>Student</b><span>Join classes and practise</span></button><button type="button" data-a="pickRole" data-v="teacher">${I.users}<b>Teacher</b><span>Create classes and sets</span></button></div><input type="hidden" id="f-role" value="student">
<label class="fl" for="f-name">Full name</label><input id="f-name" placeholder="e.g. Dara Kim" autocomplete="name">` : ''}
<label class="fl" for="f-email">Email</label><input id="f-email" type="email" placeholder="you@school.edu" autocomplete="email">
<label class="fl" for="f-pass">Password</label><input id="f-pass" type="password" placeholder="${reg ? 'At least 8 characters, a letter and a number' : 'Your password'}" autocomplete="${reg ? 'new-password' : 'current-password'}">
<button class="btn full lg" data-a="${m}" data-enter style="margin-top:20px">${reg ? 'Create account' : 'Log in'}</button><div class="err" id="aerr"></div>
<p class="mut" style="margin-top:18px;text-align:center">${reg ? 'Already have an account? <a href="#/login">Log in</a>' : 'New to TutorPulse? <a href="#/register">Create an account</a>'}</p></div></div></div>`;
}
async function doLogin(email, password) {
  const r = await api('POST', '/auth/login', { email, password });
  setSession(r.token, r.user); go('#/dash');
}

/* ---------- teacher ---------- */
async function tDash() {
  const cs = S.classes = await api('GET', '/classes');
  const per = await Promise.all(cs.map(c => Promise.all([api('GET', `/content/classes/${c.id}/sets`).catch(() => []), api('GET', `/classes/${c.id}/feedback`).catch(() => [])])));
  const sets = per.flatMap(p => p[0]), fbs = per.flatMap(p => p[1]);
  const students = new Set(cs.flatMap(c => c.studentIds)).size, pub = sets.filter(s => s.published).length;
  const replies = fbs.filter(f => f.studentResponse).length, pending = fbs.filter(f => !f.studentResponse).length;
  const steps = [
    ['Create a class', 'Give your class a name', cs.length > 0, 'openNewClass'],
    ['Invite students', 'Share the 6-letter class code', students > 0, cs[0] ? 'goShare' : 'openNewClass'],
    ['Create a practice set', 'Paste notes or upload a file', sets.length > 0, cs[0] ? 'goSets' : 'openNewClass'],
    ['Publish it', 'Students see published sets only', pub > 0, cs[0] ? 'goSets' : 'openNewClass'],
    ['Send feedback', 'Coach students one-on-one', fbs.length > 0, cs[0] ? 'goStudents' : 'openNewClass'],
  ];
  const next = steps.findIndex(s => !s[2]), showNew = S.newClass || !cs.length;
  const newForm = `<div class="card" id="newClassCard" ${showNew ? '' : 'hidden'}><div class="card-h"><div><h2>Create a new class</h2><p class="mut">You will get a class code to share with your students.</p></div>${cs.length ? `<button class="btn ghost sm" data-a="closeNewClass">${I.x}</button>` : ''}</div>
<div class="row"><input id="c-name" placeholder="e.g. Grade 10 Algebra — Section A" style="flex:1;min-width:220px" data-enter-for="newClass"><button class="btn" data-a="newClass">${I.plus} Create class</button></div></div>`;
  const cards = cs.map((c, i) => { const ss = per[i][0], p = ss.filter(s => s.published).length;
    return `<div class="ccard"><div class="top" style="background:${hue(c.id)}"></div><div class="bd"><div class="row sb"><h3><a href="#/class/${c.id}" style="color:inherit">${esc(c.name)}</a></h3></div>${codeChip(c.code)}
<div class="meta"><span>${I.users} ${c.studentIds.length} student${c.studentIds.length === 1 ? '' : 's'}</span><span>${I.doc} ${p} published${ss.length - p ? ` · ${ss.length - p} draft` : ''}</span></div></div>
<div class="ft"><span class="mut">${c.studentIds.length ? 'Active' : 'Waiting for students'}</span><a href="#/class/${c.id}" style="font-weight:600;display:inline-flex;gap:4px;align-items:center">Open ${I.arrow}</a></div></div>`; }).join('');
  return pageHead(`${greet()}, ${esc(me.name.split(' ')[0])}`, 'Here is an overview of your classes and practice activity.', `<button class="btn" data-a="openNewClass">${I.plus} New class</button>`) +
    `<div class="stats">${stat('Classes', cs.length, '', I.book)}${stat('Students', students, 'across all classes', I.users)}${stat('Published sets', pub, `${sets.length - pub} in draft`, I.doc)}${stat('Feedback replies', replies, `${pending} awaiting reply`, I.msg)}</div>
${next >= 0 ? `<div class="card"><div class="card-h"><div><h2>Getting started</h2><p class="mut">${steps.filter(s => s[2]).length} of ${steps.length} steps complete. Follow these to get your class practising.</p></div><div class="bar" style="width:160px;margin-top:8px"><i style="width:${pct(steps.filter(s => s[2]).length, steps.length)}%"></i></div></div>
<div class="checklist">${steps.map((s, k) => `<button class="ck ${s[2] ? 'done' : ''} ${k === next ? 'next' : ''}" data-a="${s[3]}"><span class="bx">${s[2] ? I.check : k + 1}</span><span><div class="t">${s[0]}</div><div class="s">${s[1]}</div></span></button>`).join('')}</div></div>` : ''}
${newForm}<div class="row sb" style="margin:6px 0 14px"><h2>Your classes</h2><span class="mut small">${cs.length} class${cs.length === 1 ? '' : 'es'}</span></div>
${cs.length ? `<div class="ccards">${cards}<button class="ccard add" data-a="openNewClass" style="cursor:pointer;font:inherit">${I.plus}<b style="margin-top:6px">New class</b></button></div>` : `<div class="card">${empty(I.book, 'No classes yet', 'Create your first class above, then share its code with your students.')}</div>`}`;
}
const footer = () => '';
async function tClass(id) {
  const c = await api('GET', '/classes/' + id);
  const admin = me.role === 'admin'; if (admin) { S.tab = 'radar'; S.radarSet = ''; S.sets = []; }
  if (S.forceTab) { S.tab = S.forceTab; S.forceTab = null; S.lastClass = id; } else if (S.lastClass !== id || S.tabFor !== id) { S.lastClass = id; S.activeStudent = null; S.fbEdit = null; S.ivEdit = null; if (!admin) S.tab = 'sets'; }
  S.tabFor = id;
  let body = '';
  if (S.tab === 'sets') {
    S.sets = await api('GET', `/content/classes/${id}/sets`);
    const list = S.sets.length ? S.sets.map(s => `<div class="list-row"><span class="ic-sq ${s.published ? 'g' : 'y'}">${I.doc}</span><div class="grow"><div class="t">${esc(s.title)}</div><div class="s">${s.questions.length} question${s.questions.length === 1 ? '' : 's'} · ${s.published ? '<span style="color:var(--ok)">Published</span> · visible to students' : '<span style="color:var(--warn)">Draft</span> · only you can see it'}</div></div><a class="btn sec sm" href="#/set/${s.id}">${s.published ? 'Edit' : 'Review & publish'}</a></div>`).join('')
      : empty(I.doc, 'No practice sets yet', 'Use the form on the right to turn your lesson notes into a practice set.');
    body = `<div class="cols"><div><div class="card pad0"><div style="padding:18px 18px 8px" class="card-h"><div><h2>Practice sets</h2><p class="mut">Students only see sets you publish.</p></div></div>${list}</div></div>
<div><div class="card"><h2>Create a practice set</h2><p class="mut small" style="margin-bottom:6px">Paste your lesson notes or upload a file. AI drafts a cheat sheet, questions and three hints per question. You review everything before publishing.</p>
<label class="fl" for="s-title">Title</label><input id="s-title" placeholder="e.g. Quadratic equations">
<label class="fl" for="s-notes">Lesson notes</label><textarea id="s-notes" placeholder="Paste notes, formulas or key ideas…"></textarea><p class="mut small" style="margin-top:6px">Write at least a few sentences so AI has enough to work with.</p>
<label class="fl" for="s-file">Or upload a file <span class="mut" style="font-weight:400">(PDF, Word, image, text)</span></label><input type="file" id="s-file" accept=".pdf,.doc,.docx,.txt,.md,.csv,.rtf,.png,.jpg,.jpeg,.webp">
<button class="btn full" data-a="createSet" style="margin-top:16px">${I.spark} Generate practice set</button><p class="mut small" style="margin-top:8px;text-align:center">Opens the editor so you can review before students see it.</p></div></div></div>`;
  } else if (S.tab === 'ranking') {
    const [rk, fbs, st, allSets] = await Promise.all([api('GET', `/analytics/classes/${id}/ranking`), api('GET', `/classes/${id}/feedback`), api('GET', `/classes/${id}/students`), api('GET', `/content/classes/${id}/sets`).catch(() => [])]);
    const maxP = maxPoints(allSets.filter(x => x.published));
    const enrolled = new Map(); st.students.forEach(s => enrolled.set(s.id, s.name)); rk.forEach(r => enrolled.delete(r.studentId));
    enrolled.forEach((name, sId) => rk.push({ studentId: sId, name, solved: 0, attempts: 0, accuracy: 0, clues: 0, score: 0 }));
    rk.sort((a, b) => (b.score - a.score) || (b.accuracy - a.accuracy)); rk.forEach((r, k) => { r.rank = k + 1; });
    const cur = S.activeStudent || (rk[0] ? { id: rk[0].studentId, name: rk[0].name, area: '' } : null);
    const fbCount = sid => fbs.filter(f => f.studentId === sid).length;
    const table = rk.length ? `<div class="tbl"><table><tr><th>#</th><th>Student</th><th>Score</th><th>Grade</th><th>Accuracy</th><th>Solved</th><th></th></tr>
${rk.map(r => `<tr class="${cur && cur.id === r.studentId ? 'me' : ''}"><td><span class="rank-badge ${r.rank <= 3 ? 'rank-' + r.rank : ''}">${r.rank}</span></td><td><div class="who-cell">${avatar(r.name)}<div><b>${esc(r.name)}</b>${fbCount(r.studentId) ? `<div class="mut small">${fbCount(r.studentId)} sent</div>` : ''}</div></div></td><td><b>${r.score}</b> <span class="mut small">/ ${maxP} pts</span></td><td>${gradeTag(gradeOf(r))}</td><td><div class="row" style="gap:8px;flex-wrap:nowrap"><div class="bar ${r.accuracy >= 70 ? 'g' : r.accuracy >= 40 ? 'y' : 'r'}" style="width:70px"><i style="width:${r.accuracy}%"></i></div>${r.accuracy}%</div></td><td>${r.solved}</td><td style="text-align:right"><button class="btn ${cur && cur.id === r.studentId ? '' : 'sec'} sm" data-a="selStudent" data-v="${encodeURIComponent(JSON.stringify({ id: r.studentId, name: r.name }))}">${I.msg} Feedback</button></td></tr>`).join('')}</table></div>`
      : empty(I.users, 'No students yet', 'Share your class code from the Settings tab so students can join.', `<button class="btn" data-a="tab" data-v="share">Get class code</button>`);
    const composer = cur ? `<div class="card" id="fbComposer"><div class="who-cell" style="margin-bottom:14px">${avatar(cur.name, 'lg')}<div><div class="mut small">Feedback for</div><h2 style="margin:0">${esc(cur.name)}</h2></div></div>
<label class="fl" for="fb-area">Area to improve</label><input id="fb-area" placeholder="e.g. Discriminant and sign errors" value="${esc(cur.area || '')}">
<div class="row sb" style="margin-top:14px"><label class="fl" for="fb-text" style="margin:0">Message</label><button class="btn ghost sm" data-a="genAITemplate" style="color:var(--pri)">${I.spark} Draft with AI</button></div>
<textarea id="fb-text" placeholder="Write personalised feedback, or let AI draft it for you…" style="min-height:110px;margin-top:6px"></textarea>
<label class="fl">Meeting <span class="mut" style="font-weight:400">(optional)</span></label><div class="grid2"><input type="date" id="fb-date"><input type="time" id="fb-time"></div><input type="text" id="fb-topic" placeholder="Topic, e.g. 1-on-1 concept review" style="margin-top:8px">
<button class="btn full" data-a="sendStudentFeedback" style="margin-top:16px">Send to ${esc(cur.name.split(' ')[0])}</button></div>` : '';
    const fbItem = f => S.fbEdit === f.id ? `<div class="feedback-card"><b>Edit feedback for ${esc(f.studentName || 'Student')}</b>
<label class="fl">Area to improve</label><input id="fe-area" value="${esc(f.areaToImprove)}"><label class="fl">Message</label><textarea id="fe-text" style="min-height:80px">${esc(f.feedbackText)}</textarea>
<label class="fl">Meeting</label><div class="grid2"><input type="date" id="fe-date" value="${esc(f.meetingDate)}"><input type="time" id="fe-time" value="${esc(f.meetingTime)}"></div><input id="fe-topic" value="${esc(f.meetingTopic)}" placeholder="Meeting topic" style="margin-top:8px">
<div class="row" style="margin-top:12px"><button class="btn" data-a="saveFb" data-v="${f.id}">Save changes</button><button class="btn sec" data-a="cancelFb">Cancel</button></div></div>`
      : `<div class="feedback-card"><div class="row sb"><div class="who-cell">${avatar(f.studentName)}<div><b>${esc(f.studentName || 'Student')}</b><div class="mut small">${fmtDate(f.createdAt)}</div></div></div><div class="row" style="gap:6px">${f.studentResponse ? '<span class="tag g">Replied</span>' : '<span class="tag">Awaiting reply</span>'}<button class="btn ghost sm" data-a="editFb" data-v="${f.id}">Edit</button><button class="btn ghost sm" style="color:var(--bad)" data-a="delFb" data-v="${f.id}">Delete</button></div></div>
${f.areaToImprove ? `<div style="margin-top:10px"><span class="tag y">Focus: ${esc(f.areaToImprove)}</span></div>` : ''}<p>${esc(f.feedbackText)}</p>
${f.meetingDate ? `<div class="meet">${I.cal} ${esc(fmtDate(f.meetingDate))}${f.meetingTime ? ' at ' + esc(f.meetingTime) : ''}${f.meetingTopic ? ' · ' + esc(f.meetingTopic) : ''}</div>` : ''}
${f.studentResponse ? `<div class="reply"><b style="color:var(--ok)">Reply:</b> ${esc(f.studentResponse)}</div>` : ''}</div>`;
    body = `<div class="cols"><div><div class="card"><div class="card-h"><div><h2>Students & scores</h2><p class="mut">Ranked by practice score. Pick a student to send feedback.</p></div></div>${table}</div>
<div class="card"><div class="card-h"><div><h2>Feedback history</h2><p class="mut">Messages and meetings you have sent in this class.</p></div></div>${fbs.length ? fbs.map(fbItem).join('') : '<p class="mut">No feedback sent yet.</p>'}</div></div><div>${composer}</div></div>`;
  } else if (S.tab === 'share') {
    const st = await api('GET', `/classes/${id}/students`);
    body = `<div class="cols even"><div><div class="card"><h2>Class code</h2><p class="mut">Students sign up, choose <b>Join a class</b> and enter this code.</p><div class="row sb"><div class="code">${esc(c.code)}</div><button class="btn" data-a="copy" data-v="${esc(c.code)}">Copy code</button></div>
<div class="callout" style="margin:0"><span>${I.users}</span><span>Share it in class or on your LMS. If it leaks, regenerate it: existing students stay enrolled.</span></div>
<div class="row" style="margin-top:14px"><button class="btn sec" data-a="regenCode">Regenerate code</button></div></div>
<div class="card"><h2>Class name</h2><div class="row" style="margin-top:10px"><input id="r-name" value="${esc(c.name)}" style="flex:1;min-width:200px" data-enter-for="renameClass"><button class="btn sec" data-a="renameClass">Save</button></div></div>
<div class="card" style="border-color:rgba(255,93,115,.35)"><h2 style="color:var(--bad)">Danger zone</h2><p class="mut" style="margin-bottom:12px">Deleting the class removes its practice sets, attempts and feedback for everyone.</p><button class="btn dng" data-a="delClass">Delete this class</button></div></div>
<div><div class="card"><div class="card-h"><div><h2>Roster</h2><p class="mut">Students enrolled in this class.</p></div></div>${st.students.length ? st.students.map(s => `<div class="item"><div class="who-cell">${avatar(s.name)}<b>${esc(s.name)}</b></div><button class="btn ghost sm" style="color:var(--bad)" data-a="removeStudent" data-v="${s.id}">Remove</button></div>`).join('') : empty(I.users, 'Nobody has joined yet', 'Share the class code to get started.')}</div></div></div>`;
  } else {
    if (!admin) { S.sets = await api('GET', `/content/classes/${id}/sets`); if (!S.radarSet || !S.sets.find(s => s.id === S.radarSet)) S.radarSet = (S.sets[0] || {}).id || ''; }
    const sel = admin || !S.sets.length ? '' : `<div class="card" style="padding:14px 18px"><div class="row sb"><div class="row"><span class="mut small" style="font-weight:600">Practice set</span><select id="radar-set">${S.sets.map(s => `<option value="${s.id}" ${s.id === S.radarSet ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select></div><button class="btn sec sm" data-a="csv">Export CSV</button></div></div>`;
    body = sel + `<div id="radarBox">${await radarHtml(id)}</div><div id="ivBox">${await ivHtml(id)}</div>`;
  }
  const tabs = admin ? '' : '<div class="tabs">' + [['sets', 'Practice sets', I.doc], ['ranking', 'Students & feedback', I.users], ['radar', 'Insights', I.chart], ['share', 'Settings', I.gear]].map(t => `<button data-a="tab" data-v="${t[0]}" class="${S.tab === t[0] ? 'on' : ''}">${t[2]}${t[1]}</button>`).join('') + '</div>';
  const invite = !admin && !c.studentIds.length && S.tab !== 'share' ? `<div class="callout"><span>${I.users}</span><div style="flex:1"><b>Invite your students.</b> Share class code <b style="font-family:ui-monospace,monospace;letter-spacing:.1em;color:var(--pri)">${esc(c.code)}</b> so they can join. Then create and publish a practice set.</div><button class="btn sm" data-a="copy" data-v="${esc(c.code)}">Copy code</button></div>` : '';
  return pageHead(esc(c.name), admin ? 'Read-only view of class insights.' : `${c.studentIds.length} student${c.studentIds.length === 1 ? '' : 's'} enrolled`, admin ? '' : codeChip(c.code), crumb([admin ? 'Administration' : 'Dashboard', '#/dash'], [c.name])) + invite + tabs + body;
}
async function radarHtml(id) {
  const q = S.radarSet ? '?setId=' + S.radarSet : '';
  const [radar, studs, concepts, matrix] = await Promise.all(['radar', 'students', 'concepts', 'matrix'].map(x => api('GET', `/analytics/classes/${id}/${x}${q}`)));
  const att = studs.reduce((a, s) => a + s.attempts, 0), ok = studs.reduce((a, s) => a + s.correct, 0), cl = studs.reduce((a, s) => a + s.clues, 0);
  const set = S.sets.find(s => s.id === S.radarSet); const nq = set ? set.questions.length : Math.max(0, ...radar.map(r => r.qIndex + 1));
  const cell = (sid, qi) => { const m = matrix.find(x => x.studentId === sid && x.qIndex === qi); if (!m) return ''; return m.solved ? (m.wrong || m.clues ? 'a' : 'g') : m.wrong ? 'r' : 'a'; };
  const fl = concepts.filter(c => c.status !== 'ok');
  if (!studs.length && !radar.length) return `<div class="card">${empty(I.chart, 'No practice data yet', 'Insights appear here as soon as students start practising this set.')}</div>`;
  return `<div class="stats">${stat('Active students', studs.length)}${stat('Attempts', att)}${stat('Accuracy', att ? Math.round(ok / att * 100) + '%' : '–')}${stat('Hints per student', studs.length ? (cl / studs.length).toFixed(1) : '–')}</div>
${fl.length ? `<div class="callout warn"><span>${I.trophy}</span><div><b>${fl.length} concept${fl.length === 1 ? ' needs' : 's need'} attention:</b> ${fl.map(c => `${esc(c.concept || 'Unknown')} (${Math.round(c.wrongRate * 100)}% wrong, ${c.avgClues} hint${c.avgClues === 1 ? '' : 's'} per student)`).join(', ')}. Plan an intervention below.</div></div>` : ''}
<div class="cols even"><div class="card"><h2>Question breakdown</h2><p class="mut" style="margin-bottom:12px">Wrong-answer rate for each question.</p><div class="tbl"><table><tr><th>Question</th><th>Attempts</th><th>Wrong rate</th><th>Status</th></tr>${radar.length ? radar.map(r => `<tr><td><b>Q${r.qIndex + 1}</b> <span class="mut">${esc(r.concept || '')}</span></td><td>${r.attempts}</td><td><div class="row" style="gap:8px;flex-wrap:nowrap"><div class="bar ${r.status === 'flagged' ? 'r' : r.status === 'watch' ? 'y' : 'g'}" style="width:80px"><i style="width:${Math.round(r.wrongRate * 100)}%"></i></div>${Math.round(r.wrongRate * 100)}%</div></td><td>${tag(r.status)}</td></tr>`).join('') : '<tr><td colspan="4" class="mut">Waiting for students to practise.</td></tr>'}</table></div></div>
<div class="card"><h2>Heatmap</h2><p class="mut" style="margin-bottom:12px">Each row is a student, each column a question.</p><div class="tbl"><table class="hm"><tr><th></th>${Array.from({ length: nq }, (_, i) => `<th>Q${i + 1}</th>`).join('')}</tr>${studs.map(s => `<tr><td>${esc(s.name)}</td>${Array.from({ length: nq }, (_, i) => `<td><i class="cell ${cell(s.studentId, i)}"></i></td>`).join('')}</tr>`).join('')}</table></div>
<div class="legend"><span><i style="background:#22c55e"></i>Solved cleanly</span><span><i style="background:#f59e0b"></i>Needed help</span><span><i style="background:#ef4444"></i>Stuck</span><span><i style="background:var(--line)"></i>Not tried</span></div></div></div>`;
}
const IV_ST = { open: 'Open', in_progress: 'In progress', done: 'Done' };
async function ivHtml(id) {
  const admin = me.role === 'admin';
  const [list, concepts] = await Promise.all([api('GET', `/analytics/classes/${id}/interventions${S.ivFilter ? '?status=' + S.ivFilter : ''}`), api('GET', `/analytics/classes/${id}/concepts`)]);
  const flagged = concepts.filter(c => c.status !== 'ok' && c.concept);
  const form = admin ? '' : `<div class="q" style="background:var(--surface2)"><h3>Plan an intervention</h3>
${flagged.length ? `<div class="row" style="gap:6px;margin-top:10px"><span class="mut small">Suggested:</span>${flagged.map(c => `<button class="btn sec sm" data-a="pickIv" data-v="${esc(c.concept)}">${esc(c.concept)}</button>`).join('')}</div>` : ''}
<div class="grid2" style="margin-top:10px"><input id="iv-concept" list="iv-concepts" placeholder="Concept, e.g. Discriminant"><select id="iv-priority" style="width:100%"><option value="high">High priority</option><option value="medium" selected>Medium priority</option><option value="low">Low priority</option></select></div>
<datalist id="iv-concepts">${concepts.filter(c => c.concept).map(c => `<option value="${esc(c.concept)}">`).join('')}</datalist>
<textarea id="iv-action" placeholder="Action plan, e.g. Re-teach b² − 4ac with 3 worked examples on Friday" style="min-height:70px;margin-top:8px"></textarea>
<div class="row" style="margin-top:8px"><label class="mut small" for="iv-due">Due</label><input type="date" id="iv-due" style="width:auto"><button class="btn" data-a="addIv" style="margin-left:auto">Add intervention</button></div></div>`;
  const item = v => S.ivEdit === v.id ? `<div class="feedback-card"><b>${esc(v.concept)}</b>
<textarea id="ive-action" style="min-height:70px;margin-top:8px">${esc(v.action)}</textarea>
<div class="grid2" style="margin-top:8px"><select id="ive-priority" style="width:100%">${['high', 'medium', 'low'].map(p => `<option value="${p}" ${v.priority === p ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)} priority</option>`).join('')}</select><input type="date" id="ive-due" value="${esc(v.dueDate)}"></div>
<input id="ive-outcome" value="${esc(v.outcome)}" placeholder="Outcome, e.g. wrong-answer rate dropped to 20%" style="margin-top:8px">
<div class="row" style="margin-top:10px"><button class="btn" data-a="saveIv" data-v="${v.id}">Save changes</button><button class="btn sec" data-a="cancelIv">Cancel</button></div></div>`
    : `<div class="feedback-card"><div class="row sb"><div class="row" style="gap:8px"><b>${esc(v.concept)}</b><span class="tag ${v.priority === 'high' ? 'r' : v.priority === 'medium' ? 'y' : 'g'}" style="text-transform:capitalize">${esc(v.priority)}</span></div>
<div class="row" style="gap:6px">${admin ? `<span class="tag ${v.status === 'done' ? 'g' : 'y'}">${IV_ST[v.status]}</span>` : `<select data-ivid="${v.id}">${Object.entries(IV_ST).map(([k, n]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn ghost sm" data-a="editIv" data-v="${v.id}">Edit</button><button class="btn ghost sm" style="color:var(--bad)" data-a="delIv" data-v="${v.id}">Delete</button>`}</div></div>
<p>${esc(v.action)}</p><div class="mut small" style="margin-top:8px">${v.dueDate ? `Due ${esc(fmtDate(v.dueDate))} · ` : ''}At creation: ${v.snapshot ? `${Math.round((v.snapshot.wrongRate || 0) * 100)}% wrong, ${v.snapshot.avgClues || 0} hints per student` : 'no data'}</div>
${v.outcome ? `<div class="reply"><b style="color:var(--ok)">Outcome:</b> ${esc(v.outcome)}</div>` : ''}</div>`;
  return `<div class="card"><div class="card-h"><div><h2>Interventions</h2><p class="mut">Your action plan for the weak concepts above.</p></div><select id="iv-filter"><option value="">All statuses</option>${Object.entries(IV_ST).map(([k, n]) => `<option value="${k}" ${S.ivFilter === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
${form}${list.length ? list.map(item).join('') : '<p class="mut" style="margin-top:12px">No interventions yet.</p>'}</div>`;
}

async function refreshIv() { const box = $('#ivBox'); if (box) box.innerHTML = await ivHtml(cid()); }
async function refreshRadar() {
  const box = $('#radarBox'); if (!box || S.tab !== 'radar') return stopTimer();
  try { box.innerHTML = await radarHtml(cid()); } catch (e) { stopTimer(); }
}

/* ---------- teacher: set editor ---------- */
const blankQ = () => ({ type: 'mcq', q: '', options: ['', '', '', ''], answer: '', concept: '', clues: ['', '', ''] });
async function tSet(id) {
  const s = await api('GET', '/content/sets/' + id); S.draft = JSON.parse(JSON.stringify(s));
  return setEditor();
}
const ansOpts = q => `<option value="">Choose the correct option…</option>` + (q.options || []).map((o, j) => o.trim() ? `<option value="${esc(o)}" ${o === q.answer ? 'selected' : ''}>${'ABCD'[j]}. ${esc(o)}</option>` : '').join('');
function setEditor() {
  const d = S.draft, cls = (S.classes || []).find(c => c.id === d.classId);
  S.lastClass = d.classId;
  const incomplete = d.questions.filter(q => !q.q.trim() || !String(q.answer).trim()).length;
  return pageHead(`${esc(d.title)}`,
    d.published ? 'Published · students in this class can practise this set.' : 'Draft · review the questions, then publish to your class.',
    `<a class="btn sec" href="#/class/${d.classId}">${I.back} Back to class</a>`, crumb(['Dashboard', '#/dash'], [cls ? cls.name : 'Class', '#/class/' + d.classId], [d.title])) +
  `<div class="cols"><div>
<div class="card"><div class="card-h"><div><h2>Questions</h2><p class="mut">${d.questions.length} of 15 · each question has three hints: rule, strategy, first step.</p></div>${incomplete ? `<span class="tag y">${incomplete} incomplete</span>` : '<span class="tag g">All complete</span>'}</div>
${d.questions.length ? '' : empty(I.doc, 'No questions yet', 'Add a question or regenerate from your notes.')}
${d.questions.map((q, i) => `<div class="q"><div class="qh"><div class="row" style="gap:10px"><span class="qn">${i + 1}</span><select data-f="type" data-i="${i}"><option value="mcq" ${q.type === 'mcq' ? 'selected' : ''}>Multiple choice</option><option value="num" ${q.type === 'num' ? 'selected' : ''}>Numeric answer</option></select></div><button class="btn ghost sm" style="color:var(--bad)" data-a="delQ" data-v="${i}">${I.x} Remove</button></div>
<label class="fl" style="margin-top:0">Question</label><input data-f="q" data-i="${i}" value="${esc(q.q)}" placeholder="Type the question">
${q.type === 'mcq' ? `<label class="fl">Options</label><div class="grid2">${(q.options || ['', '', '', '']).map((o, j) => `<input data-f="opt" data-i="${i}" data-j="${j}" value="${esc(o)}" placeholder="Option ${'ABCD'[j]}">`).join('')}</div>` : ''}
<div class="grid2"><div><label class="fl">Correct answer</label>${q.type === 'mcq' ? `<select data-f="answer" data-i="${i}" style="width:100%">${ansOpts(q)}</select>` : `<input data-f="answer" data-i="${i}" value="${esc(q.answer)}" inputmode="decimal" placeholder="e.g. 3">`}</div><div><label class="fl">Concept</label><input data-f="concept" data-i="${i}" value="${esc(q.concept)}" placeholder="e.g. Factoring"></div></div>
<div class="clues-lbl">Hints</div>${['Rule recall', 'Strategy focus', 'First-step setup'].map((n, j) => `<input style="margin-top:6px" data-f="clue" data-i="${i}" data-j="${j}" value="${esc(q.clues[j] || '')}" placeholder="Hint ${j + 1} · ${n}">`).join('')}</div>`).join('')}
<button class="btn sec" data-a="addQ" style="margin-top:14px" ${d.questions.length >= 15 ? 'disabled' : ''}>${I.plus} Add question</button></div>
</div><div>
<div class="card"><h2>Details</h2><label class="fl">Title</label><input data-f="title" value="${esc(d.title)}" placeholder="Title"><label class="fl">Lesson notes</label><textarea data-f="notes" style="min-height:110px">${esc(d.notes)}</textarea>
<button class="btn sec full" data-a="regenSet" style="margin-top:10px">${I.spark} Regenerate from notes</button></div>
<div class="card"><h2>Cheat sheet</h2><p class="mut small">One item per line. Pinned beside the questions while students practise.</p><textarea data-f="cheat" style="min-height:110px;margin-top:10px">${esc(d.cheat.join('\n'))}</textarea></div>
<div class="card" style="border-color:rgba(255,93,115,.35)"><h2 style="color:var(--bad)">Delete set</h2><p class="mut small" style="margin-bottom:10px">Removes the set and all student attempts on it.</p><button class="btn dng" data-a="delSet">Delete practice set</button></div>
</div></div>
<div class="savebar"><span class="mut small" style="flex:1">${d.published ? 'Published · students see changes after you save.' : 'Draft · only you can see this set.'}</span><div class="err" id="serr" style="margin:0"></div><button class="btn sec" data-a="saveSet">Save changes</button><button class="btn ${d.published ? 'sec' : ''}" data-a="pubSet">${d.published ? 'Unpublish' : 'Save & publish'}</button></div>`;
}
function cleanSet() {
  const d = S.draft;
  return { title: d.title, notes: d.notes, cheat: d.cheat.map(x => x.trim()).filter(Boolean), questions: d.questions.map(q => ({ type: q.type, q: q.q.trim(), ...(q.type === 'mcq' ? { options: q.options.map(o => o.trim()) } : {}), answer: String(q.answer).trim(), concept: q.concept.trim(), clues: q.clues.map(c => c.trim()) })) };
}

/* ---------- student ---------- */
async function studentData(cs) {
  return Promise.all(cs.map(async c => {
    const [sets, fbs] = await Promise.all([api('GET', `/content/classes/${c.id}/sets`).catch(() => []), api('GET', `/classes/${c.id}/feedback`).catch(() => [])]);
    const progs = await Promise.all(sets.map(s => api('GET', `/practice/sets/${s.id}/progress`).catch(() => ({ solved: 0, total: s.questions.length, questions: [] }))));
    return { c, fbs, sets: sets.map((s, i) => ({ ...s, prog: progs[i] })) };
  }));
}
const setState = s => { const p = s.prog || { solved: 0, total: 0, questions: [] }; const started = p.questions.some(x => x.attempts || x.cluesUsed); return p.total && p.solved === p.total ? 'done' : started ? 'progress' : 'new'; };
const setCta = s => { const st = setState(s); return `<a class="btn ${st === 'done' ? 'sec' : ''} sm" href="#/practice/${s.id}">${st === 'done' ? 'Review' : st === 'progress' ? 'Continue' : 'Start'}</a>`; };
const setRow = (s, cname) => { const p = s.prog || { solved: 0, total: s.questions.length }, st = setState(s);
  return `<div class="list-row"><span class="ic-sq ${st === 'done' ? 'g' : st === 'progress' ? '' : 'c'}">${st === 'done' ? I.check : I.doc}</span><div class="grow"><div class="t">${esc(s.title)}</div><div class="s">${cname ? esc(cname) + ' · ' : ''}${p.solved} of ${p.total} solved</div><div class="bar ${st === 'done' ? 'g' : ''}" style="margin-top:8px;max-width:260px"><i style="width:${pct(p.solved, p.total)}%"></i></div></div>${setCta(s)}</div>`; };
async function sDash() {
  const cs = S.classes = await api('GET', '/classes');
  const data = await studentData(cs);
  const all = data.flatMap(d => d.sets.map(s => ({ ...s, cname: d.c.name })));
  const done = all.filter(s => setState(s) === 'done').length, solved = all.reduce((a, s) => a + (s.prog ? s.prog.solved : 0), 0);
  const unread = data.flatMap(d => d.fbs.filter(f => !f.studentResponse).map(f => ({ ...f, cid: d.c.id, cname: d.c.name })));
  const todo = all.filter(s => setState(s) !== 'done').sort((a, b) => (setState(a) === 'progress' ? -1 : 1) - (setState(b) === 'progress' ? -1 : 1));
  const join = `<div class="card" id="joinCard"><h2>Join a class</h2><p class="mut small" style="margin-bottom:12px">Enter the 6-letter code your teacher gave you.</p><div class="row"><input id="j-code" placeholder="e.g. QX7P2M" maxlength="6" style="flex:1;min-width:140px;text-transform:uppercase;letter-spacing:.15em;font-weight:600" data-enter-for="joinClass"><button class="btn" data-a="joinClass">Join</button></div></div>`;
  if (!cs.length) return pageHead(`Welcome, ${esc(me.name.split(' ')[0])}`, 'Join your first class to start practising.') +
    `<div class="cols even"><div>${join}</div><div class="card"><h2>How it works</h2><div class="checklist" style="grid-template-columns:1fr">${[['Join your class', 'Use the code from your teacher'], ['Practise a set', 'Answer questions, use clues when stuck'], ['Read feedback', 'Your teacher can send tips and meetings']].map((s, k) => `<div class="ck ${k === 0 ? 'next' : ''}" style="cursor:default"><span class="bx">${k + 1}</span><span><div class="t">${s[0]}</div><div class="s">${s[1]}</div></span></div>`).join('')}</div></div></div>`;
  return pageHead(`${greet()}, ${esc(me.name.split(' ')[0])}`, todo.length ? `You have ${todo.length} practice set${todo.length === 1 ? '' : 's'} to work on.` : 'You are all caught up. Nice work!') +
    `<div class="stats">${stat('Classes', cs.length, '', I.book)}${stat('Sets completed', `${done}<span class="mut" style="font-size:16px;font-weight:500"> / ${all.length}</span>`, '', I.check)}${stat('Questions solved', solved, '', I.trophy)}${stat('Feedback to read', unread.length, unread.length ? 'reply to your teacher' : 'nothing new', I.msg)}</div>
${unread.length ? `<div class="callout"><span>${I.msg}</span><div style="flex:1"><b>New feedback from your teacher</b> in ${esc([...new Set(unread.map(f => f.cname))].join(', '))}${unread.some(f => f.meetingDate) ? ', including a meeting invite' : ''}.</div><a class="btn sm" href="#/class/${unread[0].cid}">Read now</a></div>` : ''}
<div class="cols"><div><div class="card pad0"><div style="padding:18px 18px 8px"><h2>Up next</h2><p class="mut">Pick up where you left off.</p></div>${todo.length ? todo.slice(0, 6).map(s => setRow(s, s.cname)).join('') : `<div style="padding:0 18px 18px">${empty(I.check, 'All caught up', 'New practice sets from your teachers will appear here.')}</div>`}</div>
<div class="row sb" style="margin:20px 0 14px"><h2>Your classes</h2></div><div class="ccards">${data.map(d => { const n = d.sets.length, dn = d.sets.filter(s => setState(s) === 'done').length;
  return `<div class="ccard"><div class="top" style="background:${hue(d.c.id)}"></div><div class="bd"><h3><a href="#/class/${d.c.id}" style="color:inherit">${esc(d.c.name)}</a></h3><p class="mut small">${n} practice set${n === 1 ? '' : 's'} · ${dn} complete</p><div class="bar g" style="margin-top:12px"><i style="width:${pct(dn, n)}%"></i></div></div><div class="ft"><span class="mut">${d.fbs.filter(f => !f.studentResponse).length ? `<span class="tag b">${d.fbs.filter(f => !f.studentResponse).length} new feedback</span>` : `${pct(dn, n)}% done`}</span><a href="#/class/${d.c.id}" style="font-weight:600;display:inline-flex;gap:4px;align-items:center">Open ${I.arrow}</a></div></div>`; }).join('')}</div></div>
<div>${join}</div></div>`;
}
async function sClass(id) {
  S.lastClass = id; store.set('tp_lc', id);
  const [c, ranking, fbs] = await Promise.all([api('GET', '/classes/' + id), api('GET', `/analytics/classes/${id}/ranking`), api('GET', `/classes/${id}/feedback`)]);
  const [{ sets }] = await studentData([c]);
  const mine = ranking.find(r => r.studentId === me.id), done = sets.filter(s => setState(s) === 'done').length;
  const need = fbs.filter(f => !f.studentResponse);
  const fbItem = f => `<div class="feedback-card ${f.studentResponse ? '' : 'need'}"><div class="row sb"><b>From your teacher</b><div class="row" style="gap:8px"><span class="mut small">${fmtDate(f.createdAt)}</span>${f.studentResponse ? '<span class="tag g">Replied</span>' : '<span class="tag b">Reply needed</span>'}</div></div>
${f.areaToImprove ? `<div style="margin-top:10px"><span class="tag y">Focus: ${esc(f.areaToImprove)}</span></div>` : ''}<p>${esc(f.feedbackText)}</p>
${f.meetingDate ? `<div class="meet">${I.cal} Meeting ${esc(fmtDate(f.meetingDate))}${f.meetingTime ? ' at ' + esc(f.meetingTime) : ''}${f.meetingTopic ? ' · ' + esc(f.meetingTopic) : ''}</div>` : ''}
${f.studentResponse ? `<div class="reply"><b style="color:var(--ok)">Your reply:</b> ${esc(f.studentResponse)}</div>` : `<div class="row" style="margin-top:12px;gap:8px"><input id="resp-${f.id}" placeholder="${f.meetingDate ? 'Confirm the meeting or ask a question…' : 'Say thanks or ask a question…'}" style="flex:1;min-width:180px"><button class="btn" data-a="respondFeedback" data-v="${f.id}">Send reply</button></div>`}</div>`;
  return pageHead(esc(c.name), sets.length ? `${done} of ${sets.length} practice sets complete` : 'Your teacher has not published practice sets yet.', `<button class="btn ghost sm" style="color:var(--bad)" data-a="leaveClass">Leave class</button>`, crumb(['Dashboard', '#/dash'], [c.name])) +
  `<div class="stats">${stat('Your rank', mine ? `#${mine.rank}<span class="mut" style="font-size:16px;font-weight:500"> of ${ranking.length}</span>` : '–', mine ? '' : 'Practise to get ranked', I.trophy)}${stat('Score', `${mine ? mine.score : 0}<span class="mut" style="font-size:16px;font-weight:500"> / ${maxPoints(sets)}</span>`, 'points')}${(g => stat('Grade', g ? g.letter : '–', g ? `${g.pct}% on ${mine.tried} question${mine.tried === 1 ? '' : 's'} tried · ${mine.accuracy}% accuracy` : 'Answer a question to get a grade'))(gradeOf(mine))}${stat('Sets complete', `${done}<span class="mut" style="font-size:16px;font-weight:500"> / ${sets.length}</span>`)}</div>
${need.length ? `<div class="callout"><span>${I.msg}</span><div><b>Your teacher sent you feedback.</b> Read it below and send a reply${need.some(f => f.meetingDate) ? ' to confirm the meeting' : ''}.</div></div>` : ''}
<div class="cols"><div><div class="card pad0"><div style="padding:18px 18px 8px"><h2>Practice sets</h2><p class="mut">Up to three hints per question. Your teacher sees your progress as you go.</p></div>${sets.length ? sets.map(s => setRow(s)).join('') : `<div style="padding:0 18px 18px">${empty(I.doc, 'Nothing to practise yet', 'Published sets from your teacher will show up here.')}</div>`}</div>
<div class="card"><div class="card-h"><div><h2>Feedback</h2><p class="mut">Personal notes and meeting invites from your teacher.</p></div></div>${fbs.length ? fbs.map(fbItem).join('') : '<p class="mut">No feedback yet.</p>'}</div></div>
<div><div class="card"><div class="card-h"><div><h2>Leaderboard</h2><p class="mut">10 points per question: each hint costs 2 and each wrong try costs 1.</p></div></div>${ranking.length ? ranking.slice(0, 10).map(r => `<div class="item"><div class="who-cell"><span class="rank-badge ${r.rank <= 3 ? 'rank-' + r.rank : ''}">${r.rank}</span>${avatar(r.name)}<div><b>${esc(r.name)}${r.studentId === me.id ? ' <span class="mut" style="font-weight:500">(you)</span>' : ''}</b><div class="mut small">${r.accuracy}% accuracy · ${r.solved} solved</div></div></div><b>${r.score}</b></div>`).join('') : '<p class="mut">No scores yet. Be the first!</p>'}</div></div></div>`;
}
async function practice(id) {
  const [set, prog] = await Promise.all([api('GET', '/practice/sets/' + id), api('GET', `/practice/sets/${id}/progress`)]);
  S.pr = { id, set, prog, wasDone: prog.total && prog.solved === prog.total };
  if (S.qi === null) { const u = prog.questions.findIndex(x => !x.solved); S.qi = u < 0 ? 0 : u; S.review = false; }
  S.sel = ''; S.fb = null; return practiceView();
}
function practiceView() {
  const { set, prog } = S.pr, i = S.qi, q = set.questions[i], p = prog.questions[i];
  const done = prog.solved === prog.total, cls = (S.classes || []).find(c => c.id === S.lastClass);
  const back = S.lastClass ? '#/class/' + S.lastClass : '#/dash';
  const clueTotal = prog.questions.reduce((a, x) => a + (x.cluesUsed || 0), 0), tries = prog.questions.reduce((a, x) => a + (x.attempts || 0), 0);
  const head = pageHead(esc(set.title), done && !S.review ? `Completed · ${prog.total} questions` : `Question ${i + 1} of ${prog.total}`, `<a class="btn sec" href="${back}">${I.back} ${cls ? 'Back to class' : 'Back'}</a>`, crumb(['Dashboard', '#/dash'], ...(cls ? [[cls.name, back]] : []), [set.title]));
  if (done && !S.review) return head + `<div class="card done-hero"><div class="ring lg" style="--p:100"><b>${prog.solved}/${prog.total}</b></div><h1 style="font-size:24px;margin:0">Set complete!</h1><p class="mut" style="margin-top:6px">You solved every question. Your teacher can now see your results.</p>
<div class="stats" style="max-width:560px;margin:22px auto 6px">${stat('Solved', prog.solved)}${stat('Answers submitted', tries)}${stat('Hints used', clueTotal)}</div>
<div class="row" style="justify-content:center;margin-top:14px"><a class="btn" href="${back}">Back to class</a><button class="btn sec" data-a="reviewSet">Review answers</button><a class="btn ghost" href="#/attempts/${S.pr.id}">Attempt history</a><button class="btn ghost" data-a="resetSet">Start over</button></div></div>`;
  const letters = 'ABCDEFGH';
  return head + `<div class="practice-lock-banner">${I.lock}<span>The AI assistant is paused during practice. Use the hints if you get stuck.</span></div>
<div class="cols"><div><div class="card">
<div class="row sb"><span class="tag b">${esc(q.concept || 'Question')}</span><span class="mut small">${p.attempts ? `${p.attempts} attempt${p.attempts === 1 ? '' : 's'}` : ''}${p.cluesUsed ? ` · ${p.cluesUsed} clue${p.cluesUsed === 1 ? '' : 's'}` : ''}</span></div>
<div class="qtitle">${esc(q.q)}</div>
${q.type === 'mcq' ? q.options.map((o, k) => `<button class="opt ${S.sel === o ? 'sel' : ''}" data-a="pick" data-v="${esc(o)}" ${p.solved ? 'disabled' : ''}><span class="k">${letters[k]}</span>${esc(o)}</button>`).join('') : `<input id="p-num" inputmode="decimal" placeholder="Type your answer" value="${esc(S.sel)}" ${p.solved ? 'disabled' : ''} data-enter-for="attempt" style="margin-top:12px;font-size:16px;padding:13px 14px">`}
${p.clues.map((t, j) => `<div class="clue"><b>Hint ${j + 1}</b> · ${esc(t)}</div>`).join('')}
${p.solved ? `<div class="fb ok">${I.check} Correct! This question is locked in.</div>` : S.fb === 'bad' ? `<div class="fb bad">${I.x} Not quite. Try again${p.cluesUsed < 3 ? ' or take a hint' : ''}.</div>` : ''}
<div class="divider"></div>
<div class="row sb"><div class="row">${p.solved ? '' : `<button class="btn" data-a="attempt">Check answer</button><button class="btn sec" data-a="clue" ${p.cluesUsed >= 3 ? 'disabled' : ''}>${I.spark} ${p.cluesUsed >= 3 ? 'No hints left' : `Get a hint (${3 - p.cluesUsed} left)`}</button>`}${p.attempts || p.cluesUsed ? '<button class="btn ghost sm" data-a="resetQ">Reset question</button>' : ''}</div>
<div class="row">${i > 0 ? `<button class="btn ghost" data-a="goQ" data-v="${i - 1}">${I.back} Previous</button>` : ''}${i < prog.total - 1 ? `<button class="btn ${p.solved ? '' : 'sec'}" data-a="goQ" data-v="${i + 1}">Next ${I.arrow}</button>` : done ? `<button class="btn" data-a="finishSet">See results</button>` : ''}</div></div>
</div></div>
<div><div class="card"><div class="prog"><div class="ring" style="--p:${pct(prog.solved, prog.total)}"><b>${pct(prog.solved, prog.total)}%</b></div><div><div class="mut small">Progress</div><b style="font-size:16px">${prog.solved} of ${prog.total} solved</b></div></div>
<div class="dots" style="margin-top:16px">${prog.questions.map((x, k) => `<button data-a="goQ" data-v="${k}" class="${k === i ? 'on' : ''} ${x.solved ? 'dn' : ''}" title="Question ${k + 1}${x.solved ? ' (solved)' : ''}">${k + 1}</button>`).join('')}</div>
<div class="row" style="margin-top:14px;gap:6px"><a class="btn ghost sm" href="#/attempts/${S.pr.id}">${I.clock} Attempt history</a>${prog.questions.some(x => x.attempts || x.cluesUsed) ? '<button class="btn ghost sm" data-a="resetSet" style="color:var(--bad)">Start the whole set over</button>' : ''}</div></div>
${set.cheat.length ? `<div class="cheat pin"><b>Cheat sheet</b><ul>${set.cheat.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div></div>`;
}
async function refreshPractice() { S.pr.prog = await api('GET', `/practice/sets/${S.pr.id}/progress`); show(practiceView()); }

/* ---------- student attempt history (kept across resets) ---------- */
async function attemptsPage(id) {
  const [set, h] = await Promise.all([api('GET', `/practice/sets/${id}`), api('GET', `/practice/sets/${id}/attempts`)]);
  const items = h.items || [], qs = set.questions || [];
  const answers = items.filter(x => x.type === 'attempt'), right = answers.filter(x => x.correct).length;
  const resets = new Set(items.filter(x => x.archived && x.archivedAt).map(x => String(x.archivedAt).slice(0, 19))).size;
  const row = x => `<tr${x.archived ? ' style="opacity:.6"' : ''}><td class="mut small">${new Date(x.createdAt).toLocaleString()}</td><td><b>Q${x.qIndex + 1}</b> <span class="mut small">${esc((qs[x.qIndex] || {}).concept || '')}</span></td>`
    + `<td>${x.type === 'clue' ? `Opened hint ${x.clueNo}` : `Answered <b>${esc(x.answer || '')}</b>`}</td>`
    + `<td>${x.type === 'clue' ? '<span class="tag b">Hint</span>' : x.correct ? '<span class="tag g">Correct</span>' : '<span class="tag r">Wrong</span>'}</td>`
    + `<td>${x.archived ? '<span class="tag">Earlier try</span>' : '<span class="tag y">Current</span>'}</td></tr>`;
  return pageHead('Attempt history', `${esc(set.title)} · every answer and hint, including tries from before a reset`, `<a class="btn sec sm" href="#/practice/${id}">${I.back} Back to practice</a>`, crumb(['Dashboard', '#/dash'], [set.title, '#/practice/' + id], ['Attempt history']))
    + `<div class="stats">${stat('Answers', answers.length)}${stat('Correct', right, answers.length ? Math.round(right / answers.length * 100) + '% of answers' : '')}${stat('Hints opened', items.filter(x => x.type === 'clue').length)}${stat('Resets', resets, resets ? 'earlier tries are kept below' : 'no resets yet')}</div>`
    + (items.length ? `<div class="card pad0"><div class="tbl" style="margin:0"><table><tr><th>When</th><th>Question</th><th>Action</th><th>Result</th><th>Try</th></tr>${items.map(row).join('')}</table></div></div>`
      : empty(I.clock, 'No attempts yet', 'Your answers and hints for this set will appear here.'));
}

/* ---------- admin + history ---------- */
let aTab = 'users', aPage = 1, aRole = '', aSearch = '', aEdit = null;
async function aDash() {
  let body;
  const [u, cs] = await Promise.all([api('GET', `/admin/users?page=${aPage}&limit=15${aRole ? '&role=' + aRole : ''}${aSearch ? '&search=' + encodeURIComponent(aSearch) : ''}`), api('GET', '/classes')]);
  if (aTab === 'users') {
    body = `<div class="cols"><div><div class="card"><div class="row" style="margin-bottom:14px"><input id="a-search" value="${esc(aSearch)}" placeholder="Search by name or email" style="flex:1;min-width:180px" data-enter-for="aFind"><button class="btn sec" data-a="aFind">Search</button>${aSearch ? '<button class="btn ghost" data-a="aClear">Clear</button>' : ''}<select id="a-role"><option value="">All roles</option>${['admin', 'teacher', 'student'].map(r => `<option value="${r}" ${aRole === r ? 'selected' : ''}>${roleName(r)}</option>`).join('')}</select></div>
<div class="tbl"><table><tr><th>User</th><th>Role</th><th></th></tr>${u.items.map(x => aEdit === x.id ? `<tr><td><input id="eu-name" value="${esc(x.name)}"><input id="eu-email" value="${esc(x.email)}" style="margin-top:6px"></td><td>${roleName(x.role)}</td><td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn sm" data-a="saveUser" data-v="${x.id}">Save</button><button class="btn sec sm" data-a="cancelUser">Cancel</button></div></td></tr>`
      : `<tr><td><div class="who-cell">${avatar(x.name)}<div><b>${esc(x.name)}</b>${x.id === me.id ? ' <span class="mut" style="font-weight:500">(you)</span>' : ''}<div class="mut small">${esc(x.email)}</div></div></div></td><td><select data-uid="${x.id}">${['admin', 'teacher', 'student'].map(r => `<option value="${r}" ${x.role === r ? 'selected' : ''}>${roleName(r)}</option>`).join('')}</select></td><td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn ghost sm" data-a="editUser" data-v="${x.id}">Edit</button>${x.id === me.id ? '' : `<button class="btn ghost sm" style="color:var(--bad)" data-a="delUser" data-v="${x.id}">Delete</button>`}</div></td></tr>`).join('') || '<tr><td colspan="3" class="mut">No users match your search.</td></tr>'}</table></div>
<div class="row sb" style="margin-top:14px"><span class="mut small">Showing page ${u.page} · ${u.total} user${u.total === 1 ? '' : 's'}</span><div class="row"><button class="btn sec sm" data-a="aPrev" ${aPage <= 1 ? 'disabled' : ''}>${I.back} Previous</button><button class="btn sec sm" data-a="aNext" ${u.page * u.limit >= u.total ? 'disabled' : ''}>Next ${I.arrow}</button></div></div></div></div>
<div><div class="card"><h2>Add a user</h2><p class="mut small">Create teacher, student or admin accounts.</p><label class="fl">Full name</label><input id="nu-name" placeholder="Full name"><label class="fl">Email</label><input id="nu-email" type="email" placeholder="name@school.edu">
<label class="fl">Temporary password</label><input id="nu-pass" type="password" placeholder="8+ characters, letter and number"><label class="fl">Role</label><select id="nu-role" style="width:100%"><option value="student">Student</option><option value="teacher">Teacher</option><option value="admin">Administrator</option></select>
<button class="btn full" data-a="addUser" style="margin-top:16px">${I.plus} Create user</button></div></div></div>`;
  } else {
    body = `<div class="card pad0">${cs.length ? cs.map(c => `<div class="list-row"><span class="ic-sq" style="background:${hue(c.id)}22;color:${hue(c.id)}">${I.book}</span><div class="grow"><div class="t">${esc(c.name)}</div><div class="s">Code ${esc(c.code)} · ${c.studentIds.length} student${c.studentIds.length === 1 ? '' : 's'}</div></div><a class="btn sec sm" href="#/class/${c.id}">View insights</a></div>`).join('') : `<div style="padding:18px">${empty(I.book, 'No classes yet', 'Classes created by teachers appear here.')}</div>`}</div>`;
  }
  return pageHead('Administration', 'Manage accounts and review every class.') + `<div class="stats">${stat('Users', u.total, '', I.users)}${stat('Classes', cs.length, '', I.book)}${stat('Students enrolled', new Set(cs.flatMap(c => c.studentIds)).size, '', I.user)}</div>
<div class="tabs">${[['users', 'Users', I.users], ['classes', 'All classes', I.book]].map(t => `<button data-a="aTab" data-v="${t[0]}" class="${aTab === t[0] ? 'on' : ''}">${t[2]}${t[1]}</button>`).join('')}</div>${body}`;
}
async function history() {
  const h = await api('GET', '/auth/history');
  return pageHead('Login history', 'Your 20 most recent sign-ins. Failed attempts are kept for security.', h.length ? '<button class="btn dng" data-a="clearHistory">Clear history</button>' : '', crumb(['Dashboard', '#/dash'], ['Login history'])) +
    `<div class="card pad0"><div class="tbl" style="margin:0"><table><tr><th>When</th><th>Result</th><th>IP address</th><th></th></tr>${h.map(x => `<tr><td>${new Date(x.createdAt).toLocaleString()}</td><td>${x.success ? '<span class="tag g">Success</span>' : '<span class="tag r">Failed</span>'}</td><td class="mut">${esc(x.ip || '')}</td><td style="text-align:right">${x.id ? `<button class="btn ghost sm" data-a="delHistory" data-v="${x.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">No sign-ins recorded.</td></tr>'}</table></div></div>`;
}
async function profile() {
  const u = await api('GET', '/users/me');
  return pageHead('Profile & password', 'Manage how you appear and keep your account secure.', '', crumb(['Dashboard', '#/dash'], ['Profile'])) +
    `<div class="cols even"><div class="card"><div class="who-cell" style="margin-bottom:16px">${avatar(u.name, 'lg')}<div><h2 style="margin:0">${esc(u.name)}</h2><div class="mut small">${esc(u.email)} · ${roleName(u.role)}${u.createdAt ? ' · joined ' + fmtDate(u.createdAt) : ''}</div></div></div>
<label class="fl" for="pf-name">Display name</label><div class="row"><input id="pf-name" value="${esc(u.name)}" style="flex:1;min-width:200px" data-enter-for="saveName"><button class="btn" data-a="saveName">Save</button></div></div>
<div class="card"><h2>Change password</h2><p class="mut small">At least 8 characters, with a letter and a number.</p>
<label class="fl" for="pf-cur">Current password</label><input id="pf-cur" type="password"><label class="fl" for="pf-new">New password</label><input id="pf-new" type="password"><label class="fl" for="pf-new2">Repeat new password</label><input id="pf-new2" type="password">
<button class="btn" data-a="savePassword" style="margin-top:16px">Update password</button><div class="err" id="pf-err"></div></div></div>`;
}

/* ---------- AI Assistant Widget ---------- */
function updateChatWidget() {
  let root = $('#chatRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'chatRoot';
    document.body.appendChild(root);
  }
  if (!me || me.role !== 'student') {
    root.innerHTML = '';
    return;
  }
  const isPractice = location.hash.startsWith('#/practice/');
  if (isPractice) {
    S.chatOpen = false;
    root.innerHTML = `
      <button class="chat-fab locked" data-a="toggleChat" title="AI Chatbot is NOT available during practice">
        ${I.lock} AI assistant paused during practice
      </button>`;
    return;
  }

  const msgsHtml = S.chatHistory.length
    ? S.chatHistory.map(m => `<div class="chat-msg ${m.role}">${esc(m.text)}</div>`).join('')
    : `<div class="chat-msg bot">Hi ${esc(me.name.split(' ')[0])}! Ask me about any maths or science topic. I am paused during practice so you can show what you know.</div>`;

  root.innerHTML = `
    <button class="chat-fab" data-a="toggleChat">
      ${I.msg} Ask the AI tutor
    </button>
    <div class="chat-modal" style="display:${S.chatOpen ? 'flex' : 'none'}">
      <div class="chat-header">
        <div class="row" style="gap:8px"><span class="pulse-dot g"></span><b>AI study assistant</b></div>
        <button class="btn ghost sm" data-a="toggleChat" title="Close">${I.x}</button>
      </div>
      <div class="chat-msgs" id="chatMsgsBox">
        ${msgsHtml}
      </div>
      <div class="chat-input-bar">
        <input id="chatInput" placeholder="Ask a study question..." data-enter-for="sendChat">
        <button class="btn" data-a="sendChat">Send</button>
      </div>
    </div>
  `;
  if (S.chatOpen) {
    const box = $('#chatMsgsBox');
    if (box) box.scrollTop = box.scrollHeight;
    const inp = $('#chatInput');
    if (inp) setTimeout(() => inp.focus(), 50);
  }
}

/* ---------- actions ---------- */
const val = id => ($('#' + id) || {}).value || '';
const A = {
  logout() { logout(); },
  toggleNav() { document.body.classList.toggle('nav-open'); },
  async copy(b, v) { try { await navigator.clipboard.writeText(v); } catch (e) { const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } toast(`Code ${v} copied. Share it with your students.`); },
  pickRole(b, v) { $('#f-role').value = v; $$('.roles button').forEach(x => x.classList.toggle('on', x === b)); },
  openNewClass() { S.newClass = true; if (location.hash !== '#/dash') { go('#/dash'); return; } const c = $('#newClassCard'); if (c) { c.hidden = false; c.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => { const i = $('#c-name'); if (i) i.focus(); }, 250); } },
  closeNewClass() { S.newClass = false; const c = $('#newClassCard'); if (c) c.hidden = true; },
  focusJoin() { if (location.hash !== '#/dash') { S.focusJoin = true; go('#/dash'); return; } const i = $('#j-code'); if (i) { i.scrollIntoView({ behavior: 'smooth', block: 'center' }); i.focus(); } },
  goShare() { const c = (S.classes || []).find(x => !x.studentIds.length) || (S.classes || [])[0]; if (c) { S.forceTab = 'share'; go('#/class/' + c.id); } },
  goSets() { const c = (S.classes || [])[0]; if (c) { S.forceTab = 'sets'; go('#/class/' + c.id); } },
  goStudents() { const c = (S.classes || []).find(x => x.studentIds.length) || (S.classes || [])[0]; if (c) { S.forceTab = 'ranking'; go('#/class/' + c.id); } },
  reviewSet() { S.review = true; S.qi = 0; S.sel = ''; S.fb = null; show(practiceView()); },
  finishSet() { S.review = false; show(practiceView()); },
  tab(b, v) { S.forceTab = v; route(); },
  async selStudent(b, v) { S.activeStudent = JSON.parse(decodeURIComponent(v)); S.forceTab = 'ranking'; await route(); const c = $('#fbComposer'); if (c && innerWidth < 1100) c.scrollIntoView({ behavior: 'smooth' }); },
  async genAITemplate() {
    if (!S.activeStudent) return toast('Select a student first.', true);
    const area = val('fb-area').trim();
    toast('Drafting feedback with AI…');
    try {
      const r = await api('POST', '/content/feedback-template', { studentName: S.activeStudent.name, areaToImprove: area });
      const ta = $('#fb-text'); if (ta) ta.value = r.template || '';
      toast('Draft ready. Edit it before sending.');
    } catch (e) { toast('Could not draft feedback: ' + e.message, true); }
  },
  async sendStudentFeedback() {
    if (!S.activeStudent) return toast('Select a student first.', true);
    const text = val('fb-text').trim();
    if (!text) return toast('Write a message or draft one with AI first.', true);
    const area = val('fb-area').trim();
    const mDate = val('fb-date').trim();
    const mTime = val('fb-time').trim();
    const mTopic = val('fb-topic').trim();
    await api('POST', `/classes/${cid()}/feedback`, {
      studentId: S.activeStudent.id,
      studentName: S.activeStudent.name,
      areaToImprove: area,
      feedbackText: text,
      meetingDate: mDate,
      meetingTime: mTime,
      meetingTopic: mTopic
    });
    toast('Feedback sent.');
    const ta = $('#fb-text'); if (ta) ta.value = '';
    route();
  },
  async respondFeedback(b, v) {
    const inp = $(`#resp-${v}`);
    const respText = (inp ? inp.value : '').trim();
    if (!respText) return toast('Type a reply first.', true);
    await api('POST', `/classes/${cid()}/feedback/${v}/respond`, { response: respText });
    toast('Reply sent to your teacher.');
    route();
  },
  toggleChat() {
    if (location.hash.startsWith('#/practice/')) {
      return toast('The AI assistant is paused during practice. Use the hints instead.', true);
    }
    S.chatOpen = !S.chatOpen;
    updateChatWidget();
  },
  async sendChat() {
    const input = $('#chatInput');
    const text = (input ? input.value : '').trim();
    if (!text) return;
    S.chatHistory.push({ role: 'user', text });
    input.value = '';
    updateChatWidget();
    try {
      const r = await api('POST', '/content/assistant', { prompt: text });
      S.chatHistory.push({ role: 'bot', text: r.reply || 'Here to help!' });
    } catch (e) {
      S.chatHistory.push({ role: 'bot', text: 'Error: ' + e.message });
    }
    updateChatWidget();
  },
  async login() { try { await doLogin(val('f-email').trim(), val('f-pass')); } catch (e) { if (e.message !== 'expired') $('#aerr').textContent = e.message; } },
  async register() {
    try { await api('POST', '/auth/register', { name: val('f-name'), email: val('f-email').trim(), password: val('f-pass'), role: val('f-role') }); await doLogin(val('f-email').trim(), val('f-pass')); toast('Account created. Welcome!'); }
    catch (e) { if (e.message !== 'expired') $('#aerr').textContent = e.message; }
  },
  async newClass() { const n = val('c-name').trim(); if (n.length < 2) return toast('Give the class a name.', true); const c = await api('POST', '/classes', { name: n }); S.newClass = false; toast('Class created. Share the code with your students.'); go('#/class/' + c.id); },
  async joinClass() { const r = await api('POST', '/classes/join', { code: val('j-code').trim().toUpperCase() }); toast('Joined ' + r.name); route(); },
  async createSet() {
    if (notesTypingTimer) clearTimeout(notesTypingTimer);
    const title = val('s-title').trim();
    const notesText = val('s-notes').trim();
    if (!title && !notesText) return toast('Add a title or paste notes.', true);
    await autoCreateSetFromNotes(notesText);
  },
  async saveSet() { try { S.draft = await api('PUT', '/content/sets/' + S.draft.id, cleanSet()); toast('Saved.'); show(setEditor()); } catch (e) { $('#serr').textContent = e.message; throw e; } },
  async pubSet() { try { const body = cleanSet(); await api('PUT', '/content/sets/' + S.draft.id, body); S.draft = await api('POST', `/content/sets/${S.draft.id}/publish`, { published: !S.draft.published }); toast(S.draft.published ? 'Published to your class.' : 'Unpublished.'); show(setEditor()); } catch (e) { $('#serr').textContent = e.message; throw e; } },
  async regenSet() { if (!confirm('Replace the cheat sheet and questions with a new AI draft?')) return; await api('PUT', '/content/sets/' + S.draft.id, { notes: S.draft.notes }); S.draft = await api('POST', `/content/sets/${S.draft.id}/regenerate`, {}); toast('New draft ready.'); show(setEditor()); },
  async delSet() { if (!confirm('Delete this practice set?')) return; const c = S.draft.classId; await api('DELETE', '/content/sets/' + S.draft.id); go('#/class/' + c); },
  addQ() { S.draft.questions.push(blankQ()); show(setEditor()); },
  delQ(b, v) { S.draft.questions.splice(+v, 1); show(setEditor()); },
  async renameClass() { await api('PUT', '/classes/' + cid(), { name: val('r-name') }); toast('Renamed.'); route(); },
  async regenCode() { if (!confirm('Old code will stop working for new students. Continue?')) return; await api('POST', `/classes/${cid()}/regenerate-code`, {}); toast('New code generated.'); route(); },
  async delClass() { if (!confirm('Delete this class?')) return; await api('DELETE', '/classes/' + cid()); go('#/dash'); },
  async csv() {
    const r = await api('GET', `/analytics/classes/${cid()}/export.csv${S.radarSet ? '?setId=' + S.radarSet : ''}`, null, true);
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'tutorpulse-class.csv'; a.click(); URL.revokeObjectURL(a.href);
  },
  pick(b, v) { S.sel = v; show(practiceView()); },
  goQ(b, v) { S.qi = +v; S.sel = ''; S.fb = null; show(practiceView()); },
  async attempt() {
    const q = S.pr.set.questions[S.qi], ans = q.type === 'num' ? val('p-num').trim() : S.sel;
    if (!ans) return toast('Choose or type an answer first.', true);
    const r = await api('POST', `/practice/sets/${S.pr.id}/questions/${S.qi}/attempt`, { answer: ans });
    S.fb = r.correct ? 'ok' : 'bad'; S.sel = r.correct ? '' : S.sel; await refreshPractice();
  },
  async clue() { await api('POST', `/practice/sets/${S.pr.id}/questions/${S.qi}/clue`, {}); await refreshPractice(); },
  aTab(b, v) { aTab = v; return route(); }, aPrev() { aPage--; return route(); }, aNext() { aPage++; return route(); },
  /* profile & login history */
  async saveName() {
    const name = val('pf-name').trim(); if (name.length < 2) return toast('Name must be at least 2 characters.', true);
    const u = await api('PUT', '/users/me', { name }); setSession(token, { ...me, name: u.name }); toast('Name updated.'); route();
  },
  async savePassword() {
    const cur = val('pf-cur'), nw = val('pf-new'), nw2 = val('pf-new2'), err = $('#pf-err'); if (err) err.textContent = '';
    if (!cur || !nw) return toast('Fill in your current and new password.', true);
    if (nw !== nw2) { if (err) err.textContent = 'The new passwords do not match.'; return; }
    try { await api('PUT', '/users/me', { currentPassword: cur, newPassword: nw }); toast('Password updated.'); route(); }
    catch (e) { if (err) err.textContent = e.status === 401 ? 'Current password is incorrect.' : e.message; }
  },
  async delHistory(b, v) { await api('DELETE', '/auth/history/' + v); toast('Record deleted.'); route(); },
  async clearHistory() { if (!confirm('Clear your whole login history?')) return; const r = await api('DELETE', '/auth/history'); toast(`Cleared ${r.deleted} record(s).`); route(); },
  /* admin users */
  aFind() { aSearch = val('a-search').trim(); aPage = 1; return route(); },
  aClear() { aSearch = ''; aPage = 1; return route(); },
  async addUser() {
    const body = { name: val('nu-name').trim(), email: val('nu-email').trim(), password: val('nu-pass'), role: val('nu-role') };
    const u = await api('POST', '/admin/users', body); toast(`Created ${u.name} (${roleName(u.role)}).`); route();
  },
  editUser(b, v) { aEdit = v; return route(); },
  cancelUser() { aEdit = null; return route(); },
  async saveUser(b, v) { await api('PUT', '/admin/users/' + v, { name: val('eu-name').trim(), email: val('eu-email').trim() }); aEdit = null; toast('User updated.'); route(); },
  /* teacher: feedback & roster */
  editFb(b, v) { S.fbEdit = v; return route(); },
  cancelFb() { S.fbEdit = null; return route(); },
  async saveFb(b, v) {
    await api('PUT', `/classes/${cid()}/feedback/${v}`, { feedbackText: val('fe-text').trim(), areaToImprove: val('fe-area').trim(), meetingDate: val('fe-date'), meetingTime: val('fe-time'), meetingTopic: val('fe-topic').trim() });
    S.fbEdit = null; toast('Feedback updated.'); route();
  },
  async delFb(b, v) { if (!confirm('Delete this feedback?')) return; await api('DELETE', `/classes/${cid()}/feedback/${v}`); toast('Feedback deleted.'); route(); },
  async removeStudent(b, v) { if (!confirm('Remove this student from the class?')) return; await api('DELETE', `/classes/${cid()}/students/${v}`); toast('Student removed.'); route(); },
  /* student */
  async leaveClass() { if (!confirm('Leave this class? You can join again with the class code.')) return; await api('POST', `/classes/${cid()}/leave`, {}); toast('You left the class.'); go('#/dash'); },
  async resetQ() { if (!confirm('Try this question again? Your earlier answers stay in your attempt history.')) return; await api('DELETE', `/practice/sets/${S.pr.id}/questions/${S.qi}/attempts`); S.fb = null; S.sel = ''; await refreshPractice(); },
  async resetSet() { if (!confirm('Start this set over? Your progress resets, but every earlier answer and hint stays in your attempt history.')) return; await api('DELETE', `/practice/sets/${S.pr.id}/progress`); S.qi = 0; S.fb = null; S.sel = ''; await refreshPractice(); },
  /* interventions */
  pickIv(b, v) { const i = $('#iv-concept'); if (i) { i.value = v; i.focus(); } },
  async addIv() {
    const body = { concept: val('iv-concept').trim(), action: val('iv-action').trim(), priority: val('iv-priority'), dueDate: val('iv-due'), ...(S.radarSet ? { setId: S.radarSet } : {}) };
    if (!body.concept || body.action.length < 3) return toast('Add a concept and an action plan.', true);
    await api('POST', `/analytics/classes/${cid()}/interventions`, body); toast('Intervention added.'); await refreshIv();
  },
  editIv(b, v) { S.ivEdit = v; return refreshIv(); },
  cancelIv() { S.ivEdit = null; return refreshIv(); },
  async saveIv(b, v) {
    await api('PUT', `/analytics/classes/${cid()}/interventions/${v}`, { action: val('ive-action').trim(), priority: val('ive-priority'), dueDate: val('ive-due'), outcome: val('ive-outcome').trim() });
    S.ivEdit = null; toast('Intervention updated.'); await refreshIv();
  },
  async delIv(b, v) { if (!confirm('Delete this intervention?')) return; await api('DELETE', `/analytics/classes/${cid()}/interventions/${v}`); toast('Intervention deleted.'); await refreshIv(); },
  async delUser(b, v) { if (!confirm('Delete this user?')) return; await api('DELETE', '/admin/users/' + v); toast('User deleted.'); route(); },
};
document.addEventListener('click', e => {
  const btnGo = e.target.closest('[data-go]');
  if (btnGo) {
    e.preventDefault();
    go(me ? '#/dash' : '#/register');
    return;
  }
  const aLk = e.target.closest('a[href^="#/"]');
  if (aLk && !aLk.dataset.a) {
    const href = aLk.getAttribute('href');
    if (href) {
      e.preventDefault();
      go(href);
      return;
    }
  }
  const ladBtn = e.target.closest('#lad button');
  if (ladBtn) {
    e.preventDefault();
    const i = +ladBtn.dataset.i;
    const LC = [
      'Recall the rule: the discriminant is D = b² − 4ac.',
      'Strategy: identify a, b and c, including their signs, before substituting.',
      'First step: a = 2, b = 3 and c = −2, so D = 3² − 4(2)(−2).'
    ];
    document.querySelectorAll('#lad button').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
    const ldt = document.getElementById('ldt');
    if (ldt) ldt.textContent = LC[i] || '';
    return;
  }
  const d = e.target.closest('[data-d]');
  if (d && !d.dataset.a) {
    e.preventDefault();
    const k = d.dataset.d;
    if (k === 'how') go('#/features');
    else if (k === 'home') go('#/');
    else go('#/dash');
    return;
  }
  const fStepBtn = e.target.closest('#fstep-btn-1, #fstep-btn-2, #fstep-btn-3, #fstep-btn-4');
  if (fStepBtn) {
    e.preventDefault();
    const step = +fStepBtn.id.replace('fstep-btn-', '');
    if (typeof window.setFeatStep === 'function') window.setFeatStep(step);
    return;
  }
  if (e.target.closest('#p-sim-btn')) {
    e.preventDefault();
    if (typeof window.simParseFile === 'function') window.simParseFile();
    return;
  }
  if (e.target.closest('#t-sim-btn')) {
    e.preventDefault();
    if (typeof window.simTeacherAI === 'function') window.simTeacherAI();
    return;
  }
  const sClueBtn = e.target.closest('#fstep-3 button');
  if (sClueBtn && sClueBtn.getAttribute('onclick')) {
    e.preventDefault();
    const match = sClueBtn.getAttribute('onclick').match(/simStudentClue\((\d+)\)/);
    if (match && typeof window.simStudentClue === 'function') {
      window.simStudentClue(+match[1]);
    }
    return;
  }
  const impBtn = e.target.closest('#imp-tp, #imp-trad');
  if (impBtn) {
    e.preventDefault();
    const mode = impBtn.id === 'imp-tp' ? 'tp' : 'trad';
    if (typeof window.setImpactMode === 'function') window.setImpactMode(mode);
    return;
  }
  if (e.target.closest('#nbtn') && me) {
    e.preventDefault();
    logout();
    return;
  }
  if (e.target.id === 'top') {
    scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const b = e.target.closest('[data-a]');
  if (!b || !A[b.dataset.a]) return;
  e.preventDefault();
  b.disabled = true;
  Promise.resolve(A[b.dataset.a](b, b.dataset.v))
    .catch(err => { if (err.message !== 'expired') toast(err.message, true); })
    .finally(() => { b.disabled = false; });
});
document.addEventListener('mousemove', e => {
  const c = e.target.closest('.tilt');
  if (c) {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    c.style.transform = `perspective(700px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateY(-4px)`;
  }
});
document.addEventListener('mouseout', e => {
  const c = e.target.closest('.tilt');
  if (c && !c.contains(e.relatedTarget)) c.style.transform = '';
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA') return;
  const f = e.target.dataset && e.target.dataset.enterFor; const root = $('#app');
  const btn = f ? root.querySelector(`[data-a="${f}"]`) : root.querySelector('[data-enter]'); if (btn && root.contains(e.target)) btn.click();
});
let isGeneratingSet = false;
let notesTypingTimer = null;

async function autoCreateSetFromNotes(overrideNotes, sourceFileName) {
  if (isGeneratingSet) return;
  const currentCid = cid();
  if (!currentCid) return;

  const notesInput = $('#s-notes');
  const titleInput = $('#s-title');

  const notesText = (overrideNotes !== undefined ? overrideNotes : (notesInput ? notesInput.value : '')).trim();
  if (!notesText || notesText.length < 2) return;

  let title = (titleInput ? titleInput.value : '').trim();
  if (!title) {
    if (sourceFileName) {
      title = sourceFileName.replace(/\.[^.]+$/, '');
    } else {
      const firstLine = notesText.split('\n')[0].replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
      title = firstLine.length >= 3 ? firstLine.slice(0, 35) : 'Lesson Practice Set';
    }
    if (titleInput) titleInput.value = title;
  }

  isGeneratingSet = true;
  toast('Generating your practice set…');
  try {
    const s = await api('POST', `/content/classes/${currentCid}/sets`, {
      title,
      notes: notesText,
      generate: true
    });
    toast(s.source === 'ai' ? 'Draft ready. Review the questions, then publish.' : 'Practice set created. Add your questions, then publish.');
    go('#/set/' + s.id);
  } catch (err) {
    toast('Could not create the practice set: ' + err.message, true);
  } finally {
    isGeneratingSet = false;
  }
}

document.addEventListener('input', e => {
  if (e.target.id === 'p-num') S.sel = e.target.value;
});

async function ensureTesseract() {
  if (window.Tesseract && typeof Tesseract.recognize === 'function') return true;
  toast('Preparing text recognition…');
  return new Promise(resolve => {
    const urls = [
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.0.4/tesseract.min.js',
      'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js'
    ];
    let idx = 0;
    function tryNext() {
      if (idx >= urls.length) return resolve(false);
      const s = document.createElement('script');
      s.src = urls[idx++];
      s.onload = () => resolve(typeof window.Tesseract !== 'undefined');
      s.onerror = tryNext;
      document.head.appendChild(s);
    }
    tryNext();
  });
}

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'radar-set') { S.radarSet = t.value; const box = $('#radarBox'); if (box) box.innerHTML = await radarHtml(cid()); }
  else if (t.id === 'a-role') { aRole = t.value; aPage = 1; route(); }
  else if (t.id === 'iv-filter') { S.ivFilter = t.value; await refreshIv(); }
  else if (t.dataset.ivid) { try { await api('PUT', `/analytics/classes/${cid()}/interventions/${t.dataset.ivid}`, { status: t.value }); toast('Status updated.'); await refreshIv(); } catch (err) { toast(err.message, true); } }
  else if (t.dataset.uid) { try { await api('PATCH', `/admin/users/${t.dataset.uid}/role`, { role: t.value }); toast('Role updated.'); } catch (err) { toast(err.message, true); route(); } }
  else if (t.id === 's-file') {
    const f = t.files[0];
    if (f) {
      const name = f.name;
      const ext = name.split('.').pop().toLowerCase();
      if (!val('s-title')) $('#s-title').value = name.replace(/\.[^.]+$/, '');
      if (ext === 'pdf') {
        const r = new FileReader();
        r.onload = async () => {
          let text = '';
          toast('Reading PDF file...');
          await ensureTesseract();

          if (window.pdfjsLib) {
            try {
              if (pdfjsLib.GlobalWorkerOptions) {
                pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
              }
              const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(r.result), disableFontFace: false });
              const pdf = await loadingTask.promise;
              for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const content = await page.getTextContent();
                let pageText = '', lastY;
                for (const item of content.items) {
                  if (!item.str) continue;
                  if (lastY !== undefined && Math.abs(item.transform[5] - lastY) > 5) {
                    pageText += '\n';
                  } else if (pageText.length > 0 && !pageText.endsWith('\n') && !pageText.endsWith(' ')) {
                    pageText += ' ';
                  }
                  pageText += item.str;
                  lastY = item.transform[5];
                }

                if (!pageText.trim()) {
                  toast(`OCR Scanning Page ${i}/${pdf.numPages}...`);
                  try {
                    const viewport = page.getViewport({ scale: 2.0 });
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    canvas.width = viewport.width;
                    canvas.height = viewport.height;
                    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

                    // High-contrast grayscale pre-processing for Tesseract OCR
                    const ocrCanvas = document.createElement('canvas');
                    ocrCanvas.width = canvas.width;
                    ocrCanvas.height = canvas.height;
                    const ocrCtx = ocrCanvas.getContext('2d');
                    ocrCtx.filter = 'contrast(160%) grayscale(100%)';
                    ocrCtx.drawImage(canvas, 0, 0);

                    if (window.Tesseract && typeof Tesseract.recognize === 'function') {
                      const imgData = ocrCanvas.toDataURL('image/png');
                      const res = await Tesseract.recognize(imgData, 'eng');
                      if (res && res.data && res.data.text && res.data.text.trim()) {
                        pageText = res.data.text.trim();
                      }
                    }
                  } catch (ocrErr) { console.error('OCR error on page', i, ocrErr); }
                }

                if (pageText.trim()) text += pageText.trim() + '\n\n';
              }
            } catch (err) { console.error('PDF.js error:', err); }
          }
          if (!text.trim()) {
            try {
              const rawStr = new TextDecoder('latin1').decode(new Uint8Array(r.result));
              const matches = [];
              const re = /\(([^()\r\n]{2,})\)\s*T[jJ]/g;
              let m;
              while ((m = re.exec(rawStr)) !== null) {
                matches.push(m[1]);
              }
              if (matches.length > 0) text = matches.join(' ');
            } catch (e) {}
          }
          const cleanTitle = name.replace(/\.[^.]+$/, '');
          const notesInput = $('#s-notes');
          if (text.trim()) {
            const extracted = text.trim().slice(0, 20000);
            if (notesInput) notesInput.value = extracted;
            toast(`Successfully extracted text from ${name}! Generating practice set…`);
            await autoCreateSetFromNotes(extracted, name);
          } else {
            if (notesInput) notesInput.value = cleanTitle;
            toast(`Loaded PDF "${cleanTitle}". Generating practice set…`);
            await autoCreateSetFromNotes(cleanTitle, name);
          }
        };
        r.readAsArrayBuffer(f);
      } else if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
        toast(`Scanning image "${name}" with OCR...`);
        await ensureTesseract();
        if (window.Tesseract) {
          try {
            const res = await Tesseract.recognize(f, 'eng');
            if (res && res.data && res.data.text && res.data.text.trim()) {
              const imgText = res.data.text.trim().slice(0, 20000);
              if ($('#s-notes')) $('#s-notes').value = imgText;
              toast(`Scanned text from image ${name}. Generating practice set…`);
              await autoCreateSetFromNotes(imgText, name);
              return;
            }
          } catch (ocrErr) { console.error('Image OCR error:', ocrErr); }
        }
        const imgTitle = name.replace(/\.[^.]+$/, '');
        if ($('#s-notes')) $('#s-notes').value = imgTitle;
        toast(`Image uploaded: ${name}. Generating practice set…`);
        await autoCreateSetFromNotes(imgTitle, name);
      } else if (ext === 'docx' || ext === 'doc') {
        if (window.mammoth) {
          const r = new FileReader();
          r.onload = async () => {
            try {
              const result = await mammoth.extractRawText({ arrayBuffer: r.result });
              const docxText = result.value.trim().slice(0, 20000);
              if ($('#s-notes')) $('#s-notes').value = docxText;
              toast('Extracted text from Word document. Generating practice set…');
              await autoCreateSetFromNotes(docxText, f.name);
            } catch (err) { toast('Failed to parse Word document: ' + err.message, true); }
          };
          r.readAsArrayBuffer(f);
        } else { toast('Word document parser library not ready.', true); }
      } else {
        const r = new FileReader();
        r.onload = async () => {
          const txtNotes = String(r.result).slice(0, 20000);
          if ($('#s-notes')) $('#s-notes').value = txtNotes;
          toast('Loaded text file. Generating practice set…');
          await autoCreateSetFromNotes(txtNotes, f.name);
        };
        r.readAsText(f);
      }
    }
  }
  else if (t.dataset.f && S.draft && location.hash.startsWith('#/set/')) {
    const f = t.dataset.f, d = S.draft, i = +t.dataset.i, j = +t.dataset.j, q = d.questions[i];
    if (f === 'title' || f === 'notes') d[f] = t.value;
    else if (f === 'cheat') d.cheat = t.value.split('\n');
    else if (f === 'type') { q.type = t.value; if (q.type === 'mcq' && !q.options) q.options = ['', '', '', '']; show(setEditor()); }
    else if (f === 'opt') { if (q.answer === q.options[j]) q.answer = t.value; q.options[j] = t.value; const sel = $(`select[data-f="answer"][data-i="${i}"]`); if (sel) sel.innerHTML = ansOpts(q); }
    else if (f === 'clue') q.clues[j] = t.value;
    else q[f] = t.value;
  }
});
addEventListener('hashchange', route);
if (token && tokenExpired(token)) { token = null; me = null; store.del('tp_token'); store.del('tp_user'); }
updateNav(); route();
})();
