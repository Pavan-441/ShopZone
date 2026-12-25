import { createContext, useContext, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'te' | 'hi';

const STORAGE_KEY = 'shopzone_lang';

const TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    // Sidebar nav
    'nav.dashboard': 'Dashboard',
    'nav.pos': 'Billing Counter (POS)',
    'nav.orders': 'Online Orders',
    'nav.products': 'Products',
    'nav.inventory': 'Stock & Batches',
    'nav.purchases': 'Stock Purchase',
    'nav.promos': 'Promos & GST',
    'nav.returns': 'Returns',
    'nav.khata': 'Credit Ledger',
    'nav.reports': 'Profit, GST & Ledger',
    'nav.audit': 'Staff Activity',
    'nav.staff': 'Staff & Logins',
    'nav.customers': 'Customers',
    'nav.messages': 'Messages',
    'nav.settings': 'Settings & Plans',
    'nav.storefront': 'View Storefront',
    'nav.logout': 'Logout',

    // POS Counter
    'pos.title': 'Billing Counter (POS)',
    'pos.walkin': 'Walk-in Cash Sale',
    'pos.wholesale': 'Shop / Wholesale',
    'pos.total': 'Total',
    'pos.paid': 'Paid',
    'pos.remainingBaaki': 'Remaining Balance',
    'pos.completePrint': 'Complete & Print',
    'pos.hold': 'Hold',
    'pos.collectBaaki': 'Collect Balance',
    'pos.openShift': 'Open Shift',
    'pos.closeShift': 'Close Shift',
    'pos.shareWhatsapp': 'Share on WhatsApp',
    'pos.photoTiles': 'Photo Tiles',
    'pos.listView': 'List View',
    'pos.cash100': 'Cash 100%',
    'pos.recentBills': 'Recent bills',
    'pos.heldBills': 'Held bills',
    'pos.upi100': 'UPI 100%',
  },
  te: {
    // Sidebar nav (Telugu)
    'nav.dashboard': 'డాష్‌బోర్డ్',
    'nav.pos': 'బిల్లింగ్ కౌంటర్ (POS)',
    'nav.orders': 'ఆన్‌లైన్ ఆర్డర్లు',
    'nav.products': 'సరుకులు (Products)',
    'nav.inventory': 'స్టాక్ & బ్యాచ్‌లు',
    'nav.purchases': 'సరుకు కొనుగోలు',
    'nav.promos': 'ఆఫర్లు & GST',
    'nav.returns': 'రిటర్న్‌లు',
    'nav.khata': 'బాకీ / ఖాతా',
    'nav.reports': 'లాభం, GST & లెడ్జర్',
    'nav.audit': 'సిబ్బంది పని వివరాలు',
    'nav.staff': 'సిబ్బంది & లాగిన్లు',
    'nav.customers': 'కస్టమర్లు',
    'nav.messages': 'మెసేజ్‌లు',
    'nav.settings': 'సెట్టింగ్స్ & ప్లాన్స్',
    'nav.storefront': 'స్టోర్ చూడండి',
    'nav.logout': 'లాగ్ అవుట్',

    // POS Counter (Telugu)
    'pos.title': 'బిల్లింగ్ కౌంటర్ (POS)',
    'pos.walkin': 'నగదు అమ్మకం',
    'pos.wholesale': 'షాప్ / హోల్‌సేల్',
    'pos.total': 'మొత్తం',
    'pos.paid': 'చెల్లించినది',
    'pos.remainingBaaki': 'మిగిలిన బాకీ',
    'pos.completePrint': 'బిల్ పూర్తి & ప్రింట్',
    'pos.hold': 'హోల్డ్',
    'pos.collectBaaki': 'బాకీ వసూలు',
    'pos.openShift': 'షిఫ్ట్ ప్రారంభించు',
    'pos.closeShift': 'షిఫ్ట్ ముగించు',
    'pos.shareWhatsapp': 'వాట్సాప్‌లో పంపండి',
    'pos.photoTiles': 'ఫోటో టైల్స్',
    'pos.listView': 'లిస్ట్ వ్యూ',
    'pos.recentBills': 'ఇటీవలి బిల్లులు',
    'pos.heldBills': 'హోల్డ్ బిల్లులు',
    'pos.cash100': 'నగదు 100%',
    'pos.upi100': 'UPI 100%',
  },
  hi: {
    // Sidebar nav (Hindi)
    'nav.dashboard': 'डैशबोर्ड',
    'nav.pos': 'बिलिंग काउंटर (POS)',
    'nav.orders': 'ऑनलाइन ऑर्डर',
    'nav.products': 'सामान (Products)',
    'nav.inventory': 'स्टॉक और बैच',
    'nav.purchases': 'माल खरीद',
    'nav.promos': 'ऑफर और GST',
    'nav.returns': 'वापसी (Returns)',
    'nav.khata': 'बाकी / खाता',
    'nav.reports': 'मुनाफा, GST और लेजर',
    'nav.audit': 'स्टाफ गतिविधि',
    'nav.staff': 'स्टाफ और लॉगिन',
    'nav.customers': 'ग्राहक',
    'nav.messages': 'संदेश',
    'nav.settings': 'सेटिंग्स और प्लान',
    'nav.storefront': 'स्टोर देखें',
    'nav.logout': 'लॉग आउट',

    // POS Counter (Hindi)
    'pos.title': 'बिलिंग काउंटर (POS)',
    'pos.walkin': 'नकद बिक्री (Walk-in)',
    'pos.wholesale': 'दुकान / होलसेल',
    'pos.total': 'कुल राशि',
    'pos.paid': 'जमा राशि',
    'pos.remainingBaaki': 'बकाया बाकी',
    'pos.completePrint': 'बिल पूरा करें और प्रिंट',
    'pos.hold': 'होल्ड',
    'pos.collectBaaki': 'बाकी वसूली',
    'pos.openShift': 'शिफ्ट शुरू करें',
    'pos.closeShift': 'शिफ्ट बंद करें',
    'pos.shareWhatsapp': 'WhatsApp पर भेजें',
    'pos.photoTiles': 'फोटो टाइल्स',
    'pos.listView': 'लिस्ट व्यू',
    'pos.recentBills': 'हाल के बिल',
    'pos.heldBills': 'होल्ड बिल',
    'pos.cash100': 'नकद 100%',
    'pos.upi100': 'UPI 100%',
  },
};

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function readInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'te' || saved === 'hi') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  function setLang(next: Lang) {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  function t(key: string): string {
    return TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key] ?? key;
  }

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang must be used inside LanguageProvider');
  return ctx;
}
