begin;

select plan(7);

insert into auth.users (id, email, created_at) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'cascade-a@example.com', now()),
  ('aaaaaaaa-0000-4000-8000-00000000000b', 'cascade-b@example.com', now());

update public.profiles set username = 'Ada_1'
where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
update public.profiles set username = 'Bea_2'
where id = 'aaaaaaaa-0000-4000-8000-00000000000b';

select lives_ok(
  $$delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-00000000000a'$$,
  'deleting an auth user with a profile succeeds'
);

select is_empty(
  $$ select 1 from public.profiles where id = 'aaaaaaaa-0000-4000-8000-00000000000a' $$,
  'deleting an auth user removes their profile'
);

select is(
  (select username from public.profiles where id = 'aaaaaaaa-0000-4000-8000-00000000000b'),
  'Bea_2',
  'another user keeps their profile'
);

select lives_ok(
  $$update public.profiles set username = 'Ada_1'
    where id = 'aaaaaaaa-0000-4000-8000-00000000000b'$$,
  'the deleted user''s username can be taken by another user'
);

select is(
  (select username_key from public.profiles where id = 'aaaaaaaa-0000-4000-8000-00000000000b'),
  'ada_1',
  'the deleted user''s username is free to take'
);

-- Gap: the real Supabase delete path goes through auth.identities too. It is
-- not exercised here; the delete above is a plain delete from auth.users.
select fk_ok('public', 'profiles', 'id', 'auth', 'users', 'id', 'profiles.id references auth.users.id');

select matches(
  (select pg_get_constraintdef(c.oid) from pg_constraint c
   where c.conrelid = 'public.profiles'::regclass and c.contype = 'f'
     and c.confrelid = 'auth.users'::regclass),
  'ON DELETE CASCADE',
  'the profiles foreign key to auth.users cascades on delete'
);

select * from finish(true);
rollback;
