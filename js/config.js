/**
 * Bitcoin AI Analyst - Configuration
 * Constants, multi-source API endpoints, and timeframe factor weights
 */
(function() {
  'use strict';

  window.BTC = window.BTC || {};

  // CORS Proxy generators for fallback endpoints that lack CORS headers
  const PROXY_GENERATORS = [
    (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
    (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`
  ];

  // API Endpoints (CORS-native primary feeds + fallback endpoints)
  const API = {
    // Spot Daily OHLCV (Direct CORS *)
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

  // Timeframe configurations with classical + AI scoring weights
  const TIMEFRAMES = {
    short: {
      key: 'short',
      label: 'Short-Term',
      horizonLabel: '90D · Tactical Swing',
      maLabel: '9 EMA',
      maPeriod: 9,
      days: 90,
      pivotWin: 3,
      rsi: 14,
      atrCap: 0.08,         // 8% max ATR for short-term
      adxThreshold: 18,     // Lower ADX threshold for short-term
      threshold: 15,        // Score threshold for Buy/Sell
      weights: {
        trend: 20,          // Classical trend & MA alignment
        breakout: 25,       // Statistical regression & breakout
        rsi: 15,            // Classical RSI oscillator
        macd: 10,           // Classical MACD impulse
        derivatives: 20,    // Funding & smart-money microstructure
        sentiment: 10       // Contrarian F&G + Google Trends Z
      }
    },
    medium: {
      key: 'medium',
      label: 'Medium-Term',
      horizonLabel: '365D · Cycle Trend',
      maLabel: '50 SMA',
      maPeriod: 50,
      days: 365,
      pivotWin: 10,
      rsi: 14,
      atrCap: 0.05,         // 5% max ATR
      adxThreshold: 20,     // Standard threshold
      threshold: 20,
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
      horizonLabel: '1000D · Secular Macro',
      maLabel: '200 SMA',
      maPeriod: 200,
      days: 1000,
      pivotWin: 20,
      rsi: 14,
      atrCap: 0.04,         // 4% max ATR for long-term
      adxThreshold: 25,     // Higher threshold - need strong trends
      threshold: 25,
      weights: {
        trend: 40,          // Heavy weight on secular trend
        breakout: 18,
        rsi: 7,             // RSI less relevant long-term
        macd: 8,
        derivatives: 12,    // Derivatives are short-term noise
        sentiment: 15       // Macro capitulation / euphoria extremes
      }
    }
  };

  // Ordered horizon keys
  const TIMEFRAME_ORDER = ['short', 'medium', 'long'];

  // Fibonacci levels for retracement analysis
  const FIB_LEVELS = [0.382, 0.5, 0.618];

  // Default symbol
  const SYMBOL = 'BTCUSDT';

  // Export to namespace
  window.BTC.config = {
    PROXY_GENERATORS,
    API,
    TIMEFRAMES,
    TIMEFRAME_ORDER,
    FIB_LEVELS,
    SYMBOL
  };

})();