'use strict';

// Config for a signed build with a certificate. Use one of:
//   - PFX file: CSC_LINK (path or base64) + CSC_KEY_PASSWORD
//   - certificate installed in the Windows certificate store:
//     YAPP_SIGN_CERT_SUBJECT and/or YAPP_SIGN_CERT_SHA1 (EV token / HSM certs)
// Optional: YAPP_SIGN_TIMESTAMP_URL (RFC 3161 timestamp server).
// forceCodeSigning makes the build fail if any file ends up unsigned.
// See docs/SIGNING.md.

const pkg = require('./package.json');
const env = process.env;

const signtool = { signingHashAlgorithms: ['sha256'] };
if (env.YAPP_SIGN_CERT_SUBJECT) signtool.certificateSubjectName = env.YAPP_SIGN_CERT_SUBJECT;
if (env.YAPP_SIGN_CERT_SHA1) signtool.certificateSha1 = env.YAPP_SIGN_CERT_SHA1;
if (env.YAPP_SIGN_TIMESTAMP_URL) signtool.rfc3161TimeStampServer = env.YAPP_SIGN_TIMESTAMP_URL;

module.exports = {
  ...pkg.build,
  forceCodeSigning: true,
  win: {
    ...pkg.build.win,
    signtoolOptions: signtool
  }
};
