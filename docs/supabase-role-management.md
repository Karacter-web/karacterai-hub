# Supabase role administration

The authoritative application role assignments are stored in `public.user_roles`.
The supported values are `admin`, `moderator`, and `user`. Building Blocks access
requires the `moderator` role; it is not granted by ordinary authentication alone.

## Manage roles in the Supabase Dashboard

A project owner or organization member with database/Table Editor or SQL Editor
permissions can administer assignments in the Supabase project dashboard:

1. Open the `karacter-db` project.
2. Open **Table Editor → public.user_roles** to inspect existing assignments.
3. Open **Authentication → Users** to identify the target account and copy its
   Auth user UUID.
4. Use **SQL Editor** for explicit role changes. The SQL Editor uses the database
   privileges granted to the dashboard operator; the app's RLS policies continue
   to protect normal user-scoped API requests.

Grant moderator access (safe to repeat):

```sql
insert into public.user_roles (user_id, role)
values ('<AUTH_USER_UUID>'::uuid, 'moderator')
on conflict (user_id, role) do nothing;
```

Revoke moderator access:

```sql
delete from public.user_roles
where user_id = '<AUTH_USER_UUID>'::uuid
  and role = 'moderator';
```

Inspect assignments:

```sql
select user_id, role, created_at, updated_at
from public.user_roles
order by created_at desc;
```

The table has a unique constraint on `(user_id, role)`, so a user may hold
multiple roles without duplicate assignments. Keep `admin` assignments limited
to trusted platform administrators. Do not grant `admin` merely to enable
Building Blocks; `moderator` is sufficient.

No new table or schema is required for role administration. The separate
`devs` schema remains reserved and empty until its design is approved.
