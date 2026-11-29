const SHIFT_REQUIREMENTS = [
  { shift_type: 'day', role: 'driver', required: 2 },
  { shift_type: 'day', role: 'hospital_staff', required: 2 },
  { shift_type: 'night', role: 'driver', required: 1 },
  { shift_type: 'night', role: 'hospital_staff', required: 1 }
];

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0')
  ].join('-');
}

function dateRange(from, to) {
  const dates = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

function generateShiftDraft({
  from,
  to,
  staff,
  approvedLeaves,
  previousNightStaffIds,
  historicalShiftCounts
}) {
  const dates = dateRange(from, to);
  const previousNight = new Set(previousNightStaffIds.map(Number));
  const scheduledCounts = new Map(staff.map((person) => [Number(person.id), 0]));
  const historicalCounts = new Map(
    Object.entries(historicalShiftCounts).map(([id, count]) => [
      Number(id),
      Number(count) || 0
    ])
  );
  const lastShiftByStaffAndDate = new Map();
  const assignments = [];
  const warnings = [];

  for (const date of dates) {
    const assignedToday = new Set();
    const dayOrdinal = Math.floor(
      new Date(`${date}T00:00:00.000Z`).getTime() / 86400000
    );

    for (const requirement of SHIFT_REQUIREMENTS) {
      const candidates = staff
        .filter((person) => {
          if (person.role !== requirement.role) return false;
          const staffId = Number(person.id);
          if (assignedToday.has(staffId)) return false;

          const onApprovedLeave = approvedLeaves.some(
            (leave) =>
              Number(leave.staff_id) === staffId &&
              leave.start_date <= date &&
              leave.end_date >= date
          );
          if (onApprovedLeave) return false;

          if (requirement.shift_type === 'day') {
            const previousDate = addDays(date, -1);
            const previousShift =
              lastShiftByStaffAndDate.get(`${staffId}|${previousDate}`) ||
              (date === from && previousNight.has(staffId) ? 'night' : null);
            if (previousShift === 'night') return false;
          }

          return true;
        })
        .sort((left, right) => {
          const leftId = Number(left.id);
          const rightId = Number(right.id);
          return (
            scheduledCounts.get(leftId) - scheduledCounts.get(rightId) ||
            (historicalCounts.get(leftId) || 0) -
              (historicalCounts.get(rightId) || 0) ||
            ((leftId + dayOrdinal) % 100000) -
              ((rightId + dayOrdinal) % 100000)
          );
        });

      const selected = candidates.slice(0, requirement.required);
      for (const person of selected) {
        const staffId = Number(person.id);
        assignedToday.add(staffId);
        scheduledCounts.set(staffId, scheduledCounts.get(staffId) + 1);
        lastShiftByStaffAndDate.set(
          `${staffId}|${date}`,
          requirement.shift_type
        );
        assignments.push({
          staff_id: staffId,
          staff_name: person.name,
          role: person.role,
          shift_date: date,
          shift_type: requirement.shift_type
        });
      }

      if (selected.length < requirement.required) {
        warnings.push({
          date,
          shift_type: requirement.shift_type,
          role: requirement.role,
          required: requirement.required,
          assigned: selected.length,
          missing: requirement.required - selected.length
        });
      }
    }
  }

  return { assignments, warnings };
}

module.exports = { generateShiftDraft, SHIFT_REQUIREMENTS };
