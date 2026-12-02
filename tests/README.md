# Eventrix tests

Browser-free checks that log in as each role and exercise the real pages and forms.

    pip install requests
    bash tests/run.sh suite8      # one suite
    bash tests/run.sh all         # everything (a few minutes; use Git Bash or WSL on Windows)

Each suite starts the app on a brand-new local database, so results never depend on old data.
`suite13.py` covers plan modules, hotel/flights, cab, budget, roles and test logins. `suite6.py` needs extra environment settings (first-login owner setup) and is run by hand; see the top of that file.
`suite14.py` covers delete confirmations, the Plan/Checklist switches, login emails from the Guests tab, the Reception desk, the quotes library, flight/hotel options given to guests, the three quote sub-tabs with filters and sorting, and the Excel/CSV imports (registrations, guests, hosts, vendor quotes).
Suites print `PASS`/`FAIL` per check and a total at the end. Add new checks to the newest suite or start `suiteNN.py`.
