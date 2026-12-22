// `node --test .claude/hooks/guard.test.mjs`: the guard blocks what it should and nothing of daily work.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blocked } from './guard.mjs';

test('blocks what cannot be undone', () => {
  for (const c of [
    'git push --force origin main',
    'git push -f origin master',
    'git push origin +main',
    'git push --force-with-lease origin main',
    'git push origin --delete main',
    'git push origin :main',
    'git branch -D main',
    'rm -rf /',
    'rm -rf ~',
    'rm -rf $HOME/',
    'cd x && rm -rf ..',
    'rm -fr .',
    'rm -rf .git',
    'npx wrangler delete',
    'npx wrangler r2 bucket delete daymark',
    'npx wrangler secret delete BETTER_AUTH_SECRET',
    'pnpm exec cf workers delete lelap-proxy',
    'cf r2 buckets delete lelap-downloads',
    'CF_SEND_TELEMETRY=false cf d1 databases delete 0561593f',
    'npx cf workers secrets delete CONFIG_SECRET --worker lelap-catalog',
    'cd services/updates && pnpm exec cf r2 objects delete lelap-downloads ota/x',
    'cf workers versions delete abc --worker lelap-sync',
    'cf cache purge --zone lelap.app',
    'cloudflare zones purge-cache lelap.app',
    'cd services/sync\ncf workers delete lelap-sync',
    'cd services/sync\n./node_modules/.bin/cf d1 delete 0561593f',
    'pnpm exec cf workers \\\n  delete lelap-proxy',
    'if true; then cf r2 buckets delete lelap-downloads; fi',
    'for w in a b; do cf workers delete $w; done',
    'bash -c "cf r2 buckets delete lelap-downloads"',
    'echo `cf workers delete lelap-proxy`',
    'pnpm exec cf d1 query 0561593f --sql "DROP TABLE messages"',
    'cf d1 raw 0561593f --sql "DROP TABLE messages"',
    'cf d1 time-travel restore 0561593f --bookmark x',
    'gh repo delete sayang-studio/Daymark --yes',
    'gh repo edit --visibility public',
    'sqlite3 data.db "DROP TABLE decks"',
  ])
    assert.ok(blocked(c), c);
});

test('lets daily work through', () => {
  for (const c of [
    'git push -u origin m47/after',
    'git push origin release-safety',
    'git push --force origin m47/after',
    'git branch -D m47/old',
    'rm -rf dist',
    'rm -rf node_modules apps/admin/dist',
    'rm -rf /private/tmp/claude-501/s/x/scratch',
    'rm -rf ./coverage',
    'npx wrangler deploy --var DAYMARK_BASE_URL:https://daymark.fobr.dk',
    'npx wrangler rollback',
    'npx wrangler secret put DAYMARK_UNSPLASH_KEY',
    'pnpm exec cf build && pnpm exec cf deploy --prebuilt --no-provision',
    'cf d1 migrations apply 0561593f --dir migrations',
    'cf workers secrets list --worker lelap-catalog',
    'cf d1 query 0561593f --sql "SELECT COUNT(*) FROM groups"',
    'cf d1 time-travel get 0561593f',
    'cf deploy --prebuilt\ngit branch --delete m47/old',
    'pnpm add -D cf',
    'grep -rn "cf workers delete" docs',
    'git log --oneline cf-cli -- delete.ts',
    'gh pr merge 108 --merge --delete-branch',
    'gh repo view',
    'git reset --hard origin/main',
    'grep -rn "drop table" packages/db',
  ])
    assert.equal(blocked(c), null, c);
});
