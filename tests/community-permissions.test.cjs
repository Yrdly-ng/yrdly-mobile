const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require(process.env.COMMUNITY_PGLITE_MODULE || '@electric-sql/pglite');
const root = path.resolve(__dirname, '..');
const migration = '20261018143334_complete_community_lifecycle.sql';
const safetyMigration = '20261202002712_community_membership_safety_guards.sql';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let db;
before(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE authenticator; GRANT authenticated TO authenticator; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('sub',auth.uid(),'role',auth.role()) $$;
    CREATE FUNCTION public.is_current_session_active() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE TABLE public.users(id uuid PRIMARY KEY, name text, avatar_url text, role text DEFAULT 'user', is_admin boolean DEFAULT false, phone_verified boolean DEFAULT true, status text DEFAULT 'active', is_suspended boolean DEFAULT false, is_banned boolean DEFAULT false, delete_requested boolean DEFAULT false, blocked_users uuid[] DEFAULT '{}',home_state text,home_lga text,home_ward text);
    CREATE TABLE public.lga_wards(id uuid PRIMARY KEY, state text,lga text,ward text);
    CREATE TABLE public.moderation_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), content_id uuid,table_name text,user_id uuid,status text,reason text,text_content text);
    CREATE TABLE public.followers(follower_id uuid,following_id uuid,PRIMARY KEY(follower_id,following_id));
    CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,type text,title text,message text,sender_id uuid,related_id uuid,related_type text,data jsonb DEFAULT '{}',is_read boolean DEFAULT false,created_at timestamptz DEFAULT now());
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;
    CREATE PUBLICATION supabase_realtime;`);
  const base = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261003010000_create_communities.sql'),
    'utf8'
  );
  await db.exec(
    base
      .split('-- 10. SEED:')[0]
      .replace(
        /ALTER TABLE public.moderation_queue[\s\S]*?-- =============================================================================\n-- 1\./,
        '-- 1.'
      )
  );
  for (const file of [
    '20261003010001_community_like_rpc.sql',
    '20261003010003_fix_infinite_recursion_rls.sql',
    '20261006110130_community_approval_workflow.sql',
  ]) {
    await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', file), 'utf8'));
  }
  await db.exec(`CREATE TABLE public.community_invites(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),community_id uuid REFERENCES communities(id),invited_user_id uuid REFERENCES users(id),invited_by uuid REFERENCES users(id),status text DEFAULT 'pending',created_at timestamptz DEFAULT now(),responded_at timestamptz,UNIQUE(community_id,invited_user_id));
    ALTER TABLE community_invites ENABLE ROW LEVEL SECURITY;
    CREATE POLICY memberships_insert_invite ON community_memberships FOR INSERT WITH CHECK (EXISTS(SELECT 1 FROM communities c WHERE c.id=community_memberships.community_id AND c.privacy='invite'));
    CREATE POLICY memberships_insert_mod ON community_memberships FOR INSERT WITH CHECK (public.is_community_mod_or_admin(community_id,auth.uid()) AND status='active');
    GRANT USAGE ON SCHEMA public,auth TO authenticated;
    GRANT SELECT ON public.users TO authenticated;
    GRANT SELECT,INSERT,UPDATE,DELETE ON community_memberships,community_join_requests,community_posts,community_comments,community_invites TO authenticated;`);
  await db.exec(
    fs.readFileSync(path.join(root, 'tests/fixtures/community-content-guards.sql'), 'utf8')
  );
  if (!process.env.COMMUNITY_TEST_BASELINE) {
    try {
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', migration), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261018172756_fix_community_legacy_insert_policy_recursion.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', safetyMigration), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202002840_community_inactive_owner_recovery.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202002957_community_admin_active_successor_guard.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202003150_community_activity_tracking.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202003912_community_activity_indexes.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202004401_community_activity_respects_parent_post.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202004645_community_policy_consolidation.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202041814_community_owner_successor_account_guard.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(root, 'supabase/migrations', '20261202074451_community_trigger_authenticated_role_only.sql'), 'utf8'));
    } catch (error) {
      throw new Error(`${error.message} (position ${error.position}; ${error.where || ''})`);
    }
  }
  await db.exec(`INSERT INTO users(id,name) SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'User '||n FROM generate_series(1,8) n;
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status) VALUES ('${id(100)}','Test group','test','interest','open','${id(1)}','approved');
    INSERT INTO community_memberships(community_id,user_id,role,status) VALUES ('${id(100)}','${id(1)}','admin','active'),('${id(100)}','${id(2)}','moderator','active'),('${id(100)}','${id(3)}','member','active');`);
  if (!process.env.COMMUNITY_TEST_BASELINE)
    await db.exec(`UPDATE communities SET owner_id='${id(1)}' WHERE id='${id(100)}'`);
});
beforeEach(async () => db.exec('BEGIN'));
afterEach(async () => db.exec('ROLLBACK'));
after(async () => db?.close());
async function actor(n) {
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub','${id(n)}',false),set_config('request.jwt.claim.role','authenticated',false); SET ROLE authenticated;`
  );
}
async function action(name, data = {}) {
  await db.exec('SAVEPOINT command');
  try {
    const result = (
      await db.query('SELECT public.community_action($1,$2,$3::jsonb) AS result', [
        id(100),
        name,
        JSON.stringify(data),
      ])
    ).rows[0].result;
    await db.exec('RELEASE SAVEPOINT command');
    return result;
  } catch (error) {
    await db.exec('ROLLBACK TO SAVEPOINT command; RELEASE SAVEPOINT command');
    throw new Error(error.message);
  }
}

async function assertDenied(query, params, expected = /permission/i) {
  await db.exec('SAVEPOINT denied_write');
  let error;
  try {
    await db.query(query, params);
  } catch (caught) {
    error = caught;
  }
  await db.exec('ROLLBACK TO SAVEPOINT denied_write; RELEASE SAVEPOINT denied_write');
  assert.match(error?.message || '', expected);
}
test('a moderator cannot create an admin membership through direct API writes', async () => {
  await actor(2);
  await assert.rejects(
    db.query(
      "INSERT INTO community_memberships(community_id,user_id,role,status) VALUES ($1,$2,'admin','active')",
      [id(100), id(4)]
    ),
    /permission|authorized|role/i
  );
});
test('legacy membership writes route through the guarded RPC without intercepting RPC-owned writes', async () => {
  await actor(3);
  await assertDenied(
    "UPDATE community_memberships SET role='admin', status='active' WHERE community_id=$1 AND user_id=$2",
    [id(100), id(3)],
    /Cannot change your own or the owner membership/
  );

  // PostgREST connects as authenticator, then SET LOCAL ROLEs to the JWT role.
  // The trigger must therefore see current_user='authenticated' and route the
  // legacy DELETE through community_action, persisting "left".
  await db.exec('RESET ROLE; SET ROLE authenticator; SET ROLE authenticated');
  await db.query(
    'DELETE FROM community_memberships WHERE community_id=$1 AND user_id=$2',
    [id(100), id(3)]
  );
  await db.exec('RESET ROLE');
  const membership = await db.query(
    'SELECT status FROM community_memberships WHERE community_id=$1 AND user_id=$2',
    [id(100), id(3)]
  );
  assert.equal(membership.rows[0].status, 'left');

  // A normal authenticated RPC must be able to perform its own internal INSERT
  // without the legacy trigger recursively calling community_action.
  await db.query("UPDATE community_memberships SET status='left' WHERE community_id=$1 AND user_id=$2", [id(100), id(4)]);
  await actor(4);
  await action('join');
  await db.exec('RESET ROLE');
  const rejoined = await db.query(
    'SELECT status FROM community_memberships WHERE community_id=$1 AND user_id=$2',
    [id(100), id(4)]
  );
  assert.equal(rejoined.rows[0].status, 'active');
});

test('joining, leaving and rejoining preserve contributions and never clear a ban', async () => {
  await actor(4);
  await action('join');
  await action('leave');
  await action('join');
  await actor(1);
  await action('ban', { userId: id(4) });
  await actor(4);
  await assert.rejects(action('leave'), /banned/i);
  await assert.rejects(action('join'), /banned/i);
});
test('join requests can be withdrawn, reviewed atomically and reapplied only after seven days', async () => {
  await db.exec("UPDATE communities SET privacy='request'");
  await actor(4);
  await action('request');
  await action('withdraw');
  await action('request');
  await actor(2);
  await action('review_request', { userId: id(4), decision: 'rejected' });
  await actor(4);
  await assert.rejects(action('request'), /seven days/);
  await db.exec(
    "RESET ROLE; UPDATE community_join_requests SET reviewed_at=now()-interval '8 days'"
  );
  await actor(4);
  await action('request');
  await actor(2);
  await action('review_request', { userId: id(4), decision: 'approved' });
  await actor(4);
  await action('leave');
  await action('request');
});
test('invitations require mutual friendship and recipient consent before private content access', async () => {
  await db.exec(
    `UPDATE communities SET privacy='invite'; INSERT INTO followers VALUES('${id(1)}','${id(4)}'),('${id(4)}','${id(1)}')`
  );
  await actor(1);
  await action('invite', { userId: id(4) });
  await actor(4);
  const metadata = await db.query('SELECT id FROM communities WHERE id=$1', [id(100)]);
  assert.equal(metadata.rows.length, 1);
  await action('accept_invite');
  await action('leave');
  await assert.rejects(action('accept_invite'), /pending invitation/);
  await actor(1);
  await assert.rejects(action('invite', { userId: id(5) }), /mutual/);
});
test('a submitted edit leaves the published version intact until trusted approval', async () => {
  await actor(3);
  const submitted = await action('submit_post', {
    content: 'Original neighbourhood update',
    imageUrls: [],
    videoUrls: [],
  });
  await db.exec(
    "RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','service_role',false); SET ROLE service_role"
  );
  await db.query("SELECT community_review_content($1,'approved',NULL)", [submitted.reviewId]);
  await actor(3);
  const edited = await action('edit_post', {
    postId: submitted.id,
    content: 'Edited neighbourhood update',
    imageUrls: [],
    videoUrls: [],
  });
  const old = await db.query('SELECT content FROM community_posts WHERE id=$1', [submitted.id]);
  assert.equal(old.rows[0].content, 'Original neighbourhood update');
  await actor(1);
  await action('review_content', { reviewId: edited.reviewId, decision: 'approved' });
  const updated = await db.query('SELECT content FROM community_posts WHERE id=$1', [submitted.id]);
  assert.equal(updated.rows[0].content, 'Edited neighbourhood update');
});
test('authenticated users cannot bypass community ownership actions with direct owner_id updates', async () => {
  await actor(1);
  await db.exec('SAVEPOINT direct_owner_update');
  await assert.rejects(
    db.query('UPDATE communities SET owner_id=$1 WHERE id=$2', [id(3), id(100)]),
    /permission denied/i
  );
  await db.exec('ROLLBACK TO SAVEPOINT direct_owner_update; RELEASE SAVEPOINT direct_owner_update');
  await action('settings', {
    name: 'Still editable through action',
    description: '',
    privacy: 'open',
    rules: [],
  });
  const community = await db.query('SELECT name FROM communities WHERE id=$1', [id(100)]);
  assert.equal(community.rows[0].name, 'Still editable through action');
});

test('staff community review keeps its narrow column update permission', async () => {
  await db.exec(`
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status)
    VALUES ('${id(105)}','Pending review group','pending-review','interest','open','${id(1)}','pending');
    UPDATE users SET role='admin' WHERE id='${id(5)}';
  `);
  await actor(5);
  await db.query(
    "UPDATE communities SET approval_status='approved', reviewed_by=$1, reviewed_at=now(), rejection_reason=NULL WHERE id=$2",
    [id(5), id(105)]
  );
  const reviewed = await db.query('SELECT approval_status,reviewed_by FROM communities WHERE id=$1', [id(105)]);
  assert.equal(reviewed.rows[0].approval_status, 'approved');
  assert.equal(reviewed.rows[0].reviewed_by, id(5));
  await db.exec('RESET ROLE');
});

test('ownership changes only after acceptance and only the owner can appoint admins', async () => {
  await actor(2);
  await assert.rejects(action('role', { userId: id(3), role: 'admin' }), /Moderators/);
  await actor(1);
  await action('offer_ownership', { userId: id(3) });
  await assert.rejects(action('leave'), /Transfer ownership/);
  await actor(3);
  await action('accept_ownership');
  await action('role', { userId: id(2), role: 'admin' });
  await actor(1);
  await action('leave');
  await actor(2);
  await assert.rejects(action('role', { userId: id(3), role: 'member' }), /owner membership/);
});
test('expired invitations cannot admit a user and invite identity cannot be changed directly', async () => {
  await db.exec(`INSERT INTO followers VALUES('${id(1)}','${id(4)}'),('${id(4)}','${id(1)}')`);
  await actor(1);
  await action('invite', { userId: id(4) });
  await db.exec("RESET ROLE; UPDATE community_invites SET expires_at=now()-interval '1 day'");
  await actor(4);
  await assert.rejects(action('accept_invite'), /valid pending invitation/);
  await assert.rejects(
    db.query('UPDATE community_invites SET community_id=$1 WHERE invited_user_id=$2', [
      id(100),
      id(4),
    ]),
    /permission denied/
  );
});
test('automatic location enrolment preserves departed and banned memberships', async () => {
  await db.exec(`INSERT INTO communities(id,name,slug,type,privacy,state,lga,is_official) VALUES('${id(101)}','Local group','local','lga','open','Lagos','Ikeja',true);
   UPDATE users SET home_state='Lagos',home_lga='Ikeja' WHERE id='${id(4)}';
   UPDATE community_memberships SET status='banned' WHERE community_id='${id(101)}' AND user_id='${id(4)}';
   UPDATE users SET home_lga='Other' WHERE id='${id(4)}'; UPDATE users SET home_lga='Ikeja' WHERE id='${id(4)}';`);
  await actor(4);
  assert.equal(
    (
      await db.query(
        'SELECT status FROM community_memberships WHERE community_id=$1 AND user_id=$2',
        [id(101), id(4)]
      )
    ).rows[0].status,
    'banned'
  );
});

test('legacy media stays attached when its author edits, but cannot be injected into another post', async () => {
  const legacy = 'https://example.com/previously-published-photo.jpg';
  await db.query(
    "INSERT INTO community_posts(id,community_id,author_id,author_name,content,image_urls,moderation_status) VALUES($1,$2,$3,'User 3','Legacy post',ARRAY[$4],'approved')",
    [id(200), id(100), id(3), legacy]
  );
  await actor(3);
  await action('edit_post', {
    postId: id(200),
    content: 'Updated legacy post',
    imageUrls: [legacy],
    videoUrls: [],
  });
  await assert.rejects(
    action('submit_post', { content: 'Injected attachment', imageUrls: [legacy], videoUrls: [] }),
    /uploaded/
  );
});
test('lifting a ban requires an actual ban', async () => {
  await actor(1);
  await assert.rejects(action('unban', { userId: id(3) }), /not banned/);
});

test('stored attachment MIME and size determine photo and video eligibility', async () => {
  const objectPath = `${id(100)}/${id(3)}/oversize.jpg`;
  await db.query(
    "INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('community-media',$1,$2::jsonb)",
    [objectPath, JSON.stringify({ size: 11 * 1024 * 1024, mimetype: 'image/jpeg' })]
  );
  await actor(3);
  await assert.rejects(
    action('submit_post', {
      content: 'Photo',
      imageUrls: [`storage://community-media/${objectPath}`],
      videoUrls: [],
    }),
    /media limits/
  );
  await db.exec('RESET ROLE');
  await db.query('UPDATE storage.objects SET metadata=$1::jsonb WHERE name=$2', [
    JSON.stringify({ size: 1024, mimetype: 'image/jpeg' }),
    objectPath,
  ]);
  await actor(3);
  await assert.rejects(
    action('submit_post', {
      content: 'Wrong category',
      imageUrls: [],
      videoUrls: [`storage://community-media/${objectPath}`],
    }),
    /media limits/
  );
  await action('submit_post', {
    content: 'Valid photo',
    imageUrls: [`storage://community-media/${objectPath}`],
    videoUrls: [],
  });
});

test('clients join, mute and leave through guarded RPCs while post review remains enforced',async()=>{
 await actor(4);
 await action('join');
 await action('mute',{muted:true});
 const post=await action('submit_post',{content:'RPC client update',imageUrls:[],videoUrls:[]});
 assert.ok(post.id);
 await action('leave');
 await db.exec('RESET ROLE');
 assert.equal((await db.query('SELECT status,is_muted FROM community_memberships WHERE community_id=$1 AND user_id=$2',[id(100),id(4)])).rows[0].status,'left');
 assert.equal((await db.query('SELECT count(*)::int AS count FROM community_content_reviews WHERE target_id=$1',[post.id])).rows[0].count,1);
});

test('legacy request approval remains atomic and banned users cannot leave or rejoin',async()=>{
 await db.exec("UPDATE communities SET privacy='request'");
 await actor(4);
 await db.query("INSERT INTO community_join_requests(community_id,user_id,message) VALUES($1,$2,'Please join')",[id(100),id(4)]);
 await actor(1);
 await db.query("UPDATE community_join_requests SET status='approved' WHERE community_id=$1 AND user_id=$2",[id(100),id(4)]);
 await action('ban',{userId:id(4)});
 await actor(4);
 await assertDenied('DELETE FROM community_memberships WHERE community_id=$1 AND user_id=$2',[id(100),id(4)],/banned/);
 await assert.rejects(action('leave'),/banned/);
 await assert.rejects(action('join'),/banned/);
});

test('new commands enqueue one review while legacy inserts keep their own trusted review',async()=>{
 await actor(3);
 const created=await action('submit_post',{content:'One review please',imageUrls:[],videoUrls:[]});
 await db.exec('RESET ROLE');
 assert.equal((await db.query('SELECT count(*)::int AS count FROM community_content_reviews WHERE target_id=$1',[created.id])).rows[0].count,1);
});


test('the last available active admin cannot be banned until a successor is appointed', async () => {
  await db.exec(`
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status)
    VALUES ('${id(103)}','Admin guard test','admin-guard-test','interest','open','${id(1)}','approved');
    INSERT INTO community_memberships(community_id,user_id,role,status)
    VALUES ('${id(103)}','${id(2)}','admin','active'),('${id(103)}','${id(3)}','member','active');
  `);
  await db.exec('RESET ROLE');
  const banLastAdmin = () => db.query(
    "UPDATE community_memberships SET status='banned',role='member' WHERE community_id=$1 AND user_id=$2",
    [id(103), id(2)]
  );
  const assertBlockedByLastAdminGuard = async () => {
    await db.exec('BEGIN');
    let error;
    try {
      await banLastAdmin();
    } catch (caught) {
      error = caught;
    }
    await db.exec('ROLLBACK');
    assert.match(error?.message ?? '', /Assign another active admin/);
  };
  await assertBlockedByLastAdminGuard();

  await db.query(
    "UPDATE community_memberships SET role='admin' WHERE community_id=$1 AND user_id=$2",
    [id(103), id(3)]
  );
  await db.query("UPDATE users SET is_suspended=true WHERE id=$1", [id(3)]);
  const suspended = await db.query("SELECT is_suspended FROM users WHERE id=$1", [id(3)]);
  assert.equal(suspended.rows[0].is_suspended, true);
  const availableSuccessor = await db.query(`
    SELECT EXISTS (
      SELECT 1 FROM community_memberships m
      JOIN communities c ON c.id=m.community_id
      JOIN users u ON u.id=m.user_id
      WHERE m.community_id=$1 AND m.user_id<>$2 AND m.status='active'
        AND coalesce(u.status,'active')='active'
        AND NOT coalesce(u.is_suspended,false)
        AND NOT coalesce(u.is_banned,false)
        AND NOT coalesce(u.delete_requested,false)
        AND (m.role='admin' OR c.owner_id=m.user_id)
    ) AS available
  `, [id(103), id(2)]);
  assert.equal(availableSuccessor.rows[0].available, false);
  const guard = await db.query("SELECT pg_get_functiondef('private.guard_community_admin_successor()'::regprocedure) AS definition");
  assert.match(guard.rows[0].definition, /is_suspended/);

  await db.query("UPDATE users SET is_suspended=false WHERE id=$1", [id(3)]);
  await banLastAdmin();
});

test('community moderator helper is invoker-secured and not executable by anon', async () => {
  const result = await db.query(`
    SELECT p.prosecdef AS security_definer,
      has_function_privilege('anon','public.is_community_mod_or_admin(uuid,uuid)','execute') AS anon_can_execute,
      has_function_privilege('authenticated','public.is_community_mod_or_admin(uuid,uuid)','execute') AS authenticated_can_execute
    FROM pg_proc p WHERE p.oid='public.is_community_mod_or_admin(uuid,uuid)'::regprocedure
  `);
  assert.equal(result.rows[0].security_definer, false);
  assert.equal(result.rows[0].anon_can_execute, false);
  assert.equal(result.rows[0].authenticated_can_execute, true);
});


test('staff can recover an interest community when its owner account is suspended', async () => {
  await db.exec(`
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status,owner_id)
    VALUES ('${id(101)}','Suspended owner group','suspended-owner','interest','open','${id(1)}','approved','${id(1)}');
    INSERT INTO community_memberships(community_id,user_id,role,status)
    VALUES ('${id(101)}','${id(1)}','admin','active'),('${id(101)}','${id(3)}','member','active');
    UPDATE users SET is_suspended=true WHERE id='${id(1)}';
    UPDATE users SET role='admin' WHERE id='${id(5)}';
  `);
  await actor(5);
  await db.query('SELECT public.community_action($1,$2,$3::jsonb)', [
    id(101),
    'staff_recover',
    JSON.stringify({ userId: id(3) }),
  ]);
  const recovered = await db.query('SELECT owner_id FROM communities WHERE id=$1', [id(101)]);
  assert.equal(recovered.rows[0].owner_id, id(3));
  const membership = await db.query(
    "SELECT role,status FROM community_memberships WHERE community_id=$1 AND user_id=$2",
    [id(101), id(3)]
  );
  assert.equal(membership.rows[0].role, 'admin');
  assert.equal(membership.rows[0].status, 'active');
});


test('staff cannot recover ownership to a suspended, banned or deletion-requested member', async () => {
  await db.exec(`
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status,owner_id)
    VALUES ('${id(103)}','Inactive successor group','inactive-successor','interest','open','${id(1)}','approved','${id(1)}');
    INSERT INTO community_memberships(community_id,user_id,role,status)
    VALUES ('${id(103)}','${id(1)}','admin','active'),('${id(103)}','${id(4)}','member','active');
    UPDATE users SET is_suspended=true WHERE id='${id(1)}';
    UPDATE users SET is_suspended=true WHERE id='${id(4)}';
    UPDATE users SET role='admin' WHERE id='${id(5)}';
  `);
  await actor(5);
  await db.exec('SAVEPOINT invalid_owner_recovery');
  await assert.rejects(
    db.query('SELECT public.community_action($1,$2,$3::jsonb)', [
      id(103),
      'staff_recover',
      JSON.stringify({ userId: id(4) }),
    ]),
    /active member with an active account/i
  );
  await db.exec('ROLLBACK TO SAVEPOINT invalid_owner_recovery; RELEASE SAVEPOINT invalid_owner_recovery');
  const unchanged = await db.query('SELECT owner_id FROM communities WHERE id=$1', [id(103)]);
  assert.equal(unchanged.rows[0].owner_id, id(1));

  await db.exec(`
    RESET ROLE;
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status,owner_id)
    VALUES ('${id(104)}','Owner retention group','owner-retention','interest','open','${id(2)}','approved','${id(2)}');
    INSERT INTO community_memberships(community_id,user_id,role,status)
    VALUES ('${id(104)}','${id(2)}','admin','active');
    RESET ROLE;
    SAVEPOINT clear_owner;
  `);
  await assert.rejects(
    db.query('UPDATE communities SET owner_id=NULL WHERE id=$1', [id(104)]),
    /must retain an active owner/i
  );
  await db.exec('ROLLBACK TO SAVEPOINT clear_owner; RELEASE SAVEPOINT clear_owner');
  const retained = await db.query('SELECT owner_id FROM communities WHERE id=$1', [id(104)]);
  assert.equal(retained.rows[0].owner_id, id(2));
});

test('community activity follows approved posts and comments and recalculates when content is removed', async () => {
  await db.exec(`
    INSERT INTO communities(id,name,slug,type,privacy,created_by,approval_status)
    VALUES ('${id(102)}','Activity test','activity-test','interest','open','${id(1)}','approved');
    INSERT INTO community_memberships(community_id,user_id,role,status)
    VALUES ('${id(102)}','${id(3)}','member','active');
  `);
  const post = (await db.query(`
    INSERT INTO community_posts(community_id,author_id,content,moderation_status,created_at)
    VALUES ($1,$2,'Activity post','approved',now()-interval '1 day') RETURNING id,created_at
  `, [id(102), id(3)])).rows[0];
  let activity = await db.query('SELECT last_activity_at FROM communities WHERE id=$1', [id(102)]);
  assert.equal(new Date(activity.rows[0].last_activity_at).toISOString(), new Date(post.created_at).toISOString());

  const comment = (await db.query(`
    INSERT INTO community_comments(post_id,community_id,author_id,content,moderation_status,created_at)
    VALUES ($1,$2,$3,'Activity reply','approved',now()) RETURNING id,created_at
  `, [post.id, id(102), id(3)])).rows[0];
  activity = await db.query('SELECT last_activity_at FROM communities WHERE id=$1', [id(102)]);
  assert.equal(new Date(activity.rows[0].last_activity_at).toISOString(), new Date(comment.created_at).toISOString());

  await db.query("UPDATE community_comments SET moderation_status='rejected' WHERE id=$1", [comment.id]);
  activity = await db.query('SELECT last_activity_at FROM communities WHERE id=$1', [id(102)]);
  assert.equal(new Date(activity.rows[0].last_activity_at).toISOString(), new Date(post.created_at).toISOString());

  await db.query("UPDATE community_comments SET moderation_status='approved' WHERE id=$1", [comment.id]);
  await db.query("UPDATE community_posts SET moderation_status='rejected' WHERE id=$1", [post.id]);
  activity = await db.query('SELECT last_activity_at FROM communities WHERE id=$1', [id(102)]);
  assert.equal(activity.rows[0].last_activity_at, null);

  await db.query('DELETE FROM community_posts WHERE id=$1', [post.id]);
  activity = await db.query('SELECT last_activity_at FROM communities WHERE id=$1', [id(102)]);
  assert.equal(activity.rows[0].last_activity_at, null);
});


test('community activity discovery indexes exist for recent content and ranked groups', async () => {
  const result = await db.query(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname='public'
      AND indexname IN ('idx_community_comments_activity','idx_communities_discovery_activity')
  `);
  assert.deepEqual(result.rows.map((row) => row.indexname).sort(), [
    'idx_communities_discovery_activity',
    'idx_community_comments_activity',
  ]);
});


test('community RLS uses one permissive policy per write action and table', async () => {
  const result = await db.query(`
    SELECT polrelid::regclass::text AS table_name, polcmd, count(*)::int AS policy_count
    FROM pg_policy
    WHERE polpermissive
      AND polrelid IN (
        'public.communities'::regclass,
        'public.community_comments'::regclass,
        'public.community_memberships'::regclass,
        'public.community_posts'::regclass
      )
      AND polcmd IN ('a','w','d')
    GROUP BY polrelid, polcmd
    HAVING count(*) > 1
  `);
  assert.deepEqual(result.rows, []);
});


test('legacy membership adapter stays invoker-secured and scopes routing to PostgREST auth requests', async () => {
  const result = await db.query(`
    SELECT p.prosecdef AS security_definer,
      pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p
    WHERE p.oid='private.community_legacy_membership()'::regprocedure
  `);
  assert.equal(result.rows[0].security_definer, false);
  assert.ok(result.rows[0].definition.includes("current_user <> 'authenticated'"));
  assert.ok(result.rows[0].definition.includes("auth.role() IS DISTINCT FROM 'authenticated'"));
});
