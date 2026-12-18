'use strict';

// Config for signed builds with Azure Trusted Signing. Requires an Azure
// subscription, a Trusted Signing account + certificate profile, and a service
// principal with the "Trusted Signing Certificate Profile Signer" role.
// Environment:
//   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET
//   AZURE_SIGNING_PUBLISHER_NAME   exact certificate subject / publisher name
//   AZURE_SIGNING_ENDPOINT         e.g. https://eus.codesigning.azure.net/
//   AZURE_SIGNING_CERTIFICATE_PROFILE
//   AZURE_SIGNING_ACCOUNT_NAME
// Optional: AZURE_SIGNING_TIMESTAMP_URL.
// forceCodeSigning makes the build fail if any file ends up unsigned.
// See docs/SIGNING.md.

const pkg = require('./package.json');
const env = process.env;

function required(name) {
  const value = env[name];
  if (!value) throw new Error(name + ' is required for Azure Trusted Signing (see docs/SIGNING.md)');
  return value;
}

module.exports = {
  ...pkg.build,
  forceCodeSigning: true,
  win: {
    ...pkg.build.win,
    azureSignOptions: {
      publisherName: required('AZURE_SIGNING_PUBLISHER_NAME'),
      endpoint: required('AZURE_SIGNING_ENDPOINT'),
      certificateProfileName: required('AZURE_SIGNING_CERTIFICATE_PROFILE'),
      codeSigningAccountName: required('AZURE_SIGNING_ACCOUNT_NAME'),
      fileDigest: 'SHA256',
      timestampRfc3161: env.AZURE_SIGNING_TIMESTAMP_URL || 'http://timestamp.acs.microsoft.com',
      timestampDigest: 'SHA256'
    }
  }
};
