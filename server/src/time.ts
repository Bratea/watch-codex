const londonTimeZone = "Europe/London";

function getTimeZoneOffsetMs(timeZone: string, date: Date): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    timeZoneName: "shortOffset",
    hour: "2-digit"
  });
  const part = formatter.formatToParts(date).find((item) => item.type === "timeZoneName")?.value || "GMT";
  const match = part.match(/^GMT(?:(?<sign>[+-])(?<hours>\d{1,2})(?::(?<minutes>\d{2}))?)?$/);
  if (!match?.groups?.sign) {
    return 0;
  }
  const sign = match.groups.sign === "+" ? 1 : -1;
  const hours = Number(match.groups.hours || "0");
  const minutes = Number(match.groups.minutes || "0");
  return sign * (hours * 60 + minutes) * 60 * 1000;
}

function zonedWallTimeToUtc(timeZone: string, year: number, month: number, day: number, hour = 0): Date {
  const firstGuess = new Date(Date.UTC(year, month - 1, day, hour, 0, 0, 0));
  const firstOffset = getTimeZoneOffsetMs(timeZone, firstGuess);
  const secondGuess = new Date(firstGuess.getTime() - firstOffset);
  const secondOffset = getTimeZoneOffsetMs(timeZone, secondGuess);
  return new Date(firstGuess.getTime() - secondOffset);
}

function londonDateParts(date: Date): { year: number; month: number; day: number; weekday: number } {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: londonTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short"
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7
  };

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: weekdayMap[parts.weekday] || 1
  };
}

export function currentLondonWeekWindow(now = new Date()): { start: Date; resetAt: Date } {
  const parts = londonDateParts(now);
  const londonNoon = zonedWallTimeToUtc(londonTimeZone, parts.year, parts.month, parts.day, 12);
  londonNoon.setUTCDate(londonNoon.getUTCDate() - (parts.weekday - 1));

  const mondayParts = londonDateParts(londonNoon);
  const start = zonedWallTimeToUtc(londonTimeZone, mondayParts.year, mondayParts.month, mondayParts.day, 0);
  const nextMondayProbe = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000 + 12 * 60 * 60 * 1000);
  const nextParts = londonDateParts(nextMondayProbe);
  const resetAt = zonedWallTimeToUtc(londonTimeZone, nextParts.year, nextParts.month, nextParts.day, 0);

  return { start, resetAt };
}
