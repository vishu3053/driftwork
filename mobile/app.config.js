// Adds settings to app.json that depend on local files or build secrets.
// google-services.json (Firebase config for Android push) is kept out of git:
// - locally, put it in mobile/google-services.json
// - for EAS cloud builds, upload it as the file environment variable GOOGLE_SERVICES_JSON
import { existsSync } from 'node:fs';

export default ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || (existsSync('./google-services.json') ? './google-services.json' : undefined);
  return {
    ...config,
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
};
