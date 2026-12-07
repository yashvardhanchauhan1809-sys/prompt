import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createReportsCsv,
  findDuplicateCandidate,
  isValidReport,
  nextReportId,
  priorityFor,
  priorityFromScore,
  priorityScore,
  rankHotspots,
  responseTarget,
  validReports,
} from '../triage.js';

function makeReport(overrides = {}) {
  return {
    id: 'CC-1042',
    title: 'Water leak near the entrance',
    category: 'Water',
    building: 'Science Centre',
    room: 'Main entrance',
    people: '6-25',
    disruption: 'medium',
    safety: false,
    description: 'Water is leaking by the entrance and the floor is slippery.',
    status: 'Open',
    createdAt: '2026-12-07T12:00:00.000Z',
    ...overrides,
  };
}

test('priority scoring applies the declared factors and caps at 100', () => {
  assert.equal(priorityScore(makeReport()), 38);
  assert.equal(priorityScore(makeReport({ safety: true })), 83);
  assert.equal(priorityScore(makeReport({
    category: 'Electrical',
    people: '100+',
    disruption: 'critical',
    safety: true,
  })), 100);
});

test('priority bands include their boundary values', () => {
  assert.deepEqual(
    [34, 35, 54, 55, 74, 75, 100].map(priorityFromScore),
    ['Low', 'Medium', 'Medium', 'High', 'High', 'Urgent', 'Urgent'],
  );
  assert.throws(() => priorityFromScore(Number.NaN), /finite number/);
});

test('unknown scoring inputs use conservative documented defaults', () => {
  assert.equal(priorityScore(makeReport({
    category: 'unrecognized',
    people: 'unrecognized',
    disruption: 'unrecognized',
  })), 17);
});

test('response targets match the resulting priority', () => {
  assert.equal(responseTarget(makeReport({ safety: true })), '1 hour');
  assert.equal(responseTarget(makeReport({ category: 'Electrical', people: '100+', disruption: 'high' })), '4 hours');
  assert.equal(responseTarget(makeReport()), '24 hours');
  assert.equal(responseTarget(makeReport({ category: 'Cleaning', people: '1-5', disruption: 'low' })), '72 hours');
});

test('location hotspots aggregate open report risk and ignore resolved reports', () => {
  const hotspots = rankHotspots([
    makeReport({ building: 'Science Centre' }),
    makeReport({ id: 'CC-1043', building: ' science centre ', safety: true }),
    makeReport({ id: 'CC-1044', building: 'Science Centre', status: 'Resolved' }),
    makeReport({ id: 'CC-1045', building: 'Library', category: 'Cleaning', people: '1-5', disruption: 'low' }),
  ]);
  assert.deepEqual(hotspots, [
    { building: 'Science Centre', reportCount: 2, safetyFlags: 1, priorityPoints: 121 },
    { building: 'Library', reportCount: 1, safetyFlags: 0, priorityPoints: 15 },
  ]);
  assert.deepEqual(rankHotspots([]), []);
});

test('stored reports require safe, bounded values and a valid timestamp', () => {
  const valid = makeReport();
  assert.equal(isValidReport(valid), true);
  assert.equal(isValidReport({ ...valid, status: 'Open" onmouseover="alert(1)' }), false);
  assert.equal(isValidReport({ ...valid, id: '<img src=x>' }), false);
  assert.equal(isValidReport({ ...valid, id: { toString: 'not callable' } }), false);
  assert.equal(isValidReport({ ...valid, createdAt: 'not-a-date' }), false);
  assert.deepEqual(validReports([valid, { ...valid, title: '   ' }, { ...valid, title: 'duplicate ID' }]), [valid]);
  assert.deepEqual(validReports(null), []);
});

test('duplicate suggestions require matching location and meaningful word overlap', () => {
  const existing = makeReport();
  const duplicate = makeReport({
    id: 'CC-2000',
    title: 'Leak by the main entrance',
    description: 'Water is leaking at the entrance; floor is slippery.',
  });
  assert.equal(findDuplicateCandidate(duplicate, [existing]), existing);
  assert.equal(findDuplicateCandidate({ ...duplicate, building: 'Library' }, [existing]), undefined);
  assert.equal(findDuplicateCandidate({ ...duplicate, room: 'Room 9' }, [existing]), undefined);
  assert.equal(findDuplicateCandidate(duplicate, [{ ...existing, status: 'Resolved' }]), undefined);
});

test('report IDs remain unique even when submissions share a timestamp', () => {
  assert.equal(nextReportId([{ id: 'CC-500' }], 500), 'CC-501');
  assert.equal(nextReportId([], 501), 'CC-501');
  assert.throws(() => nextReportId([], -1), /non-negative safe integer/);
});

test('CSV export quotes fields and neutralizes spreadsheet formulas', () => {
  const csv = createReportsCsv([makeReport({
    title: '=HYPERLINK("https://example.invalid","open")',
    description: '  +SUM(1,2)\nSecond line',
  })]);
  assert.match(csv, /^\uFEFF"ID","Title"/);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""open""\)"/);
  assert.match(csv, /"'  \+SUM\(1,2\)\nSecond line"/);
});
