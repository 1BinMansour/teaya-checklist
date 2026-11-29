import json
S = json.load(open('/home/claude/src_lists/sections.json'))
M = json.load(open('/home/claude/src_lists/morning.json'))
q = lambda s: "'" + (s or '').replace("'", "''") + "'"
STAFF = ["عبدالله", "بيتر", "تميم", "بلايت", "سومون", "شاؤون", "شيبون", "لال", "عكش", "عمر", "شاهين"]
out = ["""-- ═══════════════════════════════════════════════════════════════
--  TEAYA — نظام التشيك ليست (الأقسام + التعديل)
--  انسخ هذا الملف كامل في Supabase ← SQL Editor ← New query ← Run
--  آمن لو انشغل أكثر من مرة: ما يكرر البنود ولا يمسح شي
-- ═══════════════════════════════════════════════════════════════

create table if not exists sections (
  id text primary key,
  ar text not null,
  en text default '',
  bn text default '',
  emoji text default '📋',
  color text default '#782616',
  sort int default 0,
  active boolean default true
);

create table if not exists items (
  id bigint generated always as identity primary key,
  section_id text not null references sections(id) on delete cascade,
  phase text not null check (phase in ('open','during','close')),
  ar text not null,
  en text default '',
  bn text default '',
  sort int default 0,
  active boolean default true,
  created_at timestamptz default now()
);
create index if not exists items_section_idx on items(section_id);

create table if not exists checks (
  day text not null,
  item_id bigint not null references items(id) on delete cascade,
  section_id text,
  staff text,
  checked_at timestamptz default now(),
  primary key (day, item_id)
);

create table if not exists reviews (
  day text not null,
  item_id bigint not null references items(id) on delete cascade,
  status text check (status in ('pass','fail')),
  primary key (day, item_id)
);

create table if not exists settings (
  key text primary key,
  value jsonb
);

do $$
declare t text;
begin
  foreach t in array array['sections','items','checks','reviews','settings'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'allow all') then
      execute format('create policy "allow all" on %I for all using (true) with check (true)', t);
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;
"""]
secs = [dict(id='morning', ar='شفت الصباح', en='Morning Shift', bn='সকালের শিফট', emoji='🌅', color='#b83000')] + S
out.append("insert into sections (id, ar, en, bn, emoji, color, sort) values")
out.append(",\n".join(f"  ({q(s['id'])}, {q(s['ar'])}, {q(s['en'])}, {q(s['bn'])}, {q(s['emoji'])}, {q(s['color'])}, {i})" for i, s in enumerate(secs)))
out.append("on conflict (id) do nothing;\n")
rows = []
k = 0
for g in M:
    for t in g['tasks']:
        rows.append(('morning', 'open', t['ar'], t['en'], t['bn'], k)); k += 1
for s in S:
    for ph in ('open', 'during', 'close'):
        for i, it in enumerate(s[ph]):
            rows.append((s['id'], ph, it['ar'], it['en'], it['bn'], i))
out.append("do $$\nbegin\n  if not exists (select 1 from items) then\n    insert into items (section_id, phase, ar, en, bn, sort) values")
out.append(",\n".join("    (" + ", ".join([q(r[0]), q(r[1]), q(r[2]), q(r[3]), q(r[4]), str(r[5])]) + ")" for r in rows) + ";")
out.append("  end if;\nend $$;\n")
out.append("insert into settings (key, value) values ('staff', '" + json.dumps(STAFF, ensure_ascii=False) + "'::jsonb) on conflict (key) do nothing;")
open('supabase/setup.sql', 'w').write("\n".join(out) + "\n")
json.dump({'sections': secs, 'items': [dict(zip(['section_id','phase','ar','en','bn','sort'], r)) for r in rows], 'staff': STAFF},
          open('src/demoData.json', 'w'), ensure_ascii=False)
print(len(secs), len(rows))
