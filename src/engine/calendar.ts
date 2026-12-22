export const FOUNDED = 2024;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const doyOf = (day: number) => ((day % 365) + 365) % 365;
export const yearIndex = (day: number) => Math.floor(day / 365) + 1;
export const calYear = (day: number) => FOUNDED + Math.floor(day / 365);
export const dow = (day: number) => DOW[((day % 7) + 7) % 7];
export const dowLong = (day: number) => DOW_LONG[((day % 7) + 7) % 7];

export function monthDay(day: number): { month: number; date: number } {
  let d = doyOf(day);
  for (let m = 0; m < 12; m++) {
    if (d < MONTH_DAYS[m]) return { month: m, date: d + 1 };
    d -= MONTH_DAYS[m];
  }
  return { month: 11, date: 31 };
}

export const monthName = (day: number) => MONTHS[monthDay(day).month];

export function periodLabel(day: number): string {
  const { month, date } = monthDay(day);
  const part = date <= 10 ? 'Early' : date <= 20 ? 'Mid' : 'Late';
  return `${part} ${MONTHS[month]}`;
}

export const dateLabel = (day: number) => {
  const { month, date } = monthDay(day);
  return `${MONTHS[month]} ${date}`;
};

export const inHarvestSeason = (day: number, region: 'napa' | 'nz' = 'napa') => {
  const d = doyOf(day);
  return region === 'nz' ? d >= 18 && d < 140 : d >= 200 && d < 322;
};

export function turnLength(day: number, nzUnlocked = false): number {
  if (inHarvestSeason(day, 'napa') || (nzUnlocked && inHarvestSeason(day, 'nz'))) return 7;
  const d = doyOf(day);
  if (d < 200 && d + 28 > 200) return 200 - d;
  if (nzUnlocked && d < 18 && d + 28 > 18) return 18 - d;
  if (nzUnlocked && d >= 340 && d + 28 >= 365 + 18) return 365 + 18 - d;
  return 28;
}

export function seasonName(day: number, region: 'napa' | 'nz' = 'napa'): string {
  const d = region === 'nz' ? (doyOf(day) + 182) % 365 : doyOf(day);
  if (d < 60) return 'Dormant season';
  if (d < 150) return 'Budbreak & bloom';
  if (d < 200) return 'Summer canopy';
  if (d < 322) return 'Harvest season';
  return 'Post-harvest';
}
