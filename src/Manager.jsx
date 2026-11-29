import { useState } from "react";
import { api, dayKey } from "./api";
import { PHASES, go, hhmm, shiftDay, dateLabel } from "./App";

export function Manager({ sections, itemsOf, days, mgrDay, setMgrDay, review, say, fail, loadDay, lock }) {
  const d = mgrDay;
  const data = days[d] || { checks: [], reviews: [] };
  const [open, setOpen] = useState({});
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const isToday = d === dayKey();

  const all = sections.flatMap((s) => itemsOf(s.id));
  const isDone = (id) => data.checks.some((c) => c.item_id === id);
  const done = all.filter((i) => isDone(i.id)).length;
  const pass = data.reviews.filter((r) => r.status === "pass").length;
  const failN = data.reviews.filter((r) => r.status === "fail").length;

  const summary = () => {
    const lines = [`*تيا المبرز — التشيك ليست*`, dateLabel(d), ""];
    for (const s of sections) {
      const its = itemsOf(s.id), dn = its.filter((i) => isDone(i.id)).length;
      const pct = its.length ? Math.round((dn / its.length) * 100) : 0;
      lines.push(`${pct === 100 ? "✅" : "⏳"} ${s.ar}: ${pct}% (${dn}/${its.length})`);
      const miss = its.filter((i) => !isDone(i.id));
      if (miss.length && miss.length <= 6) miss.forEach((i) => lines.push(`   ▫️ ${i.ar}`));
      else if (miss.length) lines.push(`   ▫️ ${miss.length} بند ناقص`);
      const bad = its.filter((i) => data.reviews.some((r) => r.item_id === i.id && r.status === "fail"));
      bad.forEach((i) => lines.push(`   ❌ ${i.ar}`));
    }
    lines.push("", `المجموع: ${done}/${all.length}`);
    return lines.join("\n");
  };
  const share = async () => {
    const text = summary();
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch { /* cancelled */ }
    try { await navigator.clipboard.writeText(text); say("انسخ الملخص ✓ الصقه بالواتساب"); } catch { window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank"); }
  };
  const reset = async () => { setConfirmReset(false); try { await api.resetDay(d); await loadDay(d); say("تم تصفير اليوم"); } catch (e) { fail(e); } };

  return (
    <>
      <div className="top">
        <div className="top-row">
          <button className="back" onClick={() => go("#/")}>→ رجوع</button>
          <div className="grow"><h1>📊 شاشة المدير</h1><div className="sub">Manager · {dateLabel(d)}</div></div>
          <button className="back" onClick={lock}>🔒 قفل</button>
        </div>
        <div className="pbar"><i className={done === all.length && all.length ? "full" : ""} style={{ width: (all.length ? (done / all.length) * 100 : 0) + "%" }} /></div>
      </div>
      <div className="wrap">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <button className="btn ghost sm" onClick={() => setMgrDay(shiftDay(d, -1))}>→ اليوم اللي قبل</button>
          <b style={{ fontSize: 14 }}>{isToday ? "اليوم · Today" : dateLabel(d)}</b>
          <button className="btn ghost sm" disabled={isToday} onClick={() => setMgrDay(shiftDay(d, 1))}>اللي بعده ←</button>
        </div>
        <div className="kpis">
          <div className="kpi" style={{ background: "#f5ece0", borderColor: "#d97706", color: "#b45309" }}><b>{done}/{all.length}</b><span>تم · Done</span></div>
          <div className="kpi" style={{ background: "var(--ok-bg)", borderColor: "var(--ok)", color: "var(--ok)" }}><b>{pass}</b><span>✅ Pass</span></div>
          <div className="kpi" style={{ background: "var(--bad-bg)", borderColor: "var(--bad)", color: "var(--bad)" }}><b>{failN}</b><span>❌ Fail</span></div>
        </div>
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn pri" style={{ flex: 1 }} onClick={share}>📤 ملخص للواتساب · WhatsApp summary</button>
          <button className={"chip" + (onlyMissing ? " on" : "")} onClick={() => setOnlyMissing(!onlyMissing)}>الناقص بس</button>
        </div>

        {sections.map((s) => {
          const its = itemsOf(s.id), dn = its.filter((i) => isDone(i.id)).length;
          const pct = its.length ? Math.round((dn / its.length) * 100) : 0;
          const who = [...new Set(data.checks.filter((c) => c.section_id === s.id).map((c) => c.staff))].join("، ");
          const isOpen = open[s.id];
          return (
            <div key={s.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
              <button className="sec" style={{ border: 0, borderRadius: 0 }} onClick={() => setOpen({ ...open, [s.id]: !isOpen })}>
                <span className="emo" style={{ background: s.color + "18" }}>{s.emoji}</span>
                <span className="t"><b>{s.ar}</b><span>{who ? "👤 " + who : "ما بدأ أحد · not started"}</span>
                  <span className="mini"><i style={{ width: pct + "%", background: pct === 100 ? "var(--ok)" : s.color }} /></span></span>
                <span className="pct" style={{ background: pct === 100 ? "var(--ok)" : "#f5ece0", color: pct === 100 ? "#fff" : "#b45309" }}>{pct}%</span>
              </button>
              {isOpen && PHASES.map((p) => {
                const list = itemsOf(s.id, p.id).filter((i) => !onlyMissing || !isDone(i.id));
                if (!list.length) return null;
                return (
                  <div key={p.id}>
                    <div className={"phase-h " + p.id}><span>{p.ar} · {p.en}</span><span>{itemsOf(s.id, p.id).filter((i) => isDone(i.id)).length}/{itemsOf(s.id, p.id).length}</span></div>
                    {list.map((it) => {
                      const c = data.checks.find((x) => x.item_id === it.id), r = data.reviews.find((x) => x.item_id === it.id);
                      return (
                        <div key={it.id} className="eitem" style={{ background: r?.status === "pass" ? "#f0fdf4" : r?.status === "fail" ? "#fef2f2" : "#fff" }}>
                          <span className="box" style={{ width: 20, height: 20, minWidth: 20, fontSize: 12, background: c ? "var(--ok)" : "#fff", borderColor: c ? "var(--ok)" : "#d6c3b3" }}>{c ? "✓" : ""}</span>
                          <div className="txt">
                            <div className="ar" style={{ fontSize: 13 }}>{it.ar}</div>
                            <div className="en">{it.en}</div>
                            {c ? <div className="meta">✓ {c.staff} · {hhmm(c.checked_at)}</div> : <div className="meta" style={{ color: "var(--warn)" }}>⏳ ما انعمل</div>}
                          </div>
                          <div className="ops">
                            <button className="ico" style={r?.status === "pass" ? { background: "var(--ok)", color: "#fff" } : {}} onClick={() => review(d, it.id, r?.status === "pass" ? null : "pass")} aria-label="Pass">✅</button>
                            <button className="ico" style={r?.status === "fail" ? { background: "var(--bad)", color: "#fff" } : {}} onClick={() => review(d, it.id, r?.status === "fail" ? null : "fail")} aria-label="Fail">❌</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          );
        })}

        <div className="card">
          {confirmReset ? (
            <>
              <p className="note" style={{ marginBottom: 10 }}>أكيد تبي تمسح كل العلامات وتقييمات المدير لهذا اليوم؟</p>
              <div className="row"><button className="btn bad" onClick={reset}>إيه، صفّر</button><button className="btn ghost" onClick={() => setConfirmReset(false)}>لا</button></div>
            </>
          ) : <button className="btn ghost" onClick={() => setConfirmReset(true)}>🔄 تصفير هذا اليوم · Reset this day</button>}
          <p className="note" style={{ marginTop: 10 }}>اليوم الجديد يبدأ لحاله الساعة ٦ الصبح، والأيام اللي فاتت تبقى محفوظة تقدر ترجع لها.</p>
        </div>
        <div className="row" style={{ justifyContent: "center" }}><button className="btn ghost" onClick={() => go("#/edit")}>✏️ تعديل التشيك ليست</button></div>
      </div>
    </>
  );
}
