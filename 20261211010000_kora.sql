create schema kora;
revoke all on schema kora from public, anon, authenticated;

-- Never replicate this table. Each browser holds a random UUID capability.
create table kora.games (
 id bigint generated always as identity primary key,
 room text not null,
 a uuid not null, b uuid check (a<>b),
 ha int[] not null, hb int[],
 ca int, cb int, won boolean,
 touched timestamptz default now() not null,
 finished timestamptz
);
create index on kora.games(room,a,id desc);
create index on kora.games(room,b,id desc);
create index on kora.games(room,id) where b is null;
alter table kora.games enable row level security;
revoke all on kora.games from public,anon,authenticated;

-- Only safe spectator data. No player identifiers or unrevealed cards.
create table public.arena (
 id bigint primary key references kora.games,
 room text not null, paired boolean not null, ready_a boolean not null,
 ready_b boolean not null, won boolean, reveal int[],
 changed timestamptz not null default clock_timestamp()
);
create index on public.arena(room,changed desc);
alter table public.arena enable row level security;
revoke all on public.arena from public,anon,authenticated;
grant select on public.arena to anon, authenticated;
create policy spectators on public.arena for select to anon,authenticated using(true);
alter publication supabase_realtime add table public.arena;

create function kora.deal() returns int[] language sql volatile set search_path='' as $$
 select array(select x from generate_series(1,3) x order by random() limit 2)
$$;

create function public.play(p_room text, p_token uuid, p_action text default 'sync',
 p_id bigint default null, p_slot int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 g kora.games;
 first_player boolean;
 dirty boolean:=false;
begin
 if p_token is null or p_room is null or p_room !~ '^[a-z0-9-]{1,40}$' then
   raise exception 'invalid session';
 end if;
 -- Serialize entrants and choices within this event, including first insert.
 perform pg_advisory_xact_lock(hashtextextended(p_room,42));
 select * into g from kora.games where room=p_room and (a=p_token or b=p_token)
 order by id desc limit 1 for update;

 if g.id is null or (p_action='again' and g.id=p_id and g.finished is not null) then
   if g.id is null and p_action is distinct from 'sync' then raise exception 'join first'; end if;
   select * into g from kora.games where room=p_room and b is null and a<>p_token
    and touched>now()-interval '30 seconds' order by id limit 1 for update;
   if found then
     update kora.games set b=p_token,hb=kora.deal(),touched=now() where id=g.id returning * into g;
   else
     insert into kora.games(room,a,ha) values(p_room,p_token,kora.deal()) returning * into g;
   end if;
   dirty:=true;
 elsif g.b is null then
   update kora.games set touched=now() where id=g.id;
 end if;

 first_player:=g.a=p_token;
 if p_action='pick' and g.id=p_id and g.b is not null and g.finished is null
    and p_slot in (1,2) and (case when first_player then g.ca else g.cb end) is null then
   if first_player then g.ca:=g.ha[p_slot]; else g.cb:=g.hb[p_slot]; end if;
   if g.ca is not null and g.cb is not null then
     g.won:=g.ca=g.cb;
     g.finished:=clock_timestamp();
   end if;
   update kora.games set ca=g.ca,cb=g.cb,won=g.won,finished=g.finished where id=g.id;
   dirty:=true;
 end if;
 if dirty then
   insert into public.arena(id,room,paired,ready_a,ready_b,won,reveal)
   values(g.id,g.room,g.b is not null,g.ca is not null,g.cb is not null,g.won,
      case when g.finished is not null then array[g.ca,g.cb] end)
   on conflict(id) do update set paired=excluded.paired,ready_a=excluded.ready_a,
     ready_b=excluded.ready_b,won=excluded.won,reveal=excluded.reveal,changed=clock_timestamp();
 end if;
 return jsonb_build_object('id',g.id,'paired',g.b is not null,
   'hand',case when first_player then g.ha else g.hb end,
   'mine',case when first_player then g.ca else g.cb end,
   'partner',case when first_player then g.cb is not null else g.ca is not null end,
   'won',g.won,'reveal',case when g.finished is not null then
     case when first_player then array[g.ca,g.cb] else array[g.cb,g.ca] end end);
end $$;
revoke all on function public.play(text,uuid,text,bigint,int) from public;
grant execute on function public.play(text,uuid,text,bigint,int) to anon,authenticated;
