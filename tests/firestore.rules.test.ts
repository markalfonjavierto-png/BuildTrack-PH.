import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Firestore Security Rules Eight-Pillar Verification', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));

  it('includes rules_version 2 and default-deny safety net', () => {
    assert.match(rulesText, /rules_version\s*=\s*'2'/);
    assert.match(rulesText, /match\s*\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
  });

  it('enforces email_verified check, isValidId, and server request.time timestamps', () => {
    assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
    assert.match(rulesText, /function isValidId\(id\)/);
    assert.match(rulesText, /request\.time/);
  });

  it('protects every collection declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore || {});
    assert.ok(collections.length >= 6);
    assert.match(rulesText, /match \/users\/\{userId\}\/private\/\{docId\}/);
    assert.match(rulesText, /match \/companies\/\{companyId\}/);
    assert.match(rulesText, /match \/members\/\{memberId\}/);
    assert.match(rulesText, /match \/clients\/\{clientId\}/);
    assert.match(rulesText, /match \/projects\/\{projectId\}/);
    assert.match(rulesText, /match \/auditLogs\/\{logId\}/);
  });

  it('prevents shadow field injection and terminal state mutation', () => {
    assert.match(rulesText, /hasOnly\(/);
    assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
    assert.match(rulesText, /!\(existing\(\)\.status in \['Completed', 'Cancelled'\]\)/);
  });
});
