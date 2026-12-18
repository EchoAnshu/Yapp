# Code signing

Yapp's default `npm run dist` build is **unsigned**. Windows SmartScreen warns
that the publisher is unknown until the installer, portable exe, app exe and
bundled tools are signed with a real code-signing certificate, and nothing in
this repository can create one for you: it needs a certificate or an Azure
Trusted Signing account tied to your identity. This page covers the signing
pipeline that is already wired up and how to run it with your credentials.

Signed builds sign these files (and keep SHA-256 Authenticode signatures with an
RFC 3161 timestamp):

- `dist\win-unpacked\Yapp.exe`
- `dist\win-unpacked\resources\bin\yapp-helper.exe`
- `dist\win-unpacked\resources\bin\whisper\whisper-cli.exe`
- `dist\win-unpacked\resources\bin\whisper\whisper-server.exe`
- `dist\Yapp-Setup-<version>.exe` (and the uninstaller inside it)
- `dist\Yapp-<version>-portable.exe`

The signed builds fail instead of silently producing an unsigned build
(`forceCodeSigning: true` in `electron-builder.signed.js` and
`electron-builder.azure.js`; both reuse the `build` block from `package.json`).

Implementation note: `yapp-helper.exe` is copied through a filtered directory
entry (`from: "bin"`, `filter: ["yapp-helper.exe"]`) in `package.json`, because
electron-builder only runs its signing transformer on extra resources copied
from directories, not on single-file entries. Keep that shape if you edit
`extraResources`.

## Choose a certificate

- **Azure Trusted Signing** (`npm run dist:azure`) - Microsoft-managed cloud
  signing, no hardware token. Requires an Azure subscription, a Trusted Signing
  account and certificate profile, and a service principal. Best fit for
  automated builds and CI.
- **PFX certificate file** (`CSC_LINK` + `CSC_KEY_PASSWORD`, `npm run
  dist:signed`) - a standard OV/EV certificate exported as `.pfx`. Easy to try
  locally, but the PFX and password must be kept out of the repo.
- **Certificate installed in the Windows certificate store** (same `npm run
  dist:signed`) - typical for EV certificates on a hardware token or cloud HSM,
  where the private key cannot be exported to a PFX. Set the subject name or
  thumbprint instead of a file.

Only a certificate issued by a publicly trusted CA (or Azure Trusted Signing)
makes SmartScreen treat the publisher as known. Signing reputation also builds
over time with OV certificates and Azure Trusted Signing; EV certificates
generally get immediate trust.

## Option 1: PFX file

```powershell
$env:CSC_LINK = 'C:\secure\yapp-code-signing.pfx'   # or WIN_CSC_LINK, path or base64
$env:CSC_KEY_PASSWORD = '<pfx password>'            # or WIN_CSC_KEY_PASSWORD
npm run dist:signed
npm run verify:sign
```

Make sure `CSC_IDENTITY_AUTO_DISCOVERY` is **not** set to `false` in the shell
that runs the signed build. Timestamping uses
`http://timestamp.digicert.com` by default; set `YAPP_SIGN_TIMESTAMP_URL` to an
RFC 3161 server if you need another one.

## Option 2: Certificate in the Windows certificate store (EV token / HSM)

Install the certificate (and let its token/HSM provider supply the private
key) in `Cert:\CurrentUser\My`, then point the build at it:

```powershell
$env:YAPP_SIGN_CERT_SUBJECT = 'CN=Your Publisher Name'   # and/or:
$env:YAPP_SIGN_CERT_SHA1 = '<certificate thumbprint>'
npm run dist:signed
npm run verify:sign
```

The token/HSM PIN prompt may appear while signing. The build signs with SHA-256
and the same default timestamp server as above (`YAPP_SIGN_TIMESTAMP_URL`
overrides it).

## Option 3: Azure Trusted Signing

Setup on the Azure side (once):

1. Create a Trusted Signing account and a **Public Trust** certificate profile
   in the region you want to use (for example East US).
2. Create an app registration / service principal and give it the **Trusted
   Signing Certificate Profile Signer** role on the Trusted Signing account.
3. Note the account name, certificate profile name, endpoint URL, and the exact
   publisher name shown in the certificate profile.

Then in PowerShell:

```powershell
$env:AZURE_TENANT_ID = '<tenant id>'
$env:AZURE_CLIENT_ID = '<app registration client id>'
$env:AZURE_CLIENT_SECRET = '<client secret>'
$env:AZURE_SIGNING_PUBLISHER_NAME = 'Your Publisher Name'
$env:AZURE_SIGNING_ENDPOINT = 'https://eus.codesigning.azure.net/'
$env:AZURE_SIGNING_CERTIFICATE_PROFILE = 'yapp'
$env:AZURE_SIGNING_ACCOUNT_NAME = 'yapp-signing'
npm run dist:azure
npm run verify:sign
```

`electron-builder.azure.js` passes these values to the `TrustedSigning`
PowerShell module (installed for the current user on first use) through
`Invoke-TrustedSigning`. The Azure endpoint must match the account/profile
region. Instead of a client secret, the Azure SDK's standard environment
credential variables also work (for example a federated token file in CI).
Optional: `AZURE_SIGNING_TIMESTAMP_URL` (default
`http://timestamp.acs.microsoft.com`).

## Verify a build

```powershell
npm run verify:sign
```

The script checks the four executables in `win-unpacked` plus every
`Yapp-*.exe` artifact in `dist` (remove stale artifacts with `Remove-Item
dist -Recurse -Force` before a build so old files are not checked). It prints
the signature status and signer subject for each file, and exits non-zero if
any file is missing, unsigned, or not trusted. On an unsigned build it fails
with `NotSigned` as expected.

## Self-signed test (pipeline check only)

A self-signed certificate validates that the pipeline signs every file, but it
is **not trusted** by Windows and must never be shipped. Use a throwaway
certificate and delete it afterwards:

```powershell
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Yapp Self-Signed Test' `
  -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy Exportable `
  -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(2)
$pw = ConvertTo-SecureString 'test-only-password' -AsPlainText -Force
Export-PfxCertificate -Cert $cert -FilePath "$env:TEMP\yapp-test.pfx" -Password $pw

$env:CSC_LINK = "$env:TEMP\yapp-test.pfx"
$env:CSC_KEY_PASSWORD = 'test-only-password'
npm run dist:signed
npm run verify:sign                      # expected to fail: untrusted test root
npm run verify:sign -- -AllowUntrusted   # checks a signature is present

Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)"
Remove-Item "$env:TEMP\yapp-test.pfx"
Remove-Item Env:\CSC_LINK, Env:\CSC_KEY_PASSWORD
```

Then rebuild the real release with `npm run dist` (or your signing option
above); do not distribute the self-signed output.

## Secrets and CI

- Never commit a PFX, its password, a client secret, or any file in `dist`
  (all `*.pfx`, `*.p12` and `*.pvk` files are gitignored).
- In CI, store `CSC_LINK`/`CSC_KEY_PASSWORD` or the `AZURE_*` values as secret
  variables; a typical signed job runs `npm ci`, restores `bin\` (helper,
  whisper, models), runs `npm run dist:signed` or `npm run dist:azure`, then
  `npm run verify:sign`.
- Keep the timestamp server reachable from the build machine so signatures
  stay valid after the certificate expires.

## Troubleshooting

- **`App is not signed and "forceCodeSigning" is set to true`** - no usable
  credentials were found. Check that `CSC_LINK`/`WIN_CSC_LINK` and the password
  are set (or `YAPP_SIGN_CERT_SUBJECT`/`YAPP_SIGN_CERT_SHA1` matches a
  certificate in `Cert:\CurrentUser\My`), that the certificate is valid for
  code signing, and that `CSC_IDENTITY_AUTO_DISCOVERY` is not `false`.
- **`No code signing certificate configured`** - the store-certificate options
  were given, but no matching certificate was found in `Cert:\CurrentUser\My`.
- **Timestamp errors** - the build machine needs outbound access to the
  timestamp server; set `YAPP_SIGN_TIMESTAMP_URL` (or
  `AZURE_SIGNING_TIMESTAMP_URL`) to a reachable RFC 3161 endpoint.
- **Azure failures** - confirm the tenant/client/secret, the role assignment on
  the Trusted Signing account, the exact publisher name from the certificate
  profile, and that the endpoint matches the account's region. If the
  PowerShell module cannot be installed, run `Install-Module TrustedSigning
  -Scope CurrentUser` once.
