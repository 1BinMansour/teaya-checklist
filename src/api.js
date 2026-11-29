import { supabase } from "./supabaseClient";

// Business day: a shift that closes at 4 AM still belongs to the previous day until 6 AM.
export const DAY_START_HOUR = 6;
export const dayKey = (d = new Date()) => {
  const x = new Date(d);
  if (x.getHours() < DAY_START_HOUR) x.setDate(x.getDate() - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
export const shiftDay = (key, delta) => {
  const [y, m, d] = key.split("-").map(Number);
  const x = new Date(y, m - 1, d + delta, 12);
  return dayKey(x);
};

export const DEMO = typeof location !== "undefined" && new URLSearchParams(location.search).has("demo");

/* ───────────── Supabase backend ───────────── */
const sb = {
  async loadConfig() {
    const [s, i, st] = await Promise.all([
      supabase.from("sections").select("*").order("sort"),
      supabase.from("items").select("*").order("sort"),
      supabase.from("settings").select("*"),
    ]);
    for (const r of [s, i, st]) if (r.error) throw r.error;
    const settings = Object.fromEntries(st.data.map((r) => [r.key, r.value]));
    return { sections: s.data, items: i.data, settings };
  },
  async loadDay(day) {
    const [c, r] = await Promise.all([
      supabase.from("checks").select("*").eq("day", day),
      supabase.from("reviews").select("*").eq("day", day),
    ]);
    if (c.error) throw c.error;
    if (r.error) throw r.error;
    return { checks: c.data, reviews: r.data };
  },
  async check(day, item, staff) {
    const { error } = await supabase.from("checks").upsert({ day, item_id: item.id, section_id: item.section_id, staff, checked_at: new Date().toISOString() });
    if (error) throw error;
  },
  async uncheck(day, itemId) {
    const { error } = await supabase.from("checks").delete().eq("day", day).eq("item_id", itemId);
    if (error) throw error;
  },
  async review(day, itemId, status) {
    const q = status
      ? supabase.from("reviews").upsert({ day, item_id: itemId, status })
      : supabase.from("reviews").delete().eq("day", day).eq("item_id", itemId);
    const { error } = await q;
    if (error) throw error;
  },
  async resetDay(day, sectionId) {
    for (const t of ["checks", "reviews"]) {
      let q = supabase.from(t).delete().eq("day", day);
      if (sectionId && t === "checks") q = q.eq("section_id", sectionId);
      const { error } = await q;
      if (error) throw error;
    }
  },
  async upsertSection(sec) {
    const { error } = await supabase.from("sections").upsert(sec);
    if (error) throw error;
  },
  async addItem(item) {
    const { data, error } = await supabase.from("items").insert(item).select().single();
    if (error) throw error;
    return data;
  },
  async updateItem(id, patch) {
    const { error } = await supabase.from("items").update(patch).eq("id", id);
    if (error) throw error;
  },
  async deleteItem(id) {
    const { error } = await supabase.from("items").delete().eq("id", id);
    if (error) throw error;
  },
  async setSetting(key, value) {
    const { error } = await supabase.from("settings").upsert({ key, value });
    if (error) throw error;
  },
  subscribe(onConfig, onDay) {
    const ch = supabase
      .channel("teaya-checklists")
      .on("postgres_changes", { event: "*", schema: "public", table: "sections" }, onConfig)
      .on("postgres_changes", { event: "*", schema: "public", table: "items" }, onConfig)
      .on("postgres_changes", { event: "*", schema: "public", table: "settings" }, onConfig)
      .on("postgres_changes", { event: "*", schema: "public", table: "checks" }, onDay)
      .on("postgres_changes", { event: "*", schema: "public", table: "reviews" }, onDay)
      .subscribe();
    return () => supabase.removeChannel(ch);
  },
};

/* ───────────── Demo backend (?demo) — in memory, nothing is saved ───────────── */
const mem = { sections: [], items: [], settings: {}, checks: [], reviews: [], ready: null, subs: new Set() };
const notify = () => mem.subs.forEach((f) => f());
const demo = {
  async init() {
    if (!mem.ready) mem.ready = import("./demoData.json").then(({ default: d }) => {
      mem.sections = d.sections.map((s, i) => ({ ...s, sort: i, active: true }));
      mem.items = d.items.map((it, i) => ({ ...it, id: i + 1, active: true }));
      mem.settings = { staff: d.staff };
    });
    return mem.ready;
  },
  async loadConfig() { await this.init(); return { sections: [...mem.sections], items: [...mem.items], settings: { ...mem.settings } }; },
  async loadDay(day) { await this.init(); return { checks: mem.checks.filter((c) => c.day === day), reviews: mem.reviews.filter((r) => r.day === day) }; },
  async check(day, item, staff) { mem.checks = mem.checks.filter((c) => !(c.day === day && c.item_id === item.id)).concat({ day, item_id: item.id, section_id: item.section_id, staff, checked_at: new Date().toISOString() }); notify(); },
  async uncheck(day, id) { mem.checks = mem.checks.filter((c) => !(c.day === day && c.item_id === id)); notify(); },
  async review(day, id, status) { mem.reviews = mem.reviews.filter((r) => !(r.day === day && r.item_id === id)); if (status) mem.reviews.push({ day, item_id: id, status }); notify(); },
  async resetDay(day, sid) { mem.checks = mem.checks.filter((c) => !(c.day === day && (!sid || c.section_id === sid))); mem.reviews = mem.reviews.filter((r) => r.day !== day); notify(); },
  async upsertSection(sec) { const i = mem.sections.findIndex((s) => s.id === sec.id); if (i >= 0) mem.sections[i] = { ...mem.sections[i], ...sec }; else mem.sections.push({ active: true, ...sec }); notify(); },
  async addItem(item) { const it = { active: true, ...item, id: Math.max(0, ...mem.items.map((x) => x.id)) + 1 }; mem.items.push(it); notify(); return it; },
  async updateItem(id, patch) { mem.items = mem.items.map((x) => (x.id === id ? { ...x, ...patch } : x)); notify(); },
  async deleteItem(id) { mem.items = mem.items.filter((x) => x.id !== id); notify(); },
  async setSetting(k, v) { mem.settings = { ...mem.settings, [k]: v }; notify(); },
  subscribe(onConfig, onDay) { const f = () => { onConfig(); onDay(); }; mem.subs.add(f); return () => mem.subs.delete(f); },
};

export const api = DEMO ? demo : sb;

// Missing tables → the SQL in supabase/setup.sql has not been run yet.
export const isSetupError = (e) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message || ""));

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("teaya:" + text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
