// Sample leave requests for previewing the Leave portal design. Shown only when the URL has ?demo-leaves
// (nothing is saved: approve / reject / cancel in demo mode change the in-memory list only).

const PEOPLE = [
  ['d-u1', 'Aarav Patel'], ['d-u2', 'Meera Joshi'], ['d-u3', 'Kabir Singh'], ['d-u4', 'Ananya Rao'],
  ['d-u5', 'Rohan Desai'], ['d-u6', 'Isha Kapoor'], ['d-u7', 'Vikram Nair'], ['d-u8', 'Sara Thomas'],
  ['d-u9', 'Dev Malhotra'], ['d-u10', 'Priya Iyer'],
];
const REVIEWERS = ['Naveena Shah', 'Hasti Mistry'];

// [person index (-1 = the signed-in user), type, custom?, start offset from today, length in days, status, reason, review note]
const SPEC = [
  [0, 'sick', false, -42, 2, 'approved', 'Viral fever, doctor advised rest.', null],
  [1, 'exam', false, -38, 1, 'approved', 'Final semester exam.', null],
  [2, 'trip', false, -35, 5, 'approved', 'Family trip to Goa, planned months ago.', 'Enjoy!'],
  [3, 'late coming', false, -30, 1, 'approved', 'Train delayed.', null],
  [4, 'emergency', false, -27, 1, 'approved', 'Family emergency at home.', null],
  [5, 'Wedding', true, -24, 3, 'approved', 'Sister’s wedding.', 'Congratulations!'],
  [6, 'half day', false, -21, 1, 'rejected', 'Personal errand.', 'Release day, please pick another date.'],
  [7, 'trip', false, -18, 4, 'rejected', 'Weekend getaway.', 'Overlaps the client launch.'],
  [8, 'sick', false, -15, 1, 'approved', 'Migraine.', null],
  [-1, 'half day', false, -12, 1, 'approved', 'Bank work in the morning.', null],
  [9, 'Interview', true, -10, 1, 'rejected', 'University interview.', 'Please re-apply with the exact time.'],
  [0, 'late coming', false, -7, 1, 'approved', 'Heavy rain, roads flooded.', null],
  [2, 'sick', false, -5, 3, 'approved', 'Food poisoning.', null],
  [3, 'exam', false, -3, 2, 'pending', 'Certification exam.', null],
  [-1, 'sick', false, -1, 2, 'approved', 'Cold and fever.', null],
  [4, 'trip', false, 0, 3, 'approved', 'Visiting grandparents.', null],
  [5, 'late coming', false, 0, 1, 'pending', 'Doctor appointment in the morning.', null],
  [6, 'emergency', false, 0, 1, 'pending', 'Pipe burst at home.', null],
  [7, 'half day', false, 2, 1, 'pending', 'Parent-teacher meeting.', null],
  [8, 'trip', false, 4, 6, 'pending', 'Himachal trek with friends.', null],
  [-1, 'Moving house', true, 6, 2, 'pending', 'Shifting to the new flat.', null],
  [9, 'exam', false, 8, 1, 'approved', 'Mid-term exam.', null],
  [1, 'sick', false, 9, 1, 'rejected', 'Dental surgery.', 'Please attach the appointment slip.'],
  [0, 'trip', false, 12, 5, 'pending', 'Year-end holiday.', null],
  [2, 'half day', false, 15, 1, 'approved', 'Passport appointment.', null],
  [3, 'Wedding', true, 18, 4, 'pending', 'Cousin’s wedding in Jaipur.', null],
  [-1, 'trip', false, 22, 3, 'rejected', 'Long weekend trip.', 'Sprint demo that week.'],
  [5, 'exam', false, 26, 2, 'pending', 'Board practical exam.', null],
  [7, 'sick', false, 30, 1, 'approved', 'Minor surgery follow-up.', null],
  [9, 'emergency', false, 35, 2, 'rejected', 'Travel for a family matter.', 'Talk to me first, we can work something out.'],
];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shifted = (days) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + days); return d; };

export function isLeaveDemo() {
  if (typeof window === 'undefined') return false;
  try { return new URLSearchParams(window.location.search).has('demo-leaves'); } catch { return false; }
}

export function buildDemoLeaves(me = {}) {
  return SPEC.map(([who, type, custom, offset, length, status, reason, note], i) => {
    const [user_id, employee_name] = who === -1 ? [me.id || 'd-me', me.full_name || me.email || 'You'] : PEOPLE[who];
    const single = length === 1;
    return {
      id: `demo-${i + 1}`,
      user_id,
      employee_name,
      leave_type: type,
      is_custom: custom,
      duration: single ? 'single' : 'multi',
      start_date: ymd(shifted(offset)),
      end_date: ymd(shifted(offset + length - 1)),
      days: length,
      reason,
      status,
      reviewed_by_name: status === 'pending' ? null : REVIEWERS[i % REVIEWERS.length],
      review_note: note,
    };
  });
}
