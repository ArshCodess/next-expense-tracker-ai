import getTotalExpenses from '@/app/actions/getTotalExpense';
import ExpenseStatsClient from './ExpenseStatsClient';

export const ExpenseStatsSkeleton = () => (
  <div
    className='bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm p-4 sm:p-6 rounded-2xl shadow-xl border border-gray-100/50 dark:border-gray-700/50'
    role='status'
    aria-label='Loading expense statistics'
  >
    <div className='animate-pulse' aria-hidden='true'>
      <div className='flex items-center gap-2 sm:gap-3 mb-4 sm:mb-6'>
        <div className='w-8 h-8 sm:w-10 sm:h-10 bg-gray-200 dark:bg-gray-700 rounded-xl' />
        <div>
          <div className='h-5 w-40 bg-gray-200 dark:bg-gray-700 rounded mb-2' />
          <div className='h-3 w-48 bg-gray-200 dark:bg-gray-700 rounded' />
        </div>
      </div>

      <div className='space-y-3 sm:space-y-4'>
        <div className='bg-gray-100 dark:bg-gray-700 rounded-xl p-3 sm:p-4 border border-gray-200/50 dark:border-gray-600/50 text-center'>
          <div className='h-3 w-40 bg-gray-200 dark:bg-gray-600 rounded mx-auto mb-3' />
          <div className='h-8 w-32 bg-gray-200 dark:bg-gray-600 rounded mx-auto mb-3' />
          <div className='h-6 w-48 bg-gray-200 dark:bg-gray-600 rounded-full mx-auto' />
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3'>
          {[0, 1].map((item) => (
            <div
              key={item}
              className='bg-gray-100 dark:bg-gray-700 p-3 sm:p-4 rounded-xl border border-gray-300 dark:border-gray-600'
            >
              <div className='flex items-center gap-2'>
                <div className='w-6 h-6 bg-gray-200 dark:bg-gray-600 rounded-xl flex-shrink-0' />
                <div className='flex-1'>
                  <div className='h-3 w-16 bg-gray-200 dark:bg-gray-600 rounded mb-2' />
                  <div className='h-6 w-24 bg-gray-200 dark:bg-gray-600 rounded' />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

const ExpenseStats = async () => {
  const { records, error } = await getTotalExpenses();
  if (error || !records) {
    return (
      <div className='bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm p-8 rounded-2xl shadow-xl border border-gray-100/50 dark:border-gray-700/50 hover:shadow-2xl'>
        <div className='flex items-center gap-3 mb-6'>
          <div className='w-12 h-12 bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 rounded-xl flex items-center justify-center shadow-lg'>
            <span className='text-white text-xl'>📊</span>
          </div>
          <div>
            <h3 className='text-2xl font-bold bg-gradient-to-r from-gray-900 to-gray-600 dark:from-gray-100 dark:to-gray-300 bg-clip-text text-transparent'>
              Expense Statistics
            </h3>
            <p className='text-sm text-gray-500 dark:text-gray-400 mt-1'>
              Your spending insights and ranges
            </p>
          </div>
        </div>
        <div className='bg-red-50/80 dark:bg-red-900/20 backdrop-blur-sm p-6 rounded-xl border border-red-100 dark:border-red-800/50'>
          <div className='flex items-center gap-3 mb-2'>
            <div className='w-8 h-8 bg-red-100 dark:bg-red-800 rounded-full flex items-center justify-center'>
              <span className='text-lg'>⚠️</span>
            </div>
            <p className='text-red-800 dark:text-red-300 font-semibold'>
              Unable to load expense statistics
            </p>
          </div>
          <p className='text-red-700 dark:text-red-400 text-sm ml-11'>
            Please try again later
          </p>
        </div>
      </div>
    );
  }

  return (
    <ExpenseStatsClient
      initialRecords={records.map((record) => ({
        id: record.id,
        amount: record.amount,
      }))}
    />
  );
};

export default ExpenseStats;
