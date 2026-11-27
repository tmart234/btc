/**
 * Bitcoin AI Analyst - API Module
 * Multi-source data loaders for daily OHLCV, perpetual derivatives, and sentiment
 * Prioritizes direct CORS-enabled endpoints with graceful fallbacks.
 */
(function() {
  'use strict';

  window.BTC = window.BTC || {};
  const { config, utils } = window.BTC;

  // ============================================
  // CORE FETCH UTILITIES
  // ============================================

  async function fetchDirectJson(url, timeoutMs = 6000) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      clearTimeout(timeoutId);
      return null;
    }
  }

  async function fetchJson(targetUrl, timeoutMs = 3000) {
    const urlWithTime = `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;

    for (const generateProxyUrl of config.PROXY_GENERATORS) {
      const proxyUrl = generateProxyUrl(urlWithTime);
      const data = await fetchDirectJson(proxyUrl, timeoutMs);
      if (data) return data;
    }
    return null;
  }

  // ============================================
  // DAILY SPOT OHLCV (2000 DAYS, DIRECT CORS)
  // ============================================

  async function fetchBinanceKlines(baseUrl, totalDays = 2000) {
    try {
      // Batch 1: latest 1000 days
      const latest = await fetchDirectJson(
        `${baseUrl}?symbol=${config.SYMBOL}&interval=1d&limit=1000`,
        7000
      );
      if (!Array.isArray(latest) || latest.length < 100) return null;

      let all = latest;

      // Batch 2: prior 1000 days before earliest open time
      if (totalDays > 1000 && latest.length >= 900) {
        const earliestOpenTime = Number(latest[0][0]);
        if (Number.isFinite(earliestOpenTime) && earliestOpenTime > 0) {
          const older = await fetchDirectJson(
            `${baseUrl}?symbol=${config.SYMBOL}&interval=1d&limit=1000&endTime=${earliestOpenTime - 1}`,
            7000
          );
          if (Array.isArray(older) && older.length > 0) {
            all = older.concat(latest);
          }
        }
      }

      // Normalize into { time (sec), open, high, low, close, volumeto }
      const seenDates = new Set();
      const normalized = [];
      for (const k of all) {
        const openTimeMs = Number(k[0]);
        const open = parseFloat(k[1]);
        const high = parseFloat(k[2]);
        const low = parseFloat(k[3]);
        const close = parseFloat(k[4]);
        const baseVol = parseFloat(k[5]);
        const quoteVol = parseFloat(k[7]);
        if (!Number.isFinite(openTimeMs) || !Number.isFinite(close) || close <= 0) continue;

        const dateStr = new Date(openTimeMs).toISOString().split('T')[0];
        if (seenDates.has(dateStr)) continue;
        seenDates.add(dateStr);

        normalized.push({
          time: Math.floor(openTimeMs / 1000),
          open,
          high,
          low,
          close,
          volumeto: Number.isFinite(quoteVol) && quoteVol > 0 ? quoteVol : baseVol * close,
          baseVolume: Number.isFinite(baseVol) ? baseVol : 0
        });
      }

      normalized.sort((a, b) => a.time - b.time);
      return normalized.length >= 100 ? normalized : null;
    } catch (e) {
      return null;
    }
  }

  async function fetchCoinbaseCandles() {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const chunkSec = 290 * 86400;
      const chunks = [];
      for (let c = 0; c < 4; c++) {
        const end = nowSec - c * chunkSec;
        const start = end - chunkSec;
        const url = `${config.API.COINBASE_CANDLES}?granularity=86400&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`;
        chunks.push(fetchDirectJson(url, 6000));
      }
      const results = await Promise.all(chunks);
      const map = new Map();
      results.forEach((arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((row) => {
          // Coinbase format: [time, low, high, open, close, volume]
          const [t, low, high, open, close, vol] = row;
          if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) return;
          map.set(t, {
            time: t,
            open: Number(open),
            high: Number(high),
            low: Number(low),
            close: Number(close),
            volumeto: Number(vol) * Number(close),
            baseVolume: Number(vol)
          });
        });
      });
      const out = Array.from(map.values()).sort((a, b) => a.time - b.time);
      return out.length >= 100 ? out : null;
    } catch (e) {
      return null;
    }
  }

  async function fetchDailyOhlcv() {
    // 1. Binance Vision global spot (Direct CORS *, deepest liquidity)
    const vision = await fetchBinanceKlines(config.API.BINANCE_VISION_KLINES, 2000);
    if (vision) return { candles: vision, source: 'Binance Spot' };

    // 2. Binance US spot (Direct CORS *)
    const binUs = await fetchBinanceKlines(config.API.BINANCE_US_KLINES, 2000);
    if (binUs) return { candles: binUs, source: 'Binance.US' };

    // 3. Coinbase Exchange (Direct CORS *)
    const cb = await fetchCoinbaseCandles();
    if (cb) return { candles: cb, source: 'Coinbase' };

    // 4. Legacy CryptoCompare fallback
    const ccUrl = `${config.API.CRYPTO_COMPARE}?fsym=BTC&tsym=USD&limit=2000`;
    const ccDirect = await fetchDirectJson(ccUrl, 6000);
    if (ccDirect?.Response === 'Success' && Array.isArray(ccDirect.Data?.Data)) {
      return { candles: ccDirect.Data.Data, source: 'CryptoCompare' };
    }

    return null;
  }

  // ============================================
  // FUNDING RATE DATA (OKX DIRECT CORS + FALLBACK)
  // ============================================

  async function fetchFundingHistory() {
    const history = {};
    const sourcesUsed = [];

    const addSample = (tsMs, rate) => {
      if (!Number.isFinite(tsMs) || !Number.isFinite(rate)) return;
      const dateStr = new Date(tsMs).toISOString().split('T')[0];
      if (!history[dateStr]) history[dateStr] = [];
      history[dateStr].push(rate);
    };

    // 1. Direct CORS Deribit BTC-PERPETUAL 8h Funding History (~390 days in two fast parallel waves)
    try {
      const nowMs = Date.now();
      const chunkMs = 30 * 86400 * 1000;
      const totalChunks = 13; // ~390 days

      const fetchChunk = (idx) => {
        const end = nowMs - idx * chunkMs;
        const start = end - chunkMs;
        const url = `${config.API.DERIBIT_FUNDING_HIST}?instrument_name=BTC-PERPETUAL&start_timestamp=${start}&end_timestamp=${end}`;
        return fetchDirectJson(url, 5000);
      };

      const wave1 = await Promise.all([0, 1, 2, 3, 4, 5, 6].map(fetchChunk));
      const wave2 = await Promise.all([7, 8, 9, 10, 11, 12].slice(0, totalChunks - 7).map(fetchChunk));

      let dbCount = 0;
      wave1.concat(wave2).forEach((json) => {
        const arr = Array.isArray(json?.result) ? json.result : [];
        arr.forEach((row) => {
          const ts = Number(row.timestamp);
          const r8 = Number(row.interest_8h);
          if (Number.isFinite(ts) && Number.isFinite(r8)) {
            addSample(ts, r8);
            dbCount++;
          }
        });
      });

      if (dbCount > 24) sourcesUsed.push('Deribit');
    } catch (e) {
      console.warn('[Funding] Deribit history fetch failed', e);
    }

    // 2. Direct CORS OKX Perpetual Swap recent 90D Funding History (blended for multi-venue accuracy)
    try {
      let afterTs = '';
      let okxCount = 0;
      for (let page = 0; page < 4; page++) {
        const url = `${config.API.OKX_FUNDING_HIST}?instId=BTC-USDT-SWAP&limit=100${afterTs ? `&after=${afterTs}` : ''}`;
        const json = await fetchDirectJson(url, 4500);
        const batch = json?.code === '0' && Array.isArray(json.data) ? json.data : [];
        if (!batch.length) break;

        for (const item of batch) {
          addSample(Number(item.fundingTime), parseFloat(item.fundingRate));
          okxCount++;
        }

        const lastTs = batch[batch.length - 1]?.fundingTime;
        if (!lastTs || lastTs === afterTs) break;
        afterTs = lastTs;
      }
      if (okxCount > 10) sourcesUsed.push('OKX');
    } catch (e) {
      console.warn('[Funding] OKX history fetch failed', e);
    }

    return {
      history,
      source: sourcesUsed.length ? `${sourcesUsed.join(' + ')} Perp` : null
    };
  }

  async function fetchRealTimeFunding() {
    // 1. Direct CORS OKX Live Funding Rate
    try {
      const json = await fetchDirectJson(
        `${config.API.OKX_FUNDING}?instId=BTC-USDT-SWAP`,
        5000
      );
      const item = json?.code === '0' ? json.data?.[0] : null;
      if (item && item.fundingRate !== undefined) {
        const rate = parseFloat(item.fundingRate);
        const nextRate = item.nextFundingRate ? parseFloat(item.nextFundingRate) : null;
        if (Number.isFinite(rate)) {
          return {
            rate,
            nextRate: Number.isFinite(nextRate) ? nextRate : null,
            nextTime: parseInt(item.fundingTime, 10),
            annualized: rate * 3 * 365,
            source: 'OKX'
          };
        }
      }
    } catch (e) {
      // fallback below
    }

    // 2. Fallback: Binance Premium Index via proxy
    try {
      const data = await fetchJson(`${config.API.BINANCE_PREMIUM}?symbol=${config.SYMBOL}`, 2500);
      if (data && data.lastFundingRate) {
        const rate = parseFloat(data.lastFundingRate);
        return {
          rate,
          nextTime: parseInt(data.nextFundingTime, 10),
          annualized: rate * 3 * 365,
          source: 'Binance'
        };
      }
    } catch (e) {
      // ignore
    }

    return null;
  }

  async function fetchPerpSnapshot() {
    // Parallel direct-CORS perpetual market telemetry (OKX OI + Deribit Perp Book)
    const [okxOiJson, deribitJson] = await Promise.all([
      fetchDirectJson(`${config.API.OKX_OI}?instType=SWAP&instId=BTC-USDT-SWAP`, 5000),
      fetchDirectJson(`${config.API.DERIBIT_BOOK}?instrument_name=BTC-PERPETUAL`, 5000)
    ]);

    const okxItem = okxOiJson?.code === '0' ? okxOiJson.data?.[0] : null;
    const dbItem = Array.isArray(deribitJson?.result) ? deribitJson.result[0] : null;

    if (!okxItem && !dbItem) return null;

    const okxOiUsd = okxItem ? parseFloat(okxItem.oiUsd) : null;
    const okxOiBtc = okxItem ? parseFloat(okxItem.oiCcy) : null;
    const deribitOiUsd = dbItem ? Number(dbItem.open_interest) : null;
    const markPrice = dbItem ? Number(dbItem.mark_price) : null;
    const estIndex = dbItem ? Number(dbItem.estimated_delivery_price) : null;
    const basisPct = Number.isFinite(markPrice) && Number.isFinite(estIndex) && estIndex > 0
      ? (markPrice - estIndex) / estIndex
      : null;

    return {
      okxOiUsd: Number.isFinite(okxOiUsd) ? okxOiUsd : null,
      okxOiBtc: Number.isFinite(okxOiBtc) ? okxOiBtc : null,
      deribitOiUsd: Number.isFinite(deribitOiUsd) ? deribitOiUsd : null,
      deribitVol24hUsd: dbItem && Number.isFinite(Number(dbItem.volume_usd)) ? Number(dbItem.volume_usd) : null,
      deribitFunding8h: dbItem && Number.isFinite(Number(dbItem.funding_8h)) ? Number(dbItem.funding_8h) : null,
      markPrice: Number.isFinite(markPrice) ? markPrice : null,
      basisPct
    };
  }

  // ============================================
  // SENTIMENT DATA
  // ============================================

  async function fetchGoogleTrendsHistory() {
    const history = {};
    // Try GitHub-Action-updated path first, then root fallback
    const candidates = [
      './public/btc_google_trends.json',
      './btc_google_trends.json'
    ];

    for (const path of candidates) {
      try {
        const res = await fetch(`${path}?t=${Date.now()}`);
        if (!res.ok) continue;
        const rows = await res.json();
        if (!Array.isArray(rows) || !rows.length) continue;

        rows.forEach((row) => {
          const rawDate = row.date || row.Date || row.ds;
          if (!rawDate) return;
          const dateStr = String(rawDate).slice(0, 10);

          const btcRaw = row.bitcoin ?? row.btc ?? row.search_bitcoin ?? null;
          const buyRaw = row.buy_bitcoin ?? row.buyBitcoin ?? row.search_buy_bitcoin ?? null;
          const crashRaw = row.bitcoin_crash ?? row.bitcoinCrash ?? row.search_bitcoin_crash ?? null;

          const btc = btcRaw != null ? Number(btcRaw) : NaN;
          const buy = buyRaw != null ? Number(buyRaw) : NaN;
          const crash = crashRaw != null ? Number(crashRaw) : NaN;

          history[dateStr] = {
            bitcoin: Number.isFinite(btc) ? btc : null,
            buyBitcoin: Number.isFinite(buy) ? buy : null,
            bitcoinCrash: Number.isFinite(crash) ? crash : null
          };
        });

        if (Object.keys(history).length > 0) return history;
      } catch (e) {
        // try next path
      }
    }

    return history;
  }

  async function fetchFearGreedHistory() {
    const history = {};
    const url = config.API.FEAR_GREED;

    try {
      let json = await fetchDirectJson(url, 6000);
      if (!json) json = await fetchJson(url, 3000);
      if (!json || !Array.isArray(json.data)) return history;

      json.data.forEach((row) => {
        const ts = Number(row.timestamp);
        const val = Number(row.value);
        if (!Number.isFinite(ts) || !Number.isFinite(val)) return;

        const dateStr = new Date(ts * 1000).toISOString().split('T')[0];
        history[dateStr] = {
          fearGreed: val,
          fearGreedClass: row.value_classification || ''
        };
      });
    } catch (e) {
      console.warn('[FNG] fetch failed', e);
    }
    return history;
  }

  // ============================================
  // OPPORTUNISTIC BINANCE FUTURES POSITIONING
  // ============================================

  async function fetchOpenInterestHistory() {
    const history = {};
    try {
      const url = `${config.API.BINANCE_OI_HIST}?symbol=${config.SYMBOL}&period=1d&limit=365`;
      const raw = await fetchJson(url, 2200);
      const arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.data)) ? raw.data : [];

      arr.forEach((d) => {
        const t = Number(d.timestamp ?? d.time);
        const oiRaw = d.sumOpenInterest ?? d.openInterest ?? d.sumOpenInterestValue;
        const oi = Number(oiRaw);
        if (!Number.isFinite(t) || !Number.isFinite(oi)) return;

        const dateStr = new Date(t).toISOString().split('T')[0];
        const oiValRaw = d.sumOpenInterestValue;
        const oiVal = oiValRaw != null ? parseFloat(oiValRaw) : null;

        history[dateStr] = {
          openInterest: oi,
          openInterestUsd: Number.isFinite(oiVal) ? oiVal : null
        };
      });
    } catch (e) {
      // optional enrichment
    }
    return history;
  }

  async function fetchLongShortHistory() {
    try {
      const [global, topPos] = await Promise.all([
        fetchJson(`${config.API.BINANCE_GLOBAL_LS}?symbol=${config.SYMBOL}&period=1d&limit=365`, 2200),
        fetchJson(`${config.API.BINANCE_TOP_POS}?symbol=${config.SYMBOL}&period=1d&limit=365`, 2200)
      ]);

      const raw = {};
      if (Array.isArray(global)) {
        global.forEach((d) => {
          const dateStr = new Date(Number(d.timestamp)).toISOString().split('T')[0];
          if (!raw[dateStr]) raw[dateStr] = { global: [], top: [] };
          raw[dateStr].global.push(Number(d.longShortRatio));
        });
      }
      if (Array.isArray(topPos)) {
        topPos.forEach((d) => {
          const dateStr = new Date(Number(d.timestamp)).toISOString().split('T')[0];
          if (!raw[dateStr]) raw[dateStr] = { global: [], top: [] };
          raw[dateStr].top.push(Number(d.longShortRatio));
        });
      }

      const history = {};
      Object.entries(raw).forEach(([date, val]) => {
        const g = val.global;
        const t = val.top;
        history[date] = {
          global: g.length ? g.reduce((a, b) => a + b, 0) / g.length : null,
          top: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null
        };
      });
      return history;
    } catch (e) {
      return {};
    }
  }

  async function fetchBinanceGlobal() {
    try {
      const data = await fetchJson(`${config.API.BINANCE_GLOBAL_LS}?symbol=${config.SYMBOL}&period=5m&limit=1`, 2200);
      if (!Array.isArray(data) || data.length === 0) return null;
      const last = data[data.length - 1];
      return {
        longPct: Number(last.longAccount),
        shortPct: Number(last.shortAccount),
        ratio: Number(last.longShortRatio)
      };
    } catch (e) {
      return null;
    }
  }

  async function fetchBinanceTop() {
    try {
      const [acc, pos] = await Promise.all([
        fetchJson(`${config.API.BINANCE_TOP_ACC}?symbol=${config.SYMBOL}&period=5m&limit=1`, 2200),
        fetchJson(`${config.API.BINANCE_TOP_POS}?symbol=${config.SYMBOL}&period=5m&limit=1`, 2200)
      ]);
      if (!Array.isArray(acc) || !Array.isArray(pos) || !acc.length || !pos.length) return null;
      const lastAcc = acc[acc.length - 1];
      const lastPos = pos[pos.length - 1];

      return {
        accounts: {
          longPct: Number(lastAcc?.longAccount ?? lastAcc?.longQty ?? 0),
          shortPct: Number(lastAcc?.shortAccount ?? lastAcc?.shortQty ?? 0),
          ratio: Number(lastAcc?.longShortRatio || 0)
        },
        positions: {
          longPct: Number(lastPos?.longAccount ?? lastPos?.longQty ?? 0),
          shortPct: Number(lastPos?.shortAccount ?? lastPos?.shortQty ?? 0),
          ratio: Number(lastPos?.longShortRatio || 0)
        }
      };
    } catch (e) {
      return null;
    }
  }

  async function fetchBybit() {
    try {
      const json = await fetchJson(`${config.API.BYBIT_RATIO}?category=linear&symbol=${config.SYMBOL}&period=5min&limit=1`, 2000);
      const item = json?.result?.list?.[0];
      if (!item) return null;
      const buy = Number(item.buyRatio);
      const sell = Number(item.sellRatio);
      return { longPct: buy, shortPct: sell, ratio: sell > 0 ? buy / sell : 0 };
    } catch (e) {
      return null;
    }
  }

  // ============================================
  // MAIN MARKET DATA ASSEMBLY
  // ============================================

  async function fetchWeeklyOhlcv(dailyFallback) {
    const normalizeKlines = (arr) => {
      if (!Array.isArray(arr) || arr.length < 52) return null;
      const seen = new Set();
      const out = [];
      for (const k of arr) {
        const openTimeMs = Number(k[0]);
        const open = parseFloat(k[1]);
        const high = parseFloat(k[2]);
        const low = parseFloat(k[3]);
        const close = parseFloat(k[4]);
        const baseVol = parseFloat(k[5]);
        const quoteVol = parseFloat(k[7]);
        if (!Number.isFinite(openTimeMs) || !Number.isFinite(close) || close <= 0) continue;
        const dateStr = new Date(openTimeMs).toISOString().split('T')[0];
        if (seen.has(dateStr)) continue;
        seen.add(dateStr);
        out.push({
          time: Math.floor(openTimeMs / 1000),
          open,
          high,
          low,
          close,
          volumeto: Number.isFinite(quoteVol) && quoteVol > 0 ? quoteVol : baseVol * close,
          baseVolume: Number.isFinite(baseVol) ? baseVol : 0
        });
      }
      out.sort((a, b) => a.time - b.time);
      return out.length >= 52 ? out : null;
    };

    // 1. Binance Vision Weekly (~485+ bars from Aug 2017 -> present, single CORS call)
    const vision = normalizeKlines(
      await fetchDirectJson(`${config.API.BINANCE_VISION_KLINES}?symbol=${config.SYMBOL}&interval=1w&limit=1000`, 7000)
    );
    if (vision) return vision;

    // 2. Binance US Weekly fallback
    const binUs = normalizeKlines(
      await fetchDirectJson(`${config.API.BINANCE_US_KLINES}?symbol=${config.SYMBOL}&interval=1w&limit=1000`, 7000)
    );
    if (binUs) return binUs;

    // 3. Fallback: aggregate daily candles into ISO-week Mon-Sun bars
    if (!Array.isArray(dailyFallback) || !dailyFallback.length) return null;
    const buckets = new Map();
    dailyFallback.forEach((d) => {
      const dt = new Date(d.time * 1000);
      const day = (dt.getUTCDay() + 6) % 7; // Mon=0..Sun=6
      const monMs = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() - day);
      const key = Math.floor(monMs / 1000);
      if (!buckets.has(key)) {
        buckets.set(key, {
          time: key,
          open: d.open,
          high: d.high,
          low: d.low,
          close: d.close,
          volumeto: d.volumeto,
          baseVolume: d.baseVolume || 0
        });
      } else {
        const b = buckets.get(key);
        b.high = Math.max(b.high, d.high);
        b.low = Math.min(b.low, d.low);
        b.close = d.close;
        b.volumeto += d.volumeto;
        b.baseVolume += (d.baseVolume || 0);
      }
    });
    return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
  }

  async function fetchMarketData() {
    try {
      // Fetch daily OHLCV, 9-year weekly OHLCV, and supplementary datasets in parallel
      const [
        ohlcvResult,
        weeklyRaw,
        fundingRes,
        fngHistory,
        gtHistory
      ] = await Promise.all([
        fetchDailyOhlcv(),
        fetchWeeklyOhlcv(null),
        fetchFundingHistory(),
        fetchFearGreedHistory(),
        fetchGoogleTrendsHistory()
      ]);

      if (!ohlcvResult || !ohlcvResult.candles?.length) {
        console.error('[fetchMarketData] All OHLCV providers failed');
        return null;
      }

      const priceData = ohlcvResult.candles;
      const weeklyCandles = weeklyRaw || await fetchWeeklyOhlcv(priceData);

      const lsHistory = {};
      const oiHistory = {};

      const fundingHistory = fundingRes.history || {};
      const cleanData = [];
      const compositeRaw = [];
      const fngVals = [];

      let lastGt = { bitcoin: null, buy: null, crash: null };

      priceData.forEach((d, i) => {
        if (Number.isFinite(d.close) && Number.isFinite(d.volumeto) && d.close > 0) {
          const dateStr = new Date(d.time * 1000).toISOString().split('T')[0];

          // Daily average funding rate
          let dailyFund = null;
          if (fundingHistory[dateStr]?.length) {
            const rates = fundingHistory[dateStr];
            dailyFund = rates.reduce((a, b) => a + b, 0) / rates.length;
          }

          // Long/short ratios
          const ls = lsHistory[dateStr] || {};
          const globalLsRatio = ls.global ?? null;
          const topLsRatio = ls.top ?? null;

          // Open interest
          const oi = oiHistory[dateStr] || {};
          const openInterest = Number.isFinite(oi.openInterest) ? oi.openInterest : null;
          const openInterestUsd = Number.isFinite(oi.openInterestUsd) ? oi.openInterestUsd : null;

          // Fear & Greed
          const fng = fngHistory[dateStr] || {};
          const fearGreed = Number.isFinite(fng.fearGreed) ? fng.fearGreed : null;
          const fearGreedClass = fng.fearGreedClass || null;

          // Google Trends (weekly series forward-filled onto daily index)
          const gtExact = gtHistory[dateStr];
          if (gtExact) {
            if (Number.isFinite(gtExact.bitcoin)) lastGt.bitcoin = gtExact.bitcoin;
            if (Number.isFinite(gtExact.buyBitcoin)) lastGt.buy = gtExact.buyBitcoin;
            if (Number.isFinite(gtExact.bitcoinCrash)) lastGt.crash = gtExact.bitcoinCrash;
          }

          const gtBitcoin = lastGt.bitcoin;
          const gtBuy = lastGt.buy;
          const gtCrash = lastGt.crash;

          let compositeVal = null;
          if (gtBuy != null || gtCrash != null) {
            const b = gtBitcoin ?? 0;
            const buy = gtBuy ?? 0;
            const crash = gtCrash ?? 0;
            compositeVal = 0.5 * buy - 0.3 * crash + 0.2 * b;
          } else if (gtBitcoin != null) {
            compositeVal = gtBitcoin;
          }

          compositeRaw.push(compositeVal);
          fngVals.push(fearGreed);

          cleanData.push({
            date: dateStr,
            index: i,
            open: d.open,
            high: d.high,
            low: d.low,
            close: d.close,
            volume: d.volumeto,
            baseVolume: d.baseVolume || 0,
            fundingRate: dailyFund,
            globalLsRatio,
            topLsRatio,
            openInterest,
            openInterestUsd,
            oiChange: null,
            oiChangePct: null,
            fearGreed,
            fearGreedClass,
            gtBitcoin,
            gtBuy,
            gtCrash,
            gtCompositeZ: null,
            fearGreedZ: null,
            fgGtDivergence: null
          });
        }
      });

      // Rolling 180-day sentiment Z-scores
      if (cleanData.length) {
        const compositeZ = utils.calculateRollingZScore(compositeRaw, 180);
        const fngZ = utils.calculateRollingZScore(fngVals, 180);

        cleanData.forEach((row, i) => {
          row.gtCompositeZ = compositeZ[i];
          row.fearGreedZ = fngZ[i];
          row.fgGtDivergence = fngZ[i] != null && compositeZ[i] != null
            ? fngZ[i] - compositeZ[i]
            : null;
        });
      }

      // Forward-fill daily derivatives series & compute ΔOI
      for (let i = 1; i < cleanData.length; i++) {
        const cur = cleanData[i];
        const prev = cleanData[i - 1];

        if (cur.fundingRate == null) cur.fundingRate = prev.fundingRate;
        if (cur.globalLsRatio == null) cur.globalLsRatio = prev.globalLsRatio;
        if (cur.topLsRatio == null) cur.topLsRatio = prev.topLsRatio;

        if (
          Number.isFinite(cur.openInterest) &&
          Number.isFinite(prev.openInterest) &&
          prev.openInterest !== 0
        ) {
          const diff = cur.openInterest - prev.openInterest;
          cur.oiChange = diff;
          cur.oiChangePct = diff / prev.openInterest;
        }
      }

      if (cleanData.length > 0 && Number.isFinite(cleanData[0].openInterest)) {
        cleanData[0].oiChange = 0;
        cleanData[0].oiChangePct = 0;
      }

      // Assemble 9+ Year Weekly Series with weekly-averaged Fear & Greed, Funding, and Google Trends
      const weeklyData = [];
      if (Array.isArray(weeklyCandles) && weeklyCandles.length) {
        const wCompRaw = [];
        const wFngVals = [];
        let wLastGt = { bitcoin: null, buy: null, crash: null };

        weeklyCandles.forEach((w, idx) => {
          const startMs = w.time * 1000;
          const dateStr = new Date(startMs).toISOString().split('T')[0];

          const fngSum = [];
          let lastFngClass = null;
          const fundSum = [];

          for (let offset = 0; offset < 7; offset++) {
            const dStr = new Date(startMs + offset * 86400000).toISOString().split('T')[0];
            if (fngHistory[dStr] && Number.isFinite(fngHistory[dStr].fearGreed)) {
              fngSum.push(fngHistory[dStr].fearGreed);
              lastFngClass = fngHistory[dStr].fearGreedClass || lastFngClass;
            }
            if (fundingHistory[dStr]?.length) {
              fundingHistory[dStr].forEach(r => fundSum.push(r));
            }
            if (gtHistory[dStr]) {
              const g = gtHistory[dStr];
              if (Number.isFinite(g.bitcoin)) wLastGt.bitcoin = g.bitcoin;
              if (Number.isFinite(g.buyBitcoin)) wLastGt.buy = g.buyBitcoin;
              if (Number.isFinite(g.bitcoinCrash)) wLastGt.crash = g.bitcoinCrash;
            }
          }

          const fearGreed = fngSum.length ? fngSum.reduce((a, b) => a + b, 0) / fngSum.length : null;
          const fundingRate = fundSum.length ? fundSum.reduce((a, b) => a + b, 0) / fundSum.length : null;

          let compVal = null;
          if (wLastGt.buy != null || wLastGt.crash != null) {
            compVal = 0.5 * (wLastGt.buy ?? 0) - 0.3 * (wLastGt.crash ?? 0) + 0.2 * (wLastGt.bitcoin ?? 0);
          } else if (wLastGt.bitcoin != null) {
            compVal = wLastGt.bitcoin;
          }

          wCompRaw.push(compVal);
          wFngVals.push(fearGreed);

          weeklyData.push({
            date: dateStr,
            index: idx,
            open: w.open,
            high: w.high,
            low: w.low,
            close: w.close,
            volume: w.volumeto,
            baseVolume: w.baseVolume || 0,
            fundingRate,
            globalLsRatio: null,
            topLsRatio: null,
            openInterest: null,
            openInterestUsd: null,
            oiChange: null,
            oiChangePct: null,
            fearGreed: fearGreed !== null ? Math.round(fearGreed) : null,
            fearGreedClass: lastFngClass,
            gtBitcoin: wLastGt.bitcoin,
            gtBuy: wLastGt.buy,
            gtCrash: wLastGt.crash,
            gtCompositeZ: null,
            fearGreedZ: null,
            fgGtDivergence: null
          });
        });

        // 52-week (~1Y) rolling Z-scores for weekly macro sentiment
        const wCompZ = utils.calculateRollingZScore(wCompRaw, 52);
        const wFngZ = utils.calculateRollingZScore(wFngVals, 52);
        weeklyData.forEach((row, i) => {
          row.gtCompositeZ = wCompZ[i];
          row.fearGreedZ = wFngZ[i];
          row.fgGtDivergence = wFngZ[i] != null && wCompZ[i] != null ? wFngZ[i] - wCompZ[i] : null;
          if (i > 0 && row.fundingRate == null) row.fundingRate = weeklyData[i - 1].fundingRate;
        });
      }

      const sources = {
        spot: ohlcvResult.source,
        funding: fundingRes.source || 'Unavailable',
        sentiment: Object.keys(fngHistory).length ? 'Alternative.me' : 'Unavailable',
        trends: Object.keys(gtHistory).length ? 'Google Trends' : null,
        positioning: Object.keys(lsHistory).length ? 'Binance Futures' : null
      };

      return { data: cleanData, weeklyData, sources };
    } catch (err) {
      console.error('[fetchMarketData] unexpected error', err);
      return null;
    }
  }

  // Export to namespace
  window.BTC.api = {
    fetchDirectJson,
    fetchJson,
    fetchFundingHistory,
    fetchRealTimeFunding,
    fetchPerpSnapshot,
    fetchGoogleTrendsHistory,
    fetchFearGreedHistory,
    fetchOpenInterestHistory,
    fetchLongShortHistory,
    fetchBinanceGlobal,
    fetchBinanceTop,
    fetchBybit,
    fetchMarketData
  };

})();
