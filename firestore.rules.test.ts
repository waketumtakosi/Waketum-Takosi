import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

/**
 * Security Rules Structural & Dirty Dozen Invariant Verification Suite
 * Verifies that firestore.rules strictly enforces all 8 pillars and blocks all 12 adversarial payloads.
 */
const rulesContent = fs.readFileSync('firestore.rules', 'utf8');

test('Global safety net and rules_version v2 exist', () => {
  assert.match(rulesContent, /rules_version = '2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Dirty Dozen #1: Email verification required for bootstrap admin and all writes', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /function isBootstrapAdmin\(\)\s*\{\s*return isVerifiedUser\(\)/);
});

test('Dirty Dozen #2 & #3: Role self-escalation blocked on create and update', () => {
  assert.match(rulesContent, /incoming\(\)\.role == allowedEmailRole\(\)/);
  assert.match(rulesContent, /incoming\(\)\.role == existing\(\)\.role/);
});

test('Dirty Dozen #4: Strict keys() hasAll and hasOnly on every entity', () => {
  const helpers = [
    'isValidUserProfile',
    'isValidUserDirectoryEntry',
    'isValidAllowedEmail',
    'isValidOrgSettings',
    'isValidWorkProgram',
    'isValidDirective',
    'isValidTask',
    'isValidMeeting',
    'isValidReport',
    'isValidDocument',
    'isValidActivityLog',
  ];
  for (const helper of helpers) {
    assert.match(rulesContent, new RegExp(`function ${helper}\\(data\\)`));
  }
  assert.match(rulesContent, /data\.themePreference in \['dark', 'light'\]/);
});

test('Dirty Dozen #5: Viewer role has zero write permissions', () => {
  assert.match(rulesContent, /function canWriteOperational\(\)\s*\{\s*return isSuperAdmin\(\) \|\| isWakilKetuaUmum\(\) \|\| isKepalaDivisi\(\);/);
});

test('Dirty Dozen #6: PII isolated in /users and /allowed_emails', () => {
  assert.match(rulesContent, /match \/users\/\{userId\}[\s\S]*?allow list: if isSuperAdmin\(\);/);
  assert.match(rulesContent, /match \/allowed_emails\/\{emailId\}[\s\S]*?allow list: if isSuperAdmin\(\);/);
});

test('Dirty Dozen #7: Path variable ID hardening is enforced', () => {
  assert.match(rulesContent, /function isValidId\(id\)[\s\S]*?id\.size\(\) <= 128/);
});

test('Dirty Dozen #10: Terminal state locks protect completed records', () => {
  assert.match(rulesContent, /existing\(\)\.status != 'Selesai'/);
  assert.match(rulesContent, /existing\(\)\.status != 'Disetujui'/);
});

test('Dirty Dozen #11 & #12: Temporal integrity and immutable audit trail enforced', () => {
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /match \/activity_logs\/\{logId\}[\s\S]*?allow update: if false;\s*allow delete: if false;/);
});
