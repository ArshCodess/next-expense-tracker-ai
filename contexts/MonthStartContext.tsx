'use client';

import { useAuth } from '@clerk/nextjs';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

interface MonthStartContextValue {
  monthStartDay: number;
  isLoaded: boolean;
  isSignedIn: boolean;
  error: string | null;
  saveMonthStartDay: (day: number) => Promise<void>;
}

const MonthStartContext = createContext<MonthStartContextValue | null>(null);

export function MonthStartProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const [monthStartDay, setMonthStartDay] = useState(1);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoaded) return;

    if (!isSignedIn) {
      setMonthStartDay(1);
      setError(null);
      setIsLoaded(true);
      return;
    }

    const controller = new AbortController();
    setIsLoaded(false);
    setError(null);

    const loadPreference = async () => {
      try {
        const response = await fetch('/api/user-settings', {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error('Unable to load salary-cycle preference.');
        }
        const result: unknown = await response.json();
        if (
          typeof result !== 'object' ||
          result === null ||
          !('monthStartDay' in result) ||
          typeof result.monthStartDay !== 'number' ||
          !Number.isInteger(result.monthStartDay) ||
          result.monthStartDay < 1 ||
          result.monthStartDay > 31
        ) {
          throw new Error('The saved salary-cycle preference is invalid.');
        }
        setMonthStartDay(result.monthStartDay);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Unable to load salary-cycle preference:', loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Unable to load salary-cycle preference.'
        );
      } finally {
        if (!controller.signal.aborted) setIsLoaded(true);
      }
    };

    void loadPreference();
    return () => controller.abort();
  }, [authLoaded, isSignedIn]);

  const saveMonthStartDay = useCallback(
    async (day: number) => {
      if (!isSignedIn) throw new Error('Sign in to save this preference.');
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        throw new Error('Choose a day from 1 to 31.');
      }

      setError(null);
      const response = await fetch('/api/user-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monthStartDay: day }),
      });
      if (!response.ok) {
        const result: unknown = await response.json();
        const message =
          typeof result === 'object' &&
          result !== null &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to save salary-cycle preference.';
        throw new Error(message);
      }

      setMonthStartDay(day);
    },
    [isSignedIn]
  );

  return (
    <MonthStartContext.Provider
      value={{ monthStartDay, isLoaded, isSignedIn: Boolean(isSignedIn), error, saveMonthStartDay }}
    >
      {children}
    </MonthStartContext.Provider>
  );
}

export function useMonthStartPreference() {
  const context = useContext(MonthStartContext);
  if (!context) {
    throw new Error(
      'useMonthStartPreference must be used within MonthStartProvider.'
    );
  }
  return context;
}
