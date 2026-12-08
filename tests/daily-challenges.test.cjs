const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('native TypeScript project excludes the nested web-app checkout',()=>{const config=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));assert.ok(config.exclude.includes('web-app'));});
test('native feed surfaces challenge discovery alongside daily prompts',()=>{const feed=fs.readFileSync('src/app/(tabs)/index.tsx','utf8');assert.match(feed,/DailyChallengesCard/);});
test('native challenge composer uses a separate draft and challenge context',()=>{const page=fs.readFileSync('src/app/create-post.tsx','utf8');assert.match(page,/dailyChallenge/);assert.match(page,/daily_challenge_id/);assert.match(page,/post_daily_challenge_/);});
test('native posts display their challenge quote and type is declared',()=>{const post=fs.readFileSync('src/components/posts/PostCard.tsx','utf8');const types=fs.readFileSync('src/types/index.ts','utf8');assert.match(post,/DailyChallengeQuote/);assert.match(types,/daily_challenge_id\?: string \| null/);});
test('native discovery and challenge detail screens exist',()=>{for(const p of ['src/app/daily-challenges.tsx','src/app/daily-challenge-detail.tsx','src/components/daily-challenges/DailyChallengesCard.tsx','src/components/daily-challenges/DailyChallengeQuote.tsx'])assert.ok(fs.existsSync(p),p);});

test('native challenge detail exposes leaderboard and personal streak milestones',()=>{const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');assert.match(detail,/Challenge leaderboard/);assert.match(detail,/YOUR CHALLENGE STREAK/);});
test('native challenge discovery exposes trending and newest views',()=>{const list=fs.readFileSync('src/app/daily-challenges.tsx','utf8');assert.match(list,/Trending/);assert.match(list,/Newest/);});

test('challenge discovery and entry feeds expose pagination controls',()=>{
 const list=fs.readFileSync('src/app/daily-challenges.tsx','utf8');
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(list,/Load more/);
 assert.match(detail,/Load more entries/);
});

test('native challenge screens offer explicit retry after load failures',()=>{
 const list=fs.readFileSync('src/app/daily-challenges.tsx','utf8');
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(list,/setRetry/);assert.match(list,/Try again/);
 assert.match(detail,/setRetry/);assert.match(detail,/Try again/);
});

test('native challenge winner records never expose recipient phone fields',()=>{
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 const winnerType=detail.match(/type Winner=\{[^}]+\}/)?.[0]||'';
 assert.match(winnerType,/name:string/);
 assert.doesNotMatch(winnerType,/phone|msisdn/i);
});

test('native challenge entries request and append server-paginated submissions',()=>{
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(detail,/submissionsPage=1/);
 assert.match(detail,/submissionsPage=/);
 assert.match(detail,/setEntries\(prev=>\[\.\.\.prev/);
});

test('native challenge dates use the Nigeria editorial timezone',()=>{
 const list=fs.readFileSync('src/app/daily-challenges.tsx','utf8');
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(list,/Africa\/Lagos/);
 assert.match(detail,/Africa\/Lagos/);
});

test('native challenge submissions reuse the existing public post composer',()=>{
 const composer=fs.readFileSync('src/app/create-post.tsx','utf8');
 assert.match(composer,/daily_challenge_id/);
 assert.match(composer,/dailyChallenge/);
});

test('native challenge detail exposes its geographic scope',()=>{
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(detail,/challenge\.scope/);
 assert.match(detail,/challenge\.state/);
 assert.match(detail,/challenge\.lga/);
 assert.match(detail,/challenge\.ward/);
});

test('native challenge discovery keeps upcoming and archive sections paginated',()=>{
 const list=fs.readFileSync('src/app/daily-challenges.tsx','utf8');
 assert.match(list,/Coming up/);
 assert.match(list,/Past challenges/);
 assert.match(list,/more\.upcoming/);
 assert.match(list,/more\.archive/);
});

test('native challenge detail supports YRDLY-funded cash prizes without assuming a telecom network',()=>{
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(detail,/reward_type==='cash'/);
 assert.match(detail,/cash prize/);
 assert.match(detail,/reward\.network\?/);
 assert.match(detail,/network\?:string\|null/);
 assert.doesNotMatch(detail,/bank_account_number|account_number|accountNumber|cash_recipient_bank_name|cash_recipient_account_last4/);
});

test('native notifications route reward approval and fulfilment to the challenge',()=>{
 const routing=fs.readFileSync('src/lib/notifications/notification-routing.ts','utf8');
 assert.match(routing,/daily_challenge_reward/);
 assert.match(routing,/daily-challenge-detail\?id=/);
 assert.match(routing,/table: 'daily_challenges'/);
});

test('QA APK profile is isolated from production backend and telemetry',()=>{
 const eas=JSON.parse(fs.readFileSync('eas.json','utf8'));
 const profile=eas.build['qa-android'];
 const config=fs.readFileSync('app.config.js','utf8');
 assert.equal(profile.distribution,'internal');
 assert.equal(profile.android.buildType,'apk');
 assert.equal(profile.env.EXPO_PUBLIC_APP_ENV,'qa');
 assert.equal(profile.env.EXPO_PUBLIC_SUPABASE_URL,'https://dcqsgtxmfuojnasytlcq.supabase.co');
 assert.match(profile.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,/^sb_publishable_/);
 assert.equal(profile.env.EXPO_PUBLIC_WEB_APP_URL,'https://qa-app.yrdly.ng');
 assert.equal(profile.env.EXPO_PUBLIC_API_BASE_URL,'https://qa-app.yrdly.ng');
 assert.equal(profile.env.EXPO_PUBLIC_TELEMETRY_DISABLED,'true');
 const qaWorkflow=fs.readFileSync('.eas/workflows/create-qa-android-apk.yml','utf8');
 assert.match(qaWorkflow,/profile: qa-android/);
 assert.match(config,/EAS_BUILD_PROFILE === "qa-android"/);
 assert.match(config,/qaWebHost !== "qa-app.yrdly.ng"/);
 assert.match(config,/qaApiHost !== "qa-app.yrdly.ng"/);
 assert.match(config,/never production/);
});

test('the mobile Admin dashboard keeps native tools and the web-only engagement calendar',()=>{
 const settings=fs.readFileSync('src/app/settings/index.tsx','utf8');
 const centre=fs.readFileSync('src/app/(admin)/index.tsx','utf8');
 const tools=fs.readFileSync('src/lib/admin/admin-sections.ts','utf8');
 assert.match(settings,/label="Admin dashboard"/);
 assert.ok(settings.includes("router.push('/(admin)' as any)"));
 assert.ok(tools.includes("route: '/(admin)/daily-questions'"));
 assert.ok(tools.includes("webPath: '/admin/daily-engagement'"));
 assert.ok(tools.includes("route: '/(admin)/daily-challenges'"));
 assert.ok(tools.includes("route: '/(admin)/challenge-performance'"));
 assert.ok(tools.includes('Daily Engagement Calendar'));
 assert.match(centre,/openBrowserAsync/);
});

test('native winners can securely claim their prize and confirm receipt',()=>{
 const claim=fs.readFileSync('src/app/daily-challenge-winner-claim.tsx','utf8');
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 assert.match(claim,/winner-claim/);
 assert.match(claim,/phone_masked/);
 assert.match(claim,/network/);
 assert.match(claim,/accountNumber/);
 assert.match(claim,/confirm_received/);
 assert.match(claim,/I have received my reward/);
 assert.match(detail,/daily-challenge-winner-claim/);
 assert.match(detail,/own_winner/);
});
