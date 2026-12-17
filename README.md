# Roam · Friend Finder

A device-location web app for small, private circles. Start with **Log in** or **Create account**. The optional sample map uses fictional people and places. Tap **Use my location** to center the real map on your device. The initial grid uses a local map projection. Choose **Show streets** if you want online map tiles. There is no live “You” pin until the browser returns a position.

## Two-device walkthrough

1. Open the same production URL on a phone and a laptop, or use two separate browser profiles. Enable location in the operating system. Grant the browser permission on each device you want to locate.
2. Choose **Create account** and set a username, password, and optional display name on each device. Edit your avatar in your profile. If signup was interrupted, retry with the same credentials or choose **Log in**. Use different accounts for different people.
3. Copy your 10-character ID from **Add friend**. Have the other person find it or scan your QR code, then send a request. Accept it from the notification bell.
4. Tap **Use my location** and then **Share location**. Select the recipient and duration. For two-way sharing each person does this independently. Only one device can publish the current share for an account.
5. Tap a pin for details, chat or walking directions. Under **Places**, save a pin and select contacts for arrival and departure alerts. **Groups** are personal lists. **Ghost mode** ends all current shares. Turning it off does not restore them.

## Location and safety

- Use HTTPS or localhost. Latitudes and longitudes come from the browser's location service. Laptop estimates may span several streets. The reported radius matters more than the number of decimal places. Building names are nearby matches and cannot establish the floor or room.
- Movement is a heuristic based on device speed or successive positions and, where available, motion readings. Bikes and cars can travel at the same speed. Battery, camera, motion and notification APIs vary by device.
- Roam refreshes contacts about every five seconds while visible. Positions older than 90 seconds appear as outdated. A recipient who is offline can see the last downloaded pin until its deadline. Revoking access requires a server connection. If that fails, Roam stops uploading from this tab, shows a warning and retries while open.
- The **Private map** uses bundled Leaflet code and a local grid. **Settings → Map privacy** lets you opt in to online map tiles or precise building lookups independently for this visit. OpenFreeMap and OpenStreetMap see the area in view. Photon receives coordinates only for enabled building lookups. External searches send the query without GPS. Routes can share the start and destination with routing.openstreetmap.de. Opening Google Maps shares the destination. External searches and directions require separate confirmation. Ghost mode blocks these services and cancels active live shares. Leaving it keeps services off.
- SOS and check-ins use in-app alerts. Recipients see them on sync. Roam never contacts emergency services. SOS defaults to an alert without a pin. A user can explicitly include a one-time location, even in Ghost mode. It expires in one hour. **Sharing & privacy → Remove all my SOS locations** removes the sender’s SOS pins sooner. Missed check-ins never include a location.
- The server denies access at expiry. It clears expired live and SOS coordinates and stale grants on the next successful database access. A daily Vercel job also runs this cleanup when the app is idle. Stopping or replacing a share clears its previous pin on confirmation. Removing a friend deletes that conversation and both directions of access, including memberships, place alerts, trusted contacts and pending check-in recipients. Adding them back starts fresh.
- System notifications use generic text only. The open app may show details. **Manage friendship → Clear conversation** erases delivered messages from both accounts. **Settings → Delete account** requires the password and the word DELETE. It removes the profile, password verifier, key backup, sessions, places, messages, grants and relationships from the active database. Recipients can keep their own copies. Previously delivered notifications, downloaded data, third-party logs and infrastructure backups are outside this deletion operation.

## Encryption and rollout

- Each account creates a P-256 key pair in Web Crypto. The private key is backed up as AES-256-GCM ciphertext under a PBKDF2-HMAC-SHA256 key with 600,000 iterations and a random salt. A separate password-derived login credential is verified with salted scrypt. Roam stores one non-exportable key in IndexedDB to restore the signed-in account. Sign out on shared devices. Losing the password can make data unrecoverable.
- New messages, arrival/departure text, SOS coordinates and each recipient’s live pin are encrypted on the sending device using ECDH, HKDF-SHA256 and AES-256-GCM with fresh 96-bit IVs and authenticated context. Saved places and group names use the owner’s own key. Geofencing runs on the sharing device. Compare the encryption codes in **Manage friendship** on both devices to check peer keys. No forward secrecy or independent security audit is claimed.
- The server still sees usernames, profiles and photos, public keys, friendships, group and alert recipients, event type, time and sharing deadlines. The signed-in browser has access to plaintext. This design trusts the served JavaScript, the device and the key directory unless you verify codes separately.
- Existing users sign in again with their previous password. This first upgrade validates the old password over HTTPS, then replaces the old verifier. The initial cleanup ends previous sessions and live shares and removes old unencrypted SOS positions. Older places and groups are encrypted as the owner signs in. Older chats and zone text are re-encrypted in batches when the sender is online after both participants have keys. They remain readable to the service until then. A friend without a key must sign in before they can receive new private content. There is no plaintext fallback for new messages or coordinates.

## Local development

Use Node.js 24. Run `npm ci`, `npm test`, `npm run build`, then `npm start`. Visit http://localhost:3000 on the same computer. Local data is in an ignored SQLite file. For LAN access use a trusted TLS certificate and set the HOST, TLS_KEY and TLS_CERT environment variables, or use the Vercel HTTPS deployment. A phone cannot use the laptop's localhost address.

## Vercel

Use the Other framework preset and the repository root. The build emits static assets in dist and serves /api/roam as a Node function. Connect a **private** Vercel Blob store to provide BLOB_READ_WRITE_TOKEN. Keep that token server-side. Production and preview use different snapshot paths. GET /api/roam?health=store checks read access. The production build tests signup, logout, login and session restoration using an isolated, temporary database. The build stops if the test fails.

This build is designed for a small pilot. The function reads a private SQLite snapshot and uses conditional ETag writes with retries. It downloads the snapshot for each authenticated request. Check usage before wider adoption and migrate to a managed transactional database for sustained high traffic. Rate limits are per running instance. Review abuse controls and obtain an independent security review before inviting a large audience.

Map data © OpenStreetMap contributors, OpenFreeMap and OpenMapTiles. See public/assets/credits.txt for included credits.
