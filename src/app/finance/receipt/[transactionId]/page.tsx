'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Printer, Receipt } from 'lucide-react';
import { api, type VivaTransactionDetails } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { dateLocale } from '@/lib/i18n';

type CenterDetails = {
  id: string;
  name: string;
  vatNumber?: string;
  taxOffice?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
};

type ReceiptData = {
  transaction: VivaTransactionDetails;
  entry: {
    id: string;
    partyName: string;
    description?: string;
    amount: number;
    paidAmount: number;
    payments: Array<{
      id: string;
      amount: number;
      paidAt: string;
      method?: string;
      createdAt?: string;
      vivaOrderCode?: string;
      vivaTransactionId?: string;
    }>;
  };
  center: CenterDetails | null;
};

const CARD_BRANDS: Record<number, string> = {
  0: 'Visa',
  1: 'Mastercard',
  2: 'Diners',
  3: 'American Express',
  6: 'Maestro',
};

const STATUS_LABELS: Record<string, string> = {
  F: 'Εξοφλημένη',
  A: 'Σε αναμονή',
  E: 'Απέτυχε',
  C: 'Ακυρωμένη',
};

const formatMoney = (value: number, currency = 'EUR') =>
  new Intl.NumberFormat('el-GR', { style: 'currency', currency }).format(Number(value) || 0);

const formatDateTime = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(dateLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const formatDateShort = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(dateLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

function DetailRow({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5 border-b border-gray-100 dark:border-gray-700 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}
      </dt>
      <dd
        className={`text-sm text-gray-900 dark:text-gray-100 sm:text-right ${
          mono ? 'font-mono text-xs break-all' : ''
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

export default function VivaReceiptPage() {
  const params = useParams<{ transactionId: string }>();
  const transactionId = decodeURIComponent(String(params?.transactionId || ''));
  const { loading: authLoading, isAuthenticated } = useAuth();

  const [data, setData] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    if (!transactionId) {
      setError('Λείπει το transaction id');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getFinanceVivaTransaction(transactionId)
      .then(res => {
        if (!cancelled) setData(res);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Αδυναμία φόρτωσης απόδειξης Viva');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, transactionId]);

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-gray-500 dark:text-gray-400">
        <Loader2 className="w-5 h-5 animate-spin" />
        Φόρτωση απόδειξης...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/25 dark:text-amber-200">
        <p className="mb-3">Απαιτείται σύνδεση για να δείτε την απόδειξη.</p>
        <Link href="/login" className="font-medium underline underline-offset-2">
          Μετάβαση στη σύνδεση
        </Link>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Link
          href="/finance"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white print:hidden"
        >
          <ArrowLeft className="w-4 h-4" />
          Πίσω στο Ταμείο
        </Link>
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/25 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error || 'Δεν βρέθηκε η απόδειξη.'}
        </div>
      </div>
    );
  }

  const { transaction: tx, entry, center } = data;
  const currency = tx.currencyCode === '978' || !tx.currencyCode ? 'EUR' : tx.currencyCode;
  const paid = tx.statusId.toUpperCase() === 'F';
  const statusLabel = STATUS_LABELS[tx.statusId.toUpperCase()] || tx.statusId || '—';
  const cardBrand = tx.cardTypeId !== undefined ? CARD_BRANDS[tx.cardTypeId] : undefined;
  const cardLabel = [cardBrand, tx.cardNumber].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-2xl">
      <style>{`
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          nav { display: none !important; }
          body { background: #fff !important; }
          #receipt-print-area {
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
          }
        }
      `}</style>

      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link
          href="/finance"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Πίσω στο Ταμείο
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700"
        >
          <Printer className="w-4 h-4" />
          Εκτύπωση
        </button>
      </div>

      <article
        id="receipt-print-area"
        className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800"
      >
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 bg-gray-50 px-6 py-5 dark:border-gray-700 dark:bg-gray-900/60">
          <div className="flex items-start gap-3">
            {center?.logoUrl ? (
              <img
                src={center.logoUrl}
                alt={center.name || 'Κέντρο αναφοράς'}
                className="h-12 w-12 shrink-0 rounded-lg border border-gray-200 bg-white object-contain p-1"
              />
            ) : (
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                <Receipt className="w-5 h-5" />
              </span>
            )}
            <div>
              <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                {center?.name || entry.partyName || 'Απόδειξη πληρωμής'}
              </h1>
              {center && (
                <div className="mt-0.5 space-y-0.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                  {(center.vatNumber || center.taxOffice) && (
                    <p>
                      {center.vatNumber ? `ΑΦΜ: ${center.vatNumber}` : ''}
                      {center.vatNumber && center.taxOffice ? ' · ' : ''}
                      {center.taxOffice ? `ΔΟΥ: ${center.taxOffice}` : ''}
                    </p>
                  )}
                  {(center.address || center.city || center.postalCode) && (
                    <p>
                      {[
                        center.address,
                        [center.postalCode, center.city].filter(Boolean).join(' '),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
                  {(center.phone || center.email) && (
                    <p>
                      {center.phone || ''}
                      {center.phone && center.email ? ' · ' : ''}
                      {center.email || ''}
                    </p>
                  )}
                  {center.website && <p>{center.website}</p>}
                </div>
              )}
              <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                Απόδειξη πληρωμής · Viva Payments · Smart Checkout
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              paid
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
            }`}
          >
            {paid && <CheckCircle2 className="w-3.5 h-3.5" />}
            {statusLabel}
          </span>
        </header>

        <section className="border-b border-gray-200 px-6 py-5 text-center dark:border-gray-700">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Ποσό πληρωμής
          </p>
          <p className="mt-1 text-3xl font-bold text-gray-900 dark:text-gray-100">
            {formatMoney(tx.amount, currency)}
          </p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {formatDateTime(tx.insDate)}
          </p>
        </section>

        <section className="border-b border-gray-200 px-6 py-4 dark:border-gray-700">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Οφειλή &amp; εξοφλήσεις
          </h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-700 dark:bg-gray-900/40">
              <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Σύνολο οφειλής
              </p>
              <p className="mt-0.5 text-sm font-semibold text-gray-900 dark:text-gray-100">
                {formatMoney(entry.amount, currency)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-700 dark:bg-gray-900/40">
              <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Εξοφλημένο
              </p>
              <p className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {formatMoney(entry.paidAmount, currency)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-700 dark:bg-gray-900/40">
              <p className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Υπόλοιπο
              </p>
              <p className="mt-0.5 text-sm font-semibold text-rose-600 dark:text-rose-400">
                {formatMoney(Math.max(0, entry.amount - entry.paidAmount), currency)}
              </p>
            </div>
          </div>

          {entry.payments.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {entry.payments.map(payment => {
                const isCurrent =
                  Boolean(payment.vivaTransactionId) &&
                  payment.vivaTransactionId === tx.transactionId;
                return (
                  <li
                    key={payment.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                      isCurrent
                        ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/25'
                        : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'
                    }`}
                  >
                    <div>
                      <span className="font-medium text-gray-900 dark:text-gray-100">
                        {formatMoney(payment.amount, currency)}
                      </span>
                      <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">
                        {formatDateShort(payment.paidAt)}
                        {payment.method ? ` · ${payment.method}` : ''}
                        {payment.vivaOrderCode ? ` #${payment.vivaOrderCode}` : ''}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        isCurrent
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                          : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                      }`}
                    >
                      {isCurrent ? 'Τρέχουσα συναλλαγή' : 'Προηγούμενη εξόφληση'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="px-6 py-3">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Στοιχεία συναλλαγής
          </h2>
          <dl>
            <DetailRow label="Κωδικός συναλλαγής" value={tx.transactionId} mono />
            <DetailRow label="Κωδικός πληρωμής (order)" value={tx.orderCode} mono />
            <DetailRow label="Κάρτα" value={cardLabel} />
            <DetailRow label="Τράπεζα" value={tx.bankId} />
            <DetailRow label="Κάτοχος κάρτας" value={tx.fullName} />
            <DetailRow label="Email" value={tx.email} />
            <DetailRow label="Αιτιολογία" value={tx.customerTrns} />
            <DetailRow label="Εξουσιοδότηση" value={tx.authorizationId} mono />
            <DetailRow
              label="Κίνηση ταμείου"
              value={[entry.partyName, entry.description].filter(Boolean).join(' — ')}
            />
            <DetailRow label="Αναφορά κίνησης" value={tx.merchantTrns || entry.id} mono />
          </dl>
        </section>

        <footer className="border-t border-gray-200 bg-gray-50 px-6 py-4 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-400">
          Η πληρωμή πραγματοποιήθηκε μέσω Viva Payments (Smart Checkout). Τα στοιχεία
          αντλούνται από τη συναλλαγή της Viva.
        </footer>
      </article>
    </div>
  );
}
