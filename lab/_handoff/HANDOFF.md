# TipDash Lab: data handoff for Grok Bot

File: `tipdash-lab.html` (single file, no build, no libraries). All paths are in the `CONFIG` block at the top of the second `<script>`.

## Hosting
- Put it on `https://tipdashhq.com` (for example `/lab.html`). It then reuses the TipDash login (`localStorage.tipbot_token`), and the main API CORS already allows that origin.
- Keep it owner-only in intent: the data endpoints must enforce owner auth server-side. The file itself holds no secrets or data.
- It has inline script and style. If the host applies a CSP, allow them or split into files. `build-public.mjs` uses an allowlist, so a new file must be added there (or hosted from the private side).

## Already exists in TipBot (check only)
| Use | Call | Notes |
|---|---|---|
| Racing tips | `GET /api/owner/tipster-trends?days=400&tips=1` | Owner. Returns newest 500 rows of `tipster_tip_metrics`, racing singles only (multis skipped). Add `&refresh=1` once to fill gaps. |
| Every runner | `GET /api/owner/horse/training.csv?from&to` | Owner, max 62 days per call. Table `racing_training_rows`. Confirm `HORSE_FORM_STORE_ENABLED=1`, `RACING_TRAINING_STORE_DISABLE` unset, and how far back rows go. Set `CONFIG.TRAINING_FROM` to the first stored day. |
| Model daily stats | `GET /api/model-stats?from=all` | CORS allows neilldata.com only. **Add `https://tipdashhq.com` to `ALLOWED_ORIGINS` in `services/model_stats.py`.** Needs `MODEL_STATS_GUILD_ID`. |

## To build
### 1. `GET /api/owner/bets?from=YYYY-MM-DD` (owner)
Response: `{"ok":true,"bets":[ {...} ]}`, one object per tip, no 500 cap (paginate server-side if needed, but return all to the page).
```sql
SELECT t.tip_id, CAST(t.guild_id AS TEXT) AS guild_id, c.display_name AS server,
       substr(COALESCE(t.game_start, t.post_at),1,10) AS date,
       t.sport, t.bet_type, t.bookmaker, t.odds, t.units, t.profit_units, t.result, t.status,
       t.game_name, t.post_at, t.settled_at, t.settle_source,
       (SELECT group_concat(l.description, ' | ') FROM tip_legs l WHERE l.tip_id=t.tip_id) AS legs,
       (SELECT COUNT(*) FROM tip_legs l WHERE l.tip_id=t.tip_id) AS leg_count
FROM tips t LEFT JOIN customer_settings c ON c.guild_id=t.guild_id
WHERE t.deleted_at IS NULL AND t.post_at >= ?
ORDER BY t.post_at;
```
- Convert the date to Australia/Melbourne rather than taking the UTC substring.
- `profit_units` must be null for pending tips.
- Join `tipster_tip_metrics` on `tip_id` to add venue, race_number, horse, clv, market_rank, field_size, each_way, confidence.
- Any extra column you return automatically becomes a filter, sort and group-by field.

### 2. `GET /api/model-stats/picks?from=all` (same auth and CORS as model-stats)
Response: `{"ok":true,"picks":[...]}`. These are the graded rows `model_stats.build` already makes (`_record`), all of them, not the 30 in `recent`:
`model, date, track, race_no, horse, price, p_win, stake_units, result, pl_units, hyp_pl_units, event_id, runner_id`.
For void or scratched rows send `result` as `void`/`scratched`.

### 3. Bookie statements (real dollars)
`winnings-tracker` is not deployed (see its RESUME.md). Do **not** put `SUBMIT_API_TOKEN` in the page. Either proxy `statements` through an owner-authenticated TipBot route and set `CONFIG.ENDPOINTS.bankroll`, or Brandon imports the CSV on the Data tab. Shape: `{"statements":[{period,bookie_id,bookie,status,net,spent,bets,...}]}` with money in dollars.

## Questions to answer back
1. First date in `racing_training_rows`, and row count?
2. Are Brandon's own horse bets recorded anywhere other than tips and bookie statements? If so, send the schema.
3. Is the same tip copied across several servers? If so, add a shared source id so it can be de-duplicated.
