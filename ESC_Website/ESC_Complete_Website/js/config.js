// Site-wide settings. Load before any script that talks to ESC Content Studio.
(function () {
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  window.ESC_CONFIG = {
    // ESC Content Studio (the CMS). Contact form messages go to its inbox.
    cmsUrl: local ? 'http://localhost:8080' : 'https://admin.esc-ind.com',
    // Shown when the form cannot be sent, so visitors can still reach us.
    fallbackEmail: 'support@esc-ind.com'
  };
})();
