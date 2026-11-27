/**
 * Bitcoin AI Analyst - Open-Source In-Browser Quantitative & ML Engine
 *
 * Implements 4 peer-reviewed quantitative / ML models live in the browser:
 *  1. 3-State Gaussian Hidden Markov Model (Baum-Welch EM + Causal Forward Filtering)
 *  2. Bollerslev GARCH(1,1) Conditional Volatility (Variance-Targeted QMLE + Forecast Cone)
 *  3. XGBoost-Style Gradient Boosted Decision Trees (Second-Order Newton Boosting + Walk-Forward OOS)
 *  4. TensorFlow.js Deep Temporal Neural Network (Regularized MLP with Lagged Sequence Features)
 */
(function() {
  'use strict';

  window.BTC = window.BTC || {};

  // ============================================
  // MATH & EVALUATION HELPERS
  // ============================================

  const sigmoid = (x) => {
    if (x >= 0) {
      const z = Math.exp(-x);
      return 1 / (1 + z);
    }
    const z = Math.exp(x);
    return z / (1 + z);
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const computeRocAuc = (yTrue, yProb) => {
    const pairs = [];
    for (let i = 0; i < yTrue.length; i++) {
      if (Number.isFinite(yProb[i])) pairs.push({ y: yTrue[i], p: yProb[i] });
    }
    const nPos = pairs.filter(x => x.y === 1).length;
    const nNeg = pairs.length - nPos;
    if (nPos === 0 || nNeg === 0) return 0.5;

    // Sort ascending by predicted probability; average ranks for ties
    pairs.sort((a, b) => a.p - b.p);
    let rankSumPos = 0;
    let i = 0;
    while (i < pairs.length) {
      let j = i;
      while (j + 1 < pairs.length && pairs[j + 1].p === pairs[i].p) j++;
      const avgRank = (i + j) / 2 + 1; // 1-indexed
      for (let k = i; k <= j; k++) {
        if (pairs[k].y === 1) rankSumPos += avgRank;
      }
      i = j + 1;
    }
    return (rankSumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
  };

  const computeBrier = (yTrue, yProb) => {
    if (!yTrue.length) return 0.25;
    let sum = 0;
    for (let i = 0; i < yTrue.length; i++) {
      const d = yProb[i] - yTrue[i];
      sum += d * d;
    }
    return sum / yTrue.length;
  };

  const probToVerdict = (p) => {
    if (!Number.isFinite(p)) return 'HOLD';
    if (p >= 0.55) return 'BUY';
    if (p <= 0.45) return 'SELL';
    return 'HOLD';
  };

  // ============================================
  // 1. 3-STATE GAUSSIAN HIDDEN MARKOV MODEL (HMM)
  //    Baum-Welch EM + Strictly Causal Forward Filtering
  // ============================================

  const fitGaussianHMM = (data, barsPerYear = 365) => {
    const n = data.length;
    if (n < 60) return null;

    const peakWin = barsPerYear <= 60 ? 52 : 180;
    const volWin = barsPerYear <= 60 ? 10 : 20;

    // Stationary 2D observations: [rolling_drawdown (<=0), realized_vol_ann]
    const logRets = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      logRets[i] = data[i - 1].close > 0 ? Math.log(data[i].close / data[i - 1].close) : 0;
    }

    const obs = new Array(n);
    const ddArr = new Array(n).fill(0);
    const volArr = new Array(n).fill(0);

    for (let i = 0; i < n; i++) {
      const pStart = Math.max(0, i - peakWin + 1);
      let rollMax = data[i].high;
      for (let j = pStart; j <= i; j++) {
        if (data[j].high > rollMax) rollMax = data[j].high;
      }
      const dd = rollMax > 0 ? Math.log(data[i].close / rollMax) : 0; // <= 0
      ddArr[i] = dd;

      const vStart = Math.max(1, i - volWin + 1);
      let meanR = 0, cnt = 0;
      for (let j = vStart; j <= i; j++) { meanR += logRets[j]; cnt++; }
      meanR = cnt > 0 ? meanR / cnt : 0;
      let varR = 0;
      for (let j = vStart; j <= i; j++) {
        const diff = logRets[j] - meanR;
        varR += diff * diff;
      }
      const annVol = Math.sqrt((cnt > 1 ? varR / (cnt - 1) : 0.0004) * barsPerYear);
      volArr[i] = annVol;
    }

    // Standardize volatility feature so both dimensions have balanced scale
    const volMean = volArr.reduce((a, b) => a + b, 0) / n;
    const volStd = Math.sqrt(volArr.reduce((s, v) => s + (v - volMean) ** 2, 0) / n) || 0.2;
    for (let i = 0; i < n; i++) {
      obs[i] = [ddArr[i], (volArr[i] - volMean) / volStd * 0.25];
    }

    const K = 3;
    const sortedDd = [...ddArr].sort((a, b) => b - a); // descending: 0 -> most negative
    let mu = [
      [sortedDd[Math.floor(n * 0.15)] || -0.04, -0.08], // Bull: shallow drawdown
      [sortedDd[Math.floor(n * 0.50)] || -0.20,  0.00], // Chop: moderate drawdown
      [sortedDd[Math.floor(n * 0.85)] || -0.45,  0.14]  // Bear: deep drawdown + higher vol
    ];
    let vars = [
      [0.012, 0.05],
      [0.020, 0.06],
      [0.035, 0.09]
    ];
    let pi = [1 / 3, 1 / 3, 1 / 3];
    let A = [
      [0.94, 0.045, 0.015],
      [0.035, 0.93, 0.035],
      [0.015, 0.045, 0.94]
    ];

    const gauss2D = (x, m, v) => {
      const v0 = Math.max(v[0], 0.0012);
      const v1 = Math.max(v[1], 0.006);
      const e0 = -0.5 * ((x[0] - m[0]) ** 2) / v0;
      const e1 = -0.5 * ((x[1] - m[1]) ** 2) / v1;
      const norm = 2 * Math.PI * Math.sqrt(v0 * v1);
      return Math.max(Math.exp(clamp(e0 + e1, -60, 0)) / norm, 1e-30);
    };

    const B = Array.from({ length: n }, () => new Float64Array(K));
    const alpha = Array.from({ length: n }, () => new Float64Array(K));
    const beta = Array.from({ length: n }, () => new Float64Array(K));
    const scale = new Float64Array(n);
    const gamma = Array.from({ length: n }, () => new Float64Array(K));

    // Baum-Welch EM (18 iterations)
    const MAX_ITER = 18;
    for (let iter = 0; iter < MAX_ITER; iter++) {
      // Emissions
      for (let t = 0; t < n; t++) {
        for (let k = 0; k < K; k++) B[t][k] = gauss2D(obs[t], mu[k], vars[k]);
      }

      // Scaled Forward pass
      let c0 = 0;
      for (let k = 0; k < K; k++) {
        alpha[0][k] = pi[k] * B[0][k];
        c0 += alpha[0][k];
      }
      scale[0] = c0 > 0 ? 1 / c0 : 1;
      for (let k = 0; k < K; k++) alpha[0][k] *= scale[0];

      for (let t = 1; t < n; t++) {
        let ct = 0;
        for (let j = 0; j < K; j++) {
          let sum = 0;
          for (let i = 0; i < K; i++) sum += alpha[t - 1][i] * A[i][j];
          alpha[t][j] = sum * B[t][j];
          ct += alpha[t][j];
        }
        scale[t] = ct > 0 ? 1 / ct : 1;
        for (let j = 0; j < K; j++) alpha[t][j] *= scale[t];
      }

      // Scaled Backward pass
      for (let k = 0; k < K; k++) beta[n - 1][k] = scale[n - 1];
      for (let t = n - 2; t >= 0; t--) {
        for (let i = 0; i < K; i++) {
          let sum = 0;
          for (let j = 0; j < K; j++) sum += A[i][j] * B[t + 1][j] * beta[t + 1][j];
          beta[t][i] = sum * scale[t];
        }
      }

      // Responsibilities & transition counts
      const xiSum = [
        [1e-3, 1e-3, 1e-3],
        [1e-3, 1e-3, 1e-3],
        [1e-3, 1e-3, 1e-3]
      ];
      const gammaSum = new Float64Array(K);
      const gammaSumNoLast = new Float64Array(K);

      for (let t = 0; t < n; t++) {
        let gNorm = 0;
        for (let k = 0; k < K; k++) {
          gamma[t][k] = alpha[t][k] * beta[t][k];
          gNorm += gamma[t][k];
        }
        gNorm = gNorm > 0 ? gNorm : 1;
        for (let k = 0; k < K; k++) {
          gamma[t][k] /= gNorm;
          gammaSum[k] += gamma[t][k];
          if (t < n - 1) gammaSumNoLast[k] += gamma[t][k];
        }

        if (t < n - 1) {
          let xiNorm = 0;
          const tmp = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
          for (let i = 0; i < K; i++) {
            for (let j = 0; j < K; j++) {
              tmp[i][j] = alpha[t][i] * A[i][j] * B[t + 1][j] * beta[t + 1][j];
              xiNorm += tmp[i][j];
            }
          }
          if (xiNorm > 0) {
            for (let i = 0; i < K; i++) {
              for (let j = 0; j < K; j++) xiSum[i][j] += tmp[i][j] / xiNorm;
            }
          }
        }
      }

      // M-step
      for (let k = 0; k < K; k++) pi[k] = clamp(gamma[0][k], 0.01, 0.98);
      const piTot = pi[0] + pi[1] + pi[2];
      for (let k = 0; k < K; k++) pi[k] /= piTot;

      for (let i = 0; i < K; i++) {
        let rowSum = 0;
        for (let j = 0; j < K; j++) {
          A[i][j] = xiSum[i][j] / (gammaSumNoLast[i] + 3e-3);
          rowSum += A[i][j];
        }
        for (let j = 0; j < K; j++) A[i][j] /= (rowSum || 1);
      }

      for (let k = 0; k < K; k++) {
        const denom = gammaSum[k] + 1e-6;
        let m0 = 0, m1 = 0;
        for (let t = 0; t < n; t++) {
          m0 += gamma[t][k] * obs[t][0];
          m1 += gamma[t][k] * obs[t][1];
        }
        mu[k] = [m0 / denom, m1 / denom];

        let v0 = 0, v1 = 0;
        for (let t = 0; t < n; t++) {
          v0 += gamma[t][k] * (obs[t][0] - mu[k][0]) ** 2;
          v1 += gamma[t][k] * (obs[t][1] - mu[k][1]) ** 2;
        }
        vars[k] = [Math.max(v0 / denom, 0.0015), Math.max(v1 / denom, 0.008)];
      }
    }

    // Reorder latent states by mean drawdown descending: 0 = BULL, 1 = CHOP, 2 = BEAR
    const order = [0, 1, 2].sort((a, b) => mu[b][0] - mu[a][0]);
    const sortedA = [0, 1, 2].map(i => [0, 1, 2].map(j => A[order[i]][order[j]]));
    const sortedMu = order.map(k => mu[k]);
    const sortedVars = order.map(k => vars[k]);

    // Final strictly causal Forward-only filtering P(z_t = k | y_{1:t})
    const series = new Array(n);
    const labels = ['BULL', 'CHOP', 'BEAR'];

    for (let t = 0; t < n; t++) {
      const bProb = alpha[t][order[0]];
      const cProb = alpha[t][order[1]];
      const rProb = alpha[t][order[2]];
      const norm = bProb + cProb + rProb || 1;
      const bullProb = bProb / norm;
      const chopProb = cProb / norm;
      const bearProb = rProb / norm;
      const bestIdx = bullProb >= chopProb && bullProb >= bearProb ? 0 : chopProb >= bearProb ? 1 : 2;
      series[t] = {
        bullProb,
        chopProb,
        bearProb,
        state: labels[bestIdx]
      };
    }

    const last = series[n - 1];
    const activeIdx = labels.indexOf(last.state);
    const stayProb = sortedA[activeIdx][activeIdx];
    const expectedDurationBars = stayProb < 0.999 ? Math.round(1 / (1 - stayProb)) : 999;

    const stateStats = labels.map((name, idx) => ({
      name,
      meanDrawdownPct: (Math.exp(sortedMu[idx][0]) - 1) * 100,
      meanVolAnnPct: (volMean + (sortedMu[idx][1] / 0.25) * volStd) * 100,
      stayProb: sortedA[idx][idx]
    }));

    return {
      series,
      current: {
        ...last,
        stayProb,
        expectedDurationBars,
        unit: barsPerYear <= 60 ? 'wks' : 'days'
      },
      transitionMatrix: sortedA,
      stateLabels: labels,
      stateStats
    };
  };

  // ============================================
  // 2. BOLLERSLEV GARCH(1,1) CONDITIONAL VOLATILITY (QMLE)
  // ============================================

  const fitGarch11 = (data, barsPerYear = 365, forecastHorizon = 21) => {
    const n = data.length;
    if (n < 60) return null;

    const rets = [];
    for (let i = 1; i < n; i++) {
      if (data[i - 1].close > 0 && data[i].close > 0) {
        rets.push(Math.log(data[i].close / data[i - 1].close));
      } else {
        rets.push(0);
      }
    }

    const m = rets.length;
    const meanR = rets.reduce((a, b) => a + b, 0) / m;
    const eps2 = rets.map(r => (r - meanR) ** 2);
    const sampleVar = eps2.reduce((a, b) => a + b, 0) / m || 0.001;

    const evalLogLik = (alpha, beta) => {
      if (alpha <= 0.005 || beta <= 0.1 || alpha + beta >= 0.994) return -Infinity;
      const omega = sampleVar * (1 - alpha - beta);
      let h = sampleVar;
      let ll = 0;
      for (let i = 0; i < m; i++) {
        h = omega + alpha * (i > 0 ? eps2[i - 1] : sampleVar) + beta * h;
        if (h <= 1e-12) return -Infinity;
        ll += -0.5 * (Math.log(h) + eps2[i] / h);
      }
      return ll;
    };

    // Coarse grid search over stationary region
    let bestAlpha = 0.07;
    let bestBeta = 0.89;
    let bestLL = evalLogLik(bestAlpha, bestBeta);

    for (let a = 0.02; a <= 0.24; a += 0.02) {
      for (let b = 0.65; b <= 0.95; b += 0.025) {
        if (a + b >= 0.992) continue;
        const ll = evalLogLik(a, b);
        if (ll > bestLL) {
          bestLL = ll;
          bestAlpha = a;
          bestBeta = b;
        }
      }
    }

    // Two-pass fine coordinate refinement
    for (const step of [0.008, 0.002]) {
      let improved = true;
      let guard = 0;
      while (improved && guard < 18) {
        improved = false;
        guard++;
        const dirs = [[step, 0], [-step, 0], [0, step], [0, -step], [step, -step], [-step, step]];
        for (const [da, db] of dirs) {
          const na = bestAlpha + da;
          const nb = bestBeta + db;
          const ll = evalLogLik(na, nb);
          if (ll > bestLL) {
            bestLL = ll;
            bestAlpha = na;
            bestBeta = nb;
            improved = true;
          }
        }
      }
    }

    const persistence = bestAlpha + bestBeta;
    const omega = sampleVar * (1 - persistence);
    const volSeriesAnn = new Array(n).fill(Math.sqrt(sampleVar * barsPerYear));
    let h = sampleVar;

    for (let i = 0; i < m; i++) {
      h = omega + bestAlpha * (i > 0 ? eps2[i - 1] : sampleVar) + bestBeta * h;
      volSeriesAnn[i + 1] = Math.sqrt(h * barsPerYear);
    }

    // 1-step ahead conditional variance
    const nextVar = omega + bestAlpha * eps2[m - 1] + bestBeta * h;
    const currentVolAnn = Math.sqrt(nextVar * barsPerYear);
    const longRunVolAnn = Math.sqrt(sampleVar * barsPerYear);
    const volRatio = longRunVolAnn > 0 ? currentVolAnn / longRunVolAnn : 1;
    const halfLifeBars = persistence < 0.999 ? Math.log(0.5) / Math.log(persistence) : 999;

    // Multi-step analytical variance forecast for forecastHorizon bars
    let cumVar = 0;
    for (let step = 0; step < forecastHorizon; step++) {
      const hStep = sampleVar + Math.pow(persistence, step) * (nextVar - sampleVar);
      cumVar += hStep;
    }
    const sigmaCum = Math.sqrt(cumVar);
    const spot = data[n - 1].close;

    let volRegime = 'Normal';
    if (volRatio >= 1.35) volRegime = 'Stress Vol';
    else if (volRatio >= 1.12) volRegime = 'Elevated';
    else if (volRatio <= 0.78) volRegime = 'Compressed';

    return {
      alpha: bestAlpha,
      beta: bestBeta,
      omega,
      persistence,
      halfLifeBars,
      currentVolAnn,
      longRunVolAnn,
      volRatio,
      volRegime,
      volSeriesAnn,
      cone: {
        horizonBars: forecastHorizon,
        sigmaCum,
        upper1s: spot * Math.exp(sigmaCum),
        lower1s: spot * Math.exp(-sigmaCum),
        upper2s: spot * Math.exp(2 * sigmaCum),
        lower2s: spot * Math.exp(-2 * sigmaCum),
        var95Pct: (1 - Math.exp(-1.645 * sigmaCum)) * 100
      }
    };
  };

  // ============================================
  // SHARED FEATURE MATRIX (10 CORE + 6 LAGGED FEATURES)
  // ============================================

  const FEATURE_NAMES = [
    'Mom 5',
    'Mom 20',
    'MA50 Dist',
    'MA200 Dist',
    'RSI (14)',
    'MACD Norm',
    'ADX (14)',
    'GARCH Vol',
    'Drawdown',
    'F&G Z-Score'
  ];

  const buildFeaturePack = (data, indicators, garch, barsPerYear = 365) => {
    const n = data.length;
    const peakWin = barsPerYear <= 60 ? 52 : 180;
    const rawCore = new Array(n);

    for (let i = 0; i < n; i++) {
      const c = data[i].close;
      const ret5 = i >= 5 && data[i - 5].close > 0 ? Math.log(c / data[i - 5].close) : 0;
      const ret20 = i >= 20 && data[i - 20].close > 0 ? Math.log(c / data[i - 20].close) : 0;

      const ma50 = indicators.smaMid[i];
      const ma200 = indicators.smaSlow[i];
      const ma50Dist = Number.isFinite(ma50) && ma50 > 0 ? (c - ma50) / ma50 : 0;
      const ma200Dist = Number.isFinite(ma200) && ma200 > 0 ? (c - ma200) / ma200 : ma50Dist;

      const rsiNorm = ((indicators.rsi[i] ?? 50) - 50) / 50;
      const macdNorm = c > 0 ? (indicators.macd[i]?.histogram ?? 0) / c * 100 : 0;
      const adxNorm = ((indicators.adx[i] ?? 20) - 25) / 25;
      const volAnn = garch?.volSeriesAnn?.[i] ?? 0.6;

      const pStart = Math.max(0, i - peakWin + 1);
      let rollMax = data[i].high;
      for (let j = pStart; j <= i; j++) {
        if (data[j].high > rollMax) rollMax = data[j].high;
      }
      const dd = rollMax > 0 ? Math.log(c / rollMax) : 0;
      const fgZ = Number.isFinite(data[i].fearGreedZ) ? clamp(data[i].fearGreedZ, -3, 3) : 0;

      rawCore[i] = [ret5, ret20, ma50Dist, ma200Dist, rsiNorm, macdNorm, adxNorm, volAnn, dd, fgZ];
    }

    // Build 16D temporal sequence vector (10 current + 6 lagged changes from t-5 & t-10) for TF.js Neural Net
    const rawSeq = new Array(n);
    for (let i = 0; i < n; i++) {
      const cur = rawCore[i];
      const prev5 = rawCore[Math.max(0, i - 5)];
      const prev10 = rawCore[Math.max(0, i - 10)];
      rawSeq[i] = cur.concat([
        cur[0] - prev5[0],   // mom acceleration 5
        cur[1] - prev10[1],  // mom acceleration 20
        cur[4] - prev5[4],   // RSI slope
        cur[5] - prev5[5],   // MACD histogram delta
        cur[7] - prev10[7],  // Vol expansion delta
        cur[8] - prev10[8]   // Drawdown recovery slope
      ]);
    }

    const closes = data.map(d => d.close);
    return {
      n,
      barsPerYear,
      closes,
      rawCore,
      rawSeq,
      featureNames: FEATURE_NAMES
    };
  };

  // ============================================
  // 3. XGBOOST-STYLE GRADIENT BOOSTED DECISION TREES
  //    Second-Order Newton Boosting + Strict Walk-Forward OOS
  // ============================================

  const trainXGBoostModel = (X, y, opts = {}) => {
    const numTrees = opts.numTrees || 28;
    const lr = opts.lr || 0.08;
    const lambda = opts.lambda || 3.5;
    const gamma = opts.gamma || 0.08;
    const minChildWeight = opts.minChildWeight || 6;

    const N = X.length;
    const F = X[0].length;
    const posRate = clamp(y.reduce((a, b) => a + b, 0) / (N || 1), 0.05, 0.95);
    const baseScore = Math.log(posRate / (1 - posRate));
    const preds = new Float64Array(N).fill(baseScore);
    const gainImportance = new Float64Array(F);
    const trees = [];

    // Precompute 8 quantile split candidates per feature for fast exact histogram splits
    const thresholds = Array.from({ length: F }, (_, f) => {
      const col = new Float64Array(N);
      for (let i = 0; i < N; i++) col[i] = X[i][f];
      col.sort();
      const cand = [];
      for (let q = 1; q <= 8; q++) {
        const val = col[Math.floor((q * N) / 9)];
        if (!cand.length || val > cand[cand.length - 1] + 1e-9) cand.push(val);
      }
      return cand;
    });

    const fitNode = (indices, g, h, depth) => {
      let G = 0, H = 0;
      for (let k = 0; k < indices.length; k++) {
        const idx = indices[k];
        G += g[idx];
        H += h[idx];
      }
      const leafWeight = -G / (H + lambda);
      if (depth === 0 || indices.length < minChildWeight * 2) {
        return { leaf: true, val: clamp(leafWeight, -2.5, 2.5) };
      }

      const parentScore = (G * G) / (H + lambda);
      let bestGain = 0;
      let bestFeat = -1;
      let bestThr = 0;

      for (let f = 0; f < F; f++) {
        const cands = thresholds[f];
        for (let c = 0; c < cands.length; c++) {
          const thr = cands[c];
          let GL = 0, HL = 0, cntL = 0;
          for (let k = 0; k < indices.length; k++) {
            const idx = indices[k];
            if (X[idx][f] <= thr) {
              GL += g[idx];
              HL += h[idx];
              cntL++;
            }
          }
          const cntR = indices.length - cntL;
          if (cntL < minChildWeight || cntR < minChildWeight) continue;
          const GR = G - GL;
          const HR = H - HL;
          const gain = 0.5 * ((GL * GL) / (HL + lambda) + (GR * GR) / (HR + lambda) - parentScore) - gamma;
          if (gain > bestGain) {
            bestGain = gain;
            bestFeat = f;
            bestThr = thr;
          }
        }
      }

      if (bestFeat === -1 || bestGain <= 0) {
        return { leaf: true, val: clamp(leafWeight, -2.5, 2.5) };
      }

      gainImportance[bestFeat] += bestGain;
      const leftIdx = [];
      const rightIdx = [];
      for (let k = 0; k < indices.length; k++) {
        const idx = indices[k];
        if (X[idx][bestFeat] <= bestThr) leftIdx.push(idx);
        else rightIdx.push(idx);
      }

      return {
        leaf: false,
        feat: bestFeat,
        thr: bestThr,
        left: fitNode(leftIdx, g, h, depth - 1),
        right: fitNode(rightIdx, g, h, depth - 1)
      };
    };

    const evalTree = (node, x) => {
      let cur = node;
      while (!cur.leaf) cur = x[cur.feat] <= cur.thr ? cur.left : cur.right;
      return cur.val;
    };

    const allIndices = Array.from({ length: N }, (_, i) => i);
    const g = new Float64Array(N);
    const h = new Float64Array(N);

    for (let t = 0; t < numTrees; t++) {
      for (let i = 0; i < N; i++) {
        const p = sigmoid(preds[i]);
        g[i] = p - y[i];
        h[i] = Math.max(p * (1 - p), 0.01);
      }
      const tree = fitNode(allIndices, g, h, 2);
      trees.push(tree);
      for (let i = 0; i < N; i++) {
        preds[i] += lr * evalTree(tree, X[i]);
      }
    }

    const predictProb = (x) => {
      let s = baseScore;
      for (let t = 0; t < trees.length; t++) s += lr * evalTree(trees[t], x);
      return sigmoid(s);
    };

    return { predictProb, gainImportance };
  };

  const fitWalkForwardGBDT = (pack, horizon) => {
    const { n, closes, rawCore, featureNames, barsPerYear } = pack;
    const startIdx = Math.min(barsPerYear <= 60 ? 55 : 210, Math.floor(n * 0.25));
    const maxLabeled = n - horizon;
    if (maxLabeled - startIdx < 80) return null;

    // Build labeled dataset (strictly forward horizon H return > 0)
    const XAll = [];
    const yAll = [];
    const fwdRets = [];
    for (let i = startIdx; i < maxLabeled; i++) {
      const fwd = closes[i] > 0 ? (closes[i + horizon] - closes[i]) / closes[i] : 0;
      XAll.push(rawCore[i]);
      yAll.push(fwd > 0 ? 1 : 0);
      fwdRets.push(fwd);
    }

    const M = XAll.length;
    const oosStart = Math.floor(M * 0.65);
    const folds = 4;
    const foldSize = Math.max(12, Math.floor((M - oosStart) / folds));

    const oosY = [];
    const oosP = [];
    const stratPeriodRets = [];

    for (let f = 0; f < folds; f++) {
      const testStart = oosStart + f * foldSize;
      const testEnd = f === folds - 1 ? M : Math.min(M, testStart + foldSize);
      // Embargo gap = horizon bars so zero label overlap leaks into training
      const trainEnd = testStart - horizon;
      if (trainEnd < 50 || testStart >= testEnd) continue;

      const model = trainXGBoostModel(
        XAll.slice(0, trainEnd),
        yAll.slice(0, trainEnd),
        { numTrees: 24, lr: 0.08, lambda: 3.5 }
      );

      for (let i = testStart; i < testEnd; i++) {
        const p = model.predictProb(XAll[i]);
        oosY.push(yAll[i]);
        oosP.push(p);

        // Non-overlapping horizon-stepped OOS strategy return (net 10 bps cost)
        if ((i - testStart) % horizon === 0) {
          const pos = p >= 0.54 ? 1 : p <= 0.46 ? -1 : 0;
          const cost = pos !== 0 ? 0.001 : 0;
          stratPeriodRets.push(pos * fwdRets[i] - cost);
        }
      }
    }

    // Final production model trained on all labeled bars up to T - H
    const finalModel = trainXGBoostModel(XAll, yAll, { numTrees: 32, lr: 0.08, lambda: 3.5 });
    const liveProbUp = finalModel.predictProb(rawCore[n - 1]);

    // OOS metrics
    let hits = 0;
    for (let i = 0; i < oosY.length; i++) {
      if ((oosP[i] >= 0.5 ? 1 : 0) === oosY[i]) hits++;
    }
    const oosAccuracy = oosY.length ? (hits / oosY.length) * 100 : 50;
    const oosAuc = computeRocAuc(oosY, oosP);
    const oosBrier = computeBrier(oosY, oosP);

    let oosSharpe = 0;
    if (stratPeriodRets.length >= 3) {
      const meanP = stratPeriodRets.reduce((a, b) => a + b, 0) / stratPeriodRets.length;
      const varP = stratPeriodRets.reduce((s, r) => s + (r - meanP) ** 2, 0) / stratPeriodRets.length;
      const stdP = Math.sqrt(varP);
      const periodsPerYr = barsPerYear / horizon;
      oosSharpe = stdP > 1e-6 ? (meanP / stdP) * Math.sqrt(periodsPerYr) : 0;
    }

    // Normalize feature importance (XGBoost Gain %)
    const totalGain = finalModel.gainImportance.reduce((a, b) => a + b, 0) || 1;
    const featureImportance = featureNames
      .map((name, idx) => ({
        name,
        pct: (finalModel.gainImportance[idx] / totalGain) * 100
      }))
      .sort((a, b) => b.pct - a.pct);

    return {
      modelName: 'XGBoost-Style GBDT',
      probUp: liveProbUp,
      verdict: probToVerdict(liveProbUp),
      oosAccuracy,
      oosAuc,
      oosBrier,
      oosSharpe: clamp(oosSharpe, -4, 5),
      oosSamples: oosY.length,
      trainSamples: M,
      featureImportance
    };
  };

  // ============================================
  // 4. TENSORFLOW.JS DEEP TEMPORAL NEURAL NETWORK
  //    Regularized Multi-Feature Lagged MLP (Async, Live In-Browser)
  // ============================================

  const trainTfjsNeuralNet = async (pack, horizon, onProgress) => {
    const tf = window.tf;
    if (!tf) {
      return { status: 'unavailable', error: 'TensorFlow.js not loaded' };
    }

    const { n, closes, rawSeq, barsPerYear } = pack;
    const startIdx = Math.min(barsPerYear <= 60 ? 55 : 210, Math.floor(n * 0.25));
    const maxLabeled = n - horizon;
    if (maxLabeled - startIdx < 90) {
      return { status: 'unavailable', error: 'Insufficient history for neural training' };
    }

    const t0 = performance.now();

    // Ensure predictable fast CPU backend (avoids 15-30s headless software-WebGL stalls)
    try {
      if (tf.getBackend() !== 'cpu') {
        await tf.setBackend('cpu');
      }
      await tf.ready();
    } catch (e) {
      await tf.ready();
    }

    const XAll = [];
    const yAll = [];
    for (let i = startIdx; i < maxLabeled; i++) {
      const fwd = closes[i] > 0 ? (closes[i + horizon] - closes[i]) / closes[i] : 0;
      XAll.push(rawSeq[i]);
      yAll.push(fwd > 0 ? 1 : 0);
    }

    const M = XAll.length;
    const F = XAll[0].length;
    const valStart = Math.floor(M * 0.78);
    const trainEnd = Math.max(50, valStart - horizon); // H-bar embargo

    // Fit standardization strictly on training slice (zero data leakage)
    const mean = new Float64Array(F);
    const std = new Float64Array(F);
    for (let f = 0; f < F; f++) {
      let s = 0;
      for (let i = 0; i < trainEnd; i++) s += XAll[i][f];
      mean[f] = s / trainEnd;
      let v = 0;
      for (let i = 0; i < trainEnd; i++) v += (XAll[i][f] - mean[f]) ** 2;
      std[f] = Math.sqrt(v / trainEnd) || 1;
    }

    const normRow = (row) => row.map((v, f) => clamp((v - mean[f]) / std[f], -4, 4));
    const XTrain = XAll.slice(0, trainEnd).map(normRow);
    const yTrain = yAll.slice(0, trainEnd);
    const XVal = XAll.slice(valStart).map(normRow);
    const yVal = yAll.slice(valStart);
    const xLive = normRow(rawSeq[n - 1]);

    const epochs = 16;
    const net = tf.sequential();
    net.add(tf.layers.dense({
      inputShape: [F],
      units: 24,
      activation: 'relu',
      kernelRegularizer: tf.regularizers.l2({ l2: 0.012 })
    }));
    net.add(tf.layers.dropout({ rate: 0.2 }));
    net.add(tf.layers.dense({
      units: 12,
      activation: 'relu',
      kernelRegularizer: tf.regularizers.l2({ l2: 0.012 })
    }));
    net.add(tf.layers.dense({ units: 1, activation: 'sigmoid' }));

    net.compile({
      optimizer: tf.train.adam(0.008),
      loss: 'binaryCrossentropy'
    });

    const xsTrain = tf.tensor2d(XTrain);
    const ysTrain = tf.tensor2d(yTrain, [yTrain.length, 1]);
    const xsVal = tf.tensor2d(XVal);
    const xsLive = tf.tensor2d([xLive]);

    let finalLoss = 0.693;
    try {
      const history = await net.fit(xsTrain, ysTrain, {
        epochs,
        batchSize: 96,
        shuffle: true,
        verbose: 0,
        callbacks: {
          onEpochEnd: async (epoch, logs) => {
            finalLoss = logs?.loss ?? finalLoss;
            if (onProgress && (epoch % 3 === 0 || epoch === epochs - 1)) {
              onProgress({ epoch: epoch + 1, totalEpochs: epochs, loss: finalLoss });
              await tf.nextFrame();
            }
          }
        }
      });

      const losses = history.history.loss || [];
      if (losses.length) finalLoss = losses[losses.length - 1];

      const valPreds = Array.from(net.predict(xsVal).dataSync());
      const liveProbUp = net.predict(xsLive).dataSync()[0];

      let hits = 0;
      for (let i = 0; i < yVal.length; i++) {
        if ((valPreds[i] >= 0.5 ? 1 : 0) === yVal[i]) hits++;
      }

      const oosAccuracy = yVal.length ? (hits / yVal.length) * 100 : 50;
      const oosAuc = computeRocAuc(yVal, valPreds);
      const oosBrier = computeBrier(yVal, valPreds);
      const trainMs = Math.round(performance.now() - t0);

      return {
        status: 'ready',
        modelName: 'TensorFlow.js Temporal Net',
        tfVersion: tf.version?.tfjs || '4.22',
        backend: tf.getBackend(),
        trainMs,
        epochs,
        finalLoss,
        probUp: clamp(liveProbUp, 0.02, 0.98),
        verdict: probToVerdict(liveProbUp),
        oosAccuracy,
        oosAuc,
        oosBrier,
        oosSamples: yVal.length,
        trainSamples: trainEnd
      };
    } finally {
      xsTrain.dispose();
      ysTrain.dispose();
      xsVal.dispose();
      xsLive.dispose();
      net.dispose();
    }
  };

  // ============================================
  // META-ENSEMBLE COMBINER (HMM + GARCH + GBDT + TF.JS)
  // ============================================

  const computeMlEnsemble = ({ gbdt, tfjs, hmm, garch }) => {
    const probs = [];
    let weightedSum = 0;
    let totalW = 0;

    const hmmPrior = hmm?.current
      ? clamp(0.5 + 0.35 * (hmm.current.bullProb - hmm.current.bearProb), 0.15, 0.85)
      : null;

    const hasTfjs = tfjs && tfjs.status === 'ready' && Number.isFinite(tfjs.probUp);

    if (gbdt && Number.isFinite(gbdt.probUp)) {
      const w = hasTfjs ? 0.45 : 0.65;
      weightedSum += gbdt.probUp * w;
      totalW += w;
      probs.push(gbdt.probUp);
    }

    if (hasTfjs) {
      const w = 0.35;
      weightedSum += tfjs.probUp * w;
      totalW += w;
      probs.push(tfjs.probUp);
    }

    if (hmmPrior !== null) {
      const w = hasTfjs ? 0.20 : 0.35;
      weightedSum += hmmPrior * w;
      totalW += w;
      probs.push(hmmPrior);
    }

    const ensembleProb = totalW > 0 ? weightedSum / totalW : 0.5;
    const verdict = probToVerdict(ensembleProb);

    // Measure dispersion across models (low spread = high cross-model agreement)
    let spread = 0;
    if (probs.length >= 2) {
      spread = Math.max(...probs) - Math.min(...probs);
    }
    const agreement = spread <= 0.10 ? 'High Consensus' : spread <= 0.22 ? 'Moderate Split' : 'Model Divergence';

    return {
      probUp: ensembleProb,
      verdict,
      agreement,
      spread,
      hmmPrior,
      activeModels: (gbdt ? 1 : 0) + (hasTfjs ? 1 : 0) + (hmm ? 1 : 0) + (garch ? 1 : 0)
    };
  };

  // Export to namespace
  window.BTC.ml = {
    FEATURE_NAMES,
    fitGaussianHMM,
    fitGarch11,
    buildFeaturePack,
    fitWalkForwardGBDT,
    trainTfjsNeuralNet,
    computeMlEnsemble
  };

})();
