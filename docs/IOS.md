# Family Hub — iOS app (Capacitor)

The native iPhone/iPad shell lives in `frontend/ios/`. It's a Capacitor wrapper in
**remote mode**: the app renders the live board at `https://family.guapo613.beer`,
so every atlas deploy updates the app instantly — no App Store re-release for UI
changes. The bundled `dist/` copy is only a bootstrap fallback.

## Continue on the Mac

```bash
git clone https://git.guapo613.beer/soadmin/Family-Hub.git && cd Family-Hub
git checkout ui/modernize-2026
cd frontend
npm install
npm run build          # refreshes dist/
npx cap sync ios       # copies dist + config into the shell
npx cap open ios       # opens Xcode
```

In Xcode:
1. Select the **App** target → *Signing & Capabilities* → set your Team.
2. Bump the bundle id if Apple rejects `beer.guapo613.familyhub` (any reverse-DNS you own works).
3. Plug in an iPad/iPhone → Run. That's the whole "does it work" loop.
4. TestFlight: Product → Archive → Distribute → App Store Connect → TestFlight,
   then invite the family's Apple IDs. (Needs the $99/yr developer account.)

## Known limitations / follow-ups

- **Push does not fire inside the wrapped WKWebView.** Web Push (VAPID) only works
  in Safari/installed-PWA contexts. For native reminders the follow-up is:
  1. `npm i @capacitor/push-notifications`, add the Push capability in Xcode,
  2. an APNs key in the Apple developer portal,
  3. an APNs sender path in `backend/app/services/push.py` alongside the VAPID one
     (store APNs tokens in `push_subscriptions` with a `platform` column).
  Until then, the in-app "Needs attention" feed carries reminders; the installed
  PWA (Safari → Add to Home Screen) still receives real Web Push if you want both.
- The status-bar area uses `contentInset: automatic`; the app's own safe-area CSS
  already handles the notch.
- App icon is generated from `frontend/public/icon-maskable-512.png` — if you
  redesign the icon, re-run the resize into
  `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (1024×1024).

## Day-to-day

UI work never touches `ios/` — deploy the web app as usual. Only re-run
`npx cap sync ios` + re-archive when you change `capacitor.config.ts`, add a
Capacitor plugin, or want a new bootstrap bundle baked in.
