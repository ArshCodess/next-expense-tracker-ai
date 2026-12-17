'use client';

import { useState } from 'react';
import type { Record } from '@/types/Record';
import RecordItem from './RecordItem';
import { useMonthStartPreference } from '@/contexts/MonthStartContext';
import {
  getSalaryCycleRange,
  getSalaryCycleRangeForMonth,
  isDateInRange,
} from '@/lib/monthCycle';

type HistoryFilter =
  | 'all'
  | 'current-month'
  | 'previous-month'
  | 'specific-month'
  | 'latest';

const filterOptions: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All records' },
  { value: 'current-month', label: 'This cycle' },
  { value: 'previous-month', label: 'Last cycle' },
  { value: 'specific-month', label: 'Choose cycle' },
  { value: 'latest', label: 'Latest N' },
];

const getCurrentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const RecordHistoryClient = ({ records }: { records: Record[] }) => {
  const { monthStartDay } = useMonthStartPreference();
  const [filter, setFilter] = useState<HistoryFilter>('current-month');
  const [month, setMonth] = useState(getCurrentMonth);
  const [limit, setLimit] = useState('10');

  const parsedLimit = Number(limit);
  const hasValidLimit = Number.isInteger(parsedLimit) && parsedLimit > 0;
  const currentCycle = getSalaryCycleRange(new Date(), monthStartDay);
  const previousCycle = getSalaryCycleRange(
    new Date(currentCycle.start.getTime() - 1),
    monthStartDay
  );
  const selectedMonth = month.split('-').map(Number);
  const selectedCycle =
    selectedMonth.length === 2 && selectedMonth.every(Number.isFinite)
      ? getSalaryCycleRangeForMonth(
          selectedMonth[0],
          selectedMonth[1] - 1,
          monthStartDay
        )
      : null;

  const filteredRecords = records.filter((record) => {
    if (filter === 'current-month') {
      return isDateInRange(record.date, currentCycle);
    }
    if (filter === 'previous-month') {
      return isDateInRange(record.date, previousCycle);
    }

    if (filter === 'specific-month') {
      return selectedCycle !== null && isDateInRange(record.date, selectedCycle);
    }

    return true;
  });

  const visibleRecords =
    filter === 'latest' && hasValidLimit
      ? filteredRecords.slice(0, parsedLimit)
      : filteredRecords;

  return (
    <section className='bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm p-4 sm:p-6 rounded-2xl shadow-xl border border-gray-100/50 dark:border-gray-700/50 hover:shadow-2xl'>
      <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6'>
        <div className='flex items-center gap-2 sm:gap-3'>
          <div className='w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 rounded-xl flex items-center justify-center shadow-lg'>
            <span className='text-white text-sm sm:text-lg'>📝</span>
          </div>
          <div>
            <h3 className='text-lg sm:text-xl font-bold bg-gradient-to-r from-gray-900 to-gray-600 dark:from-gray-100 dark:to-gray-300 bg-clip-text text-transparent'>
              Expense History
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
              Your spending timeline
            </p>
          </div>
        </div>

        <div className='flex flex-col gap-3 mb-5'>
          <div
            className='flex flex-wrap gap-2'
            role='group'
            aria-label='Filter expense history'
          >
            {filterOptions.map((option) => (
              <button
                key={option.value}
                type='button'
                aria-pressed={filter === option.value}
                onClick={() => setFilter(option.value)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${
                  filter === option.value
                    ? 'bg-emerald-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className='flex flex-wrap items-center gap-3'>
            {filter === 'specific-month' && (
              <>
                <label className='sr-only' htmlFor='record-history-month'>
                  Select month
                </label>
                <input
                  id='record-history-month'
                  type='month'
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                  className='rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-700 dark:text-gray-200'
                />
              </>
            )}

            {filter === 'latest' && (
              <div className='flex items-center gap-2'>
                <label
                  className='text-sm text-gray-600 dark:text-gray-300'
                  htmlFor='record-history-limit'
                >
                  Show latest
                </label>
                <input
                  id='record-history-limit'
                  type='number'
                  min='1'
                  step='1'
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                  className='w-20 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-700 dark:text-gray-200'
                />
                <span className='text-sm text-gray-600 dark:text-gray-300'>
                  records
                </span>
              </div>
            )}
            {!(filter === 'latest' && !hasValidLimit) && (
              <p className='text-sm text-gray-500 dark:text-gray-400 sm:ml-auto'>
                {visibleRecords.length}{' '}
                {visibleRecords.length === 1 ? 'record' : 'records'}
              </p>
            )}
          </div>
        </div>
      </div>

      {filter === 'latest' && !hasValidLimit ? (
        <p className='py-6 text-center text-sm text-gray-600 dark:text-gray-400'>
          Enter a number greater than zero to show records.
        </p>
      ) : visibleRecords.length === 0 ? (
        <p className='py-6 text-center text-sm text-gray-600 dark:text-gray-400'>
          No expense records found for this selection.
        </p>
      ) : (
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4'>
          {visibleRecords.map((record) => (
            <RecordItem key={record.id} record={record} />
          ))}
        </div>
      )}
    </section>
  );
};

export default RecordHistoryClient;
