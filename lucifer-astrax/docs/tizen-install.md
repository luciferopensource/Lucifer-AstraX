# Install Lucifer AstraX on Samsung Tizen TVs

The Samsung Tizen package (`LuciferOpenSrc.LuciferTV`) is distributed as an **unsigned** `.wgt`. Samsung TVs reject unsigned widgets, so you must sign the package with your own Samsung/Tizen certificate profile before installing it.

## Requirements

- Samsung Tizen TV (2020+ models with Developer Mode support).
- Tizen Studio or the Tizen CLI with a configured Samsung certificate profile.
- The TV and computer on the same network.

## Sign and install

1. Enable **Developer mode** on the TV (Apps → enter `12345` → Developer mode ON → enter your computer's IP address → restart the TV).
2. Sign the released `Lucifer-AstraX-Tizen-<version>.wgt` with your Samsung/Tizen certificate profile using Tizen Studio's Certificate Manager and Package tool (or the equivalent Tizen CLI signing command for your SDK version).

3. Connect to the TV and install the signed package:

   ```powershell
   sdb connect <TV-IP>
   tizen install -n Lucifer-AstraX-Tizen-<version>.wgt -t <device-name>
   ```

## Notes

- Tizen widgets cannot host the inbound LAN phone-remote server; use an Android TV, LG webOS or Windows host for that feature.
- The Tizen app shares the Lucifer AstraX TV web UI and updater flow with webOS; check the GitHub releases page for the latest version.
- See [`webos-install.md`](webos-install.md) for the LG webOS package.
