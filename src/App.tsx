import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  Beer,
  Plus,
  Trash2,
  Calendar,
  MapPin,
  BarChart3,
  Trophy,
  TrendingUp,
  Download,
  Check,
  Flame,
  Coins,
  X,
  AlertCircle,
} from 'lucide-react';

interface BeerEntry {
  id: string;
  drinker: string;
  date: string;
  brand: string;
  size: 'large' | 'small';
  count: number;
  liters: number;
  location: string;
  createdAtMs?: number;
}

// Tvoje konfigurace Firebase (pivni-denik-55)
const firebaseConfig = {
  apiKey: "AIzaSyBvpx9m4CL2k9nShjflP8GxWGE_H4dnZWE",
  authDomain: "pivni-denik-55.firebaseapp.com",
  projectId: "pivni-denik-55",
  storageBucket: "pivni-denik-55.firebasestorage.app",
  messagingSenderId: "706592842554",
  appId: "1:706592842554:web:66737c8f953571ce46e603",
  measurementId: "G-9TJ76KDHLP",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const db = getFirestore(app);

const DEFAULT_BRANDS = [
  'Plzeň',
  'Radegast',
  'Konrad',
  'Bernard',
  'Rychtář',
  'Kozel',
  'Gambrinus',
  'Svijany',
  'Staropramen',
  'Ostatní',
];

const DEFAULT_LOCATIONS = [
  'Hospoda',
  'Doma',
  'U kámoše',
  'Grilovačka',
  'Chata',
  'Akce',
];

const DEFAULT_PRICES: Record<string, number> = {
  Plzeň: 60,
  Radegast: 50,
  Konrad: 40,
  Bernard: 45,
  Rychtář: 42,
  Kozel: 48,
  Gambrinus: 46,
  Svijany: 45,
  Staropramen: 48,
  Ostatní: 50,
};

const CHART_COLORS = [
  '#facc15',
  '#f59e0b',
  '#eab308',
  '#fb923c',
  '#fde047',
  '#d97706',
  '#a3e635',
  '#fbbf24',
  '#ca8a04',
  '#71717a',
];

const MONTHS_CZ = [
  'Led',
  'Úno',
  'Bře',
  'Dub',
  'Kvě',
  'Čvn',
  'Čvc',
  'Srp',
  'Zář',
  'Říj',
  'Lis',
  'Pro',
];

function getTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getYesterdayStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateCz(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[2])}. ${Number(parts[1])}. ${parts[0]}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'Šmejkhail' | 'Krebsieg' | 'Výpočty'>('Šmejkhail');
  const [entries, setEntries] = useState<BeerEntry[]>([]);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [prices, setPrices] = useState<Record<string, number>>(DEFAULT_PRICES);
  const [dbStatus, setDbStatus] = useState<'connecting' | 'online' | 'error'>('connecting');
  const [dbError, setDbError] = useState('');

  // Formulář pro zápis piva
  const [date, setDate] = useState(getTodayStr());
  const [selectedBrand, setSelectedBrand] = useState('Plzeň');
  const [size, setSize] = useState<'large' | 'small'>('large');
  const [count, setCount] = useState(1);
  const [location, setLocation] = useState('Hospoda');

  // Přidání nové značky
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');

  // UI stavy
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Filtry ve Výpočtech
  const [statsFilter, setStatsFilter] = useState<'ALL' | 'Šmejkhail' | 'Krebsieg'>('ALL');
  const [showPriceEditor, setShowPriceEditor] = useState(false);
  const [activeSlice, setActiveSlice] = useState<string | null>(null);

  // Načítání záznamů z Firebase v reálném čase
  useEffect(() => {
    const unsubEntries = onSnapshot(
      collection(db, 'entries'),
      (snapshot) => {
        const list: BeerEntry[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<BeerEntry, 'id'>),
        }));
        list.sort((a, b) => {
          if (a.date !== b.date) return (b.date || '').localeCompare(a.date || '');
          return (b.createdAtMs || 0) - (a.createdAtMs || 0);
        });
        setEntries(list);
        setDbStatus('online');
        setDbError('');
      },
      (err) => {
        console.error('Chyba Firestore:', err);
        setDbStatus('error');
        setDbError(err.message || 'Nelze se připojit k databázi.');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'config'),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (Array.isArray(data.brands) && data.brands.length > 0) {
            setBrands(data.brands);
          }
          if (data.prices && typeof data.prices === 'object') {
            setPrices((prev) => ({ ...prev, ...data.prices }));
          }
        }
      },
      (err) => {
        console.error('Chyba nastavení:', err);
      }
    );

    return () => {
      unsubEntries();
      unsubSettings();
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  // Uložení piva do Firebase
  const handleAddBeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'Výpočty') return;
    if (!date || count < 1) return;

    setSaving(true);
    const unitVolume = size === 'large' ? 0.5 : 0.3;
    const liters = Number((count * unitVolume).toFixed(2));

    try {
      await addDoc(collection(db, 'entries'), {
        drinker: activeTab,
        date,
        brand: selectedBrand,
        size,
        count: Number(count),
        liters,
        location: location.trim() || 'Neuvedeno',
        createdAtMs: Date.now(),
      });
      showToast(
        `+${count}× ${selectedBrand} (${size === 'large' ? '0,5 l' : '0,3 l'}) pro ${activeTab}`
      );
      setCount(1);
    } catch (err) {
      alert('Chyba při ukládání: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSaving(false);
    }
  };

  // Přidání nové značky piva do sdíleného seznamu
  const handleAddCustomBrand = async () => {
    const clean = newBrandName.trim();
    if (!clean) return;
    const existing = brands.find((b) => b.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setSelectedBrand(existing);
      setNewBrandName('');
      setShowAddBrand(false);
      return;
    }

    const updatedBrands = [...brands, clean];
    const updatedPrices = { ...prices, [clean]: 48 };
    setBrands(updatedBrands);
    setPrices(updatedPrices);
    setSelectedBrand(clean);
    setNewBrandName('');
    setShowAddBrand(false);

    try {
      await setDoc(
        doc(db, 'settings', 'config'),
        { brands: updatedBrands, prices: updatedPrices },
        { merge: true }
      );
      showToast(`Značka „${clean}“ přidána pro oba`);
    } catch (err) {
      console.error('Chyba při ukládání značky:', err);
    }
  };

  // Úprava ceny piva
  const handlePriceChange = async (brandName: string, val: string) => {
    const num = Math.max(0, Number(val) || 0);
    const updatedPrices = { ...prices, [brandName]: num };
    setPrices(updatedPrices);
    try {
      await setDoc(
        doc(db, 'settings', 'config'),
        { prices: updatedPrices },
        { merge: true }
      );
    } catch (err) {
      console.error('Chyba při ukládání ceníku:', err);
    }
  };

  // Smazání záznamu
  const handleDeleteEntry = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'entries', id));
      setConfirmDeleteId(null);
      showToast('Záznam smazán');
    } catch (err) {
      alert('Chyba při mazání: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Záznamy pro aktuálního pijáka
  const drinkerEntries = useMemo(() => {
    if (activeTab === 'Výpočty') return [];
    return entries.filter((item) => item.drinker === activeTab);
  }, [entries, activeTab]);

  // Rychlý souhrn pro kartu pijáka
  const drinkerQuickStats = useMemo(() => {
    const today = getTodayStr();
    const currentMonth = today.slice(0, 7);
    let todayCount = 0;
    let monthCount = 0;
    let totalCount = 0;
    let totalLiters = 0;

    drinkerEntries.forEach((item) => {
      const c = Number(item.count) || 0;
      const l = Number(item.liters) || 0;
      totalCount += c;
      totalLiters += l;
      if (item.date === today) todayCount += c;
      if ((item.date || '').startsWith(currentMonth)) monthCount += c;
    });

    return {
      todayCount,
      monthCount,
      totalCount,
      totalLiters: Number(totalLiters.toFixed(1)),
    };
  }, [drinkerEntries]);

  // Výpočty a statistiky pro kartu Výpočty
  const analytics = useMemo(() => {
    const filtered =
      statsFilter === 'ALL'
        ? entries
        : entries.filter((e) => e.drinker === statsFilter);

    let totalBeers = 0;
    let largeBeers = 0;
    let smallBeers = 0;
    let totalLiters = 0;
    let totalCost = 0;

    const byBrand: Record<string, { brand: string; count: number; liters: number }> = {};
    const byDay: Record<string, { date: string; count: number; liters: number }> = {};
    const byMonth: number[] = Array(12).fill(0);
    const byLocation: Record<string, { location: string; count: number; liters: number }> = {};

    filtered.forEach((item) => {
      const c = Number(item.count) || 0;
      const l = Number(item.liters) || 0;
      const isLarge = item.size === 'large';
      const brand = item.brand || 'Ostatní';
      const loc = (item.location || 'Neuvedeno').trim();

      totalBeers += c;
      if (isLarge) largeBeers += c;
      else smallBeers += c;
      totalLiters += l;

      const unitPrice = prices[brand] ?? 50;
      const itemCost = isLarge
        ? c * unitPrice
        : c * Math.round(unitPrice * 0.7);
      totalCost += itemCost;

      if (!byBrand[brand]) {
        byBrand[brand] = { brand, count: 0, liters: 0 };
      }
      byBrand[brand].count += c;
      byBrand[brand].liters += l;

      if (item.date) {
        if (!byDay[item.date]) {
          byDay[item.date] = { date: item.date, count: 0, liters: 0 };
        }
        byDay[item.date].count += c;
        byDay[item.date].liters += l;

        const monthIdx = Number(item.date.split('-')[1]) - 1;
        if (monthIdx >= 0 && monthIdx < 12) {
          byMonth[monthIdx] += c;
        }
      }

      if (!byLocation[loc]) {
        byLocation[loc] = { location: loc, count: 0, liters: 0 };
      }
      byLocation[loc].count += c;
      byLocation[loc].liters += l;
    });

    const sortedDates = Object.keys(byDay).sort();
    let calendarDays = 1;
    if (sortedDates.length > 0) {
      const firstMs = new Date(sortedDates[0]).setHours(0, 0, 0, 0);
      const nowMs = new Date().setHours(0, 0, 0, 0);
      const diffMs = nowMs - firstMs;
      calendarDays = Math.max(1, Math.floor(diffMs / 86400000) + 1);
    }

    const activeDays = sortedDates.length || 1;
    const avgPerCalendarDay =
      sortedDates.length > 0 ? totalBeers / calendarDays : 0;
    const avgLitersPerCalendarDay =
      sortedDates.length > 0 ? totalLiters / calendarDays : 0;
    const avgPerActiveDay =
      sortedDates.length > 0 ? totalBeers / activeDays : 0;

    let bestDay: { date: string; count: number; liters: number } | null = null;
    for (const d of Object.values(byDay)) {
      if (!bestDay || d.liters > bestDay.liters) {
        bestDay = d;
      }
    }

    const brandList = Object.values(byBrand)
      .sort((a, b) => b.liters - a.liters)
      .map((b, idx) => ({
        ...b,
        liters: Number(b.liters.toFixed(1)),
        pct: totalLiters > 0 ? (b.liters / totalLiters) * 100 : 0,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));

    const locationList = Object.values(byLocation)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    let smejkLiters = 0;
    let smejkBeers = 0;
    let krebLiters = 0;
    let krebBeers = 0;
    entries.forEach((e) => {
      if (e.drinker === 'Šmejkhail') {
        smejkLiters += Number(e.liters) || 0;
        smejkBeers += Number(e.count) || 0;
      } else if (e.drinker === 'Krebsieg') {
        krebLiters += Number(e.liters) || 0;
        krebBeers += Number(e.count) || 0;
      }
    });

    return {
      totalBeers,
      largeBeers,
      smallBeers,
      totalLiters: Number(totalLiters.toFixed(1)),
      kegs50l: (totalLiters / 50).toFixed(2),
      totalCost: Math.round(totalCost),
      avgPerCalendarDay: avgPerCalendarDay.toFixed(2),
      avgLitersPerCalendarDay: avgLitersPerCalendarDay.toFixed(2),
      avgPerActiveDay: avgPerActiveDay.toFixed(1),
      activeDays: sortedDates.length,
      calendarDays: sortedDates.length > 0 ? calendarDays : 0,
      bestDay,
      brandList,
      byMonth,
      maxMonthBeers: Math.max(1, ...byMonth),
      locationList,
      duel: {
        smejkLiters: Number(smejkLiters.toFixed(1)),
        smejkBeers,
        krebLiters: Number(krebLiters.toFixed(1)),
        krebBeers,
        total: smejkLiters + krebLiters,
      },
    };
  }, [entries, statsFilter, prices]);

  // Export do CSV pro Excel
  const handleExportCsv = () => {
    const header = ['Datum', 'Piják', 'Značka', 'Velikost', 'Počet', 'Litry', 'Místo'];
    const rows = entries.map((e) => [
      e.date,
      e.drinker,
      e.brand,
      e.size === 'large' ? 'Velké (0.5l)' : 'Malé (0.3l)',
      e.count,
      String(e.liters).replace('.', ','),
      `"${(e.location || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent =
      '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pivni-denik-${getTodayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Výpočet segmentů koláčového grafu (SVG Donut)
  const donutSegments = useMemo(() => {
    let cumulative = 0;
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    return analytics.brandList.map((item) => {
      const dash = (item.pct / 100) * circumference;
      const offset = -cumulative;
      cumulative += dash;
      return {
        ...item,
        circumference,
        dash,
        offset,
      };
    });
  }, [analytics.brandList]);

  return (
    <div className="pd-root">
      <style>{`
        :root {
          --bg-main: #09090b;
          --bg-card: #131316;
          --bg-elevated: #1c1c21;
          --border-subtle: #27272a;
          --gold: #facc15;
          --gold-hover: #eab308;
          --gold-dim: rgba(250, 204, 21, 0.14);
          --text-main: #fafafa;
          --text-muted: #a1a1aa;
          --danger: #ef4444;
        }
        * {
          box-sizing: border-box;
          -webkit-tap-highlight-color: transparent;
        }
        body {
          margin: 0;
          background-color: var(--bg-main);
          color: var(--text-main);
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }
        .pd-root {
          min-height: 100vh;
          background: radial-gradient(circle at top center, #1c1908 0%, #09090b 38%);
          padding-bottom: 48px;
        }
        .pd-container {
          max-width: 540px;
          margin: 0 auto;
          padding: 14px 14px 32px;
        }
        .pd-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 2px 14px;
        }
        .pd-logo {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .pd-logo-badge {
          width: 40px;
          height: 40px;
          border-radius: 12px;
          background: var(--gold);
          color: #09090b;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 16px rgba(250, 204, 21, 0.3);
        }
        .pd-title {
          font-size: 20px;
          font-weight: 800;
          letter-spacing: -0.02em;
          margin: 0;
          color: var(--text-main);
        }
        .pd-subtitle {
          font-size: 12px;
          color: var(--text-muted);
          margin: 0;
        }
        .pd-status {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 600;
          padding: 5px 10px;
          border-radius: 999px;
          background: var(--bg-card);
          border: 1px solid var(--border-subtle);
          color: var(--text-muted);
        }
        .pd-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #22c55e;
        }
        .pd-dot.error {
          background: var(--danger);
        }
        .pd-tabs {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 6px;
          background: var(--bg-card);
          padding: 5px;
          border-radius: 16px;
          border: 1px solid var(--border-subtle);
          margin-bottom: 14px;
          position: sticky;
          top: 8px;
          z-index: 20;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
        }
        .pd-tab {
          border: none;
          background: transparent;
          color: var(--text-muted);
          font-size: 14px;
          font-weight: 700;
          padding: 11px 6px;
          border-radius: 12px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          transition: all 0.15s ease;
        }
        .pd-tab.active {
          background: var(--gold);
          color: #09090b;
          box-shadow: 0 2px 10px rgba(250, 204, 21, 0.25);
        }
        .pd-card {
          background: var(--bg-card);
          border: 1px solid var(--border-subtle);
          border-radius: 18px;
          padding: 16px;
          margin-bottom: 14px;
        }
        .pd-card-title {
          font-size: 14px;
          font-weight: 700;
          color: var(--gold);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin: 0 0 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .pd-mini-stats {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
          margin-bottom: 14px;
        }
        .pd-mini-box {
          background: var(--bg-card);
          border: 1px solid var(--border-subtle);
          border-radius: 14px;
          padding: 10px 8px;
          text-align: center;
        }
        .pd-mini-val {
          font-size: 20px;
          font-weight: 800;
          color: var(--gold);
          line-height: 1.1;
        }
        .pd-mini-lbl {
          font-size: 11px;
          color: var(--text-muted);
          margin-top: 4px;
        }
        .pd-label {
          display: block;
          font-size: 12px;
          font-weight: 700;
          color: var(--text-muted);
          margin-bottom: 7px;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .pd-field {
          margin-bottom: 15px;
        }
        .pd-date-row {
          display: grid;
          grid-template-columns: auto auto 1fr;
          gap: 8px;
        }
        .pd-chip {
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-main);
          font-size: 13px;
          font-weight: 600;
          padding: 10px 12px;
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.12s;
        }
        .pd-chip.active {
          background: var(--gold-dim);
          border-color: var(--gold);
          color: var(--gold);
        }
        .pd-input {
          width: 100%;
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-main);
          font-size: 16px;
          padding: 10px 12px;
          border-radius: 12px;
          outline: none;
          color-scheme: dark;
        }
        .pd-input:focus {
          border-color: var(--gold);
        }
        .pd-brand-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }
        .pd-brand-btn {
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-main);
          padding: 11px 10px;
          border-radius: 12px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          text-align: center;
          transition: all 0.12s;
        }
        .pd-brand-btn.active {
          background: var(--gold);
          border-color: var(--gold);
          color: #09090b;
          font-weight: 800;
        }
        .pd-brand-add {
          background: transparent;
          border: 1px dashed #52525b;
          color: var(--gold);
          padding: 11px 10px;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
        }
        .pd-size-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        .pd-size-btn {
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-main);
          padding: 12px 10px;
          border-radius: 12px;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
        }
        .pd-size-btn.active {
          background: var(--gold-dim);
          border-color: var(--gold);
          color: var(--gold);
        }
        .pd-qty-row {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .pd-qty-pills {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 6px;
          flex: 1;
        }
        .pd-qty-pill {
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-main);
          font-size: 15px;
          font-weight: 700;
          padding: 10px 0;
          border-radius: 10px;
          cursor: pointer;
        }
        .pd-qty-pill.active {
          background: var(--gold);
          border-color: var(--gold);
          color: #09090b;
        }
        .pd-stepper {
          display: flex;
          align-items: center;
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          border-radius: 10px;
          overflow: hidden;
        }
        .pd-step-btn {
          background: transparent;
          border: none;
          color: var(--gold);
          font-size: 20px;
          font-weight: 700;
          width: 36px;
          height: 40px;
          cursor: pointer;
        }
        .pd-step-val {
          min-width: 28px;
          text-align: center;
          font-weight: 800;
          font-size: 15px;
        }
        .pd-loc-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 8px;
        }
        .pd-submit {
          width: 100%;
          background: var(--gold);
          color: #09090b;
          border: none;
          border-radius: 14px;
          padding: 15px;
          font-size: 16px;
          font-weight: 800;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          box-shadow: 0 6px 20px rgba(250, 204, 21, 0.25);
          transition: transform 0.1s ease, background 0.15s ease;
        }
        .pd-submit:active {
          transform: scale(0.98);
        }
        .pd-submit:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .pd-entry-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 11px 0;
          border-bottom: 1px solid var(--border-subtle);
          gap: 10px;
        }
        .pd-entry-item:last-child {
          border-bottom: none;
          padding-bottom: 0;
        }
        .pd-entry-main {
          font-size: 15px;
          font-weight: 700;
          color: var(--text-main);
        }
        .pd-entry-sub {
          font-size: 12px;
          color: var(--text-muted);
          margin-top: 3px;
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .pd-badge {
          background: var(--gold-dim);
          color: var(--gold);
          padding: 2px 7px;
          border-radius: 6px;
          font-weight: 700;
          font-size: 11px;
        }
        .pd-del-btn {
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          color: var(--text-muted);
          padding: 8px;
          border-radius: 10px;
          cursor: pointer;
        }
        .pd-del-btn.confirm {
          background: rgba(239, 68, 68, 0.2);
          border-color: var(--danger);
          color: #fca5a5;
          font-size: 12px;
          font-weight: 700;
          padding: 8px 10px;
        }
        .pd-kpi-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 14px;
        }
        .pd-kpi-card {
          background: var(--bg-card);
          border: 1px solid var(--border-subtle);
          border-radius: 16px;
          padding: 14px;
        }
        .pd-kpi-val {
          font-size: 24px;
          font-weight: 800;
          color: var(--gold);
          margin: 4px 0 2px;
        }
        .pd-kpi-sub {
          font-size: 11px;
          color: var(--text-muted);
        }
        .pd-bar-bg {
          width: 100%;
          height: 10px;
          background: var(--bg-elevated);
          border-radius: 999px;
          overflow: hidden;
        }
        .pd-bar-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.3s ease;
        }
        .pd-month-chart {
          display: grid;
          grid-template-columns: repeat(12, 1fr);
          gap: 4px;
          align-items: end;
          height: 120px;
          padding-top: 16px;
        }
        .pd-month-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          height: 100%;
          justify-content: flex-end;
          gap: 4px;
        }
        .pd-month-bar {
          width: 100%;
          background: var(--gold);
          border-radius: 5px 5px 2px 2px;
          min-height: 3px;
          transition: height 0.3s ease;
        }
        .pd-month-lbl {
          font-size: 10px;
          color: var(--text-muted);
        }
        .pd-toast {
          position: fixed;
          bottom: 20px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--gold);
          color: #09090b;
          font-weight: 800;
          font-size: 14px;
          padding: 12px 18px;
          border-radius: 999px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.7);
          z-index: 50;
          display: flex;
          align-items: center;
          gap: 8px;
          white-space: nowrap;
        }
        .pd-error-box {
          background: rgba(239, 68, 68, 0.14);
          border: 1px solid var(--danger);
          color: #fecaca;
          padding: 12px;
          border-radius: 14px;
          font-size: 13px;
          margin-bottom: 14px;
          line-height: 1.4;
        }
      `}</style>

      <div className="pd-container">
        {/* Hlavička */}
        <header className="pd-header">
          <div className="pd-logo">
            <div className="pd-logo-badge">
              <Beer size={22} strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="pd-title">Pivní Deník</h1>
              <p className="pd-subtitle">Šmejkhail & Krebsieg</p>
            </div>
          </div>
          <div className="pd-status">
            <span className={`pd-dot ${dbStatus === 'error' ? 'error' : ''}`} />
            {dbStatus === 'online'
              ? 'Synchronizováno'
              : dbStatus === 'error'
              ? 'Chyba DB'
              : 'Připojuji...'}
          </div>
        </header>

        {dbStatus === 'error' && (
          <div className="pd-error-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
              <AlertCircle size={16} /> Databáze odmítla přístup
            </div>
            Zkontroluj ve Firebase Console → <strong>Firestore Database → Rules</strong>, že máš povolený zápis (<code>allow read, write: if true;</code>) a kliknul jsi na <strong>Publish</strong>. ({dbError})
          </div>
        )}

        {/* Hlavní 3 karty */}
        <nav className="pd-tabs">
          <button
            type="button"
            className={`pd-tab ${activeTab === 'Šmejkhail' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('Šmejkhail');
              setConfirmDeleteId(null);
            }}
          >
            <Beer size={16} />
            Šmejkhail
          </button>
          <button
            type="button"
            className={`pd-tab ${activeTab === 'Krebsieg' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('Krebsieg');
              setConfirmDeleteId(null);
            }}
          >
            <Beer size={16} />
            Krebsieg
          </button>
          <button
            type="button"
            className={`pd-tab ${activeTab === 'Výpočty' ? 'active' : ''}`}
            onClick={() => setActiveTab('Výpočty')}
          >
            <BarChart3 size={16} />
            Výpočty
          </button>
        </nav>

        {/* KARTY PIJÁKŮ: ŠMEJKHAIL NEBO KREBSIEG */}
        {activeTab !== 'Výpočty' ? (
          <>
            {/* Rychlý přehled pijáka */}
            <div className="pd-mini-stats">
              <div className="pd-mini-box">
                <div className="pd-mini-val">{drinkerQuickStats.todayCount}</div>
                <div className="pd-mini-lbl">Dnes (ks)</div>
              </div>
              <div className="pd-mini-box">
                <div className="pd-mini-val">{drinkerQuickStats.monthCount}</div>
                <div className="pd-mini-lbl">Tento měsíc</div>
              </div>
              <div className="pd-mini-box">
                <div className="pd-mini-val">{drinkerQuickStats.totalLiters} l</div>
                <div className="pd-mini-lbl">Celkem ({drinkerQuickStats.totalCount} ks)</div>
              </div>
            </div>

            {/* Formulář zápisu */}
            <form className="pd-card" onSubmit={handleAddBeer}>
              <h2 className="pd-card-title">
                <span>Nový zápis — {activeTab}</span>
              </h2>

              {/* Datum */}
              <div className="pd-field">
                <label className="pd-label">Datum</label>
                <div className="pd-date-row">
                  <button
                    type="button"
                    className={`pd-chip ${date === getTodayStr() ? 'active' : ''}`}
                    onClick={() => setDate(getTodayStr())}
                  >
                    Dnes
                  </button>
                  <button
                    type="button"
                    className={`pd-chip ${date === getYesterdayStr() ? 'active' : ''}`}
                    onClick={() => setDate(getYesterdayStr())}
                  >
                    Včera
                  </button>
                  <input
                    type="date"
                    className="pd-input"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Značka piva */}
              <div className="pd-field">
                <label className="pd-label">Druh piva (značka)</label>
                <div className="pd-brand-grid">
                  {brands.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`pd-brand-btn ${selectedBrand === b ? 'active' : ''}`}
                      onClick={() => setSelectedBrand(b)}
                    >
                      {b}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="pd-brand-add"
                    onClick={() => setShowAddBrand((v) => !v)}
                  >
                    <Plus size={15} /> Přidat značku
                  </button>
                </div>

                {showAddBrand && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <input
                      type="text"
                      className="pd-input"
                      placeholder="Název nového piva (např. Bakalář)..."
                      value={newBrandName}
                      onChange={(e) => setNewBrandName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pd-chip active"
                      onClick={handleAddCustomBrand}
                    >
                      Uložit
                    </button>
                  </div>
                )}
              </div>

              {/* Velikost */}
              <div className="pd-field">
                <label className="pd-label">Velikost</label>
                <div className="pd-size-grid">
                  <button
                    type="button"
                    className={`pd-size-btn ${size === 'large' ? 'active' : ''}`}
                    onClick={() => setSize('large')}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800 }}>Velké</span>
                    <span style={{ fontSize: 12, opacity: 0.85 }}>0,5 l</span>
                  </button>
                  <button
                    type="button"
                    className={`pd-size-btn ${size === 'small' ? 'active' : ''}`}
                    onClick={() => setSize('small')}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800 }}>Malé</span>
                    <span style={{ fontSize: 12, opacity: 0.85 }}>0,3 l</span>
                  </button>
                </div>
              </div>

              {/* Množství */}
              <div className="pd-field">
                <label className="pd-label">Množství (počet kusů)</label>
                <div className="pd-qty-row">
                  <div className="pd-qty-pills">
                    {[1, 2, 3, 4, 5, 6].map((num) => (
                      <button
                        key={num}
                        type="button"
                        className={`pd-qty-pill ${count === num ? 'active' : ''}`}
                        onClick={() => setCount(num)}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                  <div className="pd-stepper">
                    <button
                      type="button"
                      className="pd-step-btn"
                      onClick={() => setCount((c) => Math.max(1, c - 1))}
                    >
                      −
                    </button>
                    <span className="pd-step-val">{count}</span>
                    <button
                      type="button"
                      className="pd-step-btn"
                      onClick={() => setCount((c) => c + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Místo pití */}
              <div className="pd-field">
                <label className="pd-label">Místo pití</label>
                <div className="pd-loc-chips">
                  {DEFAULT_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      className={`pd-chip ${location === loc ? 'active' : ''}`}
                      style={{ padding: '7px 11px', fontSize: 12 }}
                      onClick={() => setLocation(loc)}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="pd-input"
                  placeholder="Nebo napiš konkrétní hospodu / místo..."
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <button type="submit" className="pd-submit" disabled={saving}>
                <Plus size={20} strokeWidth={2.8} />
                {saving
                  ? 'Ukládám...'
                  : `Zapsat ${count}× ${selectedBrand} (${
                      size === 'large' ? '0,5 l' : '0,3 l'
                    })`}
              </button>
            </form>

            {/* Historie pijáka */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span>Poslední záznamy — {activeTab}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {drinkerEntries.length} zápisů
                </span>
              </h2>

              {drinkerEntries.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 14, margin: 0 }}>
                  Zatím tu nejsou žádná zapsaná piva. Přidej první kousek nahoře!
                </p>
              ) : (
                drinkerEntries.slice(0, 30).map((item) => (
                  <div key={item.id} className="pd-entry-item">
                    <div>
                      <div className="pd-entry-main">
                        {item.count}× {item.brand}{' '}
                        <span className="pd-badge">
                          {item.size === 'large' ? 'Velké 0,5 l' : 'Malé 0,3 l'}
                        </span>
                      </div>
                      <div className="pd-entry-sub">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Calendar size={12} /> {formatDateCz(item.date)}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={12} /> {item.location}
                        </span>
                        <span style={{ color: 'var(--gold)', fontWeight: 700 }}>
                          ({item.liters} l)
                        </span>
                      </div>
                    </div>

                    {confirmDeleteId === item.id ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="pd-del-btn confirm"
                          onClick={() => handleDeleteEntry(item.id)}
                        >
                          Smazat
                        </button>
                        <button
                          type="button"
                          className="pd-del-btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="pd-del-btn"
                        title="Smazat záznam"
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          /* KARTA VÝPOČTY */
          <>
            {/* Filtr koho počítat */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: 6,
                marginBottom: 14,
              }}
            >
              {(
                [
                  { id: 'ALL', label: 'Oba dohromady' },
                  { id: 'Šmejkhail', label: 'Šmejkhail' },
                  { id: 'Krebsieg', label: 'Krebsieg' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`pd-chip ${statsFilter === f.id ? 'active' : ''}`}
                  style={{ textAlign: 'center' }}
                  onClick={() => setStatsFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Hlavní KPI karty */}
            <div className="pd-kpi-grid">
              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Průměr / den
                </div>
                <div className="pd-kpi-val">{analytics.avgPerCalendarDay} ks</div>
                <div className="pd-kpi-sub">
                  {analytics.avgLitersPerCalendarDay} l/den (za {analytics.calendarDays} dní)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Celkem vypito
                </div>
                <div className="pd-kpi-val">{analytics.totalLiters} l</div>
                <div className="pd-kpi-sub">
                  {analytics.largeBeers} velkých + {analytics.smallBeers} malých ({analytics.kegs50l} sudu)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Pivní tah (průměr)
                </div>
                <div className="pd-kpi-val">{analytics.avgPerActiveDay} ks</div>
                <div className="pd-kpi-sub">
                  když už se jde na pivo ({analytics.activeDays} pivních dní)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Odhad útraty
                </div>
                <div className="pd-kpi-val">{analytics.totalCost.toLocaleString('cs-CZ')} Kč</div>
                <div className="pd-kpi-sub">dle ceníku značek níže</div>
              </div>
            </div>

            {/* Vzájemný souboj Šmejkhail vs. Krebsieg */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Trophy size={16} /> Souboj Šmejkhail vs. Krebsieg
                </span>
              </h2>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 14,
                  fontWeight: 800,
                  marginBottom: 8,
                }}
              >
                <span style={{ color: 'var(--gold)' }}>
                  Šmejkhail: {analytics.duel.smejkLiters} l ({analytics.duel.smejkBeers} ks)
                </span>
                <span style={{ color: '#fb923c' }}>
                  Krebsieg: {analytics.duel.krebLiters} l ({analytics.duel.krebBeers} ks)
                </span>
              </div>
              <div className="pd-bar-bg" style={{ display: 'flex', height: 14 }}>
                <div
                  style={{
                    width: `${
                      analytics.duel.total > 0
                        ? (analytics.duel.smejkLiters / analytics.duel.total) * 100
                        : 50
                    }%`,
                    background: 'var(--gold)',
                    transition: 'width 0.3s ease',
                  }}
                />
                <div
                  style={{
                    width: `${
                      analytics.duel.total > 0
                        ? (analytics.duel.krebLiters / analytics.duel.total) * 100
                        : 50
                    }%`,
                    background: '#fb923c',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>

            {/* Graf podílu piv na konzumaci */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span>Podíl piv na konzumaci</span>
              </h2>

              {analytics.brandList.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 14, margin: 0 }}>
                  Zatím nejsou žádná data pro vykreslení grafu.
                </p>
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                      margin: '8px 0 18px',
                    }}
                  >
                    <svg width="156" height="156" viewBox="0 0 140 140">
                      <circle
                        cx="70"
                        cy="70"
                        r="54"
                        fill="transparent"
                        stroke="#27272a"
                        strokeWidth="18"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.brand}
                          cx="70"
                          cy="70"
                          r="54"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth={activeSlice === seg.brand ? '22' : '18'}
                          strokeDasharray={`${seg.dash} ${seg.circumference}`}
                          strokeDashoffset={seg.offset}
                          transform="rotate(-90 70 70)"
                          style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                          onClick={() =>
                            setActiveSlice((prev) =>
                              prev === seg.brand ? null : seg.brand
                            )
                          }
                        />
                      ))}
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        textAlign: 'center',
                        pointerEvents: 'none',
                      }}
                    >
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--gold)' }}>
                        {activeSlice
                          ? `${analytics.brandList
                              .find((b) => b.brand === activeSlice)
                              ?.pct.toFixed(1)}%`
                          : `${analytics.totalLiters} l`}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {activeSlice || `${analytics.totalBeers} piv`}
                      </div>
                    </div>
                  </div>

                  {/* Legenda a přesná procenta */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {analytics.brandList.map((item) => (
                      <div key={item.brand}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 13,
                            marginBottom: 4,
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: 3,
                                background: item.color,
                                display: 'inline-block',
                              }}
                            />
                            {item.brand}
                          </span>
                          <span style={{ color: 'var(--text-muted)' }}>
                            <strong style={{ color: 'var(--text-main)' }}>
                              {item.pct.toFixed(1)} %
                            </strong>{' '}
                            ({item.liters} l • {item.count} ks)
                          </span>
                        </div>
                        <div className="pd-bar-bg">
                          <div
                            className="pd-bar-fill"
                            style={{ width: `${item.pct}%`, background: item.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Měsíční přehled */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <TrendingUp size={16} /> Piva podle měsíců (ks)
                </span>
              </h2>
              <div className="pd-month-chart">
                {analytics.byMonth.map((val, i) => {
                  const pct = val > 0 ? Math.max(8, (val / analytics.maxMonthBeers) * 100) : 0;
                  return (
                    <div key={MONTHS_CZ[i]} className="pd-month-col">
                      <span style={{ fontSize: 10, fontWeight: 700, color: val > 0 ? 'var(--gold)' : 'transparent' }}>
                        {val}
                      </span>
                      <div
                        className="pd-month-bar"
                        style={{
                          height: `${pct}%`,
                          opacity: val > 0 ? 1 : 0.15,
                        }}
                      />
                      <span className="pd-month-lbl">{MONTHS_CZ[i]}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Rekordní den & Top místa */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Flame size={16} /> Zajímavosti & Top místa
                </span>
              </h2>

              {analytics.bestDay && (
                <div
                  style={{
                    background: 'var(--bg-elevated)',
                    padding: 12,
                    borderRadius: 12,
                    marginBottom: 12,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Rekordní den
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, marginTop: 3 }}>
                    {formatDateCz(analytics.bestDay.date)} — {analytics.bestDay.count} piv (
                    {Number(analytics.bestDay.liters).toFixed(1)} l)
                  </div>
                </div>
              )}

              {analytics.locationList.length > 0 && (
                <div>
                  <div className="pd-label">Nejčastější místa pití</div>
                  {analytics.locationList.map((loc) => (
                    <div
                      key={loc.location}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '7px 0',
                        borderBottom: '1px solid var(--border-subtle)',
                        fontSize: 13,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{loc.location}</span>
                      <span style={{ color: 'var(--gold)', fontWeight: 700 }}>
                        {loc.count} ks ({Number(loc.liters).toFixed(1)} l)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Ceník a Export */}
            <div className="pd-card">
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="pd-chip"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  onClick={() => setShowPriceEditor((v) => !v)}
                >
                  <Coins size={15} /> {showPriceEditor ? 'Skrýt ceník' : 'Upravit ceny piv'}
                </button>
                <button
                  type="button"
                  className="pd-chip"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  onClick={handleExportCsv}
                >
                  <Download size={15} /> Export Excel (CSV)
                </button>
              </div>

              {showPriceEditor && (
                <div style={{ marginTop: 14 }}>
                  <div className="pd-label">Cena za 1 velké pivo 0,5 l (Kč)</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {brands.map((b) => (
                      <div
                        key={b}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'var(--bg-elevated)',
                          padding: '6px 10px',
                          borderRadius: 10,
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{b}</span>
                        <input
                          type="number"
                          className="pd-input"
                          style={{ width: 68, padding: '5px 8px', textAlign: 'right' }}
                          value={prices[b] ?? 50}
                          onChange={(e) => handlePriceChange(b, e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {toast && (
        <div className="pd-toast">
          <Check size={17} strokeWidth={3} />
          {toast}
        </div>
      )}
    </div>
  );
}
