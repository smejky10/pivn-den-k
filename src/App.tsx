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
  writeBatch,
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
  Sparkles,
  RotateCcw,
  Target,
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

interface BrandStat {
  brand: string;
  beers: number; // přepočtené kusy (velké = 1 ks, malé = 0,5 ks)
  largeGlasses: number;
  smallGlasses: number;
  liters: number;
  pct: number;
  color: string;
}

interface LocationStat {
  location: string;
  beers: number; // přepočtené kusy (velké = 1 ks, malé = 0,5 ks)
  liters: number;
}

interface SummaryBlock {
  totalBeers: number; // velké = 1 ks, malé = 0,5 ks
  largeGlasses: number;
  smallGlasses: number;
  totalLiters: number;
  kegs50l: string;
  totalCost: number;
  avgPerCalendarDay: number;
  avgLitersPerCalendarDay: number;
  avgPerMonthBeers: number;
  avgPerMonthLiters: number;
  avgPerYearBeers: number;
  avgPerYearLiters: number;
  avgPerActiveDay: number;
  activeDays: number;
  calendarDays: number;
  projectedYearBeers: number;
  projectedYearLiters: number;
  remainingDaysInYear: number;
  bestDay: { date: string; beers: number; liters: number } | null;
  brandList: BrandStat[];
  byMonthBeers: number[];
  byMonthLiters: number[];
  maxMonthLiters: number;
  locationList: LocationStat[];
}

// Konfigurace Firebase (pivni-denik-55)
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

// Jasně odlišné kontrastní barvy pro jednotlivé značky piv v grafech
const CHART_COLORS = [
  '#facc15', // 1. Zářivá žlutá
  '#3b82f6', // 2. Královská modrá
  '#10b981', // 3. Smaragdově zelená
  '#f43f5e', // 4. Malinově červená
  '#a855f7', // 5. Fialová
  '#f97316', // 6. Oranžová
  '#06b6d4', // 7. Tyrkysová
  '#ec4899', // 8. Růžová
  '#84cc16', // 9. Limetková
  '#6366f1', // 10. Indigo
  '#14b8a6', // 11. Petrolejová
  '#eab308', // 12. Okrová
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
  return `\${y}-${m}-${day}`;
}

function getYesterdayStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`; }  function formatDateCz(dateStr: string): string { if (!dateStr) return ''; const parts = dateStr.split('-'); if (parts.length !== 3) return dateStr; return `${Number(parts[2])}. ${Number(parts[1])}.${parts[0]}`;
}

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

// Formátování čísel po česku s čárkou a bez zbytečných nul na konci
function formatCz(val: number, maxDecimals = 1): string {
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round((Number(val) || 0) * factor) / factor;
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('cs-CZ');
  }
  return rounded.toLocaleString('cs-CZ', {
    minimumFractionDigits: 1,
    maximumFractionDigits: maxDecimals,
  });
}

// Přesný přepočet kusů: velké pivo = 1 ks, malé pivo = 0,5 ks
function getEntryBeerCount(item: { size?: string; count?: number }): number {
  const c = Number(item.count) || 0;
  return item.size === 'small' ? Number((c * 0.5).toFixed(2)) : c;
}

// Přesný přepočet objemu: velké pivo = 0,5 l, malé pivo = 0,3 l
function getEntryLiters(item: { size?: string; count?: number; liters?: number }): number {
  const c = Number(item.count) || 0;
  if (item.size === 'small') return Number((c * 0.3).toFixed(2));
  if (item.size === 'large') return Number((c * 0.5).toFixed(2));
  return Number(item.liters) || 0;
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Univerzální výpočet statistik pro libovolnou množinu záznamů
function computeSummary(
  list: BeerEntry[],
  prices: Record<string, number>,
  referenceYear: number
): SummaryBlock {
  let totalBeers = 0; // velké = 1 ks, malé = 0,5 ks
  let largeGlasses = 0;
  let smallGlasses = 0;
  let totalLiters = 0;
  let totalCost = 0;

  const byBrand: Record<
    string,
    { brand: string; beers: number; largeGlasses: number; smallGlasses: number; liters: number }
  > = {};
  const byDay: Record<string, { date: string; beers: number; liters: number }> = {};
  const byMonthBeers: number[] = Array(12).fill(0);
  const byMonthLiters: number[] = Array(12).fill(0);
  const byLocation: Record<string, { location: string; beers: number; liters: number }> = {};

  list.forEach((item) => {
    const c = Number(item.count) || 0;
    const isLarge = item.size !== 'small';
    const eqBeers = getEntryBeerCount(item);
    const l = getEntryLiters(item);
    const brand = item.brand || 'Ostatní';
    const loc = (item.location || 'Neuvedeno').trim();

    totalBeers += eqBeers;
    if (isLarge) largeGlasses += c;
    else smallGlasses += c;
    totalLiters += l;

    const unitPrice = prices[brand] ?? 50;
    const itemCost = isLarge ? c * unitPrice : c * Math.round(unitPrice * 0.7);
    totalCost += itemCost;

    if (!byBrand[brand]) {
      byBrand[brand] = { brand, beers: 0, largeGlasses: 0, smallGlasses: 0, liters: 0 };
    }
    byBrand[brand].beers = Number((byBrand[brand].beers + eqBeers).toFixed(2));
    if (isLarge) byBrand[brand].largeGlasses += c;
    else byBrand[brand].smallGlasses += c;
    byBrand[brand].liters = Number((byBrand[brand].liters + l).toFixed(2));

    if (item.date) {
      if (!byDay[item.date]) {
        byDay[item.date] = { date: item.date, beers: 0, liters: 0 };
      }
      byDay[item.date].beers = Number((byDay[item.date].beers + eqBeers).toFixed(2));
      byDay[item.date].liters = Number((byDay[item.date].liters + l).toFixed(2));

      const monthIdx = Number(item.date.split('-')[1]) - 1;
      if (monthIdx >= 0 && monthIdx < 12) {
        byMonthBeers[monthIdx] = Number((byMonthBeers[monthIdx] + eqBeers).toFixed(2));
        byMonthLiters[monthIdx] = Number((byMonthLiters[monthIdx] + l).toFixed(2));
      }
    }

    if (!byLocation[loc]) {
      byLocation[loc] = { location: loc, beers: 0, liters: 0 };
    }
    byLocation[loc].beers = Number((byLocation[loc].beers + eqBeers).toFixed(2));
    byLocation[loc].liters = Number((byLocation[loc].liters + l).toFixed(2));
  });

  totalBeers = Number(totalBeers.toFixed(2));
  totalLiters = Number(totalLiters.toFixed(2));

  const sortedDates = Object.keys(byDay).sort();
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  let calendarDays = 0;
  if (sortedDates.length > 0) {
    const firstDate = parseLocalDate(sortedDates[0]);
    const diffDays = Math.floor((todayMidnight.getTime() - firstDate.getTime()) / 86400000) + 1;
    calendarDays = Math.max(1, diffDays);
  }

  const activeDays = sortedDates.length;
  const dailyBeers = calendarDays > 0 ? totalBeers / calendarDays : 0;
  const dailyLiters = calendarDays > 0 ? totalLiters / calendarDays : 0;

  // Měsíční průměr (průměrný měsíc má 365,25 / 12 = 30,4375 dne)
  const avgPerMonthBeers = dailyBeers * 30.4375;
  const avgPerMonthLiters = dailyLiters * 30.4375;

  // Roční průměr (365 dní)
  const avgPerYearBeers = dailyBeers * 365;
  const avgPerYearLiters = dailyLiters * 365;

  const avgPerActiveDay = activeDays > 0 ? totalBeers / activeDays : 0;

  // Projektovaný počet piv do konce zvoleného/aktuálního roku podle dosavadního tempa
  const yearPrefix = `${referenceYear}-`; const yearEntries = list.filter((e) => (e.date \vert{}\vert{} '').startsWith(yearPrefix)); let projectedYearBeers = 0; let projectedYearLiters = 0; let remainingDaysInYear = 0;  if (yearEntries.length > 0) { let yBeers = 0; let yLiters = 0; let earliestStr = yearEntries[0].date;  yearEntries.forEach((e) => { yBeers += getEntryBeerCount(e); yLiters += getEntryLiters(e); if (e.date && e.date < earliestStr) earliestStr = e.date; });  const endOfYear = new Date(referenceYear, 11, 31, 0, 0, 0, 0); const effectiveToday = todayMidnight.getFullYear() === referenceYear ? todayMidnight : todayMidnight > endOfYear ? endOfYear : new Date(referenceYear, 0, 1, 0, 0, 0, 0);  const firstInYear = parseLocalDate(earliestStr); const daysTrackedInYear = Math.max( 1, Math.floor((effectiveToday.getTime() - firstInYear.getTime()) / 86400000) + 1 ); remainingDaysInYear = Math.max( 0, Math.floor((endOfYear.getTime() - effectiveToday.getTime()) / 86400000) );  const yearPaceBeers = yBeers / daysTrackedInYear; const yearPaceLiters = yLiters / daysTrackedInYear;  projectedYearBeers = yBeers + yearPaceBeers * remainingDaysInYear; projectedYearLiters = yLiters + yearPaceLiters * remainingDaysInYear; }  let bestDay: { date: string; beers: number; liters: number } \vert{} null = null; for (const d of Object.values(byDay)) { if (!bestDay \vert{}\vert{} d.liters > bestDay.liters) { bestDay = { date: d.date, beers: Number(d.beers.toFixed(1)), liters: Number(d.liters.toFixed(1)), }; } }  // Podíl značek podle vypitých litrů (0,5 l velké / 0,3 l malé), se zobrazením přepočtených ks const brandList: BrandStat[] = Object.values(byBrand) .sort((a, b) => b.liters - a.liters) .map((b, idx) => ({ ...b, beers: Number(b.beers.toFixed(1)), liters: Number(b.liters.toFixed(1)), pct: totalLiters > 0 ? (b.liters / totalLiters) * 100 : 0, color: CHART_COLORS[idx \% CHART_COLORS.length], }));  const locationList: LocationStat[] = Object.values(byLocation) .sort((a, b) => b.liters - a.liters) .slice(0, 6) .map((loc) => ({ ...loc, beers: Number(loc.beers.toFixed(1)), liters: Number(loc.liters.toFixed(1)), }));  return { totalBeers: Number(totalBeers.toFixed(1)), largeGlasses, smallGlasses, totalLiters: Number(totalLiters.toFixed(1)), kegs50l: formatCz(totalLiters / 50, 2), totalCost: Math.round(totalCost), avgPerCalendarDay: Number(dailyBeers.toFixed(2)), avgLitersPerCalendarDay: Number(dailyLiters.toFixed(2)), avgPerMonthBeers: Number(avgPerMonthBeers.toFixed(1)), avgPerMonthLiters: Number(avgPerMonthLiters.toFixed(1)), avgPerYearBeers: Number(avgPerYearBeers.toFixed(1)), avgPerYearLiters: Number(avgPerYearLiters.toFixed(1)), avgPerActiveDay: Number(avgPerActiveDay.toFixed(1)), activeDays, calendarDays, projectedYearBeers: Number(projectedYearBeers.toFixed(1)), projectedYearLiters: Number(projectedYearLiters.toFixed(1)), remainingDaysInYear, bestDay, brandList, byMonthBeers, byMonthLiters, maxMonthLiters: Math.max(0.5, ...byMonthLiters), locationList, }; }  // Generování samostatného HTML souboru "Pivní Wrapped" s vloženými SVG grafy function buildWrappedHtmlFile( year: number, allEntries: BeerEntry[], prices: Record<string, number> ): string { const yearEntries = allEntries.filter((e) => (e.date \vert{}\vert{} '').startsWith(`${year}-`));
  const sourceEntries = yearEntries.length > 0 ? yearEntries : allEntries;

  const smejkEntries = sourceEntries.filter((e) => e.drinker === 'Šmejkhail');
  const krebEntries = sourceEntries.filter((e) => e.drinker === 'Krebsieg');

  const allStats = computeSummary(sourceEntries, prices, year);
  const smejkStats = computeSummary(smejkEntries, prices, year);
  const krebStats = computeSummary(krebEntries, prices, year);

  const duelTotal = smejkStats.totalLiters + krebStats.totalLiters;
  const smejkShare = duelTotal > 0 ? ((smejkStats.totalLiters / duelTotal) * 100).toFixed(1) : '50.0';
  const krebShare = duelTotal > 0 ? ((krebStats.totalLiters / duelTotal) * 100).toFixed(1) : '50.0';

  const renderSection = (title: string, badge: string, stats: SummaryBlock) => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;
    const circles = stats.brandList
      .map((b) => {
        const dash = (b.pct / 100) * circumference;
        const offset = -cumulative;
        cumulative += dash;
        return `<circle cx="75" cy="75" r="\${radius}" fill="transparent" stroke="${b.color}" stroke-width="20" stroke-dasharray="${dash} ${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 75 75)" />`;
      })
      .join('');

    const legendRows =
      stats.brandList.length === 0
        ? '<p class="muted">Žádné záznamy.</p>'
        : stats.brandList
            .map(
              (b) => `
          <div class="bar-row">
            <div class="bar-head">
              <span><i class="dot" style="background:${b.color}"></i><strong>${escapeHtml(b.brand)}</strong></span>
              <span><strong>\${formatCz(b.pct, 1)} %</strong> (${formatCz(b.beers)} ks • ${formatCz(b.liters)} l • ${b.largeGlasses}×0,5l,${b.smallGlasses}×0,3l)</span>
            </div>
            <div class="track"><div class="fill" style="width:${b.pct}\%;background:${b.color}"></div></div>
          </div>`
            )
            .join('');

    const monthBars = stats.byMonthLiters
      .map((lit, idx) => {
        const beers = stats.byMonthBeers[idx];
        const hPct = lit > 0 ? Math.max(8, (lit / stats.maxMonthLiters) * 100) : 0;
        return `
        <div class="m-col">
          <span class="m-val">\${beers > 0 ? formatCz(beers) + 'ks' : ''}</span>
          <div class="m-bar" style="height:${hPct}\%;opacity:${lit > 0 ? 1 : 0.15}"></div>
          <span class="m-lbl">\${MONTHS_CZ[idx]}</span>
          <span class="m-sub">\${lit > 0 ? formatCz(lit) + 'l' : ''}</span>
        </div>`;
      })
      .join('');

    const locRows =
      stats.locationList.length === 0
        ? '<p class="muted">Žádná místa.</p>'
        : stats.locationList
            .map(
              (loc) => `
          <div class="loc-row">
            <span>\${escapeHtml(loc.location)}</span>
            <span class="gold"><strong>${formatCz(loc.beers)} ks</strong> (${formatCz(loc.liters)} l)</span>
          </div>`
            )
            .join('');

    return `
    <section class="card">
      <div class="sec-head">
        <h2>\${escapeHtml(title)}</h2>
        <span class="pill">\${escapeHtml(badge)}</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-lbl">Celkem vypito</div>
          <div class="kpi-val">${formatCz(stats.totalBeers)} ks (${formatCz(stats.totalLiters)} l)</div>
          <div class="kpi-sub">\${stats.largeGlasses}× velké 0,5 l + ${stats.smallGlasses}× malé 0,3 l • ${stats.kegs50l} sudu 50l</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Odhadovaná útrata</div>
          <div class="kpi-val">\${stats.totalCost.toLocaleString('cs-CZ')} Kč</div>
          <div class="kpi-sub">Za \${stats.activeDays} pivních dní (velké = 1 ks, malé = 0,5 ks)</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Měsíční & Denní průměr</div>
          <div class="kpi-val">\${formatCz(stats.avgPerMonthBeers)} ks / měs.</div>
          <div class="kpi-sub">\${formatCz(stats.avgPerMonthLiters)} l/měs. • ${formatCz(stats.avgPerCalendarDay, 2)} ks/den (${formatCz(stats.avgLitersPerCalendarDay, 2)} l/den)</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Roční průměr & Rekord</div>
          <div class="kpi-val">\${formatCz(stats.avgPerYearBeers)} ks / rok</div>
          <div class="kpi-sub">${formatCz(stats.avgPerYearLiters)} l/rok • ${
            stats.bestDay
              ? `Rekord: ${formatDateCz(stats.bestDay.date)} (${formatCz(stats.bestDay.beers)} ks / ${formatCz(stats.bestDay.liters)} l)`
              : 'Bez rekordu'
          }</div>
        </div>
      </div>

      <div class="two-col">
        <div class="subcard">
          <h3>Podíl značek piv (1 ks = 0,5 l • 0,5 ks = 0,3 l)</h3>
          <div class="donut-wrap">
            <svg width="150" height="150" viewBox="0 0 150 150">
              <circle cx="75" cy="75" r="\${radius}" fill="transparent" stroke="#27272a" stroke-width="20" />
              \${circles}
            </svg>
            <div class="donut-center">
              <div class="gold" style="font-size:18px;font-weight:800">\${formatCz(stats.totalBeers)} ks</div>
              <div class="muted" style="font-size:11px">\${formatCz(stats.totalLiters)} l</div>
            </div>
          </div>
          \${legendRows}
        </div>

        <div class="subcard">
          <h3>Měsíční vývoj (ks a litry)</h3>
          <div class="m-chart">\${monthBars}</div>
          <h3 style="margin-top:18px">Top místa pití</h3>
          \${locRows}
        </div>
      </div>
    </section>`;
  };

  const tableRows = sourceEntries
    .map(
      (e) => `
      <tr>
        <td>\${formatDateCz(e.date)}</td>
        <td><strong>\${escapeHtml(e.drinker)}</strong></td>
        <td>\${escapeHtml(e.brand)}</td>
        <td>\${e.size === 'small' ? 'Malé (0,3 l)' : 'Velké (0,5 l)'}</td>
        <td>\${e.count}×</td>
        <td><strong>\${formatCz(getEntryBeerCount(e))} ks</strong></td>
        <td class="gold"><strong>\${formatCz(getEntryLiters(e))} l</strong></td>
        <td>\${escapeHtml(e.location)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="cs">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pivní Wrapped \${year} — Šmejkhail & Krebsieg</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #09090
