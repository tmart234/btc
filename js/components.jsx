/**
 * Bitcoin AI Analyst - React Components
 * Custom inline SVG icons, precision Candlestick/VPVR/TA chart layers,
 * Multi-Timeframe Verdict cards, and Dual-Lens Classical + AI research panels.
 */
(function() {
  'use strict';

  const React = window.React;
  window.BTC = window.BTC || {};
  const { utils } = window.BTC;

  // Recharts globals
  let Line, LineChart, Area, AreaChart, XAxis, YAxis, CartesianGrid, Tooltip,
    ResponsiveContainer, ReferenceLine, ReferenceArea, ComposedChart, Bar,
    Label, Cell, Customized;

  if (window.Recharts) {
    ({
      Line, LineChart, Area, AreaChart, XAxis, YAxis, CartesianGrid, Tooltip,
      ResponsiveContainer, ReferenceLine, ReferenceArea, ComposedChart, Bar,
      Label, Cell, Customized
    } = window.Recharts);
  } else {
    console.error('Recharts global is missing.');
    const Stub = ({ children }) => <div className="state-card">{children}</div>;
    Line = LineChart = Area = AreaChart = XAxis = YAxis = CartesianGrid = Tooltip =
      ResponsiveContainer = ReferenceLine = ReferenceArea = ComposedChart = Bar =
      Label = Cell = Customized = Stub;
  }

  // Shared geometry constants — guarantees 0.0px vertical alignment across all stacked panes
  const CHART_GEOMETRY = {
    Y_AXIS_WIDTH: 74,
    MARGIN_MAIN:   { top: 14, right: 8, left: 10, bottom: 4 },
    MARGIN_SUB:    { top: 6,  right: 8, left: 10, bottom: 4 },
    MARGIN_BOTTOM: { top: 6,  right: 8, left: 10, bottom: 18 }
  };

  // ============================================
  // CRISP INLINE SVG ICONS (ZERO EMOJIS)
  // ============================================

  const Svg = ({ size = 15, className = '', children }) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );

  const icons = {
    Candles: (p) => (
      <Svg {...p}>
        <path d="M7 4v4m0 8v4" />
        <rect x="5" y="8" width="4" height="8" rx="0.5" fill="currentColor" stroke="none" />
        <path d="M17 3v3m0 10v5" />
        <rect x="15" y="6" width="4" height="10" rx="0.5" />
      </Svg>
    ),
    Refresh: (p) => (
      <Svg {...p}>
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <path d="M21 3v6h-6" />
      </Svg>
    ),
    Compass: (p) => (
      <Svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" />
      </Svg>
    ),
    Cpu: (p) => (
      <Svg {...p}>
        <rect x="6" y="6" width="12" height="12" rx="2" />
        <path d="M9 1v3m6-3v3M9 20v3m6-3v3M1 9h3m-3 6h3m16-6h3m-3 6h3" />
      </Svg>
    ),
    Sliders: (p) => (
      <Svg {...p}>
        <path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3" />
        <path d="M1 14h6m2-6h6m2 8h6" />
      </Svg>
    ),
    Target: (p) => (
      <Svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      </Svg>
    ),
    Pulse: (p) => (
      <Svg {...p}>
        <polyline points="22 12 18 12 15 20 9 4 6 12 2 12" />
      </Svg>
    ),
    Layers: (p) => (
      <Svg {...p}>
        <polygon points="12 2 2 7 12 12 22 7 12 2" />
        <polyline points="2 12 12 17 22 12" />
        <polyline points="2 17 12 22 22 17" />
      </Svg>
    ),
    Alert: (p) => (
      <Svg {...p}>
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </Svg>
    )
  };

  // ============================================
  // MULTI-TIMEFRAME VERDICT STRIP (SHORT / MED / LONG / SECULAR 5Y+)
  // ============================================

  const MultiTimeframeStrip = ({ analyses, activeTimeframe, onSelect }) => {
    const order = ['short', 'medium', 'long', 'secular'].filter((k) => analyses[k]);

    // Consensus summary across all active horizons
    const counts = { BUY: 0, SELL: 0, HOLD: 0 };
    order.forEach((k) => {
      const act = analyses[k]?.tradeSetups?.action || 'HOLD';
      counts[act] = (counts[act] || 0) + 1;
    });

    const total = order.length;
    let consensusText = 'Mixed across horizons';
    if (counts.BUY === total) consensusText = `Full Bullish Alignment (${total}/${total} Buy)`;
    else if (counts.SELL === total) consensusText = `Full Bearish Alignment (${total}/${total} Sell)`;
    else if (counts.HOLD === total) consensusText = 'Neutral / Wait Across All Horizons';
    else {
      const parts = [];
      if (counts.BUY) parts.push(`${counts.BUY} Buy`);
      if (counts.HOLD) parts.push(`${counts.HOLD} Hold`);
      if (counts.SELL) parts.push(`${counts.SELL} Sell`);
      consensusText = parts.join(' · ');
    }

    return (
      <section className="mtf-section" aria-label="Multi-Timeframe Recommendations">
        <div className="mtf-header-row">
          <div className="section-kicker">
            <icons.Compass size={13} />
            Multi-Horizon Recommendations (90D → 5Y+ Secular)
          </div>
          <div className="mtf-consensus">
            <span>Consensus:</span>
            <strong>{consensusText}</strong>
          </div>
        </div>

        <div className="verdict-grid">
          {order.map((key) => {
            const item = analyses[key];
            if (!item) return null;
            const isActive = key === activeTimeframe;
            const action = item.tradeSetups.action;
            const actionClass = action.toLowerCase();
            const score = item.score;
            const scoreClass = score > 0 ? 'pos' : score < 0 ? 'neg' : 'flat';
            const fillPct = Math.min(50, Math.abs(score) / 2);
            const fillLeft = score >= 0 ? 50 : 50 - fillPct;

            const mlProb = item.mlPack?.gbdt?.probUp;
            const hmmState = item.mlPack?.hmm?.current?.state;

            const primaryPlan = action === 'SELL' || (action === 'HOLD' && score < 0)
              ? { side: 'S', ...item.tradeSetups.short }
              : { side: 'L', ...item.tradeSetups.long };

            return (
              <button
                key={key}
                id={`tf-card-${key}`}
                type="button"
                onClick={() => onSelect(key)}
                className={`verdict-card ${isActive ? 'is-active' : ''}`}
                aria-pressed={isActive}
              >
                <div className="verdict-card-top">
                  <div className="tf-heading">
                    <div className="tf-name-row">
                      <span className="tf-name">{item.tfConfig.label}</span>
                      {isActive && <span className="tf-active-tag">Active</span>}
                    </div>
                    <span className="tf-meta">
                      {item.tfConfig.horizonLabel} · {item.tfConfig.maLabel}
                    </span>
                  </div>

                  <div className="rec-badge">
                    <span className={`rec-pill ${actionClass}`}>{action}</span>
                    <span className="rec-qualifier" title={item.tradeSetups.qualifier}>
                      {item.tradeSetups.qualifier}
                    </span>
                  </div>
                </div>

                <div className="score-meter-wrap">
                  <div className="score-meter-head">
                    <span>TA + AI Score</span>
                    <span className={`score-val ${scoreClass}`}>
                      {score > 0 ? `+${score}` : score} / 100
                    </span>
                  </div>
                  <div className="bipolar-track">
                    <div className="bipolar-mid" />
                    <div
                      className={`bipolar-fill ${score >= 0 ? 'bull' : 'bear'}`}
                      style={{ left: `${fillLeft}%`, width: `${fillPct}%` }}
                    />
                  </div>
                </div>

                <div className="verdict-card-foot">
                  <div className="verdict-lens-tags">
                    <span className="lens-mini">
                      <span className="lens-dot classical" />
                      {item.structure.label.replace('Broadening / Volatile', 'Broadening')}
                    </span>
                    <span className="lens-mini">
                      <span className="lens-dot quant" />
                      {hmmState ? `HMM ${hmmState}` : item.regime.replace('_', ' ')}
                      {Number.isFinite(mlProb) ? ` · ML ${(mlProb * 100).toFixed(0)}%↑` : ''}
                    </span>
                  </div>
                  <div className="verdict-rr">
                    {primaryPlan.side} {primaryPlan.rr.toFixed(1)}R
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  // ============================================
  // CUSTOM SVG MAIN CHART OVERLAY
  // (Candlesticks, VPVR + POC, AI ±2σ Band, HH/HL/LH/LL Pivots, SVG Buy/Sell Arrows, Trade Plan)
  // ============================================

  const MainChartOverlay = ({
    xAxisMap,
    yAxisMap,
    offset,
    data,
    chartType,
    layers,
    vp,
    vpStats,
    tradeSetups,
    formation,
    patterns,
    smartSupports,
    smartResistances,
    fib,
    halvingMarkers,
    score
  }) => {
    if (!xAxisMap || !yAxisMap || !offset || !data || !data.length) return null;

    const xAxis = Object.values(xAxisMap)[0];
    const priceAxis = yAxisMap.price || Object.values(yAxisMap)[0];
    if (!xAxis || !priceAxis || !xAxis.scale || !priceAxis.scale) return null;

    const xScale = xAxis.scale;
    const yScale = priceAxis.scale;
    const bw = typeof xScale.bandwidth === 'function' ? xScale.bandwidth() : 0;

    const getX = (dateStr) => {
      const raw = xScale(dateStr);
      if (!Number.isFinite(raw)) return null;
      return raw + bw / 2;
    };

    const getY = (val) => {
      if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) return null;
      const y = yScale(val);
      return Number.isFinite(y) ? y : null;
    };

    const plotLeft = offset.left;
    const plotTop = offset.top;
    const plotWidth = offset.width;
    const plotHeight = offset.height;
    const plotRight = plotLeft + plotWidth;
    const plotBottom = plotTop + plotHeight;

    // Candle width scales smoothly with bar count (90D vs 365D vs 1000D)
    const step = data.length > 1 ? plotWidth / data.length : 6;
    const bodyWidth = Math.max(1.4, Math.min(8.5, step * 0.68));
    const wickStroke = data.length > 500 ? 0.85 : 1.1;

    // 1. AI Robust Log-Regression ±2σ Channel Envelope Polygon
    let channelPolygon = null;
    if (layers.aiChannel) {
      const upperPts = [];
      const lowerPts = [];
      for (let i = 0; i < data.length; i++) {
        const x = getX(data[i].date);
        const yU = getY(data[i].trendUpper);
        const yL = getY(data[i].trendLower);
        if (x !== null && yU !== null && yL !== null) {
          upperPts.push(`${x.toFixed(1)},${yU.toFixed(1)}`);
          lowerPts.unshift(`${x.toFixed(1)},${yL.toFixed(1)}`);
        }
      }
      if (upperPts.length > 2) {
        channelPolygon = upperPts.concat(lowerPts).join(' ');
      }
    }

    // 2. Volume Profile (VPVR) along right edge of plot
    const vpMax = vpStats?.maxVolume || 1;
    const vpMaxWidth = Math.min(88, plotWidth * 0.13);
    const pocY = vpStats?.poc ? getY(vpStats.poc) : null;

    // 3. Active Trade Plan overlay lines (rightmost 22% of plot)
    const showPlan = layers.signals && tradeSetups;
    const isShortBias = tradeSetups?.action === 'SELL' || (tradeSetups?.action === 'HOLD' && score < 0);
    const activeSetup = isShortBias ? tradeSetups?.short : tradeSetups?.long;
    const planStartX = plotLeft + plotWidth * 0.78;

    // 4. Formation trendline end labels
    const lastBar = data[data.length - 1];
    const resEndY = lastBar?.formationRes ? getY(lastBar.formationRes) : null;
    const supEndY = lastBar?.formationSup ? getY(lastBar.formationSup) : null;

    // 5. Collision-free left-edge S/R & Fibonacci level pills
    const leftLabels = [];
    if (layers.srFib) {
      (smartResistances || []).forEach((r, idx) => {
        const y = getY(r.price);
        if (y !== null && y >= plotTop + 6 && y <= plotBottom - 6) {
          leftLabels.push({
            id: `lbl-r-${idx}`,
            rawY: y,
            text: `R${idx + 1} ${utils.formatPrice(r.price)}`,
            color: '#9c2421',
            border: '#efc5c3',
            bg: 'rgba(251, 236, 235, 0.94)',
            priority: 1
          });
        }
      });
      (smartSupports || []).forEach((s, idx) => {
        const y = getY(s.price);
        if (y !== null && y >= plotTop + 6 && y <= plotBottom - 6) {
          leftLabels.push({
            id: `lbl-s-${idx}`,
            rawY: y,
            text: `S${idx + 1} ${utils.formatPrice(s.price)}`,
            color: '#085f44',
            border: '#b7e2d1',
            bg: 'rgba(231, 245, 239, 0.94)',
            priority: 1
          });
        }
      });
      (fib?.levels || []).forEach((f) => {
        const y = getY(f.price);
        if (y !== null && y >= plotTop + 6 && y <= plotBottom - 6) {
          leftLabels.push({
            id: `lbl-fib-${f.ratio}`,
            rawY: y,
            text: `Fib ${f.label} ${utils.formatPrice(f.price)}`,
            color: '#8f5404',
            border: '#ead59c',
            bg: 'rgba(253, 245, 230, 0.94)',
            priority: 2
          });
        }
      });

      // Sort top-to-bottom and resolve overlaps with minimum 16px separation
      leftLabels.sort((a, b) => a.rawY - b.rawY);
      const minGap = 16;
      for (let i = 0; i < leftLabels.length; i++) {
        let y = Math.max(plotTop + 10, Math.min(plotBottom - 10, leftLabels[i].rawY));
        if (i > 0 && y - leftLabels[i - 1].y < minGap) {
          y = leftLabels[i - 1].y + minGap;
        }
        leftLabels[i].y = y;
      }
      // Pull upward if bottom-most pill pushed past plotBottom
      for (let i = leftLabels.length - 1; i >= 0; i--) {
        if (leftLabels[i].y > plotBottom - 10) {
          leftLabels[i].y = plotBottom - 10;
        }
        if (i > 0 && leftLabels[i].y - leftLabels[i - 1].y < minGap) {
          leftLabels[i - 1].y = leftLabels[i].y - minGap;
        }
      }
    }

    const clipId = 'btc-main-plot-clip';

    return (
      <g className="btc-ta-overlay">
        <defs>
          <clipPath id={clipId}>
            <rect x={plotLeft} y={plotTop} width={plotWidth} height={plotHeight} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          {/* AI ±2σ Regression / Power-Law Shaded Envelope */}
          {channelPolygon && (
            <polygon
              points={channelPolygon}
              fill="#0f627a"
              fillOpacity={0.055}
              stroke="none"
            />
          )}

          {/* Bitcoin Halving Cycle Vertical Event Markers (Long 3Y & Secular 5Y+) */}
          {Array.isArray(halvingMarkers) && halvingMarkers.map((ev, idx) => {
            const hx = getX(ev.barDate);
            if (hx === null || hx < plotLeft + 30 || hx > plotRight - 40) return null;
            return (
              <g key={`halv-${idx}`}>
                <line
                  x1={hx}
                  x2={hx}
                  y1={plotTop}
                  y2={plotBottom}
                  stroke="#a86408"
                  strokeWidth={1}
                  strokeDasharray="3 4"
                  strokeOpacity={0.55}
                />
                <rect
                  x={hx - 48}
                  y={plotTop + 4}
                  width={96}
                  height={14}
                  rx={2}
                  fill="rgba(253, 245, 230, 0.94)"
                  stroke="#ead59c"
                  strokeWidth={0.8}
                />
                <text
                  x={hx}
                  y={plotTop + 13.5}
                  textAnchor="middle"
                  fontSize={8}
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="700"
                  fill="#8f5404"
                >
                  {ev.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Right-Edge Volume Profile (VPVR) + POC */}
          {layers.vpvr && Array.isArray(vp) && vp.map((bucket, idx) => {
            const yTop = getY(bucket.priceEnd);
            const yBot = getY(bucket.priceStart);
            if (yTop === null || yBot === null) return null;
            const barH = Math.max(1.5, Math.abs(yBot - yTop) - 1);
            const barW = (bucket.volume / vpMax) * vpMaxWidth;
            const isPoc = vpStats && Math.abs(bucket.mid - vpStats.poc) <= (bucket.priceEnd - bucket.priceStart);
            return (
              <rect
                key={`vp-${idx}`}
                x={plotRight - barW}
                y={Math.min(yTop, yBot)}
                width={barW}
                height={barH}
                fill={isPoc ? '#a86408' : '#1e4b8f'}
                fillOpacity={isPoc ? 0.24 : 0.095}
              />
            );
          })}

          {layers.vpvr && pocY !== null && pocY > plotTop + 10 && pocY < plotBottom - 10 && (
            <g>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={pocY}
                y2={pocY}
                stroke="#a86408"
                strokeWidth={1}
                strokeDasharray="2 4"
                strokeOpacity={0.55}
              />
              <rect
                x={plotRight - 88}
                y={pocY - 8.5}
                width={84}
                height={15}
                rx={2}
                fill="#fdf5e6"
                stroke="#a86408"
                strokeWidth={0.75}
                strokeOpacity={0.75}
              />
              <text
                x={plotRight - 46}
                y={pocY + 2}
                textAnchor="middle"
                fontSize={8.5}
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
                fill="#8f5404"
              >
                POC {utils.formatPrice(vpStats.poc)}
              </text>
            </g>
          )}

          {/* OHLC Candlesticks */}
          {chartType === 'candles' && data.map((d, idx) => {
            const cx = getX(d.date);
            const yO = getY(d.open);
            const yH = getY(d.high);
            const yL = getY(d.low);
            const yC = getY(d.close);
            if (cx === null || yO === null || yH === null || yL === null || yC === null) return null;

            const isUp = d.close >= d.open;
            const fill = isUp ? '#118360' : '#cc3d38';
            const wick = isUp ? '#0b664a' : '#a42b27';
            const topY = Math.min(yO, yC);
            const h = Math.max(1.2, Math.abs(yC - yO));

            return (
              <g key={`c-${idx}`}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={yH}
                  y2={yL}
                  stroke={wick}
                  strokeWidth={wickStroke}
                />
                <rect
                  x={cx - bodyWidth / 2}
                  y={topY}
                  width={bodyWidth}
                  height={h}
                  fill={fill}
                  rx={bodyWidth > 4 ? 0.6 : 0}
                />
              </g>
            );
          })}

          {/* Collision-Free Left-Edge S/R & Fibonacci Pill Labels */}
          {leftLabels.map((lbl) => {
            const pillW = Math.max(66, lbl.text.length * 5.6 + 10);
            return (
              <g key={lbl.id}>
                <rect
                  x={plotLeft + 4}
                  y={lbl.y - 7}
                  width={pillW}
                  height={14}
                  rx={2}
                  fill={lbl.bg}
                  stroke={lbl.border}
                  strokeWidth={0.8}
                />
                <text
                  x={plotLeft + 9}
                  y={lbl.y + 3}
                  textAnchor="start"
                  fontSize={8.5}
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="700"
                  fill={lbl.color}
                >
                  {lbl.text}
                </text>
              </g>
            );
          })}

          {/* Classical Dow Structure Pivot Markers (HH / LH / HL / LL) */}
          {layers.structure && data.map((d, idx) => {
            if (!d.pivotHighTag && !d.pivotLowTag) return null;
            const cx = getX(d.date);
            if (cx === null) return null;

            const elems = [];
            if (d.pivotHighTag) {
              const yH = getY(d.high);
              if (yH !== null && yH > plotTop + 14) {
                const isBullTag = d.pivotHighTag === 'HH';
                const tagColor = isBullTag ? '#0d7a59' : '#c23531';
                elems.push(
                  <g key={`ph-${idx}`}>
                    <circle cx={cx} cy={yH - 2} r={2.4} fill="#ffffff" stroke={tagColor} strokeWidth={1.5} />
                    <rect
                      x={cx - 11}
                      y={yH - 18}
                      width={22}
                      height={12}
                      rx={2}
                      fill="rgba(255,255,255,0.92)"
                      stroke={tagColor}
                      strokeWidth={0.7}
                      strokeOpacity={0.55}
                    />
                    <text
                      x={cx}
                      y={yH - 9.2}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="700"
                      fill={tagColor}
                    >
                      {d.pivotHighTag}
                    </text>
                  </g>
                );
              }
            }
            if (d.pivotLowTag) {
              const yL = getY(d.low);
              if (yL !== null && yL < plotBottom - 16) {
                const isBullTag = d.pivotLowTag === 'HL';
                const tagColor = isBullTag ? '#0d7a59' : '#c23531';
                elems.push(
                  <g key={`pl-${idx}`}>
                    <circle cx={cx} cy={yL + 2} r={2.4} fill="#ffffff" stroke={tagColor} strokeWidth={1.5} />
                    <rect
                      x={cx - 11}
                      y={yL + 6}
                      width={22}
                      height={12}
                      rx={2}
                      fill="rgba(255,255,255,0.92)"
                      stroke={tagColor}
                      strokeWidth={0.7}
                      strokeOpacity={0.55}
                    />
                    <text
                      x={cx}
                      y={yL + 14.8}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="700"
                      fill={tagColor}
                    >
                      {d.pivotLowTag}
                    </text>
                  </g>
                );
              }
            }
            return elems;
          })}

          {/* Trendline Touch Count Badges */}
          {layers.structure && resEndY !== null && resEndY > plotTop + 14 && resEndY < plotBottom - 14 && (
            <g>
              <rect
                x={plotRight - 58}
                y={resEndY - 14}
                width={54}
                height={13}
                rx={2}
                fill="#fbeceb"
                stroke="#c23531"
                strokeWidth={0.7}
              />
              <text
                x={plotRight - 31}
                y={resEndY - 4.8}
                textAnchor="middle"
                fontSize={8}
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="700"
                fill="#9c2421"
              >
                RES · {formation?.resTouches || patterns?.resLine?.touches || 2}T
              </text>
            </g>
          )}

          {layers.structure && supEndY !== null && supEndY > plotTop + 14 && supEndY < plotBottom - 14 && (
            <g>
              <rect
                x={plotRight - 58}
                y={supEndY + 2}
                width={54}
                height={13}
                rx={2}
                fill="#e7f5ef"
                stroke="#0d7a59"
                strokeWidth={0.7}
              />
              <text
                x={plotRight - 31}
                y={supEndY + 11.2}
                textAnchor="middle"
                fontSize={8}
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="700"
                fill="#085f44"
              >
                SUP · {formation?.supTouches || patterns?.supLine?.touches || 2}T
              </text>
            </g>
          )}

          {/* Working Custom SVG Buy / Sell TA Signal Markers */}
          {layers.signals && data.map((d, idx) => {
            if (!d.signalType) return null;
            const cx = getX(d.date);
            if (cx === null) return null;

            if (d.signalType === 'buy') {
              const yL = getY(d.low);
              if (yL === null) return null;
              const tipY = Math.min(plotBottom - 14, yL + 10);
              return (
                <g key={`sig-b-${idx}`}>
                  <polygon
                    points={`${cx},${tipY} ${cx - 5.5},${tipY + 9} ${cx + 5.5},${tipY + 9}`}
                    fill="#0d7a59"
                    stroke="#ffffff"
                    strokeWidth={1.3}
                  />
                </g>
              );
            } else {
              const yH = getY(d.high);
              if (yH === null) return null;
              const tipY = Math.max(plotTop + 14, yH - 10);
              return (
                <g key={`sig-s-${idx}`}>
                  <polygon
                    points={`${cx},${tipY} ${cx - 5.5},${tipY - 9} ${cx + 5.5},${tipY - 9}`}
                    fill="#c23531"
                    stroke="#ffffff"
                    strokeWidth={1.3}
                  />
                </g>
              );
            }
          })}

          {/* Subtle Live Spot Price Hairline across plot */}
          {(() => {
            const ySpotLine = lastBar ? getY(lastBar.close) : null;
            if (ySpotLine === null || ySpotLine < plotTop + 2 || ySpotLine > plotBottom - 2) return null;
            return (
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={ySpotLine}
                y2={ySpotLine}
                stroke="#14171a"
                strokeWidth={0.9}
                strokeDasharray="2 4"
                strokeOpacity={0.32}
              />
            );
          })()}

          {/* Active Trade Plan Target / Stop Guide Lines (Flush-Right, collision-avoided vs. POC/RES/SUP) */}
          {showPlan && activeSetup && (() => {
            const yTarget = getY(activeSetup.target);
            const yStop = getY(activeSetup.stop);
            const targetInRange = yTarget !== null && yTarget > plotTop + 14 && yTarget < plotBottom - 14;
            const stopInRange = yStop !== null && yStop > plotTop + 14 && yStop < plotBottom - 14;
            const targetArrow = yTarget !== null && !targetInRange
              ? (yTarget < plotTop + 14 ? '↑ ' : '↓ ')
              : '';
            const stopArrow = yStop !== null && !stopInRange
              ? (yStop < plotTop + 14 ? '↑ ' : '↓ ')
              : '';

            // Collect occupied right-edge badge centers (POC, RES, SUP) to avoid collisions
            const occupiedYs = [];
            if (layers.vpvr && pocY !== null) occupiedYs.push(pocY);
            if (layers.structure && resEndY !== null) occupiedYs.push(resEndY - 7.5);
            if (layers.structure && supEndY !== null) occupiedYs.push(supEndY + 8.5);

            const nudgeBadgeCenter = (rawY, preferUp) => {
              if (rawY === null) return null;
              let y = Math.max(plotTop + 10, Math.min(plotBottom - 10, rawY));
              for (let pass = 0; pass < 4; pass++) {
                let hit = false;
                for (let k = 0; k < occupiedYs.length; k++) {
                  if (Math.abs(y - occupiedYs[k]) < 15.5) {
                    y = preferUp ? occupiedYs[k] - 16 : occupiedYs[k] + 16;
                    y = Math.max(plotTop + 10, Math.min(plotBottom - 10, y));
                    hit = true;
                  }
                }
                if (!hit) break;
              }
              occupiedYs.push(y);
              return y;
            };

            const badgeW = 84;
            const badgeX = plotRight - badgeW - 4;
            const guideStartX = Math.min(badgeX - 18, plotLeft + plotWidth * 0.84);
            const targetBadgeY = nudgeBadgeCenter(yTarget !== null ? yTarget - 7 : null, true);
            const stopBadgeY = nudgeBadgeCenter(yStop !== null ? yStop + 7 : null, false);

            return (
              <g>
                {targetBadgeY !== null && (
                  <g>
                    {targetInRange && (
                      <line
                        x1={guideStartX}
                        x2={plotRight}
                        y1={yTarget}
                        y2={yTarget}
                        stroke="#0d7a59"
                        strokeWidth={1.2}
                        strokeDasharray="4 2"
                      />
                    )}
                    <rect
                      x={badgeX}
                      y={targetBadgeY - 6.5}
                      width={badgeW}
                      height={13}
                      rx={2}
                      fill="#0d7a59"
                      stroke="#ffffff"
                      strokeWidth={0.7}
                    />
                    <text
                      x={badgeX + badgeW / 2}
                      y={targetBadgeY + 2.7}
                      textAnchor="middle"
                      fontSize={8.2}
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="600"
                      fill="#ffffff"
                    >
                      {targetArrow}TGT {utils.formatPrice(activeSetup.target)}
                    </text>
                  </g>
                )}

                {stopBadgeY !== null && (
                  <g>
                    {stopInRange && (
                      <line
                        x1={guideStartX}
                        x2={plotRight}
                        y1={yStop}
                        y2={yStop}
                        stroke="#c23531"
                        strokeWidth={1.2}
                        strokeDasharray="4 2"
                      />
                    )}
                    <rect
                      x={badgeX}
                      y={stopBadgeY - 6.5}
                      width={badgeW}
                      height={13}
                      rx={2}
                      fill="#c23531"
                      stroke="#ffffff"
                      strokeWidth={0.7}
                    />
                    <text
                      x={badgeX + badgeW / 2}
                      y={stopBadgeY + 2.7}
                      textAnchor="middle"
                      fontSize={8.2}
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="600"
                      fill="#ffffff"
                    >
                      {stopArrow}STP {utils.formatPrice(activeSetup.stop)}
                    </text>
                  </g>
                )}
              </g>
            );
          })()}
        </g>

        {/* Unclipped Right-Axis Live Spot Price Callout Tag */}
        {(() => {
          const ySpot = lastBar ? getY(lastBar.close) : null;
          if (ySpot === null || ySpot < plotTop - 4 || ySpot > plotBottom + 4) return null;
          const clampedSpotY = Math.max(plotTop + 8, Math.min(plotBottom - 8, ySpot));
          return (
            <g className="spot-axis-tag">
              <rect
                x={plotRight + 2}
                y={clampedSpotY - 8.5}
                width={68}
                height={17}
                rx={2.5}
                fill="#14171a"
              />
              <text
                x={plotRight + 36}
                y={clampedSpotY + 3.2}
                textAnchor="middle"
                fontSize={9.5}
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="700"
                fill="#ffffff"
              >
                {utils.formatPrice(lastBar.close)}
              </text>
            </g>
          );
        })()}
      </g>
    );
  };

  // ============================================
  // SYNCHRONIZED TOOLTIPS
  // ============================================

  const MainChartTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0]?.payload;
    if (!d) return null;

    const isUp = d.close >= d.open;
    const chg = d.open > 0 ? (d.close - d.open) / d.open : 0;

    return (
      <div className="chart-tooltip">
        <div className="chart-tooltip-date">
          {d.date} {d.signalType ? `· ${d.signalType.toUpperCase()} (${d.signalLabel})` : ''}
        </div>
        <div className="chart-tooltip-row">
          <span className="chart-tooltip-key">O / H</span>
          <span className="chart-tooltip-val">
            {utils.formatPrice(d.open)} / {utils.formatPrice(d.high)}
          </span>
        </div>
        <div className="chart-tooltip-row">
          <span className="chart-tooltip-key">L / C</span>
          <span className="chart-tooltip-val" style={{ color: isUp ? '#4ade80' : '#f87171' }}>
            {utils.formatPrice(d.low)} / {utils.formatPrice(d.close)} ({utils.formatSignedPct(chg, 1)})
          </span>
        </div>
        <div className="chart-tooltip-row">
          <span className="chart-tooltip-key">Volume</span>
          <span className="chart-tooltip-val">{utils.formatCompactUsd(d.volume)}</span>
        </div>
        {Number.isFinite(d.trendMid) && (
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-key">Reg / Power Fair</span>
            <span className="chart-tooltip-val">{utils.formatPrice(d.trendMid)}</span>
          </div>
        )}
        {d.hmmState && (
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-key">HMM Regime</span>
            <span
              className="chart-tooltip-val"
              style={{
                color: d.hmmState === 'BULL' ? '#4ade80' : d.hmmState === 'BEAR' ? '#f87171' : '#fcd34d'
              }}
            >
              {d.hmmState} ({Math.round(Math.max(d.hmmBullProb, d.hmmChopProb, d.hmmBearProb))}%)
            </span>
          </div>
        )}
        {Number.isFinite(d.garchVolAnn) && (
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-key">GARCH Ann Vol</span>
            <span className="chart-tooltip-val">{(d.garchVolAnn * 100).toFixed(1)}%</span>
          </div>
        )}
        {Number.isFinite(d.formationRes) && (
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-key">Res Line</span>
            <span className="chart-tooltip-val">{utils.formatPrice(d.formationRes)}</span>
          </div>
        )}
        {Number.isFinite(d.formationSup) && (
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-key">Sup Line</span>
            <span className="chart-tooltip-val">{utils.formatPrice(d.formationSup)}</span>
          </div>
        )}
      </div>
    );
  };

  const SubPaneTooltip = ({ active, payload, rowsBuilder }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0]?.payload;
    if (!d) return null;
    const rows = rowsBuilder(d);
    if (!rows.length) return null;

    return (
      <div className="chart-tooltip">
        <div className="chart-tooltip-date">{d.date}</div>
        {rows.map((r, i) => (
          <div key={i} className="chart-tooltip-row">
            <span className="chart-tooltip-key">{r.label}</span>
            <span className="chart-tooltip-val" style={r.color ? { color: r.color } : undefined}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    );
  };

  // ============================================
  // RIGHT RAIL: AI SYNTHESIS BRIEF PANEL
  // ============================================

  const AnalystSynthesisPanel = ({ analysis }) => {
    const { tfConfig, tradeSetups, score, analystBrief, regime, adx } = analysis;
    const action = tradeSetups.action;
    const actionClass = action.toLowerCase();
    const scoreClass = score > 0 ? 'pos' : score < 0 ? 'neg' : 'flat';

    return (
      <article className="panel" aria-label="AI Analyst Synthesis">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Cpu size={13} />
            AI Signal Synthesis
          </h2>
          <span className="panel-meta">{tfConfig.label} · {regime.replace('_', ' ')}</span>
        </div>

        <div className="panel-body">
          <div className="verdict-hero">
            <div className="verdict-hero-left">
              <div className={`verdict-hero-word ${actionClass}`}>{action}</div>
              <div className="verdict-hero-sub">{tradeSetups.qualifier}</div>
            </div>
            <div className="verdict-hero-score">
              <div className={`score-big score-val ${scoreClass}`}>
                {score > 0 ? `+${score}` : score}
              </div>
              <div className="score-caption">ADX {adx.toFixed(0)} · {tradeSetups.conviction}</div>
            </div>
          </div>

          <ul className="thesis-list">
            {analystBrief.map((item, idx) => (
              <li key={idx} className="thesis-item">
                <span className={`thesis-tag ${item.lens}`}>{item.tag}</span>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </article>
    );
  };

  // ============================================
  // RIGHT RAIL: FACTOR ATTRIBUTION (CLASSICAL VS AI)
  // ============================================

  const FactorAttributionPanel = ({ factors, regression }) => {
    const classical = factors.filter(f => f.lens === 'classical');
    const quant = factors.filter(f => f.lens === 'quant');

    const sumClassical = classical.reduce((s, f) => s + f.score, 0);
    const sumQuant = quant.reduce((s, f) => s + f.score, 0);

    const renderRow = (f) => {
      const pct = f.maxWeight > 0 ? Math.min(50, (Math.abs(f.score) / f.maxWeight) * 50) : 0;
      const left = f.score >= 0 ? 50 : 50 - pct;
      const cls = f.score > 0 ? 'pos' : f.score < 0 ? 'neg' : 'flat';
      return (
        <div key={f.id} className="factor-row">
          <span className="factor-name" title={f.label}>{f.label}</span>
          <div className="factor-bar-track">
            <div className="factor-bar-mid" />
            <div
              className={`factor-bar-fill ${f.score >= 0 ? 'pos' : 'neg'}`}
              style={{ left: `${left}%`, width: `${pct}%` }}
            />
          </div>
          <span className={`factor-score ${cls}`}>
            {f.score > 0 ? `+${f.score}` : f.score}
          </span>
        </div>
      );
    };

    return (
      <article className="panel" aria-label="Factor Attribution">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Sliders size={13} />
            Factor Attribution
          </h2>
          <span className="panel-meta">
            Reg R² {(regression.rSquared * 100).toFixed(0)}% · {regression.zDistance >= 0 ? '+' : ''}{regression.zDistance.toFixed(2)}σ
          </span>
        </div>

        <div className="panel-body">
          <div className="factor-group">
            <div className="factor-group-label classical">
              <span>Classical Charting</span>
              <span className="mono">{sumClassical > 0 ? `+${sumClassical}` : sumClassical}</span>
            </div>
            {classical.map(renderRow)}
          </div>

          <div className="factor-group">
            <div className="factor-group-label quant">
              <span>Modern AI &amp; Microstructure</span>
              <span className="mono">{sumQuant > 0 ? `+${sumQuant}` : sumQuant}</span>
            </div>
            {quant.map(renderRow)}
          </div>
        </div>
      </article>
    );
  };

  // ============================================
  // RIGHT RAIL: STRUCTURED TRADE PLAN
  // ============================================

  const TradePlanPanel = ({ tradeSetups }) => {
    const isBuy = tradeSetups.action === 'BUY';
    const isSell = tradeSetups.action === 'SELL';

    const renderPlan = (setup, side, isActive) => {
      const isLong = side === 'long';
      const colClass = isActive
        ? (isLong ? 'active-long' : 'active-short')
        : (isBuy || isSell ? 'dim' : '');

      return (
        <div className={`trade-plan-col ${colClass}`}>
          <div className="tp-head">
            <span className={`tp-dir ${side}`}>{isLong ? 'Long Plan' : 'Short Plan'}</span>
            <span className="tp-rr">{setup.rr.toFixed(1)}R</span>
          </div>
          <div className="tp-rows">
            <div className="tp-row">
              <span className="tp-row-label">Entry</span>
              <span>{utils.formatPrice(setup.entry)}</span>
            </div>
            <div className="tp-row">
              <span className="tp-row-label">Stop</span>
              <span style={{ color: 'var(--bear)' }}>
                {utils.formatPrice(setup.stop)}
              </span>
            </div>
            <div className="tp-row">
              <span className="tp-row-label">Target</span>
              <span style={{ color: 'var(--bull)' }}>
                {utils.formatPrice(setup.target)}
              </span>
            </div>
            <div className="tp-row">
              <span className="tp-row-label">Risk / Rew</span>
              <span style={{ fontSize: 10.5, color: 'var(--ink-secondary)' }}>
                -{(setup.riskPct * 100).toFixed(1)}% / +{(setup.rewardPct * 100).toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="tp-note">Basis: {setup.note}</div>
        </div>
      );
    };

    return (
      <article className="panel" aria-label="Risk-Managed Trade Plans">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Target size={13} />
            Risk-Managed Trade Plan
          </h2>
          <span className="panel-meta">Min Gate ≥ 1.35R</span>
        </div>
        <div className="panel-body">
          <div className="trade-plans-grid">
            {renderPlan(tradeSetups.long, 'long', isBuy)}
            {renderPlan(tradeSetups.short, 'short', isSell)}
          </div>
        </div>
      </article>
    );
  };

  // ============================================
  // RIGHT RAIL: DERIVATIVES & CROWDING DESK
  // ============================================

  const DerivativesDeskPanel = ({ analysis, fundingRealTime, perpSnapshot }) => {
    const { derivatives, derivativesSentiment, fundingStats, fundingExtreme, smartMoneyDelta } = analysis;

    const liveFundingRate = fundingRealTime?.rate ?? fundingStats?.latest ?? null;
    const annualizedFunding = fundingRealTime?.annualized ?? (Number.isFinite(liveFundingRate) ? liveFundingRate * 3 * 365 : null);
    const totalTrackedOi = (perpSnapshot?.okxOiUsd || 0) + (perpSnapshot?.deribitOiUsd || 0);

    return (
      <article className="panel" aria-label="Derivatives and Perpetual Microstructure">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Pulse size={13} />
            Perpetual &amp; Crowding Desk
          </h2>
          <span className="panel-meta">
            {fundingRealTime?.nextTime ? `Settles ${utils.getCountDown(fundingRealTime.nextTime)}` : (fundingRealTime?.source || 'Perp Telemetry')}
          </span>
        </div>

        <div className="panel-body">
          <div className="deriv-metrics-grid">
            <div className="metric-cell">
              <span className="metric-label">8h Funding</span>
              <span className={`metric-value ${liveFundingRate > 0.0002 ? 'bear' : liveFundingRate < 0 ? 'bull' : ''}`}>
                {utils.formatPercent(liveFundingRate, 4)}
              </span>
              <span className="metric-sub">
                Ann: {utils.formatPercent(annualizedFunding, 1)}
              </span>
            </div>

            <div className="metric-cell">
              <span className="metric-label">Crowding Bias</span>
              <span className="metric-value" style={{ fontSize: 12.5, lineHeight: 1.3 }}>
                {derivativesSentiment}
              </span>
              <span className="metric-sub">
                {fundingStats ? `${fundingStats.percentile.toFixed(0)}th pct (${fundingExtreme.label})` : 'Funding normal'}
              </span>
            </div>

            {totalTrackedOi > 0 && (
              <div className="metric-cell">
                <span className="metric-label">OKX + Deribit OI</span>
                <span className="metric-value">{utils.formatCompactUsd(totalTrackedOi)}</span>
                <span className="metric-sub">
                  {perpSnapshot?.okxOiBtc ? `OKX ${(perpSnapshot.okxOiBtc / 1000).toFixed(1)}K BTC` : 'Live perpetual OI'}
                </span>
              </div>
            )}

            {perpSnapshot?.basisPct != null && (
              <div className="metric-cell">
                <span className="metric-label">Perp Mark Basis</span>
                <span className={`metric-value ${perpSnapshot.basisPct > 0 ? 'bull' : perpSnapshot.basisPct < 0 ? 'bear' : ''}`}>
                  {utils.formatSignedPct(perpSnapshot.basisPct, 3)}
                </span>
                <span className="metric-sub">
                  Deribit 24h {utils.formatCompactUsd(perpSnapshot.deribitVol24hUsd)}
                </span>
              </div>
            )}
          </div>

          {/* Historical Funding Percentile Bar */}
          {fundingStats && (
            <div className="ratio-block">
              <div>
                <div className="ratio-row-head">
                  <span>Historical Funding Percentile</span>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {fundingStats.percentile.toFixed(0)}th · Z {fundingStats.zScore.toFixed(2)}
                  </span>
                </div>
                <div className="percentile-bar">
                  <div
                    className="percentile-marker"
                    style={{ left: `${Math.max(2, Math.min(98, fundingStats.percentile))}%` }}
                  />
                </div>
                <div className="ratio-foot">
                  <span>Short Crowded</span>
                  <span>Neutral</span>
                  <span>Long Crowded</span>
                </div>
              </div>
            </div>
          )}

          {/* Whale vs Retail Positioning (when Binance Futures endpoint is reachable) */}
          {derivatives?.binanceGlobal && derivatives?.binanceTop && (
            <div className="ratio-block" style={{ marginTop: 10 }}>
              <div>
                <div className="ratio-row-head">
                  <span>Retail Accounts (Global)</span>
                  <span className="mono">{derivatives.binanceGlobal.ratio.toFixed(2)}x L/S</span>
                </div>
                <div className="ratio-track">
                  <div className="ratio-long" style={{ width: `${(derivatives.binanceGlobal.longPct * 100).toFixed(0)}%` }} />
                  <div className="ratio-short" style={{ width: `${(derivatives.binanceGlobal.shortPct * 100).toFixed(0)}%` }} />
                </div>
                <div className="ratio-foot">
                  <span>{(derivatives.binanceGlobal.longPct * 100).toFixed(0)}% Long</span>
                  <span>{(derivatives.binanceGlobal.shortPct * 100).toFixed(0)}% Short</span>
                </div>
              </div>

              <div>
                <div className="ratio-row-head">
                  <span>Whale Positions (Top 20%)</span>
                  <span className="mono">
                    Δ {Number.isFinite(smartMoneyDelta) ? `${(smartMoneyDelta * 100).toFixed(1)}%` : '—'}
                  </span>
                </div>
                <div className="ratio-track">
                  <div className="ratio-long" style={{ width: `${(derivatives.binanceTop.positions.longPct * 100).toFixed(0)}%` }} />
                  <div className="ratio-short" style={{ width: `${(derivatives.binanceTop.positions.shortPct * 100).toFixed(0)}%` }} />
                </div>
                <div className="ratio-foot">
                  <span>{(derivatives.binanceTop.positions.longPct * 100).toFixed(0)}% Long</span>
                  <span>{(derivatives.binanceTop.positions.shortPct * 100).toFixed(0)}% Short</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  };

  // ============================================
  // BOTTOM LEFT: CLASSICAL LEVELS & STRUCTURE LADDER
  // ============================================

  const ClassicalLevelsPanel = ({ analysis }) => {
    const { current, structure, formation, smartResistances, smartSupports, fib, vpStats } = analysis;

    // Assemble sorted price ladder with resistances, fib levels, POC, spot, and supports
    const rows = [];

    smartResistances.forEach((r, idx) => {
      rows.push({
        id: `res-${idx}`,
        type: 'res',
        tag: `R${idx + 1}`,
        label: `Resistance Cluster (${r.touches}T)`,
        price: r.price,
        strength: Math.min(1, r.volStrength || 0.5)
      });
    });

    smartSupports.forEach((s, idx) => {
      rows.push({
        id: `sup-${idx}`,
        type: 'sup',
        tag: `S${idx + 1}`,
        label: `Support Cluster (${s.touches}T)`,
        price: s.price,
        strength: Math.min(1, s.volStrength || 0.5)
      });
    });

    if (fib?.levels?.length) {
      fib.levels.forEach((f) => {
        rows.push({
          id: `fib-${f.ratio}`,
          type: 'fib',
          tag: `FIB ${f.label}`,
          label: f.ratio === 0.618 || f.ratio === 0.5 ? 'Golden Pocket Retracement' : 'Fibonacci Retracement',
          price: f.price,
          strength: f.ratio === 0.618 ? 0.85 : 0.65
        });
      });
    }

    if (vpStats?.poc) {
      rows.push({
        id: 'vp-poc',
        type: 'poc',
        tag: 'POC',
        label: 'Volume Profile Point of Control',
        price: vpStats.poc,
        strength: 1
      });
    }

    rows.push({
      id: 'spot-now',
      type: 'spot',
      tag: 'SPOT',
      label: 'Current Market Price',
      price: current,
      strength: 1
    });

    rows.sort((a, b) => b.price - a.price);

    return (
      <article className="panel" aria-label="Classical Chart Structure and Key Levels">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Layers size={13} />
            Classical Structure &amp; Key Levels Ladder
          </h2>
          <span className="panel-meta">Dow · Formations · Fib · VPVR</span>
        </div>

        <div className="panel-body">
          <div className="structure-summary-row">
            <div className="struct-pill-box">
              <div className="struct-pill-label">Market Structure</div>
              <div className="struct-pill-val">{structure.label}</div>
            </div>
            <div className="struct-pill-box">
              <div className="struct-pill-label">Detected Pattern</div>
              <div className="struct-pill-val">{formation.name}</div>
            </div>
            <div className="struct-pill-box">
              <div className="struct-pill-label">{analysis.isWeekly ? '50W / 200W MA Regime' : '50 / 200 MA Regime'}</div>
              <div className="struct-pill-val">{structure.maCross}</div>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Classical Basis</th>
                  <th className="num">Price</th>
                  <th className="num">Distance</th>
                  <th className="num hide-mobile">Confluence</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const dist = current > 0 ? (row.price - current) / current : 0;
                  const isSpot = row.type === 'spot';
                  return (
                    <tr key={row.id} className={isSpot ? 'spot-row' : undefined}>
                      <td>
                        <span className={`lvl-badge ${row.type}`}>{row.tag}</span>
                      </td>
                      <td>{row.label}</td>
                      <td className="num">{utils.formatPrice(row.price)}</td>
                      <td className="num">
                        {isSpot ? '0.00%' : utils.formatSignedPct(dist, 2)}
                      </td>
                      <td className="num hide-mobile">
                        {isSpot ? '—' : (
                          <span className="strength-bar">
                            <span
                              className={`strength-fill ${row.type}`}
                              style={{ width: `${Math.round(row.strength * 100)}%` }}
                            />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </article>
    );
  };

  // ============================================
  // BOTTOM RIGHT: QUANTITATIVE BACKTEST & SIGNAL AUDIT
  // ============================================

  const BacktestAuditPanel = ({ backtestStats, tfConfig }) => {
    const {
      winRate, profitFactor, expectancy, kelly, total,
      equityCurve, reliability, recentTrades
    } = backtestStats;

    return (
      <article className="panel" aria-label="Quantitative Backtest and Signal Audit">
        <div className="panel-header">
          <h2 className="panel-title">
            <icons.Pulse size={13} />
            Quantitative Backtest &amp; Signal Audit
          </h2>
          <span className="panel-meta">
            {total} Trades · Reliability {reliability}
          </span>
        </div>

        <div className="panel-body">
          <div className="bt-kpi-grid">
            <div className="bt-kpi">
              <div className="bt-kpi-label">Win Rate</div>
              <div className="bt-kpi-val">{winRate.toFixed(1)}%</div>
            </div>
            <div className="bt-kpi">
              <div className="bt-kpi-label">Profit Factor</div>
              <div className="bt-kpi-val">{profitFactor.toFixed(2)}</div>
            </div>
            <div className="bt-kpi">
              <div className="bt-kpi-label">Expectancy</div>
              <div className="bt-kpi-val" style={{ color: expectancy >= 0 ? 'var(--bull)' : 'var(--bear)' }}>
                {expectancy >= 0 ? '+' : ''}{expectancy.toFixed(2)}R
              </div>
            </div>
            <div className="bt-kpi">
              <div className="bt-kpi-label">Kelly Fraction</div>
              <div className="bt-kpi-val" style={{ color: 'var(--quant)' }}>{kelly.toFixed(1)}%</div>
            </div>
          </div>

          <div className="bt-equity-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equityCurve} margin={{ top: 6, right: 8, left: 8, bottom: 2 }}>
                <defs>
                  <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f627a" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0f627a" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ece9e1" />
                <XAxis dataKey="trade" hide />
                <YAxis
                  orientation="right"
                  width={42}
                  domain={['auto', 'auto']}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 9, fill: '#79828d', fontFamily: 'IBM Plex Mono' }}
                />
                <ReferenceLine y={100} stroke="#cbc6ba" strokeDasharray="3 3" />
                <Tooltip
                  formatter={(v) => [`${Number(v).toFixed(1)}`, 'Equity (Base 100)']}
                  labelFormatter={(l) => `Trade #${l}`}
                  contentStyle={{
                    background: 'rgba(20, 23, 26, 0.94)',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 11,
                    color: '#fff'
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="equity"
                  stroke="#0f627a"
                  strokeWidth={1.8}
                  fill="url(#equityGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {recentTrades && recentTrades.length > 0 ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Side</th>
                    <th>Trigger</th>
                    <th className="num">Signal Price</th>
                    <th className="num">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTrades.map((t, i) => (
                    <tr key={`${t.date}-${i}`}>
                      <td className="mono">{t.date}</td>
                      <td>
                        <span className={`sig-dir-pill ${t.type}`}>{t.type}</span>
                      </td>
                      <td>{t.label}</td>
                      <td className="num">{utils.formatPrice(t.price)}</td>
                      <td className="num">
                        <span className={`outcome-pill ${t.outcome}`}>
                          {t.outcome === 'win'
                            ? `+${t.rResult.toFixed(1)}R`
                            : t.outcome === 'loss'
                              ? '-1.0R'
                              : 'OPEN/EXP'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center', padding: '8px 0' }}>
              No historical signal triggers recorded in the {tfConfig.label.toLowerCase()} calibration window.
            </div>
          )}
        </div>
      </article>
    );
  };

  // ============================================
  // OPEN-SOURCE IN-BROWSER ML MODEL LAB
  // (XGBoost-Style GBDT · TensorFlow.js Net · Gaussian HMM · GARCH(1,1))
  // ============================================

  const MlModelLabPanel = ({
    analysis,
    tfjsState,
    onRetrainTfjs
  }) => {
    const { mlPack, tradeSetups, tfConfig } = analysis;
    if (!mlPack) return null;

    const { hmm, garch, gbdt, forecastLabel } = mlPack;
    const tfjsReady = tfjsState && tfjsState.status === 'ready';
    const tfjsTraining = tfjsState && tfjsState.status === 'training';

    // Recompute live Meta-Ensemble blending GBDT + live TF.js Neural Net + HMM Prior
    const mlApi = window.BTC.ml;
    const ensemble = mlApi
      ? mlApi.computeMlEnsemble({ gbdt, tfjs: tfjsReady ? tfjsState : null, hmm, garch })
      : mlPack.ensemble;

    const classicalVerdict = tradeSetups.action;
    const mlVerdict = ensemble?.verdict || 'HOLD';
    const isAligned = classicalVerdict === mlVerdict;
    const convergenceLabel = isAligned
      ? `Convergent (${classicalVerdict})`
      : (classicalVerdict === 'HOLD' || mlVerdict === 'HOLD')
        ? 'Partial Convergence'
        : 'Classical vs. ML Divergence';

    const hmmCur = hmm?.current;
    const topFeatures = (gbdt?.featureImportance || []).slice(0, 4);
    const maxFeatPct = topFeatures.length ? Math.max(...topFeatures.map(f => f.pct), 1) : 1;

    return (
      <section className="ml-lab-section" id="ml-model-lab" aria-label="Open-Source In-Browser Machine Learning Suite">
        <article className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <icons.Cpu size={13} />
              Open-Source In-Browser ML Suite ({tfConfig.label} · {forecastLabel} Target)
            </h2>
            <div className="ml-lab-head-actions">
              <span className="panel-meta">
                Client-Side · Walk-Forward Embargoed · Zero Server
              </span>
              <button
                id="btn-retrain-tfjs"
                type="button"
                className="btn-mini"
                onClick={onRetrainTfjs}
                disabled={tfjsTraining}
              >
                <icons.Refresh size={11} className={tfjsTraining ? 'spin-icon' : ''} />
                {tfjsTraining ? 'Training TF.js…' : 'Retrain TF.js'}
              </button>
            </div>
          </div>

          {/* Classical vs. Modern ML Convergence Strip */}
          <div className="ml-convergence-strip">
            <div className="ml-lens-compare">
              <span className="ml-lens-pill">
                Classical TA Desk:
                <strong className={classicalVerdict.toLowerCase()}>{classicalVerdict}</strong>
              </span>
              <span className="ml-lens-pill">
                ML Meta-Ensemble ({ensemble?.activeModels || 3} Models):
                <strong className={mlVerdict.toLowerCase()}>{mlVerdict}</strong>
              </span>
              <span className="ml-agree-tag">{convergenceLabel}</span>
            </div>

            <div className="ml-ensemble-meta">
              <span>
                Ensemble P(Up {forecastLabel}):{' '}
                <strong>{ensemble ? `${(ensemble.probUp * 100).toFixed(1)}%` : '—'}</strong>
              </span>
              <span>
                Cross-Model:{' '}
                <strong>{ensemble?.agreement || '—'}</strong>
              </span>
            </div>
          </div>

          {/* 4-Model Quantitative & ML Scorecard Grid */}
          <div className="ml-model-grid">
            {/* MODEL 1: XGBOOST-STYLE WALK-FORWARD GBDT */}
            <div className="ml-model-card" id="ml-card-gbdt">
              <div className="ml-card-head">
                <div>
                  <div className="ml-card-title">XGBoost-Style GBDT</div>
                  <div className="ml-card-sub">2nd-Order Newton · 32 Trees</div>
                </div>
                {gbdt && (
                  <span className={`ml-verdict-mini ${gbdt.verdict.toLowerCase()}`}>
                    {gbdt.verdict}
                  </span>
                )}
              </div>

              {gbdt ? (
                <>
                  <div className="ml-hero-row">
                    <span className={`ml-hero-num ${gbdt.probUp >= 0.55 ? 'bull' : gbdt.probUp <= 0.45 ? 'bear' : 'hold'}`}>
                      {(gbdt.probUp * 100).toFixed(1)}%
                    </span>
                    <span className="ml-hero-cap">P(Up {forecastLabel})</span>
                  </div>

                  <div className="ml-prob-bar">
                    <div className="ml-prob-seg-bull" style={{ width: `${(gbdt.probUp * 100).toFixed(1)}%` }} />
                    <div className="ml-prob-seg-bear" style={{ width: `${((1 - gbdt.probUp) * 100).toFixed(1)}%` }} />
                  </div>

                  <div className="ml-kpi-pair">
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">OOS Acc</span>
                      <span className="ml-kpi-v">{gbdt.oosAccuracy.toFixed(1)}%</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">OOS AUC</span>
                      <span className="ml-kpi-v">{gbdt.oosAuc.toFixed(2)}</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">OOS Sharpe</span>
                      <span className="ml-kpi-v" style={{ color: gbdt.oosSharpe >= 0 ? 'var(--bull)' : 'var(--bear)' }}>
                        {gbdt.oosSharpe >= 0 ? '+' : ''}{gbdt.oosSharpe.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="feat-imp-list">
                    <div className="feat-imp-title">Top Split Gain Drivers</div>
                    {topFeatures.map((f) => (
                      <div key={f.name} className="feat-imp-row">
                        <span className="feat-imp-name">{f.name}</span>
                        <div className="feat-imp-track">
                          <div
                            className="feat-imp-fill"
                            style={{ width: `${Math.round((f.pct / maxFeatPct) * 100)}%` }}
                          />
                        </div>
                        <span className="feat-imp-val">{f.pct.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="ml-card-sub">Insufficient labeled bars for walk-forward fit.</div>
              )}
            </div>

            {/* MODEL 2: TENSORFLOW.JS DEEP TEMPORAL NEURAL NETWORK */}
            <div className="ml-model-card" id="ml-card-tfjs">
              <div className="ml-card-head">
                <div>
                  <div className="ml-card-title">TensorFlow.js Neural Net</div>
                  <div className="ml-card-sub">
                    {tfjsReady
                      ? `TF.js ${tfjsState.tfVersion} · ${tfjsState.backend.toUpperCase()} · ${tfjsState.trainMs}ms`
                      : '16D Lagged Temporal MLP · Adam'}
                  </div>
                </div>
                {tfjsReady ? (
                  <span className={`ml-verdict-mini ${tfjsState.verdict.toLowerCase()}`}>
                    {tfjsState.verdict}
                  </span>
                ) : (
                  <span className="ml-verdict-mini quant">
                    {tfjsTraining ? 'FITTING' : 'QUEUED'}
                  </span>
                )}
              </div>

              {tfjsReady ? (
                <>
                  <div className="ml-hero-row">
                    <span className={`ml-hero-num ${tfjsState.probUp >= 0.55 ? 'bull' : tfjsState.probUp <= 0.45 ? 'bear' : 'hold'}`}>
                      {(tfjsState.probUp * 100).toFixed(1)}%
                    </span>
                    <span className="ml-hero-cap">P(Up {forecastLabel})</span>
                  </div>

                  <div className="ml-prob-bar">
                    <div className="ml-prob-seg-bull" style={{ width: `${(tfjsState.probUp * 100).toFixed(1)}%` }} />
                    <div className="ml-prob-seg-bear" style={{ width: `${((1 - tfjsState.probUp) * 100).toFixed(1)}%` }} />
                  </div>

                  <div className="ml-kpi-pair">
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">OOS Acc</span>
                      <span className="ml-kpi-v">{tfjsState.oosAccuracy.toFixed(1)}%</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">OOS AUC</span>
                      <span className="ml-kpi-v">{tfjsState.oosAuc.toFixed(2)}</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">Brier</span>
                      <span className="ml-kpi-v">{tfjsState.oosBrier.toFixed(3)}</span>
                    </div>
                  </div>

                  <div className="garch-cone-list">
                    <div className="garch-cone-row">
                      <span>Architecture</span>
                      <strong>16 → 24 → 12 → 1</strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>Regularization</span>
                      <strong>L2 0.012 · Drop 0.2</strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>Final BCE Loss</span>
                      <strong>{tfjsState.finalLoss.toFixed(4)}</strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>OOS Val Split</span>
                      <strong>{tfjsState.oosSamples} unseen bars</strong>
                    </div>
                  </div>
                </>
              ) : (
                <div className="tfjs-progress-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    <span>
                      {tfjsState?.status === 'unavailable'
                        ? (tfjsState.error || 'TF.js unavailable')
                        : `Training Epoch ${tfjsState?.epoch || 1}/${tfjsState?.totalEpochs || 18}`}
                    </span>
                    {Number.isFinite(tfjsState?.loss) && (
                      <span>Loss {tfjsState.loss.toFixed(3)}</span>
                    )}
                  </div>
                  <div className="tfjs-progress-track">
                    <div
                      className="tfjs-progress-fill"
                      style={{
                        width: `${Math.round(((tfjsState?.epoch || 1) / (tfjsState?.totalEpochs || 18)) * 100)}%`
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                    Fitting 16-feature lagged temporal sequence weights live in-browser with H-bar embargo.
                  </div>
                </div>
              )}
            </div>

            {/* MODEL 3: 3-STATE GAUSSIAN HIDDEN MARKOV MODEL (HMM) */}
            <div className="ml-model-card" id="ml-card-hmm">
              <div className="ml-card-head">
                <div>
                  <div className="ml-card-title">3-State Gaussian HMM</div>
                  <div className="ml-card-sub">Baum-Welch EM · Causal Filter</div>
                </div>
                {hmmCur && (
                  <span className={`ml-verdict-mini ${hmmCur.state.toLowerCase()}`}>
                    {hmmCur.state}
                  </span>
                )}
              </div>

              {hmm && hmmCur ? (
                <>
                  <div className="ml-hero-row">
                    <span className={`ml-hero-num ${hmmCur.state === 'BULL' ? 'bull' : hmmCur.state === 'BEAR' ? 'bear' : 'hold'}`}>
                      {Math.round(Math.max(hmmCur.bullProb, hmmCur.chopProb, hmmCur.bearProb) * 100)}%
                    </span>
                    <span className="ml-hero-cap">
                      Stay {(hmmCur.stayProb * 100).toFixed(1)}% · E[d] ~{hmmCur.expectedDurationBars} {hmmCur.unit}
                    </span>
                  </div>

                  <div className="ml-prob-bar" title="Bull / Chop / Bear Posterior">
                    <div className="ml-prob-seg-bull" style={{ width: `${(hmmCur.bullProb * 100).toFixed(1)}%` }} />
                    <div className="ml-prob-seg-chop" style={{ width: `${(hmmCur.chopProb * 100).toFixed(1)}%` }} />
                    <div className="ml-prob-seg-bear" style={{ width: `${(hmmCur.bearProb * 100).toFixed(1)}%` }} />
                  </div>

                  <div className="ml-kpi-pair">
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">P(Bull)</span>
                      <span className="ml-kpi-v" style={{ color: 'var(--bull)' }}>{(hmmCur.bullProb * 100).toFixed(0)}%</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">P(Chop)</span>
                      <span className="ml-kpi-v" style={{ color: 'var(--hold)' }}>{(hmmCur.chopProb * 100).toFixed(0)}%</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">P(Bear)</span>
                      <span className="ml-kpi-v" style={{ color: 'var(--bear)' }}>{(hmmCur.bearProb * 100).toFixed(0)}%</span>
                    </div>
                  </div>

                  <div>
                    <div className="feat-imp-title" style={{ marginBottom: 4 }}>Markov Transition Matrix A</div>
                    <table className="hmm-matrix">
                      <thead>
                        <tr>
                          <th>From \ To</th>
                          <th>Bull</th>
                          <th>Chop</th>
                          <th>Bear</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hmm.stateLabels.map((lbl, rIdx) => (
                          <tr key={lbl}>
                            <td>{lbl}</td>
                            {hmm.transitionMatrix[rIdx].map((p, cIdx) => (
                              <td key={cIdx} className={rIdx === cIdx ? 'diag' : undefined}>
                                {(p * 100).toFixed(0)}%
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="ml-card-sub">HMM unavailable.</div>
              )}
            </div>

            {/* MODEL 4: BOLLERSLEV GARCH(1,1) CONDITIONAL VOLATILITY */}
            <div className="ml-model-card" id="ml-card-garch">
              <div className="ml-card-head">
                <div>
                  <div className="ml-card-title">GARCH(1,1) Volatility</div>
                  <div className="ml-card-sub">Bollerslev QMLE · Fan Cone</div>
                </div>
                {garch && (
                  <span className={`ml-verdict-mini ${garch.volRatio >= 1.25 ? 'bear' : garch.volRatio <= 0.8 ? 'bull' : 'quant'}`}>
                    {garch.volRegime}
                  </span>
                )}
              </div>

              {garch ? (
                <>
                  <div className="ml-hero-row">
                    <span className="ml-hero-num">{(garch.currentVolAnn * 100).toFixed(1)}%</span>
                    <span className="ml-hero-cap">
                      LR {(garch.longRunVolAnn * 100).toFixed(1)}% ({garch.volRatio.toFixed(2)}x)
                    </span>
                  </div>

                  <div className="ml-kpi-pair">
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k" style={{ textTransform: 'none' }}>α / β</span>
                      <span className="ml-kpi-v">{garch.alpha.toFixed(2)}/{garch.beta.toFixed(2)}</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">Persist</span>
                      <span className="ml-kpi-v">{garch.persistence.toFixed(3)}</span>
                    </div>
                    <div className="ml-kpi-cell">
                      <span className="ml-kpi-k">Half-Life</span>
                      <span className="ml-kpi-v">
                        {Math.round(garch.halfLifeBars)}{tfConfig.barUnit === 'weekly' ? 'w' : 'd'}
                      </span>
                    </div>
                  </div>

                  <div className="garch-cone-list">
                    <div className="feat-imp-title">{forecastLabel} Probabilistic Price Cone</div>
                    <div className="garch-cone-row">
                      <span>+2σ Upper Tail</span>
                      <strong style={{ color: 'var(--bull)' }}>{utils.formatPrice(garch.cone.upper2s)}</strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>±1σ Expected Range</span>
                      <strong>
                        {utils.formatPrice(garch.cone.lower1s)} – {utils.formatPrice(garch.cone.upper1s)}
                      </strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>-2σ Lower Tail</span>
                      <strong style={{ color: 'var(--bear)' }}>{utils.formatPrice(garch.cone.lower2s)}</strong>
                    </div>
                    <div className="garch-cone-row">
                      <span>{forecastLabel} 95% VaR</span>
                      <strong style={{ color: 'var(--bear)' }}>-{garch.cone.var95Pct.toFixed(1)}%</strong>
                    </div>
                  </div>
                </>
              ) : (
                <div className="ml-card-sub">GARCH unavailable.</div>
              )}
            </div>
          </div>
        </article>
      </section>
    );
  };

  // Export to namespace
  window.BTC.components = {
    CHART_GEOMETRY,
    icons,
    recharts: {
      Line, LineChart, Area, AreaChart, XAxis, YAxis, CartesianGrid, Tooltip,
      ResponsiveContainer, ReferenceLine, ReferenceArea, ComposedChart, Bar,
      Label, Cell, Customized
    },
    MultiTimeframeStrip,
    MainChartOverlay,
    MainChartTooltip,
    SubPaneTooltip,
    AnalystSynthesisPanel,
    FactorAttributionPanel,
    TradePlanPanel,
    DerivativesDeskPanel,
    ClassicalLevelsPanel,
    BacktestAuditPanel,
    MlModelLabPanel
  };

})();