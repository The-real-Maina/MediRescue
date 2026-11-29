const assert = require('node:assert/strict');
const test = require('node:test');

const { generateShiftDraft } = require('../services/shiftScheduler');

function createTeam(driverCount = 3, staffCount = 3) {
  return [
    ...Array.from({ length: driverCount }, (_, index) => ({
      id: index + 1,
      name: `Driver ${index + 1}`,
      role: 'driver'
    })),
    ...Array.from({ length: staffCount }, (_, index) => ({
      id: index + 101,
      name: `Staff ${index + 1}`,
      role: 'hospital_staff'
    }))
  ];
}

function makeDraft({ from, to, staff, approvedLeaves = [], previousNightStaffIds = [] }) {
  return generateShiftDraft({
    from,
    to,
    staff,
    approvedLeaves,
    previousNightStaffIds,
    historicalShiftCounts: {}
  });
}

test('fills each shift to the configured minimum when enough staff are available', () => {
  const { assignments, warnings } = makeDraft({
    from: '2026-12-01',
    to: '2026-12-01',
    staff: createTeam()
  });

  assert.equal(assignments.length, 6);
  assert.equal(warnings.length, 0);
  assert.equal(
    new Set(assignments.map((item) => `${item.staff_id}|${item.shift_date}`)).size,
    assignments.length
  );
});

test('does not assign a night-shift worker to the following day shift', () => {
  const { assignments } = makeDraft({
    from: '2026-12-01',
    to: '2026-12-02',
    staff: createTeam()
  });
  const nightWorkers = new Set(
    assignments
      .filter((item) => item.shift_date === '2026-12-01' && item.shift_type === 'night')
      .map((item) => item.staff_id)
  );
  const nextDayWorkers = assignments
    .filter((item) => item.shift_date === '2026-12-02' && item.shift_type === 'day')
    .map((item) => item.staff_id);

  assert.equal(nextDayWorkers.some((id) => nightWorkers.has(id)), false);
});

test('excludes approved leave and reports uncovered staffing requirements', () => {
  const { assignments, warnings } = makeDraft({
    from: '2026-12-01',
    to: '2026-12-01',
    staff: createTeam(2, 3),
    approvedLeaves: [{
      staff_id: 1,
      start_date: '2026-12-01',
      end_date: '2026-12-02'
    }]
  });

  assert.equal(assignments.some((item) => item.staff_id === 1), false);
  assert.ok(warnings.some(
    (warning) =>
      warning.role === 'driver' &&
      warning.shift_type === 'night' &&
      warning.missing > 0
  ));
});

test('respects a night shift from the day before the generated range', () => {
  const { assignments } = makeDraft({
    from: '2026-12-02',
    to: '2026-12-02',
    staff: createTeam(),
    previousNightStaffIds: [1, 101]
  });

  assert.equal(
    assignments.some(
      (item) =>
        [1, 101].includes(item.staff_id) &&
        item.shift_date === '2026-12-02' &&
        item.shift_type === 'day'
    ),
    false
  );
});
