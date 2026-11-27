/**
 * Bitcoin AI Analyst - Main Application
 * Orchestrates 4-horizon (Short 90D, Medium 1Y, Long 3Y, Secular 5Y+ Weekly)
 * Classical TA + Open-Source In-Browser ML (HMM, GARCH, GBDT, TensorFlow.js),
 * pixel-aligned synchronized chart stack, and dual-lens research desk.
 */
(function() {
  'use strict';

  const React = window.React;
  const ReactDOM = window.ReactDOM;
  const { useState, useEffect, useMemo, useCallback, useRef } = React;

  if (!React || !ReactDOM) {
    throw new Error('Missing React/ReactDOM globals.');
  }

  const { config, utils, api, analysis, ml, components } = window.BTC;
  const {
    CHART_GEOMETRY,
    icons,
    recharts,
    MultiTimeframeStrip,
    MainChartOverlay,
    MainChartTooltip,
    AnalystSynthesisPanel,
    FactorAttributionPanel,
    TradePlanPanel,
    DerivativesDeskPanel,
    ClassicalLevelsPanel,
    BacktestAuditPanel,
    MlModelLabPanel
  } = components;

  const {
    Line, Area, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, ReferenceLine, ReferenceArea,
    ComposedChart, Bar, Cell, Customized
  } = recharts;

  const App = () => {
    const [timeframe, setTimeframe] = useState('medium');
    const [chartType, setChartType] = useState('candles');
    const [yScale, setYScale] = useState('linear');
    const [derivMode, setDerivMode] = useState('funding');
    const [hoverIndex, setHoverIndex] = useState(null);

    const [layers, setLayers] = useState({
      structure: true,
      mas: true,
      srFib: true,
      aiChannel: true,
      signals: true,
      vpvr: true
    });

    const [marketData, setMarketData] = useState(null);
    const [weeklyData, setWeeklyData] = useState(null);
    const [dataSources, setDataSources] = useState(null);
    const [marketError, setMarketError] = useState(null);
    const [derivatives, setDerivatives] = useState(null);
    const [fundingRealTime, setFundingRealTime] = useState(null);
    const [perpSnapshot, setPerpSnapshot] = useState(null);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [lastUpdated, setLastUpdated] = useState(null);

    // Per-horizon live TensorFlow.js training state & cache
    const [tfjsByTf, setTfjsByTf] = useState({});
    const tfjsRunIdRef = useRef(0);

    const loadAllData = useCallback(async (isManual = false) => {
      if (isManual) setIsRefreshing(true);
      setMarketError(null);

      try {
        const [marketRes, rtFund, perpSnap] = await Promise.all([
          api.fetchMarketData(),
          api.fetchRealTimeFunding(),
          api.fetchPerpSnapshot()
        ]);

        if (!marketRes || !marketRes.data?.length) {
          setMarketError('Market data unavailable. All spot OHLCV providers failed or rate-limited.');
        } else {
          setMarketData(marketRes.data);
          setWeeklyData(marketRes.weeklyData || null);
          setDataSources(marketRes.sources);
          setLastUpdated(new Date());
          setTfjsByTf({}); // trigger fresh TF.js training on refreshed data
        }

        if (rtFund) setFundingRealTime(rtFund);
        if (perpSnap) setPerpSnapshot(perpSnap);
      } catch (e) {
        console.error('[App] Data load error', e);
        setMarketError('Unexpected error while fetching market datasets.');
      } finally {
        setIsRefreshing(false);
      }

      // Opportunistic non-blocking positioning enrichment
      Promise.all([
        api.fetchBinanceGlobal(),
        api.fetchBinanceTop(),
        api.fetchBybit()
      ]).then(([bGlobal, bTop, byb]) => {
        if (bGlobal && bTop) {
          setDerivatives({ binanceGlobal: bGlobal, binanceTop: bTop, bybit: byb });
        }
      }).catch(() => {});
    }, []);

    useEffect(() => {
      loadAllData(false);

      const refreshLivePerps = async () => {
        try {
          const [rtFund, perpSnap, bGlobal, bTop, byb] = await Promise.all([
            api.fetchRealTimeFunding(),
            api.fetchPerpSnapshot(),
            api.fetchBinanceGlobal(),
            api.fetchBinanceTop(),
            api.fetchBybit()
          ]);
          if (rtFund) setFundingRealTime(rtFund);
          if (perpSnap) setPerpSnapshot(perpSnap);
          if (bGlobal && bTop) setDerivatives({ binanceGlobal: bGlobal, binanceTop: bTop, bybit: byb });
        } catch (e) {
          // silent background refresh
        }
      };

      const interval = setInterval(refreshLivePerps, 60000);
      return () => clearInterval(interval);
    }, [loadAllData]);

    // Precompute shared HMM + GARCH + Feature Matrix once per dataset (Daily and 9Y Weekly)
    const dailyMlCache = useMemo(() => {
      if (!marketData || !marketData.length) return null;
      return analysis.prepareDatasetMl(marketData, 'daily');
    }, [marketData]);

    const weeklyMlCache = useMemo(() => {
      if (!weeklyData || !weeklyData.length) return null;
      return analysis.prepareDatasetMl(weeklyData, 'weekly');
    }, [weeklyData]);

    // Analyze ALL FOUR horizons simultaneously (Short 90D, Medium 1Y, Long 3Y, Secular 5Y+ Weekly)
    const analyses = useMemo(() => {
      if (!marketData || !marketData.length) return null;
      const out = {};
      config.TIMEFRAME_ORDER.forEach((key) => {
        const tfCfg = config.TIMEFRAMES[key];
        const isWeekly = tfCfg.barUnit === 'weekly';
        const dataset = isWeekly ? (weeklyData || marketData) : marketData;
        const mlCache = isWeekly ? weeklyMlCache : dailyMlCache;
        if (!dataset || !dataset.length) return;
        out[key] = analysis.analyzeTimeframe(
          dataset,
          tfCfg,
          derivatives,
          fundingRealTime,
          perpSnapshot,
          mlCache
        );
      });
      return out;
    }, [marketData, weeklyData, dailyMlCache, weeklyMlCache, derivatives, fundingRealTime, perpSnapshot]);

    const active = analyses ? (analyses[timeframe] || analyses.medium) : null;

    // Live asynchronous TensorFlow.js Neural Net training for active horizon
    const runTfjsForHorizon = useCallback((tfKey, analysisObj) => {
      if (!ml || !analysisObj?.mlPack?.featurePack) return;
      const runId = ++tfjsRunIdRef.current;

      setTfjsByTf((prev) => ({
        ...prev,
        [tfKey]: { status: 'training', epoch: 1, totalEpochs: 18, loss: null }
      }));

      setTimeout(async () => {
        try {
          const res = await ml.trainTfjsNeuralNet(
            analysisObj.mlPack.featurePack,
            analysisObj.tfConfig.forecastHorizon,
            (prog) => {
              if (tfjsRunIdRef.current !== runId) return;
              setTfjsByTf((prev) => ({
                ...prev,
                [tfKey]: { status: 'training', ...prog }
              }));
            }
          );
          if (tfjsRunIdRef.current !== runId) return;
          setTfjsByTf((prev) => ({ ...prev, [tfKey]: res }));
        } catch (err) {
          console.warn('[TF.js] training failed', err);
          if (tfjsRunIdRef.current !== runId) return;
          setTfjsByTf((prev) => ({
            ...prev,
            [tfKey]: { status: 'unavailable', error: 'Browser neural training error' }
          }));
        }
      }, 60);
    }, []);

    useEffect(() => {
      if (!active) return;
      const existing = tfjsByTf[timeframe];
      if (!existing) {
        runTfjsForHorizon(timeframe, active);
      }
    }, [active, timeframe, tfjsByTf, runTfjsForHorizon]);

    const handleRetrainTfjs = useCallback(() => {
      if (!active) return;
      runTfjsForHorizon(timeframe, active);
    }, [active, timeframe, runTfjsForHorizon]);

    // Switch horizon & apply smart default scale (Log for 5Y+ Secular, Linear for shorter frames)
    const handleSelectTimeframe = useCallback((tfKey) => {
      setTimeframe(tfKey);
      setHoverIndex(null);
      const tfCfg = config.TIMEFRAMES[tfKey];
      if (tfCfg?.defaultScale) {
        setYScale(tfCfg.defaultScale);
      }
      if (analyses?.[tfKey]) {
        if (tfKey === 'short' && analyses[tfKey].hasPositioningHistory) {
          setDerivMode('positioning');
        } else {
          setDerivMode('funding');
        }
      }
    }, [analyses]);

    const toggleLayer = useCallback((layerKey) => {
      setLayers((prev) => ({ ...prev, [layerKey]: !prev[layerKey] }));
    }, []);

    const handleChartMouseMove = useCallback((state) => {
      if (state && typeof state.activeTooltipIndex === 'number' && state.activeTooltipIndex >= 0) {
        setHoverIndex(state.activeTooltipIndex);
      }
    }, []);

    const handleChartMouseLeave = useCallback(() => {
      setHoverIndex(null);
    }, []);

    // Compute clean positive Y-axis bounds (safe for both Linear and Log scales)
    const priceDomain = useMemo(() => {
      if (!active || !active.data.length) return [1, 100000];
      let minVal = Infinity;
      let maxVal = -Infinity;

      active.data.forEach((d) => {
        if (Number.isFinite(d.low) && d.low > 0) minVal = Math.min(minVal, d.low);
        if (Number.isFinite(d.high) && d.high > 0) maxVal = Math.max(maxVal, d.high);
      });

      if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal <= 0) {
        return [1, 100000];
      }

      if (yScale === 'log') {
        const domainMin = Math.max(500, Math.floor((minVal * 0.85) / 500) * 500);
        const domainMax = Math.ceil((maxVal * 1.15) / 1000) * 1000;
        return [domainMin, domainMax];
      }

      const padLow = minVal * 0.94;
      const padHigh = maxVal * 1.06;
      const roundStep = maxVal > 20000 ? 1000 : 500;
      const domainMin = Math.max(100, Math.floor(padLow / roundStep) * roundStep);
      const domainMax = Math.ceil(padHigh / roundStep) * roundStep;
      return [domainMin, domainMax];
    }, [active, yScale]);

    // Shared explicit date ticks (inset slightly from edges so first/last date labels never clip)
    const sharedXTicks = useMemo(() => {
      if (!active || !active.data.length) return [];
      const arr = active.data;
      const n = arr.length;
      const desired = 6;
      const startIdx = Math.floor(n * 0.06);
      const endIdx = Math.max(startIdx, Math.floor(n * 0.94));
      const ticks = [];
      for (let i = 0; i < desired; i++) {
        const idx = Math.min(n - 1, Math.round(startIdx + (i * (endIdx - startIdx)) / (desired - 1)));
        const d = arr[idx]?.date;
        if (d && !ticks.includes(d)) ticks.push(d);
      }
      return ticks;
    }, [active]);

    if (marketError) {
      return (
        <div className="state-screen">
          <div className="state-card">
            <icons.Alert size={28} />
            <h2>Market Feed Interrupted</h2>
            <p>{marketError}</p>
            <button type="button" className="btn-retry" onClick={() => loadAllData(true)}>
              Retry Connection
            </button>
          </div>
        </div>
      );
    }

    if (!active) {
      return (
        <div className="state-screen">
          <div className="state-card">
            <div className="spinner" aria-hidden="true" />
            <h2>BTC / USD Research Desk</h2>
            <p>Calibrating 4-horizon classical structure, Gaussian HMM, GARCH(1,1), and walk-forward GBDT…</p>
          </div>
        </div>
      );
    }

    const chartData = active.data;
    const lastBar = chartData[chartData.length - 1];
    const displayBar = (hoverIndex !== null && chartData[hoverIndex]) ? chartData[hoverIndex] : lastBar;
    const barChg = displayBar.open > 0 ? (displayBar.close - displayBar.open) / displayBar.open : 0;
    const isBarUp = displayBar.close >= displayBar.open;

    // Masthead spot telemetry always sourced from daily data for exact 24h metrics
    const dailyRef = analyses.medium || active;
    const dailyLast = dailyRef.data[dailyRef.data.length - 1];
    const spotUp = dailyRef.change24hPct >= 0;

    const histBarSize = chartData.length > 600 ? 1.5 : chartData.length > 200 ? 2.4 : 5;
    const maLabels = active.tfConfig.maLabels || { fast: '9E', mid: '50S', slow: '200S' };

    // HMM status badge on hovered/latest bar
    const curHmmState = displayBar.hmmState || 'CHOP';
    const hmmStatusCls = curHmmState === 'BULL' ? 'bull' : curHmmState === 'BEAR' ? 'bear' : 'warn';

    // RSI status badge
    const curRsi = displayBar.rsi;
    const rsiStatus = curRsi >= 70
      ? { text: 'Overbought', cls: 'bear' }
      : curRsi <= 30
        ? { text: 'Oversold', cls: 'bull' }
        : { text: 'Neutral', cls: '' };

    // MACD status badge
    const curMacdHist = displayBar.macdHist;
    const macdStatus = curMacdHist > 0
      ? { text: 'Bullish Impulse', cls: 'bull' }
      : curMacdHist < 0
        ? { text: 'Bearish Impulse', cls: 'bear' }
        : { text: 'Flat', cls: '' };

    // Sentiment Z status badge
    const curFgZ = displayBar.fearGreedZ;
    const sentStatus = Number.isFinite(curFgZ)
      ? (curFgZ <= -1.5
          ? { text: 'Capitulation Zone', cls: 'bull' }
          : curFgZ >= 1.5
            ? { text: 'Euphoria Zone', cls: 'bear' }
            : { text: displayBar.fearGreedClass || 'Balanced', cls: '' })
      : { text: 'No Series', cls: '' };

    const showPositioning = derivMode === 'positioning' && active.hasPositioningHistory;

    const layerDefs = [
      { key: 'structure', label: 'Trendlines & Dow', color: '#1e4b8f' },
      { key: 'mas',       label: `MAs (${maLabels.fast}/${maLabels.mid}/${maLabels.slow})`, color: '#a86408' },
      { key: 'srFib',     label: 'S/R & Fib',        color: '#0d7a59' },
      { key: 'aiChannel', label: active.isWeekly ? 'Power-Law ±2σ' : 'AI ±2σ Channel', color: '#0f627a' },
      { key: 'signals',   label: 'Signals & Plan',   color: '#c23531' },
      { key: 'vpvr',      label: 'Volume Profile',   color: '#4a535e' }
    ];

    const renderPriceTick = ({ x, y, payload }) => {
      const val = payload.value;
      return (
        <text
          x={x + 6}
          y={y}
          dy={3.5}
          textAnchor="start"
          fontSize={10}
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="500"
          fill="#79828d"
        >
          ${Number(val).toLocaleString()}
        </text>
      );
    };

    const renderMainOverlay = (chartProps) => (
      <MainChartOverlay
        {...chartProps}
        data={chartData}
        chartType={chartType}
        layers={layers}
        vp={active.vp}
        vpStats={active.vpStats}
        tradeSetups={active.tradeSetups}
        formation={active.formation}
        patterns={active.patterns}
        smartSupports={active.smartSupports}
        smartResistances={active.smartResistances}
        fib={active.fib}
        halvingMarkers={active.halvingMarkers}
        score={active.score}
      />
    );

    const feedLabel = dataSources
      ? `${dataSources.spot} (1D + 9Y 1W) · ${dataSources.funding} · ${dataSources.sentiment}`
      : 'Live Market Feeds';

    const spanLabel = active.isWeekly
      ? `${active.tfConfig.label} Weekly (${chartData.length}W · ${(chartData.length / 52).toFixed(1)}Y)`
      : `${active.tfConfig.label} Daily (${active.tfConfig.days}D)`;

    return (
      <div className="app-shell">
        {/* MASTHEAD */}
        <header className="masthead">
          <div className="brand-block">
            <h1 className="brand-title">
              <span className="brand-mark">
                <icons.Candles size={15} />
              </span>
              BTC / USD
            </h1>
            <span className="brand-subtitle">Classical Charting × Open-Source ML Desk</span>
          </div>

          <div className="ticker-cluster">
            <div className="spot-readout">
              <span className="spot-price">{utils.formatPrice(dailyRef.current)}</span>
              <span className={`spot-delta ${spotUp ? 'up' : 'down'}`}>
                {utils.formatSignedPct(dailyRef.change24hPct, 2)}
              </span>
            </div>

            <div className="masthead-stats">
              <div className="mh-stat">
                <span className="mh-stat-label">Day Range</span>
                <span className="mh-stat-val">
                  {utils.formatPrice(dailyLast.low)} – {utils.formatPrice(dailyLast.high)}
                </span>
              </div>
              <div className="mh-stat">
                <span className="mh-stat-label">24h Spot Vol</span>
                <span className="mh-stat-val">{utils.formatCompactUsd(dailyLast.volume)}</span>
              </div>
              <div className="mh-stat">
                <span className="mh-stat-label">GARCH Ann Vol</span>
                <span className="mh-stat-val">
                  {active.mlPack?.garch ? `${(active.mlPack.garch.currentVolAnn * 100).toFixed(1)}%` : `${(active.atrPct * 100).toFixed(2)}%`}
                </span>
              </div>
            </div>
          </div>

          <div className="masthead-actions">
            <span className="feed-meta" title={feedLabel}>
              {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : feedLabel}
            </span>
            <button
              id="btn-refresh-data"
              type="button"
              className="btn-icon"
              onClick={() => loadAllData(true)}
              disabled={isRefreshing}
            >
              <icons.Refresh size={13} className={isRefreshing ? 'spin-icon' : ''} />
              {isRefreshing ? 'Refreshing' : 'Refresh'}
            </button>
          </div>
        </header>

        {/* 4-HORIZON MULTI-TIMEFRAME VERDICT STRIP (SHORT / MEDIUM / LONG / SECULAR 5Y+) */}
        <MultiTimeframeStrip
          analyses={analyses}
          activeTimeframe={timeframe}
          onSelect={handleSelectTimeframe}
        />

        {/* MAIN WORKSPACE: 6-PANE ALIGNED CHART STACK + DUAL-LENS RESEARCH RAIL */}
        <main className="workspace-grid">
          <section className="chart-stack-frame" aria-label="Technical Analysis Chart and Aligned Signal Sub-Panes">
            {/* CHART TOOLBAR */}
            <div className="chart-toolbar">
              <div className="chart-toolbar-left">
                <span className="chart-title">{spanLabel}</span>
                <span className="formation-tag">{active.formation.name}</span>
                <span className="regime-tag">
                  {active.regime.replace('_', ' ')} · {active.velocity}
                </span>
                {active.candlePattern && (
                  <span className={`candlestick-badge ${active.candlePattern.bias}`}>
                    {active.candlePattern.name}
                  </span>
                )}
              </div>

              <div className="chart-toolbar-controls">
                <div className="segmented" role="group" aria-label="Chart Series Type">
                  <button
                    id="btn-series-candles"
                    type="button"
                    className={chartType === 'candles' ? 'active' : ''}
                    onClick={() => setChartType('candles')}
                  >
                    Candles
                  </button>
                  <button
                    id="btn-series-line"
                    type="button"
                    className={chartType === 'line' ? 'active' : ''}
                    onClick={() => setChartType('line')}
                  >
                    Line
                  </button>
                </div>

                <div className="segmented" role="group" aria-label="Price Scale">
                  <button
                    id="btn-scale-linear"
                    type="button"
                    className={yScale === 'linear' ? 'active' : ''}
                    onClick={() => setYScale('linear')}
                  >
                    Linear
                  </button>
                  <button
                    id="btn-scale-log"
                    type="button"
                    className={yScale === 'log' ? 'active' : ''}
                    onClick={() => setYScale('log')}
                  >
                    Log
                  </button>
                </div>
              </div>
            </div>

            {/* TA MARKUP LAYER CONTROLS */}
            <div className="ta-layer-bar">
              <div className="ta-toggles">
                <span className="ta-toggle-label">TA Markup</span>
                {layerDefs.map((l) => (
                  <button
                    key={l.key}
                    id={`toggle-layer-${l.key}`}
                    type="button"
                    className={`layer-chip ${layers[l.key] ? 'on' : ''}`}
                    onClick={() => toggleLayer(l.key)}
                    aria-pressed={layers[l.key]}
                  >
                    <span className="chip-swatch" style={{ background: l.color }} />
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            {/* LIVE SYNCHRONIZED OHLCV + MA LEGEND BAR */}
            <div className="ohlc-readout-bar">
              <div className="ohlc-items">
                <span className="ohlc-date">{displayBar.date}</span>
                <span className="ohlc-kv">O<strong>{utils.formatPrice(displayBar.open)}</strong></span>
                <span className="ohlc-kv">H<strong>{utils.formatPrice(displayBar.high)}</strong></span>
                <span className="ohlc-kv">L<strong>{utils.formatPrice(displayBar.low)}</strong></span>
                <span className={`ohlc-kv ${isBarUp ? 'up' : 'down'}`}>
                  C<strong>{utils.formatPrice(displayBar.close)}</strong>
                </span>
                <span className={`ohlc-kv ${isBarUp ? 'up' : 'down'}`}>
                  <strong>{utils.formatSignedPct(barChg, 2)}</strong>
                </span>
                <span className="ohlc-kv">Vol<strong>{utils.formatCompactUsd(displayBar.volume)}</strong></span>
              </div>

              <div className="ma-legend">
                {layers.mas && (
                  <>
                    <span className="ma-legend-item">
                      <span className="legend-line" style={{ background: '#b45309' }} />
                      {maLabels.fast} {utils.formatPrice(displayBar.ema9)}
                    </span>
                    <span className="ma-legend-item">
                      <span className="legend-line" style={{ background: '#1e4b8f' }} />
                      {maLabels.mid} {utils.formatPrice(displayBar.sma50)}
                    </span>
                    <span className="ma-legend-item">
                      <span className="legend-line" style={{ background: '#14171a' }} />
                      {maLabels.slow} {utils.formatPrice(displayBar.sma200)}
                    </span>
                  </>
                )}
                {layers.aiChannel && Number.isFinite(displayBar.trendMid) && (
                  <span className="ma-legend-item">
                    <span className="legend-line dashed" style={{ color: '#0f627a' }} />
                    {active.isWeekly ? 'Power Law' : 'AI Reg'} {utils.formatPrice(displayBar.trendMid)}
                  </span>
                )}
              </div>
            </div>

            {/* PANE 1: MAIN PRICE & CLASSICAL + AI TA MARKUP CHART */}
            <div className="chart-pane" id="pane-main-price">
              <div className="pane-body-main">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="btc-sync"
                    margin={CHART_GEOMETRY.MARGIN_MAIN}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={handleChartMouseLeave}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                    <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                    <YAxis
                      yAxisId="vol"
                      orientation="left"
                      hide
                      domain={[0, (dataMax) => (dataMax || 1) * 5.2]}
                    />
                    <YAxis
                      yAxisId="price"
                      orientation="right"
                      width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                      scale={yScale}
                      domain={priceDomain}
                      allowDataOverflow={true}
                      tick={renderPriceTick}
                      axisLine={{ stroke: '#ece9e1' }}
                      tickLine={false}
                    />
                    <Tooltip
                      content={<MainChartTooltip />}
                      cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                    />

                    {/* Fibonacci Golden Pocket & Guide Lines */}
                    {layers.srFib && active.fib?.goldenPocket && (
                      <ReferenceArea
                        yAxisId="price"
                        y1={active.fib.goldenPocket.low}
                        y2={active.fib.goldenPocket.high}
                        stroke="none"
                        fill="#a86408"
                        fillOpacity={0.075}
                      />
                    )}
                    {layers.srFib && active.fib?.levels?.map((f) => (
                      <ReferenceLine
                        key={`fib-${f.ratio}`}
                        yAxisId="price"
                        y={f.price}
                        stroke="#a86408"
                        strokeDasharray="2 4"
                        strokeWidth={1}
                        strokeOpacity={0.5}
                      />
                    ))}

                    {/* Polarity-Accurate Classical S/R Cluster Lines */}
                    {layers.srFib && active.smartSupports.map((s, i) => (
                      <ReferenceLine
                        key={`sup-${i}`}
                        yAxisId="price"
                        y={s.price}
                        stroke="#0d7a59"
                        strokeDasharray="4 3"
                        strokeWidth={1}
                        strokeOpacity={0.55}
                      />
                    ))}
                    {layers.srFib && active.smartResistances.map((r, i) => (
                      <ReferenceLine
                        key={`res-${i}`}
                        yAxisId="price"
                        y={r.price}
                        stroke="#c23531"
                        strokeDasharray="4 3"
                        strokeWidth={1}
                        strokeOpacity={0.55}
                      />
                    ))}

                    {/* Volume Histogram along bottom 18% (locks Recharts Band X-Scale) */}
                    <Bar
                      yAxisId="vol"
                      dataKey="volume"
                      barSize={histBarSize}
                      isAnimationActive={false}
                    >
                      {chartData.map((entry, idx) => (
                        <Cell
                          key={`v-${idx}`}
                          fill={entry.close >= entry.open ? '#0d7a59' : '#c23531'}
                          fillOpacity={0.18}
                        />
                      ))}
                    </Bar>

                    {/* Custom SVG Overlay: Halvings, AI/Power-Law Band, VPVR+POC, Candles, S/R+Fib Pills, Dow Pivots, Buy/Sell Arrows, Plan */}
                    <Customized component={renderMainOverlay} />

                    {/* AI Robust Log-Regression / Secular Power-Law ±2σ Lines */}
                    {layers.aiChannel && (
                      <>
                        <Line yAxisId="price" type="monotone" dataKey="trendUpper" stroke="#0f627a" strokeWidth={1.15} dot={false} strokeDasharray="4 4" strokeOpacity={0.65} isAnimationActive={false} />
                        <Line yAxisId="price" type="monotone" dataKey="trendMid" stroke="#0f627a" strokeWidth={1.1} dot={false} strokeDasharray="2 4" strokeOpacity={0.5} isAnimationActive={false} />
                        <Line yAxisId="price" type="monotone" dataKey="trendLower" stroke="#0f627a" strokeWidth={1.15} dot={false} strokeDasharray="4 4" strokeOpacity={0.65} isAnimationActive={false} />
                      </>
                    )}

                    {/* Classical Multi-Touch Resistance & Support Trendlines */}
                    {layers.structure && (
                      <>
                        <Line yAxisId="price" type="linear" dataKey="formationRes" stroke="#c23531" strokeWidth={1.8} dot={false} connectNulls strokeOpacity={0.88} isAnimationActive={false} />
                        <Line yAxisId="price" type="linear" dataKey="formationSup" stroke="#0d7a59" strokeWidth={1.8} dot={false} connectNulls strokeOpacity={0.88} isAnimationActive={false} />
                      </>
                    )}

                    {/* Classical Moving Averages (9E/50S/200S Daily OR 21W/50W/200W Weekly) */}
                    {layers.mas && (
                      <>
                        <Line yAxisId="price" type="monotone" dataKey="ema9" stroke="#b45309" strokeWidth={1.15} dot={false} connectNulls strokeOpacity={0.85} isAnimationActive={false} />
                        <Line yAxisId="price" type="monotone" dataKey="sma50" stroke="#1e4b8f" strokeWidth={1.4} dot={false} connectNulls strokeOpacity={0.88} isAnimationActive={false} />
                        <Line yAxisId="price" type="monotone" dataKey="sma200" stroke="#14171a" strokeWidth={1.6} dot={false} connectNulls strokeOpacity={0.82} isAnimationActive={false} />
                      </>
                    )}

                    {/* Close Anchor Line */}
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="close"
                      stroke={chartType === 'line' ? '#14171a' : 'transparent'}
                      strokeWidth={1.7}
                      dot={false}
                      activeDot={{ r: 3.5, fill: '#14171a', stroke: '#ffffff', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* PANE 2 (NEW): MODERN ML — 3-STATE GAUSSIAN HMM CAUSAL REGIME POSTERIOR RIBBON */}
            <div className="chart-pane" id="pane-hmm-regime">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">HMM Latent Regime Posteriors</span>
                  <span className="pane-lens-tag quant">Gaussian HMM</span>
                  <div className="pane-readouts">
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#0d7a59' }} />
                      Bull {displayBar.hmmBullProb}%
                    </span>
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#c59122' }} />
                      Chop {displayBar.hmmChopProb}%
                    </span>
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#c23531' }} />
                      Bear {displayBar.hmmBearProb}%
                    </span>
                  </div>
                </div>
                <span className={`pane-status ${hmmStatusCls}`}>State: {curHmmState}</span>
              </div>

              <div className="pane-body-hmm">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="btc-sync"
                    margin={CHART_GEOMETRY.MARGIN_SUB}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={handleChartMouseLeave}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                    <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                    <YAxis
                      yAxisId="hmm"
                      orientation="right"
                      width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                      domain={[0, 100]}
                      ticks={[0, 50, 100]}
                      axisLine={{ stroke: '#ece9e1' }}
                      tickLine={false}
                      tick={{ fontSize: 9, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={() => null}
                    />
                    {/* Invisible bar locks identical Recharts band X-scale */}
                    <Bar yAxisId="hmm" dataKey="_align" barSize={1} fill="transparent" isAnimationActive={false} />
                    <Area yAxisId="hmm" stackId="hmm" type="monotone" dataKey="hmmBullProb" stroke="none" fill="#0d7a59" fillOpacity={0.55} isAnimationActive={false} />
                    <Area yAxisId="hmm" stackId="hmm" type="monotone" dataKey="hmmChopProb" stroke="none" fill="#d4a02c" fillOpacity={0.48} isAnimationActive={false} />
                    <Area yAxisId="hmm" stackId="hmm" type="monotone" dataKey="hmmBearProb" stroke="none" fill="#c23531" fillOpacity={0.55} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* PANE 3: CLASSICAL MOMENTUM — RSI (14) & ADX (14) */}
            <div className="chart-pane" id="pane-rsi-adx">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">RSI (14) &amp; ADX (14)</span>
                  <span className="pane-lens-tag classical">Classical</span>
                  <div className="pane-readouts">
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#1e4b8f' }} />
                      RSI {Number.isFinite(displayBar.rsi) ? displayBar.rsi.toFixed(1) : '—'}
                    </span>
                    <span className="pane-readout-item">
                      <span className="legend-line dashed" style={{ color: '#a86408' }} />
                      ADX {Number.isFinite(displayBar.adx) ? displayBar.adx.toFixed(1) : '—'}
                    </span>
                  </div>
                </div>
                <span className={`pane-status ${rsiStatus.cls}`}>{rsiStatus.text}</span>
              </div>

              <div className="pane-body-sub">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="btc-sync"
                    margin={CHART_GEOMETRY.MARGIN_SUB}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={handleChartMouseLeave}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                    <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                    <YAxis
                      yAxisId="rsi"
                      orientation="right"
                      width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                      domain={[0, 100]}
                      ticks={[30, 50, 70]}
                      axisLine={{ stroke: '#ece9e1' }}
                      tickLine={false}
                      tick={{ fontSize: 9.5, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                    />
                    <Tooltip cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }} content={() => null} />
                    <Bar yAxisId="rsi" dataKey="_align" barSize={1} fill="transparent" isAnimationActive={false} />
                    <ReferenceArea yAxisId="rsi" y1={30} y2={70} fill="#1e4b8f" fillOpacity={0.035} />
                    <ReferenceLine yAxisId="rsi" y={70} stroke="#c23531" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <ReferenceLine yAxisId="rsi" y={50} stroke="#cbc6ba" strokeDasharray="2 4" strokeOpacity={0.6} />
                    <ReferenceLine yAxisId="rsi" y={30} stroke="#0d7a59" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <Line yAxisId="rsi" type="monotone" dataKey="rsi" stroke="#1e4b8f" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                    <Line yAxisId="rsi" type="monotone" dataKey="adx" stroke="#a86408" strokeWidth={1.15} strokeDasharray="3 2" dot={false} connectNulls isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* PANE 4: CLASSICAL TREND IMPULSE — MACD (12, 26, 9) */}
            <div className="chart-pane" id="pane-macd">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">MACD (12, 26, 9)</span>
                  <span className="pane-lens-tag classical">Classical</span>
                  <div className="pane-readouts">
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#1e4b8f' }} />
                      MACD {Number.isFinite(displayBar.macdLine) ? displayBar.macdLine.toFixed(0) : '—'}
                    </span>
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#a86408' }} />
                      Sig {Number.isFinite(displayBar.macdSignal) ? displayBar.macdSignal.toFixed(0) : '—'}
                    </span>
                    <span className="pane-readout-item">
                      Hist {Number.isFinite(displayBar.macdHist) ? displayBar.macdHist.toFixed(0) : '—'}
                    </span>
                  </div>
                </div>
                <span className={`pane-status ${macdStatus.cls}`}>{macdStatus.text}</span>
              </div>

              <div className="pane-body-sub">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="btc-sync"
                    margin={CHART_GEOMETRY.MARGIN_SUB}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={handleChartMouseLeave}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                    <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                    <YAxis
                      yAxisId="macd"
                      orientation="right"
                      width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                      domain={['auto', 'auto']}
                      tickCount={3}
                      axisLine={{ stroke: '#ece9e1' }}
                      tickLine={false}
                      tick={{ fontSize: 9.5, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0)}
                    />
                    <Tooltip cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }} content={() => null} />
                    <ReferenceLine yAxisId="macd" y={0} stroke="#cbc6ba" strokeDasharray="3 3" />
                    <Bar yAxisId="macd" dataKey="macdHist" barSize={histBarSize} isAnimationActive={false}>
                      {chartData.map((entry, idx) => (
                        <Cell
                          key={`m-${idx}`}
                          fill={entry.macdHist >= 0 ? '#0d7a59' : '#c23531'}
                          fillOpacity={0.55}
                        />
                      ))}
                    </Bar>
                    <Line yAxisId="macd" type="monotone" dataKey="macdLine" stroke="#1e4b8f" strokeWidth={1.3} dot={false} isAnimationActive={false} />
                    <Line yAxisId="macd" type="monotone" dataKey="macdSignal" stroke="#a86408" strokeWidth={1.15} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* PANE 5: DERIVATIVES MICROSTRUCTURE — FUNDING RATE / OI & WHALE L/S */}
            <div className="chart-pane" id="pane-derivatives">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">
                    {showPositioning ? 'Open Interest & Whale L/S' : 'Perpetual Funding Rate (8h Avg)'}
                  </span>
                  <span className="pane-lens-tag quant">Microstructure</span>
                  <div className="pane-readouts">
                    {showPositioning ? (
                      <>
                        <span className="pane-readout-item">
                          <span className="legend-line" style={{ background: '#1e4b8f' }} />
                          Global {Number.isFinite(displayBar.globalLsRatio) ? `${displayBar.globalLsRatio.toFixed(2)}x` : '—'}
                        </span>
                        <span className="pane-readout-item">
                          <span className="legend-line" style={{ background: '#a86408' }} />
                          Whales {Number.isFinite(displayBar.topLsRatio) ? `${displayBar.topLsRatio.toFixed(2)}x` : '—'}
                        </span>
                        <span className="pane-readout-item">
                          OI {utils.formatCompactUsd(displayBar.openInterestUsd)}
                        </span>
                      </>
                    ) : (
                      <span className="pane-readout-item">
                        8h {utils.formatPercent(displayBar.fundingRate, 4)}
                        {(active.isWeekly || active.tfConfig.days > 400) && ' · 12M Deribit Window'}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {active.hasPositioningHistory && (
                    <div className="segmented" role="group" aria-label="Derivatives Sub-Pane Mode">
                      <button
                        type="button"
                        className={!showPositioning ? 'active' : ''}
                        onClick={() => setDerivMode('funding')}
                      >
                        Funding
                      </button>
                      <button
                        type="button"
                        className={showPositioning ? 'active' : ''}
                        onClick={() => setDerivMode('positioning')}
                      >
                        OI &amp; L/S
                      </button>
                    </div>
                  )}
                  <span
                    className={`pane-status ${
                      active.fundingExtreme?.side === 'long'
                        ? 'bear'
                        : active.fundingExtreme?.side === 'short'
                          ? 'bull'
                          : ''
                    }`}
                  >
                    {active.fundingStats ? `${active.fundingStats.percentile.toFixed(0)}th pct · ${active.fundingExtreme.label}` : 'Normal'}
                  </span>
                </div>
              </div>

              <div className="pane-body-sub">
                <ResponsiveContainer width="100%" height="100%">
                  {showPositioning ? (
                    <ComposedChart
                      data={chartData}
                      syncId="btc-sync"
                      margin={CHART_GEOMETRY.MARGIN_SUB}
                      onMouseMove={handleChartMouseMove}
                      onMouseLeave={handleChartMouseLeave}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                      <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                      <YAxis yAxisId="oi" orientation="left" hide domain={['auto', 'auto']} />
                      <YAxis
                        yAxisId="ratio"
                        orientation="right"
                        width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                        domain={[0, 'auto']}
                        tickCount={3}
                        axisLine={{ stroke: '#ece9e1' }}
                        tickLine={false}
                        tick={{ fontSize: 9.5, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                        tickFormatter={(v) => `${v.toFixed(1)}x`}
                      />
                      <Tooltip cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }} content={() => null} />
                      <Bar yAxisId="ratio" dataKey="_align" barSize={1} fill="transparent" isAnimationActive={false} />
                      <Line yAxisId="oi" type="monotone" dataKey="openInterestUsd" stroke="#0d7a59" strokeWidth={1.1} dot={false} strokeOpacity={0.65} connectNulls isAnimationActive={false} />
                      <Line yAxisId="ratio" type="monotone" dataKey="globalLsRatio" stroke="#1e4b8f" strokeWidth={1.3} dot={false} connectNulls isAnimationActive={false} />
                      <Line yAxisId="ratio" type="monotone" dataKey="topLsRatio" stroke="#a86408" strokeWidth={1.3} dot={false} connectNulls isAnimationActive={false} />
                    </ComposedChart>
                  ) : (
                    <ComposedChart
                      data={chartData}
                      syncId="btc-sync"
                      margin={CHART_GEOMETRY.MARGIN_SUB}
                      onMouseMove={handleChartMouseMove}
                      onMouseLeave={handleChartMouseLeave}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                      <XAxis dataKey="date" ticks={sharedXTicks} interval={0} hide padding={{ left: 0, right: 0 }} />
                      <YAxis
                        yAxisId="funding"
                        orientation="right"
                        width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                        domain={['auto', 'auto']}
                        tickCount={3}
                        axisLine={{ stroke: '#ece9e1' }}
                        tickLine={false}
                        tick={{ fontSize: 9.5, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                        tickFormatter={(v) => `${(v * 100).toFixed(2)}%`}
                      />
                      <Tooltip cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }} content={() => null} />
                      <ReferenceLine yAxisId="funding" y={0} stroke="#cbc6ba" strokeDasharray="3 3" />
                      <Bar yAxisId="funding" dataKey="fundingRate" barSize={histBarSize} isAnimationActive={false}>
                        {chartData.map((entry, idx) => (
                          <Cell
                            key={`f-${idx}`}
                            fill={entry.fundingRate > 0 ? '#c23531' : '#0d7a59'}
                            fillOpacity={0.62}
                          />
                        ))}
                      </Bar>
                    </ComposedChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* PANE 6 (BOTTOM): MODERN AI / ALT-DATA SENTIMENT Z-SCORES + SHARED X-AXIS */}
            <div className="chart-pane" id="pane-sentiment-z">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">
                    Sentiment Z-Scores ({active.isWeekly ? '52W Rolling' : '180D Rolling'})
                  </span>
                  <span className="pane-lens-tag quant">AI / Alt-Data</span>
                  <div className="pane-readouts">
                    <span className="pane-readout-item">
                      <span className="legend-line" style={{ background: '#0d7a59' }} />
                      F&amp;G Z {Number.isFinite(displayBar.fearGreedZ) ? displayBar.fearGreedZ.toFixed(2) : '—'}
                      {Number.isFinite(displayBar.fearGreed) ? ` (${displayBar.fearGreed})` : ''}
                    </span>
                    <span className="pane-readout-item">
                      <span className="legend-line dashed" style={{ color: '#0f627a' }} />
                      GT Z {Number.isFinite(displayBar.gtCompositeZ) ? displayBar.gtCompositeZ.toFixed(2) : '—'}
                    </span>
                  </div>
                </div>
                <span className={`pane-status ${sentStatus.cls}`}>{sentStatus.text}</span>
              </div>

              <div className="pane-body-bottom">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="btc-sync"
                    margin={CHART_GEOMETRY.MARGIN_BOTTOM}
                    onMouseMove={handleChartMouseMove}
                    onMouseLeave={handleChartMouseLeave}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#efede6" />
                    <XAxis
                      dataKey="date"
                      ticks={sharedXTicks}
                      minTickGap={28}
                      padding={{ left: 0, right: 0 }}
                      tickFormatter={utils.formatShortDate}
                      axisLine={{ stroke: '#e1ddd4' }}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                    />
                    <YAxis
                      yAxisId="sent"
                      orientation="right"
                      width={CHART_GEOMETRY.Y_AXIS_WIDTH}
                      domain={[-3, 3]}
                      ticks={[-2, 0, 2]}
                      axisLine={{ stroke: '#ece9e1' }}
                      tickLine={false}
                      tick={{ fontSize: 9.5, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                      tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}σ`}
                    />
                    <Tooltip cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }} content={() => null} />
                    <Bar yAxisId="sent" dataKey="_align" barSize={1} fill="transparent" isAnimationActive={false} />
                    <ReferenceLine yAxisId="sent" y={2} stroke="#c23531" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <ReferenceLine yAxisId="sent" y={0} stroke="#cbc6ba" strokeDasharray="3 3" strokeOpacity={0.8} />
                    <ReferenceLine yAxisId="sent" y={-2} stroke="#0d7a59" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <Line yAxisId="sent" type="monotone" dataKey="fearGreedZ" stroke="#0d7a59" strokeWidth={1.55} dot={false} connectNulls isAnimationActive={false} />
                    <Line yAxisId="sent" type="monotone" dataKey="gtCompositeZ" stroke="#0f627a" strokeWidth={1.25} strokeDasharray="3 2" dot={false} connectNulls isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* RIGHT RESEARCH & DECISION RAIL */}
          <aside className="research-rail" aria-label="AI Signal Synthesis and Execution Desk">
            <AnalystSynthesisPanel analysis={active} />
            <FactorAttributionPanel factors={active.factors} regression={active.regression} />
            <TradePlanPanel tradeSetups={active.tradeSetups} />
            <DerivativesDeskPanel
              analysis={active}
              fundingRealTime={fundingRealTime}
              perpSnapshot={perpSnapshot}
            />
          </aside>
        </main>

        {/* FULL-WIDTH OPEN-SOURCE IN-BROWSER ML MODEL LAB */}
        <MlModelLabPanel
          analysis={active}
          tfjsState={tfjsByTf[timeframe]}
          onRetrainTfjs={handleRetrainTfjs}
        />

        {/* BOTTOM ARCHITECTURAL DEEP-DIVE ROW */}
        <section className="deep-grid" aria-label="Classical Levels and Quantitative Backtest">
          <ClassicalLevelsPanel analysis={active} />
          <BacktestAuditPanel backtestStats={active.backtestStats} tfConfig={active.tfConfig} />
        </section>

        <footer className="app-footer">
          <span>Data provenance: {feedLabel}</span>
          <span>Classical charting &amp; client-side open-source ML (HMM, GARCH, GBDT, TensorFlow.js) — research tool, not financial advice.</span>
        </footer>
      </div>
    );
  };

  const rootEl = document.getElementById('root');
  if (rootEl) {
    const root = ReactDOM.createRoot(rootEl);
    root.render(<App />);
  } else {
    console.error('No #root element found');
  }

})();