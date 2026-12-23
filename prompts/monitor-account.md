# Account monitoring procedure template

Use only after the owner has explicitly activated a provider-specific monitoring integration and schedule.

1. Read the operating contract, monitoring policy, current derived state and recent ledger records.
2. Make exactly one logical supported account read. On failure, preserve the old accepted state, record an unreadable observation where possible and do not refresh the assessment.
3. Record one exact observation, using provider-native units, source freshness and a UTC timestamp. Never retain credentials. Do not retry around provider retries.
4. Separate apparent events from confirmed events. Preserve source conflicts and apply the provider's verified reset policy. A clock reaching reset time is not confirmation.
5. Append evidence and atomically replace derived state with exact evidence IDs. Verify persistence.
6. Make an occasional overall plan judgment using current-cycle evidence and recent comparable same-tier history. Interrupted cycles do not count as completed low-use weeks. Keep activity, token quantity, cost and work quality distinct.
7. Save a concise headline and summary plus reasons, confidence, uncertainty, method and evidence IDs. Do not buy credits, change plans, redeem reserves or send messages as part of this assessment.
8. Notify only for a material actionable change, confirmed reset, source conflict, unreadable account or persistence failure. Routine healthy/unchanged state stays quiet.

Adapt window definitions, credit conversion, reserve semantics, comparison period and alert thresholds before activation. Codex-specific values are not Claude defaults.
