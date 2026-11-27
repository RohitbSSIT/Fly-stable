/* eslint-disable */
// @ts-nocheck — verbatim port of the design's page logic (DCLogic class); see README.
"use client";

import Lenis from "lenis";
import { Component, type ReactNode } from "react";
import { initAmbient } from "@/lib/ambient";
import type { V } from "./types";

/** Stable date for the server render; replaced with the real date on mount (before first paint). */
const SSR_DATE = new Date(2026, 0, 1);

/** State carried across a client-side navigation (e.g. Future Scope → RTR tutor on /mentors). */
let pending: Record<string, unknown> | null = null;
export const carryState = (s: Record<string, unknown> | undefined) => { pending = s || null; };
const takePending = () => { const p = pending || {}; pending = null; return p; };

let elementsLoaded = false;
/** Registers the design's web components and the cinematic scroll layer (browser only, once). */
function loadDesignElements() {
  if (elementsLoaded) return;
  elementsLoaded = true;
  import("@/lib/design/fs-build");
  import("@/lib/design/fs-featbox");
  import("@/lib/design/fs-keypad");
  import("@/lib/design/fs-departure");
  import("@/lib/design/cinematic");
}

type Props = { navigate: (id: string, carry?: Record<string, unknown>) => void; children: (v: V) => ReactNode };

/** Page controller: state, scroll choreography and layout fitting from the "Fly Stable Final" design. */
export class FlyStableController extends Component<Props> {
  state: any = { now: null, nIn: false, cmIn: false, cmLit: 0, cmMob: false, subjTab: 0, subjIn: true, fsOpen: -1, prog: -1, cName: '', cEmail: '', cTopic: 'General route planning', cErr: {}, cState: 'idle', mid: true, g: 0, gIn: false, tIn: false, tHov: false, fIn: true, pSubs: { nav: 1, met: 1, reg: 1, tg: 0, ts: 0 }, pMo: 2, pHrs: 12, menu: false, wide: true, feat: 0, rm: 0, crew: 0, tut: 0, qi: 0, pick: null, right: 0, fin: false, faq: 0, fc: false, gs: '120', tm: '18', clock: '--:--:--', secs: 10799, cnt: 0, subs: { nav: 1, met: 1, reg: 1, tg: 0, ts: 0 }, mo: 3, ms: 2, cx: true, day: -1, slot: -1, booked: false, copied: false, ...takePending() };
  componentDidMount() {
    this.setState({ now: new Date() });
    if (this.state.hovLock) this._hovLock = performance.now() + 2500;
    loadDesignElements();
    (function () {
      var rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, tries = 0;
      function sweep(p) { if (rm) return; p.classList.remove('cx-sweep'); void p.offsetWidth; p.classList.add('cx-sweep'); }
      function init() {
        var p = document.getElementById('cx-panel');
        if (!p) { if (tries++ < 240) requestAnimationFrame(init); return; }
        if (p.__cx) return; p.__cx = 1;
        var sec = document.getElementById('rental'), raf = 0, px = 50, py = 25;
        if (!rm && 'IntersectionObserver' in window) {
          p.setAttribute('data-cx', 'pre');
          var io = new IntersectionObserver(function (en) {
            if (en.some(function (e) { return e.isIntersecting; })) { p.setAttribute('data-cx', 'in'); setTimeout(function () { sweep(p); }, 700); io.disconnect(); }
          }, { threshold: 0.3 });
          io.observe(sec);
        }
        p.addEventListener('pointerenter', function (e) { if (e.pointerType === 'touch' || rm) return; p.classList.add('cx-lit'); sweep(p); });
        p.addEventListener('pointerleave', function () { p.classList.remove('cx-lit'); });
        p.addEventListener('pointermove', function (e) {
          if (e.pointerType === 'touch' || rm) return;
          var r = p.getBoundingClientRect(); px = ((e.clientX - r.left) / r.width * 100); py = ((e.clientY - r.top) / r.height * 100);
          if (!raf) raf = requestAnimationFrame(function () { raf = 0; p.style.setProperty('--cx-x', ((px - 20) / 60 * 100).toFixed(1) + '%'); p.style.setProperty('--cx-y', py.toFixed(1) + '%'); });
        }, { passive: true });
        p.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') sweep(p); }, { passive: true });
      }
      init();
    })();
    (function () {
      var rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, tries = 0;
      function init() {
        var sec = document.getElementById('plan'), w = sec && sec.querySelector('.pl-wrap');
        if (!w) { if (tries++ < 240) requestAnimationFrame(init); return; }
        if (sec.__pl) return; sec.__pl = 1;
        var card = w.querySelector('.pl-card'), raf = 0, px = .5, py = .5;
        if (!rm && 'IntersectionObserver' in window) {
          sec.setAttribute('data-pl', 'pre');
          var io = new IntersectionObserver(function (en) { if (en.some(function (e) { return e.isIntersecting; })) { sec.setAttribute('data-pl', 'in'); io.disconnect(); } }, { threshold: 0.2 });
          io.observe(sec);
        }
        w.addEventListener('pointermove', function (e) {
          if (e.pointerType !== 'mouse' || rm) return;
          var r = w.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; py = (e.clientY - r.top) / r.height;
          if (!raf) raf = requestAnimationFrame(function () { raf = 0; card.style.setProperty('--pl-ry', ((px - .5) * 2.6).toFixed(2) + 'deg'); card.style.setProperty('--pl-rx', ((.5 - py) * 1.8).toFixed(2) + 'deg'); card.style.setProperty('--pl-mx', (px * 100).toFixed(1) + '%'); card.style.setProperty('--pl-my', (py * 100).toFixed(1) + '%'); });
        }, { passive: true });
        w.addEventListener('pointerleave', function () { card.style.setProperty('--pl-ry', '0deg'); card.style.setProperty('--pl-rx', '0deg'); });
      }
      init();
    })();
    if (!this._nio) { const ns = document.querySelector('#news'); if (ns) { this._nio = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { this.setState({ nIn: true }); setTimeout(() => this.flap(), 450); this._nio.disconnect(); } }), { threshold: .15 }); this._nio.observe(ns); } }
    document.fonts && document.fonts.ready.then(() => this.layout());
    if (document.fonts && document.fonts.addEventListener) { this._fld = () => { clearTimeout(this._fldT); this._fldT = setTimeout(() => { this.layout(); this.fx && this.fx(); }, 80); }; document.fonts.addEventListener('loadingdone', this._fld); }
    { const hd = document.querySelector('[data-subj-pin]'); const hb = hd && hd.firstElementChild; if (hb && window.ResizeObserver) { this._sro = new ResizeObserver(() => { const k = hb.offsetHeight + 'x' + innerWidth + 'x' + innerHeight; if (k === this._sk) return; this._sk = k; clearTimeout(this._sroT); this._sroT = setTimeout(() => { this.layout(); this.fx && this.fx(); }, 60); }); this._sro.observe(hb); } }
    this.onR = () => { this._ck = ''; this.setState({ wide: innerWidth > 1080, mid: innerWidth > 760 }); this._zk = ''; this.layout(); this.fx && this.fx(); };
    this.onK = e => { if (e.key === 'Escape') { if (this.state.prog >= 0) this.setState({ prog: -1 }); else if (this.state.fsOpen >= 0) this.setState({ fsOpen: -1 }); } }; document.addEventListener('keydown', this.onK); this.onR(); addEventListener('resize', this.onR);
    this.iv = setInterval(() => this.setState(s => ({ clock: new Date().toISOString().slice(11, 19), secs: s.secs > 0 ? s.secs - 1 : 10799 })), 1000);
    const RM = this.RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!RM) {
      this.lenis = new Lenis({ lerp: .085, smoothWheel: true });
      const loop = t => { if (!this.lenis) return; this.lenis.raf(t); this.lr = requestAnimationFrame(loop); }; this.lr = requestAnimationFrame(loop);
      this.onA = e => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return; const id = a.getAttribute('href'); if (id.length < 2) return; const t = document.querySelector(id); if (!t) return; e.preventDefault(); this.lenis.scrollTo(t, { offset: id === '#home' ? 0 : -96, duration: 1.6 }); };
      document.addEventListener('click', this.onA);
    }
    if (!RM) {
      const els = [...document.querySelectorAll('[data-rv]')];
      els.forEach(e => { e.style.opacity = '0'; e.style.transform = 'translateY(40px)'; e.style.transition = 'opacity 1.1s cubic-bezier(.16,1,.3,1),transform 1.3s cubic-bezier(.16,1,.3,1)'; e.style.transitionDelay = (parseFloat(e.dataset.rv) || 0) + 's'; });
      this.io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.style.opacity = '1'; x.target.style.transform = 'none'; this.io.unobserve(x.target); } }), { threshold: .08 });
      els.forEach(e => this.io.observe(e));
    }
    const once = (sel, fn) => { const el = document.querySelector(sel); if (!el) return; if (RM) return fn(); const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { threshold: .2 }); io.observe(el); };
    once('#rental', () => this.setState({ gIn: true })); once('#tutors', () => this.setState({ tIn: true }));
    const br = document.querySelector('[data-brand]');
    if (br && !RM) { const ls = [...br.querySelectorAll('[data-bl]')], ln = br.querySelector('[data-brand-line]'), sw = br.querySelector('[data-brand-sweep]');
      ls.forEach((l, i) => { l.style.opacity = '0'; l.style.transform = 'translateY(46%)'; l.style.transition = 'opacity .9s cubic-bezier(.16,1,.3,1) ' + (i * .055) + 's,transform 1.15s cubic-bezier(.16,1,.3,1) ' + (i * .055) + 's'; });
      if (ln) { ln.style.transform = 'scaleX(0)'; ln.style.transition = 'transform 1.5s cubic-bezier(.16,1,.3,1) .55s'; }
      this.bio = new IntersectionObserver(es => es.forEach(x => { if (!x.isIntersecting) return; this.bio.disconnect(); ls.forEach(l => { l.style.opacity = '1'; l.style.transform = 'none'; }); if (ln) ln.style.transform = 'scaleX(1)'; if (sw) { sw.style.transition = 'transform 1.9s cubic-bezier(.65,0,.35,1) .8s'; sw.style.transform = 'translateX(320%)'; } }), { threshold: .3 }); this.bio.observe(br); }
    const st = document.querySelector('[data-stats]');
    if (st) { this.cio = new IntersectionObserver(es => es.forEach(x => { if (!x.isIntersecting) return; this.cio.disconnect(); const t0 = performance.now(), D = RM ? 1 : 1600; const f = t => { const p = Math.min(1, (t - t0) / D); this.setState({ cnt: 1 - Math.pow(1 - p, 3) }); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }), { threshold: .3 }); this.cio.observe(st); }
    let raf = 0; this.onS = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; this.fx(); }); };
    addEventListener('scroll', this.onS, { passive: true }); setTimeout(() => { this.layout(); this.fx(); this._amb = initAmbient(); }, 400); setTimeout(() => { this._zk = ''; this.fx(); }, 1600); document.fonts && document.fonts.ready.then(() => { this._zk = ''; this.fx(); });
    this.scrollToHash();
  }
  componentWillUnmount() { this._dead = true; this._amb && this._amb(); clearTimeout(this._hashT); clearTimeout(this.st); clearTimeout(this.ft); this._sro && this._sro.disconnect(); if (this._fld && document.fonts) document.fonts.removeEventListener('loadingdone', this._fld); this._fro && this._fro.disconnect(); this._nio && this._nio.disconnect(); document.removeEventListener('keydown', this.onK); removeEventListener('resize', this.onR); removeEventListener('scroll', this.onS); clearInterval(this.iv); this.io && this.io.disconnect(); this.cio && this.cio.disconnect(); this.bio && this.bio.disconnect(); clearTimeout(this.gt); clearTimeout(this.tt); if (this.lenis) { this.lenis.destroy(); this.lenis = null; cancelAnimationFrame(this.lr); document.removeEventListener('click', this.onA); } }
  navUl() { const nav = document.querySelector('[data-navlinks]'); if (!nav) return; const ul = nav.querySelector('[data-nav-ul]'), ls = [...nav.querySelectorAll('a')], t = this._hov && nav.contains(this._hov) ? this._hov : null;
    ls.forEach((a, i) => { a.style.color = a === t ? '#F59E0B' : i === this._act ? 'var(--fs-gold-ink)' : 'var(--fs-ink)'; }); if (!ul) return; if (!t) { ul.style.opacity = '0'; return; }
    ul.style.opacity = '1'; ul.style.width = Math.max(0, t.offsetWidth - 30) + 'px'; ul.style.transform = 'translateX(' + (t.offsetLeft + 15) + 'px)'; }
  go(sel, carry) { const t = document.querySelector(sel); if (!t) { this.props.navigate(sel.slice(1), carry); return; } if (this.lenis) this.lenis.scrollTo(t, { offset: -96, duration: 1.4 }); else scrollTo({ top: t.getBoundingClientRect().top + scrollY - 96, behavior: this.RM ? 'auto' : 'smooth' }); }
  flap() { if (this.RM || this._fb) return; const cells = [...document.querySelectorAll('[data-nflap] [data-fl]')]; if (!cells.length) return; this._fb = true; let left = cells.length;
    cells.forEach((c, k) => { const fin = c.getAttribute('data-fl'), tn = c.querySelector('[data-ch]'), isN = /[0-9]/.test(fin), tot = 6 + k * 2; let n = 0; const t = setInterval(() => { c.animate && c.animate([{ transform: 'none', filter: 'none' }, { transform: 'rotateX(-80deg)', filter: 'brightness(.6)' }, { transform: 'none', filter: 'none' }], { duration: 180, easing: 'ease-in-out' });
      n++; if (tn) tn.textContent = n >= tot ? fin : (isN ? String(Math.floor(Math.random() * 10)) : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]); if (n >= tot) { clearInterval(t); if (!--left) this._fb = false; } }, 90); }); }
  swapTutor(i) {
    // Featured-tutor swap: fade the current card content out, change tutor, fade back in.
    if (this.RM || !this.state.tIn) { this._swapTo = null; this.setState({ tut: i, tIn: true, tSwap: false }); return; }
    this._swapTo = i; clearTimeout(this.tt); this.setState({ tSwap: true });
    this.tt = setTimeout(() => { this._swapTo = null; this.setState({ tut: i, tSwap: false }); }, 190);
  }
  setSubj(i) { if (i === this.state.subjTab) return; this.setState({ subjTab: i, subjIn: false }); clearTimeout(this.st); this.st = setTimeout(() => this.setState({ subjIn: true }), 70); }
  extra(s, T, days, SL) {
    const IC = { NAV: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z', MET: 'M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z', REG: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8', TG: 'M12 14l4-4 M3.3 19a10 10 0 1 1 17.4 0z', TS: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z', RTR: 'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3' };
    const SB = [['NAV', 'Air Navigation', 'General navigation, instruments, radio navigation and sample papers.', '43 chapters'], ['MET', 'Aviation Meteorology', 'Atmosphere, weather systems, METAR/TAF decoding and hazards.', '6 chapters'], ['REG', 'Air Regulation', 'Air regulations, operational procedures, communications and human factors.', '27 chapters'], ['TG', 'Technical General', 'Airframe, piston and turbine engines, hydraulics and electrical systems.', '6 chapters'], ['TS', 'Technical Specific', 'Systems, performance and limitations for your aircraft type.', '6 chapters'], ['RTR', 'Radio Telephony (RTR)', 'Radio Telephony Restricted (Aero) oral exam preparation.', 'Oral prep']];
    const TB = [['01', 'Syllabus'], ['02', 'Books'], ['03', 'Chapters'], ['04', 'Exam formats']], st = s.subjTab;
    const go = (sel, ex) => () => { this.setState(Object.assign({ prog: -1 }, ex || {})); setTimeout(() => this.go(sel), 30); };
    const FS = [['AI oral exam (RTR)', 'Planned', 'A practice mode that will play ATC-style prompts and review your spoken RTR responses for phraseology and readback order. It is not live yet. Today, RTR preparation runs through mock oral boards with the RTR tutor.', 'See the RTR tutor', () => { this._hovLock = performance.now() + 2500; this.setState({ fsOpen: -1, tut: 5, tIn: true }); this.go('#tutors', { tut: 5, tIn: true, hovLock: 1 }); }], ['Speech-to-text', 'Planned', 'Answer oral practice questions by speaking and review the transcript afterwards. It is not live yet. Lessons already support browser text-to-speech for listening.', 'Open a free chapter', () => { this.setState({ fsOpen: -1 }); this.setSubj(0); this.go('#subjects'); }], ['DGCA exam formats', 'Available now', 'See how each DGCA paper is examined, subject by subject, in the Subjects section.', 'View exam formats', () => { this.setState({ fsOpen: -1 }); this.setSubj(3); this.go('#subjects'); }], ['Live classes', 'Planned', 'Scheduled live sessions with subject tutors. They are not running yet. Until then, you can book a free 30-minute consultation.', 'Book a consultation', () => { this.setState({ fsOpen: -1 }); this.go('#consult'); }], ['Offline PDFs', 'Planned', 'Downloadable chapter notes for studying without a connection. Downloads are not available yet.', '', null]];
    const fc = FS[s.fsOpen];
    const P = [['Pilot Career Planning', 'Guidance on planning a pathway towards becoming a pilot, understanding eligibility, and identifying suitable next steps.', 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15', ['Where you are now on the route from medicals to the first-officer seat', 'Which eligibility criteria to confirm with DGCA and your flying school', 'A sensible order for medicals, ground papers and flight training'], 'Guidance only. Eligibility is set by DGCA and training organisations.', 'View the student roadmap', '#roadmap', 'Plan my pathway'], ['Program and Membership Guidance', 'Help understanding available programs, membership options, and the process for choosing the right learning pathway.', 'M12 2 2 7l10 5 10-5z M2 17l10 5 10-5 M2 12l10 5 10-5', ['What each subject plan includes', 'Choosing subjects for your next exam session', 'How access, renewal and saved progress work'], '', 'Open the preparation planner', '#plan', 'Compare pathways'], ['Computer Number Assistance', 'Guidance on the DGCA computer-number application process, documentation, and relevant requirements.', 'M3 5h18v14H3z M7 15h4 M7 11h2 M14 10h4 M14 14h4', ['Registering on the eGCA portal', 'Documents to keep ready before you apply', 'Checking your application before you submit it'], 'Applications are reviewed and approved by DGCA. We help you prepare; we cannot guarantee approval or timelines.', 'See exam announcements', '#news', 'Get application help'], ['Process and Documentation Guidance', 'Support with understanding application procedures, required documents, and important preparation steps.', 'M9 2h6v4H9z M15 4h3v18H6V4h3 M9 14l2 2 4-4', ['Exam application steps, from registration onwards', 'A checklist of documents for each stage', 'Dates to track before each exam session'], 'Always confirm requirements against the latest official DGCA notices.', 'See exam announcements', '#news', 'Review my documents'], ['Medical and Internship Guidance', 'Information about aviation medical requirements, relevant consultations, and internship opportunities where available.', 'M3 12h4l2-5 4 10 2-5h6', ['What Class 2 and Class 1 medical assessments involve', 'Preparing for an appointment with a DGCA-approved examiner', 'Internship opportunities, when they are available'], 'Medical fitness is assessed only by DGCA-approved examiners. Internships depend on availability and are not guaranteed.', 'View the student roadmap', '#roadmap', 'Ask about medicals']];
    const pc = P[s.prog];
    const er = s.cErr || {}, bd = k => er[k] ? '#DC2626' : '#E2E8F0', clr = k => { if (er[k]) this.setState(x => { const e = Object.assign({}, x.cErr); delete e[k]; return { cErr: e }; }); };
    const FQ = [['Can I try Fly Stable without signing up?', 'Yes. A free chapter in every core subject is available before signup.'], ['What happens when my plan expires?', 'Your progress and past results stay saved. Renew your plan to get back into paid content.'], ['Are mocks evaluated automatically?', 'Yes. Mocks are timed and auto-evaluated, with a result and a full answer review.'], ['How does CX-3 rental work?', 'Request a unit, upload your details, get approved, pay, and track it until it is returned.'], ['Can I get a refund?', 'Refund eligibility depends on your plan and usage. Contact support with your order details and we will review your request.'], ['Which DGCA subjects does Fly Stable cover?', 'Air Navigation, Aviation Meteorology, Air Regulation, Technical General and Technical Specific, plus Radio Telephony (RTR) oral preparation.'], ['How is each subject organised?', 'Every subject follows the DGCA syllabus chapter by chapter. Each chapter shows its lessons, MCQ count, duration and your progress.'], ['Which books are the lessons based on?', 'Each chapter shows the standard reference book it is drawn from, so you can read the source alongside the lesson.'], ['What mock test formats are available?', 'Full papers, subject-wise papers and fixed papers, all timed and auto-evaluated with a full answer review.'], ['Is there a tutor for each subject?', 'Yes. Each DGCA subject has its own tutor who teaches the syllabus chapter by chapter and explains the MCQs.'], ['How do I prepare for the RTR oral exam?', 'RTR (Aero) preparation runs as mock oral boards using standard phraseology.'], ['Can I listen to lessons instead of reading?', 'Yes. Lessons support browser text-to-speech, so you can listen to any chapter.']];
    const msg = { idle: s.day < 0 || s.slot < 0 ? 'Choose a day and a time.' : 'Ready to send your request.', error: 'Please check the highlighted fields.', loading: 'Opening your email app…', sent: 'Your email app should now show the request, addressed to ops@flystable.com. It is only sent when you press send there. No email app? Write to ops@flystable.com directly.' }[s.cState];
    return {
      subjTabs: TB.map(([n, l], i) => { const on = i === st; return { n, l, id: 'subj-tab-' + i, sel: on ? 'true' : 'false', ti: on ? '0' : '-1', bg: on ? '#142B3B' : 'transparent', hbg: on ? '#142B3B' : '#F1F5F9', fg: on ? '#F8FAFC' : '#1D2935', kc: on ? '#F59E0B' : '#607D91', cbd: on ? '#F59E0B' : 'rgba(29,41,53,.14)', cbg: on ? 'rgba(245,158,11,.14)' : 'transparent', cfg: on ? '#1D2935' : 'inherit', pick: () => this.setSubj(i) }; }),
      subjTabId: 'subj-tab-' + st, featRows: [['Structured study', 'Subject → Chapter → Lesson, mapped to the DGCA syllabus and standard books.'], ['Subjects', 'Six core DGCA subjects, each with a free chapter so you can start before you sign up.'], ['MCQ', 'Practice questions with explanations, repeat attempts and correct / wrong tracking.'], ['Mock exam', 'Timed, server-controlled, autosaved and auto-evaluated mock exams.'], ['Analytics', 'Accuracy, chapter breakdowns, mock trends and next-practice insights.'], ['Cockpit utilities', 'A built-in flight computer plus convenient CX-3 rental for your attempt.']].map((x, i) => ({ n: '0' + (i + 1), t: x[0], d: x[1], k: String(i), dir: i % 2 ? 'row-reverse' : 'row' })), crewMove: e => { if (e.nativeEvent && e.nativeEvent.pointerType && e.nativeEvent.pointerType !== 'mouse') return; const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; el.style.setProperty('--px', (x * -14).toFixed(1) + 'px'); el.style.setProperty('--py', (y * -10).toFixed(1) + 'px'); el.style.setProperty('--ps', '1.04'); el.style.setProperty('--hv', '1'); }, crewLeave: e => { const el = e.currentTarget; el.style.setProperty('--px', '0px'); el.style.setProperty('--py', '0px'); el.style.setProperty('--ps', '1'); el.style.setProperty('--hv', '0'); }, subjTilt: e => { if (e.pointerType && e.pointerType !== 'mouse') return; const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; if (el.dataset.sh == null) el.dataset.sh = el.style.boxShadow; el.style.transform = 'perspective(900px) rotateY(' + (x * 8).toFixed(2) + 'deg) rotateX(' + (-y * 8).toFixed(2) + 'deg)'; el.style.boxShadow = '0 40px 80px -30px rgba(11,16,32,.45)'; const n = el.querySelector('[data-no]'); if (n) n.style.transform = 'translateX(-4px)'; }, subjTiltOut: e => { const el = e.currentTarget; el.style.transform = ''; el.style.boxShadow = el.dataset.sh || ''; const n = el.querySelector('[data-no]'); if (n) n.style.transform = ''; }, nOp: s.nIn || this.RM ? 1 : 0, nTf: s.nIn || this.RM ? 'none' : 'translateY(40px) scale(.97)', nfD: String(this._nl ? this._nl.d : '').split(''), nfM: String(this._nl ? this._nl.m : '').split(''),
      nEnter: e => { const el = e.currentTarget, g = el.querySelector('[data-n-glow]'), tp = el.querySelector('[data-n-tp]'), p = el.querySelector('[data-n-pln]'), ar = el.querySelector('[data-n-arr]'); if (g) g.style.opacity = '1'; if (tp) tp.style.transform = 'none'; if (p) p.style.transform = 'translate(8px,-8px) rotate(8deg)'; if (ar) ar.style.transform = 'translate(3px,-3px)'; this.flap(); },
      nMove: e => { const el = e.currentTarget, r = el.getBoundingClientRect(); el.style.setProperty('--mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--my', (e.clientY - r.top) + 'px'); },
      nLeave: e => { const el = e.currentTarget, g = el.querySelector('[data-n-glow]'), tp = el.querySelector('[data-n-tp]'), p = el.querySelector('[data-n-pln]'), ar = el.querySelector('[data-n-arr]'); if (g) g.style.opacity = '0'; if (tp) tp.style.transform = 'scaleX(0)'; if (p) p.style.transform = ''; if (ar) ar.style.transform = ''; }, cmOp: s.cmIn || this.RM ? 1 : 0, cmTf: s.cmIn || this.RM ? 'none' : 'translateY(24px)', cmW: s.cmMob ? 'calc(100% - 56px)' : '44%', cmML: s.cmMob ? '56px' : '0', cmDotL: s.cmMob ? '22px' : '50%',
      ...[0, 1, 2, 3].reduce((o, i) => { const lit = i < s.cmLit; o['cm' + i] = { jc: !s.cmMob && i % 2 ? 'flex-end' : 'flex-start', op: lit ? 1 : .35, tf: lit ? 'none' : 'scale(.96)', bd: lit ? '#f59e0b' : 'rgba(10,10,10,.12)', sh: lit ? '0 18px 50px rgba(245,158,11,.25)' : 'none', htf: lit ? 'translateY(-4px)' : 'scale(.96)', hsh: lit ? '0 24px 60px rgba(245,158,11,.32)' : 'none', ic: lit ? '#B45309' : '#0A0A0A', io: lit ? 1 : .4, db: lit ? '#f59e0b' : '#fff', dbd: lit ? '#0A0A0A' : 'rgba(10,10,10,.12)', dsh: lit ? '0 0 0 8px rgba(245,158,11,.25)' : 'none' }; return o; }, {}), navHover: e => { const a = e.target.closest && e.target.closest('a'); if (a) { this._hov = a; this.navUl(); } }, navLeave: e => { if (e.type === 'blur' && e.currentTarget.contains(e.relatedTarget)) return; this._hov = null; this.navUl(); }, subjCardH: s.wide && typeof window !== 'undefined' && innerHeight >= 760 && !this.RM ? '100%' : '380px', subjKey: e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const n = (st + d + 4) % 4; this.setSubj(n); setTimeout(() => { const b = document.getElementById('subj-tab-' + n); b && b.focus(); }, 0); },
      subjOp: s.subjIn ? 1 : 0, subjTf: s.subjIn ? 'none' : 'translateY(8px)',
      subjects: SB.map(([code, name, d, ch], i) => { const rtr = code === 'RTR', tp = (T[i] && T[i][4] || []).map(x => x[0]).join(' · ');
        const v = [['Syllabus', d, ch, 'Explore syllabus →'], ['Books', rtr ? 'Phraseology references for the RTR (Aero) oral exam, linked to each practice session.' : 'Lessons reference the standard books used for ' + name + ', so you can read the source chapter alongside each lesson.', 'Standard books', 'See book references →'], ['Chapters', tp, ch, 'Browse chapters →'], ['Exam format', rtr ? 'Oral examination, practised as mock oral boards with standard phraseology.' : 'DGCA written paper, practised as timed multiple-choice mocks that are auto-evaluated with a full answer review.', rtr ? 'Oral board' : 'Timed MCQ', 'See exam format →']][st];
        const SI = { NAV: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M15.5 8.5l-2.3 4.7-4.7 2.3 2.3-4.7z', MET: 'M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117.5 18z M12 3v2M4.5 6l1.4 1.4M19.5 6l-1.4 1.4', REG: 'M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18', TG: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', TS: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 00-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z', RTR: 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M7.8 7.8a6 6 0 000 8.4M16.2 7.8a6 6 0 010 8.4M4.9 4.9a10 10 0 000 14.2M19.1 4.9a10 10 0 010 14.2' }, CN = { NAV: [14, 182], MET: [12, 146], REG: [16, 210], TG: [18, 248], TS: [10, 126], RTR: [8, 0] };
        return { si: SI[code], c1: CN[code][0], c2: CN[code][1], hasL: !rtr, rtr, code, name, no: '0' + (i + 1), icon: IC[code], dl: String(.04 * i), href: 'login.html?tab=signup', chip: rtr ? 'Oral prep' : 'Free chapter', chipBg: rtr ? '#E2E8F0' : '#FCE3B4', tl: v[0], body: v[1], meta: v[2], cta: v[3], d: v[1], ch: v[2] }; }),
      fsc: FS.map(([l, sta], i) => { const on = i === s.fsOpen; return { l, exp: on ? 'true' : 'false', bg: on ? '#F59E0B' : '#FFFFFF', fg: on ? '#142B3B' : '#1D2935', bd: on ? '#F59E0B' : 'rgba(20,43,59,.16)', dot: on ? '#142B3B' : (sta === 'Planned' ? '#8DAFC4' : '#4BE08A'), tog: () => this.setState({ fsOpen: on ? -1 : i }) }; }),
      fsHas: !!fc, fsClose: () => this.setState({ fsOpen: -1 }),
      fsCur: fc ? { l: fc[0], st: fc[1], d: fc[2], al: fc[3], hasAct: !!fc[4], act: fc[4] || (() => {}), sb: fc[1] === 'Planned' ? 'rgba(141,175,196,.16)' : 'rgba(75,224,138,.16)', sf: fc[1] === 'Planned' ? '#2F5D7C' : '#15803D' } : { l: '', st: '', d: '', al: '', hasAct: false, act: () => {}, sb: '', sf: '' },
      progs: P.map((x, i) => ({ t: x[0], d: x[1], icon: x[2], cta: x[7], n: '0' + (i + 1), dl: String(.05 * i), open: () => this.setState({ prog: i }) })),
      progOpen: !!pc, closeProg: () => this.setState({ prog: -1 }), closeProgBg: e => { if (e.target === e.currentTarget) this.setState({ prog: -1 }); },
      progCur: pc ? { t: pc[0], d: pc[1], icon: pc[2], pts: pc[3], note: pc[4], secL: pc[5], sec: go(pc[6]), consult: go('#consult', { cTopic: pc[0] }) } : { t: '', d: '', icon: '', pts: [], note: '', secL: '', sec: () => {}, consult: () => {} },
      cName: s.cName, cEmail: s.cEmail, cTopic: s.cTopic, cTopics: ['General route planning'].concat(P.map(x => x[0])),
      onCName: e => { this.setState({ cName: e.target.value, cState: 'idle' }); clr('name'); }, onCEmail: e => { this.setState({ cEmail: e.target.value, cState: 'idle' }); clr('email'); }, onCTopic: e => this.setState({ cTopic: e.target.value }),
      eName: er.name || '', eNameBd: bd('name'), eNameInv: er.name ? 'true' : 'false', eEmail: er.email || '', eEmailBd: bd('email'), eEmailInv: er.email ? 'true' : 'false', eDay: er.day || '', eSlot: er.slot || '',
      days: days.map((d, i) => { const on = i === s.day; return { w: d.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase(), n: d.getDate(), on: on ? 'true' : 'false', bg: on ? '#142B3B' : '#FFFFFF', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#142B3B' : (er.day ? '#DC2626' : '#E2E8F0'), pick: () => { this.setState({ day: i, cState: 'idle' }); clr('day'); } }; }),
      slots: SL.map((t, i) => { const on = i === s.slot; return { t, on: on ? 'true' : 'false', bg: on ? '#142B3B' : '#FFFFFF', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#142B3B' : (er.slot ? '#DC2626' : '#E2E8F0'), pick: () => { this.setState({ slot: i, cState: 'idle' }); clr('slot'); } }; }),
      cBusy: s.cState === 'loading', cBtn: s.cState === 'loading' ? 'Opening email…' : 'Request free consultation →', cMsgC: s.cState === 'error' ? '#B91C1C' : '#334155', bookMsg: msg,
      book: e => { if (e && e.preventDefault) e.preventDefault(); const x = this.state, E = {}; if (!x.cName.trim()) E.name = 'Enter your name.'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x.cEmail.trim())) E.email = 'Enter a valid email address.'; if (x.day < 0) E.day = 'Choose a day.'; if (x.slot < 0) E.slot = 'Choose a time.'; if (Object.keys(E).length) return this.setState({ cErr: E, cState: 'error' });
        this.setState({ cErr: {}, cState: 'loading' }); setTimeout(() => { const dt = days[x.day].toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }); const body = 'Name: ' + x.cName.trim() + '\nEmail: ' + x.cEmail.trim() + '\nTopic: ' + x.cTopic + '\nPreferred slot: ' + dt + ', ' + SL[x.slot] + ' IST\n\nI would like to book a free 30-minute consultation.'; location.href = 'mailto:ops@flystable.com?subject=' + encodeURIComponent('Free consultation request: ' + x.cTopic) + '&body=' + encodeURIComponent(body); this.setState({ cState: 'sent' }); }, 450); },
      faqs: FQ.map(([q, a], i) => { const open = s.faq === i; return { q, a, qid: 'faq-q-' + i, aid: 'faq-a-' + i, exp: open ? 'true' : 'false', rows: open ? '1fr' : '0fr', aop: open ? 1 : 0, rot: open ? '0deg' : '90deg', bg: open ? '#F59E0B' : '#FFFFFF', bd: open ? '#F59E0B' : '#CBD5E1', cbg: open ? '#FFFFFF' : '#F8FAFC', cbd: open ? 'rgba(245,158,11,.5)' : '#E2E8F0', csh: open ? '0 30px 60px -44px rgba(20,43,59,.4)' : 'none', n: '0' + (i + 1), nc: open ? '#B45309' : '#94A3B8', acc: open ? 1 : 0, toggle: () => this.setState({ faq: open ? -1 : i }) }; })
    };
  }
  setFeat(a) { this.setState({ feat: a, fIn: false }); clearTimeout(this.ft); this.ft = setTimeout(() => this.setState({ fIn: true }), 40); }
  featGo(i) { const fs = document.querySelector('[data-feat-sec]'); if (!fs || !this.featPin) return this.setFeat(i); const y = fs.getBoundingClientRect().top + scrollY + (i + .5) / 6 * (fs.offsetHeight - innerHeight); if (this.lenis) this.lenis.scrollTo(y, { duration: 1.2 }); else scrollTo({ top: y, behavior: 'smooth' }); }
  featFit() { const fs = document.querySelector('[data-feat-sec]'), pn = fs && fs.querySelector('[data-feat-pin]'), inner = pn && pn.querySelector('[data-feat-body]'); if (!inner) return;
    inner.style.transform = ''; inner.style.marginBottom = ''; pn.style.justifyContent = ''; if (!this.featPin) return;
    const cs = getComputedStyle(pn), room = innerHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0), H = inner.offsetHeight;
    if (H > room) { const k = Math.max(.6, room / H); pn.style.justifyContent = 'flex-start'; inner.style.transformOrigin = '50% 0'; inner.style.transform = 'scale(' + k.toFixed(4) + ')'; inner.style.marginBottom = (-(H * (1 - k))).toFixed(1) + 'px'; } }
  layout() {
    const fsec = document.querySelector('[data-feat-sec]'); if (fsec) { this.featPin = innerWidth > 1080 && !this.RM; fsec.style.height = this.featPin ? Math.round(innerHeight * 3.6) + 'px' : 'auto'; const pn = fsec.querySelector('[data-feat-pin]'); if (pn) { pn.style.position = this.featPin ? 'sticky' : 'relative'; const inner = pn.querySelector('[data-feat-body]'); if (inner && !this._fro) { this._fro = new ResizeObserver(() => this.featFit()); this._fro.observe(inner); } this.featFit(); } }
    const sec = document.querySelector('[data-subj]'), tr = document.querySelector('[data-subj-track]'); if (!sec || !tr) return;
    const pin = innerWidth > 1080 && !this.RM, pn = sec.querySelector('[data-subj-pin]'), cards = [...tr.children];
    cards.forEach(el => { if (el.dataset.h0 == null) el.dataset.h0 = el.style.height; }); cards.forEach(el => { el.style.height = el.dataset.h0; el.style.scrollSnapAlign = pin ? '' : 'start'; }); tr.style.scrollSnapType = pin ? '' : 'x mandatory'; tr.style.scrollPaddingLeft = pin ? '' : getComputedStyle(tr).paddingLeft;
    this._sz = 1; if (pn) { pn.style.transform = ''; pn.style.zoom = ''; pn.style.height = ''; pn.style.minHeight = ''; }
    if (pin && pn) { pn.style.height = innerHeight + 'px'; pn.style.minHeight = '0';
      tr.style.overflowX = 'visible'; tr.style.flexShrink = '0'; tr.style.alignItems = 'flex-start'; cards.forEach(el => { el.style.height = 'auto'; }); const need = cards.reduce((m, el) => Math.max(m, el.scrollHeight, el.offsetHeight), 0) + 8; tr.style.alignItems = ''; cards.forEach(el => { el.style.height = el.dataset.h0; }); pn.style.justifyContent = 'flex-start'; const M = 14, over = pn.scrollHeight - innerHeight + M;
      if (over > 0) { const room = Math.max(...cards.map(el => el.offsetHeight)) - over; const ch = Math.max(need, room); cards.forEach(el => { el.style.height = ch + 'px'; }); const still = pn.scrollHeight - innerHeight + M; if (still > 0) { const k = (innerHeight - M) / pn.scrollHeight; if (window.CSS && CSS.supports && CSS.supports('zoom', '1')) { this._sz = k; pn.style.zoom = k.toFixed(4); pn.style.height = (innerHeight / k).toFixed(1) + 'px'; } else { pn.style.transformOrigin = '50% 0'; pn.style.transform = 'scale(' + k.toFixed(4) + ')'; } } } pn.style.justifyContent = ''; }
    tr.style.overflowX = pin ? 'visible' : 'auto'; tr.style.flexShrink = pin ? '0' : ''; tr.style.paddingTop = pin ? '' : '16px';
    if (!pin) { tr.style.paddingBottom = '40px'; tr.style.alignItems = 'flex-start'; cards.forEach(el => { const css = el.offsetHeight; el.style.height = 'auto'; const n = Math.max(el.scrollHeight, el.offsetHeight); el.style.height = n > css ? n + 'px' : el.dataset.h0; }); const tall = Math.max(...cards.map(el => el.offsetHeight)); tr.style.alignItems = ''; cards.forEach(el => { el.style.height = tall + 'px'; }); } else tr.style.paddingBottom = '';
    if (pin) { tr.style.transform = ''; const z = this._sz || 1, lc = tr.lastElementChild, pr = parseFloat(getComputedStyle(tr).paddingRight) || 0, pad = Math.max(tr.scrollWidth, lc ? lc.offsetLeft + lc.offsetWidth + pr : 0) - innerWidth / z; this.subjMax = Math.max(0, pad); this.subjW = innerWidth; sec.style.height = (innerHeight + this.subjMax * z) + 'px'; }
    else { this.subjMax = 0; this.subjStops = null; sec.style.height = 'auto'; tr.style.transform = 'none'; }
  }
  fx() {
    const vh = innerHeight, c = v => Math.min(1, Math.max(0, v));
    document.querySelectorAll('[data-fill]').forEach(el => { const r = el.getBoundingClientRect(); const p = c((vh * .85 - r.top) / (r.height + vh * .3)); el.style.backgroundPosition = '0 ' + (100 - p * 100).toFixed(1) + '%'; });
    const sec = document.querySelector('[data-subj]');
    if (sec && this.subjMax) { const r = sec.getBoundingClientRect(), p = c(-r.top / (r.height - vh)); const tr = sec.querySelector('[data-subj-track]'); tr.style.transform = 'translate3d(' + (-p * this.subjMax).toFixed(1) + 'px,0,0)'; const b = sec.querySelector('[data-subj-bar]'); if (b) b.style.transform = 'scaleX(' + Math.max(.08, p).toFixed(3) + ')'; const n = sec.querySelector('[data-subj-num]'); if (n) n.textContent = String(Math.min(7, 1 + Math.round(p * 6))).padStart(2, '0') + ' / 07'; }
    if (sec && !this._sCnt && sec.getBoundingClientRect().top < vh * .75) { this._sCnt = 1; const ns = [...sec.querySelectorAll('[data-n]')], t0 = performance.now(), dur = this.RM ? 0 : 1400; const tick = now => { const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3); ns.forEach(el => { el.textContent = Math.round((+el.getAttribute('data-n') || 0) * e); }); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    const fsec = document.querySelector('[data-feat-sec]'); if (fsec && this.featPin) { const r = fsec.getBoundingClientRect(), p = c(-r.top / (r.height - vh)), a = Math.min(5, Math.floor(p * 6)); if (a !== this.state.feat) this.setFeat(a); }
    const hd = document.querySelector('[data-nav]');
    if (hd) { const y = scrollY, d = y - (this._ly == null ? y : this._ly); this._ly = y;
      if (d && Math.sign(d) !== Math.sign(this._dacc || 0)) this._dacc = 0; this._dacc = (this._dacc || 0) + d;
      let hide = !!this._nh;
      if (y < 90 || this.state.menu || hd.contains(document.activeElement)) hide = false;
      else if (this._dacc > 12) hide = true;
      else if (this._dacc < -8) hide = false;
      if (hide !== !!this._nh) { this._nh = hide;
        hd.style.clipPath = hide ? 'inset(0px -60px ' + hd.offsetHeight + 'px -60px)' : 'inset(-60px -60px -80px -60px)';
        hd.style.transform = hide ? 'translate(-50%,-6px)' : 'translateX(-50%)';
        hd.style.opacity = hide ? '0' : ''; hd.style.pointerEvents = hide ? 'none' : ''; } }
    const nvl = document.querySelector('[data-navlinks]');
    if (nvl) { const thr = vh * .4; let act = -1; nvl.querySelectorAll('a').forEach((a, i) => { const hr = a.getAttribute('href') || '', id = hr.includes('#') ? '#' + hr.split('#')[1] : ''; (id === '#mentors' ? ['#mentors', '#tutors'] : [id]).forEach(s => { const el = s && s.length > 1 && document.querySelector(s); if (!el) return; const rr = el.getBoundingClientRect(); if (rr.top <= thr && rr.bottom > thr) act = i; }); }); if (act !== this._act || nvl !== this._nvl) { this._act = act; this._nvl = nvl; this.navUl(); } }
    const cmS = document.querySelector('[data-cmap]'), rm = cmS && cmS.querySelector('[data-cm]');
    if (rm) { const fg = rm.querySelector('[data-cm-fg]'), bg = rm.querySelector('[data-cm-bg]'), pl = rm.querySelector('[data-cm-pl]'), sts = [...rm.querySelectorAll('[data-cs]')], mob = innerWidth <= 700, key = rm.clientWidth + 'x' + rm.clientHeight + (mob ? 'm' : '');
      if (!this.state.cmIn && cmS.getBoundingClientRect().top < vh * .88) this.setState({ cmIn: true });
      if (mob !== this.state.cmMob) this.setState({ cmMob: mob });
      if (key !== this._ck && sts.length) { this._ck = key; const w = rm.clientWidth, hh = rm.clientHeight, pts = sts.map(s => ({ x: mob ? 22 : w / 2, y: s.offsetTop + s.offsetHeight / 2 }));
        let d = 'M' + pts[0].x + ' 0 L' + pts[0].x + ' ' + pts[0].y; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], q = pts[i], m = (a.y + q.y) / 2, off = mob ? 0 : (i % 2 ? -1 : 1) * w * .28; d += ' C ' + (a.x + off) + ' ' + m + ', ' + (q.x - off) + ' ' + m + ', ' + q.x + ' ' + q.y; }
        d += ' L' + pts[pts.length - 1].x + ' ' + hh; bg.setAttribute('d', d); fg.setAttribute('d', d); this._cL = fg.getTotalLength(); fg.style.strokeDasharray = this._cL; }
      if (this._cL) { const L = this._cL, r = rm.getBoundingClientRect(), y = vh * .55 - r.top, p = this.RM ? 1 : c(y / r.height); fg.style.strokeDashoffset = L * (1 - p);
        const pa = fg.getPointAtLength(L * p), pb = fg.getPointAtLength(Math.min(L, L * p + 2)); pl.style.transform = 'translate(' + pa.x + 'px,' + pa.y + 'px) rotate(' + (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180 / Math.PI + 90) + 'deg)';
        let n = 0; sts.forEach(s => { if (this.RM || y > s.offsetTop + s.offsetHeight / 2 - 20) n++; }); if (n !== this.state.cmLit) this.setState({ cmLit: n }); } }
  }
  scrollToHash() {
    // Pinned sections resize after mount; re-align a #hash target once layout settles.
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || id === 'login' || id === 'signup') return;
    this._hashT = setTimeout(() => {
      const t = document.getElementById(id); if (!t) return;
      const y = id === 'home' ? 0 : t.getBoundingClientRect().top + scrollY - 96;
      if (this.lenis) this.lenis.scrollTo(y, { immediate: true }); else scrollTo({ top: y });
    }, 450);
  }
  render() {
    const v = this.renderVals();
    return this.props.children(v);
  }
  renderVals() {
    const s = this.state;
    const sc = [['.03,.12', 'Bay 04', 'Drawn to scale', 'Air Navigation · Charts, scale and plotting'], ['.13,.29', 'Frames', 'Frame by frame', 'Technical General · Airframe and structures'], ['.31,.48', 'Skin & engines', 'Skin, spars and power', 'Technical General · Engines and systems'], ['.5,.6', 'Finish', 'Painted, powered, lit', 'Air Regulation · Aircraft lights and markings'], ['.61,.665', 'Walk-around', 'Nose to tail', 'Technical Specific · Your aircraft type'], ['.675,.77', 'Doors open', 'Daylight on the apron', 'Aviation Meteorology · Visibility and cloud'], ['.79,.89', 'Runway 09', 'Cleared for take-off', 'Radio Telephony (RTR) · Clearance and readback']];
    const tk = [['0,.13', 'Blueprint'], ['.13,.3', 'Frames'], ['.3,.49', 'Skin'], ['.49,.6', 'Finish'], ['.6,.67', 'Walk-around'], ['.67,.78', 'Roll-out'], ['.78,.9', 'Take-off'], ['.9,1.01', 'Climb']];
    const F = [['Structured study', 'Subject → Chapter → Lesson, mapped to the DGCA syllabus and standard books.'], ['Subjects', 'Six core DGCA subjects, each with a free chapter so you can start before you sign up.'], ['MCQ', 'Practice questions with explanations, repeat attempts and correct / wrong tracking.'], ['Mock exam', 'Timed, server-controlled, autosaved and auto-evaluated mock exams.'], ['Analytics', 'Accuracy, chapter breakdowns, mock trends and next-practice insights.'], ['Cockpit utilities', 'A built-in flight computer plus convenient CX-3 rental for your attempt.']];
    const W = [['01', 'DGCA', 'Medicals', 'Class 2 and Class 1 medical assessments with a DGCA-approved examiner.', ''], ['02', 'eGCA', 'Computer Number', 'Register on eGCA to receive the DGCA computer number you need to book ground exams.', 'Fly Stable · ground subjects start here'], ['03', 'CPL', 'CPL Flying', 'Clear your DGCA ground subjects and complete flight training hours for the Commercial Pilot Licence.', 'Fly Stable · subjects, MCQs, mock exams, CX-3'], ['04', 'TYPE', 'Type Rating', 'Train on a specific aircraft type, such as the A320 or B737, in full-flight simulators.', ''], ['05', 'AIRLINE', 'Airline Placement', 'Airline assessments, interviews and simulator checks for the first-officer seat.', '']];
    const fmt = n => String(n).padStart(2, '0');
    const G = [{ id: 'gear-cx3', ph: 'CX-3 flight computer, product photo', k: 'Rental · CX-3', t: 'CX-3 flight computer', d: 'Convenient CX-3 rental for your attempt, so you practise and sit the exam on the same unit.', specs: ['Per-attempt rental', 'Order from your dashboard', 'Track order status'] }, { id: 'gear-vfc', ph: 'Virtual flight computer on a laptop screen', k: 'Built in', t: 'Virtual flight computer', d: 'A built-in flight computer on navigation questions.', specs: ['Wind triangle', 'Time · speed · distance', 'Fuel'] }, { id: 'gear-sim', ph: 'A320 simulator cockpit', k: 'Further down the route', t: 'Simulators', d: 'Full-flight simulator sessions for the type rating stage.', specs: ['A320', 'Type rating prep'] }];
    const M = [['mentor-p1', 'Capt. Name Surname', 'A320 CAPTAIN', 'A320 CAPTAIN · AIRLINE ROUTE', 'Commands A320 line operations and conducts cadet interviews for airline intakes.', ['Airline interviews', 'Type rating prep', 'CRM'], 'Treat every ground subject as something you will use on the line, because you will.'], ['mentor-p2', 'F/O Name Surname', 'B737 FIRST OFFICER', 'B737 FIRST OFFICER · EXAM STRATEGY', 'Cleared all DGCA ground papers in one sitting before joining a cadet programme.', ['DGCA exam strategy', 'Study planning', 'Cadet programmes'], 'Plan the order of your papers before you plan your study hours.'], ['mentor-p3', 'Name Surname', 'FLIGHT INSTRUCTOR', 'FLIGHT INSTRUCTOR · TRAINING ROUTE', 'Instructs CPL students at a flying training organisation and briefs every solo cross-country.', ['CPL flying', 'Navigation in the air', 'Flying school choice'], 'Your nav paper and your first cross-country use the same maths.'], ['mentor-p4', 'Name Surname', 'EX-AIR TRAFFIC CONTROLLER', 'EX-AIR TRAFFIC CONTROLLER · RADIO & ATC', 'Worked approach and tower positions before moving into aviation training.', ['RTR (Aero)', 'Phraseology', 'Air Regulation'], 'Say less, say it in order, and read back everything that matters.']];
    const T = [['NAV', 'Air Navigation', 'Tutor Name', 'Draws every problem as a vector before touching the flight computer, then checks it on the CX-3.', [['Time, speed & distance', 'Part I'], ['Dead reckoning & wind triangle', 'Part I'], ['Altimeter & air data instruments', 'Part II'], ['VOR, ADF & ILS', 'Part III']], ['Weekly problem-solving class', 'CX-3 walkthroughs', 'Sample paper reviews']],
      ['MET', 'Aviation Meteorology', 'Tutor Name', 'Teaches weather as a sequence of cause and effect, then makes you decode real METARs and TAFs every session.', [['The atmosphere & ISA', '01'], ['Wind & global circulation', '03'], ['Thunderstorms & icing', '05'], ['METAR, TAF & reporting', '06']], ['Daily METAR drill', 'Chart reading', 'Hazard case studies']],
      ['REG', 'Air Regulation', 'Tutor Name', 'Turns conventions, annexes and rules of the air into timelines and stories, so dates and numbers stick.', [['International organisations & conventions', '02'], ['Rules of the air', '04'], ['Air traffic services', '05'], ['Human performance & CRM', '23']], ['Memory maps for annexes', 'Rule-by-rule MCQ review', 'Circular updates']],
      ['TG', 'Technical General', 'Tutor Name', 'Starts from how each system works on a real aircraft, then narrows it to what the DGCA paper asks.', [['Airframe & structures', '01'], ['Piston engine fundamentals', '02'], ['Gas turbine & jet propulsion', '03'], ['Electrical systems', '05']], ['System diagrams', 'Concept-first MCQs', 'Revision sprints']],
      ['TS', 'Technical Specific', 'Tutor Name', 'Works through your training aircraft type system by system, using its own limitations and numbers.', [['Aircraft general', '01'], ['Powerplant', '02'], ['Fuel & electrical systems', '03'], ['Performance & limitations', '05']], ['Type-specific notes', 'Limitations drills', 'Emergency procedure review']],
      ['RTR', 'Radio Telephony (RTR)', 'Tutor Name', 'Runs mock oral boards with standard phraseology and immediate feedback on every transmission.', [['Standard phraseology', ''], ['Readbacks & clearances', ''], ['Emergency calls', ''], ['Oral board practice', '']], ['Oral prep', 'Mock boards', 'Phraseology drills']]];
    const tt = T[s.tut];
    const NW = [['30', 'SEP', 'Exam announcement', 'DGCA Pariksha portal window opens for October session', 'OFFICIAL SOURCE'], ['26', 'SEP', 'Syllabus notice', 'Updated Air Regulation reference circular now available', 'DGCA NOTICE'], ['18', 'SEP', 'Platform update', 'Fixed-paper mock format added to Captain Plan', 'FLY STABLE']].map(([d, m, tag, title, src], i) => ({ d, m, tag, title, src, mt: m.charAt(0) + m.slice(1).toLowerCase(), st: ({ 'OFFICIAL SOURCE': 'Official source', 'DGCA NOTICE': 'DGCA notice', 'FLY STABLE': 'Fly Stable' })[src] || src, dl: String(.08 + i * .08) }));
    const PR = { sub: 249, full: 799, ment: 1499, cx: 1200 }, inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
    const ES = [['nav', 'Air Navigation'], ['met', 'Meteorology'], ['reg', 'Air Regulation'], ['tg', 'Technical General'], ['ts', 'Technical Specific']];
    const nSub = ES.filter(([k]) => s.subs[k]).length, monthly = nSub >= 5 ? PR.full : Math.min(PR.full, nSub * PR.sub), tot = monthly * s.mo + s.ms * PR.ment + (s.cx ? PR.cx : 0);
    const now = s.now || SSR_DATE, days = []; for (let i = 1; days.length < 6; i++) { const d = new Date(now); d.setDate(now.getDate() + i); if (d.getDay() === 0) continue; days.push(d); }
    const SL = ['10:00', '12:30', '16:00', '18:30'];
    const faqs = [['Can I try Fly Stable without signing up?', 'Yes. A free chapter in every core subject is available before signup.'], ['What happens when my plan expires?', 'Your progress and past results stay saved. Renew your plan to get back into paid content.'], ['Are mocks evaluated automatically?', 'Yes. Mocks are timed and auto-evaluated, with a result and a full answer review.'], ['How does CX-3 rental work?', 'Request a unit, upload your details, get approved, pay, and track it until it is returned.'], ['Can I get a refund?', 'Refund eligibility depends on your plan and usage. Contact support with your order details and we will review your request.']]
      .map(([qq, a], i) => { const open = s.faq === i; return { q: qq, a, open, rot: open ? '45deg' : '0deg', bg: open ? '#F59E0B' : 'transparent', bd: open ? '#F59E0B' : 'rgba(29,41,53,.3)', toggle: () => this.setState({ faq: open ? -1 : i }) }; });
    const PS = [['nav', 'NAV', 'Air Navigation', 43], ['met', 'MET', 'Aviation Meteorology', 6], ['reg', 'REG', 'Air Regulation', 27], ['tg', 'TG', 'Technical General', 6], ['ts', 'TS', 'Technical Specific', 6]], PM = [3, 4, 6, 9, 12];
    const tday = s.now || SSR_DATE, tgt = new Date(tday.getFullYear(), tday.getMonth() + PM[s.pMo], 1), pWk = Math.max(2, Math.round((tgt - tday) / 6048e5));
    const pSel = PS.filter(x => s.pSubs[x[0]]), pRev = pWk >= 12 ? 2 : 1, pStudy = Math.max(pSel.length, pWk - pRev);
    const pW = pSel.map(x => Math.max(x[3], 10)), pWS = pW.reduce((a, b) => a + b, 0) || 1, pAl = pSel.map((x, i) => Math.max(1, Math.round(pW[i] / pWS * pStudy)));
    let pD = pStudy - pAl.reduce((a, b) => a + b, 0); while (pD !== 0 && pAl.length) { const k = pAl.indexOf(Math.max(...pAl)); if (pD > 0) { pAl[k]++; pD--; } else { if (pAl[k] <= 1) break; pAl[k]--; pD++; } }
    const pTot = pAl.reduce((a, b) => a + b, 0) + pRev, fD = d => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), mY = d => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    let pc = 0; const pSegs = pSel.map((x, i) => { const a = pc + 1; pc += pAl[i]; return { code: x[1], name: x[2], range: a === pc ? 'Week ' + a : 'Weeks ' + a + '–' + pc, end: fD(new Date(tday.getTime() + pc * 6048e5)), hrs: '≈ ' + pAl[i] * s.pHrs + ' h', flex: pAl[i] + ' 1 0', bg: i % 2 ? '#607D91' : '#142B3B', dl: (i * .8).toFixed(1) + 's' }; });
    const c = s.cnt;
    return {
      wide: s.wide, narrow: !s.wide, menuOpen: s.menu,
      toggleMenu: () => this.setState(st => ({ menu: !st.menu })), closeMenu: () => this.setState({ menu: false }),
      menuLinks: [['Home', '#home'], ['Features', '#features'], ['Mentors/Tutors', '#mentors'], ['Rental', '#rental'], ['News', '#news'], ['About us', '#about'], ['Login', 'Fly%20Stable%20Log%20In.dc.html'], ['Sign up', 'login.html?tab=signup']].map(([label, href]) => ({ label, href })),
      scenes: sc.map(([r, k, t, sub], i) => ({ r, k, t, s: sub, n: '0' + (i + 1) })),
      ticks: tk.map(([r, l]) => ({ r, l })),
      subjects: [['NAV', 'Air Navigation', 'General navigation, instruments, radio navigation and sample papers.', '43 chapters'], ['MET', 'Aviation Meteorology', 'Atmosphere, weather systems, METAR/TAF decoding and hazards.', '6 chapters'], ['REG', 'Air Regulation', 'Air regulations, operational procedures, communications and human factors.', '27 chapters'], ['TG', 'Technical General', 'Airframe, piston and turbine engines, hydraulics and electrical systems.', '6 chapters'], ['TS', 'Technical Specific', 'Systems, performance and limitations for your aircraft type.', '6 chapters'], ['RTR', 'Radio Telephony (RTR)', 'Radio Telephony Restricted (Aero) oral exam preparation.', 'Oral prep']].map(([code, name, d, ch], i) => ({ code, name, d, ch, no: '0' + (i + 1), chip: code === 'RTR' ? 'Oral prep' : 'Free chapter', chipBg: code === 'RTR' ? '#E3E6E8' : '#FCE3B4' })),
      feats: F.map(([t, d], i) => ({ t, d, n: '0' + (i + 1), op: i === s.feat ? 1 : 0, pe: i === s.feat ? 'auto' : 'none', hid: i === s.feat ? 'false' : 'true', tf: i === s.feat ? 'none' : (i < s.feat ? 'translateX(-48px)' : 'translateX(48px)') })),
      featRail: F.map((x, i) => ({ n: '0' + (i + 1), t: x[0], sel: i === s.feat ? 'true' : 'false', c: i === s.feat ? '#F59E0B' : (i < s.feat ? 'rgba(245,158,11,.45)' : 'rgba(20,43,59,.14)'), fg: i === s.feat ? '#142B3B' : '#607D91', go: () => this.featGo(i) })),
      fOp: s.fIn ? 1 : 0, fTf: s.fIn ? 'none' : 'translateX(24px)', fTr: s.fIn ? 'opacity .55s,transform .8s cubic-bezier(.16,1,.3,1)' : 'none',
      featNo: '0' + (s.feat + 1) + ' / 06', featTitle: F[s.feat][0], featDesc: F[s.feat][1], featDir: s.feat % 2 ? 'row-reverse' : 'row', featIdx: String(s.feat),
      f0: s.feat === 0, f1: s.feat === 1, f2: s.feat === 2, f3: s.feat === 3, f4: s.feat === 4, f5: s.feat === 5,
      bezel: F.map((_, i) => ({ c: i === s.feat ? '#F59E0B' : 'rgba(169,201,225,.22)' })),
      timerStr: fmt(s.secs / 3600 | 0) + ':' + fmt(s.secs % 3600 / 60 | 0) + ':' + fmt(s.secs % 60), timerPct: (s.secs / 10799 * 100).toFixed(2) + '%',
      way: W.map(([n, k, t, d, fs], i) => { const Lf = i % 2 === 0, on = i === s.rm, done = i <= s.rm; return { n, k, t, d, fs, jc: s.mid ? (Lf ? 'flex-start' : 'flex-end') : 'stretch', nl: s.mid ? (Lf ? 'calc(100% + 32px)' : '-48px') : '-37px', bg: done ? '#FFFFFF' : 'rgba(255,255,255,0)', bd: done ? 'rgba(245,158,11,.6)' : '#CBD5E1', bs: done ? 'solid' : 'dashed', sh: on ? '0 0 0 6px rgba(245,158,11,.08),0 30px 60px -30px rgba(245,158,11,.45)' : done ? '0 24px 50px -36px rgba(20,43,59,.3)' : 'none', op: done ? 1 : .42, tf: done ? 'none' : 'translateY(14px)', dot: done ? '#F59E0B' : '#FFFFFF', nbd: done ? '#F59E0B' : '#CBD5E1', nsh: on ? '0 0 0 7px rgba(245,158,11,.2)' : 'none' }; }), zzW: s.mid ? 'calc(50% - 40px)' : '100%', zzMax: s.mid ? '820px' : 'none', zzPad: s.mid ? '0' : '0 0 0 46px',
      rmNo: W[s.rm][0], rmT: W[s.rm][2], rmX: s.rm < 4 ? W[s.rm + 1][2] : 'First-officer seat', rmFl: 'FL' + String((s.rm + 1) * 50).padStart(3, '0'),
      rmTape: W.map((_, i) => ({ c: i <= s.rm ? '#F59E0B' : 'rgba(29,41,53,.14)' })),
      gearTabs: G.map((x, i) => { const on = i === s.g; return { n: '0' + (i + 1), t: x.t, k: x.k, sel: on ? 'true' : 'false', bg: on ? '#142B3B' : 'rgba(255,255,255,.65)', fg: on ? '#F8FAFC' : '#1D2935', kc: on ? '#F59E0B' : '#607D91', bd: on ? '#142B3B' : '#E2E8F0', pick: () => { if (i === this.state.g) return; this.setState({ g: i, gIn: false }); clearTimeout(this.gt); this.gt = setTimeout(() => this.setState({ gIn: true }), 60); } }; }),
      gearSlots: G.map((x, i) => { const on = i === s.g; return { id: x.id, ph: x.ph, op: on ? 1 : 0, pe: on ? 'auto' : 'none', tf: on ? 'none' : (i < s.g ? 'translateX(-7%) scale(.93)' : 'translateX(7%) scale(.93)') }; }),
      gearCur: { n: '0' + (s.g + 1), k: G[s.g].k, t: G[s.g].t, d: G[s.g].d }, gOp: s.gIn ? 1 : 0, gTf: s.gIn ? 'none' : 'translateY(12px)',
      gearSpecs: G[s.g].specs.map((t, i) => ({ t, n: '0' + (i + 1), op: s.gIn ? 1 : 0, tf: s.gIn ? 'none' : 'translateY(14px)', dl: (s.gIn ? .14 + i * .09 : 0).toFixed(2) + 's' })),
      isCx: s.g === 0, gearSteps: ['Request', 'Upload details', 'Approval', 'Payment', 'Track & return'].map((t, i) => ({ t, n: '0' + (i + 1) })),
      par: e => { if (this.RM || matchMedia('(hover: none)').matches) return; const el = e.currentTarget, r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; el.querySelectorAll('[data-par]').forEach(n => { const d = +n.dataset.par; n.style.transform = 'translate3d(' + (x * d).toFixed(1) + 'px,' + (y * d).toFixed(1) + 'px,0)'; }); },
      parOut: e => e.currentTarget.querySelectorAll('[data-par]').forEach(n => { n.style.transform = ''; }),
      crewDir: s.wide ? 'row' : 'column', crewH: s.wide ? 'min(78vh,640px)' : 'auto',
      crew: M.map(([img, name, role, k, bg, ex, qq], i) => { const on = s.wide ? i === s.crew : true; return { img, name, role, k, bg, ex, q: qq, n: '0' + (i + 1), mono: ['CPT', 'F/O', 'FI', 'ATC'][i], bars: [1, 2, 3, 4].slice(0, [4, 3, 2, 0][i]), hasBars: i < 3, noBars: i >= 3, on, closed: !on, exp: on ? 'true' : 'false', flex: s.wide ? (on ? '3.4 1 0' : '1 1 0') : 'none', minH: s.wide ? '0' : 'auto', phPos: s.wide ? 'absolute' : 'relative', ctPos: s.wide ? 'absolute' : 'relative', dl: String(.08 * i), bar: on && s.wide ? 1 : 0, bd: on ? 'rgba(20,43,59,.14)' : 'rgba(20,43,59,.08)', sh: on ? 'inset 0 1px 0 #fff,0 44px 80px -50px rgba(20,43,59,.5)' : 'inset 0 1px 0 #fff,0 24px 50px -40px rgba(20,43,59,.35)', phH: s.wide ? (on ? '44%' : '100%') : 'clamp(240px,62vw,360px)', phR: on ? '30px 30px 22px 22px' : '30px', shade: on ? '0' : '.5', open: () => { if (this.state.crew !== i) this.setState({ crew: i }); } }; }),
      tutorTabs: T.map((t, i) => { const on = i === s.tut; return { n: '0' + (i + 1), code: t[0], name: t[1], sel: on ? 'true' : 'false', fg: on ? '#142B3B' : '#64717D', ab: on ? '#B45309' : '#8A96A1', sx: on ? 1 : 0, pick: () => { if (i === this.state.tut) return; this.setState({ tut: i, tIn: false }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ tIn: true }), 50); } }; }),
      tutorSlots: T.map((t, i) => ({ id: 'tutor-' + t[0].toLowerCase(), ph: t[1] + ' tutor portrait', op: i === s.tut ? 1 : 0, pe: i === s.tut ? 'auto' : 'none', tf: i === s.tut && s.tIn ? 'scale(1)' : 'scale(1.08)' })),
      tutor: { no: '0' + (s.tut + 1), code: tt[0], name: tt[1], tutor: tt[2], how: tt[3], topics: tt[4].map(([t, cc], i) => ({ t, c: cc, x: ['24%', '76%', '76%', '24%'][i], y: ['16%', '24%', '80%', '86%'][i] })), tags: tt[5] },
      tOp: s.tIn && !s.tSwap ? 1 : 0, tTf: s.tIn && !s.tSwap ? 'none' : s.tSwap ? 'translateY(8px)' : 'translateY(22px)', tSwap: s.tSwap ? 'true' : 'false',
      tutCardTf: this.RM ? 'none' : !s.tIn ? (s.wide ? 'translate3d(56px,0,-60px) rotateY(-9deg) scale(.965)' : 'translate3d(0,40px,-50px) rotateX(7deg) scale(.97)') : s.tHov ? (s.wide ? 'translate3d(-4px,-4px,0) rotateY(1.6deg)' : 'translate3d(0,-4px,0) rotateX(-1deg)') : 'none',
      tutCardTr: !s.tIn ? 'none' : 'transform 1.05s cubic-bezier(.16,1,.3,1),box-shadow .7s ease,border-color .5s',
      tutOrig: s.wide ? '100% 50%' : '50% 100%', tutPo: s.wide ? '100% 50%' : '50% 100%',
      tutSh: s.tHov ? '0 70px 110px -64px rgba(20,43,59,.62)' : '0 50px 90px -70px rgba(20,43,59,.5)',
      tutClip: s.tIn ? 'inset(0% 0% 0% 0% round 36px)' : 'inset(0% 0% 100% 0% round 36px)', tutClipTr: s.tIn ? 'clip-path 1.1s cubic-bezier(.16,1,.3,1)' : 'none',
      g0: { op: s.g === 0 ? 1 : 0, tf: s.g === 0 ? 'none' : (s.g > 0 ? 'translateX(-7%) scale(.93)' : 'translateX(7%) scale(.93)') }, g1: { op: s.g === 1 ? 1 : 0, tf: s.g === 1 ? 'none' : (s.g > 1 ? 'translateX(-7%) scale(.93)' : 'translateX(7%) scale(.93)') }, g2: { op: s.g === 2 ? 1 : 0, tf: s.g === 2 ? 'none' : 'translateX(7%) scale(.93)' },
      tutArc: s.tIn ? ((s.tut + 1) / 6 * 1168.7).toFixed(1) + ' 1168.7' : '0 1168.7',
      gDash: s.gIn ? 0 : 1, gDashTr: s.gIn ? 'stroke-dashoffset 1.1s cubic-bezier(.16,1,.3,1) .3s' : 'none', gRot: s.gIn ? '0deg' : '-60deg', gRotTr: s.gIn ? 'transform 1.8s cubic-bezier(.16,1,.3,1) .2s' : 'none',
      tDash: s.tIn ? 0 : 1, tDashTr: s.tIn ? 'stroke-dashoffset 1.6s cubic-bezier(.16,1,.3,1) .2s' : 'none',
      tutorOthers: T.map((t, i) => { const on = i === s.tut, pick = () => { clearTimeout(this.th); if (i === this.state.tut || this._swapTo === i) return; this.swapTutor(i); }; return { i, code: t[0], name: t[1], tutor: t[2], pick, hov: e => { if (e.pointerType && e.pointerType !== 'mouse') return; if (performance.now() < (this._hovLock || 0)) return; clearTimeout(this.thv); if (!this.state.tHov) this.setState({ tHov: true }); clearTimeout(this.th); this.th = setTimeout(pick, 220); }, out: () => { clearTimeout(this.th); clearTimeout(this.thv); this.thv = setTimeout(() => this.setState({ tHov: false }), 160); }, cur: on ? 'true' : 'false', bd: on ? '#F59E0B' : '#E2E8F0', bg: on ? 'linear-gradient(90deg,rgba(245,158,11,.10),#FFFFFF 70%)' : '#FFFFFF', sh: on ? '0 24px 40px -30px rgba(20,43,59,.5)' : 'none', ar: on ? '#F59E0B' : '#E2E8F0' }; }),
      planSubs: PS.map(([k, code, l]) => { const on = !!s.pSubs[k]; return { l, code, on: on ? 'true' : 'false', bg: on ? '#142B3B' : '#FFFFFF', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#142B3B' : '#E2E8F0', tog: () => this.setState(st => ({ pSubs: { ...st.pSubs, [k]: st.pSubs[k] ? 0 : 1 } })) }; }),
      planMonths: PM.map((m, i) => { const on = i === s.pMo; return { l: mY(new Date(tday.getFullYear(), tday.getMonth() + m, 1)), on: on ? 'true' : 'false', bg: on ? '#142B3B' : '#FFFFFF', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#142B3B' : '#E2E8F0', pick: () => this.setState({ pMo: i }) }; }),
      pHrs: s.pHrs, onPHrs: e => this.setState({ pHrs: +e.target.value }), pHrsLabel: s.pHrs + ' h / week',
      planSegs: pSegs, planHas: pSel.length > 0, planNone: !pSel.length, planWeeks: pTot + ' weeks', planHours: '≈ ' + (pTot * s.pHrs) + ' study hours', planTarget: mY(tgt),
      planRev: pRev + (pRev > 1 ? ' weeks' : ' week'), planRevFlex: pRev + ' 1 0', planRevRange: pRev > 1 ? 'Weeks ' + (pc + 1) + '–' + pTot : 'Week ' + pTot, planToday: fD(tday),
      brandSweep: e => { if (this.RM || this._sw) return; const sw = e.currentTarget.querySelector('[data-brand-sweep]'); if (!sw) return; this._sw = 1; sw.style.transition = 'none'; sw.style.transform = 'translateX(-120%)'; void sw.offsetWidth; sw.style.transition = 'transform 1.4s cubic-bezier(.65,0,.35,1)'; sw.style.transform = 'translateX(320%)'; setTimeout(() => { this._sw = 0; }, 1500); },
      newsLead: (this._nl = NW[0]), newsRest: NW.slice(1),
      stats: [[5, '', 'Core DGCA subjects, plus RTR'], [88, '', 'Chapters across the syllabus'], [3, 'hr', 'Timed mock paper format'], [2, '', 'Free chapters in every subject']].map(([v, u, l]) => ({ v: Math.round(v * c), u, l })),
      eSubs: ES.map(([k, l]) => { const on = !!s.subs[k]; return { l, on: on ? 'true' : 'false', bg: on ? '#F59E0B' : 'transparent', fg: on ? '#1D2935' : '#E3E6E8', bd: on ? '#F59E0B' : 'rgba(201,206,210,.28)', tog: () => this.setState(st => ({ subs: { ...st.subs, [k]: st.subs[k] ? 0 : 1 } })) }; }),
      mo: s.mo, moLabel: s.mo + (s.mo > 1 ? ' months' : ' month'), onMo: e => this.setState({ mo: +e.target.value }),
      ms: s.ms, msMinus: () => this.setState(st => ({ ms: Math.max(0, st.ms - 1) })), msPlus: () => this.setState(st => ({ ms: Math.min(12, st.ms + 1) })),
      cxOn: s.cx ? 'true' : 'false', cxBg: s.cx ? '#F59E0B' : 'rgba(201,206,210,.3)', cxL: s.cx ? '25px' : '3px', cxTog: () => this.setState(st => ({ cx: !st.cx })),
      total: inr(tot), breakdown: (nSub ? nSub + ' subject' + (nSub > 1 ? 's' : '') + ' · ' + inr(monthly) + '/mo' : 'No subjects') + ' · ' + s.ms + ' mentor' + (s.cx ? ' · CX-3' : ''),
      days: days.map((d, i) => { const on = i === s.day; return { w: d.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase(), n: d.getDate(), on: on ? 'true' : 'false', bg: on ? '#1D2935' : 'rgba(255,255,255,.55)', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#1D2935' : 'rgba(255,255,255,.9)', pick: () => this.setState({ day: i, booked: false }) }; }),
      slots: SL.map((t, i) => { const on = i === s.slot; return { t, on: on ? 'true' : 'false', bg: on ? '#1D2935' : 'rgba(255,255,255,.55)', fg: on ? '#F8FAFC' : '#1D2935', bd: on ? '#1D2935' : 'rgba(255,255,255,.9)', pick: () => this.setState({ slot: i, booked: false }) }; }),
      cantBook: s.day < 0 || s.slot < 0, bookOp: s.day < 0 || s.slot < 0 ? .4 : 1,
      book: () => this.setState({ booked: true }),
      bookMsg: s.booked ? 'Requested for ' + days[s.day].toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }) + ' at ' + SL[s.slot] + ' IST. We will confirm by email.' : (s.day < 0 || s.slot < 0 ? 'Choose a day and a time.' : 'Ready to book.'),
      faqs, clock: s.clock,
      copyLabel: s.copied ? 'Copied' : 'Copy',
      copyEmail: () => { try { navigator.clipboard.writeText('ops@flystable.com'); } catch (e) {} this.setState({ copied: true }); setTimeout(() => this.setState({ copied: false }), 1800); },
      ...this.extra(s, T, days, SL)
    };
  }
}
