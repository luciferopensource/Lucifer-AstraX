# Code signing notes

The automated builds currently produce unsigned development artifacts:

- Windows NSIS installer: `signing is skipped`
- Samsung Tizen WGT: unsigned (`"signed": false`)
- Android APK: debug/keystore from the configured `LUCIFER_KEYSTORE_PROPS`
- LG webOS IPK: packaged with `ares-package` (no store certificate needed for
  developer/local install)

## Windows installer signing

`electron-builder` reads signing credentials from environment variables or a
certificate path. In `lucifer-astrax/desktop` set:

```powershell
$env:CSC_LINK="C:\path\to\lucifer-astraX-code-sign.pfx"
$env:CSC_KEY_PASSWORD="<certificate password>"
npm run dist:win
```

or an EV/HSM-backed custom sign hook (`CSC_LOCAL_SIGN`/`WIN_CSC_LINK` per
electron-builder docs). With a trusted code-signing certificate, SmartScreen
warnings disappear after reputation is established. Do not commit the PFX or
password to the repository.

## Samsung Tizen signed WGT

Tizen TVs require a signed WGT with a Samsung certificate profile. On a machine
with Tizen Studio CLI:

```powershell
tizen certificate -a LuciferAstraX -f LuciferAstraX -p <password> -n "Lucifer AstraX"
tizen security-profiles add -n LuciferAstraX -a <author.p12> -p <password> -d <distributor.p12> -dp <distributor-password>
node updates/build-tv-wgt.cjs 0.13.15 --signed
# package with the profile:
tizen package -t wgt -s LuciferAstraX -- <staged wgt directory>
```

(Exact signing profile names/certificate paths depend on the Samsung developer
account and are intentionally not stored in this repo.)

## Android APK signing

Release phone builds already use the external keystore properties file passed
via `LUCIFER_KEYSTORE_PROPS`; signer SHA-256 digests are recorded in each
release report and must remain unchanged so updates install over existing data.

## LG webOS IPK

The LG developer CLI packages and installs dev-mode IPKs without an app-store
signature. For LG Content Store publishing, sign/package with the LG seller
certificate through the normal webOS TV seller workflow.
