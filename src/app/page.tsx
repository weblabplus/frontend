'use client';

import { t } from '@/lib/i18n';
import { Activity, AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';
import { NewsFeed } from '@/components/news-feed';

export default function HomePage() {
  return (
    <div>
      {/* Hero Section */}
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          {t("🏥 Ιατρική Διαγνωστική Εφαρμογή")}</h1>
        <p className="text-lg text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
          {t("Ανεβάστε εργαστηριακές εξετάσεις και λάβετε αυτόματη ανάλυση με συνδυασμό ιατρικών κανόνων και τεχνητής νοημοσύνης.")}</p>
      </div>

      {/* Features */}
      <div className="card">
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-6">{t("Δυνατότητες")}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FeatureItem
            icon={<CheckCircle2 className="w-5 h-5 text-green-500" />}
            title={t("Rule-Based Ανάλυση")}
            description={t("Ιατρικοί κανόνες για άμεσο flagging κρίσιμων τιμών και παθολογικών ευρημάτων.")}
          />
          <FeatureItem
            icon={<TrendingUp className="w-5 h-5 text-blue-500" />}
            title="Trend Analysis"
            description={t("Διαχρονική ανάλυση τάσεων για παρακολούθηση της πορείας των εξετάσεων.")}
          />
          <FeatureItem
            icon={<AlertTriangle className="w-5 h-5 text-orange-500" />}
            title="Anomaly Detection"
            description={t("Εντοπισμός ασυνήθιστων τιμών με στατιστικές μεθόδους (z-score, IQR).")}
          />
          <FeatureItem
            icon={<Activity className="w-5 h-5 text-purple-500" />}
            title="Pattern Recognition"
            description={t("Αναγνώριση ιατρικών μοτίβων (ηπατική βλάβη, αναιμία, μεταβολικό σύνδρομο κ.α.).")}
          />
        </div>
      </div>

      {/* Medical news (GNews) */}
      <NewsFeed />

      {/* Disclaimer */}
      <div className="mt-8 p-4 bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800 rounded-lg">
        <p className="text-sm text-amber-800 dark:text-amber-200">
          ⚠️ <strong>{t("Ιατρική Αποποίηση:")}</strong>  {t("Αυτή η εφαρμογή παρέχεται μόνο για ερευνητικούς και εκπαιδευτικούς σκοπούς. Δεν υποκαθιστά την επαγγελματική ιατρική γνωμάτευση. Πάντα να συμβουλεύεστε τον ιατρό σας για ερμηνεία εργαστηριακών αποτελεσμάτων.")}</p>
      </div>
    </div>
  );
}

function FeatureItem({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5">{icon}</div>
      <div>
        <h3 className="font-medium text-gray-900 dark:text-gray-100">{title}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{description}</p>
      </div>
    </div>
  );
}
