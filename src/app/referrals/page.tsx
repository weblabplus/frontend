'use client';

import { t, trMap, dateLocale } from '@/lib/i18n';
import { useState, useEffect, useMemo } from 'react';
import { Plus, Loader2, User, Calendar, Trash2, AlertCircle, Search, Pencil, Save, X, FileText, Stethoscope, ChevronDown, ChevronRight, ExternalLink, Building2, RotateCcw, Printer, Barcode } from 'lucide-react';
import { api } from '@/lib/api';

interface Visit {
  id: string;
  patientId: string;
  patientName?: string;
  visitDate: string;
  reason: string;
  diagnosis?: string;
  notes?: string;
  doctorId?: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

interface Referral {
  id: string;
  visitId: string;
  patientId: string;
  patientName?: string;
  visitReason?: string;
  specialty: string;
  reason: string;
  hospital?: string;
  referralDate: string;
  status:
    | 'pending'
    | 'sent'
    | 'received'
    | 'partially_executed'
    | 'fully_executed'
    | 'completed'
    | 'cancelled';
  notes?: string;
  reportUrl?: string;
  doctorId?: string;
  /** Barcode παραπεμπτικού (ΗΔΥΚΑ) — για εκτύπωση/σάρωση. */
  barcode?: string;
  createdAt: string;
  updatedAt: string;
}

const referralStatusLabels: Record<string, string> = trMap({
  pending: 'Εκκρεμεί',
  sent: 'Απεστάλη',
  received: 'Παραλήφθηκε',
  partially_executed: 'Σε εξέλιξη - Μερικώς Εκτελεσμένο',
  fully_executed: 'Σε εξέλιξη - Ολικώς Εκτελεσμένο',
  completed: 'Ολοκληρώθηκε',
  cancelled: 'Ακυρώθηκε',
});

const referralStatusColors: Record<string, string> = {
  pending: 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300',
  sent: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  received: 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300',
  partially_executed: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200',
  fully_executed: 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-200',
  completed: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  cancelled: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
};

const visitStatusLabels: Record<string, string> = trMap({
  scheduled: 'Προγραμματισμένη',
  in_progress: 'Σε εξέλιξη',
  completed: 'Ολοκληρωμένη',
  cancelled: 'Ακυρωμένη',
});

const visitStatusColors: Record<string, string> = {
  scheduled: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  in_progress: 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300',
  completed: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  cancelled: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
};

const specialties = [
  'Καρδιολογία', 'Παθολογία', 'Ορθοπεδική', 'Νευρολογία', 'Ακτινολογία',
  'Δερματολογία', 'Οφθαλμολογία', 'ΩΡΛ', 'Γαστρεντερολογία', 'Πνευμονολογία',
  'Ενδοκρινολογία', 'Αιματολογία', 'Ουρολογία', 'Γυναικολογία', 'Ψυχιατρική',
  'Φυσικοθεραπεία', 'Άλλο',
];

export default function ReferralsPage() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [expandedVisits, setExpandedVisits] = useState<Set<string>>(new Set());

  // Create form
  const [selectedVisitId, setSelectedVisitId] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [reason, setReason] = useState('');
  const [hospital, setHospital] = useState('');
  const [referralDate, setReferralDate] = useState('');
  const [status, setStatus] = useState<Referral['status']>('pending');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editHospital, setEditHospital] = useState('');
  const [editReferralDate, setEditReferralDate] = useState('');
  const [editStatus, setEditStatus] = useState<Referral['status']>('pending');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [visitsData, referralsData] = await Promise.all([
        api.getVisits(),
        api.getReferrals(),
      ]);
      setVisits(visitsData.visits || []);
      setReferrals(referralsData.referrals || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const referralsByVisit = useMemo(() => {
    const map: Record<string, Referral[]> = {};
    for (const r of referrals) {
      if (!map[r.visitId]) map[r.visitId] = [];
      map[r.visitId].push(r);
    }
    return map;
  }, [referrals]);

  const resetForm = () => {
    setSelectedVisitId('');
    setSelectedPatientId('');
    setSpecialty('');
    setReason('');
    setHospital('');
    setReferralDate('');
    setStatus('pending');
    setNotes('');
    setFormError(null);
  };

  const handleVisitSelect = (visitId: string) => {
    setSelectedVisitId(visitId);
    const visit = visits.find(v => v.id === visitId);
    if (visit) {
      setSelectedPatientId(visit.patientId);
      setReferralDate(visit.visitDate);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedVisitId || !specialty || !reason || !referralDate) {
      setFormError(t("Συμπληρώστε όλα τα υποχρεωτικά πεδία (Επίσκεψη, Ειδικότητα, Λόγος, Ημερομηνία)"));
      return;
    }

    try {
      setCreating(true);
      const visit = visits.find(v => v.id === selectedVisitId);
      const data = await api.createReferral({
        visitId: selectedVisitId,
        patientId: selectedPatientId,
        patientName: visit?.patientName || '',
        visitReason: visit?.reason || '',
        specialty,
        reason,
        hospital: hospital || undefined,
        referralDate,
        status,
        notes: notes || undefined,
      });
      setReferrals(prev => [data.referral, ...prev]);
      setExpandedVisits(prev => new Set([...prev, selectedVisitId]));
      resetForm();
      setShowForm(false);
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (referral: Referral) => {
    setEditingId(referral.id);
    setEditSpecialty(referral.specialty);
    setEditReason(referral.reason);
    setEditHospital(referral.hospital || '');
    setEditReferralDate(referral.referralDate);
    setEditStatus(referral.status);
    setEditNotes(referral.notes || '');
    setFormError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setFormError(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingId || !editSpecialty || !editReason || !editReferralDate) {
      setFormError(t("Συμπληρώστε όλα τα υποχρεωτικά πεδία"));
      return;
    }

    try {
      setSaving(true);
      const data = await api.updateReferral(editingId, {
        specialty: editSpecialty,
        reason: editReason,
        hospital: editHospital || null,
        referralDate: editReferralDate,
        status: editStatus,
        notes: editNotes || null,
      });
      setReferrals(prev => prev.map(r => (r.id === editingId ? data.referral : r)));
      cancelEdit();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  /**
   * Εκτύπωση παραπεμπτικού με barcode (ΗΔΥΚΑ) και κωδικό παραπεμπτικού,
   * που χρησιμοποιεί ο αναλυτής στο host query.
   */
  const handlePrintReferral = (referral: Referral) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    const esc = (value?: string) =>
      String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
    win.document.write(`<!doctype html><html lang="el"><head><meta charset="utf-8" />
<title>${t("Παραπεμπτικό")} ${esc(referral.id)}</title>
<style>
  body { font-family: "Segoe UI", Arial, sans-serif; padding: 24px; color: #111827; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .muted { color: #6b7280; font-size: 12px; margin-bottom: 18px; }
  .section { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px 16px; margin-bottom: 14px; }
  .section h3 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: #6b7280; margin: 0 0 8px; }
  p { margin: 4px 0; font-size: 13px; }
  .label { display: inline-block; min-width: 170px; color: #4b5563; }
  .barcode { font-family: Consolas, monospace; font-size: 20px; font-weight: 700; letter-spacing: .12em; }
  .code { font-family: Consolas, monospace; font-size: 12px; }
  @media print { body { padding: 8px; } }
</style></head><body>
  <h1>${t("Παραπεμπτικό εξετάσεων")}</h1>
  <p class="muted">${t("Εκτύπωση")} ${new Date().toLocaleString(dateLocale())}</p>

  <div class="section">
    <h3>${t("Στοιχεία ασθενούς")}</h3>
    <p><span class="label">${t("Ονοματεπώνυμο:")}</span> ${esc(referral.patientName || '-')}</p>
  </div>

  <div class="section">
    <h3>${t("Στοιχεία παραπεμπτικού")}</h3>
    <p><span class="label">${t("Ειδικότητα:")}</span> ${esc(referral.specialty || '-')}</p>
    <p><span class="label">${t("Αιτιολογία:")}</span> ${esc(referral.reason || '-')}</p>
    <p><span class="label">${t("Ημερομηνία:")}</span> ${esc(referral.referralDate || '-')}</p>
    <p><span class="label">${t("Νοσοκομείο:")}</span> ${esc(referral.hospital || '-')}</p>
    <p><span class="label">${t("Κατάσταση:")}</span> ${esc(referralStatusLabels[referral.status] || referral.status)}</p>
    <p><span class="label">${t("Παρατηρήσεις:")}</span> ${esc(referral.notes || '-')}</p>
  </div>

  <div class="section">
    <h3>${t("Barcode &amp; κωδικός για τον αναλυτή")}</h3>
    <p><span class="label">${t("Barcode παραπεμπτικού:")}</span>
      <span class="barcode">${esc(referral.barcode || '—')}</span></p>
    <p><span class="label">${t("Κωδικός παραπεμπτικού:")}</span>
      <span class="code">${esc(referral.id)}</span></p>
    <p class="muted">${t("Ο αναλυτής κάνει host query με τον κωδικό παραπεμπτικού.")}</p>
  </div>
  <script>window.onload = function () { window.print(); };</script>
</body></html>`);
    win.document.close();
  };

  const handleDelete = async (id: string, status?: string) => {    // Εκτελεσμένα παραπεμπτικά δεν διαγράφονται
    if (status === 'partially_executed' || status === 'fully_executed') {
      setError(
        t("Το παραπεμπτικό είναι εκτελεσμένο στον φορέα και δεν μπορεί να διαγραφεί. ") +
          t("Ακυρώστε πρώτα την εκτέλεση.")
      );
      return;
    }
    if (!confirm(t("Είστε βέβαιοι ότι θέλετε να διαγράψετε αυτό το παραπεμπτικό;"))) return;
    try {
      await api.deleteReferral(id);
      setReferrals(prev => prev.filter(r => r.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const handleCancelExecution = async (referral: Referral) => {
    const isFull = referral.status === 'fully_executed';
    const ok = confirm(
      isFull
        ? t("Ακύρωση ολικής εκτέλεσης του παραπεμπτικού στον φορέα (ΗΔΙΚΑ);")
        : t("Ακύρωση μερικής εκτέλεσης του παραπεμπτικού στον φορέα (ΗΔΙΚΑ);")
    );
    if (!ok) return;

    setCancelingId(referral.id);
    setError('');
    try {
      await api.cancelReferralExecution(referral.id);
      setReferrals(prev =>
        prev.map(r => (r.id === referral.id ? { ...r, status: 'pending' as Referral['status'] } : r))
      );
    } catch (err: any) {
      setError(
        err.code === 'RESULTS_ENTERED' || err.status === 409
          ? t("Δεν είναι δυνατή η ακύρωση: έχουν ήδη καταχωρηθεί αποτελέσματα στις εξετάσεις.")
          : err.message || t("Αποτυχία ακύρωσης εκτέλεσης.")
      );
    } finally {
      setCancelingId(null);
    }
  };

  const toggleVisit = (visitId: string) => {
    setExpandedVisits(prev => {
      const next = new Set(prev);
      if (next.has(visitId)) next.delete(visitId);
      else next.add(visitId);
      return next;
    });
  };

  const filteredVisits = search
    ? visits.filter(v =>
        (v.patientName || '').toLowerCase().includes(search.toLowerCase()) ||
        v.reason.toLowerCase().includes(search.toLowerCase()) ||
        (v.diagnosis && v.diagnosis.toLowerCase().includes(search.toLowerCase())) ||
        referralsByVisit[v.id]?.some(r =>
          r.specialty.toLowerCase().includes(search.toLowerCase()) ||
          r.reason.toLowerCase().includes(search.toLowerCase()) ||
          (r.hospital && r.hospital.toLowerCase().includes(search.toLowerCase()))
        )
      )
    : visits;

  const refCountByVisit = (visitId: string) => referralsByVisit[visitId]?.length || 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <FileText className="w-7 h-7 text-primary-600 dark:text-primary-400 shrink-0" />
            {t("Παραπεμπτικά")}</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">{t("Διαχείριση παραπεμπτικών ανά επίσκεψη")}</p>
        </div>
        <button
          onClick={() => { resetForm(); setShowForm(!showForm); }}
          disabled={visits.length === 0}
          className="flex items-center gap-2 bg-primary-600 text-white px-4 py-2.5 rounded-lg hover:bg-primary-700 transition-colors font-medium text-sm shadow-sm disabled:opacity-50 disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
          title={visits.length === 0 ? t("Απαιτείται πρώτα καταχώρηση επίσκεψης") : ''}
        >
          <Plus className="w-4 h-4" />
          {showForm ? t("Απόκρυψη φόρμας") : t("Νέο Παραπεμπτικό")}
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mb-4 p-4 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-red-700 dark:text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
          <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600 dark:hover:text-red-400">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* No visits warning */}
      {!loading && visits.length === 0 && (
        <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800 rounded-lg flex items-center gap-3 text-amber-700 dark:text-amber-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div>
            <p className="font-medium">{t("Δεν υπάρχουν επισκέψεις")}</p>
            <p>{t("Πρέπει πρώτα να καταχωρήσετε μια επίσκεψη από την καρτέλα «Επισκέψεις» για να δημιουργήσετε παραπεμπτικά.")}</p>
          </div>
        </div>
      )}

      {/* Create Form */}
      {showForm && (
        <div className="mb-6 p-4 sm:p-6 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary-600 dark:text-primary-400" />
            {t("Νέο Παραπεμπτικό")}</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            {formError && (
              <div className="p-3 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {formError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <Stethoscope className="w-3.5 h-3.5 inline mr-1" />
                  {t("Επίσκεψη *")}</label>
                <select
                  value={selectedVisitId}
                  onChange={(e) => handleVisitSelect(e.target.value)}
                  className="input-field"
                  required
                >
                  <option value="">{t("-- Επιλέξτε επίσκεψη --")}</option>
                  {visits.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.patientName || t("Άγνωστος")} — {new Date(v.visitDate).toLocaleDateString(dateLocale())} — {v.reason}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">{t("Κάθε παραπεμπτικό πρέπει να συνδέεται με μια επίσκεψη")}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Ειδικότητα *")}</label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="input-field"
                  required
                >
                  <option value="">{t("-- Επιλέξτε ειδικότητα --")}</option>
                  {specialties.map(s => (
                    <option key={s} value={s}>{t(s)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Κατάσταση")}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Referral['status'])}
                  className="input-field"
                >
                  <option value="pending">{t("⏳ Εκκρεμεί")}</option>
                  <option value="sent">{t("📤 Απεστάλη")}</option>
                  <option value="received">{t("📥 Παραλήφθηκε")}</option>
                  <option value="partially_executed">{t("🔄 Σε εξέλιξη - Μερικώς Εκτελεσμένο")}</option>
                  <option value="fully_executed">{t("🔄 Σε εξέλιξη - Ολικώς Εκτελεσμένο")}</option>
                  <option value="completed">{t("✅ Ολοκληρώθηκε")}</option>
                  <option value="cancelled">{t("❌ Ακυρώθηκε")}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <Calendar className="w-3.5 h-3.5 inline mr-1" />
                  {t("Ημερομηνία Παραπεμπτικού *")}</label>
                <input
                  type="date"
                  value={referralDate}
                  onChange={(e) => setReferralDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
                  <Building2 className="w-3.5 h-3.5 inline mr-1" />
                  {t("Νοσοκομείο / Κλινική")}</label>
                <input
                  type="text"
                  value={hospital}
                  onChange={(e) => setHospital(e.target.value)}
                  className="input-field"
                  placeholder={t("π.χ. Γενικό Νοσοκομείο Αθηνών")}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Λόγος Παραπομπής *")}</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="input-field"
                  placeholder={t("π.χ. Υπερηχογράφημα καρδιάς, Αξονική θώρακος")}
                  required
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Σημειώσεις")}</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-field min-h-[70px]"
                  placeholder={t("Κλινικές πληροφορίες, ευρήματα...")}
                  rows={2}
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
                {creating ? t("Δημιουργία...") : t("Δημιουργία")}
              </button>
              <button
                type="button"
                onClick={() => { setShowForm(false); resetForm(); }}
                className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 text-sm"
              >
                {t("Άκυρο")}</button>
            </div>
          </form>
        </div>
      )}

      {/* Search */}
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field pl-9"
          placeholder={t("Αναζήτηση σε επισκέψεις και παραπεμπτικά...")}
        />
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12 text-gray-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t("Φόρτωση δεδομένων...")}</div>
      )}

      {/* Empty search */}
      {!loading && visits.length > 0 && filteredVisits.length === 0 && (
        <div className="text-center py-16 bg-gray-50 dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-600">
          <Search className="w-12 h-12 text-gray-300 dark:text-gray-500 mx-auto mb-3" />
          <p className="text-gray-500 dark:text-gray-400 font-medium">{t("Δεν βρέθηκαν αποτελέσματα")}</p>
          <p className="text-gray-400 text-sm mt-1">{t("Δοκιμάστε διαφορετικό όρο αναζήτησης")}</p>
        </div>
      )}

      {/* Visits with nested Referrals */}
      {!loading && filteredVisits.map(visit => {
        const visitReferrals = referralsByVisit[visit.id] || [];
        const isExpanded = expandedVisits.has(visit.id) || search.length > 0;

        return (
          <div key={visit.id} className="mb-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
            {/* Visit Header */}
            <button
              onClick={() => toggleVisit(visit.id)}
              className="w-full p-4 flex items-center justify-between gap-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors text-left"
            >
              <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/50 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-medium text-gray-900 dark:text-gray-100 break-words">
                      {visit.patientName || t("Άγνωστος")}
                    </p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${visitStatusColors[visit.status]}`}>
                      {visitStatusLabels[visit.status]}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 shrink-0" />
                      {new Date(visit.visitDate).toLocaleDateString(dateLocale())}
                    </span>
                    <span>·</span>
                    <span className="break-words">{visit.reason}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${refCountByVisit(visit.id) > 0 ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300' : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'}`}>
                  {refCountByVisit(visit.id)}
                  <span className="hidden sm:inline"> {refCountByVisit(visit.id) === 1 ? t("παραπεμπτικό") : t("παραπεμπτικά")}</span>
                </span>
                {isExpanded ? <ChevronDown className="w-5 h-5 text-gray-400" /> : <ChevronRight className="w-5 h-5 text-gray-400" />}
              </div>
            </button>

            {/* Expanded: Referrals list */}
            {isExpanded && (
              <div className="border-t border-gray-100 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/50">
                {visitReferrals.length === 0 ? (
                  <div className="p-6 text-center text-gray-400 text-sm">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-gray-300 dark:text-gray-500" />
                    {t("Δεν υπάρχουν παραπεμπτικά για αυτή την επίσκεψη")}</div>
                ) : (
                  <div className="divide-y divide-gray-100 dark:divide-gray-700">
                    {visitReferrals.map(referral => (
                      <div key={referral.id} className="p-4 sm:pl-12">
                        {editingId === referral.id ? (
                          /* Edit Mode */
                          <form onSubmit={handleUpdate} className="space-y-3">
                            {formError && (
                              <div className="p-2 bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
                                <AlertCircle className="w-4 h-4" />
                                {formError}
                              </div>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Ειδικότητα *")}</label>
                                <select value={editSpecialty} onChange={(e) => setEditSpecialty(e.target.value)} className="input-field text-sm">
                                  <option value="">{t("-- Επιλέξτε --")}</option>
                                  {specialties.map(s => <option key={s} value={s}>{t(s)}</option>)}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Κατάσταση")}</label>
                                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Referral['status'])} className="input-field text-sm">
                                  <option value="pending">{t("⏳ Εκκρεμεί")}</option>
                                  <option value="sent">{t("📤 Απεστάλη")}</option>
                                  <option value="received">{t("📥 Παραλήφθηκε")}</option>
                                  <option value="partially_executed">{t("🔄 Σε εξέλιξη - Μερικώς Εκτελεσμένο")}</option>
                                  <option value="fully_executed">{t("🔄 Σε εξέλιξη - Ολικώς Εκτελεσμένο")}</option>
                                  <option value="completed">{t("✅ Ολοκληρώθηκε")}</option>
                                  <option value="cancelled">{t("❌ Ακυρώθηκε")}</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Ημερομηνία *")}</label>
                                <input type="date" value={editReferralDate} onChange={(e) => setEditReferralDate(e.target.value)} className="input-field text-sm" required />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Νοσοκομείο")}</label>
                                <input type="text" value={editHospital} onChange={(e) => setEditHospital(e.target.value)} className="input-field text-sm" />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Λόγος *")}</label>
                                <input type="text" value={editReason} onChange={(e) => setEditReason(e.target.value)} className="input-field text-sm" required />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-xs font-medium text-gray-700 dark:text-gray-200 mb-1">{t("Σημειώσεις")}</label>
                                <textarea value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="input-field text-sm min-h-[60px]" rows={2} />
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button type="submit" disabled={saving} className="flex items-center gap-1.5 bg-primary-600 text-white px-3 py-1.5 rounded-lg hover:bg-primary-700 transition-colors text-sm disabled:opacity-50">
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                {t("Αποθήκευση")}</button>
                              <button type="button" onClick={cancelEdit} className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 px-3 py-1.5 text-sm">
                                <X className="w-4 h-4" />  {t("Άκυρο")}</button>
                            </div>
                          </form>
                        ) : (
                          /* View Mode */
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 sm:gap-3 min-w-0 flex-1">
                              <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center shrink-0 mt-0.5">
                                <FileText className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-medium text-gray-800 dark:text-gray-200 text-sm">{referral.specialty}</p>
                                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${referralStatusColors[referral.status]}`}>
                                    {referralStatusLabels[referral.status]}
                                  </span>
                                </div>
                                <p className="text-sm text-gray-600 dark:text-gray-300 mt-0.5 break-words">{referral.reason}</p>
                                <div className="flex items-center gap-2 text-xs text-gray-400 mt-1 flex-wrap">
                                  <span className="flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    {new Date(referral.referralDate).toLocaleDateString(dateLocale())}
                                  </span>
                                  {referral.hospital && (
                                    <>
                                      <span>·</span>
                                      <span className="flex items-center gap-1">
                                        <Building2 className="w-3 h-3" />
                                        {referral.hospital}
                                      </span>
                                    </>
                                  )}
                                </div>
                                {referral.notes && (
                                  <p className="text-xs text-gray-400 mt-1 italic">"{referral.notes}"</p>
                                )}
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-sky-50 dark:bg-sky-900/25 px-1.5 py-0.5 font-medium text-sky-700 dark:text-sky-300 ring-1 ring-inset ring-sky-100 dark:ring-sky-800">
                                    <Barcode className="w-3 h-3 shrink-0" />
                                    {t("Barcode παραπεμπτικού")}</span>
                                  <code className="font-mono text-[11px] font-semibold text-gray-700 dark:text-gray-200 break-all">
                                    {referral.barcode || '—'}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => void navigator.clipboard?.writeText(referral.barcode || '')}
                                    className="p-1 text-gray-300 dark:text-gray-500 transition-colors hover:text-primary-500 dark:hover:text-primary-400"
                                    title={t("Αντιγραφή barcode")}
                                  >
                                    <FileText className="w-3 h-3" />
                                  </button>
                                  <span className="text-gray-300 dark:text-gray-500">·</span>
                                  <span className="text-[11px] text-gray-500 dark:text-gray-400">{t("Κωδικός:")}</span>
                                  <code className="font-mono text-[11px] text-gray-700 dark:text-gray-200 break-all">{referral.id}</code>
                                  <button
                                    type="button"
                                    onClick={() => void navigator.clipboard?.writeText(referral.id)}
                                    className="p-1 text-gray-300 dark:text-gray-500 transition-colors hover:text-primary-500 dark:hover:text-primary-400"
                                    title={t("Αντιγραφή κωδικού (host query)")}
                                  >
                                    <FileText className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 ml-1 sm:ml-4">
                              {(referral.status === 'partially_executed' ||
                                referral.status === 'fully_executed') && (
                                <button
                                  onClick={() => handleCancelExecution(referral)}
                                  disabled={cancelingId === referral.id}
                                  className="p-1.5 text-gray-300 dark:text-gray-500 hover:text-amber-500 transition-colors rounded-lg hover:bg-amber-50 dark:hover:bg-amber-900/25 disabled:opacity-50"
                                  title={
                                    referral.status === 'fully_executed'
                                      ? t("Ακύρωση εκτέλεσης")
                                      : t("Ακύρωση μερικής εκτέλεσης")
                                  }
                                >
                                  {cancelingId === referral.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <RotateCcw className="w-4 h-4" />
                                  )}
                                </button>
                              )}
                              <button onClick={() => handlePrintReferral(referral)} className="p-1.5 text-gray-300 dark:text-gray-500 hover:text-blue-500 transition-colors rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/25" title={t("Εκτύπωση παραπεμπτικού")}>
                                <Printer className="w-4 h-4" />
                              </button>
                              <button onClick={() => startEdit(referral)} className="p-1.5 text-gray-300 dark:text-gray-500 hover:text-primary-500 dark:hover:text-primary-400 transition-colors rounded-lg hover:bg-primary-50 dark:hover:bg-primary-900/30" title={t("Επεξεργασία")}>
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => handleDelete(referral.id, referral.status)} className="p-1.5 text-gray-300 dark:text-gray-500 hover:text-red-500 transition-colors rounded-lg hover:bg-red-50 dark:hover:bg-red-900/25" title={t("Διαγραφή")}>
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
