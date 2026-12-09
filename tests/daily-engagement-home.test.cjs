const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('mobile Daily Prompt home card checks the central schedule before loading a prompt',()=>{
 const source=fs.readFileSync('src/components/daily-prompts/DailyPromptCard.tsx','utf8');
 assert.match(source,/api\.get<\{ activityType: string \| null \}>\('\/api\/daily-engagement'\)/);
 assert.match(source,/slot\.activityType !== 'prompt'/);
});
test('mobile Daily Challenge home card only renders when challenge is selected for today',()=>{
 const source=fs.readFileSync('src/components/daily-challenges/DailyChallengesCard.tsx','utf8');
 assert.match(source,/api\.get<\{activityType:string\|null;challenge\?:Challenge\|null\}>\('\/api\/daily-engagement'\)/);
 assert.match(source,/if\(!scheduledToday\)return null/);
 assert.match(source,/Already joined · View entry/);
});

test('challenge detail and composer prevent repeat participation',()=>{
 const detail=fs.readFileSync('src/app/daily-challenge-detail.tsx','utf8');
 const composer=fs.readFileSync('src/app/create-post.tsx','utf8');
 assert.match(detail,/own_submission\?:OwnSubmission\|null/);
 assert.match(detail,/You’ve already joined this challenge/);
 assert.match(composer,/challengeAlreadySubmitted/);
 assert.match(composer,/router\.replace\(\{\s*pathname:\s*'\/daily-challenge-detail'/);
});
