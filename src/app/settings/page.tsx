'use client';

import { t, useLanguage, dateLocale } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { Settings, User, Mail, Shield, Save, ArrowLeft, CheckCircle, AlertCircle, RefreshCw, Stethoscope, KeyRound, Clock, Beaker, Loader2, Send, Cloud, Settings2, CalendarRange, ExternalLink, Plus, Globe, Sun, Moon, Monitor } from 'lucide-react';

// Admin console — εκεί γίνεται πλέον η ρύθμιση στοιχείων ΗΔΥΚΑ ανά χρήστη.
const ADMIN_CONSOLE_URL = (process.env.NEXT_PUBLIC_ADMIN_URL || 'http://localhost:3002')
  .trim()
  .replace(/\/+$/, '');

export default function SettingsPage() {
  const router = useRouter();
  const { user, isAuthenticated, loading, refreshUser } = useAuth();
  const { lang, setLang } = useLanguage();
  const { preference: themePreference, setPreference: setThemePreference } = useTheme();
  const [displayName, setDisplayName] = useState('');
  const [language, setLanguage] = useState<'el' | 'en'>('el');
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('light');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  // E-Fulfillment (e-Prescription) state — read-only· η ρύθμιση γίνεται από το admin
  const [efState, setEfState] = useState<import('@/lib/api').EfulfillmentState | null>(null);
  const [efMessage, setEfMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Admin: E-Fulfillment config (Api-Key / Base URL) — ρυθμίζονται πλέον από το admin console

  // Στοιχεία Εργαστηρίου — read-only (η επεξεργασία γίνεται από το admin console)
  const [labIdentity, setLabIdentity] = useState<import('@/lib/api').LabIdentity | null>(null);
  const [labProfileSaved, setLabProfileSaved] = useState<{
    labName?: string;
    vatNumber?: string;
    licenseNumber?: string;
  } | null>(null);

  // Κέντρα Αναφοράς (read-only — οι ρυθμίσεις γίνονται από το admin console)
  const [centers, setCenters] = useState<import('@/lib/api').ReferenceCenter[]>([]);
  const [repoLock, setRepoLock] = useState<import('@/lib/api').LabProfileResponse['lock']>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Admin: Hapio (online ραντεβού)
  const [hapioStatus, setHapioStatus] = useState<import('@/lib/api').HapioStatus | null>(null);
  const [hapioLoading, setHapioLoading] = useState(false);
  const [hapioSetupBusy, setHapioSetupBusy] = useState(false);
  const [hapioSyncBusy, setHapioSyncBusy] = useState(false);
  const [hapioMonth, setHapioMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [hapioSyncResult, setHapioSyncResult] = useState<import('@/lib/api').HapioSyncResult | null>(null);
  const [hapioMessage, setHapioMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Ρυθμίσεις ραντεβού (διάρκεια / βήμα ώρας / προσωπικό)
  const [hapioDuration, setHapioDuration] = useState(30);
  const [hapioInterval, setHapioInterval] = useState(15);
  const [hapioResourceId, setHapioResourceId] = useState('');
  const [hapioNewResource, setHapioNewResource] = useState('');
  const [hapioSettingsBusy, setHapioSettingsBusy] = useState(false);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.push('/login');
    }
  }, [loading, isAuthenticated, router]);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName || '');
      setLanguage(user.language === 'en' ? 'en' : 'el');
      setTheme(user.theme === 'dark' || user.theme === 'system' ? user.theme : 'light');
    }
  }, [user]);

  // Φόρτωση κατάστασης E-Fulfillment
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    const loadEfulfillment = async () => {
      try {
        const data = await api.getEfulfillment();
        if (cancelled) return;
        setEfState(data);
        if (data.refreshError) {
          setEfMessage({ type: 'error', text: data.refreshError });
        }
      } catch (err: any) {
        if (!cancelled && err?.message) {
          setEfMessage({ type: 'error', text: err.message });
        }
      }
    };

    loadEfulfillment();
    loadLabProfile();
    loadCenters();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  // Φόρτωση κατάστασης Hapio (admin)
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    const load = async () => {
      try {
        setHapioLoading(true);
        const data = await api.getHapioStatus();
        if (!cancelled) setHapioStatus(data);
      } catch (err: any) {
        if (!cancelled) {
          setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα φόρτωσης Hapio") });
        }
      } finally {
        if (!cancelled) setHapioLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const handleSave = async () => {
    if (!displayName.trim() || displayName.trim().length < 2) {
      setStatus('error');
      setMessage(t("Το όνομα πρέπει να έχει τουλάχιστον 2 χαρακτήρες"));
      return;
    }

    setSaving(true);
    setStatus('idle');

    try {
      await api.updateProfile({ displayName: displayName.trim(), language, theme });
      await refreshUser();
      if (theme !== themePreference) {
        // Αλλαγή θέματος → άμεση εφαρμογή στη διεπαφή
        setThemePreference(theme);
      }
      if (language !== lang) {
        // Αλλαγή γλώσσας → remount της διεπαφής στη νέα γλώσσα
        setLang(language);
        return;
      }
      setStatus('success');
      setMessage(t("Το προφίλ σας ενημερώθηκε επιτυχώς"));
    } catch (err: any) {
      setStatus('error');
      setMessage(err?.message || t("Σφάλμα κατά την ενημέρωση του προφίλ"));
    } finally {
      setSaving(false);
    }
  };

  // ── E-Fulfillment handlers ──

  const loadLabProfile = async () => {
    try {
      const res = await api.getLabProfile();
      setLabIdentity(res.identity);
      setLabProfileSaved(res.profile || null);
      setRepoLock(res.lock ?? null);
    } catch {
      // αγνοείται — η προβολή μένει κενή
    }
  };

  const loadCenters = async () => {
    try {
      const res = await api.getReferenceCenters();
      setCenters(res.centers || []);
    } catch {
      // αγνοείται
    }
  };

  // Αντίστροφη μέτρηση για το κλείδωμα λογαριασμού φορέα
  useEffect(() => {
    if (!repoLock) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [repoLock]);

  const lockRemainingMs = repoLock
    ? Math.max(0, new Date(repoLock.unlockAt).getTime() - nowTick)
    : 0;

  const formatCountdown = (ms: number) => {
    const total = Math.ceil(ms / 1000);
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    return `${mm}:${String(ss).padStart(2, '0')}`;
  };

  // ── Admin: E-Fulfillment config → μεταφέρθηκε στο admin console ──

  // ── Admin: Hapio handlers ──
  const reloadHapioStatus = async () => {
    try {
      setHapioLoading(true);
      setHapioStatus(await api.getHapioStatus());
    } catch (err: any) {
      setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα φόρτωσης Hapio") });
    } finally {
      setHapioLoading(false);
    }
  };

  // Τα πεδία διάρκειας/βήματος/προσωπικού ακολουθούν το status όταν φορτώνει
  useEffect(() => {
    const booking = hapioStatus?.booking;
    if (!booking) return;
    setHapioDuration(booking.durationMinutes ?? 30);
    setHapioInterval(booking.bookableIntervalMinutes ?? 15);
    setHapioResourceId(booking.resourceId ?? '');
  }, [hapioStatus?.booking]);

  const handleHapioCreateResource = async () => {
    const name = hapioNewResource.trim();
    if (!name) return;
    try {
      setHapioSettingsBusy(true);
      setHapioMessage(null);
      const result = await api.createHapioResource(name);
      await api.setHapioResource(result.resource.id);
      setHapioNewResource('');
      setHapioMessage({
        type: 'success',
        text: `${result.message} ${t("και ορίστηκε ως ενεργό προσωπικό.")}`,
      });
      await reloadHapioStatus();
    } catch (err: any) {
      setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα δημιουργίας προσωπικού") });
    } finally {
      setHapioSettingsBusy(false);
    }
  };

  const handleHapioSaveSettings = async () => {
    try {
      setHapioSettingsBusy(true);
      setHapioMessage(null);
      await api.updateHapioService({
        durationMinutes: hapioDuration,
        bookableIntervalMinutes: hapioInterval,
      });
      if (hapioResourceId) {
        await api.setHapioResource(hapioResourceId);
      }
      setHapioMessage({
        type: 'success',
        text: `${t("Οι ρυθμίσεις ραντεβού αποθηκεύτηκαν (διάρκεια")} ${hapioDuration}${t("′, ώρες ανά")} ${hapioInterval}′).`,
      });
      await reloadHapioStatus();
    } catch (err: any) {
      setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα αποθήκευσης ρυθμίσεων") });
    } finally {
      setHapioSettingsBusy(false);
    }
  };

  const handleHapioSetup = async () => {
    try {
      setHapioSetupBusy(true);
      setHapioMessage(null);
      const result = await api.setupHapio();
      setHapioMessage({
        type: 'success',
        text: `${t("Οι προεπιλογές Hapio είναι έτοιμες (")}${result.location.name} · ${result.service.name} · ${result.resource.name}).`,
      });
      await reloadHapioStatus();
    } catch (err: any) {
      setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα ρύθμισης Hapio") });
    } finally {
      setHapioSetupBusy(false);
    }
  };

  const handleHapioMonthSync = async () => {
    if (!/^\d{4}-\d{2}$/.test(hapioMonth)) {
      setHapioMessage({ type: 'error', text: t("Επιλέξτε έγκυρο μήνα (YYYY-MM).") });
      return;
    }
    try {
      setHapioSyncBusy(true);
      setHapioMessage(null);
      setHapioSyncResult(null);
      const result = await api.syncHapio({ month: hapioMonth });
      setHapioSyncResult(result);
      setHapioMessage({
        type: result.skipped.length > 0 ? 'info' : 'success',
        text: `${t("Συγχρονισμός")} ${hapioMonth}: ${result.created} ${t("νέα,")} ${result.updated} ${t("ενημερώθηκαν,")} ${result.skipped.length} ${t("παρέμειναν εκτός (από")} ${result.scanned} bookings).`,
      });
    } catch (err: any) {
      setHapioMessage({ type: 'error', text: err?.message || t("Σφάλμα συγχρονισμού Hapio") });
    } finally {
      setHapioSyncBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary-600 border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  const roleLabels: Record<string, string> = {
    doctor: t("Ιατρός"),
    lab_technician: t("Τεχνικός Εργαστηρίου"),
    admin: t("Διαχειριστής"),
  };

  const formatDateTime = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '—';

  const hoursUntil = (iso?: string | null): number | null => {
    if (!iso) return null;
    return Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 3600000));
  };

  const efProfile = efState?.profile;
  const efExpiresIn = hoursUntil(efState?.expiresAt);
  const efNextRefreshIn = hoursUntil(efState?.nextRefreshAt);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <button
                onClick={() => router.back()}
                className="-ml-1 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-gray-600/60 rounded-lg transition-colors"
                title={t("Επιστροφή")}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <Settings className="w-7 h-7 text-primary-600 dark:text-primary-400 shrink-0" />
              {t("Ρυθμίσεις")}</h1>
            <p className="text-gray-500 dark:text-gray-400 mt-1 ml-10">{t("Διαχείριση του προφίλ σας")}</p>
          </div>
        </div>

        {/* Status message */}
        {status !== 'idle' && (
          <div className={`mb-6 flex items-center gap-2 p-4 rounded-lg ${
            status === 'success'
              ? 'bg-green-50 dark:bg-green-900/25 text-green-800 dark:text-green-200 border border-green-200 dark:border-green-800'
              : 'bg-red-50 dark:bg-red-900/25 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800'
          }`}>
            {status === 'success' ? (
              <CheckCircle className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span className="text-sm font-medium">{message}</span>
          </div>
        )}

        {/* Profile Card */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="p-6 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <User className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              {t("Στοιχεία Προφίλ")}</h2>
          </div>

          <div className="p-6 space-y-6">
            {/* Email (read-only) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                <Mail className="w-4 h-4 inline mr-1.5 text-gray-400" />
                Email
              </label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 cursor-not-allowed text-sm"
              />
              <p className="mt-1 text-xs text-gray-400">{t("Το email δεν μπορεί να αλλάξει")}</p>
            </div>

            {/* Display Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                <User className="w-4 h-4 inline mr-1.5 text-gray-400" />
                {t("Ονοματεπώνυμο")}</label>
              <input
                type="text"
                value={displayName}
                onChange={e => { setDisplayName(e.target.value); setStatus('idle'); }}
                placeholder={t("Το ονοματεπώνυμό σας")}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 outline-none transition-colors"
              />
            </div>

            {/* Role (read-only) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                <Shield className="w-4 h-4 inline mr-1.5 text-gray-400" />
                {t("Ρόλος")}</label>
              <input
                type="text"
                value={roleLabels[user?.role || 'doctor'] || user?.role}
                disabled
                className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 cursor-not-allowed text-sm"
              />
            </div>

            {/* Language */}
            <div>
              <label htmlFor="language-select" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                <Globe className="w-4 h-4 inline mr-1.5 text-gray-400" />
                {t("Γλώσσα")}</label>
              <select
                id="language-select"
                value={language}
                onChange={e => { setLanguage(e.target.value === 'en' ? 'en' : 'el'); setStatus('idle'); }}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm text-gray-900 dark:text-gray-100 outline-none transition-colors"
              >
                <option value="el">Ελληνικά</option>
                <option value="en">English</option>
              </select>
              <p className="mt-1 text-xs text-gray-400">{t("Η προεπιλογή είναι Ελληνικά.")}</p>
            </div>

            {/* Theme */}
            <div>
              <label htmlFor="theme-select" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-2">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4 inline mr-1.5 text-gray-400" />
                ) : theme === 'system' ? (
                  <Monitor className="w-4 h-4 inline mr-1.5 text-gray-400" />
                ) : (
                  <Sun className="w-4 h-4 inline mr-1.5 text-gray-400" />
                )}
                {t("Θέμα")}</label>
              <select
                id="theme-select"
                value={theme}
                onChange={e => {
                  const v = e.target.value;
                  setTheme(v === 'dark' || v === 'system' ? v : 'light');
                  setStatus('idle');
                }}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm text-gray-900 dark:text-gray-100 outline-none transition-colors"
              >
                <option value="light">{t("Φωτεινό")}</option>
                <option value="dark">{t("Σκοτεινό")}</option>
                <option value="system">{t("Σύστημα")}</option>
              </select>
              <p className="mt-1 text-xs text-gray-400">{t("Η προεπιλογή είναι φωτεινό θέμα.")}</p>
            </div>
          </div>

          {/* Actions */}
          <div className="p-6 border-t border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => router.back()}
                className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors"
              >
                {t("Ακύρωση")}</button>
              <button
                type="button"
                onClick={handleSave}
                disabled={
                  saving ||
                  (displayName === (user?.displayName || '') &&
                    language === (user?.language === 'en' ? 'en' : 'el') &&
                    theme === (user?.theme === 'dark' || user?.theme === 'system' ? user.theme : 'light'))
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                {saving ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                    {t("Αποθήκευση...")}</>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {t("Αποθήκευση")}</>
                )}
              </button>
            </div>
          </div>
        </div>

          {/* ── E-Fulfillment Section ── */}
          <div className="mt-8 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {t("Στοιχεία Φορέα (e-Prescription)")}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {t("Σύνδεση με το E-Fulfillment API του e-Prescription για άντληση των στοιχείων σας. Η σύνδεση ανανεώνεται αυτόματα πριν από το 24ωρο όριο του φορέα.")}</p>
            </div>

            <div className="p-6 space-y-6">
              {efMessage && (
                <div
                  className={`flex items-center gap-2 p-4 rounded-lg ${
                    efMessage.type === 'success'
                      ? 'bg-green-50 dark:bg-green-900/25 text-green-800 dark:text-green-200 border border-green-200 dark:border-green-800'
                      : efMessage.type === 'error'
                      ? 'bg-red-50 dark:bg-red-900/25 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800'
                      : 'bg-blue-50 dark:bg-blue-900/25 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {efMessage.type === 'success' ? (
                    <CheckCircle className="w-5 h-5 shrink-0" />
                  ) : efMessage.type === 'error' ? (
                    <AlertCircle className="w-5 h-5 shrink-0" />
                  ) : (
                    <RefreshCw className="w-5 h-5 shrink-0 animate-spin" />
                  )}
                  <span className="text-sm font-medium">{efMessage.text}</span>
                </div>
              )}

              {/* Κατάσταση σύνδεσης */}
              {efState?.hasCredentials && (
                <div className="p-4 bg-gray-50 dark:bg-gray-900 rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                    <span className="text-gray-700 dark:text-gray-200">
                      <Clock className="w-4 h-4 inline mr-1.5 text-gray-400" />
                      {t("Τελευταία άντληση:")} <strong>{formatDateTime(efState.lastSyncAt)}</strong>
                    </span>
                    {efExpiresIn !== null && (
                      <span className="text-gray-600 dark:text-gray-300 text-xs">
                        {t("Λήξη σύνδεσης φορέα:")} {formatDateTime(efState.expiresAt)} ({efExpiresIn}{t("ω)")}</span>
                    )}
                    {efNextRefreshIn !== null && (
                      <span className="text-gray-600 dark:text-gray-300 text-xs">
                        {t("Αυτόματη ανανέωση σε:")} {efNextRefreshIn}{t("ω")}</span>
                    )}
                  </div>
                  {efState.lastError && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {t("Τελευταίο σφάλμα:")} {efState.lastError}
                    </p>
                  )}
                </div>
              )}

              {/* Ληφθέντα στοιχεία */}
              {efProfile && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("Ονοματεπώνυμο")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {efProfile.fullName || '—'}
                    </p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("ΑΜΚΑ")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{efProfile.amka || '—'}</p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("ΑΦΜ")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{efProfile.afm || '—'}</p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("Αρ. Άδειας (etaaRegNo)")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {efProfile.etaaRegNo || '—'}
                    </p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("Κωδικός Ιατρού")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {efProfile.practitionerId || '—'}
                    </p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("Ημ. Γέννησης / Φύλο")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {efProfile.birthDate || '—'}
                      {efProfile.gender
                        ? ` · ${efProfile.gender === 'male' ? t("Άνδρας") : efProfile.gender === 'female' ? t("Γυναίκα") : efProfile.gender}`
                        : ''}
                    </p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">Email</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                      {efProfile.email || '—'}
                    </p>
                  </div>
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                    <p className="text-xs text-gray-400 mb-0.5">{t("Κινητό")}</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{efProfile.mobile || '—'}</p>
                  </div>
                  {efProfile.specialties?.length > 0 && (
                    <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg sm:col-span-2">
                      <p className="text-xs text-gray-400 mb-0.5">{t("Ειδικότητες")}</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {efProfile.specialties.join(', ')}
                      </p>
                    </div>
                  )}
                  {(efProfile.organizationName || efProfile.healthcareServices?.length > 0) && (
                    <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg sm:col-span-2">
                      <p className="text-xs text-gray-400 mb-0.5">{t("Μονάδα / Φορέας")}</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {efProfile.organizationName ||
                          efProfile.healthcareServices?.join(', ') ||
                          '—'}
                      </p>
                    </div>
                  )}
                  {(efProfile.examCenterId || efProfile.userUnitId) && (
                    <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg sm:col-span-2">
                      <p className="text-xs text-gray-400 mb-0.5">{t("Κωδικοί Μονάδας")}</p>
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {efProfile.examCenterId && `examCenterId: ${efProfile.examCenterId}`}
                        {efProfile.examCenterId && efProfile.userUnitId && ' · '}
                        {efProfile.userUnitId && `userUnitId: ${efProfile.userUnitId}`}
                      </p>
                    </div>
                  )}
                  <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg sm:col-span-2">
                    <p className="text-xs text-gray-400 mb-1.5">{t("Δυνατότητες")}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { on: efProfile.isExamCenter, label: t("Εξεταστικό Κέντρο") },
                        { on: efProfile.canExecuteExam, label: t("Εκτέλεση Παραπεμπτικών") },
                        { on: efProfile.canAddExamResults, label: t("Καταχώρηση Αποτελεσμάτων") },
                        { on: efProfile.isPublicHealthProvider, label: t("Δημόσιος Φορέας") },
                      ].map(item => (
                        <span
                          key={item.label}
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            item.on
                              ? 'bg-emerald-50 dark:bg-emerald-900/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-gray-50 dark:bg-gray-900 text-gray-400 border border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          {item.on ? '✓' : '✗'} {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Η ρύθμιση των στοιχείων σύνδεσης γίνεται πλέον από το admin console */}
              <div className="p-4 border border-primary-100 dark:border-primary-800 bg-primary-50/60 dark:bg-primary-900/25 rounded-lg">
                <p className="text-sm font-medium text-primary-900 dark:text-primary-200">
                  <KeyRound className="w-4 h-4 inline mr-1.5" />
                  {efState?.hasCredentials
                    ? t("Στοιχεία σύνδεσης φορέα (ΗΔΥΚΑ)")
                    : t("Δεν έχουν οριστεί στοιχεία σύνδεσης φορέα")}
                </p>
                <p className="text-xs text-primary-800/80 dark:text-primary-300/80 mt-1 leading-relaxed">
                  {t("Τα username/password του φορέα (e-Prescription) τα καταχωρεί πλέον ο διαχειριστής από το")}{' '}
                  <strong>{t("Medisend Admin Console → Χρήστες → ΗΔΥΚΑ")}</strong>{t(". Αποθηκεύονται κρυπτογραφημένα (AES-256-GCM) και χρησιμοποιούνται αυτόματα από όλες τις λειτουργίες.")}</p>
                {ADMIN_CONSOLE_URL && (
                  <a
                    href={ADMIN_CONSOLE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold text-primary-700 dark:text-primary-300 hover:text-primary-800 dark:hover:text-primary-300"
                  >
                    {t("Άνοιγμα admin console")}<ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

            </div>
          </div>

          {/* ── Laboratory identity (read-only — η επεξεργασία γίνεται από το admin) ── */}
          <div className="mt-8 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Beaker className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {t("Στοιχεία Εργαστηρίου")}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {t("Χρησιμοποιούνται στην καταχώρηση αποτελεσμάτων. Η επεξεργασία γίνεται από το")}{' '}
                <strong>{t("Medisend Admin Console → Ρυθμίσεις")}</strong>.
              </p>
            </div>

            <div className="p-6 space-y-4">
              {repoLock && lockRemainingMs > 0 && (
                <div className="p-4 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                        {t("Ο λογαριασμός στο Lab Data Repository είναι κλειδωμένος")}</p>
                      <p className="text-sm text-red-700 dark:text-red-300 mt-1">
                        {t("Απομένουν")}{' '}
                        <strong className="font-mono">{formatCountdown(lockRemainingMs)}</strong>{' '}
                        {t("(έως")}{' '}
                        {new Date(repoLock.unlockAt).toLocaleTimeString(dateLocale())}{t("). Επικοινωνήστε με τον διαχειριστή για άρση του κλειδώματος.")}</p>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <p className="text-xs text-gray-400 mb-0.5">{t("Επωνυμία")}</p>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {labProfileSaved?.labName || labIdentity?.labName || '—'}
                  </p>
                </div>
                <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <p className="text-xs text-gray-400 mb-0.5">{t("ΑΦΜ")}</p>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 font-mono">
                    {labProfileSaved?.vatNumber || labIdentity?.vatNumber || '—'}
                  </p>
                </div>
                <div className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <p className="text-xs text-gray-400 mb-0.5">{t("Κωδικός ΕΟΠΥΥ")}</p>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 font-mono">
                    {labProfileSaved?.licenseNumber || '—'}
                  </p>
                </div>
              </div>

              {labIdentity && (labIdentity.examCenterId || labIdentity.userUnitId) && (
                <div className="p-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs text-gray-600 dark:text-gray-300">
                  <p className="font-medium mb-1">{t("Κωδικοί μονάδας από τα Στοιχεία Φορέα:")}</p>
                  <p className="font-mono">
                    {labIdentity.examCenterId && <>examCenterId: {labIdentity.examCenterId}</>}
                    {labIdentity.userUnitId && <> · userUnitId: {labIdentity.userUnitId}</>}
                    {labIdentity.healthCareUnitId && (
                      <> · healthCareUnitId: {labIdentity.healthCareUnitId}</>
                    )}
                  </p>
                </div>
              )}

              {ADMIN_CONSOLE_URL && (
                <a
                  href={ADMIN_CONSOLE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 dark:text-primary-300 hover:text-primary-800 dark:hover:text-primary-300"
                >
                  {t("Άνοιγμα admin console")}<ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>


          {/* ── Κέντρα Αναφοράς (read-only — ρυθμίζονται από το admin) ── */}
          <div className="mt-8 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Send className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                {t("Κέντρα Αναφοράς")}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {t("Αποστολή εξετάσεων παραπεμπτικού σε εξωτερικό κέντρο (SLIS / Infomed XML). Οι διευθύνσεις, τα credentials και το SENDERCODE ρυθμίζονται από το")}{' '}
                <strong>{t("Medisend Admin Console → Ρυθμίσεις / Χρήστες → Κέντρα")}</strong>.
              </p>
            </div>
            <div className="p-6 space-y-3">
              {centers.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t("Δεν έχετε ορισμένο κέντρο αναφοράς — επικοινωνήστε με τον διαχειριστή.")}</p>
              ) : (
                centers.map(center => (
                  <div
                    key={center.id}
                    className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-700 dark:text-gray-200"
                  >
                    <strong className="text-gray-900 dark:text-gray-100">{center.name}</strong>
                    <span className="text-xs text-gray-400 ml-2">
                      SENDERCODE{' '}
                      <span className="font-mono">{center.config?.senderCode || '—'}</span> · PASSWORD{' '}
                      {center.config?.password || center.config?.hasPassword ? t("ορίστηκε") : '—'}
                    </span>
                  </div>
                ))
              )}
              {ADMIN_CONSOLE_URL && (
                <a
                  href={ADMIN_CONSOLE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 dark:text-primary-300 hover:text-primary-800 dark:hover:text-primary-300"
                >
                  {t("Άνοιγμα admin console")}<ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>



          {/* ── Admin Section: Hapio (online ραντεβού) ── */}
          {isAdmin && (
            <div className="mt-8 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="p-6 border-b border-gray-100 dark:border-gray-700">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  {t("Hapio — Online Ραντεβού")}</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {t("Σύνδεση με το Hapio Booking API. Κάθε ραντεβού που δημιουργείται, αλλάζει ή διαγράφεται στην εφαρμογή αποστέλλεται αυτόματα στο Hapio. Ο συγχρονισμός εισάγει τα bookings ενός ολόκληρου μήνα ως ραντεβού.")}</p>
              </div>

              <div className="p-6 space-y-6">
                {hapioMessage && (
                  <div
                    className={`flex items-center gap-2 p-4 rounded-lg ${
                      hapioMessage.type === 'success'
                        ? 'bg-green-50 dark:bg-green-900/25 text-green-800 dark:text-green-200 border border-green-200 dark:border-green-800'
                        : hapioMessage.type === 'error'
                          ? 'bg-red-50 dark:bg-red-900/25 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800'
                          : 'bg-blue-50 dark:bg-blue-900/25 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {hapioMessage.type === 'success' ? (
                      <CheckCircle className="w-5 h-5 shrink-0" />
                    ) : hapioMessage.type === 'error' ? (
                      <AlertCircle className="w-5 h-5 shrink-0" />
                    ) : (
                      <RefreshCw className="w-5 h-5 shrink-0" />
                    )}
                    <span className="text-sm font-medium">{hapioMessage.text}</span>
                  </div>
                )}

                {/* Ρυθμίσεις ραντεβού: διάρκεια / βήμα ώρας / προσωπικό */}
                {hapioStatus?.configured && hapioStatus.connected && (
                  <div className="border-t border-gray-100 dark:border-gray-700 pt-5">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                      <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      {t("Ρυθμίσεις ραντεβού")}</h3>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {t("Καθορίζουν τι βλέπει ο ασθενής στο online booking: πόσο διαρκεί το ραντεβού, ανά πόσο εμφανίζονται οι διαθέσιμες ώρες και ποιο προσωπικό εξυπηρετεί.")}</p>

                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                          {t("Διάρκεια ραντεβού")}</label>
                        <select
                          value={hapioDuration}
                          onChange={event => setHapioDuration(Number(event.target.value))}
                          disabled={hapioSettingsBusy}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-60"
                        >
                          {[15, 20, 30, 45, 60, 90, 120].map(minutes => (
                            <option key={minutes} value={minutes}>
                              {minutes}  {t("λεπτά")}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                          {t("Διαθέσιμες ώρες ανά")}</label>
                        <select
                          value={hapioInterval}
                          onChange={event => setHapioInterval(Number(event.target.value))}
                          disabled={hapioSettingsBusy}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-60"
                        >
                          {[5, 10, 15, 20, 30, 60].map(minutes => (
                            <option key={minutes} value={minutes}>
                              {minutes}  {t("λεπτά")}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
                          {t("Προσωπικό")}</label>
                        <select
                          value={hapioResourceId}
                          onChange={event => setHapioResourceId(event.target.value)}
                          disabled={hapioSettingsBusy}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-60"
                        >
                          <option value="">{t("— Επιλέξτε —")}</option>
                          {(hapioStatus.options?.resources || []).map(resource => (
                            <option key={resource.id} value={resource.id}>
                              {resource.name}
                            </option>
                          ))}
                        </select>
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            type="text"
                            value={hapioNewResource}
                            onChange={event => setHapioNewResource(event.target.value)}
                            placeholder={t("π.χ. Αιμοληψία 2")}
                            disabled={hapioSettingsBusy}
                            className="flex-1 min-w-0 px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-60"
                          />
                          <button
                            type="button"
                            onClick={handleHapioCreateResource}
                            disabled={!hapioNewResource.trim() || hapioSettingsBusy}
                            title={t("Δημιουργία νέου προσωπικού στο Hapio")}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-900/25 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/40 disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {t("Νέο")}</button>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {t("Τρέχον:")} {hapioStatus.booking?.serviceName || '—'} ·{' '}
                        {hapioStatus.booking?.durationMinutes ?? '—'}{t("′ · ώρες ανά")}{' '}
                        {hapioStatus.booking?.bookableIntervalMinutes ?? '—'}′ ·{' '}
                        {hapioStatus.booking?.resourceName || t("χωρίς προσωπικό")}
                      </p>
                      <button
                        type="button"
                        onClick={handleHapioSaveSettings}
                        disabled={hapioSettingsBusy || hapioSetupBusy || hapioSyncBusy}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-60"
                      >
                        {hapioSettingsBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        {t("Αποθήκευση ρυθμίσεων")}</button>
                    </div>
                  </div>
                )}

                {/* Ρύθμιση */}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={reloadHapioStatus}
                    disabled={hapioLoading || hapioSetupBusy || hapioSyncBusy}
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 disabled:opacity-60"
                  >
                    <RefreshCw className="w-4 h-4" />
                    {t("Ανανέωση")}</button>
                  <button
                    type="button"
                    onClick={handleHapioSetup}
                    disabled={!hapioStatus?.configured || hapioSetupBusy || hapioSyncBusy}
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-900/25 border border-sky-200 dark:border-sky-800 rounded-lg hover:bg-sky-100 dark:hover:bg-sky-900/40 disabled:opacity-60"
                    title={t("Δημιουργία/έλεγχος location, service, resource και ωραρίου")}
                  >
                    {hapioSetupBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Settings2 className="w-4 h-4" />
                    )}
                    {t("Ρύθμιση Hapio")}</button>
                </div>

                {/* Συγχρονισμός μήνα */}
                <div className="border-t border-gray-100 dark:border-gray-700 pt-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                    <CalendarRange className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    {t("Συγχρονισμός μήνα")}</h3>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("Εισάγει όλα τα bookings του Hapio για τον επιλεγμένο μήνα. Τα bookings με")}{' '}
                    <code>patientId</code>  {t("συνδέονται απευθείας· τα online ραντεβού (χωρίς")}{' '}
                    <code>patientId</code>{t(") αντιστοιχίζονται με email/τηλέφωνο ή ονοματεπώνυμο και, αν δεν βρεθούν, δημιουργούν νέο ασθενή με τα στοιχεία της φόρμας.")}</p>

                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">{t("Μήνας")}</label>
                      <input
                        type="month"
                        value={hapioMonth}
                        onChange={event => setHapioMonth(event.target.value)}
                        className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleHapioMonthSync}
                      disabled={hapioSyncBusy || !hapioStatus?.configured}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-60"
                    >
                      {hapioSyncBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4" />
                      )}
                      {t("Συγχρονισμός μήνα")}</button>
                  </div>

                  {hapioSyncResult && (
                    <div className="mt-3 p-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-700 dark:text-gray-200">
                      <p>
                        {t("Σάρωση")} <strong>{hapioSyncResult.scanned}</strong>  {t("bookings · νέα")}{' '}
                        <strong>{hapioSyncResult.created}</strong>  {t("· ενημερώθηκαν")}{' '}
                        <strong>{hapioSyncResult.updated}</strong>  {t("· εκτός")}{' '}
                        <strong>{hapioSyncResult.skipped.length}</strong>
                      </p>
                      {hapioSyncResult.skipped.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs text-amber-800 dark:text-amber-200">
                          {hapioSyncResult.skipped.slice(0, 10).map(item => (
                            <li key={item.bookingId}>
                              {item.bookingId}:{' '}
                              {item.reason === 'MISSING_PATIENT'
                                ? t("λείπει patientId στα metadata")
                                : item.reason === 'UNKNOWN_PATIENT'
                                  ? t("άγνωστος ασθενής")
                                  : item.reason}
                            </li>
                          ))}
                          {hapioSyncResult.skipped.length > 10 && (
                            <li>{t("… και")} {hapioSyncResult.skipped.length - 10}  {t("ακόμη")}</li>
                          )}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

      </div>
    </div>
  );
}
