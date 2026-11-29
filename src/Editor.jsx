import { useState } from "react";
import { api, sha256 } from "./api";
import { PHASES, Sheet, go } from "./App";

const EMOJIS = ["📋", "🧽", "👨‍🍳", "🫖", "💳", "🛋️", "🌴", "👑", "🌿", "🌅", "🚻", "🧹", "📦", "☕"];
const COLORS = ["#782616", "#b83000", "#c2410c", "#d97706", "#65a30d", "#0f766e", "#0e7490", "#7c3aed", "#4b5563"];

export function Editor({ cfg, say, fail, loadCfg, lock }) {
  const allSecs = [...cfg.sections].sort((a, b) => a.sort - b.sort);
  const [sid, setSid] = useState(allSecs.find((s) => s.active)?.id || allSecs[0]?.id);
  const [edit, setEdit] = useState(null);      // item being edited / added
  const [secEdit, setSecEdit] = useState(null); // section being edited / added
  const [panel, setPanel] = useState(null);     // "staff" | "pin"
  const sec = allSecs.find((s) => s.id === sid);
  const list = (phase) => cfg.items.filter((i) => i.section_id === sid && i.phase === phase).sort((a, b) => a.sort - b.sort || a.id - b.id);

  const run = async (fn, ok) => { try { await fn(); await loadCfg(); if (ok) say(ok); } catch (e) { fail(e); } };

  const move = (phase, idx, dir) => run(async () => {
    const l = list(phase), j = idx + dir;
    if (j < 0 || j >= l.length) return;
    [l[idx], l[j]] = [l[j], l[idx]];
    await Promise.all(l.map((it, n) => (it.sort !== n ? api.updateItem(it.id, { sort: n }) : null)));
  });
  const saveItem = (f) => run(async () => {
    const body = { ar: f.ar.trim(), en: f.en.trim(), bn: f.bn.trim(), phase: f.phase, active: f.active };
    if (f.id) {
      const old = cfg.items.find((i) => i.id === f.id);
      if (old.phase !== f.phase) body.sort = list(f.phase).length;
      await api.updateItem(f.id, body);
    } else await api.addItem({ ...body, section_id: sid, sort: list(f.phase).length });
    setEdit(null);
  }, f.id ? "تم الحفظ ✓" : "انضاف البند ✓");

  return (
    <>
      <div className="top">
        <div className="top-row">
          <button className="back" onClick={() => go("#/")}>→ رجوع</button>
          <div className="grow"><h1>✏️ تعديل التشيك ليست</h1><div className="sub">Edit checklists — changes show on every device right away</div></div>
          <button className="back" onClick={lock}>🔒 قفل</button>
        </div>
      </div>
      <div className="wrap">
        <div className="chips" style={{ marginBottom: 12 }}>
          {allSecs.map((s) => (
            <button key={s.id} className={"chip" + (s.id === sid ? " on" : "")} style={!s.active ? { opacity: 0.5 } : {}} onClick={() => setSid(s.id)}>{s.emoji} {s.ar}{!s.active && " (مخفي)"}</button>
          ))}
          <button className="chip" onClick={() => setSecEdit({ id: "", ar: "", en: "", bn: "", emoji: "📋", color: "#782616", active: true, isNew: true })}>+ قسم جديد</button>
        </div>

        {sec && (
          <div className="card row" style={{ justifyContent: "space-between" }}>
            <div><b style={{ fontSize: 16 }}>{sec.emoji} {sec.ar}</b><div className="note">{sec.en} · {cfg.items.filter((i) => i.section_id === sid && i.active).length} بند ظاهر</div></div>
            <button className="btn ghost sm" onClick={() => setSecEdit({ ...sec })}>⚙️ إعدادات القسم</button>
          </div>
        )}

        {sec && PHASES.map((p) => {
          const l = list(p.id);
          return (
            <div key={p.id} className="list" style={{ marginBottom: 14 }}>
              <div className={"phase-h " + p.id}><span>{p.ar} · {p.en}</span>
                <button className="btn sm" style={{ background: "rgba(255,255,255,.2)", color: "#fff" }} onClick={() => setEdit({ ar: "", en: "", bn: "", phase: p.id, active: true })}>+ إضافة بند</button></div>
              {!l.length && <div className="eitem note">ما فيه بنود · No items</div>}
              {l.map((it, idx) => (
                <div key={it.id} className={"eitem" + (it.active ? "" : " off")}>
                  <div className="ops">
                    <button className="ico" disabled={idx === 0} onClick={() => move(p.id, idx, -1)} aria-label="Move up">▲</button>
                    <button className="ico" disabled={idx === l.length - 1} onClick={() => move(p.id, idx, 1)} aria-label="Move down">▼</button>
                  </div>
                  <div className="txt" onClick={() => setEdit({ ...it })} style={{ cursor: "pointer" }}>
                    <div className="ar" style={{ fontSize: 13 }}>{idx + 1}. {it.ar}{!it.active && " — مخفي"}</div>
                    <div className="en">{it.en || <i style={{ color: "var(--warn)" }}>ما فيه إنقليزي</i>}</div>
                    <div className="bn">{it.bn || <i style={{ color: "var(--warn)" }}>ما فيه بنغالي</i>}</div>
                  </div>
                  <div className="ops">
                    <button className="ico" onClick={() => setEdit({ ...it })} aria-label="Edit">✏️</button>
                    <button className="ico" onClick={() => run(() => api.updateItem(it.id, { active: !it.active }), it.active ? "انخفى البند" : "رجع البند")} aria-label={it.active ? "Hide" : "Show"}>{it.active ? "🙈" : "👁"}</button>
                  </div>
                </div>
              ))}
            </div>
          );
        })}

        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn ghost" onClick={() => setPanel("staff")}>👥 أسماء الموظفين</button>
          <button className="btn ghost" onClick={() => setPanel("pin")}>🔑 تغيير الرقم السري</button>
          <button className="btn ghost" onClick={() => go("#/manager")}>📊 شاشة المدير</button>
        </div>
        <p className="note" style={{ marginTop: 12 }}>🙈 يخفي البند من الموظفين ويبقى في السجل — تقدر ترجعه أي وقت. الحذف النهائي من داخل ✏️.</p>
      </div>

      {edit && <ItemSheet f={edit} onClose={() => setEdit(null)} onSave={saveItem}
        onDelete={edit.id ? () => run(async () => { await api.deleteItem(edit.id); setEdit(null); }, "انحذف البند") : null} />}
      {secEdit && <SectionSheet f={secEdit} taken={allSecs.map((s) => s.id)} onClose={() => setSecEdit(null)}
        onSave={(f) => run(async () => {
          const id = f.isNew ? f.id : f.id;
          await api.upsertSection({ id, ar: f.ar.trim(), en: f.en.trim(), bn: f.bn.trim(), emoji: f.emoji, color: f.color, active: f.active, sort: f.isNew ? allSecs.length : f.sort });
          setSecEdit(null); setSid(id);
        }, "تم ✓")} />}
      {panel === "staff" && <StaffSheet staff={cfg.settings.staff || []} onClose={() => setPanel(null)} onSave={(l) => run(async () => { await api.setSetting("staff", l); setPanel(null); }, "انحفظت الأسماء ✓")} />}
      {panel === "pin" && <PinSheet onClose={() => setPanel(null)} onSave={(h) => run(async () => { await api.setSetting("pin_hash", h); setPanel(null); lock(); }, "تغيّر الرقم — ادخل بالرقم الجديد")} />}
    </>
  );
}

function ItemSheet({ f: init, onClose, onSave, onDelete }) {
  const [f, setF] = useState(init);
  const [del, setDel] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Sheet onClose={onClose}>
      <h2>{init.id ? "تعديل بند" : "بند جديد"}</h2>
      <div className="field"><label>متى؟ · When</label>
        <div className="chips">{PHASES.map((p) => <button key={p.id} className={"chip" + (f.phase === p.id ? " on" : "")} onClick={() => setF({ ...f, phase: p.id })}>{p.ar}</button>)}</div></div>
      <div className="field"><label>البند بالعربي *</label><textarea className="in" value={f.ar} onChange={set("ar")} autoFocus /></div>
      <div className="field"><label>English (اختياري)</label><textarea className="in ltr" value={f.en} onChange={set("en")} /></div>
      <div className="field"><label>বাংলা — Bengali (اختياري)</label><textarea className="in ltr" value={f.bn} onChange={set("bn")} /></div>
      <p className="note" style={{ marginBottom: 12 }}>لو ما تعرف الإنقليزي أو البنغالي خلّه فاضي — البند يطلع بالعربي، وأرسله لـ Claude يترجمه لك.</p>
      <div className="row">
        <button className="btn pri" disabled={!f.ar.trim()} onClick={() => onSave(f)}>احفظ · Save</button>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        {onDelete && (del
          ? <button className="btn bad" onClick={onDelete}>أكيد؟ احذف نهائياً</button>
          : <button className="btn ghost" style={{ color: "var(--bad)", marginInlineStart: "auto" }} onClick={() => setDel(true)}>🗑 حذف نهائي</button>)}
      </div>
      {del && <p className="note" style={{ marginTop: 8, color: "var(--bad)" }}>الحذف النهائي يمسح البند وكل علاماته من الأيام اللي فاتت. لو تبي توقفه بس، استخدم 🙈 إخفاء.</p>}
    </Sheet>
  );
}

function SectionSheet({ f: init, taken, onClose, onSave }) {
  const [f, setF] = useState(init);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const id = init.isNew ? (slug(f.en) || "sec_" + Date.now().toString(36)) : f.id;
  const clash = init.isNew && taken.includes(id);
  return (
    <Sheet onClose={onClose}>
      <h2>{init.isNew ? "قسم جديد" : "إعدادات القسم"}</h2>
      <div className="field"><label>الاسم بالعربي *</label><input className="in" value={f.ar} onChange={set("ar")} /></div>
      <div className="field"><label>English name *</label><input className="in ltr" value={f.en} onChange={set("en")} /></div>
      <div className="field"><label>বাংলা</label><input className="in ltr" value={f.bn} onChange={set("bn")} /></div>
      <div className="field"><label>الأيقونة</label><div className="chips">{EMOJIS.map((e) => <button key={e} className={"chip" + (f.emoji === e ? " on" : "")} onClick={() => setF({ ...f, emoji: e })}>{e}</button>)}</div></div>
      <div className="field"><label>اللون</label><div className="chips">{COLORS.map((c) => <button key={c} className="chip" aria-label={c} style={{ background: c, width: 34, height: 34, padding: 0, outline: f.color === c ? "3px solid #1a0a00" : "none" }} onClick={() => setF({ ...f, color: c })} />)}</div></div>
      {!init.isNew && <div className="field"><label>يظهر للموظفين؟</label><div className="chips">
        <button className={"chip" + (f.active ? " on" : "")} onClick={() => setF({ ...f, active: true })}>ظاهر</button>
        <button className={"chip" + (!f.active ? " on" : "")} onClick={() => setF({ ...f, active: false })}>مخفي</button></div></div>}
      {clash && <p className="err">فيه قسم بنفس الاسم الإنقليزي — غيّره شوي.</p>}
      <div className="row"><button className="btn pri" disabled={!f.ar.trim() || !f.en.trim() || clash} onClick={() => onSave({ ...f, id })}>احفظ</button><button className="btn ghost" onClick={onClose}>إلغاء</button></div>
    </Sheet>
  );
}

function StaffSheet({ staff, onClose, onSave }) {
  const [l, setL] = useState(staff);
  const [n, setN] = useState("");
  const add = () => { const v = n.trim(); if (v && !l.includes(v)) setL([...l, v]); setN(""); };
  return (
    <Sheet onClose={onClose}>
      <h2>👥 أسماء الموظفين</h2>
      <div className="chips" style={{ marginBottom: 12 }}>{l.map((x) => <button key={x} className="chip" onClick={() => setL(l.filter((y) => y !== x))}>{x} ✕</button>)}</div>
      <div className="row" style={{ marginBottom: 12 }}><input className="in" style={{ flex: 1 }} placeholder="اسم جديد" value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} /><button className="btn ghost" onClick={add}>+ أضف</button></div>
      <div className="row"><button className="btn pri" onClick={() => onSave(l)}>احفظ</button><button className="btn ghost" onClick={onClose}>إلغاء</button></div>
    </Sheet>
  );
}

function PinSheet({ onClose, onSave }) {
  const [a, setA] = useState(""), [b, setB] = useState("");
  const ok = a.length >= 4 && a === b;
  return (
    <Sheet onClose={onClose}>
      <h2>🔑 رقم سري جديد</h2>
      <div className="field"><label>الرقم الجديد (٤ أرقام أو أكثر)</label><input className="in ltr" type="password" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ""))} /></div>
      <div className="field"><label>تأكيد</label><input className="in ltr" type="password" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ""))} /></div>
      <div className="row"><button className="btn pri" disabled={!ok} onClick={async () => onSave(await sha256(a))}>احفظ</button><button className="btn ghost" onClick={onClose}>إلغاء</button></div>
    </Sheet>
  );
}
