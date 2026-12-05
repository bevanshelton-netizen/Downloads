import fs from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('./', import.meta.url);
const html = fs.readFileSync(new URL('index.html', root), 'utf8');
const data = JSON.parse(fs.readFileSync(new URL('portfolio-status.json', root), 'utf8'));
const allowed = new Set(['DEPLOYED', 'PARTIAL', 'BUILDING', 'BLOCKED', 'PLANNED']);

assert.equal(data.snapshot_date, '2026-12-05');
assert.ok(data.snapshot_version, 'snapshot version is required');
assert.ok(Array.isArray(data.projects) && data.projects.length >= 10, 'portfolio projects are required');
assert.ok(html.includes('fetch("./portfolio-status.json"'), 'dashboard must load the evidence snapshot');
assert.ok(html.includes('Evidence boundary'), 'dashboard must disclose the verification boundary');
assert.ok(html.includes('Save local edits'), 'local-only save must be explicit');
assert.ok(html.includes('NODE01'), 'NODE01 software platform must be named');
assert.ok(!html.includes('ISN-01'), 'do not describe NODE01 as a physical server');
assert.ok(!html.includes('Ubuntu'), 'independent Ubuntu initiatives must not appear in the IZAKHONO portfolio');
assert.ok(!html.includes('x.progress'), 'unverified progress percentages must not be displayed');

const ids = new Set();
const priorities = new Set();
for (const project of data.projects) {
  assert.ok(project.id && !ids.has(project.id), 'project IDs must be unique');
  assert.ok(Number.isInteger(project.priority) && !priorities.has(project.priority), 'priorities must be unique integers');
  assert.ok(allowed.has(project.status), 'project status must be evidence-based');
  assert.ok(project.name && project.group && project.evidence && project.next, 'each project needs evidence and next action');
  ids.add(project.id);
  priorities.add(project.priority);
}
assert.ok(data.projects.some(x => x.name === 'FAISReady'));
assert.ok(data.projects.some(x => x.name === 'DOXA-SURE'));
assert.ok(data.projects.some(x => x.name === 'KORA Network'));
assert.ok(data.projects.some(x => x.name === 'IZAKHONO Command Centre'));
assert.ok(data.projects.some(x => x.name === 'IZAKHONO Portfolio Watch'));
const readme = fs.readFileSync(new URL('README.md', root), 'utf8');
assert.ok(readme.includes('127.0.0.1:18103'), 'owner runtime must remain loopback-only');
assert.ok(readme.includes('Alpha build success is not a production deployment'), 'deployment boundary must remain explicit');
assert.ok(!data.projects.some(x => /Ubuntu/i.test(x.name)));

const catalogue = JSON.parse(fs.readFileSync(new URL('../../portfolio/businesses/businesses.json', root), 'utf8'));
const portfolioIndex = fs.readFileSync(new URL('../../portfolio/command-center/index.html', root), 'utf8');
assert.equal(catalogue.businesses.length, 54, 'IZAKHONO catalogue must contain 54 ventures after independent Ubuntu ventures are excluded');
assert.ok(!catalogue.businesses.some(x => /Ubuntu/i.test(x.name + ' ' + x.offer)), 'Ubuntu ventures must remain outside IZAKHONO');
assert.ok(portfolioIndex.includes('54 BUSINESSES.'), 'portfolio catalogue headline must match its 54 records');
console.log('COMMAND_CENTRE_PORTFOLIO_SNAPSHOT=PASS');
console.log('COMMAND_CENTRE_SEPARATION=PASS');
console.log('COMMAND_CENTRE_EVIDENCE_BOUNDARY=PASS');
