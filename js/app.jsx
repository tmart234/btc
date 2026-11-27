/**
 * Bitcoin AI Analyst - Main Application
 * Orchestrates multi-timeframe Classical TA + Quantitative AI analysis,
 * pixel-aligned synchronized chart panes, and dual-lens research desk.
 */
(function() {
  'use strict';

  const React = window.React;
  const ReactDOM = window.ReactDOM;
  const { useState, useEffect, useMemo, useCallback } = React;

  if (!React || !ReactDOM) {
    throw new Error('Missing React/ReactDOM globals.');
  }

  const { config, utils, api, analysis, components } = window.BTC;
  const {
    CHART_GEOMETRY,
    icons,
    recharts,
    MultiTimeframeStrip,
    MainChartOverlay,
    MainChartTooltip,
    SubPaneTooltip,
    AnalystSynthesisPanel,
    FactorAttributionPanel,
    TradePlanPanel,
    DerivativesDeskPanel,
    ClassicalLevelsPanel,
    BacktestAuditPanel
  } = components;

  const {
    Line, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, ReferenceLine, ReferenceArea,
    ComposedChart, Bar, Label, Cell, Customized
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
    const [dataSources, setDataSources] = useState(null);
    const [marketError, setMarketError] = useState(null);
    const [derivatives, setDerivatives] = useState(null);
    const [fundingRealTime, setFundingRealTime] = useState(null);
    const [perpSnapshot, setPerpSnapshot] = useState(null);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [lastUpdated, setLastUpdated] = useState(null);

    const loadAllData = useCallback(async (isManual = false) => {
      if (isManual) setIsRefreshing(true);
      setMarketError(null);

      try {
        // Fast direct-CORS feeds (Spot OHLCV, OKX Funding & OI, Deribit Perp, Fear & Greed, Google Trends)
        const [marketRes, rtFund, perpSnap] = await Promise.all([
          api.fetchMarketData(),
          api.fetchRealTimeFunding(),
          api.fetchPerpSnapshot()
        ]);

        if (!marketRes || !marketRes.data?.length) {
          setMarketError('Market data unavailable. All spot OHLCV providers failed or rate-limited.');
        } else {
          setMarketData(marketRes.data);
          setDataSources(marketRes.sources);
          setLastUpdated(new Date());
        }

        if (rtFund) setFundingRealTime(rtFund);
        if (perpSnap) setPerpSnapshot(perpSnap);
      } catch (e) {
        console.error('[App] Data load error', e);
        setMarketError('Unexpected error while fetching market datasets.');
      } finally {
        setIsRefreshing(false);
      }

      // Opportunistic non-blocking positioning enrichment (when regional endpoints permit)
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

    // Analyze ALL THREE horizons simultaneously so Short / Medium / Long verdicts are always visible
    const analyses = useMemo(() => {
      if (!marketData || !marketData.length) return null;
      const out = {};
      config.TIMEFRAME_ORDER.forEach((key) => {
        out[key] = analysis.analyzeTimeframe(
          marketData,
          config.TIMEFRAMES[key],
          derivatives,
          fundingRealTime,
          perpSnapshot
        );
      });
      return out;
    }, [marketData, derivatives, fundingRealTime, perpSnapshot]);

    const active = analyses ? analyses[timeframe] : null;

    // Reset hover & default derivative pane mode cleanly when changing horizon
    const handleSelectTimeframe = useCallback((tfKey) => {
      setTimeframe(tfKey);
      setHoverIndex(null);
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

      const padLow = yScale === 'log' ? minVal * 0.90 : minVal * 0.94;
      const padHigh = yScale === 'log' ? maxVal * 1.10 : maxVal * 1.06;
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
            <p>Calibrating classical structure, log-regression channels, and multi-horizon signals…</p>
          </div>
        </div>
      );
    }

    const chartData = active.data;
    const lastBar = chartData[chartData.length - 1];
    const displayBar = (hoverIndex !== null && chartData[hoverIndex]) ? chartData[hoverIndex] : lastBar;
    const barChg = displayBar.open > 0 ? (displayBar.close - displayBar.open) / displayBar.open : 0;
    const isBarUp = displayBar.close >= displayBar.open;

    // 24h spot metrics from latest daily bar
    const spotUp = active.change24hPct >= 0;
    const histBarSize = chartData.length > 600 ? 1.5 : chartData.length > 200 ? 2.5 : 5;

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
      { key: 'mas',       label: 'MAs (9/50/200)',   color: '#a86408' },
      { key: 'srFib',     label: 'S/R & Fib',        color: '#0d7a59' },
      { key: 'aiChannel', label: 'AI ±2σ Channel',   color: '#0f627a' },
      { key: 'signals',   label: 'Signals & Plan',   color: '#c23531' },
      { key: 'vpvr',      label: 'Volume Profile',   color: '#4a535e' }
    ];

    // Custom right Y-axis tick highlighter for near S/R prices
    const renderPriceTick = ({ x, y, payload }) => {
      const val = payload.value;
      const isNearRes = layers.srFib && active.smartResistances.some(r => Math.abs(r.price - val) / val < 0.018);
      const isNearSup = layers.srFib && active.smartSupports.some(s => Math.abs(s.price - val) / val < 0.018);
      return (
        <text
          x={x + 6}
          y={y}
          dy={3.5}
          textAnchor="start"
          fontSize={10}
          fontFamily="IBM Plex Mono, monospace"
          fontWeight={isNearRes || isNearSup ? '700' : '500'}
          fill={isNearRes ? '#c23531' : isNearSup ? '#0d7a59' : '#79828d'}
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
        score={active.score}
      />
    );

    const feedLabel = dataSources
      ? `${dataSources.spot} · ${dataSources.funding} · ${dataSources.sentiment}`
      : 'Live Market Feeds';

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
            <span className="brand-subtitle">Classical Charting × Quantitative AI Desk</span>
          </div>

          <div className="ticker-cluster">
            <div className="spot-readout">
              <span className="spot-price">{utils.formatPrice(active.current)}</span>
              <span className={`spot-delta ${spotUp ? 'up' : 'down'}`}>
                {utils.formatSignedPct(active.change24hPct, 2)}
              </span>
            </div>

            <div className="masthead-stats">
              <div className="mh-stat">
                <span className="mh-stat-label">Day Range</span>
                <span className="mh-stat-val">
                  {utils.formatPrice(lastBar.low)} – {utils.formatPrice(lastBar.high)}
                </span>
              </div>
              <div className="mh-stat">
                <span className="mh-stat-label">24h Spot Vol</span>
                <span className="mh-stat-val">{utils.formatCompactUsd(lastBar.volume)}</span>
              </div>
              <div className="mh-stat">
                <span className="mh-stat-label">ATR (14)</span>
                <span className="mh-stat-val">{(active.atrPct * 100).toFixed(2)}%</span>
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

        {/* MULTI-TIMEFRAME VERDICT STRIP (SHORT / MEDIUM / LONG — BUY / SELL / HOLD) */}
        <MultiTimeframeStrip
          analyses={analyses}
          activeTimeframe={timeframe}
          onSelect={handleSelectTimeframe}
        />

        {/* MAIN WORKSPACE: ALIGNED CHART STACK + DUAL-LENS RESEARCH RAIL */}
        <main className="workspace-grid">
          <section className="chart-stack-frame" aria-label="Technical Analysis Chart and Aligned Signal Sub-Panes">
            {/* CHART TOOLBAR */}
            <div className="chart-toolbar">
              <div className="chart-toolbar-left">
                <span className="chart-title">
                  {active.tfConfig.label} Daily ({active.tfConfig.days}D)
                </span>
                <span className="formation-tag">{active.formation.name}</span>
                <span className="regime-tag">
                  {active.regime.replace('_', ' ')} · {active.velocity}
                </span>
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
                      9E {utils.formatPrice(displayBar.ema9)}
                    </span>
                    <span className="ma-legend-item">
                      <span className="legend-line" style={{ background: '#1e4b8f' }} />
                      50S {utils.formatPrice(displayBar.sma50)}
                    </span>
                    <span className="ma-legend-item">
                      <span className="legend-line" style={{ background: '#14171a' }} />
                      200S {utils.formatPrice(displayBar.sma200)}
                    </span>
                  </>
                )}
                {layers.aiChannel && Number.isFinite(displayBar.trendMid) && (
                  <span className="ma-legend-item">
                    <span className="legend-line dashed" style={{ color: '#0f627a' }} />
                    AI Reg {utils.formatPrice(displayBar.trendMid)}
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

                    {/* Fibonacci Golden Pocket (0.500 - 0.618) + Retracement Guide Lines (labels rendered collision-free in overlay) */}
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

                    {/* Horizontal Classical S/R Cluster Lines */}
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

                    {/* Volume Histogram along bottom 18% of main chart (also locks Band X-Scale) */}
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

                    {/* Custom SVG Layer: AI Envelope, VPVR + POC, OHLC Candles, Collision-Free S/R & Fib Pills, Dow Pivots, SVG Buy/Sell Arrows, Trade Plan */}
                    <Customized component={renderMainOverlay} />

                    {/* AI Robust Log-Linear Regression ±2σ Channel Lines */}
                    {layers.aiChannel && (
                      <>
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="trendUpper"
                          stroke="#0f627a"
                          strokeWidth={1.15}
                          dot={false}
                          strokeDasharray="4 4"
                          strokeOpacity={0.65}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="trendMid"
                          stroke="#0f627a"
                          strokeWidth={1.1}
                          dot={false}
                          strokeDasharray="2 4"
                          strokeOpacity={0.5}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="trendLower"
                          stroke="#0f627a"
                          strokeWidth={1.15}
                          dot={false}
                          strokeDasharray="4 4"
                          strokeOpacity={0.65}
                          isAnimationActive={false}
                        />
                      </>
                    )}

                    {/* Classical Multi-Touch Resistance & Support Trendlines */}
                    {layers.structure && (
                      <>
                        <Line
                          yAxisId="price"
                          type="linear"
                          dataKey="formationRes"
                          stroke="#c23531"
                          strokeWidth={1.8}
                          dot={false}
                          connectNulls
                          strokeOpacity={0.88}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="price"
                          type="linear"
                          dataKey="formationSup"
                          stroke="#0d7a59"
                          strokeWidth={1.8}
                          dot={false}
                          connectNulls
                          strokeOpacity={0.88}
                          isAnimationActive={false}
                        />
                      </>
                    )}

                    {/* Classical Moving Averages (9 EMA, 50 SMA, 200 SMA) */}
                    {layers.mas && (
                      <>
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="ema9"
                          stroke="#b45309"
                          strokeWidth={1.15}
                          dot={false}
                          connectNulls
                          strokeOpacity={0.85}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="sma50"
                          stroke="#1e4b8f"
                          strokeWidth={1.4}
                          dot={false}
                          connectNulls
                          strokeOpacity={0.88}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="price"
                          type="monotone"
                          dataKey="sma200"
                          stroke="#14171a"
                          strokeWidth={1.55}
                          dot={false}
                          connectNulls
                          strokeOpacity={0.8}
                          isAnimationActive={false}
                        />
                      </>
                    )}

                    {/* Close Price Line (Visible in Line mode, transparent anchor in Candles mode for active hover dot) */}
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

            {/* PANE 2: CLASSICAL MOMENTUM — RSI (14) & ADX (14) */}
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
                    <Tooltip
                      cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={() => null}
                    />
                    {/* Invisible bar locks identical Recharts band scale with main chart */}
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

            {/* PANE 3: CLASSICAL TREND IMPULSE — MACD (12, 26, 9) */}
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
                    <Tooltip
                      cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={() => null}
                    />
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

            {/* PANE 4: DERIVATIVES MICROSTRUCTURE — FUNDING RATE / OI & WHALE L/S */}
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
                      <Tooltip
                        cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                        content={() => null}
                      />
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
                      <Tooltip
                        cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                        content={() => null}
                      />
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

            {/* PANE 5 (BOTTOM): MODERN AI / ALT-DATA SENTIMENT Z-SCORES + SHARED X-AXIS */}
            <div className="chart-pane" id="pane-sentiment-z">
              <div className="pane-header">
                <div className="pane-title-group">
                  <span className="pane-title">Sentiment Z-Scores (180D Rolling)</span>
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
                    <Tooltip
                      cursor={{ stroke: '#9da4ae', strokeWidth: 1, strokeDasharray: '3 3' }}
                      content={() => null}
                    />
                    {/* Invisible bar guarantees exact same band scale as main chart */}
                    <Bar yAxisId="sent" dataKey="_align" barSize={1} fill="transparent" isAnimationActive={false} />
                    <ReferenceLine yAxisId="sent" y={2} stroke="#c23531" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <ReferenceLine yAxisId="sent" y={0} stroke="#cbc6ba" strokeDasharray="3 3" strokeOpacity={0.8} />
                    <ReferenceLine yAxisId="sent" y={-2} stroke="#0d7a59" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <Line
                      yAxisId="sent"
                      type="monotone"
                      dataKey="fearGreedZ"
                      stroke="#0d7a59"
                      strokeWidth={1.55}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="sent"
                      type="monotone"
                      dataKey="gtCompositeZ"
                      stroke="#0f627a"
                      strokeWidth={1.25}
                      strokeDasharray="3 2"
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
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

        {/* BOTTOM ARCHITECTURAL DEEP-DIVE ROW */}
        <section className="deep-grid" aria-label="Classical Levels and Quantitative Backtest">
          <ClassicalLevelsPanel analysis={active} />
          <BacktestAuditPanel backtestStats={active.backtestStats} tfConfig={active.tfConfig} />
        </section>

        <footer className="app-footer">
          <span>Data provenance: {feedLabel}</span>
          <span>Analytical research tool combining classical technical charting and quantitative models — not financial advice.</span>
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