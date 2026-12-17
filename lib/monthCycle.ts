export interface DateRange {
  start: Date;
  end: Date;
}

const getStartForMonth = (
  year: number,
  month: number,
  startDay: number
): Date => {
  const normalizedDay = Math.min(31, Math.max(1, Math.trunc(startDay)));
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(normalizedDay, lastDay));
};

export const getSalaryCycleRange = (
  referenceDate: Date,
  startDay: number
): DateRange => {
  const currentMonthStart = getStartForMonth(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    startDay
  );
  const start =
    referenceDate >= currentMonthStart
      ? currentMonthStart
      : getStartForMonth(
          referenceDate.getFullYear(),
          referenceDate.getMonth() - 1,
          startDay
        );
  const end = getStartForMonth(
    start.getFullYear(),
    start.getMonth() + 1,
    startDay
  );

  return { start, end };
};

export const getSalaryCycleRangeForMonth = (
  year: number,
  month: number,
  startDay: number
): DateRange => ({
  start: getStartForMonth(year, month, startDay),
  end: getStartForMonth(year, month + 1, startDay),
});

export const isDateInRange = (date: Date | string | number, range: DateRange) => {
  const value = new Date(date);
  return (
    !Number.isNaN(value.getTime()) &&
    value >= range.start &&
    value < range.end
  );
};

export const isInCurrentSalaryCycle = (
  date: Date | string | number,
  startDay: number,
  referenceDate = new Date()
) => isDateInRange(date, getSalaryCycleRange(referenceDate, startDay));
