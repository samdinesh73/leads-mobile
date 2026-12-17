const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withAndroidCleartext(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    const application = manifest.application?.[0];
    if (application && application.$) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return modConfig;
  });
};
