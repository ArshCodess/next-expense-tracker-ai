'use client';

import { useEffect, useState } from 'react';
import { subscribeToExpenseRecordChanges } from '@/lib/expenseRecordEvents';

interface ExpenseStatRecord {
  id: string;
  amount: number;
}

export default function ExpenseStatsClient({
  initialRecords,
}: {
  initialRecords: ExpenseStatRecord[];
}) {
  const [records, setRecords] = useState(initialRecords);

  useEffect(() => {
    setRecords(initialRecords);
    return subscribeToExpenseRecordChanges(({ type, record }) => {
      setRecords((current) => {
        if (type === 'added') {
          if (current.some((item) => item.id === record.id)) return current;
          return [...current, { id: record.id, amount: record.amount }];
        }
        return current.filter((item) => item.id !== record.id);
      });
    });
  }, [initialRecords]);

  const total = records.reduce((sum, record) => sum + record.amount, 0);
  const count = records.filter((record) => record.amount > 0).length;
  const average = total / Math.max(count, 1);
  const amounts = records.map((record) => record.amount);
  const highest = amounts.length ? Math.max(...amounts) : 0;
  const lowest = amounts.length ? Math.min(...amounts) : 0;

  return (
    <div className='bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm p-4 sm:p-6 rounded-2xl shadow-xl border border-gray-100/50 dark:border-gray-700/50 hover:shadow-2xl'>
      <div className='flex items-center gap-2 sm:gap-3 mb-4 sm:mb-6'>
        <div className='w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 rounded-xl flex items-center justify-center shadow-lg'>
          <span className='text-white text-sm sm:text-lg'>📊</span>
        </div>
        <div>
          <h3 className='text-lg sm:text-xl font-bold text-gray-900 dark:text-gray-100'>
            Expense Statistics
          </h3>
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-0.5'>
            Your spending insights and ranges
          </p>
        </div>
      </div>

      <div className='space-y-3 sm:space-y-4'>
        <div className='bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 rounded-xl p-3 sm:p-4 border border-gray-200/50 dark:border-gray-600/50'>
          <div className='text-center'>
            <p className='text-xs font-medium text-gray-600 dark:text-gray-300 mb-2 tracking-wide uppercase'>
              Average Daily Spending
            </p>
            <div className='text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2'>
              ₹{average.toFixed(2)}
            </div>
            <div className='inline-flex items-center gap-2 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 px-2 py-1 rounded-full text-xs font-medium'>
              <span className='w-1.5 h-1.5 bg-emerald-500 dark:bg-emerald-400 rounded-full'></span>
              Based on {count} days with expenses
            </div>
          </div>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3'>
          <div className='bg-red-50/80 dark:bg-red-900/20 backdrop-blur-sm p-3 sm:p-4 rounded-xl border border-red-100 dark:border-red-800/50 hover:bg-red-50 dark:hover:bg-red-900/30'>
            <div className='flex items-center gap-2'>
              <div className='w-6 h-6 bg-red-100 dark:bg-red-800 rounded-xl flex items-center justify-center flex-shrink-0'>
                <span className='text-sm leading-none text-red-600 dark:text-red-300 font-bold'>
                  ↑
                </span>
              </div>
              <div className='flex-1'>
                <h4 className='font-bold text-gray-900 dark:text-gray-100 text-xs mb-0.5'>
                  Highest
                </h4>
                <p className='text-lg font-bold text-red-600 dark:text-red-300'>
                  ₹{highest}
                </p>
              </div>
            </div>
          </div>

          <div className='bg-green-50/80 dark:bg-green-900/20 backdrop-blur-sm p-3 sm:p-4 rounded-xl border border-green-100 dark:border-green-800/50 hover:bg-green-50 dark:hover:bg-green-900/30'>
            <div className='flex items-center gap-2'>
              <div className='w-6 h-6 bg-green-100 dark:bg-green-800 rounded-xl flex items-center justify-center flex-shrink-0'>
                <span className='text-sm leading-none text-green-600 dark:text-green-300 font-bold'>
                  ↓
                </span>
              </div>
              <div className='flex-1'>
                <h4 className='font-bold text-gray-900 dark:text-gray-100 text-xs mb-0.5'>
                  Lowest
                </h4>
                <p className='text-lg font-bold text-green-600 dark:text-green-300'>
                  ₹{lowest}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
