'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import type { Html5Qrcode } from 'html5-qrcode';
import jsQR from 'jsqr';
import { expenseCategories } from '@/lib/expenseCategories';
import { dispatchExpenseRecordChange } from '@/lib/expenseRecordEvents';

type DeviceOS = 'Android' | 'iOS' | 'Desktop';
type Screen = 'scan' | 'details' | 'error' | 'success' | 'failed';

interface UpiPayment {
  pa: string;
  pn: string;
  mc: string;
  params: URLSearchParams;
}

interface TransactionData {
  id: string;
  text: string;
  amount: number;
  category: string;
  date: string;
}

interface PendingTransaction {
  transaction: TransactionData;
  payeeName: string;
  upiId: string;
  createdAt: number;
  saveError?: boolean;
}

const pendingStorageKey = 'pending_upi_txn';
const inputClassName =
  'w-full px-3 py-2.5 bg-white/70 dark:bg-gray-800/70 border-2 border-gray-200/80 dark:border-gray-600/80 rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 text-gray-900 dark:text-gray-100 text-sm shadow-sm transition-all';
const primaryButtonClassName =
  'w-full rounded-xl bg-gradient-to-r from-emerald-600 via-green-500 to-teal-500 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60';

const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const parseUpiPayment = (rawValue: string): UpiPayment => {
  let url: URL;
  try {
    url = new URL(rawValue.trim());
  } catch {
    throw new Error('This QR code is not a valid UPI payment link.');
  }

  if (
    url.protocol !== 'upi:' ||
    (url.hostname.toLowerCase() !== 'pay' &&
      url.pathname.toLowerCase() !== '/pay')
  ) {
    throw new Error('This QR code is not a UPI payment QR code.');
  }

  const params = new URLSearchParams(url.search);
  const pa = params.get('pa')?.trim() ?? '';
  if (!pa || !pa.includes('@') || /\s/.test(pa)) {
    throw new Error('The UPI QR code does not contain a valid UPI ID.');
  }

  return {
    pa,
    pn: params.get('pn')?.trim() ?? '',
    mc: params.get('mc')?.trim() ?? '',
    params,
  };
};

const getPendingTransaction = (): PendingTransaction | null => {
  try {
    const stored = localStorage.getItem(pendingStorageKey);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value !== 'object' ||
      value === null ||
      !('transaction' in value) ||
      !('payeeName' in value) ||
      !('upiId' in value) ||
      !('createdAt' in value) ||
      typeof value.payeeName !== 'string' ||
      typeof value.upiId !== 'string' ||
      typeof value.createdAt !== 'number' ||
      typeof value.transaction !== 'object' ||
      value.transaction === null
    ) {
      localStorage.removeItem(pendingStorageKey);
      return null;
    }
    const transaction = value.transaction as Record<string, unknown>;
    if (
      typeof transaction.id !== 'string' ||
      typeof transaction.text !== 'string' ||
      typeof transaction.amount !== 'number' ||
      typeof transaction.category !== 'string' ||
      typeof transaction.date !== 'string' ||
      !Number.isFinite(transaction.amount)
    ) {
      localStorage.removeItem(pendingStorageKey);
      return null;
    }

    return {
      transaction: {
        id: transaction.id,
        text: transaction.text,
        amount: transaction.amount,
        category: transaction.category,
        date: transaction.date,
      },
      payeeName: value.payeeName,
      upiId: value.upiId,
      createdAt: value.createdAt,
      saveError: 'saveError' in value && value.saveError === true,
    };
  } catch (error) {
    console.error('Unable to read pending UPI transaction:', error);
    localStorage.removeItem(pendingStorageKey);
    return null;
  }
};

const getDeviceOS = (): DeviceOS => {
  const agent = navigator.userAgent;
  if (/android/i.test(agent)) return 'Android';
  if (/iPad|iPhone|iPod/i.test(agent)) return 'iOS';
  return 'Desktop';
};

const decodeQrFromImage = async (file: File): Promise<string | null> => {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();

    const scale = Math.min(
      1,
      2200 / Math.max(image.naturalWidth, image.naturalHeight)
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      throw new Error('Your browser could not process this QR image.');
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    return (
      jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      })?.data ?? null
    );
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
};

export default function UpiScanPay() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const decodedTextHandledRef = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>('scan');
  const [deviceOS, setDeviceOS] = useState<DeviceOS>('Desktop');
  const [isStartingScanner, setIsStartingScanner] = useState(false);
  const [isImageScanning, setIsImageScanning] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const [payment, setPayment] = useState<UpiPayment | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Other');
  const [date, setDate] = useState(localDate);
  const [notice, setNotice] = useState('');
  const [pendingReturn, setPendingReturn] = useState<PendingTransaction | null>(
    null
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isPayeeCopied, setIsPayeeCopied] = useState(false);

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    scannerRef.current = null;
    try {
      if (scanner.isScanning) await scanner.stop();
    } catch (error) {
      console.error('Unable to stop the UPI QR scanner:', error);
    } finally {
      try {
        scanner.clear();
      } catch (error) {
        console.error('Unable to clear the UPI QR scanner:', error);
      }
    }
  }, []);

  useEffect(() => {
    setDeviceOS(getDeviceOS());
  }, []);

  const handleDecodedText = useCallback(
    async (decodedText: string) => {
      if (decodedTextHandledRef.current) return;
      decodedTextHandledRef.current = true;
      await stopScanner();
      try {
        const parsedPayment = parseUpiPayment(decodedText);
        setPayment(parsedPayment);
        setAmount(parsedPayment.params.get('am') ?? '');
        setDescription(
          parsedPayment.params.get('tn') ??
            (parsedPayment.pn ? `Payment to ${parsedPayment.pn}` : '')
        );
        setCategory('Other');
        setDate(localDate());
        setNotice('');
        setScreen('details');
      } catch (error) {
        setScannerError(
          error instanceof Error ? error.message : 'Unable to read this QR code.'
        );
        setScreen('error');
      }
    },
    [stopScanner]
  );

  useEffect(() => {
    if (!isOpen || screen !== 'scan') return;

    let cancelled = false;
    let activeScanner: Html5Qrcode | null = null;
    let frameId: number | null = null;
    let lastFrameScanAt = 0;
    let frameDecodeErrorReported = false;
    const frameCanvas = document.createElement('canvas');
    const frameContext = frameCanvas.getContext('2d', {
      willReadFrequently: true,
    });
    setIsStartingScanner(true);
    setScannerError('');

    const startScanner = async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
          'html5-qrcode'
        );
        if (cancelled) return;
        const scanner = new Html5Qrcode('upi-qr-reader', {
          verbose: false,
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        });
        activeScanner = scanner;
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
          },
          async (decodedText) => {
            if (cancelled) return;
            await handleDecodedText(decodedText);
          },
          () => undefined
        );
        const scanCameraFrame = () => {
          if (cancelled) return;
          const now = performance.now();
          if (
            frameContext &&
            now - lastFrameScanAt >= 300
          ) {
            lastFrameScanAt = now;
            const video =
              document.querySelector<HTMLVideoElement>(
                '#upi-qr-reader video'
              );
            if (
              video &&
              video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
              video.videoWidth > 0 &&
              video.videoHeight > 0
            ) {
              const scale = Math.min(1, 1280 / video.videoWidth);
              const width = Math.max(1, Math.round(video.videoWidth * scale));
              const height = Math.max(1, Math.round(video.videoHeight * scale));
              if (frameCanvas.width !== width || frameCanvas.height !== height) {
                frameCanvas.width = width;
                frameCanvas.height = height;
              }
              try {
                frameContext.drawImage(video, 0, 0, width, height);
                const imageData = frameContext.getImageData(
                  0,
                  0,
                  width,
                  height
                );
                const decoded = jsQR(
                  imageData.data,
                  width,
                  height,
                  { inversionAttempts: 'attemptBoth' }
                );
                if (decoded) {
                  void handleDecodedText(decoded.data);
                  return;
                }
              } catch (error) {
                if (!frameDecodeErrorReported) {
                  frameDecodeErrorReported = true;
                  console.error('Unable to decode a live camera frame:', error);
                }
              }
            }
          }
          frameId = window.requestAnimationFrame(scanCameraFrame);
        };
        frameId = window.requestAnimationFrame(scanCameraFrame);
        if (cancelled) {
          try {
            if (scanner.isScanning) await scanner.stop();
          } catch (error) {
            console.error('Unable to stop the UPI QR scanner:', error);
          } finally {
            try {
              scanner.clear();
            } catch (error) {
              console.error('Unable to clear the UPI QR scanner:', error);
            }
          }
        }
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message.toLowerCase() : '';
        setScannerError(
          message.includes('permission') || message.includes('denied')
            ? 'Camera access was denied. Allow camera access in your browser settings and try again.'
            : message.includes('notfound') || message.includes('no camera')
              ? 'No camera was found on this device.'
              : 'The camera could not be started. Use a supported browser over HTTPS and allow camera access.'
        );
        setScreen('error');
        if (activeScanner) await stopScanner();
      } finally {
        if (!cancelled) setIsStartingScanner(false);
      }
    };

    void startScanner();
    return () => {
      cancelled = true;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      void stopScanner();
    };
  }, [handleDecodedText, isOpen, screen, stopScanner]);

  useEffect(() => {
    let wasHidden = false;
    const showReturnConfirmation = () => {
      if (document.visibilityState === 'hidden') {
        wasHidden = true;
        return;
      }
      if (document.visibilityState !== 'visible' || !wasHidden) return;
      wasHidden = false;
      const pending = getPendingTransaction();
      if (!pending) return;
      setPendingReturn(pending);
      if (pending.saveError) {
        setNotice('The pending transaction could not be saved. Retry to synchronize it.');
        setScreen('error');
      }
    };

    const pending = getPendingTransaction();
    if (pending && Date.now() - pending.createdAt > 1500) {
      setPendingReturn(pending);
    }
    document.addEventListener('visibilitychange', showReturnConfirmation);
    return () =>
      document.removeEventListener('visibilitychange', showReturnConfirmation);
  }, []);

  const handleImageScan = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsImageScanning(true);
    decodedTextHandledRef.current = false;
    setScannerError('');
    try {
    await stopScanner();
    const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
      'html5-qrcode'
    );
    const imageScanner = new Html5Qrcode('upi-qr-file-reader', {
      verbose: false,
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
    });
    try {
      let decodedText: string | null;
      try {
        decodedText = await imageScanner.scanFile(file, false);
      } catch {
        decodedText = await decodeQrFromImage(file);
      }
      if (!decodedText) {
        throw new Error(
          'Could not read a QR code from this image. Try a sharper, well-lit image or scan with the camera.'
        );
      }
      await handleDecodedText(decodedText);
    } finally {
      imageScanner.clear();
    }
    } catch (error) {
    setScannerError(
      error instanceof Error
        ? error.message
        : 'Unable to scan a QR code from this image.'
    );
    setScreen('error');
    } finally {
    setIsImageScanning(false);
    }
  };

  const openScanner = () => {
    decodedTextHandledRef.current = false;
    setScreen('scan');
    setScannerError('');
    setPayment(null);
    setNotice('');
    setIsOpen(true);
  };

  const closeFlow = () => {
    setIsOpen(false);
    void stopScanner();
  };

  const getTransactionData = (id: string): TransactionData | null => {
    const parsedAmount = Number(amount);
    if (
      !payment ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      !description.trim() ||
      !date
    ) {
      setNotice('Enter a valid amount, description, and date to continue.');
      return null;
    }

    return {
      id,
      text: description.trim(),
      amount: parsedAmount,
      category,
      date,
    };
  };

  const launchPayment = (app: 'gpay' | 'paytm' | 'phonepe' | 'upi') => {
    if (!payment) return;
    const id = crypto.randomUUID();
    const transaction = getTransactionData(id);
    if (!transaction) return;

    try {
      const pending: PendingTransaction = {
        transaction,
        payeeName: payment.pn || payment.pa,
        upiId: payment.pa,
        createdAt: Date.now(),
      };
      const body = JSON.stringify({ ...transaction, status: 'PENDING' });
      localStorage.setItem(pendingStorageKey, JSON.stringify(pending));
      setPendingReturn(pending);
      setNotice('');

      void fetch('/api/upi-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).then((response) => {
        if (!response.ok) {
          const current = getPendingTransaction();
          if (current?.transaction.id === id) {
            current.saveError = true;
            localStorage.setItem(pendingStorageKey, JSON.stringify(current));
          }
        }
      }).catch((error: unknown) => {
        console.error('Unable to save pending UPI transaction:', error);
        const current = getPendingTransaction();
        if (current?.transaction.id === id) {
          current.saveError = true;
          localStorage.setItem(pendingStorageKey, JSON.stringify(current));
        }
      });

      const params = new URLSearchParams(payment.params);
      params.set('am', transaction.amount.toFixed(2));
      params.set('tn', transaction.text);
      if (!params.has('cu')) params.set('cu', 'INR');
      const query = params.toString();
      const appUri =
        deviceOS === 'Android'
          ? {
              gpay: `intent://pay?${query}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`,
              paytm: `intent://pay?${query}#Intent;scheme=upi;package=net.one97.paytm;end`,
              phonepe: `intent://pay?${query}#Intent;scheme=upi;package=com.phonepe.app;end`,
              upi: `upi://pay?${query}`,
            }[app]
          : {
              gpay: `tez://upi/pay?${query}`,
              paytm: `paytmmp://pay?${query}`,
              phonepe: `phonepe://pay?${query}`,
              upi: `upi://pay?${query}`,
            }[app];
      window.location.href = appUri;
    } catch (error) {
      console.error('Unable to prepare UPI payment:', error);
      setNotice('Could not save this pending transaction. Please try again.');
      setScreen('error');
    }
  };

  const saveManualRecord = async (copyPayee: boolean) => {
    if (!payment) return;
    setNotice('');
    setIsSaving(true);
    try {
      if (copyPayee) {
        await navigator.clipboard.writeText(payment.pa);
        setIsPayeeCopied(true);
      }

      const id = crypto.randomUUID();
      const transaction = getTransactionData(id);
      if (!transaction) return;

      const response = await fetch('/api/upi-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...transaction, status: 'PAID' }),
      });
      if (!response.ok) {
        const body: { error?: string } = await response.json();
        throw new Error(body.error ?? 'Unable to save the transaction.');
      }
      dispatchExpenseRecordChange({
        type: 'added',
        record: {
          id: transaction.id,
          amount: transaction.amount,
          date: transaction.date,
        },
      });
      setScreen('success');
      setNotice(
        copyPayee
          ? 'UPI ID copied and the expense was added to your records.'
          : 'The expense was added to your records.'
      );
      router.refresh();
    } catch (error) {
      console.error('Unable to save UPI expense:', error);
      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to save the transaction. Please retry.'
      );
      setScreen('error');
    } finally {
      setIsSaving(false);
    }
  };

  const updatePendingStatus = async (status: 'PAID' | 'FAILED') => {
    const pending = pendingReturn ?? getPendingTransaction();
    if (!pending) return;
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch('/api/upi-records', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...pending.transaction,
          status,
        }),
      });
      if (!response.ok) {
        const body: { error?: string } = await response.json();
        throw new Error(body.error ?? 'Unable to update the transaction.');
      }
      localStorage.removeItem(pendingStorageKey);
      setPendingReturn(null);
      if (status === 'PAID') {
        dispatchExpenseRecordChange({
          type: 'added',
          record: {
            id: pending.transaction.id,
            amount: pending.transaction.amount,
            date: pending.transaction.date,
          },
        });
        setScreen('success');
        setNotice('Payment marked as paid and added to your expense records.');
        router.refresh();
      } else {
        setScreen('failed');
        setNotice('The pending record was removed. You can retry or close this flow.');
      }
    } catch (error) {
      console.error('Unable to update UPI transaction:', error);
      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to update the transaction. Please retry.'
      );
      setScreen('error');
    } finally {
      setIsSaving(false);
    }
  };

  const retryPendingSave = () => {
    const pending = getPendingTransaction();
    if (!pending) {
      setNotice('No pending transaction was found. Scan the QR code again.');
      setScreen('error');
      return;
    }
    setPendingReturn(pending);
    setNotice('');
    void fetch('/api/upi-records', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pending.transaction, status: 'PENDING' }),
      keepalive: true,
    }).then((response) => {
      if (!response.ok) {
        setNotice('The pending transaction could not be saved. Please try again.');
      } else {
        const updated = { ...pending, saveError: false };
        localStorage.setItem(pendingStorageKey, JSON.stringify(updated));
        setNotice('');
        setScreen('details');
      }
    }).catch((error: unknown) => {
      console.error('Unable to retry pending UPI save:', error);
      setNotice('The pending transaction could not be saved. Please try again.');
    });
  };

  const appButtons: { id: 'gpay' | 'paytm' | 'phonepe' | 'upi'; label: string }[] =
    [
      { id: 'gpay', label: 'Google Pay' },
      { id: 'paytm', label: 'Paytm' },
      { id: 'phonepe', label: 'PhonePe' },
      { id: 'upi', label: 'Other UPI app' },
    ];

  if (isLoaded && !isSignedIn) return null;

  return (
    <>
      <button
        type='button'
        onClick={openScanner}
        aria-label={isLoaded ? 'Open Scan and Pay' : 'Scan and Pay loading'}
        aria-busy={!isLoaded}
        disabled={!isLoaded}
        className='fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-gradient-to-r from-emerald-600 via-green-500 to-teal-500 px-5 py-3 text-sm font-bold text-white shadow-2xl shadow-emerald-900/30 transition hover:scale-105 active:scale-95 disabled:cursor-wait disabled:opacity-80 sm:bottom-7'
      >
        <svg
          className='h-5 w-5'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='2'
          aria-hidden='true'
        >
          <path d='M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3' />
          <path d='M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h1m2 0v3m-3 0h1' />
        </svg>
        <span>{isLoaded ? 'Scan & Pay' : 'Loading Scan & Pay…'}</span>
      </button>

      {isOpen && (
        <div className='fixed inset-0 z-[60] overflow-y-auto bg-gray-950/70 p-3 backdrop-blur-sm sm:p-6'>
          <section
            role='dialog'
            aria-modal='true'
            aria-labelledby='upi-flow-title'
            className='mx-auto my-2 max-h-[calc(100dvh-1rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-100/50 bg-white/95 p-4 shadow-2xl dark:border-gray-700/50 dark:bg-gray-800/95 sm:my-8 sm:max-h-[calc(100dvh-4rem)] sm:p-6'
          >
            <header className='mb-5 flex items-start justify-between gap-4'>
              <div className='flex items-center gap-3'>
                <div className='flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 text-white shadow-lg'>
                  <span aria-hidden='true'>▦</span>
                </div>
                <div>
                  <h2
                    id='upi-flow-title'
                    className='text-lg font-bold text-gray-900 dark:text-gray-100'
                  >
                    Scan &amp; Pay
                  </h2>
                  <p className='text-xs text-gray-500 dark:text-gray-400'>
                    Scan any UPI QR code to log your expense
                  </p>
                </div>
              </div>
              <button
                type='button'
                onClick={closeFlow}
                className='rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-700 dark:hover:text-white'
                aria-label='Close Scan and Pay'
              >
                <span aria-hidden='true'>✕</span>
              </button>
            </header>

            {screen === 'scan' && (
              <div>
                <div className='overflow-hidden rounded-xl border border-emerald-200/70 bg-gray-950 dark:border-emerald-800/70'>
                  <div
                    id='upi-qr-reader'
                    className='min-h-72 overflow-hidden text-sm text-white'
                  />
                  <div id='upi-qr-file-reader' className='hidden' />
                </div>
                {isStartingScanner && (
                  <p className='mt-3 text-center text-sm text-gray-600 dark:text-gray-300'>
                    Starting your camera…
                  </p>
                )}
                <p className='mt-3 text-center text-xs text-gray-500 dark:text-gray-400'>
                  Hold the QR code centered and in focus; avoid glare.
                </p>
                <label className='mt-3 flex cursor-pointer items-center justify-center rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-900/30'>
                  {isImageScanning ? 'Reading QR image…' : 'Choose a QR image'}
                  <input
                    type='file'
                    accept='image/*'
                    onChange={(event) => void handleImageScan(event)}
                    disabled={isImageScanning}
                    className='sr-only'
                  />
                </label>
              </div>
            )}

            {screen === 'details' && payment && (
              <div className='space-y-4'>
                {!payment.mc && (
                  <div className='rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200'>
                    <strong className='mr-1'>Personal UPI QR</strong>
                    <span>
                      No merchant category code (mc) was provided. Some UPI apps
                      may not open this payment link.
                    </span>
                  </div>
                )}

                <div className='rounded-xl border border-emerald-100 bg-gradient-to-r from-emerald-50/70 to-green-50/70 p-4 dark:border-emerald-800/60 dark:from-emerald-900/20 dark:to-green-900/20'>
                  <p className='text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400'>
                    Paying
                  </p>
                  <p className='mt-1 font-semibold text-gray-900 dark:text-gray-100'>
                    {payment.pn || 'UPI recipient'}
                  </p>
                  <p className='text-sm text-gray-600 dark:text-gray-300'>
                    {payment.pa}
                  </p>
                </div>

                <div className='grid gap-3 sm:grid-cols-2'>
                  <label className='space-y-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300'>
                    Amount (₹)
                    <input
                      type='number'
                      min='0.01'
                      step='0.01'
                      required
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      className={inputClassName}
                      placeholder='Enter amount'
                    />
                  </label>
                  <label className='space-y-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300'>
                    Date
                    <input
                      type='date'
                      required
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      className={inputClassName}
                    />
                  </label>
                  <label className='space-y-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 sm:col-span-2'>
                    Description
                    <input
                      type='text'
                      maxLength={500}
                      required
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className={inputClassName}
                      placeholder='Add a note for this expense'
                    />
                  </label>
                  <label className='space-y-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 sm:col-span-2'>
                    Category
                    <select
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                      className={inputClassName}
                    >
                      {expenseCategories.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {notice && (
                  <p className='rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'>
                    {notice}
                  </p>
                )}

                {deviceOS === 'Desktop' ? (
                  <div className='space-y-3'>
                    <p className='rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300'>
                      UPI app redirects work on mobile devices. You can still
                      save this scanned entry directly.
                    </p>
                    <button
                      type='button'
                      disabled={isSaving}
                      onClick={() => void saveManualRecord(false)}
                      className={primaryButtonClassName}
                    >
                      {isSaving ? 'Saving…' : 'Save expense'}
                    </button>
                  </div>
                ) : (
                  <div className='space-y-2'>
                    <p className='text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400'>
                      Pay with
                    </p>
                    <div className='grid grid-cols-2 gap-2'>
                      {appButtons.map((app) => (
                        <button
                          key={app.id}
                          type='button'
                          onClick={() => launchPayment(app.id)}
                          className='rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-gray-800 dark:text-emerald-200 dark:hover:bg-emerald-900/30'
                        >
                          {app.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!payment.mc && (
                  <button
                    type='button'
                    disabled={isSaving}
                    onClick={() => void saveManualRecord(true)}
                    className='w-full rounded-xl border border-emerald-300 px-4 py-3 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-700 dark:text-emerald-200 dark:hover:bg-emerald-900/30'
                  >
                    {isPayeeCopied
                      ? 'UPI ID copied · Log manually'
                      : 'Copy UPI ID & Log Manually'}
                  </button>
                )}
              </div>
            )}

            {screen === 'error' && (
              <div className='rounded-2xl border border-red-200 bg-red-50/80 p-5 text-center dark:border-red-800 dark:bg-red-900/20'>
                <div className='mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-xl dark:bg-red-900/50'>
                  ⚠️
                </div>
                <h3 className='font-semibold text-red-900 dark:text-red-100'>
                  {payment ? 'Unable to save transaction' : 'Scanner unavailable'}
                </h3>
                <p className='mt-2 text-sm text-red-800 dark:text-red-200'>
                  {notice || scannerError}
                </p>
                <div className='mt-4 flex flex-col gap-2 sm:flex-row'>
                  <button
                    type='button'
                    onClick={() => {
                      if (payment) {
                        if (pendingReturn) retryPendingSave();
                        else void saveManualRecord(false);
                      } else {
                        openScanner();
                      }
                    }}
                    className={primaryButtonClassName}
                  >
                    Retry
                  </button>
                  {payment && (
                    <button
                      type='button'
                      onClick={() => setScreen('details')}
                      className='w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200'
                    >
                      Back to details
                    </button>
                  )}
                </div>
              </div>
            )}

            {screen === 'success' && (
              <div className='rounded-2xl border border-green-200 bg-green-50/80 p-5 text-center dark:border-green-800 dark:bg-green-900/20'>
                <div className='mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-green-100 text-xl dark:bg-green-900/50'>
                  ✓
                </div>
                <h3 className='font-semibold text-green-900 dark:text-green-100'>
                  Expense saved
                </h3>
                <p className='mt-2 text-sm text-green-800 dark:text-green-200'>
                  {notice}
                </p>
                <button
                  type='button'
                  onClick={closeFlow}
                  className={`${primaryButtonClassName} mt-4`}
                >
                  Done
                </button>
              </div>
            )}

            {screen === 'failed' && (
              <div className='rounded-2xl border border-amber-200 bg-amber-50/80 p-5 text-center dark:border-amber-800 dark:bg-amber-900/20'>
                <h3 className='font-semibold text-amber-900 dark:text-amber-100'>
                  Payment cancelled
                </h3>
                <p className='mt-2 text-sm text-amber-800 dark:text-amber-200'>
                  {notice}
                </p>
                <div className='mt-4 flex flex-col gap-2 sm:flex-row'>
                  <button
                    type='button'
                    onClick={() => {
                      setScreen('details');
                      if (deviceOS !== 'Desktop') launchPayment('upi');
                    }}
                    className={primaryButtonClassName}
                  >
                    Retry payment
                  </button>
                  <button
                    type='button'
                    onClick={closeFlow}
                    className='w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200'
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {pendingReturn && screen !== 'error' && (
        <div className='fixed inset-0 z-[70] flex items-center justify-center bg-gray-950/70 p-4 backdrop-blur-sm'>
          <section
            role='dialog'
            aria-modal='true'
            aria-labelledby='upi-confirm-title'
            className='w-full max-w-md rounded-2xl border border-gray-100/50 bg-white/95 p-5 shadow-2xl dark:border-gray-700/50 dark:bg-gray-800/95 sm:p-6'
          >
            <div className='mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 via-green-500 to-teal-500 text-xl text-white shadow-lg'>
              ₹
            </div>
            <h2
              id='upi-confirm-title'
              className='text-lg font-bold text-gray-900 dark:text-gray-100'
            >
              Did your ₹{pendingReturn.transaction.amount.toFixed(2)} payment
              to {pendingReturn.payeeName} succeed?
            </h2>
            <p className='mt-2 text-sm text-gray-600 dark:text-gray-300'>
              Confirm the result to update your expense records.
            </p>
            <div className='mt-5 grid grid-cols-2 gap-3'>
              <button
                type='button'
                disabled={isSaving}
                onClick={() => void updatePendingStatus('PAID')}
                className={primaryButtonClassName}
              >
                Yes, Mark Paid
              </button>
              <button
                type='button'
                disabled={isSaving}
                onClick={() => void updatePendingStatus('FAILED')}
                className='w-full rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700'
              >
                No / Cancelled
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
