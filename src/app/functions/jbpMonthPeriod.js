const MONTHS = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

function buildJbpPeriods(startValue, endValue, currentDate = new Date()) {
  const parsedStart = parseDateParts(startValue);
  const parsedEnd = parseDateParts(endValue);
  const currentYear = currentDate.getUTCFullYear();
  const usedFallback = !parsedStart;
  const start = parsedStart || { year: currentYear, month: 1 };
  const durationMonths = parsedEnd ? monthDifference(start, parsedEnd) : 12;
  const hasValidEnd = durationMonths > 0;
  const slotCount = hasValidEnd ? Math.min(durationMonths, 12) : 12;

  const periods = Array.from({ length: slotCount }, (_, index) => {
    const date = addMonths(start, index);
    return {
      slot: index + 1,
      year: date.year,
      calendarMonth: date.month,
      monthKey: formatMonthKey(date),
    };
  });
  const years = [...new Set(periods.map((period) => period.year))];
  const defaultYear = years.includes(currentYear)
    ? currentYear
    : currentYear < years[0]
      ? years[0]
      : years[years.length - 1];

  return {
    periods,
    years,
    defaultYear,
    usedFallback,
    start,
    end: parsedEnd,
    durationMonths: hasValidEnd ? durationMonths : null,
    endDateInvalid: Boolean(parsedEnd && !hasValidEnd),
    exceedsAvailableSlots: durationMonths > 12,
  };
}

function parseMonthReference(properties = {}) {
  const raw = properties.mes_de_referencia;
  if (raw) {
    const normalized = normalize(String(raw));
    const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
    let year = null;
    let month = null;

    for (const token of tokens) {
      if (/^(19|20)\d{2}$/.test(token)) {
        year = Number(token);
        continue;
      }
      if (MONTHS[token]) {
        month = MONTHS[token];
        continue;
      }
      const numeric = Number(token);
      if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) month = numeric;
    }
    if (month) return { year, month };
  }

  return parseDateParts(properties.data_inicio);
}

function findPeriodIndex(periods, reference, allowMonthOnly = false) {
  if (!reference) return -1;
  if (reference.year) {
    const exactIndex = periods.findIndex(
      (period) => period.year === reference.year && period.calendarMonth === reference.month,
    );
    if (exactIndex >= 0 || !allowMonthOnly) return exactIndex;
  }
  return periods.findIndex((period) => period.calendarMonth === reference.month);
}

function parseDateParts(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) return { year, month };
  }

  const timestamp = /^\d{11,}$/.test(text) ? Number(text) : Date.parse(text);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

function addMonths(date, offset) {
  const absoluteMonth = date.year * 12 + date.month - 1 + offset;
  return {
    year: Math.floor(absoluteMonth / 12),
    month: (absoluteMonth % 12) + 1,
  };
}

function monthDifference(start, end) {
  return (end.year - start.year) * 12 + end.month - start.month;
}

function formatMonthKey(date) {
  return `${date.year}-${String(date.month).padStart(2, '0')}`;
}

function normalize(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

module.exports = {
  buildJbpPeriods,
  findPeriodIndex,
  parseDateParts,
  parseMonthReference,
};
