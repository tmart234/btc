/**
 * Bitcoin AI Analyst - Configuration
 * Constants, multi-source API endpoints, 4-horizon weights, and Bitcoin cycle anchors
 */
(function() {
  'use strict';

  window.BTC = window.BTC || {};

  // CORS Proxy generator for optional fallback endpoints
  const PROXY_GENERATORS = [
    (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`
  ];

  // API Endpoints (CORS-native primary feeds + fallback endpoints)
  const API = {
    // Spot OHLCV (Direct CORS *)
    BINANCE_VISION_KLINES: 'https://data-api.binance.vision/api/v3/klines',
    BINANCE_US_KLINES: 'https://api.binance.us/api/v3/klines',
    COINBASE_CANDLES: 'https://api.exchange.coinbase.com/products/BTC-USD/candles',
    CRYPTO_COMPARE: 'https://min-api.cryptocompare.com/data/v2/histoday',

    // Direct CORS Derivatives (OKX + Deribit)
    OKX_FUNDING: 'https://www.okx.com/api/v5/public/funding-rate',
    OKX_FUNDING_HIST: 'https://www.okx.com/api/v5/public/funding-rate-history',
    OKX_OI: 'https://www.okx.com/api/v5/public/open-interest',
    DERIBIT_BOOK: 'https://www.deribit.com/api/v2/public/get_book_summary_by_instrument',
    DERIBIT_FUNDING_HIST: 'https://www.deribit.com/api/v2/public/get_funding_rate_history',

    // Opportunistic Binance Futures Positioning (via proxy where permitted)
    BINANCE_FUNDING: 'https://fapi.binance.com/fapi/v1/fundingRate',
    BINANCE_PREMIUM: 'https://fapi.binance.com/fapi/v1/premiumIndex',
    BINANCE_OI_HIST: 'https://fapi.binance.com/futures/data/openInterestHist',
    BINANCE_GLOBAL_LS: 'https://fapi.binance.com/futures/data/globalLongShortAccountRatio',
    BINANCE_TOP_ACC: 'https://fapi.binance.com/futures/data/topLongShortAccountRatio',
    BINANCE_TOP_POS: 'https://fapi.binance.com/futures/data/topLongShortPositionRatio',
    BYBIT_RATIO: 'https://api.bybit.com/v5/market/account-ratio',

    // Sentiment
    FEAR_GREED: 'https://api.alternative.me/fng/?limit=0&format=json'
  };

  // Bitcoin secular cycle anchors
  const GENESIS_MS = Date.UTC(2009, 0, 3);
  const HALVING_EVENTS = [
    { date: '2020-05-11', label: 'Halving III', shortLabel: "Halving III · May '20" },
    { date: '2024-04-20', label: 'Halving IV',  shortLabel: "Halving IV · Apr '24" }
  ];

  // Four-Horizon Timeframe configurations (Short 90D, Medium 1Y, Long 3Y, Secular 5Y+ Weekly)
  const TIMEFRAMES = {
    short: {
      key: 'short',
      label: 'Short-Term',
      horizonLabel: '90D Swing',
      barUnit: 'daily',
      barsPerYear: 365,
      forecastHorizon: 7,     // 7-day forward ML target
      forecastLabel: '7D',
      maLabel: '9 EMA',
      maLabels: { fast: '9E', mid: '50S', slow: '200S' },
      maPeriods: { fast: 9, mid: 50, slow: 200 },
      days: 90,
      pivotWin: 3,
      rsi: 14,
      atrCap: 0.08,
      adxThreshold: 18,
      threshold: 15,
      defaultScale: 'linear',
      weights: {
        trend: 20,
        breakout: 25,
        rsi: 15,
        macd: 10,
        derivatives: 20,
        sentiment: 10
      }
    },
    medium: {
      key: 'medium',
      label: 'Medium-Term',
      horizonLabel: '1Y Cycle',
      barUnit: 'daily',
      barsPerYear: 365,
      forecastHorizon: 21,    // 21-day forward ML target
      forecastLabel: '21D',
      maLabel: '50 SMA',
      maLabels: { fast: '9E', mid: '50S', slow: '200S' },
      maPeriods: { fast: 9, mid: 50, slow: 200 },
      days: 365,
      pivotWin: 10,
      rsi: 14,
      atrCap: 0.05,
      adxThreshold: 20,
      threshold: 20,
      defaultScale: 'linear',
      weights: {
        trend: 30,
        breakout: 20,
        rsi: 10,
        macd: 10,
        derivatives: 20,
        sentiment: 10
      }
    },
    long: {
      key: 'long',
      label: 'Long-Term',
      horizonLabel: '3Y Primary',
      barUnit: 'daily',
      barsPerYear: 365,
      forecastHorizon: 45,    // 45-day forward ML target
      forecastLabel: '45D',
      maLabel: '200 SMA',
      maLabels: { fast: '9E', mid: '50S', slow: '200S' },
      maPeriods: { fast: 9, mid: 50, slow: 200 },
      days: 1000,
      pivotWin: 20,
      rsi: 14,
      atrCap: 0.04,
      adxThreshold: 25,
      threshold: 25,
      defaultScale: 'linear',
      weights: {
        trend: 40,
        breakout: 18,
        rsi: 7,
        macd: 8,
        derivatives: 12,
        sentiment: 15
      }
    },
    secular: {
      key: 'secular',
      label: 'Secular 5Y+',
      horizonLabel: '9Y Weekly',
      barUnit: 'weekly',
      barsPerYear: 52,
      forecastHorizon: 12,    // 12-week (~1 quarter) forward ML target
      forecastLabel: '12W',
      maLabel: '200W SMA',
      maLabels: { fast: '21W E', mid: '50W S', slow: '200W S' },
      maPeriods: { fast: 21, mid: 50, slow: 200 },
      days: 500,              // up to 500 weekly bars (~9.6 years, all available Binance history)
      pivotWin: 6,
      rsi: 14,
      atrCap: 0.14,           // Weekly ATR cap (14%)
      adxThreshold: 20,
      threshold: 22,
      defaultScale: 'log',    // Semi-log is the classical gold standard for 5Y+ secular BTC charts
      weights: {
        trend: 44,            // Heavy weight on 200W SMA & secular structure
        breakout: 22,         // Power-Law / Log-Regression corridor
        rsi: 8,               // Weekly RSI extremes are historic cycle tops/bottoms
        macd: 8,
        derivatives: 4,       // Short-term perp carry is minor on 5Y+ macro
        sentiment: 14         // Multi-year Fear & Greed / Search extremes
      }
    }
  };

  // Ordered 4-horizon keys
  const TIMEFRAME_ORDER = ['short', 'medium', 'long', 'secular'];

  // Fibonacci levels for retracement analysis
  const FIB_LEVELS = [0.382, 0.5, 0.618];

  // Default symbol
  const SYMBOL = 'BTCUSDT';

  // Export to namespace
  window.BTC.config = {
    PROXY_GENERATORS,
    API,
    GENESIS_MS,
    HALVING_EVENTS,
    TIMEFRAMES,
    TIMEFRAME_ORDER,
    FIB_LEVELS,
    SYMBOL
  };

})();