import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, dayKey, shiftDay, DEMO, isSetupError, sha256 } from "./api";
import { Manager } from "./Manager";
import { Editor } from "./Editor";

export const PHASES = [
  { id: "open", ar: "الافتتاح", en: "Opening", bn: "শুরুতে" },
  { id: "during", ar: "أثناء الدوام", en: "During shift", bn: "শিফট চলাকালে" },
  { id: "close", ar: "التقفيل", en: "Closing", bn: "শেষে" },
];

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const useHash = () => {
  const [h, setH] = useState(location.hash || "#/");
  useEffect(() => { const f = () => setH(location.hash || "#/"); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return h;
};
export const go = (h) => { location.hash = h; };
export const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");

export function Sheet({ onClose, children }) {
  return (
    <div className="sheet-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

export default function App() {
  const hash = useHash();
  const [cfg, setCfg] = useState(null);
  const [today, setToday] = useState(dayKey());
  const [mgrDay, setMgrDay] = useState(dayKey());
  const [days, setDays] = useState({});
  const [status, setStatus] = useState("loading");
  const [toast, setToast] = useState("");
  const [name, setNameState] = useState(store.get("teaya-staff") || "");
  const [askName, setAskName] = useState(null);
  const [unlockTick, setUnlockTick] = useState(0);
  const toastT = useRef();
  useEffect(() => { const f = () => setAskName(true); addEventListener("teaya-ask-name", f); return () => removeEventListener("teaya-ask-name", f); }, []);

  const say = useCallback((m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2600); }, []);
  const fail = useCallback((e) => { setStatus(isSetupError(e) ? "setup" : "error"); say("ما انحفظ — تأكد من الإنترنت · Not saved"); }, [say]);

  const loadCfg = useCallback(async () => {
    try { setCfg(await api.loadConfig()); setStatus("ok"); } catch (e) { setStatus(isSetupError(e) ? "setup" : "error"); }
  }, []);
  const loadDay = useCallback(async (d) => {
    try { const r = await api.loadDay(d); setDays((p) => ({ ...p, [d]: r })); } catch (e) { setStatus(isSetupError(e) ? "setup" : "error"); }
  }, []);

  useEffect(() => { loadCfg(); }, [loadCfg]);
  useEffect(() => { loadDay(today); }, [today, loadDay]);
  useEffect(() => { if (mgrDay !== today) loadDay(mgrDay); }, [mgrDay, today, loadDay]);
  const watched = useRef([today, mgrDay]); watched.current = [today, mgrDay];
  useEffect(() => {
    let t1, t2;
    const unsub = api.subscribe(
      () => { clearTimeout(t1); t1 = setTimeout(loadCfg, 300); },
      () => { clearTimeout(t2); t2 = setTimeout(() => [...new Set(watched.current)].forEach(loadDay), 250); },
    );
    const iv = setInterval(() => {
      const k = dayKey();
      setToday((p) => (p === k ? p : k));
      [...new Set(watched.current)].forEach(loadDay);
    }, 20000);
    return () => { unsub(); clearInterval(iv); clearTimeout(t1); clearTimeout(t2); };
  }, [loadCfg, loadDay]);

  const setName = (n) => { setNameState(n); store.set("teaya-staff", n); };
  const unlocked = useMemo(() => {
    const u = store.get("teaya-unlock");
    return !!(cfg?.settings?.pin_hash && u && u.h === cfg.settings.pin_hash && u.exp > Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, unlockTick, hash]);
  const unlock = (h) => { store.set("teaya-unlock", { h, exp: Date.now() + 12 * 3600e3 }); setUnlockTick((x) => x + 1); };
  const lock = () => { store.set("teaya-unlock", null); setUnlockTick((x) => x + 1); go("#/"); };

  const sections = (cfg?.sections || []).filter((s) => s.active);
  const activeItems = (cfg?.items || []).filter((i) => i.active);
  const itemsOf = (sid, phase) => activeItems.filter((i) => i.section_id === sid && (!phase || i.phase === phase)).sort((a, b) => a.sort - b.sort || a.id - b.id);

  const mutateDay = (d, fn) => setDays((p) => ({ ...p, [d]: fn(p[d] || { checks: [], reviews: [] }) }));
  const toggle = async (item) => {
    if (!name) { setAskName(item); return; }
    const d = today, cur = days[d]?.checks.find((c) => c.item_id === item.id);
    if (cur) {
      mutateDay(d, (x) => ({ ...x, checks: x.checks.filter((c) => c.item_id !== item.id) }));
      try { await api.uncheck(d, item.id); } catch (e) { fail(e); loadDay(d); }
    } else {
      mutateDay(d, (x) => ({ ...x, checks: [...x.checks, { day: d, item_id: item.id, section_id: item.section_id, staff: name, checked_at: new Date().toISOString() }] }));
      try { await api.check(d, item, name); } catch (e) { fail(e); loadDay(d); }
    }
  };
  const review = async (d, itemId, st) => {
    mutateDay(d, (x) => ({ ...x, reviews: x.reviews.filter((r) => r.item_id !== itemId).concat(st ? [{ day: d, item_id: itemId, status: st }] : []) }));
    try { await api.review(d, itemId, st); } catch (e) { fail(e); loadDay(d); }
  };

  const route = hash.replace(/^#\/?/, "").split("/");
  const page = route[0] || "home";
  const ctx = { cfg, sections, itemsOf, days, today, mgrDay, setMgrDay, name, setName, toggle, review, say, fail, loadCfg, loadDay, lock };

  let body;
  if (status === "setup") body = <SetupNeeded />;
  else if (!cfg) body = <Loading error={status === "error"} retry={loadCfg} />;
  else if (page === "s" && route[1]) body = <SectionPage {...ctx} sid={route[1]} />;
  else if (page === "manager" || page === "edit") {
    body = !cfg.settings.pin_hash ? <PinSetup onDone={async (h) => { try { await api.setSetting("pin_hash", h); unlock(h); await loadCfg(); } catch (e) { fail(e); } }} />
      : !unlocked ? <PinGate hash={cfg.settings.pin_hash} onOk={unlock} />
      : page === "manager" ? <Manager {...ctx} /> : <Editor {...ctx} />;
  } else body = <Home {...ctx} />;

  return (
    <div className="app" dir="rtl">
      {DEMO && <div className="banner" style={{ borderRadius: 0, margin: 0 }}>وضع التجربة — ما ينحفظ شي · Demo mode — nothing is saved</div>}
      {status === "error" && cfg && <div className="banner bad" style={{ borderRadius: 0, margin: 0 }}>🔴 ما فيه اتصال — التغييرات ممكن ما تنحفظ · Connection problem</div>}
      {body}
      {askName && <NamePicker staff={cfg?.settings?.staff || []} current={name} onClose={() => setAskName(null)} onPick={(n) => { setName(n); const it = askName; setAskName(null); if (it && it !== true) setTimeout(() => toggleWith(n, it), 0); }} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );

  async function toggleWith(n, item) {
    const d = today;
    mutateDay(d, (x) => ({ ...x, checks: [...x.checks.filter((c) => c.item_id !== item.id), { day: d, item_id: item.id, section_id: item.section_id, staff: n, checked_at: new Date().toISOString() }] }));
    try { await api.check(d, item, n); } catch (e) { fail(e); loadDay(d); }
  }
}

function Header({ title, sub, back, pct, done, total, right }) {
  return (
    <div className="top">
      <div className="top-row">
        {back && <button className="back" onClick={() => go(back)}>→ رجوع</button>}
        <div className="grow">
          <h1>{title}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {right}
        {pct != null && <div className="sync" style={{ textAlign: "center" }}><b style={{ fontSize: 16 }}>{pct}%</b><br />{done}/{total}</div>}
      </div>
      {pct != null && <div className="pbar"><i className={pct === 100 ? "full" : ""} style={{ width: pct + "%" }} /></div>}
    </div>
  );
}

const dateLabel = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("ar-SA-u-nu-latn", { weekday: "long", day: "numeric", month: "long" });
};

function Home({ sections, itemsOf, days, today, name }) {
  const checks = days[today]?.checks || [];
  return (
    <>
      <Header title="تيا — التشيك ليست اليومي" sub={`TEAYA Al Mubarraz · ${dateLabel(today)}`} />
      <div className="wrap">
        <div className="who">👤 <b>{name || "ما اخترت اسمك · No name yet"}</b><button className="link" onClick={() => window.dispatchEvent(new Event("teaya-ask-name"))}>{name ? "تغيير · Change" : "اختر · Choose"}</button></div>
        <div className="grid">
          {sections.map((s) => {
            const its = itemsOf(s.id), done = its.filter((i) => checks.some((c) => c.item_id === i.id)).length;
            const pct = its.length ? Math.round((done / its.length) * 100) : 0;
            return (
              <button key={s.id} className="sec" onClick={() => go("#/s/" + s.id)}>
                <span className="emo" style={{ background: s.color + "18", border: `2px solid ${s.color}35` }}>{s.emoji}</span>
                <span className="t"><b style={{ color: s.color }}>{s.ar}</b><span>{s.en}</span><span>{s.bn}</span>
                  <span className="mini"><i style={{ width: pct + "%", background: pct === 100 ? "var(--ok)" : s.color }} /></span></span>
                <span className="pct" style={{ background: pct === 100 ? "var(--ok)" : s.color + "18", color: pct === 100 ? "#fff" : s.color }}>{pct === 100 ? "✓" : `${done}/${its.length}`}</span>
              </button>
            );
          })}
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: "center" }}>
          <button className="btn ghost" onClick={() => go("#/manager")}>🔒 شاشة المدير · Manager</button>
          <button className="btn ghost" onClick={() => go("#/edit")}>🔒 تعديل التشيك ليست · Edit</button>
        </div>
      </div>
    </>
  );
}

function SectionPage({ sections, itemsOf, days, today, toggle, sid }) {
  const s = sections.find((x) => x.id === sid);
  const checks = days[today]?.checks || [];
  const reviews = days[today]?.reviews || [];
  const avail = PHASES.filter((p) => itemsOf(sid, p.id).length);
  const firstOpen = avail.find((p) => itemsOf(sid, p.id).some((i) => !checks.some((c) => c.item_id === i.id)));
  const [phase, setPhase] = useState(null);
  const ph = phase || firstOpen?.id || avail[0]?.id;
  if (!s) return <><Header title="القسم غير موجود" back="#/" /><div className="wrap note">This section is hidden or deleted.</div></>;
  const all = itemsOf(sid), done = all.filter((i) => checks.some((c) => c.item_id === i.id)).length;
  return (
    <>
      <Header title={`${s.emoji} ${s.ar}`} sub={`${s.en} · ${s.bn}`} back="#/" pct={all.length ? Math.round((done / all.length) * 100) : 0} done={done} total={all.length} />
      <div className="tabs">
        {avail.map((p) => {
          const its = itemsOf(sid, p.id), d = its.filter((i) => checks.some((c) => c.item_id === i.id)).length;
          return <button key={p.id} className={ph === p.id ? "on" : ""} onClick={() => setPhase(p.id)}>{p.ar} {d === its.length ? "✓" : `${d}/${its.length}`}<small>{p.en} · {p.bn}</small></button>;
        })}
      </div>
      <div className="wrap" style={{ padding: "10px 0" }}>
        <div className="list" style={{ borderRadius: 0, borderInline: 0 }}>
          {itemsOf(sid, ph).map((it, n) => {
            const c = checks.find((x) => x.item_id === it.id), r = reviews.find((x) => x.item_id === it.id);
            return (
              <button key={it.id} className={"item" + (c ? " on" : "")} onClick={() => toggle(it)}>
                <span className="box">{c ? "✓" : ""}</span>
                <span className="txt">
                  <span className="ar" style={{ display: "block" }}>{n + 1}. {it.ar}</span>
                  {it.en && <span className="en" style={{ display: "block" }}>{it.en}</span>}
                  {it.bn && <span className="bn" style={{ display: "block" }}>{it.bn}</span>}
                  {c && <span className="meta" style={{ display: "block" }}>✓ {c.staff} · {hhmm(c.checked_at)}</span>}
                  {r && <span className={"tag " + r.status}>{r.status === "pass" ? "✅ المدير: تمام" : "❌ المدير: يحتاج إعادة"}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

function NamePicker({ staff, current, onPick, onClose }) {
  return (
    <Sheet onClose={onClose}>
      <h2>مين أنت؟ · Who are you? · আপনি কে?</h2>
      <div className="chips">
        {staff.map((n) => <button key={n} className={"chip" + (n === current ? " on" : "")} style={{ fontSize: 16, padding: "10px 16px" }} onClick={() => onPick(n)}>{n}</button>)}
      </div>
      <p className="note" style={{ marginTop: 12 }}>اسمك ينحفظ على هذا الجهاز ويطلع جنب كل بند تعلّم عليه.</p>
    </Sheet>
  );
}

function PinGate({ hash, onOk }) {
  const [v, setV] = useState(""), [err, setErr] = useState(false);
  const submit = async (e) => { e.preventDefault(); if ((await sha256(v)) === hash) onOk(hash); else { setErr(true); setV(""); } };
  return (
    <>
      <Header title="🔒 الرقم السري" sub="Manager PIN" back="#/" />
      <form className="pin" onSubmit={submit}>
        <input className="in" type="password" inputMode="numeric" autoFocus value={v} onChange={(e) => { setV(e.target.value.replace(/\D/g, "")); setErr(false); }} aria-label="PIN" />
        {err && <div className="err">الرقم غلط · Wrong PIN</div>}
        <button className="btn pri" disabled={v.length < 4}>دخول · Enter</button>
      </form>
    </>
  );
}

function PinSetup({ onDone }) {
  const [a, setA] = useState(""), [b, setB] = useState("");
  const ok = a.length >= 4 && a === b;
  return (
    <>
      <Header title="🔐 اختر رقم سري للمدير" sub="Set the manager PIN (first time only)" back="#/" />
      <form className="pin" onSubmit={async (e) => { e.preventDefault(); if (ok) onDone(await sha256(a)); }}>
        <p className="note" style={{ textAlign: "center" }}>هذا الرقم يفتح شاشة المدير وشاشة التعديل. ٤ أرقام أو أكثر.</p>
        <input className="in" type="password" inputMode="numeric" placeholder="••••" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ""))} aria-label="PIN" />
        <input className="in" type="password" inputMode="numeric" placeholder="تأكيد" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ""))} aria-label="Confirm PIN" />
        {b && a !== b && <div className="err">الرقمين مو متطابقين</div>}
        <button className="btn pri" disabled={!ok}>احفظ الرقم · Save</button>
      </form>
    </>
  );
}

function Loading({ error, retry }) {
  return (
    <>
      <Header title="تيا — التشيك ليست" sub="TEAYA Checklists" />
      <div className="wrap" style={{ textAlign: "center", paddingTop: 40 }}>
        {error ? <><div className="banner bad">🔴 ما قدرنا نوصل للبيانات · Can't reach the data</div><button className="btn pri" onClick={retry}>حاول مرة ثانية · Retry</button></> : <p className="note">⏳ جاري التحميل…</p>}
      </div>
    </>
  );
}

function SetupNeeded() {
  return (
    <>
      <Header title="⚙️ خطوة أخيرة" sub="One-time database setup" />
      <div className="wrap">
        <div className="card">
          <h3>قاعدة البيانات ما تجهزت للحين</h3>
          <p className="note">افتح Supabase ← <b>SQL Editor</b> ← <b>New query</b>، والصق محتوى الملف <b>supabase/setup.sql</b> كامل، واضغط <b>Run</b>. بعدها حدّث هذي الصفحة.</p>
          <p className="note" style={{ direction: "ltr", textAlign: "left", marginTop: 8 }}>Supabase → SQL Editor → New query → paste supabase/setup.sql → Run, then reload.</p>
        </div>
      </div>
    </>
  );
}

export { shiftDay, dateLabel };
