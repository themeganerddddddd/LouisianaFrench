begin;

select plan(4);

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

update public.profiles set username = 'Ada_1'
where id = 'aaaaaaaa-0000-4000-8000-00000000000b';

select is(
  (select username_key from public.profiles where id = 'aaaaaaaa-0000-4000-8000-00000000000b'),
  'ada_1',
  'the deleted user''s username is free to take'
);

select * from finish(true);
rollback;
