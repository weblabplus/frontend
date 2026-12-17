'use client';

import { t, trMap, dateLocale } from '@/lib/i18n';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Euro,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  api,
  type FinanceEntry,
  type FinanceEntryStatus,
  type FinancePartyType,
  type FinancePayment,
  type FinanceSummary,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

type FinanceSyncResult = {
  centerId: string;
  centerName: string;
  from: string;
  to: string;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  error?: string;
};

interface PatientOption {
  id: string;
  firstName: string;
  lastName: string;
  amka?: string;
}

interface CenterOption {
  id: string;
  name: string;
  active?: boolean;
}

interface ReferralOption {
  id: string;
  patientId: string;
  patientName?: string;
  barcode?: string;
  specialty?: string;
  referralDate?: string;
}

const PARTY_TYPE_LABELS: Record<FinancePartyType, string> = trMap({
  reference_center: 'Κέντρο αναφοράς',
  payer: 'Φορέας',
  patient: 'Ασθενής',
});

const PARTY_TYPE_BADGES: Record<FinancePartyType, string> = {
  reference_center: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  payer: 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300',
  patient: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
};

const STATUS_LABELS: Record<FinanceEntryStatus, string> = trMap({
  pending: 'Εκκρεμεί',
  partial: 'Μερική εξόφληση',
  settled: 'Εξοφλημένο',
  cancelled: 'Ακυρωμένο',
});

const STATUS_COLORS: Record<FinanceEntryStatus, string> = {
  pending: 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300',
  partial: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200',
  settled: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  cancelled: 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300',
};

const PAYERS = [
  'ΕΟΠΥΥ',
  'ΗΔΙΚΑ',
  'e-ΕΦΚΑ',
  'ΙΚΑ-ΕΤΑΜ',
  'ΟΑΕΕ',
  'ΟΠΑΔ',
  'ΤΥΔΚΥ',
  'ΕΔΟΕΑΠ',
  'ΕΤΑΠ-ΜΜΕ',
];

const PAYMENT_METHODS = ['Μετρητά', 'Κάρτα', 'Τραπεζική κατάθεση', 'Επιταγή', 'IRIS', 'Άλλο'];

/** Κινήσεις ανά σελίδα στη λίστα ταμείου */
const PAGE_SIZE = 10;

const today = () => new Date().toISOString().slice(0, 10);
const round2 = (value: number) => Math.round(value * 100) / 100;

const formatMoney = (value: number) =>
  new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR' }).format(Number(value) || 0);

const formatDate = (value?: string) => {
  if (!value) return '—';
  const date = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(dateLocale());
};

const patientLabel = (patient?: PatientOption) =>
  patient ? `${patient.firstName} ${patient.lastName}`.trim() : '';

const isOverdue = (entry: FinanceEntry) =>
  Boolean(entry.dueDate) &&
  entry.status !== 'settled' &&
  entry.status !== 'cancelled' &&
  entry.dueDate! < today() &&
  entry.amount - entry.paidAmount > 0.005;

/** Σύνδεσμος πληρωμής Stripe: απόδειξη ή σελίδα πληρωμής στο Dashboard */
const stripePaymentLink = (payment: FinancePayment): string | null => {
  if (payment.stripeReceiptUrl) return payment.stripeReceiptUrl;
  if (payment.stripePaymentIntentId) {
    const mode = payment.stripeLivemode ? '' : '/test';
    return `https://dashboard.stripe.com${mode}/payments/${encodeURIComponent(
      payment.stripePaymentIntentId
    )}`;
  }
  return null;
};

export default function FinancePage() {
  const { loading: authLoading } = useAuth();
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [listMeta, setListMeta] = useState<{
    total: number;
    counts: { all: number; debt: number; receivable: number };
    totals: { amount: number; paidAmount: number; balance: number };
  }>({ total: 0, counts: { all: 0, debt: 0, receivable: 0 }, totals: { amount: 0, paidAmount: 0, balance: 0 } });
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [centers, setCenters] = useState<CenterOption[]>([]);
  const [referrals, setReferrals] = useState<ReferralOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncDetails, setSyncDetails] = useState<FinanceSyncResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [tab, setTab] = useState<'all' | 'debt' | 'receivable'>('all');
  const [statusFilter, setStatusFilter] = useState<'' | FinanceEntryStatus>('');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [years, setYears] = useState<Array<{ year: string; count: number }>>([]);
  const [listLoading, setListLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const autoSyncStarted = useRef(false);

  // Εξαγωγή / Εκτύπωση
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportAction, setExportAction] = useState<'print' | 'csv'>('csv');
  const [exportYear, setExportYear] = useState('');
  const [printPreview, setPrintPreview] = useState<{ rows: FinanceEntry[]; year: string } | null>(null);

  // Φόρμα νέας κίνησης
  const [showForm, setShowForm] = useState(false);
  const [direction, setDirection] = useState<'debt' | 'receivable'>('debt');
  const [partyType, setPartyType] = useState<FinancePartyType>('reference_center');
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [patientId, setPatientId] = useState('');
  const [referralId, setReferralId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [issueDate, setIssueDate] = useState(today());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Εξόφληση / είσπραξη
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(today());
  const [payMethod, setPayMethod] = useState(PAYMENT_METHODS[0]);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Stripe — πληρωμή με κάρτα
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [stripeMinAmount, setStripeMinAmount] = useState(0.5);
  const [stripeRedirectingId, setStripeRedirectingId] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState<{
    tone: 'success' | 'error';
    message: string;
    /** Σύνδεσμος απόδειξης/πληρωμής Stripe */
    link?: string;
  } | null>(null);
  const stripeReturnHandled = useRef(false);

  /** Φόρτωση μόνο της τρέχουσας σελίδας (η αναζήτηση/φίλτρα γίνονται στη βάση) */
  const loadList = async (options: { page?: number; silent?: boolean } = {}) => {
    const targetPage = Math.max(1, options.page ?? page);
    if (!options.silent) setListLoading(true);
    setError(null);
    try {
      const res = await api.getFinanceEntries({
        page: targetPage,
        pageSize: PAGE_SIZE,
        direction: tab === 'all' ? undefined : tab,
        status: statusFilter || undefined,
        q: search.trim() || undefined,
      });
      setEntries(res.entries || []);
      setListMeta({
        total: res.total || 0,
        counts: res.counts || { all: 0, debt: 0, receivable: 0 },
        totals: res.totals || { amount: 0, paidAmount: 0, balance: 0 },
      });
      setPage(res.page || targetPage);
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα φόρτωσης ταμείου"));
    } finally {
      setListLoading(false);
    }
  };

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [summaryRes, patientsRes, centersRes, referralsRes, yearsRes] = await Promise.all([
        api.getFinanceSummary(),
        api.getPatients(),
        api.getReferenceCenters(),
        api.getReferrals(),
        api.getFinanceYears(),
      ]);
      setSummary(summaryRes);
      setPatients(patientsRes.patients || []);
      setCenters(centersRes.centers || []);
      setReferrals(referralsRes.referrals || []);
      setYears(yearsRes.years || []);
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα φόρτωσης ταμείου"));
    } finally {
      setLoading(false);
    }
  };

  /** Ανανέωση λίστας + συνόλων μετά από αλλαγή δεδομένων */
  const refreshAll = async (options: { resetPage?: boolean } = {}) => {
    await loadData(true);
    if (options.resetPage && page !== 1) {
      setPage(1);
    } else {
      setListVersion(value => value + 1);
    }
  };

  useEffect(() => {
    // Περιμένουμε να ολοκληρωθεί η αρχικοποίηση του auth ώστε το token
    // provider να έχει καταχωρηθεί πριν από τα πρώτα API calls.
    // Ο αυτόματος συγχρονισμός (6μηνο) τρέχει μόνο την πρώτη επίσκεψη της ημέρας.
    if (authLoading || autoSyncStarted.current) return;
    autoSyncStarted.current = true;

    const bootstrap = async () => {
      setSyncing(true);
      let changed = false;
      try {
        const result = await api.syncFinance(undefined, 'auto');
        changed =
          !result.skipped &&
          (result.results || []).some(item => (item.created || 0) + (item.updated || 0) > 0);
        if (changed && result.results?.length > 0) {
          setSyncMessage(result.message);
          setSyncDetails(result.results || []);
        }
      } catch (err: any) {
        // Εμφανίζουμε διακριτικό μήνυμα στο UI (η λίστα φορτώνει κανονικά)
        setSyncError(err?.message || t("Σφάλμα αυτόματου συγχρονισμού με τα κέντρα αναφοράς"));
        console.warn('Auto finance sync failed:', err?.message || err);
      } finally {
        setSyncing(false);
        await loadData(true);
        // Η λίστα ξαναφορτώνεται μόνο αν ο συγχρονισμός άλλαξε δεδομένα
        if (changed) setListVersion(value => value + 1);
      }
    };

    bootstrap();
  }, [authLoading]);

  /** Έλεγχος αν είναι ρυθμισμένες οι πληρωμές Stripe (προαιρετικό feature) */
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    api
      .getStripeStatus()
      .then(res => {
        if (cancelled) return;
        setStripeConfigured(Boolean(res.configured));
        setStripeMinAmount(Number(res.minAmount) || 0.5);
      })
      .catch(() => {
        // Χωρίς Stripe η σελίδα λειτουργεί κανονικά με τις χειροκίνητες εξοφλήσεις
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading]);

  /** Επιστροφή από το Stripe Checkout — επαλήθευση και καταχώρηση της πληρωμής */
  useEffect(() => {
    if (authLoading || stripeReturnHandled.current) return;

    const params = new URLSearchParams(window.location.search);
    const stripeStatus = params.get('stripe');
    if (!stripeStatus) return;

    stripeReturnHandled.current = true;
    const sessionId = params.get('session_id') || '';
    const entryId = params.get('entry') || '';

    // Καθαρισμός των query params ώστε ένα refresh να μην επαναλαμβάνει την επαλήθευση
    const url = new URL(window.location.href);
    ['stripe', 'session_id', 'entry'].forEach(key => url.searchParams.delete(key));
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);

    if (stripeStatus === 'cancel') {
      setStripeNotice({
        tone: 'error',
        message: t("Η πληρωμή με Stripe ακυρώθηκε — δεν έγινε χρέωση."),
      });
      return;
    }
    if (stripeStatus !== 'success') return;
    if (!sessionId || !entryId) {
      setStripeNotice({
        tone: 'error',
        message: t("Η επιστροφή από το Stripe δεν περιέχει session_id."),
      });
      return;
    }

    (async () => {
      try {
        const res = await api.verifyFinanceStripeCheckout(entryId, sessionId);
        const payment = (res.entry.payments || []).find(
          item => item.stripeSessionId === sessionId
        );
        const link = payment ? stripePaymentLink(payment) : null;
        setStripeNotice({
          tone: 'success',
          message: res.alreadyApplied
            ? t("Η πληρωμή Stripe είχε ήδη καταχωρηθεί.")
            : t("Η πληρωμή Stripe καταχωρήθηκε στην κίνηση ταμείου."),
          ...(link ? { link } : {}),
        });
        await refreshAll();
      } catch (err: any) {
        setStripeNotice({
          tone: 'error',
          message: err?.message || t("Δεν ήταν δυνατή η επαλήθευση της πληρωμής Stripe."),
        });
      }
    })();
  }, [authLoading]);

  /** Χειροκίνητος συγχρονισμός (30ετία) + επαναφόρτωση */
  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setSyncError(null);
    setSyncMessage(null);
    setSyncDetails([]);
    try {
      const result = await api.syncFinance(undefined, 'manual');
      setSyncMessage(result.message);
      setSyncDetails(result.results || []);
    } catch (err: any) {
      setSyncError(err?.message || t("Σφάλμα συγχρονισμού με τα κέντρα αναφοράς"));
    } finally {
      // Τα υπάρχοντα δεδομένα παραμένουν διαθέσιμα ακόμη και σε αποτυχία sync
      await refreshAll({ resetPage: true });
      setSyncing(false);
    }
  };

  const counts = listMeta.counts;

  // Τα σύνολα/μέτρηση έρχονται από τον server για το τρέχον φίλτρο
  const filteredEntries = entries;
  const filteredTotals = {
    amount: listMeta.totals.amount,
    paid: listMeta.totals.paidAmount,
    balance: listMeta.totals.balance,
  };

  // Έτη για επιλογή κατά την εξαγωγή/εκτύπωση (από τον server)

  // Σελιδοποίηση από τον server: 10 κινήσεις ανά σελίδα
  const totalPages = Math.max(1, Math.ceil(listMeta.total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageEntries = entries;

  // Αναζήτηση με debounce — μόλις αλλάξει ο όρος, επιστροφή στην 1η σελίδα
  useEffect(() => {
    const term = searchInput.trim();
    const timer = setTimeout(() => {
      setSearch(prev => {
        if (prev === term) return prev;
        setPage(1);
        return term;
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Μία φόρτωση ανά αλλαγή σελίδας/φίλτρου (τα δεδομένα έρχονται από τον server)
  useEffect(() => {
    if (authLoading) return;
    loadList({ page });
  }, [page, tab, statusFilter, search, authLoading, listVersion]);

  /** Αλλαγή φίλτρου → επιστροφή στην 1η σελίδα */
  const changeTab = (value: 'all' | 'debt' | 'receivable') => {
    if (value === tab) return;
    setTab(value);
    setPage(1);
  };

  const changeStatus = (value: '' | FinanceEntryStatus) => {
    if (value === statusFilter) return;
    setStatusFilter(value);
    setPage(1);
  };

  const centerDebts = summary?.byPartyType.find(
    p => p.direction === 'debt' && p.partyType === 'reference_center'
  );
  const payerDebts = summary?.byPartyType.find(p => p.direction === 'debt' && p.partyType === 'payer');
  const patientReceivables = summary?.byPartyType.find(
    p => p.direction === 'receivable' && p.partyType === 'patient'
  );
  const payerReceivables = summary?.byPartyType.find(
    p => p.direction === 'receivable' && p.partyType === 'payer'
  );
  /** Αν το κέντρο δίνει DeductedAmount, το σύνολο οφειλών προκύπτει από αυτό */
  const hasApiOutstanding = (summary?.totals.centerDeductedCount || 0) > 0;

  const resetForm = () => {
    setDirection('debt');
    setPartyType('reference_center');
    setPartyId('');
    setPartyName('');
    setPatientId('');
    setReferralId('');
    setDescription('');
    setAmount('');
    setIssueDate(today());
    setDueDate('');
    setNotes('');
    setFormError(null);
  };

  const handleDirectionChange = (value: 'debt' | 'receivable') => {
    setDirection(value);
    setPartyType(value === 'receivable' ? 'patient' : 'reference_center');
    setPartyId('');
    setPartyName('');
    setPatientId('');
    setReferralId('');
  };

  const handlePartyTypeChange = (value: FinancePartyType) => {
    setPartyType(value);
    setPartyId('');
    setPartyName('');
    if (value !== 'patient') setPatientId('');
  };

  const handleCenterChange = (id: string) => {
    setPartyId(id);
    const center = centers.find(c => c.id === id);
    setPartyName(center?.name || '');
  };

  const handlePatientChange = (id: string) => {
    setPatientId(id);
    const patient = patients.find(p => p.id === id);
    setPartyName(patientLabel(patient));
    setPartyId(id);
  };

  const handleReferralChange = (id: string) => {
    setReferralId(id);
    const referral = referrals.find(r => r.id === id);
    if (!referral) return;
    if (referral.patientId) {
      setPatientId(referral.patientId);
      const patient = patients.find(p => p.id === referral.patientId);
      if (partyType === 'patient') {
        setPartyId(referral.patientId);
        setPartyName(referral.patientName || patientLabel(patient));
      }
    }
    if (!description) {
      setDescription(
        `${t("Παραπεμπτικό")} ${referral.barcode || referral.id}` +
          (referral.specialty ? ` — ${referral.specialty}` : '')
      );
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const amountNumber = Number(String(amount).replace(',', '.'));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setFormError(t("Συμπληρώστε έγκυρο ποσό μεγαλύτερο από μηδέν."));
      return;
    }
    if (partyType === 'payer' && !partyName.trim()) {
      setFormError(t("Συμπληρώστε την επωνυμία του φορέα."));
      return;
    }
    if (partyType !== 'payer' && !partyId && !partyName.trim()) {
      setFormError(partyType === 'reference_center' ? t("Επιλέξτε κέντρο αναφοράς.") : t("Επιλέξτε ασθενή."));
      return;
    }

    setCreating(true);
    try {
      const referral = referrals.find(r => r.id === referralId);
      const patient = patients.find(p => p.id === patientId);

      await api.createFinanceEntry({
        direction,
        partyType,
        partyId: partyId || undefined,
        partyName: partyName.trim() || undefined,
        patientId: patientId || undefined,
        patientName: patientLabel(patient) || referral?.patientName,
        referralId: referralId || undefined,
        referralBarcode: referral?.barcode,
        description: description.trim() || undefined,
        amount: amountNumber,
        issueDate,
        dueDate: dueDate || undefined,
        notes: notes.trim() || undefined,
      });

      await refreshAll();
      resetForm();
      setShowForm(false);
    } catch (err: any) {
      setFormError(err?.message || t("Σφάλμα καταχώρησης"));
    } finally {
      setCreating(false);
    }
  };

  const togglePayments = (entry: FinanceEntry) => {
    setPaymentError(null);
    if (expandedId === entry.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(entry.id);
    setPayAmount(String(round2(Math.max(0, entry.amount - entry.paidAmount))));
    setPayDate(today());
    setPayMethod(PAYMENT_METHODS[0]);
  };

  const handleAddPayment = async (entry: FinanceEntry) => {
    setPaymentError(null);
    const amountNumber = Number(String(payAmount).replace(',', '.'));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      setPaymentError(t("Συμπληρώστε έγκυρο ποσό."));
      return;
    }

    setPaymentSaving(true);
    try {
      await api.addFinancePayment(entry.id, {
        amount: amountNumber,
        paidAt: payDate,
        method: payMethod,
      });
      await refreshAll();
      setPayAmount('');
    } catch (err: any) {
      setPaymentError(err?.message || t("Σφάλμα καταχώρησης πληρωμής"));
    } finally {
      setPaymentSaving(false);
    }
  };

  /**
   * Πληρωμή (όλου ή μέρους) του υπολοίπου μέσω Stripe Checkout.
   * Χωρίς `amount` χρησιμοποιείται το ποσό της φόρμας (ανοιχτή γραμμή)·
   * από τη λίστα περνάμε το πλήρες υπόλοιπο.
   */
  const handleStripeCheckout = async (entry: FinanceEntry, amount?: number) => {
    setPaymentError(null);
    setStripeNotice(null);

    const reportError = (message: string) => {
      if (expandedId === entry.id) setPaymentError(message);
      else setStripeNotice({ tone: 'error', message });
    };

    const amountNumber = amount ?? Number(String(payAmount).replace(',', '.'));
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      reportError(t("Συμπληρώστε έγκυρο ποσό."));
      return;
    }
    if (amountNumber < stripeMinAmount) {
      reportError(`${t("Το ελάχιστο ποσό πληρωμής με κάρτα είναι")} ${formatMoney(stripeMinAmount)}.`);
      return;
    }

    setStripeRedirectingId(entry.id);
    try {
      const res = await api.createFinanceStripeCheckout(entry.id, amountNumber);
      if (!res.url) throw new Error(t("Το Stripe δεν επέστρεψε σελίδα πληρωμής."));
      window.location.href = res.url;
    } catch (err: any) {
      reportError(err?.message || t("Σφάλμα δημιουργίας πληρωμής Stripe"));
      setStripeRedirectingId(null);
    }
  };

  const handleDeletePayment = async (entry: FinanceEntry, paymentId: string) => {
    if (!window.confirm(t("Να ακυρωθεί η καταχώρηση εξόφλησης;"))) return;
    try {
      await api.deleteFinancePayment(entry.id, paymentId);
      await refreshAll();
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα διαγραφής πληρωμής"));
    }
  };

  const handleToggleCancel = async (entry: FinanceEntry) => {
    try {
      await api.updateFinanceEntry(entry.id, {
        status: entry.status === 'cancelled' ? 'pending' : 'cancelled',
      });
      await refreshAll();
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα ενημέρωσης κατάστασης"));
    }
  };

  const handleDelete = async (entry: FinanceEntry) => {
    if (!window.confirm(`${t("Να διαγραφεί η κίνηση «")}${entry.partyName}»;`)) return;
    try {
      await api.deleteFinanceEntry(entry.id);
      await refreshAll();
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα διαγραφής"));
    }
  };

  const exportCsv = (rowsToExport: FinanceEntry[], year: string) => {
    const header = [
      t("Ημερομηνία"),
      t("Τύπος"),
      t("Αντισυμβαλλόμενος"),
      t("Κατηγορία"),
      t("Ασθενής"),
      t("Παραπεμπτικό"),
      t("Περιγραφή"),
      t("Ποσό"),
      t("Εξοφλημένο"),
      t("Υπόλοιπο"),
      t("Λήξη"),
      t("Κατάσταση"),
      t("Πηγή"),
      t("Αρ. παραστατικού"),
    ];
    const rows = rowsToExport.map(entry => [
      formatDate(entry.issueDate),
      entry.direction === 'debt' ? t("Οφειλή") : t("Απαίτηση"),
      entry.partyName,
      PARTY_TYPE_LABELS[entry.partyType],
      entry.patientName || '',
      entry.referralBarcode || '',
      entry.description || '',
      entry.amount.toFixed(2).replace('.', ','),
      entry.paidAmount.toFixed(2).replace('.', ','),
      round2(entry.amount - entry.paidAmount).toFixed(2).replace('.', ','),
      formatDate(entry.dueDate),
      STATUS_LABELS[entry.status],
      entry.source?.system || '',
      entry.source?.documentId || '',
    ]);

    const csv = [header, ...rows]
      .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';'))
      .join('\r\n');

    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tameio${year ? `_${year}` : ''}_${today()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  /** Άνοιγμα της προεπισκόπησης σε νέα καρτέλα (fallback αν ο browser μπλοκάρει το print dialog) */
  const openPrintWindow = () => {
    const area = document.getElementById('finance-print-area');
    if (!area) return;

    const styles = `
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 16px; }
      h1 { font-size: 15px; margin: 0 0 4px; }
      p { font-size: 11px; color: #4b5563; margin: 0 0 12px; }
      table { width: 100%; border-collapse: collapse; font-size: 9px; }
      th, td { border: 1px solid #d1d5db; padding: 3px 5px; vertical-align: top; text-align: left; }
      thead th { background: #f3f4f6; }
      tbody td:nth-child(7), tbody td:nth-child(8), tbody td:nth-child(9) { text-align: right; }
      tfoot td { background: #f9fafb; font-weight: bold; }
      @page { size: A4 landscape; margin: 8mm; }
    `;

    const html = `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8" />
      <title>${t("Ταμείο")}${printPreview?.year ? ` ${printPreview.year}` : ''}</title>
      <style>${styles}</style></head><body>${area.innerHTML}</body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, '_blank', 'noopener');
    if (!opened) {
      const link = document.createElement('a');
      link.href = url;
      link.download = `tameio${printPreview?.year ? `_${printPreview.year}` : ''}_${today()}.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  /** Φόρτωση όλων των κινήσεων του έτους (μόνο όταν ζητείται εξαγωγή/εκτύπωση) */
  const fetchEntriesForYear = async (year: string): Promise<FinanceEntry[]> => {
    const res = await api.getFinanceEntries({
      all: true,
      year: year || undefined,
    });
    return res.entries || [];
  };

  /** Εκτυπώσιμη προβολή (in-app preview) αντί για print σε κρυφό iframe */
  const runExport = async (action: 'print' | 'csv') => {
    setExporting(true);
    try {
      const rows = await fetchEntriesForYear(exportYear);
      if (rows.length === 0) {
        setExportDialogOpen(false);
        setError(`${t("Δεν υπάρχουν κινήσεις για το έτος")} ${exportYear || '—'}`);
        return;
      }
      if (action === 'csv') exportCsv(rows, exportYear);
      else setPrintPreview({ rows, year: exportYear });
      setExportDialogOpen(false);
    } catch (err: any) {
      setError(err?.message || t("Σφάλμα φόρτωσης κινήσεων για εξαγωγή"));
    } finally {
      setExporting(false);
    }
  };

  const printTotals = printPreview
    ? {
        count: printPreview.rows.length,
        amount: round2(printPreview.rows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)),
        paid: round2(printPreview.rows.reduce((sum, e) => sum + (Number(e.paidAmount) || 0), 0)),
        balance: round2(
          Math.max(
            0,
            printPreview.rows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0) -
              printPreview.rows.reduce((sum, e) => sum + (Number(e.paidAmount) || 0), 0)
          )
        ),
      }
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-primary-600 dark:text-primary-400" />
            {t("Ταμείο")}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {t("Οφειλές προς κέντρα αναφοράς και φορείς, καθώς και απαιτήσεις από ασθενείς.")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSync}
            disabled={loading || syncing}
            className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors text-sm font-medium disabled:opacity-50"
            title={t("Συγχρονισμός παραστατικών με τα κέντρα αναφοράς και τους φορείς")}
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? t("Συγχρονισμός...") : t("Ανανέωση")}
          </button>
          <div className="relative">
            <button
              onClick={() => setExportMenuOpen(open => !open)}
              disabled={entries.length === 0}
              className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors text-sm font-medium disabled:opacity-50"
              title={t("Εκτύπωση ή εξαγωγή CSV ανά έτος")}
            >
              <Download className="w-4 h-4" />
              {t("Εξαγωγή")}<ChevronDown className={`w-3.5 h-3.5 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setExportMenuOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 mt-1 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-20 py-1">
                  <button
                    onClick={() => {
                      setExportAction('print');
                      setExportYear(years[0]?.year || '');
                      setExportMenuOpen(false);
                      setExportDialogOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  >
                    <Printer className="w-4 h-4 text-gray-400" />
                    {t("Εκτύπωση")}</button>
                  <button
                    onClick={() => {
                      setExportAction('csv');
                      setExportYear(years[0]?.year || '');
                      setExportMenuOpen(false);
                      setExportDialogOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  >
                    <FileText className="w-4 h-4 text-gray-400" />
                    {t("Εξαγωγή CSV")}</button>
                </div>
              </>
            )}
          </div>
          <button
            onClick={() => {
              setShowForm(v => !v);
              setFormError(null);
            }}
            className="flex items-center gap-2 bg-primary-600 text-white px-4 py-2.5 rounded-lg hover:bg-primary-700 transition-colors font-medium text-sm shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {showForm ? t("Απόκρυψη φόρμας") : t("Νέα κίνηση")}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-red-700 dark:text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
          <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600 dark:hover:text-red-400">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Αποτέλεσμα πληρωμής Stripe */}
      {stripeNotice && (
        <div
          className={`p-4 border rounded-lg flex items-start gap-2 text-sm ${
            stripeNotice.tone === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-900/25 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-900/25 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}
        >
          {stripeNotice.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">
            {stripeNotice.message}
            {stripeNotice.link && (
              <a
                href={stripeNotice.link}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:opacity-80"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t("Άνοιγμα απόδειξης Stripe")}</a>
            )}
          </span>
          <button
            onClick={() => setStripeNotice(null)}
            className="opacity-60 hover:opacity-100"
            title={t("Κλείσιμο")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Αποτέλεσμα συγχρονισμού */}
      {syncMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-900/25 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-200 text-sm space-y-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">{syncMessage}</p>
              {syncDetails.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-xs text-emerald-700 dark:text-emerald-300">
                  {syncDetails.map(detail => (
                    <li key={detail.centerId}>
                      {detail.error
                        ? `${detail.centerName}: ${detail.error}`
                        : `${detail.centerName}: ${detail.fetched} ${t("παραστατικά (")}${detail.created} ${t("νέα ·")} ${detail.updated} ${t("ενημερώσεις ·")} ${detail.skipped} ${t("χωρίς ποσό) ·")} ${detail.from} → ${detail.to}`}
                      {detail.errors.length > 0 && (
                        <span className="block text-amber-700 dark:text-amber-300">
                          {detail.errors.length}  {t("γραμμές με σφάλμα:")} {detail.errors.slice(0, 3).join(' | ')}
                          {detail.errors.length > 3 ? '…' : ''}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              onClick={() => {
                setSyncMessage(null);
                setSyncDetails([]);
              }}
              className="text-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300"
              title={t("Κλείσιμο")}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Σφάλμα συγχρονισμού με κέντρο */}
      {syncError && (
        <div className="p-4 bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800 rounded-lg flex items-start gap-2 text-amber-800 dark:text-amber-200 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">{t("Ο συγχρονισμός με το κέντρο δεν ολοκληρώθηκε")}</p>
            <p className="text-xs mt-0.5">{syncError}</p>
            <p className="text-xs mt-1 text-amber-700 dark:text-amber-300">
              {t("Οι κινήσεις που υπάρχουν εμφανίζονται κανονικά. Δοκιμάστε ξανά αργότερα.")}</p>
          </div>
          <button
            onClick={() => setSyncError(null)}
            className="text-amber-500 hover:text-amber-700 dark:hover:text-amber-300"
            title={t("Κλείσιμο")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5 gap-4">
        <SummaryCard
          title={t("Οφειλές σε κέντρα αναφοράς")}
          value={formatMoney(
            hasApiOutstanding
              ? summary?.totals.centerOutstandingFromApi || 0
              : centerDebts?.outstanding || 0
          )}
          hint={
            hasApiOutstanding
              ? `${t("Υπόλοιπο κατά κέντρο (μετά από εξοφλήσεις) ·")} ${centerDebts?.count || 0} ${t("κινήσεις")}`
              : `${centerDebts?.count || 0} ${t("κινήσεις · σύνολο")} ${formatMoney(centerDebts?.amount || 0)}`
          }
          icon={Building2}
          tone="blue"
        />
        <SummaryCard
          title={t("Οφειλές προς φορείς")}
          value={formatMoney(payerDebts?.outstanding || 0)}
          hint={`${payerDebts?.count || 0} ${t("κινήσεις · σύνολο")} ${formatMoney(payerDebts?.amount || 0)}`}
          icon={Landmark}
          tone="purple"
        />
        <SummaryCard
          title={t("Απαιτήσεις από ασθενείς")}
          value={formatMoney(patientReceivables?.outstanding || 0)}
          hint={`${patientReceivables?.count || 0} ${t("κινήσεις · σύνολο")} ${formatMoney(
            patientReceivables?.amount || 0
          )}`}
          icon={User}
          tone="emerald"
        />
        <SummaryCard
          title={t("Απαιτήσεις από φορείς")}
          value={formatMoney(payerReceivables?.outstanding || 0)}
          hint={`${payerReceivables?.count || 0} ${t("κινήσεις · σύνολο")} ${formatMoney(
            payerReceivables?.amount || 0
          )}`}
          icon={Landmark}
          tone="emerald"
        />
        <SummaryCard
          title={t("Ληξιπρόθεσμα")}
          value={formatMoney(summary?.totals.overdueAmount || 0)}
          hint={`${summary?.totals.overdueCount || 0} ${t("ληξιπρόθεσμες κινήσεις")}`}
          icon={AlertCircle}
          tone="amber"
        />
      </div>

      {/* Φόρμα νέας κίνησης */}
      {showForm && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            {t("Νέα κίνηση ταμείου")}</h2>

          {formError && (
            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 max-w-md">
              <button
                type="button"
                onClick={() => handleDirectionChange('debt')}
                className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  direction === 'debt'
                    ? 'bg-rose-50 dark:bg-rose-900/25 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                    : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50'
                }`}
              >
                {t("Οφειλή")}</button>
              <button
                type="button"
                onClick={() => handleDirectionChange('receivable')}
                className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  direction === 'receivable'
                    ? 'bg-emerald-50 dark:bg-emerald-900/25 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50'
                }`}
              >
                {t("Απαίτηση")}</button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Κατηγορία *")}</label>
                <select
                  value={partyType}
                  onChange={e => handlePartyTypeChange(e.target.value as FinancePartyType)}
                  className="input-field"
                >
                  <option value="reference_center">{t("Κέντρο αναφοράς")}</option>
                  <option value="payer">{t("Φορέας (ΕΟΠΥΥ / ασφαλιστικό)")}</option>
                  <option value="patient">{t("Ασθενής")}</option>
                </select>
              </div>

              {partyType === 'reference_center' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                    <Building2 className="w-3.5 h-3.5 inline mr-1" />
                    {t("Κέντρο αναφοράς *")}</label>
                  <select
                    value={partyId}
                    onChange={e => handleCenterChange(e.target.value)}
                    className="input-field"
                  >
                    <option value="">{t("-- Επιλέξτε κέντρο --")}</option>
                    {centers.map(center => (
                      <option key={center.id} value={center.id}>
                        {center.name}
                        {center.active === false ? t(" (ανενεργό)") : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {partyType === 'payer' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                    <Landmark className="w-3.5 h-3.5 inline mr-1" />
                    {t("Φορέας *")}</label>
                  <input
                    type="text"
                    list="finance-payers"
                    value={partyName}
                    onChange={e => setPartyName(e.target.value)}
                    className="input-field"
                    placeholder={t("π.χ. ΕΟΠΥΥ")}
                    required
                  />
                  <datalist id="finance-payers">
                    {PAYERS.map(payer => (
                      <option key={payer} value={payer} />
                    ))}
                  </datalist>
                </div>
              )}

              {partyType === 'patient' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                    <User className="w-3.5 h-3.5 inline mr-1" />
                    {t("Ασθενής *")}</label>
                  <select
                    value={partyId}
                    onChange={e => handlePatientChange(e.target.value)}
                    className="input-field"
                  >
                    <option value="">{t("-- Επιλέξτε ασθενή --")}</option>
                    {patients.map(patient => (
                      <option key={patient.id} value={patient.id}>
                        {patientLabel(patient)}
                        {patient.amka ? ` ${t("· ΑΜΚΑ")} ${patient.amka}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <FileText className="w-3.5 h-3.5 inline mr-1" />
                  {t("Σχετικό παραπεμπτικό")}</label>
                <select
                  value={referralId}
                  onChange={e => handleReferralChange(e.target.value)}
                  className="input-field"
                >
                  <option value="">{t("-- Κανένα --")}</option>
                  {referrals.map(referral => (
                    <option key={referral.id} value={referral.id}>
                      {referral.barcode || referral.id}
                      {referral.patientName ? ` · ${referral.patientName}` : ''}
                      {referral.specialty ? ` · ${referral.specialty}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <Euro className="w-3.5 h-3.5 inline mr-1" />
                  {t("Ποσό (€) *")}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="input-field"
                  placeholder="0,00"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <Calendar className="w-3.5 h-3.5 inline mr-1" />
                  {t("Ημερομηνία έκδοσης")}</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={e => setIssueDate(e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Ημερομηνία λήξης")}</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={e => setDueDate(e.target.value)}
                  className="input-field"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Περιγραφή")}</label>
                <input
                  type="text"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="input-field"
                  placeholder={t("π.χ. Εκτελέσεις εξετάσεων Ιανουαρίου 2026")}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Σημειώσεις")}</label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="input-field min-h-[70px]"
                  rows={2}
                  placeholder={t("Παραστατικά, συμφωνημένα ποσά, όροι πληρωμής...")}
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={creating}
                className="flex items-center gap-2 bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700 transition-colors font-medium text-sm disabled:opacity-50"
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {creating ? t("Καταχώρηση...") : t("Καταχώρηση")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 text-sm"
              >
                {t("Άκυρο")}</button>
            </div>
          </form>
        </div>
      )}

      {/* Φίλτρα */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-1 w-fit">
          <TabButton active={tab === 'all'} onClick={() => changeTab('all')}>
            {t("Όλα (")}{counts.all})
          </TabButton>
          <TabButton active={tab === 'debt'} onClick={() => changeTab('debt')}>
            {t("Οφειλές (")}{counts.debt})
          </TabButton>
          <TabButton active={tab === 'receivable'} onClick={() => changeTab('receivable')}>
            {t("Απαιτήσεις (")}{counts.receivable})
          </TabButton>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={statusFilter}
            onChange={e => changeStatus(e.target.value as '' | FinanceEntryStatus)}
            className="input-field sm:w-48"
          >
            <option value="">{t("Όλες οι καταστάσεις")}</option>
            <option value="pending">{t("Εκκρεμεί")}</option>
            <option value="partial">{t("Μερική εξόφληση")}</option>
            <option value="settled">{t("Εξοφλημένο")}</option>
            <option value="cancelled">{t("Ακυρωμένο")}</option>
          </select>
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="input-field pl-9 sm:w-72"
              placeholder={t("Αναζήτηση αντισυμβαλλομένου, ασθενή, barcode...")}
            />
            {listLoading && (
              <Loader2 className="w-4 h-4 text-primary-500 dark:text-primary-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
            )}
          </div>
        </div>
      </div>

      {/* Λίστα */}
      {loading && entries.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-gray-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t("Φόρτωση ταμείου...")}</div>
      ) : entries.length === 0 ? (
        listMeta.total === 0 && (search || statusFilter || tab !== 'all') ? (
          <div className="text-center py-16 bg-gray-50 dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-600">
            <Search className="w-12 h-12 text-gray-300 dark:text-gray-500 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-400 font-medium">{t("Δεν βρέθηκαν κινήσεις")}</p>
            <p className="text-gray-400 text-sm mt-1">{t("Δοκιμάστε διαφορετικά φίλτρα ή όρο αναζήτησης.")}</p>
          </div>
        ) : (
          <div className="text-center py-16 bg-white dark:bg-gray-800 rounded-xl border border-dashed border-gray-300 dark:border-gray-600">
            <Wallet className="w-12 h-12 text-gray-300 dark:text-gray-500 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-400 font-medium">{t("Δεν υπάρχουν κινήσεις ταμείου")}</p>
            <p className="text-gray-400 text-sm mt-1">
              {t("Καταχωρήστε την πρώτη οφειλή ή απαίτηση με το κουμπί «Νέα κίνηση».")}</p>
          </div>
        )
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="px-4 py-3 font-medium">{t("Αντισυμβαλλόμενος")}</th>
                  <th className="px-4 py-3 font-medium">{t("Περιγραφή")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Ποσό")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Εξοφλήθηκε")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Υπόλοιπο")}</th>
                  <th className="px-4 py-3 font-medium">{t("Λήξη")}</th>
                  <th className="px-4 py-3 font-medium">{t("Κατάσταση")}</th>
                  <th className="px-4 py-3 font-medium text-right">{t("Ενέργειες")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {pageEntries.map(entry => {
                  const balance = round2(Math.max(0, entry.amount - entry.paidAmount));
                  const overdue = isOverdue(entry);
                  const expanded = expandedId === entry.id;

                  return (
                    <Fragment key={entry.id}>
                      <tr className={`hover:bg-gray-50/60 dark:hover:bg-gray-700/40 ${entry.status === 'cancelled' ? 'opacity-60' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-medium text-gray-900 dark:text-gray-100">{entry.partyName}</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${PARTY_TYPE_BADGES[entry.partyType]}`}
                              >
                                {PARTY_TYPE_LABELS[entry.partyType]}
                              </span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                  entry.direction === 'debt'
                                    ? 'bg-rose-50 dark:bg-rose-900/25 text-rose-700 dark:text-rose-300'
                                    : 'bg-emerald-50 dark:bg-emerald-900/25 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {entry.direction === 'debt' ? t("Οφειλή") : t("Απαίτηση")}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                          <p className="max-w-[260px] truncate" title={entry.description || ''}>
                            {entry.description || '—'}
                          </p>
                          <div className="flex flex-wrap gap-x-2 text-xs text-gray-400 mt-0.5">
                            {entry.patientName && <span>{entry.patientName}</span>}
                            {entry.referralBarcode && <span>· {entry.referralBarcode}</span>}
                            <span>· {formatDate(entry.issueDate)}</span>
                          </div>
                          {entry.source?.system === 'emporiko-documents' && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-gray-300 font-medium">
                                Emporiko #{entry.source.documentId || '—'}
                              </span>
                              {entry.source.documentType && (
                                <span
                                  className={`px-1.5 py-0.5 rounded font-medium ${
                                    entry.source.documentType === 'receipt'
                                      ? 'bg-emerald-50 dark:bg-emerald-900/25 text-emerald-700 dark:text-emerald-300'
                                      : entry.source.documentType === 'credit'
                                      ? 'bg-sky-50 dark:bg-sky-900/25 text-sky-700 dark:text-sky-300'
                                      : 'bg-indigo-50 dark:bg-indigo-900/25 text-indigo-700 dark:text-indigo-300'
                                  }`}
                                >
                                  {entry.source.documentType === 'receipt'
                                    ? t("Είσπραξη")
                                    : entry.source.documentType === 'credit'
                                    ? t("Πιστωτικό")
                                    : t("Τιμολόγιο")}
                                </span>
                              )}
                              {entry.source.netAmount !== undefined && (
                                <span className="text-gray-400">
                                  {t("καθαρό")} {formatMoney(entry.source.netAmount)}
                                  {entry.source.vatAmount !== undefined
                                    ? ` ${t("· ΦΠΑ")} ${formatMoney(entry.source.vatAmount)}`
                                    : ''}
                                </span>
                              )}
                              {entry.source.einvoiceUrl && (
                                <a
                                  href={entry.source.einvoiceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-primary-600 dark:text-primary-400 hover:underline"
                                >
                                  e-invoice
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">
                          {formatMoney(entry.amount)}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600 dark:text-gray-300 whitespace-nowrap">
                          {formatMoney(entry.paidAmount)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${
                            balance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-green-600 dark:text-green-400'
                          }`}
                        >
                          {formatMoney(balance)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={overdue ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-600 dark:text-gray-300'}>
                            {formatDate(entry.dueDate)}
                          </span>
                          {overdue && (
                            <span className="block text-[11px] text-red-500 font-medium">{t("Ληξιπρόθεσμο")}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLORS[entry.status]}`}
                          >
                            {STATUS_LABELS[entry.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {stripeConfigured && balance > 0 && entry.status !== 'cancelled' && (
                              <button
                                onClick={() =>
                                  handleStripeCheckout(
                                    entry,
                                    round2(Math.max(0, entry.amount - entry.paidAmount))
                                  )
                                }
                                disabled={Boolean(stripeRedirectingId)}
                                className="flex items-center gap-1 px-2 py-1 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-[11px] font-medium disabled:opacity-50 whitespace-nowrap"
                                title={`${t("Εξόφληση")} ${formatMoney(balance)} ${t("με κάρτα μέσω Stripe")}`}
                              >
                                {stripeRedirectingId === entry.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CreditCard className="w-3.5 h-3.5" />
                                )}
                                Stripe
                              </button>
                            )}
                            <button
                              onClick={() => togglePayments(entry)}
                              className="p-1.5 text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-lg transition-colors"
                              title={balance > 0 ? t("Καταχώρηση εξόφλησης") : t("Ιστορικό εξοφλήσεων")}
                            >
                              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                            {entry.status === 'cancelled' ? (
                              <button
                                onClick={() => handleToggleCancel(entry)}
                                className="p-1.5 text-gray-400 hover:text-green-600 dark:hover:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/25 rounded-lg transition-colors"
                                title={t("Επαναφορά")}
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleToggleCancel(entry)}
                                className="p-1.5 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/25 rounded-lg transition-colors"
                                title={t("Ακύρωση κίνησης")}
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => handleDelete(entry)}
                              className="p-1.5 text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/25 rounded-lg transition-colors"
                              title={t("Διαγραφή")}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {expanded && (
                        <tr className="bg-gray-50/70 dark:bg-gray-900/70">
                          <td colSpan={8} className="px-4 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div>
                                <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
                                  {t("Ιστορικό εξοφλήσεων")}</h4>
                                {entry.payments.length === 0 ? (
                                  <p className="text-sm text-gray-400">{t("Δεν υπάρχουν καταχωρήσεις.")}</p>
                                ) : (
                                  <ul className="space-y-1.5">
                                    {entry.payments.map(payment => {
                                      const stripeLink = stripePaymentLink(payment);
                                      return (
                                        <li
                                          key={payment.id}
                                          className="flex items-center justify-between gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm"
                                        >
                                          <div>
                                            <span className="font-medium text-gray-900 dark:text-gray-100">
                                              {formatMoney(payment.amount)}
                                            </span>
                                            <span className="text-gray-400 text-xs ml-2">
                                              {formatDate(payment.paidAt)}
                                              {payment.method ? ` · ${payment.method}` : ''}
                                            </span>
                                            {stripeLink && (
                                              <a
                                                href={stripeLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline"
                                                title={
                                                  payment.stripeReceiptUrl
                                                    ? t("Απόδειξη Stripe")
                                                    : t("Άνοιγμα πληρωμής στο Stripe Dashboard")
                                                }
                                              >
                                                <ExternalLink className="w-3 h-3" />
                                                {payment.stripeReceiptUrl ? t("Απόδειξη") : 'Stripe'}
                                              </a>
                                            )}
                                          </div>
                                          <button
                                            onClick={() => handleDeletePayment(entry, payment.id)}
                                            className="text-gray-300 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400"
                                            title={t("Ακύρωση καταχώρησης")}
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>

                              {entry.status !== 'cancelled' && balance > 0 && (
                                <div>
                                  <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
                                    {t("Νέα εξόφληση / είσπραξη")}</h4>
                                  {paymentError && (
                                    <div className="mb-2 p-2 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-xs flex items-center gap-1.5">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      {paymentError}
                                    </div>
                                  )}
                                  <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0.01"
                                      max={balance}
                                      value={payAmount}
                                      onChange={e => setPayAmount(e.target.value)}
                                      className="input-field sm:w-28"
                                      placeholder={t("Ποσό")}
                                    />
                                    <input
                                      type="date"
                                      value={payDate}
                                      onChange={e => setPayDate(e.target.value)}
                                      className="input-field sm:w-40"
                                    />
                                    <select
                                      value={payMethod}
                                      onChange={e => setPayMethod(e.target.value)}
                                      className="input-field sm:w-40"
                                    >
                                      {PAYMENT_METHODS.map(method => (
                                        <option key={method} value={method}>
                                          {t(method)}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      onClick={() => handleAddPayment(entry)}
                                      disabled={paymentSaving}
                                      className="flex items-center justify-center gap-1.5 bg-primary-600 text-white px-3 py-2 rounded-lg hover:bg-primary-700 transition-colors text-sm font-medium disabled:opacity-50 whitespace-nowrap"
                                    >
                                      {paymentSaving ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-4 h-4" />
                                      )}
                                      {t("Καταχώρηση")}</button>
                                    {stripeConfigured && (
                                      <button
                                        onClick={() => handleStripeCheckout(entry)}
                                        disabled={paymentSaving || stripeRedirectingId === entry.id}
                                        className="flex items-center justify-center gap-1.5 bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium disabled:opacity-50 whitespace-nowrap"
                                        title={t("Πληρωμή με κάρτα μέσω της ασφαλούς σελίδας Stripe")}
                                      >
                                        {stripeRedirectingId === entry.id ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <CreditCard className="w-4 h-4" />
                                        )}
                                        Stripe
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-400 mt-1">
                                    {t("Υπόλοιπο προς εξόφληση:")} {formatMoney(balance)}
                                    {stripeConfigured && (
                                      <span className="ml-1">
                                        {t("· Με το «Stripe» εξοφλείται με κάρτα το ποσό που συμπληρώσατε.")}</span>
                                    )}
                                  </p>
                                </div>
                              )}
                            </div>

                            {entry.notes && (
                              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400 border-t border-gray-200 dark:border-gray-700 pt-3">
                                <span className="font-medium">{t("Σημειώσεις:")} </span>
                                {entry.notes}
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/60 px-4 py-3 text-sm">
            <span className="text-gray-500 dark:text-gray-400">
              {listMeta.total === 0
                ? t("0 κινήσεις")
                : `${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(
                    currentPage * PAGE_SIZE,
                    listMeta.total
                  )} ${t("από")} ${listMeta.total} ${listMeta.total === 1 ? t("κίνηση") : t("κινήσεις")}`}
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-gray-500 dark:text-gray-400">
                {t("Σύνολο:")} <span className="font-medium text-gray-800 dark:text-gray-200">{formatMoney(filteredTotals.amount)}</span>
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                {t("Εξοφλημένα:")}{' '}
                <span className="font-medium text-gray-800 dark:text-gray-200">{formatMoney(filteredTotals.paid)}</span>
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                {t("Υπόλοιπο:")}{' '}
                <span className="font-semibold text-rose-600 dark:text-rose-400">{formatMoney(filteredTotals.balance)}</span>
              </span>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-gray-100 dark:border-gray-700 px-4 py-3">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
                {t("Προηγούμενη")}</button>

              <div className="flex items-center gap-1">
                {getPageNumbers(currentPage, totalPages).map((item, index) =>
                  item === '…' ? (
                    <span key={`gap-${index}`} className="px-1 text-gray-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      onClick={() => setPage(item)}
                      className={`min-w-[32px] px-2 py-1.5 text-sm rounded-lg font-medium transition-colors ${
                        item === currentPage
                          ? 'bg-primary-600 text-white'
                          : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>

              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t("Επόμενη")}<ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Επιλογή έτους για εκτύπωση / εξαγωγή */}
      {exportDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
          <div className="w-full max-w-sm bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-700">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                {exportAction === 'print' ? (
                  <Printer className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                ) : (
                  <FileText className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                )}
                {exportAction === 'print' ? t("Εκτύπωση ταμείου") : t("Εξαγωγή CSV")}
              </h3>
              <button
                onClick={() => setExportDialogOpen(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                title={t("Κλείσιμο")}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Έτος")}</label>
                <select
                  value={exportYear}
                  onChange={e => setExportYear(e.target.value)}
                  className="input-field"
                >
                  <option value="">
                    {t("Όλα τα έτη (")}{years.reduce((sum, item) => sum + item.count, 0)})
                  </option>
                  {years.map(item => (
                    <option key={item.year} value={item.year}>
                      {item.year} ({item.count})
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400">
                {exportAction === 'print'
                  ? t("Ανοίγει η προεπισκόπηση εκτύπωσης με τις κινήσεις του επιλεγμένου έτους.")
                  : t("Το αρχείο περιλαμβάνει όλες τις κινήσεις του επιλεγμένου έτους.")}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/60 rounded-b-xl">
              <button
                onClick={() => setExportDialogOpen(false)}
                className="px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-200"
              >
                {t("Άκυρο")}</button>
              <button
                onClick={() => runExport(exportAction)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg"
              >
                {exportAction === 'print' ? (
                  <>
                    <Printer className="w-4 h-4" />
                    {t("Εκτύπωση")}</>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    {t("Εξαγωγή")}</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Προεπισκόπηση εκτύπωσης */}
      {printPreview && printTotals && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-gray-900/60 dark:bg-black/70 p-4 print:p-0 print:bg-white print:static print:z-auto">
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-2xl print:max-w-none print:overflow-visible print:rounded-none print:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 dark:border-gray-700 px-4 py-3 print:hidden">
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {t("Προεπισκόπηση εκτύπωσης —")} {printPreview.year || t("Όλα τα έτη")}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {printTotals.count}  {t("κινήσεις · Αν δεν ανοίξει ο διάλογος εκτύπωσης, πατήστε")}{' '}
                  <kbd className="px-1 py-0.5 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600 text-[10px]">Ctrl</kbd>
                  +
                  <kbd className="px-1 py-0.5 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600 text-[10px]">P</kbd>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPrintPreview(null)}
                  className="px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-200"
                >
                  {t("Κλείσιμο")}</button>
                <button
                  onClick={openPrintWindow}
                  className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg"
                  title={t("Άνοιγμα σε νέα καρτέλα για εκτύπωση")}
                >
                  <ExternalLink className="w-4 h-4" />
                  {t("Νέα καρτέλα")}</button>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg"
                >
                  <Printer className="w-4 h-4" />
                  {t("Εκτύπωση")}</button>
              </div>
            </div>

            <div id="finance-print-area" className="flex-1 overflow-auto p-6 print:p-0 print:overflow-visible">
              <div className="mb-4">
                <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">{t("Ταμείο — Οφειλές &amp; Απαιτήσεις")}</h1>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {t("Έτος:")} {printPreview.year || t("Όλα τα έτη")}  {t("· Κινήσεις:")} {printTotals.count}  {t("· Εκτύπωση:")}{' '}
                  {new Date().toLocaleString(dateLocale())}
                </p>
              </div>

              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Ημερομηνία")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Τύπος")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Αντισυμβαλλόμενος")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Κατηγορία")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Περιγραφή")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Ασθενής")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right">{t("Ποσό")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right">{t("Εξοφλημένο")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right">{t("Υπόλοιπο")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Λήξη")}</th>
                    <th className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-left">{t("Κατάσταση")}</th>
                  </tr>
                </thead>
                <tbody>
                  {printPreview.rows.map(entry => {
                    const balance = round2(Math.max(0, entry.amount - entry.paidAmount));
                    return (
                      <tr key={entry.id}>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 whitespace-nowrap">
                          {formatDate(entry.issueDate)}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">
                          {entry.direction === 'debt' ? t("Οφειλή") : t("Απαίτηση")}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">{entry.partyName}</td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">
                          {PARTY_TYPE_LABELS[entry.partyType]}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">{entry.description || ''}</td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">{entry.patientName || ''}</td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                          {formatMoney(entry.amount)}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                          {formatMoney(entry.paidAmount)}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                          {formatMoney(balance)}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 whitespace-nowrap">
                          {formatDate(entry.dueDate)}
                        </td>
                        <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1">
                          {STATUS_LABELS[entry.status]}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 dark:bg-gray-900 font-semibold">
                    <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1" colSpan={6}>
                      {t("Σύνολα")}</td>
                    <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                      {formatMoney(printTotals.amount)}
                    </td>
                    <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                      {formatMoney(printTotals.paid)}
                    </td>
                    <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1 text-right whitespace-nowrap">
                      {formatMoney(printTotals.balance)}
                    </td>
                    <td className="border border-gray-300 dark:border-gray-600 px-1.5 py-1" colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Αριθμοί σελίδων με αποσιωπητικά για μεγάλο εύρος */
function getPageNumbers(current: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  const sorted = Array.from(pages)
    .filter(pageNumber => pageNumber >= 1 && pageNumber <= total)
    .sort((a, b) => a - b);

  const result: Array<number | '…'> = [];
  let previous = 0;
  for (const pageNumber of sorted) {
    if (previous && pageNumber - previous > 1) result.push('…');
    result.push(pageNumber);
    previous = pageNumber;
  }
  return result;
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
        active ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
      }`}
    >
      {children}
    </button>
  );
}

function SummaryCard({
  title,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'blue' | 'purple' | 'emerald' | 'amber';
}) {
  const tones: Record<typeof tone, string> = {
    blue: 'bg-blue-50 dark:bg-blue-900/25 text-blue-600 dark:text-blue-400',
    purple: 'bg-purple-50 dark:bg-purple-900/25 text-purple-600 dark:text-purple-400',
    emerald: 'bg-emerald-50 dark:bg-emerald-900/25 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-50 dark:bg-amber-900/25 text-amber-600 dark:text-amber-400',
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{title}</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1 truncate">{value}</p>
          <p className="text-xs text-gray-400 mt-1 truncate" title={hint}>
            {hint}
          </p>
        </div>
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${tones[tone]}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}
