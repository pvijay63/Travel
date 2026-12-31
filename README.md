# Smart Transportation

## Review
Open Smart_Transportation_Review.html in a browser. It is a self-contained review of the actual login, signup, traveler dashboard, admin dashboard and Explore interface. It does not accept real passwords or publish anything. Sample fare amounts appear only in review mode. The Google Maps button opens real directions for the entered locations.

## Device location
Device location is requested only when the user clicks the GPS button. It requires browser permission and a secure context (HTTPS or localhost). A fresh high-accuracy fix is used for routing, with the reported accuracy displayed. Coordinates are kept in memory and are supplied to Google when the user requests directions. Clearing or editing the pickup removes them. No continuous tracking or background location storage is implemented.

## Production configuration (after approval)
- Apply database/accounts.sql once to a dedicated Supabase project. SQL is prepared for review and has not been applied to a hosted database.
- Set the Supabase URL and publishable key in config.js. Configure email confirmation/SMTP, Google OAuth and an SMS provider separately before setting google and phone to true. Configure redirect URLs for the production domain, including /oauth-popup.html for Google and /dashboard.html for email confirmation. Google OAuth uses PKCE and requests prompt=select_account in a separate sign-in window.
- Set mapsKey to a Google Maps browser key restricted to the production origin and relevant APIs (Maps JavaScript API, Places API (New), Routes API). Enable billing and quotas. No service-role key or database password belongs in client code.
- Leave review:false. Deploy the source on Vercel. Restrict or exclude the database SQL and README from published static assets.
- Create the verified owner account, then grant admin access in the database using its verified auth.users UUID. Example (substitute verified UUID; execute as database administrator only):
  INSERT INTO transport_private.admin_profiles (user_id,username) VALUES ('<verified-owner-uuid>','admin');
  Configure a verified recovery contact through Supabase Auth; never seed a shared password.
- Provider booking pages and public transit recommendations are retained. Actual provider prices and inventory require authorized fare/booking data integrations. Google Routes API returns routes and ETAs where available, not transport provider fares. Traffic is for supported road networks and driving routes.
- Review code is not a production security audit; validate RLS using two distinct accounts, verify administrator denial, test Google/provider configuration, set rate quotas and monitor before release.

## Local review server
Set review:true in a temporary copy of config.js (never production), then run python -m http.server 8000 from the source directory.

## Local city planning
The Hyderabad saved-stop directory includes Uppal Metro Station (approximate OpenStreetMap reference coordinate; confirm in Maps). Photon public demo lookup is limited to occasional preview use, cached and capped per page. Configure a paid/authorized geocoder or self-host Photon for general production usage. India city comparison displays sample distance-based budget ranges and allows users to enter and sort provider quotes. No provider tariff or availability is inferred. Hopr and BlaBlaCar are carpool search options, not guaranteed local taxis.

### Embedded 3D route explorer

The default no-Google-key map uses MapLibre GL JS (WebGL) and OpenFreeMap vector tiles with attribution. It supports globe, flat 2D, tilted/rotatable building view, full-screen and route choices. Select a precise place or confirm geocoded matches. OSRM public demo routing is for occasional non-commercial testing only, throttled and cached in a session; configure a suitable dedicated routing backend as `routeBase` (same OSRM service path convention) for sustained traffic. Road duration is not live traffic; transit requires a separate data provider. Route endpoints are transmitted to the routing service when requested. Map coverage and building heights vary. Google Maps integration is retained when a restricted Maps key is configured. No authentication or database migrations are required for this change.

Run `node tests/embedded-map.mjs` for routing model checks.

### Search businesses and points of interest
Pickup and destination autocomplete now resolves mapped business names, addresses, landmarks and common category keywords (pharmacy, shops, colleges, malls, hotels, hostels, restaurants, cinemas, offices). Explicit Hyderabad searches use a city-area bounding box; nearby pickup context biases toward the city without sending exact GPS coordinates for autocomplete. The user selects a matching place/branch and its coordinates feed the route planner. Photon public demo is only for occasional use; a rolling request cap, debounce and short-lived in-memory cache protect the service. For sustained traffic, configure `placesBase` to a dedicated Photon instance or configure Google Places via a browser-restricted Maps key. POI coverage depends on the source; not every business is indexed. Run `node tests/place-search.mjs`.

The optional same-origin `/api/places` Vercel function uses bounded, rate-limited preview queries. Set `placesServer: true` in deployed config; configure `PHOTON_BASE` and `OVERPASS_BASE` on the server for dedicated provider instances. The public services are unsuitable for sustained production traffic. When live endpoints are unavailable, saved places remain selectable, with JNTU campus and station reference coordinates sourced from published geographic references.
