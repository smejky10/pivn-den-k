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
  const yearPrefix = `${referenceYear}-`;
  const yearEntries = list.filter((e) => (e.date || '').startsWith(yearPrefix));
  let projectedYearBeers = 0;
  let projectedYearLiters = 0;
  let remainingDaysInYear = 0;

  if (yearEntries.length > 0) {
    let yBeers = 0;
    let yLiters = 0;
    let earliestStr = yearEntries[0].date;

    yearEntries.forEach((e) => {
      yBeers += getEntryBeerCount(e);
      yLiters += getEntryLiters(e);
      if (e.date && e.date < earliestStr) earliestStr = e.date;
    });

    const endOfYear = new Date(referenceYear, 11, 31, 0, 0, 0, 0);
    const effectiveToday =
      todayMidnight.getFullYear() === referenceYear
        ? todayMidnight
        : todayMidnight > endOfYear
        ? endOfYear
        : new Date(referenceYear, 0, 1, 0, 0, 0, 0);

    const firstInYear = parseLocalDate(earliestStr);
    const daysTrackedInYear = Math.max(
      1,
      Math.floor((effectiveToday.getTime() - firstInYear.getTime()) / 86400000) + 1
    );
    remainingDaysInYear = Math.max(
      0,
      Math.floor((endOfYear.getTime() - effectiveToday.getTime()) / 86400000)
    );

    const yearPaceBeers = yBeers / daysTrackedInYear;
    const yearPaceLiters = yLiters / daysTrackedInYear;

    projectedYearBeers = yBeers + yearPaceBeers * remainingDaysInYear;
    projectedYearLiters = yLiters + yearPaceLiters * remainingDaysInYear;
  }

  let bestDay: { date: string; beers: number; liters: number } | null = null;
  for (const d of Object.values(byDay)) {
    if (!bestDay || d.liters > bestDay.liters) {
      bestDay = {
        date: d.date,
        beers: Number(d.beers.toFixed(1)),
        liters: Number(d.liters.toFixed(1)),
      };
    }
  }

  // Podíl značek podle vypitých litrů (0,5 l velké / 0,3 l malé), se zobrazením přepočtených ks
  const brandList: BrandStat[] = Object.values(byBrand)
    .sort((a, b) => b.liters - a.liters)
    .map((b, idx) => ({
      ...b,
      beers: Number(b.beers.toFixed(1)),
      liters: Number(b.liters.toFixed(1)),
      pct: totalLiters > 0 ? (b.liters / totalLiters) * 100 : 0,
      color: CHART_COLORS[idx % CHART_COLORS.length],
    }));

  const locationList: LocationStat[] = Object.values(byLocation)
    .sort((a, b) => b.liters - a.liters)
    .slice(0, 6)
    .map((loc) => ({
      ...loc,
      beers: Number(loc.beers.toFixed(1)),
      liters: Number(loc.liters.toFixed(1)),
    }));

  return {
    totalBeers: Number(totalBeers.toFixed(1)),
    largeGlasses,
    smallGlasses,
    totalLiters: Number(totalLiters.toFixed(1)),
    kegs50l: formatCz(totalLiters / 50, 2),
    totalCost: Math.round(totalCost),
    avgPerCalendarDay: Number(dailyBeers.toFixed(2)),
    avgLitersPerCalendarDay: Number(dailyLiters.toFixed(2)),
    avgPerMonthBeers: Number(avgPerMonthBeers.toFixed(1)),
    avgPerMonthLiters: Number(avgPerMonthLiters.toFixed(1)),
    avgPerYearBeers: Number(avgPerYearBeers.toFixed(1)),
    avgPerYearLiters: Number(avgPerYearLiters.toFixed(1)),
    avgPerActiveDay: Number(avgPerActiveDay.toFixed(1)),
    activeDays,
    calendarDays,
    projectedYearBeers: Number(projectedYearBeers.toFixed(1)),
    projectedYearLiters: Number(projectedYearLiters.toFixed(1)),
    remainingDaysInYear,
    bestDay,
    brandList,
    byMonthBeers,
    byMonthLiters,
    maxMonthLiters: Math.max(0.5, ...byMonthLiters),
    locationList,
  };
}

// Generování samostatného HTML souboru "Pivní Wrapped" s vloženými SVG grafy
function buildWrappedHtmlFile(
  year: number,
  allEntries: BeerEntry[],
  prices: Record<string, number>
): string {
  const yearEntries = allEntries.filter((e) => (e.date || '').startsWith(`${year}-`));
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
        return `<circle cx="75" cy="75" r="${radius}" fill="transparent" stroke="${b.color}" stroke-width="20" stroke-dasharray="${dash} ${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 75 75)" />`;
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
              <span><strong>${formatCz(b.pct, 1)} %</strong> (${formatCz(b.beers)} ks • ${formatCz(b.liters)} l • ${b.largeGlasses}×0,5l, ${b.smallGlasses}×0,3l)</span>
            </div>
            <div class="track"><div class="fill" style="width:${b.pct}%;background:${b.color}"></div></div>
          </div>`
            )
            .join('');

    const monthBars = stats.byMonthLiters
      .map((lit, idx) => {
        const beers = stats.byMonthBeers[idx];
        const hPct = lit > 0 ? Math.max(8, (lit / stats.maxMonthLiters) * 100) : 0;
        return `
        <div class="m-col">
          <span class="m-val">${beers > 0 ? formatCz(beers) + 'ks' : ''}</span>
          <div class="m-bar" style="height:${hPct}%;opacity:${lit > 0 ? 1 : 0.15}"></div>
          <span class="m-lbl">${MONTHS_CZ[idx]}</span>
          <span class="m-sub">${lit > 0 ? formatCz(lit) + 'l' : ''}</span>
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
            <span>${escapeHtml(loc.location)}</span>
            <span class="gold"><strong>${formatCz(loc.beers)} ks</strong> (${formatCz(loc.liters)} l)</span>
          </div>`
            )
            .join('');

    return `
    <section class="card">
      <div class="sec-head">
        <h2>${escapeHtml(title)}</h2>
        <span class="pill">${escapeHtml(badge)}</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-lbl">Celkem vypito</div>
          <div class="kpi-val">${formatCz(stats.totalBeers)} ks (${formatCz(stats.totalLiters)} l)</div>
          <div class="kpi-sub">${stats.largeGlasses}× velké 0,5 l + ${stats.smallGlasses}× malé 0,3 l • ${stats.kegs50l} sudu 50l</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Odhadovaná útrata</div>
          <div class="kpi-val">${stats.totalCost.toLocaleString('cs-CZ')} Kč</div>
          <div class="kpi-sub">Za ${stats.activeDays} pivních dní (velké = 1 ks, malé = 0,5 ks)</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Měsíční & Denní průměr</div>
          <div class="kpi-val">${formatCz(stats.avgPerMonthBeers)} ks / měs.</div>
          <div class="kpi-sub">${formatCz(stats.avgPerMonthLiters)} l/měs. • ${formatCz(stats.avgPerCalendarDay, 2)} ks/den (${formatCz(stats.avgLitersPerCalendarDay, 2)} l/den)</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Roční průměr & Rekord</div>
          <div class="kpi-val">${formatCz(stats.avgPerYearBeers)} ks / rok</div>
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
              <circle cx="75" cy="75" r="${radius}" fill="transparent" stroke="#27272a" stroke-width="20" />
              ${circles}
            </svg>
            <div class="donut-center">
              <div class="gold" style="font-size:18px;font-weight:800">${formatCz(stats.totalBeers)} ks</div>
              <div class="muted" style="font-size:11px">${formatCz(stats.totalLiters)} l</div>
            </div>
          </div>
          ${legendRows}
        </div>

        <div class="subcard">
          <h3>Měsíční vývoj (ks a litry)</h3>
          <div class="m-chart">${monthBars}</div>
          <h3 style="margin-top:18px">Top místa pití</h3>
          ${locRows}
        </div>
      </div>
    </section>`;
  };

  const tableRows = sourceEntries
    .map(
      (e) => `
      <tr>
        <td>${formatDateCz(e.date)}</td>
        <td><strong>${escapeHtml(e.drinker)}</strong></td>
        <td>${escapeHtml(e.brand)}</td>
        <td>${e.size === 'small' ? 'Malé (0,3 l)' : 'Velké (0,5 l)'}</td>
        <td>${e.count}×</td>
        <td><strong>${formatCz(getEntryBeerCount(e))} ks</strong></td>
        <td class="gold"><strong>${formatCz(getEntryLiters(e))} l</strong></td>
        <td>${escapeHtml(e.location)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="cs">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pivní Wrapped ${year} — Šmejkhail & Krebsieg</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #09090b;
      color: #fafafa;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      padding: 20px 14px 48px;
    }
    .wrap { max-width: 940px; margin: 0 auto; }
    .hero {
      background: linear-gradient(135deg, #1f1b08 0%, #131316 65%);
      border: 1px solid #facc15;
      border-radius: 22px;
      padding: 24px;
      margin-bottom: 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .hero h1 { margin: 0; font-size: 28px; color: #facc15; letter-spacing: -0.02em; }
    .hero p { margin: 6px 0 0; color: #a1a1aa; font-size: 14px; }
    .print-btn {
      background: #facc15;
      color: #09090b;
      border: none;
      border-radius: 12px;
      padding: 12px 18px;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
    }
    .card {
      background: #131316;
      border: 1px solid #27272a;
      border-radius: 20px;
      padding: 20px;
      margin-bottom: 20px;
    }
    .sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
      gap: 10px;
    }
    .sec-head h2 { margin: 0; font-size: 20px; color: #facc15; }
    .pill {
      background: rgba(250, 204, 21, 0.14);
      color: #facc15;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .kpi {
      background: #1c1c21;
      border: 1px solid #27272a;
      border-radius: 14px;
      padding: 14px;
    }
    .kpi-lbl { font-size: 11px; text-transform: uppercase; color: #a1a1aa; font-weight: 700; }
    .kpi-val { font-size: 22px; font-weight: 800; color: #facc15; margin: 4px 0; }
    .kpi-sub { font-size: 12px; color: #a1a1aa; line-height: 1.35; }
    .two-col {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
      gap: 16px;
    }
    .subcard {
      background: #18181c;
      border: 1px solid #27272a;
      border-radius: 16px;
      padding: 16px;
    }
    .subcard h3 { margin: 0 0 12px; font-size: 13px; text-transform: uppercase; color: #fafafa; }
    .donut-wrap {
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
      margin: 6px 0 16px;
    }
    .donut-center { position: absolute; text-align: center; }
    .bar-row { margin-bottom: 10px; }
    .bar-head { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; gap: 8px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; }
    .track { width: 100%; height: 9px; background: #27272a; border-radius: 999px; overflow: hidden; }
    .fill { height: 100%; border-radius: 999px; }
    .m-chart {
      display: grid;
      grid-template-columns: repeat(12, 1fr);
      gap: 4px;
      align-items: end;
      height: 145px;
      padding-top: 18px;
    }
    .m-col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 3px; }
    .m-val { font-size: 9px; font-weight: 700; color: #facc15; }
    .m-bar { width: 100%; background: #facc15; border-radius: 4px 4px 2px 2px; min-height: 3px; }
    .m-lbl { font-size: 10px; color: #fafafa; font-weight: 700; }
    .m-sub { font-size: 9px; color: #a1a1aa; }
    .loc-row {
      display: flex;
      justify-content: space-between;
      padding: 7px 0;
      border-bottom: 1px solid #27272a;
      font-size: 13px;
    }
    .duel-bar { display: flex; height: 18px; border-radius: 999px; overflow: hidden; background: #27272a; margin-top: 10px; }
    .gold { color: #facc15; }
    .blue { color: #38bdf8; }
    .muted { color: #a1a1aa; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 9px 8px; border-bottom: 1px solid #27272a; }
    th { color: #a1a1aa; font-size: 11px; text-transform: uppercase; }
    @media print {
      body { background: #fff; color: #111; }
      .print-btn { display: none; }
      .card, .subcard, .kpi, .hero { background: #fff !important; color: #111 !important; border-color: #ccc !important; }
      .gold, .kpi-val, .hero h1, .sec-head h2 { color: #b45309 !important; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <div>
        <h1>🍺 Pivní Wrapped ${year}</h1>
        <p>Kompletní roční bilance (velké pivo = 1 ks / 0,5 l • malé pivo = 0,5 ks / 0,3 l) • Vygenerováno ${formatDateCz(getTodayStr())}</p>
      </div>
      <button class="print-btn" onclick="window.print()">Uložit jako PDF / Tisk</button>
    </div>

    <section class="card">
      <div class="sec-head">
        <h2>⚔️ Souboj roku: Šmejkhail vs. Krebsieg</h2>
        <span class="pill">Celkem ${formatCz(allStats.totalBeers)} ks (${formatCz(allStats.totalLiters)} l)</span>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:800;flex-wrap:wrap;gap:8px">
        <span class="gold">Šmejkhail: ${formatCz(smejkStats.totalBeers)} ks (${formatCz(smejkStats.totalLiters)} l • ${formatCz(Number(smejkShare), 1)} %)</span>
        <span class="blue">Krebsieg: ${formatCz(krebStats.totalBeers)} ks (${formatCz(krebStats.totalLiters)} l • ${formatCz(Number(krebShare), 1)} %)</span>
      </div>
      <div class="duel-bar">
        <div style="width:${smejkShare}%;background:#facc15"></div>
        <div style="width:${krebShare}%;background:#38bdf8"></div>
      </div>
    </section>

    ${renderSection(`Společný souhrn ${year} (Oba dohromady)`, `${formatCz(allStats.totalBeers)} ks`, allStats)}
    ${renderSection(`Individuální Wrapped ${year} — Šmejkhail`, `${formatCz(smejkStats.totalBeers)} ks`, smejkStats)}
    ${renderSection(`Individuální Wrapped ${year} — Krebsieg`, `${formatCz(krebStats.totalBeers)} ks`, krebStats)}

    <section class="card">
      <div class="sec-head">
        <h2>📋 Kompletní seznam záznamů (${sourceEntries.length})</h2>
      </div>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Datum</th>
              <th>Piják</th>
              <th>Značka</th>
              <th>Velikost</th>
              <th>Sklenic</th>
              <th>Počet (ks)</th>
              <th>Objem</th>
              <th>Místo</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </section>
  </div>
</body>
</html>`;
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

  // Filtry ve Výpočtech a Wrapped
  const [statsFilter, setStatsFilter] = useState<'ALL' | 'Šmejkhail' | 'Krebsieg'>('ALL');
  const [showPriceEditor, setShowPriceEditor] = useState(false);
  const [activeSlice, setActiveSlice] = useState<string | null>(null);
  const [wrappedDownloaded, setWrappedDownloaded] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const currentYear = new Date().getFullYear();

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
    }, 2800);
  };

  // Uložení piva do Firebase (malé = 0,3 l / 0,5 ks, velké = 0,5 l / 1 ks)
  const handleAddBeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'Výpočty') return;
    if (!date || count < 1) return;

    setSaving(true);
    const unitVolume = size === 'small' ? 0.3 : 0.5;
    const liters = Number((count * unitVolume).toFixed(2));
    const eqKs = size === 'small' ? Number((count * 0.5).toFixed(2)) : count;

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
        `+${count}× ${selectedBrand} (${size === 'small' ? '0,3 l' : '0,5 l'} = ${formatCz(eqKs)} ks)`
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

  // Smazání jednoho záznamu
  const handleDeleteEntry = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'entries', id));
      setConfirmDeleteId(null);
      showToast('Záznam smazán');
    } catch (err) {
      alert('Chyba při mazání: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  // Stažení Pivní Wrapped (1 soubor HTML s grafy pro Šmejkhaila, Krebsiega i dohromady)
  const handleDownloadWrapped = () => {
    const wrappedYear =
      entries.length > 0 && entries[0].date
        ? Number(entries[0].date.split('-')[0]) || currentYear
        : currentYear;
    const html = buildWrappedHtmlFile(wrappedYear, entries, prices);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pivni-wrapped-${wrappedYear}.html`;
    a.click();
    URL.revokeObjectURL(url);
    setWrappedDownloaded(true);
    showToast(`Pivní Wrapped ${wrappedYear} stažen!`);
  };

  // Vynulování databáze pro nový rok (smaže záznamy piv, zachová značky a ceník)
  const handleResetForNewYear = async () => {
    if (entries.length === 0) {
      setShowResetConfirm(false);
      showToast('Databáze už je prázdná');
      return;
    }

    setResetting(true);
    try {
      const chunkSize = 450;
      for (let i = 0; i < entries.length; i += chunkSize) {
        const chunk = entries.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        chunk.forEach((item) => {
          batch.delete(doc(db, 'entries', item.id));
        });
        await batch.commit();
      }
      setShowResetConfirm(false);
      setWrappedDownloaded(false);
      showToast('Web je vynulovaný na nový rok!');
    } catch (err) {
      alert('Chyba při nulování: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setResetting(false);
    }
  };

  // Záznamy pro aktuálního pijáka
  const drinkerEntries = useMemo(() => {
    if (activeTab === 'Výpočty') return [];
    return entries.filter((item) => item.drinker === activeTab);
  }, [entries, activeTab]);

  // Rychlý souhrn pro kartu pijáka (velké = 1 ks, malé = 0,5 ks)
  const drinkerQuickStats = useMemo(() => {
    const today = getTodayStr();
    const currentMonth = today.slice(0, 7);
    let todayBeers = 0;
    let monthBeers = 0;
    let totalBeers = 0;
    let totalLiters = 0;

    drinkerEntries.forEach((item) => {
      const b = getEntryBeerCount(item);
      const l = getEntryLiters(item);
      totalBeers += b;
      totalLiters += l;
      if (item.date === today) todayBeers += b;
      if ((item.date || '').startsWith(currentMonth)) monthBeers += b;
    });

    return {
      todayBeers: Number(todayBeers.toFixed(1)),
      monthBeers: Number(monthBeers.toFixed(1)),
      totalBeers: Number(totalBeers.toFixed(1)),
      totalLiters: Number(totalLiters.toFixed(1)),
    };
  }, [drinkerEntries]);

  // Kompletní analytika pro kartu Výpočty
  const analytics = useMemo(() => {
    const filtered =
      statsFilter === 'ALL'
        ? entries
        : entries.filter((e) => e.drinker === statsFilter);

    const summary = computeSummary(filtered, prices, currentYear);

    let smejkLiters = 0;
    let smejkBeers = 0;
    let krebLiters = 0;
    let krebBeers = 0;
    entries.forEach((e) => {
      if (e.drinker === 'Šmejkhail') {
        smejkLiters += getEntryLiters(e);
        smejkBeers += getEntryBeerCount(e);
      } else if (e.drinker === 'Krebsieg') {
        krebLiters += getEntryLiters(e);
        krebBeers += getEntryBeerCount(e);
      }
    });

    return {
      ...summary,
      duel: {
        smejkLiters: Number(smejkLiters.toFixed(1)),
        smejkBeers: Number(smejkBeers.toFixed(1)),
        krebLiters: Number(krebLiters.toFixed(1)),
        krebBeers: Number(krebBeers.toFixed(1)),
        total: smejkLiters + krebLiters,
      },
    };
  }, [entries, statsFilter, prices, currentYear]);

  // Export do CSV pro Excel
  const handleExportCsv = () => {
    const header = [
      'Datum',
      'Piják',
      'Značka',
      'Velikost',
      'Počet sklenic',
      'Počet (ks)',
      'Litry',
      'Místo',
    ];
    const rows = entries.map((e) => [
      e.date,
      e.drinker,
      e.brand,
      e.size === 'small' ? 'Malé (0.3l)' : 'Velké (0.5l)',
      e.count,
      String(getEntryBeerCount(e)).replace('.', ','),
      String(getEntryLiters(e)).replace('.', ','),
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

  // Segmenty koláčového grafu (SVG Donut)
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
          --blue-duel: #38bdf8;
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
          max-width: 560px;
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
        .pd-kpi-card.highlight {
          grid-column: 1 / -1;
          background: linear-gradient(135deg, #1e1a08 0%, #131316 70%);
          border-color: rgba(250, 204, 21, 0.45);
        }
        .pd-kpi-val {
          font-size: 21px;
          font-weight: 800;
          color: var(--gold);
          margin: 4px 0 3px;
        }
        .pd-kpi-sub {
          font-size: 11px;
          color: var(--text-muted);
          line-height: 1.35;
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
          height: 145px;
          padding-top: 16px;
        }
        .pd-month-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          height: 100%;
          justify-content: flex-end;
          gap: 3px;
        }
        .pd-month-bar {
          width: 100%;
          border-radius: 5px 5px 2px 2px;
          min-height: 3px;
          transition: height 0.3s ease;
        }
        .pd-month-lbl {
          font-size: 10px;
          color: var(--text-main);
          font-weight: 700;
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
        .pd-wrapped-card {
          background: linear-gradient(145deg, #1b1809 0%, #131316 65%);
          border: 1px solid rgba(250, 204, 21, 0.4);
          border-radius: 18px;
          padding: 16px;
          margin-bottom: 14px;
        }
        .pd-danger-btn {
          background: rgba(239, 68, 68, 0.14);
          border: 1px solid rgba(239, 68, 68, 0.45);
          color: #fca5a5;
          font-size: 13px;
          font-weight: 700;
          padding: 11px 12px;
          border-radius: 12px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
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
            {/* Rychlý přehled pijáka (velké = 1 ks, malé = 0,5 ks) */}
            <div className="pd-mini-stats">
              <div className="pd-mini-box">
                <div className="pd-mini-val">{formatCz(drinkerQuickStats.todayBeers)}</div>
                <div className="pd-mini-lbl">Dnes (ks)</div>
              </div>
              <div className="pd-mini-box">
                <div className="pd-mini-val">{formatCz(drinkerQuickStats.monthBeers)}</div>
                <div className="pd-mini-lbl">Tento měsíc (ks)</div>
              </div>
              <div className="pd-mini-box">
                <div className="pd-mini-val">{formatCz(drinkerQuickStats.totalBeers)} ks</div>
                <div className="pd-mini-lbl">Celkem ({formatCz(drinkerQuickStats.totalLiters)} l)</div>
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
                    <span style={{ fontSize: 12, opacity: 0.85 }}>0,5 l (1 ks)</span>
                  </button>
                  <button
                    type="button"
                    className={`pd-size-btn ${size === 'small' ? 'active' : ''}`}
                    onClick={() => setSize('small')}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800 }}>Malé</span>
                    <span style={{ fontSize: 12, opacity: 0.85 }}>0,3 l (0,5 ks)</span>
                  </button>
                </div>
              </div>

              {/* Množství */}
              <div className="pd-field">
                <label className="pd-label">Množství (počet sklenic)</label>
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
                      size === 'small' ? '0,3 l' : '0,5 l'
                    } = ${formatCz(size === 'small' ? count * 0.5 : count)} ks)`}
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
                          {item.size === 'small' ? 'Malé 0,3 l' : 'Velké 0,5 l'}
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
                          ({formatCz(getEntryBeerCount(item))} ks • {formatCz(getEntryLiters(item))} l)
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

            {/* Hlavní KPI karty (velké = 1 ks / 0,5 l, malé = 0,5 ks / 0,3 l) */}
            <div className="pd-kpi-grid">
              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Celkem vypito
                </div>
                <div className="pd-kpi-val">
                  {formatCz(analytics.totalBeers)} ks ({formatCz(analytics.totalLiters)} l)
                </div>
                <div className="pd-kpi-sub">
                  {analytics.largeGlasses}× 0,5 l + {analytics.smallGlasses}× 0,3 l ({analytics.kegs50l} sudu)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Denní průměr
                </div>
                <div className="pd-kpi-val">
                  {formatCz(analytics.avgPerCalendarDay, 2)} ks/den
                </div>
                <div className="pd-kpi-sub">
                  {formatCz(analytics.avgLitersPerCalendarDay, 2)} l/den (za {analytics.calendarDays} dní)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Měsíční průměr
                </div>
                <div className="pd-kpi-val">
                  {formatCz(analytics.avgPerMonthBeers)} ks/měs.
                </div>
                <div className="pd-kpi-sub">
                  {formatCz(analytics.avgPerMonthLiters)} l/měs. (velké = 1 ks, malé = 0,5 ks)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Roční průměr
                </div>
                <div className="pd-kpi-val">
                  {formatCz(analytics.avgPerYearBeers)} ks/rok
                </div>
                <div className="pd-kpi-sub">
                  {formatCz(analytics.avgPerYearLiters)} l/rok ({formatCz(analytics.avgPerYearLiters / 50, 1)} sudu 50l)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Pivní tah (průměr)
                </div>
                <div className="pd-kpi-val">{formatCz(analytics.avgPerActiveDay)} ks</div>
                <div className="pd-kpi-sub">
                  když už se pije ({analytics.activeDays} pivních dní)
                </div>
              </div>

              <div className="pd-kpi-card">
                <div className="pd-label" style={{ marginBottom: 0 }}>
                  Odhad útraty
                </div>
                <div className="pd-kpi-val">{analytics.totalCost.toLocaleString('cs-CZ')} Kč</div>
                <div className="pd-kpi-sub">dle ceníku značek níže</div>
              </div>

              {/* Projektovaný počet piv do konce roku */}
              <div className="pd-kpi-card highlight">
                <div
                  className="pd-label"
                  style={{
                    marginBottom: 0,
                    color: 'var(--gold)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Target size={14} /> Projekce do konce roku {currentYear} (dle tempa)
                </div>
                <div className="pd-kpi-val" style={{ fontSize: 24 }}>
                  {formatCz(analytics.projectedYearBeers)} ks ({formatCz(analytics.projectedYearLiters)} l)
                </div>
                <div className="pd-kpi-sub">
                  Počítáno jako 1 ks = velké (0,5 l) a 0,5 ks = malé (0,3 l) • do konce roku zbývá {analytics.remainingDaysInYear} dní
                </div>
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
                  fontSize: 13,
                  fontWeight: 800,
                  marginBottom: 8,
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: 'var(--gold)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--gold)' }} />
                  Šmejkhail: {formatCz(analytics.duel.smejkBeers)} ks ({formatCz(analytics.duel.smejkLiters)} l)
                </span>
                <span style={{ color: 'var(--blue-duel)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--blue-duel)' }} />
                  Krebsieg: {formatCz(analytics.duel.krebBeers)} ks ({formatCz(analytics.duel.krebLiters)} l)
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
                    background: 'var(--blue-duel)',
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
                    <svg width="164" height="164" viewBox="0 0 140 140">
                      <circle
                        cx="70"
                        cy="70"
                        r="54"
                        fill="transparent"
                        stroke="#27272a"
                        strokeWidth="20"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.brand}
                          cx="70"
                          cy="70"
                          r="54"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth={activeSlice === seg.brand ? '24' : '20'}
                          strokeDasharray={`${Math.max(0, seg.dash - 1.2)} ${seg.circumference}`}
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
                          ? `${formatCz(
                              analytics.brandList.find((b) => b.brand === activeSlice)?.pct ?? 0,
                              1
                            )}%`
                          : `${formatCz(analytics.totalBeers)} ks`}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {activeSlice
                          ? `${activeSlice} (${formatCz(
                              analytics.brandList.find((b) => b.brand === activeSlice)?.beers ?? 0
                            )} ks)`
                          : `${formatCz(analytics.totalLiters)} l`}
                      </div>
                    </div>
                  </div>

                  {/* Legenda s jasně odlišenými barvami a přepočtem 1 ks / 0,5 ks */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {analytics.brandList.map((item) => (
                      <div key={item.brand}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 13,
                            marginBottom: 4,
                            gap: 8,
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: 4,
                                background: item.color,
                                display: 'inline-block',
                                flexShrink: 0,
                              }}
                            />
                            {item.brand}
                          </span>
                          <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                            <strong style={{ color: 'var(--text-main)' }}>
                              {formatCz(item.pct, 1)} %
                            </strong>{' '}
                            ({formatCz(item.beers)} ks • {formatCz(item.liters)} l • {item.largeGlasses}×0,5l, {item.smallGlasses}×0,3l)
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

            {/* Měsíční přehled v kusech (velké = 1 ks, malé = 0,5 ks) a litrech */}
            <div className="pd-card">
              <h2 className="pd-card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <TrendingUp size={16} /> Piva podle měsíců (ks / litry)
                </span>
              </h2>
              <div className="pd-month-chart">
                {analytics.byMonthLiters.map((litVal, i) => {
                  const beerVal = analytics.byMonthBeers[i];
                  const pct = litVal > 0 ? Math.max(8, (litVal / analytics.maxMonthLiters) * 100) : 0;
                  const barColor = CHART_COLORS[i % CHART_COLORS.length];
                  return (
                    <div key={MONTHS_CZ[i]} className="pd-month-col">
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: beerVal > 0 ? barColor : 'transparent',
                        }}
                      >
                        {formatCz(beerVal)}ks
                      </span>
                      <div
                        className="pd-month-bar"
                        style={{
                          height: `${pct}%`,
                          background: barColor,
                          opacity: litVal > 0 ? 1 : 0.15,
                        }}
                      />
                      <span className="pd-month-lbl">{MONTHS_CZ[i]}</span>
                      <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                        {litVal > 0 ? `${formatCz(litVal)}l` : '–'}
                      </span>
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
                    {formatDateCz(analytics.bestDay.date)} — {formatCz(analytics.bestDay.beers)} ks (
                    {formatCz(analytics.bestDay.liters)} l)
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
                        {formatCz(loc.beers)} ks ({formatCz(loc.liters)} l)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pivní Wrapped & Novoroční uzávěrka */}
            <div className="pd-wrapped-card">
              <h2 className="pd-card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={16} /> Pivní Wrapped & Nový rok
                </span>
              </h2>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0, marginBottom: 12, lineHeight: 1.45 }}>
                Stáhni kompletní roční souhrn (Šmejkhail, Krebsieg i oba dohromady) včetně všech grafů do jednoho souboru a poté můžeš web bezpečně vynulovat pro nový rok.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="pd-submit"
                  style={{ padding: 13, fontSize: 14 }}
                  onClick={handleDownloadWrapped}
                >
                  <Download size={18} strokeWidth={2.6} />
                  Stáhnout Pivní Wrapped (1 soubor s grafy)
                </button>

                {!showResetConfirm ? (
                  <button
                    type="button"
                    className="pd-danger-btn"
                    onClick={() => setShowResetConfirm(true)}
                  >
                    <RotateCcw size={15} /> Vynulovat web na nový rok
                  </button>
                ) : (
                  <div
                    style={{
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid var(--danger)',
                      borderRadius: 14,
                      padding: 12,
                      marginTop: 4,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#fca5a5', marginBottom: 6 }}>
                      Opravdu vynulovat všechny záznamy ({entries.length} zápisů)?
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.4 }}>
                      {wrappedDownloaded
                        ? 'Pivní Wrapped už máš stažený. Vlastní značky piv a ceník zůstanou uložené.'
                        : 'Doporučujeme si nejprve kliknutím nahoře stáhnout Pivní Wrapped, ať o roční přehled nepřijdeš!'}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="pd-del-btn confirm"
                        style={{ flex: 1, padding: '10px 12px' }}
                        disabled={resetting}
                        onClick={handleResetForNewYear}
                      >
                        {resetting ? 'Nuluji...' : 'Ano, vynulovat na nový rok'}
                      </button>
                      <button
                        type="button"
                        className="pd-chip"
                        onClick={() => setShowResetConfirm(false)}
                      >
                        Zrušit
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Ceník a Export CSV */}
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
                  <div className="pd-label">Cena za 1 velké pivo 0,5 l (malé 0,3 l = 70 % ceny)</div>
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
