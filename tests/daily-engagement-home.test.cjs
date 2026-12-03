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
});
