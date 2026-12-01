# Petrol agent (daily Apps Script)

A standalone Apps Script project, separate from the Neill Data Backend web app, so it
can't break any existing deployment. It reads the Timesheet-Data sheet once a day at
about 06:30 Australia/Melbourne and posts to a private Discord channel **only** when:

1. **Fuel is under ~25% and a cheap U91 servo is on the route.** This needs the Servo
   Saver Consumer ID. Until it's set, this rule stays quiet; the fuel estimate still
   updates and is logged.
2. **A wholesale spike is coming.** The Melbourne ULP terminal gate price (AIP) is at least
   `TGP_SPIKE_CPL` (default 4) c/L above its low over the previous ~2 weeks and isn't
   falling back. Pump prices usually follow within 1–2 weeks.
3. **The ACCC Melbourne buying tip says prices are near the low.** It pings once when the
   tip turns "low", not on every update.

On every other day it's silent and appends one row to `petrol_runs` (fuel %, TGP, ACCC tip,
source errors), so you can see that it ran.

Files: `Code.gs` (the job), `Fuel.gs` (an exact copy of `timesheet/ts-fuel.js`, the same
fuel maths the app uses; a test keeps the two identical), `appsscript.json`.

## Set up (once)

1. Go to script.google.com, click **New project** and name it `Petrol agent`.
2. Project Settings: tick **Show "appsscript.json"**. Paste this folder's `appsscript.json`
   over it. Then paste `Code.gs` over the default `Code.gs`, and add a script file named
   `Fuel` with the contents of `Fuel.gs`.
3. Project Settings → **Script properties**:
   - `TIMESHEET_SHEET_ID`: the Timesheet-Data spreadsheet ID (from its URL).
   - `DISCORD_WEBHOOK_URL`: Discord → private channel → Edit Channel → Integrations →
     Webhooks → New Webhook → Copy Webhook URL.
   - Optional: `LOW_PCT` (25), `ROUTE_RADIUS_KM` (3), `TGP_SPIKE_CPL` (4).
   - Later: `SERVO_SAVER_CONSUMER_ID`, once Service Victoria emails it.
4. Run `petrolTestPing` once. Approve the permissions (Sheets, external requests,
   triggers). Check that the test message arrives in Discord.
5. Run `petrolDryRun`. It fetches everything and logs what it *would* send, without
   sending or writing anything.
6. Run `installPetrolTrigger`. This creates the daily trigger. Apps Script time triggers
   fire within about ±15 minutes of 06:30, so expect it between 06:15 and 06:45.

Tank size (48 L until the ZS year is confirmed) and default L/100km (8.5) are set in
**Timesheet → Settings → Travel & fuel → Fill-ups & fuel left**. They sync to the
`settings` tab, which this script reads.

## Accuracy

- The Servo Saver Open Data API republishes prices with about a **24-hour delay**. Every
  station ping shows the price and its `updatedAt`, and tells you to check the live price
  and tomorrow's cap in the Service Victoria app before filling. Raw prices aren't altered.
- Each logged fill-up (with c/L paid) is compared to the API price for that station if its
  name matches today's feed, else the station the last ping named. The result goes in the
  `fuel_misses` tab and shows in Timesheet.
- The TGP is the same-morning **wholesale** price, not the pump price. ACCC tips are a guide
  only, and the Melbourne cycle has mostly not run since February 2026.

## Sources and licences

- AIP terminal gate prices, aip.com.au, published for general use. Credit: "Source: Australian
  Institute of Petroleum (AIP)".
- ACCC buying tips, CC BY 4.0. Credit: "Source: ACCC © Commonwealth of Australia". No
  Informed Sources charts are used.
- Servo Saver Open Data API, CC BY 4.0 plus Service Victoria terms. Credit: "© State of Victoria
  accessed via the Victorian Government Service Victoria Platform". The Consumer ID stays
  in Script Properties, in Brandon's name.

Nothing here scrapes PetrolSpy, retailer sites or apps, or the Service Victoria app.
