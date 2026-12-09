import { CasesFile } from '../types/dojo';
import { DashboardSnapshot, TickerHistoryFile, TickerId } from '../types/market';

const tickerCache = new Map<TickerId, TickerHistoryFile>();
let casesCache: CasesFile | null = null;

async function fetchJson<T>(url: string, timeoutMs = 12000, noStore = false): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: noStore ? 'no-store' : 'default',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} 加载失败: ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchDashboard(): Promise<DashboardSnapshot> {
  return fetchJson<DashboardSnapshot>('./data/dashboard.json', 12000, true);
}

export async function fetchTickerHistory(
  id: TickerId,
  force = false
): Promise<TickerHistoryFile> {
  if (!force && tickerCache.has(id)) {
    return tickerCache.get(id)!;
  }
  const data = await fetchJson<TickerHistoryFile>(`./data/tickers/${id}.json`, 15000, force);
  tickerCache.set(id, data);
  return data;
}

export async function fetchCases(force = false): Promise<CasesFile> {
  if (!force && casesCache) {
    return casesCache;
  }
  const data = await fetchJson<CasesFile>('./data/cases.json', 15000, force);
  casesCache = data;
  return data;
}
