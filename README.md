# Roam · Friend Finder

A device-location web app for small, private circles. Start with **Log in** or **Create account**. The optional sample map uses fictional people and places. Tap **Use my location** to center the real map on your device. The initial city view is only a starting point. There is no live “You” pin until the browser returns a position.

## Two-device walkthrough

1. Open the same production URL on a phone and a laptop, or use two separate browser profiles. Enable location in the operating system. Grant the browser permission on each device you want to locate.
2. Choose **Create account** and set a username, password, and optional display name on each device. Edit your avatar in your profile. If signup was interrupted, retry with the same credentials or choose **Log in**. Use different accounts for different people.
3. Copy your 10-character ID from **Add friend**. Have the other person find it or scan your QR code, then send a request. Accept it from the notification bell.
4. Tap **Use my location** and then **Share location**. Select the recipient and duration. For two-way sharing each person does this independently. Only one device can publish the current share for an account.
5. Tap a pin for details, chat or walking directions. Under **Places**, save a pin and select contacts for arrival and departure alerts. **Groups** are personal lists. **Ghost mode** ends all current shares. Turning it off does not restore them.

## Location and safety

- Use HTTPS or localhost. Latitudes and longitudes come from the browser's location service. Laptop estimates may span several streets. The reported radius matters more than the number of decimal places. Building names are nearby matches and cannot establish the floor or room.
- Movement is a heuristic based on device speed or successive positions and, where available, motion readings. Bikes and cars can travel at the same speed. Battery, camera, motion and notification APIs vary by device.
- Roam refreshes contacts roughly every five seconds while visible. Positions over 90 seconds old are marked outdated. The last point can be read until the share ends. Stopping or replacing a share clears that point. Browser updates can pause when the screen locks or the tab is hidden.
- SOS and safety check-ins are in-app messages. Missed check-ins are queued with a future visibility time. Recipients see them on their next sync. Emergency services are never contacted. An SOS can explicitly include a one-time position even in ghost mode. That snapshot stays in chat. A missed check-in does not share a position.
- Roam stores account data, salted scrypt password hashes, server-side sessions, selected contacts, messages, saved places and the latest shared fix. Removing a friend deletes their conversation and sharing grants. Expired fixes are excluded from responses. The service operator can access the database. Messages are not end-to-end encrypted.
- Map requests use OpenFreeMap or OpenStreetMap. Place searches and approximate reverse lookups use Photon. Opening walking routes can send coordinates to routing.openstreetmap.de or Google Maps. These public services require internet and may be rate-limited.

## Local development

Use Node.js 24. Run `npm ci`, `npm test`, `npm run build`, then `npm start`. Visit http://localhost:3000 on the same computer. Local data is in an ignored SQLite file. For LAN access use a trusted TLS certificate and set the HOST, TLS_KEY and TLS_CERT environment variables, or use the Vercel HTTPS deployment. A phone cannot use the laptop's localhost address.

## Vercel

Use the Other framework preset and the repository root. The build emits static assets in dist and serves /api/roam as a Node function. Connect a **private** Vercel Blob store to provide BLOB_READ_WRITE_TOKEN. Keep that token server-side. Production and preview use different snapshot paths. GET /api/roam?health=store checks read access. The production build tests signup, logout, login and session restoration using an isolated, temporary database. The build stops if the test fails.

This build is designed for a small pilot. The function reads a private SQLite snapshot and uses conditional ETag writes with retries. It downloads the snapshot for each authenticated request. Check usage before wider adoption and migrate to a managed transactional database for sustained high traffic. Rate limits are per running instance. Review abuse controls and retention before inviting a large audience.

Map data © OpenStreetMap contributors, OpenFreeMap and OpenMapTiles. See public/assets/credits.txt for included credits.
