import type { Metadata } from 'next';
import { Geologica } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth-context';
import { LanguageProvider } from '@/lib/i18n';
import { ThemeProvider } from '@/lib/theme';
import { NavBar } from '@/components/nav-bar';

const geologica = Geologica({
  subsets: ['latin', 'greek'],
  variable: '--font-geologica',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Medisend - Ιατρική Διαγνωστική Εφαρμογή',
  description: 'Ανάλυση εργαστηριακών εξετάσεων με AI',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="el" className={geologica.variable} suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 dark:bg-gray-900 font-sans">
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var p=localStorage.getItem('medilab.theme')||'light';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}})();",
          }}
        />
        <AuthProvider>
          <LanguageProvider>
            <ThemeProvider>
              <NavBar />
              <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                {children}
              </main>
            </ThemeProvider>
          </LanguageProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
