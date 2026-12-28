// Contact page enquiry form: sends the message to the ESC Content Studio inbox.
// Needs js/config.js. Messages follow the page language (EN/DE).
(function () {
  var form = document.getElementById('contactForm');
  var config = window.ESC_CONFIG;
  if (!form || !config) return;

  var status = form.querySelector('.form-status');
  var button = form.querySelector('button[type="submit"]');
  var TEXT = {
    en: {
      sending: 'Sending…',
      sent: 'Thank you. We have received your message and will reply soon. Your reference: ',
      invalid: 'Please check the highlighted fields.',
      failed: 'Your message could not be sent. Please try again, or e-mail us at ',
      busy: 'Too many messages were sent from your connection. Please try again later, or e-mail us at '
    },
    de: {
      sending: 'Wird gesendet …',
      sent: 'Vielen Dank. Wir haben Ihre Nachricht erhalten und melden uns in Kürze. Ihre Referenz: ',
      invalid: 'Bitte prüfen Sie die markierten Felder.',
      failed: 'Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut oder schreiben Sie an ',
      busy: 'Von Ihrer Verbindung wurden zu viele Nachrichten gesendet. Bitte versuchen Sie es später erneut oder schreiben Sie an '
    }
  };

  function lang() { return document.documentElement.lang === 'de' ? 'de' : 'en'; }
  function t(key) { return TEXT[lang()][key]; }

  function show(kind, text, withEmail) {
    if (!status) return;
    status.className = 'form-status form-status-' + kind;
    status.textContent = text;
    if (withEmail) {
      var a = document.createElement('a');
      a.href = 'mailto:' + config.fallbackEmail;
      a.textContent = config.fallbackEmail;
      status.appendChild(a);
      status.appendChild(document.createTextNode('.'));
    }
  }

  function clearErrors() {
    form.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors();
    var data = new FormData(form);
    var body = {
      name: data.get('name') || '',
      email: data.get('email') || '',
      company: data.get('company') || '',
      interest: data.get('interest') || '',
      message: data.get('message') || '',
      language: lang(),
      website: data.get('website') || '' // spam trap, stays empty for real visitors
    };

    button.disabled = true;
    show('info', t('sending'));
    fetch(config.cmsUrl + '/api/public/forms/esc/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) { return { res: res, json: json }; });
      })
      .then(function (r) {
        if (r.res.ok) {
          form.reset();
          show('ok', t('sent') + (r.json.reference || ''));
        } else if (r.res.status === 422 && r.json.fields) {
          Object.keys(r.json.fields).forEach(function (name) {
            var field = form.elements.namedItem(name);
            if (field && field.setAttribute) field.setAttribute('aria-invalid', 'true');
          });
          show('error', t('invalid'));
          var first = form.querySelector('[aria-invalid="true"]');
          if (first) first.focus();
        } else {
          show('error', r.res.status === 429 ? t('busy') : t('failed'), true);
        }
      })
      .catch(function () { show('error', t('failed'), true); })
      .then(function () { button.disabled = false; });
  });
})();
