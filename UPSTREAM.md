# Upstream provenance

Source: https://github.com/TauricResearch/TradingAgents
Version: 0.6.0
Commit: 1394a3f72aa4393e1a98f51b382434c4b4c2d972
License: vendor/TradingAgents/LICENSE

Upstream sources are unmodified. Harbor imports the vendored TradingAgentsGraph and streams its native workflow. ta_okx_data.py supplies process-local data adapters; ta_worker.py supplies instrument/execution context. The UI and OKX execution are separate shell code. This is an independent wrapper, not an official TauricResearch product.
