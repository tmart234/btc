/**
 * Bitcoin AI Analyst - Technical Analysis & Quantitative Engine
 * Classical charting (structure, trendlines, formations, S/R, Fib, VPVR, oscillators)
 * paired with modern quantitative/AI methods (robust log-regression, regime classification,
 * multi-factor attribution, sentiment Z-scores, and systematic backtesting).
 */
(function() {
  'use strict';

  window.BTC = window.BTC || {};
  const { config, utils } = window.BTC;

  // ============================================
  // CLASSICAL TECHNICAL INDICATORS
  // ============================================

  const calculateRSI = (prices, period = 14) => {
    if (prices.length <= period) return new Array(prices.length).fill(50);
    let gains = 0, losses = 0;
    const rsi = new Array(prices.length).fill(50);

    for (let i = 1; i <= period; i++) {
      const diff = prices[i] - prices[i - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;

    if (avgLoss === 0) rsi[period] = 100;
    else rsi[period] = 100 - (100 / (1 + avgGain / avgLoss));

    for (let i = period + 1; i < prices.length; i++) {
      const diff = prices[i] - prices[i - 1];
      const currentGain = diff > 0 ? diff : 0;
      const currentLoss = diff < 0 ? -diff : 0;
      avgGain = ((avgGain * (period - 1)) + currentGain) / period;
      avgLoss = ((avgLoss * (period - 1)) + currentLoss) / period;
      if (avgLoss === 0) rsi[i] = 100;
      else {
        const rs = avgGain / avgLoss;
        rsi[i] = 100 - (100 / (1 + rs));
      }
    }
    return rsi;
  };

  const calculateATRSeries = (data, period = 14) => {
    const n = data.length;
    const atrs = new Array(n).fill(0);
    let trSum = 0;

    for (let i = 1; i <= period && i < n; i++) {
      const high = data[i].high;
      const low = data[i].low;
      const prevClose = data[i - 1].close;
      trSum += Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    }

    let atr = trSum / period;
    if (period < n) atrs[period] = atr;

    for (let i = period + 1; i < n; i++) {
      const high = data[i].high;
      const low = data[i].low;
      const prevClose = data[i - 1].close;
      const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
      atrs[i] = ((atrs[i - 1] * (period - 1)) + tr) / period;
    }
    return atrs;
  };

  const calculateEMA = (data, period) => {
    if (data.length === 0) return [];
    const k = 2 / (period + 1);
    const res = new Array(data.length).fill(null);
    if (data.length < period) return res;
    let sum = 0;

    for (let i = 0; i < period; i++) sum += data[i];
    res[period - 1] = sum / period;

    for (let i = period; i < data.length; i++) {
      res[i] = data[i] * k + res[i - 1] * (1 - k);
    }
    return res;
  };

  const calculateSMA = (data, period) => {
    if (data.length < period) return new Array(data.length).fill(null);
    const res = new Array(data.length).fill(null);
    let sum = 0;

    for (let i = 0; i < data.length; i++) {
      sum += data[i];
      if (i >= period) sum -= data[i - period];
      if (i >= period - 1) res[i] = sum / period;
    }
    return res;
  };

  const calculateMACD = (prices, fast = 12, slow = 26, signal = 9) => {
    const fastEMA = calculateEMA(prices, fast);
    const slowEMA = calculateEMA(prices, slow);
    const macdLine = prices.map((_, i) =>
      (fastEMA[i] !== null && slowEMA[i] !== null) ? fastEMA[i] - slowEMA[i] : 0
    );

    const validMacdStart = slow - 1;
    const validMacdValues = macdLine.slice(validMacdStart);
    const validSignalValues = calculateEMA(validMacdValues, signal);
    const signalLine = new Array(prices.length).fill(0);

    for (let i = 0; i < validSignalValues.length; i++) {
      signalLine[i + validMacdStart] = validSignalValues[i] || 0;
    }

    return macdLine.map((m, i) => ({
      macd: m,
      signal: signalLine[i],
      histogram: m - signalLine[i]
    }));
  };

  const calculateADX = (data, period = 14) => {
    if (data.length < period * 2) {
      return { adx: 0, diPlus: 0, diMinus: 0, adxSeries: new Array(data.length).fill(0), slope: 0 };
    }

    const tr = [], dmPlus = [], dmMinus = [];

    for (let i = 1; i < data.length; i++) {
      const high = data[i].high;
      const low = data[i].low;
      const prevClose = data[i - 1].close;
      tr.push(Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)));

      const upMove = data[i].high - data[i - 1].high;
      const downMove = data[i - 1].low - data[i].low;
      dmPlus.push((upMove > downMove && upMove > 0) ? upMove : 0);
      dmMinus.push((downMove > upMove && downMove > 0) ? downMove : 0);
    }

    const smooth = (arr, per) => {
      const res = [];
      let sum = 0;
      for (let i = 0; i < per; i++) sum += arr[i];
      res.push(sum);
      for (let i = per; i < arr.length; i++) {
        res.push(res[res.length - 1] - (res[res.length - 1] / per) + arr[i]);
      }
      return res;
    };

    const str = smooth(tr, period);
    const spdm = smooth(dmPlus, period);
    const smdm = smooth(dmMinus, period);
    const dx = [];

    for (let i = 0; i < str.length; i++) {
      const sum = spdm[i] + smdm[i];
      dx.push(sum === 0 ? 0 : 100 * Math.abs((spdm[i] - smdm[i]) / sum));
    }

    const adx = [];
    let adxSum = 0;
    for (let i = 0; i < period; i++) adxSum += dx[i];
    adx.push(adxSum / period);

    for (let i = period; i < dx.length; i++) {
      adx.push((adx[adx.length - 1] * (period - 1) + dx[i]) / period);
    }

    const offset = data.length - adx.length;
    const adxSeries = new Array(offset).fill(null).concat(adx);
    const slope = adx.length > 5 ? adx[adx.length - 1] - adx[adx.length - 5] : 0;
    const last = str.length - 1;
    const denom = str[last] || 1e-9;

    return {
      adx: adx[adx.length - 1],
      diPlus: 100 * (spdm[last] / denom),
      diMinus: 100 * (smdm[last] / denom),
      adxSeries,
      slope
    };
  };

  // ============================================
  // VOLUME PROFILE (VPVR + POC + VALUE AREA)
  // ============================================

  const calculateVolumeProfile = (data, buckets = 28) => {
    if (!data || data.length === 0) return [];
    const minPrice = Math.min(...data.map(d => d.low));
    const maxPrice = Math.max(...data.map(d => d.high));
    const step = (maxPrice - minPrice) / buckets || 1;

    const profile = Array.from({ length: buckets }, (_, i) => ({
      priceStart: minPrice + i * step,
      priceEnd: minPrice + (i + 1) * step,
      volume: 0,
      mid: minPrice + (i + 0.5) * step
    }));

    data.forEach(d => {
      const price = (d.close + d.high + d.low) / 3;
      const bucketIndex = Math.min(Math.max(Math.floor((price - minPrice) / step), 0), buckets - 1);
      profile[bucketIndex].volume += d.volume;
    });

    return profile;
  };

  const analyzeVolumeProfile = (profile) => {
    if (!Array.isArray(profile) || !profile.length) return null;
    let pocIdx = 0;
    let totalVol = 0;
    profile.forEach((b, idx) => {
      totalVol += b.volume;
      if (b.volume > profile[pocIdx].volume) pocIdx = idx;
    });

    // 70% Value Area expanding around POC
    const targetVol = totalVol * 0.70;
    let accVol = profile[pocIdx].volume;
    let lowIdx = pocIdx;
    let highIdx = pocIdx;

    while (accVol < targetVol && (lowIdx > 0 || highIdx < profile.length - 1)) {
      const belowVol = lowIdx > 0 ? profile[lowIdx - 1].volume : -1;
      const aboveVol = highIdx < profile.length - 1 ? profile[highIdx + 1].volume : -1;
      if (aboveVol >= belowVol && highIdx < profile.length - 1) {
        highIdx++;
        accVol += profile[highIdx].volume;
      } else if (lowIdx > 0) {
        lowIdx--;
        accVol += profile[lowIdx].volume;
      } else {
        break;
      }
    }

    return {
      poc: utils.smartRound(profile[pocIdx].mid),
      vah: utils.smartRound(profile[highIdx].priceEnd),
      val: utils.smartRound(profile[lowIdx].priceStart),
      maxVolume: profile[pocIdx].volume
    };
  };

  const getVolumeStrength = (price, profile) => {
    if (!profile || !profile.length) return 1;
    const bucket = profile.find(p => price >= p.priceStart && price <= p.priceEnd);
    if (!bucket) return 0.5;
    const maxVol = Math.max(...profile.map(p => p.volume));
    return maxVol > 0 ? bucket.volume / maxVol : 1;
  };

  const findLiquidityLevel = (vp, price, type) => {
    if (!Array.isArray(vp) || vp.length === 0) return null;
    const sortedVp = [...vp].sort((a, b) => b.volume - a.volume);
    const threshold = sortedVp[Math.floor(sortedVp.length * 0.3)]?.volume || 0;

    if (type === 'below') {
      const supports = sortedVp
        .filter(n => n.volume >= threshold && n.priceEnd < price)
        .sort((a, b) => b.priceEnd - a.priceEnd);
      return supports.length ? supports[0].mid : null;
    } else {
      const res = sortedVp
        .filter(n => n.volume >= threshold && n.priceStart > price)
        .sort((a, b) => a.priceStart - b.priceStart);
      return res.length ? res[0].mid : null;
    }
  };

  // ============================================
  // CLASSICAL PATTERNS, DOW STRUCTURE & TRENDLINES
  // ============================================

  const findPatterns = (data, windowSize) => {
    const len = data.length;
    const highs = [], lows = [];

    for (let i = windowSize; i < len - windowSize; i++) {
      const current = data[i];
      let isHigh = true, isLow = true;

      for (let j = 1; j <= windowSize; j++) {
        if (!data[i - j] || !data[i + j]) continue;
        if (data[i - j].high > current.high || data[i + j].high > current.high) isHigh = false;
        if (data[i - j].low < current.low || data[i + j].low < current.low) isLow = false;
      }

      if (isHigh) highs.push({ ...current, type: 'resistance', localIndex: i });
      if (isLow) lows.push({ ...current, type: 'support', localIndex: i });
    }

    const clusterPivots = (pivots, tolerance, type) => {
      if (pivots.length === 0) return [];
      const sorted = [...pivots].sort((a, b) =>
        type === 'high' ? a.high - b.high : a.low - b.low
      );

      const clusters = [];
      let curr = [sorted[0]];

      for (let i = 1; i < sorted.length; i++) {
        const val = type === 'high' ? sorted[i].high : sorted[i].low;
        const prevVal = type === 'high' ? curr[curr.length - 1].high : curr[curr.length - 1].low;
        if ((val - prevVal) / prevVal < tolerance) {
          curr.push(sorted[i]);
        } else {
          clusters.push(curr);
          curr = [sorted[i]];
        }
      }
      clusters.push(curr);

      return clusters.map(c => {
        const avgPrice = utils.smartRound(
          c.reduce((s, x) => s + (type === 'high' ? x.high : x.low), 0) / c.length
        );
        let score = 0;
        c.forEach(p => { score += (len - p.localIndex) < (len * 0.15) ? 3 : 1; });
        return {
          price: avgPrice,
          touches: c.length,
          strength: score + c.length,
          type,
          minIndex: Math.min(...c.map(p => p.localIndex))
        };
      }).sort((a, b) => b.strength - a.strength);
    };

    const rawMajorHighs = highs.filter((h, idx) => {
      const prev = highs[idx - 1];
      const next = highs[idx + 1];
      if (!prev || !next) return false;
      return h.high >= prev.high && h.high >= next.high;
    });

    const rawMajorLows = lows.filter((l, idx) => {
      const prev = lows[idx - 1];
      const next = lows[idx + 1];
      if (!prev || !next) return false;
      return l.low <= prev.low && l.low <= next.low;
    });

    // If major filter is too sparse on short windows, fall back to spaced swings
    const selectedHighs = rawMajorHighs.length >= 2 ? rawMajorHighs : highs.slice(-6);
    const selectedLows = rawMajorLows.length >= 2 ? rawMajorLows : lows.slice(-6);

    // Annotate Dow Theory market structure labels (HH / LH / HL / LL)
    const majorHighs = selectedHighs.map((h, idx) => ({
      ...h,
      dowTag: idx === 0 ? null : (h.high >= selectedHighs[idx - 1].high ? 'HH' : 'LH')
    }));

    const majorLows = selectedLows.map((l, idx) => ({
      ...l,
      dowTag: idx === 0 ? null : (l.low >= selectedLows[idx - 1].low ? 'HL' : 'LL')
    }));

    // Robust multi-pivot trendlines
    const atrSeries = calculateATRSeries(data, 14);
    const lastAtr = atrSeries[atrSeries.length - 1] || (data[len - 1]?.close * 0.01) || 0;
    const baseTolerance = Math.max(lastAtr, (data[len - 1]?.close || 0) * 0.005);
    const breakTolerance = baseTolerance * 1.5;
    const maxSlopePerBar = baseTolerance * 3;

    const weightedRegression = (pts, priceKey) => {
      let sumW = 0, sumWX = 0, sumWY = 0, sumWXX = 0, sumWXY = 0;
      pts.forEach(p => {
        const w = 1 + (p.localIndex / len);
        const x = p.localIndex;
        const y = p[priceKey];
        sumW += w;
        sumWX += w * x;
        sumWY += w * y;
        sumWXX += w * x * x;
        sumWXY += w * x * y;
      });
      const denom = (sumW * sumWXX) - (sumWX * sumWX);
      if (!Number.isFinite(denom) || Math.abs(denom) < 1e-9) return null;
      const slope = (sumW * sumWXY - sumWX * sumWY) / denom;
      const intercept = (sumWY - slope * sumWX) / sumW;
      return { slope, intercept };
    };

    const buildRobustLine = (pivots, priceKey) => {
      if (pivots.length < 3) return null;
      const sample = pivots.slice(-6);
      let fit = weightedRegression(sample, priceKey);
      if (!fit) return null;

      const residuals = sample.map(p => {
        const pred = fit.slope * p.localIndex + fit.intercept;
        return (p[priceKey] || 0) - pred;
      });
      const rms = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / residuals.length);
      const maxDist = Math.max(baseTolerance, rms * 1.5);
      const filtered = sample.filter((_, idx) => Math.abs(residuals[idx]) <= maxDist);
      if (filtered.length < 3) return null;

      fit = weightedRegression(filtered, priceKey);
      if (!fit) return null;

      let slope = fit.slope;
      if (Math.abs(slope) > maxSlopePerBar) slope = Math.sign(slope) * maxSlopePerBar;

      const anchor = filtered[0];
      const anchorBase = fit.intercept + slope * anchor.localIndex;
      const last = filtered[filtered.length - 1];

      return {
        p1: { ...anchor, base: anchorBase },
        p2: last,
        slope,
        intercept: fit.intercept,
        touches: filtered.length
      };
    };

    const validateLine = (line, priceKey, type) => {
      if (!line || line.touches < 3) return null;
      const lastIdx = len - 1;
      const lastClose = data[lastIdx]?.close;
      if (!Number.isFinite(lastClose)) return null;

      const anchorVal = line.p1.base ?? line.p1[priceKey];
      const projected = anchorVal + line.slope * (lastIdx - line.p1.localIndex);

      if (type === 'res' && lastClose > projected + breakTolerance) return null;
      if (type === 'sup' && lastClose < projected - breakTolerance) return null;
      return line;
    };

    const slopeTolerance = 5000;
    let resLine = validateLine(buildRobustLine(majorHighs, 'high'), 'high', 'res');
    let supLine = validateLine(buildRobustLine(majorLows, 'low'), 'low', 'sup');

    // Fallback to 2-point classical trendlines
    if (!resLine && majorHighs.length >= 2) {
      const p2 = majorHighs[majorHighs.length - 1];
      const p1 = majorHighs[majorHighs.length - 2];
      if (p2.localIndex !== p1.localIndex) {
        const slope = (p2.high - p1.high) / (p2.localIndex - p1.localIndex);
        if (Math.abs(slope) < slopeTolerance) {
          resLine = { p1: { ...p1, base: p1.high }, p2, slope, touches: 2 };
        }
      }
    }

    if (!supLine && majorLows.length >= 2) {
      const p2 = majorLows[majorLows.length - 1];
      const p1 = majorLows[majorLows.length - 2];
      if (p2.localIndex !== p1.localIndex) {
        const slope = (p2.low - p1.low) / (p2.localIndex - p1.localIndex);
        if (Math.abs(slope) < slopeTolerance) {
          supLine = { p1: { ...p1, base: p1.low }, p2, slope, touches: 2 };
        }
      }
    }

    return {
      majorHighs,
      majorLows,
      signals: [],
      resLevels: clusterPivots(highs, 0.03, 'high'),
      supLevels: clusterPivots(lows, 0.03, 'low'),
      resLine,
      supLine
    };
  };

  const classifyMarketStructure = (majorHighs, majorLows, sma50, sma200) => {
    const lastHigh = [...majorHighs].reverse().find(h => h.dowTag);
    const lastLow = [...majorLows].reverse().find(l => l.dowTag);
    const hTag = lastHigh?.dowTag || null;
    const lTag = lastLow?.dowTag || null;

    let label = 'Consolidation';
    let bias = 'neutral';

    if (hTag === 'HH' && lTag === 'HL') {
      label = 'Bullish (HH / HL)';
      bias = 'bullish';
    } else if (hTag === 'LH' && lTag === 'LL') {
      label = 'Bearish (LH / LL)';
      bias = 'bearish';
    } else if (hTag === 'HH' && lTag === 'LL') {
      label = 'Broadening / Volatile';
      bias = 'neutral';
    } else if (hTag === 'LH' && lTag === 'HL') {
      label = 'Coiling (LH / HL)';
      bias = 'neutral';
    } else if (hTag === 'HH' || lTag === 'HL') {
      label = `Developing Bull (${hTag || lTag})`;
      bias = 'bullish';
    } else if (hTag === 'LH' || lTag === 'LL') {
      label = `Developing Bear (${hTag || lTag})`;
      bias = 'bearish';
    }

    let maCross = 'Neutral';
    if (Number.isFinite(sma50) && Number.isFinite(sma200)) {
      maCross = sma50 >= sma200 ? 'Golden Cross (50 > 200)' : 'Death Cross (50 < 200)';
    }

    return { label, bias, hTag, lTag, maCross };
  };

  const classifyFormation = (resLine, supLine, spanBars, currentPrice) => {
    const bars = Math.max(spanBars || 90, 20);
    const refPrice = currentPrice || 50000;
    // A trendline moving less than 4% over the active window is considered horizontal
    const flatPct = 0.04;
    const rTouches = resLine?.touches || 0;
    const sTouches = supLine?.touches || 0;

    const norm = (line) => line ? (line.slope * bars) / refPrice : 0;
    const rMove = norm(resLine);
    const sMove = norm(supLine);

    if (!resLine && !supLine) {
      return { name: 'Horizontal Range', resTouches: 0, supTouches: 0 };
    }
    if (resLine && !supLine) {
      return {
        name: rMove < -flatPct ? 'Descending Resistance' : rMove > flatPct ? 'Rising Resistance' : 'Horizontal Ceiling',
        resTouches: rTouches,
        supTouches: 0
      };
    }
    if (!resLine && supLine) {
      return {
        name: sMove > flatPct ? 'Rising Support' : sMove < -flatPct ? 'Falling Support' : 'Horizontal Base',
        resTouches: 0,
        supTouches: sTouches
      };
    }

    const rFlat = Math.abs(rMove) <= flatPct;
    const sFlat = Math.abs(sMove) <= flatPct;

    let name = 'Price Channel';
    if (rFlat && sMove > flatPct) name = 'Ascending Triangle';
    else if (sFlat && rMove < -flatPct) name = 'Descending Triangle';
    else if (rMove < -flatPct && sMove > flatPct) name = 'Symmetrical Triangle';
    else if (rMove > flatPct && sMove > flatPct) {
      name = sMove > rMove * 1.25 ? 'Rising Wedge' : 'Ascending Channel';
    } else if (rMove < -flatPct && sMove < -flatPct) {
      name = rMove < sMove * 1.25 ? 'Falling Wedge' : 'Descending Channel';
    } else if (rMove > flatPct && sMove < -flatPct) {
      name = 'Broadening Formation';
    } else {
      name = 'Horizontal Range';
    }

    return { name, resTouches: rTouches, supTouches: sTouches };
  };

  // ============================================
  // FIBONACCI RETRACEMENT ANALYSIS
  // ============================================

  const findFibSwing = (data, patterns, trend) => {
    const len = data.length;
    if (!len) return { dir: 'none' };

    const slope = trend && typeof trend.slope === 'number' ? trend.slope : 0;
    const dir = slope > 0.0001 ? 'up' : slope < -0.0001 ? 'down' : 'sideways';

    const highs = (patterns && patterns.majorHighs) || [];
    const lows = (patterns && patterns.majorLows) || [];

    if (dir === 'up' && highs.length && lows.length) {
      const lastHigh = highs[highs.length - 1];
      let anchorLow = null;
      for (let i = lows.length - 1; i >= 0; i--) {
        if (lows[i].localIndex < lastHigh.localIndex) {
          anchorLow = lows[i];
          break;
        }
      }
      if (anchorLow && lastHigh.high > anchorLow.low) {
        return {
          dir: 'up',
          swingHigh: lastHigh.high,
          swingLow: anchorLow.low,
          startIndex: anchorLow.localIndex,
          endIndex: lastHigh.localIndex
        };
      }
    }

    if (dir === 'down' && highs.length && lows.length) {
      const lastLow = lows[lows.length - 1];
      let anchorHigh = null;
      for (let i = highs.length - 1; i >= 0; i--) {
        if (highs[i].localIndex < lastLow.localIndex) {
          anchorHigh = highs[i];
          break;
        }
      }
      if (anchorHigh && anchorHigh.high > lastLow.low) {
        return {
          dir: 'down',
          swingHigh: anchorHigh.high,
          swingLow: lastLow.low,
          startIndex: anchorHigh.localIndex,
          endIndex: lastLow.localIndex
        };
      }
    }

    const lookback = Math.min(120, len);
    const start = len - lookback;
    let maxIdx = start;
    let minIdx = start;

    for (let i = start; i < len; i++) {
      if (data[i].high > data[maxIdx].high) maxIdx = i;
      if (data[i].low < data[minIdx].low) minIdx = i;
    }

    if (maxIdx === minIdx) return { dir: 'none' };

    if (maxIdx > minIdx) {
      return {
        dir: 'up',
        swingHigh: data[maxIdx].high,
        swingLow: data[minIdx].low,
        startIndex: minIdx,
        endIndex: maxIdx
      };
    } else {
      return {
        dir: 'down',
        swingHigh: data[maxIdx].high,
        swingLow: data[minIdx].low,
        startIndex: maxIdx,
        endIndex: minIdx
      };
    }
  };

  const calculateFibLevels = (swing) => {
    if (!swing || swing.dir === 'none') return [];
    const diff = swing.swingHigh - swing.swingLow;
    if (diff <= 0) return [];

    return config.FIB_LEVELS.map((ratio) => ({
      ratio,
      label: `${(ratio * 100).toFixed(1)}%`,
      price: utils.smartRound(
        swing.dir === 'up'
          ? swing.swingHigh - diff * ratio
          : swing.swingLow + diff * ratio
      )
    }));
  };

  // ============================================
  // TRADE SETUPS & BUY / SELL / HOLD VERDICT
  // ============================================

  const calculateTradeSetups = (
    data, currentPrice, supports, resistances, atr, score,
    macdData, regime, vp, derivatives, timeframe, fundingRealTime,
    trendLines, trendFilter
  ) => {
    const tfConfig = config.TIMEFRAMES[timeframe] || config.TIMEFRAMES.medium;
    const atrCap = tfConfig.atrCap || 0.05;
    const effectiveAtr = Math.min(atr, currentPrice * atrCap);

    const liqSupport = findLiquidityLevel(vp, currentPrice, 'below');
    const liqRes = findLiquidityLevel(vp, currentPrice, 'above');

    let formationSup = null;
    if (trendLines && trendLines.supLine) {
      const idx = data.length - 1;
      const anchor = trendLines.supLine.p1.base ?? trendLines.supLine.p1.low;
      formationSup = anchor + trendLines.supLine.slope * (idx - trendLines.supLine.p1.localIndex);
    }

    let stopMult, targetMult;
    if (regime === 'STRONG_TREND') {
      stopMult = 2.5;
      targetMult = 4.0;
    } else if (regime === 'TRENDING') {
      stopMult = 2.0;
      targetMult = 3.0;
    } else {
      stopMult = 1.5;
      targetMult = 2.0;
    }

    // LONG setup
    let lStop = liqSupport && (currentPrice - liqSupport) < 3.0 * effectiveAtr
      ? liqSupport * 0.985
      : currentPrice - stopMult * effectiveAtr;

    if (formationSup && formationSup < currentPrice && (currentPrice - formationSup) < 3.0 * effectiveAtr) {
      lStop = formationSup * 0.99;
    }
    if (currentPrice - lStop < 1.2 * effectiveAtr) lStop = currentPrice - 1.2 * effectiveAtr;

    let lTarget = liqRes && (liqRes - currentPrice) > 2.0 * effectiveAtr
      ? liqRes * 0.99
      : currentPrice + targetMult * effectiveAtr;

    const riskLong = currentPrice - lStop;
    const rewardLong = lTarget - currentPrice;

    const bestLong = {
      entry: currentPrice,
      stop: utils.smartRound(lStop),
      target: utils.smartRound(lTarget),
      riskPct: currentPrice > 0 ? riskLong / currentPrice : 0,
      rewardPct: currentPrice > 0 ? rewardLong / currentPrice : 0,
      rr: riskLong > 0 ? rewardLong / riskLong : 0,
      note: formationSup ? 'Trendline Support' : (liqSupport ? 'VPVR Liquidity' : 'ATR Volatility Stop')
    };

    // SHORT setup
    let sStop = liqRes && (liqRes - currentPrice) < 3.0 * effectiveAtr
      ? liqRes * 1.015
      : currentPrice + stopMult * effectiveAtr;
    if (sStop - currentPrice < 1.2 * effectiveAtr) sStop = currentPrice + 1.2 * effectiveAtr;

    let sTarget = liqSupport && (currentPrice - liqSupport) > 2.0 * effectiveAtr
      ? liqSupport * 1.01
      : currentPrice - targetMult * effectiveAtr;

    const riskShort = sStop - currentPrice;
    const rewardShort = currentPrice - sTarget;
    const rrShort = riskShort > 0 ? rewardShort / riskShort : 0;

    const bestShort = {
      entry: currentPrice,
      stop: utils.smartRound(sStop),
      target: utils.smartRound(sTarget),
      riskPct: currentPrice > 0 ? riskShort / currentPrice : 0,
      rewardPct: currentPrice > 0 ? rewardShort / currentPrice : 0,
      rr: rrShort,
      note: liqRes ? 'VPVR Liquidity' : 'ATR Volatility Stop'
    };

    // Map into clear BUY / SELL / HOLD recommendation with auditable risk gates
    const isBullish = trendFilter !== null ? currentPrice > trendFilter : score > 0;
    const tfThreshold = tfConfig.threshold || (timeframe === 'short' ? 15 : timeframe === 'long' ? 25 : 20);

    let action = 'HOLD';
    let qualifier = 'Neutral Balance';

    if (isBullish) {
      if (score >= tfThreshold) {
        action = 'BUY';
        qualifier = score >= tfThreshold + 25 ? 'High Conviction Trend' : 'Trend Aligned';
      } else if (score > 0) {
        action = 'HOLD';
        qualifier = 'Mild Bull · Below Threshold';
      } else {
        action = 'HOLD';
        qualifier = 'Bull MA / Soft Momentum';
      }
    } else {
      if (score <= -tfThreshold) {
        action = 'SELL';
        qualifier = score <= -(tfThreshold + 25) ? 'High Conviction Bear' : 'Downtrend Confirmed';
      } else if (score < 0) {
        action = 'HOLD';
        qualifier = 'Mild Bear · Below Threshold';
      } else {
        action = 'HOLD';
        qualifier = 'Bear MA / Oversold Bounce';
      }
    }

    // Classical support trendline break gate
    if (formationSup && currentPrice < formationSup) {
      if (action === 'BUY') {
        action = 'HOLD';
        qualifier = 'Support Trend Broken';
      } else if (score < -10) {
        action = 'SELL';
        qualifier = 'Trendline Breakdown';
      }
    }

    // Derivatives smart-money divergence gate
    if (derivatives && derivatives.binanceTop && derivatives.binanceGlobal) {
      const smartMoneyDelta = (derivatives.binanceTop.positions.longPct || 0) -
                              (derivatives.binanceGlobal.longPct || 0);
      if (smartMoneyDelta < -0.05 && action === 'BUY') {
        action = 'HOLD';
        qualifier = 'Whale Divergence Gate';
      }
      if (smartMoneyDelta > 0.05 && action === 'SELL') {
        action = 'HOLD';
        qualifier = 'Whales Accumulating';
      }
    }

    // Funding crowding gate
    if (fundingRealTime && Number.isFinite(fundingRealTime.rate)) {
      if (fundingRealTime.rate > 0.0005 && action === 'BUY') {
        action = 'HOLD';
        qualifier = 'Elevated Funding Gate';
      }
    }

    // Risk-to-Reward gate
    if (action === 'BUY' && bestLong.rr < 1.35) {
      action = 'HOLD';
      qualifier = `R:R Filtered (${bestLong.rr.toFixed(1)}R)`;
    } else if (action === 'SELL' && bestShort.rr < 1.35) {
      action = 'HOLD';
      qualifier = `R:R Filtered (${bestShort.rr.toFixed(1)}R)`;
    }

    const absScore = Math.abs(score);
    const conviction = action === 'HOLD'
      ? 'CAUTIOUS'
      : absScore >= tfThreshold + 25 ? 'HIGH' : 'MODERATE';

    return {
      long: bestLong,
      short: bestShort,
      action,
      qualifier,
      conviction,
      recommendation: `${action} (${qualifier})`,
      nearestSup: liqSupport,
      nearestRes: liqRes
    };
  };

  // ============================================
  // SYSTEMATIC BACKTEST ENGINE
  // ============================================

  const runBacktest = (data, signals, atrArray, days, regime) => {
    let wins = 0, losses = 0;
    let grossWinR = 0;
    let grossLossR = 0;

    let stopMult, targetMult;
    if (regime === 'STRONG_TREND') {
      stopMult = 2.5;
      targetMult = 4.0;
    } else if (regime === 'TRENDING') {
      stopMult = 2.0;
      targetMult = 3.0;
    } else {
      stopMult = 1.5;
      targetMult = 2.0;
    }

    const equityCurve = [{ trade: 0, equity: 100 }];
    const tradeLog = [];

    const uniqueSignals = signals
      .filter((v, i, a) => a.findIndex(t => (t.localIndex === v.localIndex && t.type === v.type)) === i)
      .sort((a, b) => a.localIndex - b.localIndex);

    const actualRR = targetMult / stopMult;

    uniqueSignals.forEach((sig, idx) => {
      const atr = Math.max(atrArray[sig.localIndex] || (sig.price * 0.05), sig.price * 0.01);
      const effectiveAtr = Math.min(atr, sig.price * 0.05);

      const stop = sig.type === 'buy'
        ? sig.price - stopMult * effectiveAtr
        : sig.price + stopMult * effectiveAtr;
      const target = sig.type === 'buy'
        ? sig.price + targetMult * effectiveAtr
        : sig.price - targetMult * effectiveAtr;

      let result = 'timeout';
      const lookAhead = days <= 90 ? 15 : days >= 1000 ? 90 : 45;
      const endIdx = Math.min(data.length, sig.localIndex + lookAhead);

      for (let i = sig.localIndex + 1; i < endIdx; i++) {
        const day = data[i];
        if (sig.type === 'buy') {
          if (day.low <= stop) { result = 'loss'; break; }
          if (day.high >= target) { result = 'win'; break; }
        } else {
          if (day.high >= stop) { result = 'loss'; break; }
          if (day.low <= target) { result = 'win'; break; }
        }
      }

      const prevEquity = equityCurve[equityCurve.length - 1].equity;
      const riskPct = 0.02;
      let rResult = 0;

      if (result === 'win') {
        wins++;
        grossWinR += actualRR;
        rResult = actualRR;
        equityCurve.push({ trade: idx + 1, equity: Number((prevEquity * (1 + riskPct * actualRR)).toFixed(2)) });
      } else if (result === 'loss') {
        losses++;
        grossLossR += 1.0;
        rResult = -1.0;
        equityCurve.push({ trade: idx + 1, equity: Number((prevEquity * (1 - riskPct)).toFixed(2)) });
      } else {
        equityCurve.push({ trade: idx + 1, equity: prevEquity });
      }

      tradeLog.push({
        date: data[sig.localIndex]?.date || '',
        type: sig.type,
        label: sig.label,
        price: sig.price,
        outcome: result,
        rResult
      });
    });

    const resolved = wins + losses;
    const total = uniqueSignals.length;
    const winRate = resolved > 0 ? wins / resolved : 0;
    const avgRR = wins > 0 ? grossWinR / wins : actualRR;
    const profitFactor = grossLossR > 0 ? grossWinR / grossLossR : (grossWinR > 0 ? 9.99 : 0);
    const expectancy = resolved > 0 ? (grossWinR - grossLossR) / resolved : 0;
    const kelly = avgRR > 0 ? (winRate * avgRR - (1 - winRate)) / avgRR : 0;

    let reliability = 'LOW';
    if (total >= 30 && profitFactor > 1.3 && winRate > 0.45) reliability = 'HIGH';
    else if (total >= 15 && profitFactor > 1.1) reliability = 'MED';

    return {
      wins,
      losses,
      timeouts: total - resolved,
      total,
      winRate: winRate * 100,
      profitFactor,
      expectancy,
      kelly: Math.max(0, kelly * 100),
      equityCurve,
      reliability,
      recentTrades: tradeLog.slice(-6).reverse()
    };
  };

  // ============================================
  // CLASSICAL CANDLESTICK PATTERN RECOGNITION
  // ============================================

  const detectCandlestickPattern = (slice) => {
    if (!slice || slice.length < 3) return { name: 'None', bias: 'neutral' };
    const c = slice[slice.length - 1];
    const p = slice[slice.length - 2];

    const range = Math.max(c.high - c.low, 1e-6);
    const body = Math.abs(c.close - c.open);
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const isBull = c.close >= c.open;
    const pBull = p.close >= p.open;
    const bodyRatio = body / range;

    // 1. Bullish / Bearish Engulfing
    if (isBull && !pBull && c.close > p.open && c.open <= p.close && body > Math.abs(p.close - p.open) * 1.05) {
      return { name: 'Bullish Engulfing', bias: 'bullish' };
    }
    if (!isBull && pBull && c.close < p.open && c.open >= p.close && body > Math.abs(p.close - p.open) * 1.05) {
      return { name: 'Bearish Engulfing', bias: 'bearish' };
    }

    // 2. Hammer / Shooting Star (Classical Pin Bars)
    if (lowerWick >= body * 2.1 && upperWick <= range * 0.2 && bodyRatio <= 0.35) {
      return { name: 'Hammer / Bull Pin', bias: 'bullish' };
    }
    if (upperWick >= body * 2.1 && lowerWick <= range * 0.2 && bodyRatio <= 0.35) {
      return { name: 'Shooting Star / Bear Pin', bias: 'bearish' };
    }

    // 3. Inside Bar (Volatility Compression)
    if (c.high <= p.high && c.low >= p.low) {
      return { name: 'Inside Bar Coil', bias: 'neutral' };
    }

    // 4. Doji (Indecision)
    if (bodyRatio <= 0.12) {
      return { name: 'Doji Indecision', bias: 'neutral' };
    }

    // 5. Marubozu / Conviction Candle
    if (bodyRatio >= 0.78) {
      return { name: isBull ? 'Bull Marubozu' : 'Bear Marubozu', bias: isBull ? 'bullish' : 'bearish' };
    }

    return { name: isBull ? 'Bullish Expansion' : 'Bearish Expansion', bias: isBull ? 'bullish' : 'bearish' };
  };

  // ============================================
  // BITCOIN GENESIS POWER-LAW SECULAR CORRIDOR
  // log(P) = a + b * log(days since Genesis 2009-01-03)
  // ============================================

  const calculatePowerLaw = (slice) => {
    if (!slice || slice.length < 30) return null;
    const genesisMs = config.GENESIS_MS || Date.UTC(2009, 0, 3);
    const logDays = [];
    const logPrices = [];

    for (let i = 0; i < slice.length; i++) {
      const tMs = Date.parse(slice[i].date + 'T00:00:00Z');
      const days = Math.max(100, (tMs - genesisMs) / 86400000);
      logDays.push(Math.log(days));
      logPrices.push(Math.log(slice[i].close));
    }

    const fit = utils.linearRegression(logDays, logPrices);
    const sigma = utils.calculateSigma(logDays, logPrices, fit.slope, fit.intercept);
    return {
      slope: fit.slope,          // Power-law exponent b (~5.2 - 5.8 historically)
      intercept: fit.intercept,
      sigma,
      rSquared: fit.rSquared,
      logDays
    };
  };

  // ============================================
  // SHARED DATASET ML PREPARATION (HMM + GARCH + FEATURES)
  // Computed once per dataset (daily or weekly) for speed
  // ============================================

  const prepareDatasetMl = (data, barUnit = 'daily') => {
    const ml = window.BTC.ml;
    if (!ml || !Array.isArray(data) || data.length < 60) return null;

    const isWeekly = barUnit === 'weekly';
    const barsPerYear = isWeekly ? 52 : 365;
    const closePrices = data.map(d => d.close);

    const indicators = {
      rsi: calculateRSI(closePrices, 14),
      macd: calculateMACD(closePrices),
      atr: calculateATRSeries(data, 14),
      emaFast: calculateEMA(closePrices, isWeekly ? 21 : 9),
      smaMid: calculateSMA(closePrices, 50),
      smaSlow: calculateSMA(closePrices, 200),
      adxPack: calculateADX(data, 14)
    };
    indicators.adx = indicators.adxPack.adxSeries;

    const hmm = ml.fitGaussianHMM(data, barsPerYear);
    const garchBase = ml.fitGarch11(data, barsPerYear, isWeekly ? 12 : 21);
    const featurePack = ml.buildFeaturePack(data, indicators, garchBase, barsPerYear);

    return {
      barUnit,
      barsPerYear,
      indicators,
      hmm,
      garchBase,
      featurePack
    };
  };

  // ============================================
  // DYNAMIC AI ANALYST THESIS GENERATOR
  // ============================================

  const generateAnalystBrief = ({
    current, tfConfig, structure, formation, candlePattern, currentTrendFilter,
    smartSupports, smartResistances, regression, regime, adx,
    velocity, lastFgZ, fundingStats, fundingExtreme,
    tradeSetups, vpStats, mlPack
  }) => {
    const maRelation = Number.isFinite(currentTrendFilter)
      ? `${current >= currentTrendFilter ? 'above' : 'below'} its ${tfConfig.maLabel} (${utils.formatPrice(currentTrendFilter)})`
      : 'tracking baseline moving averages';

    const nearSup = smartSupports[0];
    const nearRes = smartResistances[0];

    const classicalParts = [
      `Price sits ${maRelation} within a ${structure.label} structure (${formation.name}; latest bar: ${candlePattern.name}).`
    ];
    if (nearSup && nearRes) {
      classicalParts.push(`Range framed by ${utils.formatPrice(nearSup.price)} support and ${utils.formatPrice(nearRes.price)} resistance${vpStats?.poc ? `, with VPVR POC at ${utils.formatPrice(vpStats.poc)}` : ''}.`);
    }

    const zStr = Number.isFinite(regression.zDistance)
      ? `${regression.zDistance >= 0 ? '+' : ''}${regression.zDistance.toFixed(2)}σ`
      : '0.0σ';
    const regName = regression.isPowerLaw ? `Power-Law fair value (b=${regression.powerExponent.toFixed(2)})` : 'log-regression fair value';

    const quantParts = [
      `Trading ${zStr} vs. ${regName} (${utils.formatPrice(regression.fairValue)}, R² ${(regression.rSquared * 100).toFixed(0)}%) in an ADX ${adx.toFixed(0)} ${regime.replace('_', ' ').toLowerCase()} regime.`
    ];

    if (mlPack?.hmm?.current && mlPack?.gbdt) {
      const hmmCur = mlPack.hmm.current;
      const domProb = Math.round(Math.max(hmmCur.bullProb, hmmCur.chopProb, hmmCur.bearProb) * 100);
      quantParts.push(
        `HMM infers ${hmmCur.state} (${domProb}% posterior); walk-forward GBDT forecasts ${(mlPack.gbdt.probUp * 100).toFixed(0)}% P(Up) over ${tfConfig.forecastLabel} (OOS AUC ${mlPack.gbdt.oosAuc.toFixed(2)}).`
      );
    } else if (Number.isFinite(lastFgZ)) {
      const sentMood = lastFgZ <= -1.2 ? 'contrarian fear zone' : lastFgZ >= 1.2 ? 'elevated greed zone' : 'neutral sentiment band';
      quantParts.push(`Fear & Greed Z at ${lastFgZ.toFixed(2)} (${sentMood})${fundingStats ? `; funding at ${fundingStats.percentile.toFixed(0)}th pct (${fundingExtreme.label})` : ''}.`);
    }

    let execText = '';
    if (tradeSetups.action === 'BUY') {
      execText = `Active BUY setup (${tradeSetups.qualifier}): Target ${utils.formatPrice(tradeSetups.long.target)} against stop ${utils.formatPrice(tradeSetups.long.stop)} (${tradeSetups.long.rr.toFixed(1)}R, ${tradeSetups.long.note}).`;
    } else if (tradeSetups.action === 'SELL') {
      execText = `Active SELL setup (${tradeSetups.qualifier}): Downside target ${utils.formatPrice(tradeSetups.short.target)} with invalidation above ${utils.formatPrice(tradeSetups.short.stop)} (${tradeSetups.short.rr.toFixed(1)}R).`;
    } else {
      const longR = tradeSetups.long.rr.toFixed(1);
      const shortR = tradeSetups.short.rr.toFixed(1);
      execText = `HOLD (${tradeSetups.qualifier}): Stand aside until price reclaims ${nearRes ? utils.formatPrice(nearRes.price) : 'resistance'} (Long ${longR}R) or loses ${nearSup ? utils.formatPrice(nearSup.price) : 'support'} (Short ${shortR}R).`;
    }

    return [
      { lens: 'classical', tag: 'Classical TA', text: classicalParts.join(' ') },
      { lens: 'quant', tag: 'AI & ML', text: quantParts.join(' ') },
      { lens: 'risk', tag: 'Execution', text: execText }
    ];
  };

  // ============================================
  // FULL MULTI-LENS TIMEFRAME ANALYZER (4 HORIZONS + ML)
  // ============================================

  const analyzeTimeframe = (data, tfConfig, derivatives, fundingRealTime, perpSnapshot, datasetMlCache) => {
    const ml = window.BTC.ml;
    const timeframeName = tfConfig.key;
    const isWeekly = tfConfig.barUnit === 'weekly';
    const barsPerYear = tfConfig.barsPerYear || (isWeekly ? 52 : 365);

    const dsCache = datasetMlCache || prepareDatasetMl(data, tfConfig.barUnit);
    const ind = dsCache?.indicators;

    const closePrices = data.map(d => d.close);
    const rsiFull = ind ? ind.rsi : calculateRSI(closePrices, tfConfig.rsi);
    const macdFull = ind ? ind.macd : calculateMACD(closePrices);
    const atrFull = ind ? ind.atr : calculateATRSeries(data, 14);
    const emaFastFull = ind ? ind.emaFast : calculateEMA(closePrices, tfConfig.maPeriods?.fast || 9);
    const smaMidFull = ind ? ind.smaMid : calculateSMA(closePrices, tfConfig.maPeriods?.mid || 50);
    const smaSlowFull = ind ? ind.smaSlow : calculateSMA(closePrices, tfConfig.maPeriods?.slow || 200);
    const { adx: adxVal, diPlus, diMinus, slope: adxSlope, adxSeries: adxFull } = ind
      ? ind.adxPack
      : calculateADX(data, 14);

    const sliceStartIndex = Math.max(0, data.length - tfConfig.days);
    const slice = data.slice(sliceStartIndex);
    if (!slice.length) return null;

    const rsiSlice = rsiFull.slice(sliceStartIndex);
    const adxSlice = adxFull.slice(sliceStartIndex);
    const macdSlice = macdFull.slice(sliceStartIndex);
    const atrSlice = atrFull.slice(sliceStartIndex);
    const emaFastSlice = emaFastFull.slice(sliceStartIndex);
    const smaMidSlice = smaMidFull.slice(sliceStartIndex);
    const smaSlowSlice = smaSlowFull.slice(sliceStartIndex);

    const rsi = rsiFull[rsiFull.length - 1];
    const maLineSlice = timeframeName === 'short'
      ? emaFastSlice
      : timeframeName === 'medium'
        ? smaMidSlice
        : smaSlowSlice;
    const maFilterFull = timeframeName === 'short'
      ? emaFastFull
      : timeframeName === 'medium'
        ? smaMidFull
        : smaSlowFull;

    // Fit secular Bitcoin Genesis Power Law on 5Y+ Weekly, or Robust Log-Linear Regression on Daily
    const indices = slice.map((_, i) => i);
    const logCloses = slice.map(d => Math.log(d.close));
    const trend = utils.calculateRobustTrend(indices, logCloses);
    const powerLaw = isWeekly ? calculatePowerLaw(slice) : null;

    const patterns = findPatterns(slice, tfConfig.pivotWin);
    const vp = calculateVolumeProfile(slice, 28);
    const vpStats = analyzeVolumeProfile(vp);

    const lastAtr = atrSlice[atrSlice.length - 1] || (slice[slice.length - 1].close * (isWeekly ? 0.08 : 0.03));
    const structure = classifyMarketStructure(
      patterns.majorHighs,
      patterns.majorLows,
      smaMidSlice[smaMidSlice.length - 1],
      smaSlowSlice[smaSlowSlice.length - 1]
    );
    const formation = classifyFormation(
      patterns.resLine,
      patterns.supLine,
      slice.length,
      slice[slice.length - 1].close
    );
    const candlePattern = detectCandlestickPattern(slice);

    // Match Bitcoin Halving dates onto nearest in-slice bar dates (for 3Y and 5Y+ secular charts)
    const halvingMarkers = [];
    if (slice.length > 100 && Array.isArray(config.HALVING_EVENTS)) {
      const firstDate = slice[0].date;
      const lastDate = slice[slice.length - 1].date;
      config.HALVING_EVENTS.forEach((ev) => {
        if (ev.date >= firstDate && ev.date <= lastDate) {
          let bestDate = slice[0].date;
          let bestDiff = Infinity;
          const evMs = Date.parse(ev.date + 'T00:00:00Z');
          for (let i = 0; i < slice.length; i++) {
            const diff = Math.abs(Date.parse(slice[i].date + 'T00:00:00Z') - evMs);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestDate = slice[i].date;
            }
          }
          halvingMarkers.push({ ...ev, barDate: bestDate });
        }
      });
    }

    // Horizon-specific GARCH forecast cone & Walk-Forward GBDT ML model
    const hmm = dsCache?.hmm || null;
    const garch = ml
      ? ml.fitGarch11(data, barsPerYear, tfConfig.forecastHorizon || 21)
      : (dsCache?.garchBase || null);
    const gbdt = (ml && dsCache?.featurePack)
      ? ml.fitWalkForwardGBDT(dsCache.featurePack, tfConfig.forecastHorizon || 21)
      : null;
    const mlEnsemble = ml
      ? ml.computeMlEnsemble({ gbdt, tfjs: null, hmm, garch })
      : null;

    const mlPack = {
      hmm,
      garch,
      gbdt,
      ensemble: mlEnsemble,
      featurePack: dsCache?.featurePack || null,
      forecastHorizon: tfConfig.forecastHorizon,
      forecastLabel: tfConfig.forecastLabel
    };

    // Signal generation for backtest & on-chart TA arrows
    const backtestSignals = [];
    const chartSignals = [];
    const startLook = isWeekly ? 26 : 50;
    const adxThreshold = tfConfig.adxThreshold || 20;

    for (let i = startLook; i < data.length - 1; i++) {
      const curr = macdFull[i];
      const prev = macdFull[i - 1];
      if (!curr || !prev) continue;

      const close = data[i].close;
      const open = data[i].open;
      const trendFilter = maFilterFull[i] ?? smaMidFull[i];
      if (trendFilter === null || trendFilter === undefined) continue;

      const isBullishTrend = close > trendFilter;
      const isBearishTrend = close < trendFilter;
      const rsiVal = rsiFull[i];
      const prevRsi = rsiFull[i - 1];
      const adx = adxFull[i] || 0;
      const isGreenCandle = close > open;
      const isRedCandle = close < open;

      if (adx > adxThreshold) {
        if (curr.histogram > 0 && prev.histogram <= 0 && isBullishTrend && rsiVal < 72 && isGreenCandle) {
          backtestSignals.push({ type: 'buy', price: close, localIndex: i, label: 'MACD Trend' });
        } else if (curr.histogram < 0 && prev.histogram >= 0 && isBearishTrend && rsiVal > 28 && isRedCandle) {
          backtestSignals.push({ type: 'sell', price: close, localIndex: i, label: 'MACD Trend' });
        }
      }

      const longTermTrend = smaSlowFull[i] ?? smaMidFull[i];
      if (longTermTrend !== null && longTermTrend !== undefined) {
        const macroBull = close > longTermTrend;
        const lowBand = isWeekly ? 36 : 30;
        const highBand = isWeekly ? 72 : 70;
        if (rsiVal > lowBand && prevRsi <= lowBand && (timeframeName === 'short' || macroBull)) {
          backtestSignals.push({ type: 'buy', price: close, localIndex: i, label: 'RSI Dip' });
        } else if (rsiVal < highBand && prevRsi >= highBand && (timeframeName === 'short' || !macroBull)) {
          backtestSignals.push({ type: 'sell', price: close, localIndex: i, label: 'RSI Top' });
        }
      }
    }

    backtestSignals.forEach(s => {
      if (s.localIndex >= sliceStartIndex) {
        chartSignals.push({ ...s, localIndex: s.localIndex - sliceStartIndex });
      }
    });

    const sortedChartSignals = chartSignals.sort((a, b) => a.localIndex - b.localIndex);
    const filteredChartSignals = [];
    const minGap = timeframeName === 'short' ? 5 : timeframeName === 'medium' ? 14 : timeframeName === 'secular' ? 10 : 28;

    for (const s of sortedChartSignals) {
      const last = filteredChartSignals[filteredChartSignals.length - 1];
      if (!last || (s.localIndex - last.localIndex) > minGap) {
        filteredChartSignals.push(s);
      }
    }
    patterns.signals = filteredChartSignals;

    // ==========================================
    // TRANSPARENT FACTOR ATTRIBUTION SCORING
    // ==========================================
    const lastBar = slice[slice.length - 1];
    const prevBar = slice.length > 1 ? slice[slice.length - 2] : lastBar;
    const current = lastBar.close;
    const change24hPct = prevBar.close > 0 ? (current - prevBar.close) / prevBar.close : 0;
    const currentTrendFilter = maFilterFull[maFilterFull.length - 1] ?? smaMidFull[smaMidFull.length - 1];

    const weights = tfConfig.weights;
    const trendSlopeAnnual = trend.slope * barsPerYear;
    const trendDir = trendSlopeAnnual > 0.08 ? 'rising' : trendSlopeAnnual < -0.08 ? 'falling' : 'sideways';

    // 1. Classical Trend & MA Structure
    let trendFactor = 0;
    if (trendDir === 'rising') trendFactor += weights.trend * 0.50;
    else if (trendDir === 'falling') trendFactor -= weights.trend * 0.50;
    if (Number.isFinite(currentTrendFilter)) {
      trendFactor += current >= currentTrendFilter ? weights.trend * 0.35 : -weights.trend * 0.35;
    }
    if (structure.bias === 'bullish') trendFactor += weights.trend * 0.15;
    else if (structure.bias === 'bearish') trendFactor -= weights.trend * 0.15;
    trendFactor = Math.round(trendFactor);

    // 2. AI Log-Regression / Secular Power-Law Corridor
    let mlLast, fairValue, upperBand, lowerBand, zDistance, regR2;
    if (powerLaw) {
      const lastLogDay = powerLaw.logDays[powerLaw.logDays.length - 1];
      mlLast = powerLaw.slope * lastLogDay + powerLaw.intercept;
      fairValue = Math.exp(mlLast);
      upperBand = Math.exp(mlLast + 2.0 * powerLaw.sigma);
      lowerBand = Math.exp(mlLast - 2.0 * powerLaw.sigma);
      zDistance = powerLaw.sigma > 0 ? (Math.log(current) - mlLast) / powerLaw.sigma : 0;
      regR2 = powerLaw.rSquared;
    } else {
      mlLast = trend.slope * (slice.length - 1) + trend.intercept;
      fairValue = Math.exp(mlLast);
      upperBand = Math.exp(mlLast + 2.0 * trend.sigma);
      lowerBand = Math.exp(mlLast - 2.0 * trend.sigma);
      zDistance = trend.sigma > 0 ? (Math.log(current) - mlLast) / trend.sigma : 0;
      regR2 = trend.rSquared || 0;
    }

    const trendStatus = current > upperBand ? 'break_up' : current < lowerBand ? 'break_down' : 'inside';

    let breakoutFactor = 0;
    if (isWeekly) {
      // On 5Y+ Power Law, below fair value = secular discount (bullish value), extreme +2σ = cycle blow-off risk
      if (zDistance <= -1.2) breakoutFactor = weights.breakout;
      else if (zDistance >= 1.5) breakoutFactor = -weights.breakout;
      else breakoutFactor = Math.round(Math.max(-1, Math.min(1, -zDistance / 1.8)) * weights.breakout * 0.65);
    } else {
      if (trendStatus === 'break_up') breakoutFactor = weights.breakout;
      else if (trendStatus === 'break_down') breakoutFactor = -weights.breakout;
      else breakoutFactor = Math.round(Math.max(-1, Math.min(1, zDistance / 2)) * weights.breakout * 0.55);
    }

    // 3. Classical RSI (14) Momentum / Extremes
    let rsiFactor = 0;
    if (rsi <= 30) rsiFactor = weights.rsi;
    else if (rsi < 40) rsiFactor = Math.round(weights.rsi * 0.45);
    else if (rsi >= 70) rsiFactor = -weights.rsi;
    else if (rsi > 60) rsiFactor = -Math.round(weights.rsi * 0.45);

    // 4. Classical MACD Impulse
    const lastMacd = macdSlice[macdSlice.length - 1];
    const prevMacd = macdSlice[macdSlice.length - 2];
    let macdFactor = 0;
    if (lastMacd && prevMacd) {
      const histImproving = lastMacd.histogram > prevMacd.histogram;
      const histPositive = lastMacd.histogram > 0;
      if (histPositive && histImproving) macdFactor = weights.macd;
      else if (histPositive && !histImproving) macdFactor = Math.round(weights.macd * 0.35);
      else if (!histPositive && !histImproving) macdFactor = -weights.macd;
      else macdFactor = -Math.round(weights.macd * 0.35);
    }

    // Funding / OI stats (prefer live perpetual funding rate if available for latest point)
    const fundingAll = data.map(d => d.fundingRate);
    const latestFundingRef = Number.isFinite(fundingRealTime?.rate) ? fundingRealTime.rate : lastBar.fundingRate;
    const fundingStats = utils.computeDistributionStats(fundingAll, latestFundingRef);
    const fundingExtreme = utils.classifyFundingExtreme(fundingStats);

    const oiChangesAll = data.map(d => d.oiChangePct);
    const lastOiChange = lastBar.oiChangePct;
    const oiStats = utils.computeDistributionStats(oiChangesAll, lastOiChange);

    let oiFlowLabel = 'Neutral';
    if (slice.length > 1 && Number.isFinite(lastOiChange)) {
      const priceChange = prevBar.close > 0 ? (lastBar.close - prevBar.close) / prevBar.close : 0;
      oiFlowLabel = utils.classifyOpenInterestFlow(priceChange, lastOiChange, oiStats);
    }

    // 5. Modern Derivatives & ML Ensemble Microstructure
    let derivFactor = 0;
    let derivativesRisk = 'NONE';
    let smartMoneyDelta = null;
    let derivativesSentiment = 'Neutral';

    if (derivatives && derivatives.binanceTop && derivatives.binanceGlobal) {
      smartMoneyDelta = (derivatives.binanceTop.positions.longPct || 0) -
                        (derivatives.binanceGlobal.longPct || 0);
      if (smartMoneyDelta > 0.05) {
        derivFactor += Math.round(weights.derivatives * 0.6);
        derivativesSentiment = 'Bullish Whale Divergence';
      } else if (smartMoneyDelta < -0.05) {
        derivFactor -= Math.round(weights.derivatives * 0.6);
        derivativesSentiment = 'Bearish Whale Divergence';
      }

      if (derivatives.binanceGlobal.ratio > 2.5) {
        derivFactor -= Math.round(weights.derivatives * 0.7);
        derivativesRisk = 'LONG_CROWDED';
        derivativesSentiment = 'Overcrowded Longs';
      } else if (derivatives.binanceGlobal.ratio < 0.7) {
        derivFactor += Math.round(weights.derivatives * 0.7);
        derivativesRisk = 'SHORT_CROWDED';
        derivativesSentiment = 'Overcrowded Shorts';
      }
    } else if (fundingStats) {
      if (fundingExtreme.side === 'short') {
        derivFactor += Math.round(weights.derivatives * (fundingStats.percentile <= 5 ? 0.7 : 0.4));
        derivativesSentiment = fundingStats.latest < 0
          ? (fundingStats.percentile <= 5 ? 'Short Crowding (Fuel)' : 'Negative Funding Bias')
          : 'Depressed Long Carry';
        derivativesRisk = fundingStats.percentile <= 5 ? 'SHORT_CROWDED' : 'NONE';
      } else if (fundingExtreme.side === 'long') {
        derivFactor -= Math.round(weights.derivatives * (fundingStats.percentile >= 95 ? 0.7 : 0.4));
        derivativesSentiment = fundingStats.percentile >= 95 ? 'Long Crowding Risk' : 'Elevated Long Carry';
        derivativesRisk = fundingStats.percentile >= 95 ? 'LONG_CROWDED' : 'NONE';
      } else if (perpSnapshot?.basisPct != null) {
        derivativesSentiment = perpSnapshot.basisPct > 0.001 ? 'Contango (Mild Long)' : perpSnapshot.basisPct < -0.001 ? 'Backwardation' : 'Balanced Perp Carry';
      }
    }
    derivFactor = Math.max(-weights.derivatives, Math.min(weights.derivatives, derivFactor));

    // 6. Alt-Data Sentiment Z-Score (Contrarian F&G + Google Trends)
    const lastFgZ = lastBar.fearGreedZ;
    const lastGtZ = lastBar.gtCompositeZ;
    let sentimentFactor = 0;
    if (Number.isFinite(lastFgZ)) {
      if (lastFgZ <= -1.5) sentimentFactor += Math.round(weights.sentiment * 0.8);
      else if (lastFgZ <= -0.8) sentimentFactor += Math.round(weights.sentiment * 0.4);
      else if (lastFgZ >= 1.5) sentimentFactor -= Math.round(weights.sentiment * 0.8);
      else if (lastFgZ >= 0.8) sentimentFactor -= Math.round(weights.sentiment * 0.4);
    }
    if (Number.isFinite(lastGtZ)) {
      if (lastGtZ >= 1.8) sentimentFactor -= Math.round(weights.sentiment * 0.35);
      else if (lastGtZ <= -1.2) sentimentFactor += Math.round(weights.sentiment * 0.25);
    }
    sentimentFactor = Math.max(-weights.sentiment, Math.min(weights.sentiment, sentimentFactor));

    const score = Math.max(
      -100,
      Math.min(100, trendFactor + breakoutFactor + rsiFactor + macdFactor + derivFactor + sentimentFactor)
    );

    const factors = [
      { id: 'trend', lens: 'classical', label: `Trend & ${tfConfig.maLabel}`, score: trendFactor, maxWeight: weights.trend },
      { id: 'rsi', lens: 'classical', label: `RSI (${tfConfig.rsi})`, score: rsiFactor, maxWeight: weights.rsi },
      { id: 'macd', lens: 'classical', label: 'MACD Impulse', score: macdFactor, maxWeight: weights.macd },
      { id: 'regression', lens: 'quant', label: isWeekly ? 'Power-Law ±2σ' : 'Log-Reg ±2σ', score: breakoutFactor, maxWeight: weights.breakout },
      { id: 'derivatives', lens: 'quant', label: 'Perp Crowding', score: derivFactor, maxWeight: weights.derivatives },
      { id: 'sentiment', lens: 'quant', label: 'Sentiment Z', score: sentimentFactor, maxWeight: weights.sentiment }
    ];

    // Fibonacci & Regime
    const fibSwing = findFibSwing(slice, patterns, trend);
    const fibLevels = calculateFibLevels(fibSwing);
    let fibPocket = null;
    if (fibLevels.length) {
      const golden = fibLevels.filter(f => f.ratio === 0.5 || f.ratio === 0.618);
      if (golden.length === 2) {
        fibPocket = {
          low: Math.min(...golden.map(g => g.price)),
          high: Math.max(...golden.map(g => g.price))
        };
      }
    }

    let regime = 'RANGING';
    if (adxVal > 25) regime = adxVal > 35 ? 'STRONG_TREND' : 'TRENDING';

    // Map pivots, signals, HMM posteriors, and GARCH vol onto each chart bar
    const highMap = new Map();
    patterns.majorHighs.forEach(h => highMap.set(h.localIndex, h));
    const lowMap = new Map();
    patterns.majorLows.forEach(l => lowMap.set(l.localIndex, l));
    const sigMap = new Map();
    patterns.signals.forEach(s => sigMap.set(s.localIndex, s));

    const hmmSlice = hmm?.series ? hmm.series.slice(sliceStartIndex) : null;
    const garchVolSlice = garch?.volSeriesAnn ? garch.volSeriesAnn.slice(sliceStartIndex) : null;

    const processed = slice.map((d, i) => {
      let midVal, upperVal, lowerVal;
      if (powerLaw) {
        const ml = powerLaw.slope * powerLaw.logDays[i] + powerLaw.intercept;
        midVal = Math.exp(ml);
        upperVal = Math.exp(ml + 2.0 * powerLaw.sigma);
        lowerVal = Math.exp(ml - 2.0 * powerLaw.sigma);
      } else {
        const ml = trend.slope * i + trend.intercept;
        midVal = Math.exp(ml);
        upperVal = Math.exp(ml + 2.0 * trend.sigma);
        lowerVal = Math.exp(ml - 2.0 * trend.sigma);
      }

      let resY = null;
      let supY = null;
      if (patterns.resLine && i >= patterns.resLine.p1.localIndex) {
        const anchor = patterns.resLine.p1.base ?? patterns.resLine.p1.high;
        resY = anchor + patterns.resLine.slope * (i - patterns.resLine.p1.localIndex);
      }
      if (patterns.supLine && i >= patterns.supLine.p1.localIndex) {
        const anchor = patterns.supLine.p1.base ?? patterns.supLine.p1.low;
        supY = anchor + patterns.supLine.slope * (i - patterns.supLine.p1.localIndex);
      }

      const sig = sigMap.get(i);
      const pHigh = highMap.get(i);
      const pLow = lowMap.get(i);
      const hmmBar = hmmSlice ? hmmSlice[i] : null;

      return {
        ...d,
        _align: 0,
        trendMid: midVal,
        trendUpper: upperVal,
        trendLower: lowerVal,
        formationRes: resY,
        formationSup: supY,
        signalType: sig?.type || null,
        signalLabel: sig?.label || null,
        pivotHighTag: pHigh ? (pHigh.dowTag || 'H') : null,
        pivotLowTag: pLow ? (pLow.dowTag || 'L') : null,
        rsi: rsiSlice[i],
        adx: adxSlice[i],
        macdHist: macdSlice[i]?.histogram ?? 0,
        macdSignal: macdSlice[i]?.signal ?? 0,
        macdLine: macdSlice[i]?.macd ?? 0,
        ema9: emaFastSlice[i],
        sma50: smaMidSlice[i],
        sma200: smaSlowSlice[i],
        emaLine: maLineSlice[i],
        hmmBullProb: hmmBar ? Number((hmmBar.bullProb * 100).toFixed(1)) : 33.3,
        hmmChopProb: hmmBar ? Number((hmmBar.chopProb * 100).toFixed(1)) : 33.3,
        hmmBearProb: hmmBar ? Number((hmmBar.bearProb * 100).toFixed(1)) : 33.4,
        hmmState: hmmBar ? hmmBar.state : 'CHOP',
        garchVolAnn: garchVolSlice ? garchVolSlice[i] : null
      };
    });

    const macdHist = macdSlice.length >= 1 ? (macdSlice[macdSlice.length - 1]?.histogram ?? 0) : 0;
    const prevMacdHist = macdSlice.length >= 2 ? (macdSlice[macdSlice.length - 2]?.histogram ?? 0) : 0;

    const tradeSetups = calculateTradeSetups(
      slice, current, patterns.supLevels, patterns.resLevels,
      lastAtr, score,
      { hist: macdHist, prevHist: prevMacdHist },
      regime, vp, derivatives, timeframeName, fundingRealTime,
      patterns, currentTrendFilter
    );

    const backtestStats = runBacktest(data, backtestSignals, atrFull, isWeekly ? 120 : tfConfig.days, regime);
    const velocity = adxSlope > 0 ? 'Accelerating' : 'Decelerating';

    // Smart-money trend over recent 14D vs prior 14D (when available)
    let deltaTrend = 'stable';
    if (derivatives && derivatives.binanceTop && derivatives.binanceGlobal) {
      const recentSlice = slice.slice(-14);
      const olderSlice = slice.slice(-28, -14);
      const rG = recentSlice.filter(d => Number.isFinite(d.globalLsRatio));
      const oG = olderSlice.filter(d => Number.isFinite(d.globalLsRatio));
      const rT = recentSlice.filter(d => Number.isFinite(d.topLsRatio));
      const oT = olderSlice.filter(d => Number.isFinite(d.topLsRatio));
      if (rG.length >= 5 && oG.length >= 5 && rT.length >= 5 && oT.length >= 5) {
        const avgRG = rG.reduce((s, d) => s + d.globalLsRatio, 0) / rG.length;
        const avgOG = oG.reduce((s, d) => s + d.globalLsRatio, 0) / oG.length;
        const avgRT = rT.reduce((s, d) => s + d.topLsRatio, 0) / rT.length;
        const avgOT = oT.reduce((s, d) => s + d.topLsRatio, 0) / oT.length;
        const divChange = (avgRT - avgOT) - (avgRG - avgOG);
        if (divChange > 0.05) deltaTrend = 'whales accumulating';
        else if (divChange < -0.05) deltaTrend = 'whales distributing';
        else if (avgRT - avgOT > 0.03) deltaTrend = 'whales adding longs';
        else if (avgRT - avgOT < -0.03) deltaTrend = 'whales reducing longs';
      }
    }

    // Classical polarity-accurate S/R clusters
    const allPivotClusters = [
      ...patterns.supLevels.map(s => ({ ...s, origin: 'support' })),
      ...patterns.resLevels.map(r => ({ ...r, origin: 'resistance' }))
    ];

    const pickCleanLevels = (candidates, sortFn, maxCount = 3) => {
      const sorted = [...candidates].sort(sortFn);
      const picked = [];
      for (const lvl of sorted) {
        if (picked.every(p => Math.abs(p.price - lvl.price) / lvl.price > 0.025)) {
          picked.push({
            ...lvl,
            volStrength: getVolumeStrength(lvl.price, vp),
            width: 1 + getVolumeStrength(lvl.price, vp) * 3
          });
        }
        if (picked.length >= maxCount) break;
      }
      return picked;
    };

    const belowCandidates = allPivotClusters.filter(l => l.price < current * 0.992);
    const aboveCandidates = allPivotClusters.filter(l => l.price > current * 1.008);

    const smartSupports = pickCleanLevels(
      belowCandidates,
      (a, b) => (b.strength - a.strength) || (b.price - a.price),
      3
    ).sort((a, b) => b.price - a.price);

    const smartResistances = pickCleanLevels(
      aboveCandidates,
      (a, b) => (b.strength - a.strength) || (a.price - b.price),
      3
    ).sort((a, b) => a.price - b.price);

    const regression = {
      isPowerLaw: Boolean(powerLaw),
      powerExponent: powerLaw ? powerLaw.slope : null,
      slopeAnnualPct: trendSlopeAnnual,
      rSquared: regR2,
      zDistance,
      fairValue,
      upperBand,
      lowerBand,
      status: trendStatus
    };

    const analystBrief = generateAnalystBrief({
      current, tfConfig, structure, formation, candlePattern, currentTrendFilter,
      smartSupports, smartResistances, regression, regime, adx: adxVal,
      velocity, lastFgZ, fundingStats, fundingExtreme,
      tradeSetups, vpStats, mlPack
    });

    const hasPositioningHistory = processed.some(
      d => Number.isFinite(d.globalLsRatio) || Number.isFinite(d.openInterestUsd)
    );
    const hasFundingHistory = processed.some(d => Number.isFinite(d.fundingRate));

    return {
      timeframeName,
      tfConfig,
      isWeekly,
      data: processed,
      vp,
      vpStats,
      patterns,
      structure,
      formation,
      candlePattern,
      halvingMarkers,
      regression,
      factors,
      analystBrief,
      mlPack,
      current,
      change24hPct,
      score,
      trend: { dir: score > 0 ? 'rising' : score < 0 ? 'falling' : 'sideways' },
      rsi,
      regime,
      adx: adxVal,
      diPlus,
      diMinus,
      atrPct: lastAtr / current,
      tradeSetups,
      backtestStats,
      fib: { swing: fibSwing, levels: fibLevels, goldenPocket: fibPocket },
      smartSupports,
      smartResistances,
      derivatives,
      derivativesRisk,
      smartMoneyDelta,
      derivativesSentiment,
      deltaTrend,
      velocity,
      fundingStats,
      fundingExtreme,
      oiStats,
      oiFlowLabel,
      hasPositioningHistory,
      hasFundingHistory
    };
  };

  // Export to namespace
  window.BTC.analysis = {
    calculateRSI,
    calculateATRSeries,
    calculateEMA,
    calculateSMA,
    calculateMACD,
    calculateADX,
    calculateVolumeProfile,
    analyzeVolumeProfile,
    getVolumeStrength,
    findLiquidityLevel,
    findPatterns,
    classifyMarketStructure,
    classifyFormation,
    detectCandlestickPattern,
    calculatePowerLaw,
    prepareDatasetMl,
    findFibSwing,
    calculateFibLevels,
    calculateTradeSetups,
    runBacktest,
    analyzeTimeframe
  };

})();