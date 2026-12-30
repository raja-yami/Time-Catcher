export const MS_PER_MINUTE = 60_000;
export const WIB_TIME_ZONE = 'Asia/Jakarta';
export const WIB_OFFSET_MINUTES = 7 * 60;
export const DEMO_REFERENCE_NOW_ISO = '2027-01-11T01:00:00Z';

export function isoToEpochMin(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO timestamp: ${iso}`);
  }
  return Math.floor(ms / MS_PER_MINUTE);
}

export function wibToEpochMin(year, month, day, hour = 0, minute = 0) {
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return Math.floor(utcMs / MS_PER_MINUTE) - WIB_OFFSET_MINUTES;
}

export const DEMO_REFERENCE_NOW = isoToEpochMin(DEMO_REFERENCE_NOW_ISO);

export function getLiveReferenceNow(date = new Date()) {
  const ms = date instanceof Date ? date.getTime() : Number(date);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid date value for reference clock: ${date}`);
  }
  return Math.floor(ms / MS_PER_MINUTE);
}

export function getEffectiveReferenceNow(mode, injectedNow = undefined) {
  if (mode === 'demo') {
    return DEMO_REFERENCE_NOW;
  }
  if (injectedNow !== undefined && injectedNow !== null) {
    if (typeof injectedNow === 'string') {
      return isoToEpochMin(injectedNow);
    }
    if (injectedNow instanceof Date) {
      return getLiveReferenceNow(injectedNow);
    }
    if (!Number.isFinite(injectedNow)) {
      throw new Error(`Invalid referenceNow: ${injectedNow}`);
    }
    return Math.floor(injectedNow);
  }
  return getLiveReferenceNow();
}

function toDate(epochMinutes) {
  return new Date(epochMinutes * MS_PER_MINUTE);
}

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: WIB_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TIME_ZONE,
  weekday: 'short',
});

const monthFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TIME_ZONE,
  month: 'short',
});

const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TIME_ZONE,
  day: 'numeric',
});

const yearFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TIME_ZONE,
  year: 'numeric',
});

const longWeekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TIME_ZONE,
  weekday: 'long',
});

export function formatWibTime(epochMinutes) {
  const formatted = timeFormatter.format(toDate(epochMinutes));
  return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

export function formatWibTimeWithZone(epochMinutes) {
  return `${formatWibTime(epochMinutes)} WIB`;
}

export function formatWibShortDate(epochMinutes) {
  const date = toDate(epochMinutes);
  const weekday = weekdayFormatter.format(date);
  const month = monthFormatter.format(date);
  const day = dayFormatter.format(date);
  const year = yearFormatter.format(date);
  return `${weekday}, ${month} ${day}, ${year}`;
}

export function formatWibSlotDate(epochMinutes) {
  const date = toDate(epochMinutes);
  const weekday = weekdayFormatter.format(date);
  const month = monthFormatter.format(date);
  const day = dayFormatter.format(date);
  return `${weekday}, ${month} ${day}`;
}

export function formatWibDayName(epochMinutes) {
  return longWeekdayFormatter.format(toDate(epochMinutes));
}

const wibDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatWibDayKey(epochMinutes) {
  return wibDateKeyFormatter.format(toDate(epochMinutes));
}

export function formatDefaultSlotLabel(startMinutes) {
  const date = toDate(startMinutes);
  const weekday = weekdayFormatter.format(date);
  const hour = Number(formatWibTime(startMinutes).slice(0, 2));
  let period = 'evening';
  if (hour < 12) period = 'morning';
  else if (hour < 17) period = 'afternoon';
  return `${weekday} ${period}`;
}

export function formatWibDayHeading(epochMinutes, { referenceNow = null, isPersonal = false } = {}) {
  const base = formatWibSlotDate(epochMinutes);
  if (!isPersonal || referenceNow === null) {
    return base;
  }
  const slotKey = formatWibDayKey(epochMinutes);
  const todayKey = formatWibDayKey(referenceNow);
  if (slotKey === todayKey) return `Today · ${base}`;
  const tomorrowKey = formatWibDayKey(referenceNow + 24 * 60);
  if (slotKey === tomorrowKey) return `Tomorrow · ${base}`;
  return base;
}

export function formatDemoClockBanner(epochMinutes = DEMO_REFERENCE_NOW) {
  return `Demo · ${formatWibShortDate(epochMinutes)} · ${formatWibTimeWithZone(epochMinutes)}`;
}

export function formatWibRange(startMinutes, endMinutes) {
  return `${formatWibTime(startMinutes)}–${formatWibTime(endMinutes)}`;
}
