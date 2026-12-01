begin;

select plan(6);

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

-- Gap: Supabase deletes through auth.identities too. This runs a plain delete
-- from auth.users, so that path is not exercised here.
select hasnt_table('auth', 'identities', 'auth.identities is absent in this image');

select * from finish(true);
rollback;
