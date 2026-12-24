# Install Lucifer AstraX on LG webOS

The LG webOS package is `com.luciferopensource.iptv.webos`, built from the shared Lucifer AstraX TV web bundle and packaged with its helper service.

## Requirements

- LG webOS TV (2020+ models with Developer Mode support).
- LG Developer Mode app and a free LG developer account.
- `ares-cli` on a computer on the same network as the TV.

## Install (development / sideload)

1. Install **Developer Mode** on the TV, sign in, enable **Dev Mode Status** and **Key Server**, and note the TV's IP address and passphrase.
2. On your computer, add the TV as an ares device:

   ```powershell
   ares-setup-device --add lucifer-tv --info "host=<TV-IP>" --info "port=9922" --info "username=prisoner" --info "passphrase=<PASSPHRASE>"
   ```

3. Install the released IPK (`Lucifer-AstraX-webOS-<version>.ipk`) from the GitHub releases page:

   ```powershell
   ares-install -d lucifer-tv Lucifer-AstraX-webOS-<version>.ipk
   ares-launch -d lucifer-tv com.luciferopensource.iptv.webos
   ```

4. Use **Extend Developer Mode** periodically, or re-enable Developer Mode if the TV session expires.

## Notes

- Keep the packaged helper service at the same version as the app; it provides the StreamBox media proxy, stream keys and the LAN remote server.
- Tizen packages are separate; see [`tizen-install.md`](tizen-install.md).
- Release notes and manifests are published in the repository's [`updates/`](../../updates/) directory and on the GitHub releases page.
