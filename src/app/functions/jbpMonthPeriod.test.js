const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildJbpPeriods,
  findPeriodIndex,
  parseMonthReference,
} = require('./jbpMonthPeriod');

test('maps a March 2026 annual JBP through February 2027', () => {
  const result = buildJbpPeriods('2026-03-01', '2027-03-01', new Date('2026-08-19T00:00:00Z'));

  assert.equal(result.periods.length, 12);
  assert.deepEqual(result.years, [2026, 2027]);
  assert.equal(result.defaultYear, 2026);
  assert.deepEqual(result.periods[0], {
    slot: 1,
    year: 2026,
    calendarMonth: 3,
    monthKey: '2026-03',
  });
  assert.deepEqual(result.periods[11], {
    slot: 12,
    year: 2027,
    calendarMonth: 2,
    monthKey: '2027-02',
  });
});

test('opens 2027 automatically after the year changes', () => {
  const result = buildJbpPeriods('2026-03-01', '2027-03-01', new Date('2027-01-10T00:00:00Z'));

  assert.equal(result.defaultYear, 2027);
  assert.deepEqual(
    result.periods.filter((period) => period.year === 2027).map((period) => period.monthKey),
    ['2027-01', '2027-02'],
  );
});

test('uses the end month as an exclusive boundary', () => {
  const result = buildJbpPeriods('2026-03-01', '2026-06-01', new Date('2026-03-01T00:00:00Z'));

  assert.deepEqual(result.periods.map((period) => period.monthKey), [
    '2026-03',
    '2026-04',
    '2026-05',
  ]);
});

test('parses year and Portuguese month from fechamento reference', () => {
  assert.deepEqual(parseMonthReference({ mes_de_referencia: '2027/Fevereiro' }), {
    year: 2027,
    month: 2,
  });
  assert.deepEqual(parseMonthReference({ mes_de_referencia: 'Março/2026' }), {
    year: 2026,
    month: 3,
  });
});

test('keeps different years in different period positions', () => {
  const { periods } = buildJbpPeriods('2026-03-01', '2027-03-01');

  assert.equal(findPeriodIndex(periods, { year: 2026, month: 3 }), 0);
  assert.equal(findPeriodIndex(periods, { year: 2027, month: 2 }), 11);
  assert.equal(findPeriodIndex(periods, { year: 2027, month: 3 }), -1);
});

test('falls back to January through December when start month is missing', () => {
  const result = buildJbpPeriods('', '', new Date('2026-08-19T00:00:00Z'));

  assert.equal(result.usedFallback, true);
  assert.equal(result.periods[0].monthKey, '2026-01');
  assert.equal(result.periods[11].monthKey, '2026-12');
});
