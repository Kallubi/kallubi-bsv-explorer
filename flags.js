/* Kallubi BSV Explorer · feature flags (c18). Change only with a new release.
   addressIndex: false = address balance/history/unspent come from the public fallback (WhatsOnChain).
                 true  = ask the own Kallubi node address index first (validated), fallback stays.
   Status: ON since the address indexer is live at chain tip and tested (12.12.2026). Set to false to go back to the public fallback. */
window.KALLUBI_FLAGS = Object.freeze({ addressIndex: true });
