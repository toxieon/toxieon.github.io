# NFL TD Predictor backend

Small Apps Script web app, separate from the Neill Data backend. It saves each pick to a Sheet in Drive and writes a final CSV when the player hits Done, then locks itself shut.

Deploy (signed in as the Google account that should own the files):

1. https://script.google.com → New project → name it **NFL TD Predictor**.
2. Project Settings → tick *Show "appsscript.json" manifest file*, then paste `appsscript.json` from this folder over it.
3. Replace `Code.gs` with this folder's `Code.gs`. Save.
4. Run **setup** once and approve the permissions. The log shows the Sheet and folder it created in Drive (folder "NFL TD Predictor").
5. Deploy → New deployment → type *Web app* → Execute as **Me**, Who has access **Anyone** → Deploy. Copy the `/exec` URL.
6. Put that URL in `nfl-predictor/config.js` as `endpoint`.

Optional Script Property `PASSWORD` changes the password from 1234. Property `CLOSED` = `1` locks it; delete the property to reopen.
