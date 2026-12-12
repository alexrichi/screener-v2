# @screener/core

Headless multi-venue screener core. Public market data only: no auth, no keys,
no order execution.

The screener application at the repository root consumes this module as
`file:core` and keeps the UI, Electron shell and HTTP/WebSocket transport.
Changes here are picked up by `npm run typecheck`, `npm test` and the build; the
module has no separate install or build step.

## Entries

- `@screener/core` — browser-safe: market types, instrument identity, venue
  catalog, `RateLimiter`, Binance weight policy, ticker/timeframe helpers, app
  wire types. No venue SDKs and no `ws` enter a browser bundle through it.
- `@screener/core/node` — venue adapters, the Binance SDK transport, kline
  streams, `VenueHub` and `ScreenerService`. Node only.
- `@screener/core/streams` — the shared kline stream runtime.
- `@screener/core/metrics` — Range 24h, VolΔ24h, RVOL, VWAPσ and Wilder RSI.

## Venues

Binance USDⓈ-M and spot, OKX, Bybit, Bitget, Hyperliquid and Coinbase, each
behind the siebly SDK as its REST transport. Kline streams are adapter-owned
(`createStream(fetchLatest)`); Coinbase uses the shared polling stream.

## License

MIT.
