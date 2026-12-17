import { EN_TRANSLATIONS } from '@/lib/translations';

export type Language = 'el' | 'en';

// Ξεκινά πάντα στα Ελληνικά (SSR consistency) — η αποθηκευμένη προτίμηση
// εφαρμόζεται από το LanguageProvider μετά το mount.
let currentLanguage: Language = 'el';

export function getLanguage(): Language {
  return currentLanguage;
}

export function setCurrentLanguage(lang: Language) {
  currentLanguage = lang;
}

/** Locale για μορφοποίηση ημερομηνιών/αριθμών ανάλογα με τη γλώσσα διεπαφής. */
export function dateLocale(): string {
  return currentLanguage === 'en' ? 'en-GB' : 'el-GR';
}

/**
 * Μετάφραση ελληνικού κειμένου (το ελληνικό κείμενο είναι το κλειδί).
 * Στα Ελληνικά επιστρέφει το ίδιο κείμενο. Μη-string τιμές επιστρέφονται ως έχουν.
 */
export function t(value: string): string;
export function t<T>(value: T): T;
export function t(value: any): any {
  if (typeof value !== 'string' || currentLanguage !== 'en') return value;
  const translated = EN_TRANSLATIONS[value];
  return translated !== undefined ? translated : value;
}

/**
 * Τυλίγει ένα Record με ελληνικές ετικέτες ώστε να μεταφράζονται δυναμικά
 * τη στιγμή της ανάγνωσης (τα module-level labels δεν μπορούν να κληθούν με t()).
 */
export function trMap<T extends Record<string, string>>(map: T): T {
  return new Proxy(map, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop === 'string' && typeof value === 'string') {
        return t(value);
      }
      return value;
    },
  });
}
