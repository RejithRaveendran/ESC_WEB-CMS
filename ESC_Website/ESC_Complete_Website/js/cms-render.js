// Builds the article cards from ESC Content Studio data (cms-data/articles.js).
// Load it after cms-data/articles.js and before news-blogs.js / script.js.
// If the CMS data file is missing, it does nothing and the cards written in the HTML stay as they are.
(function () {
  var data = window.ESC_ARTICLES;
  if (!data || typeof data !== 'object') return;

  // The article dialog in news-blogs.js reads ESC_SAMPLE_ARTICLES, so hand it every CMS article.
  window.ESC_SAMPLE_ARTICLES = Object.assign({}, window.ESC_SAMPLE_ARTICLES || {}, data);

  var articles = Object.keys(data).map(function (id) {
    return Object.assign({ id: id }, data[id]);
  });

  function html(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // data-en / data-de hold HTML that the language switch inserts with innerHTML,
  // so plain text is escaped once for HTML and once more for the attribute.
  function bi(en, de) {
    return 'data-en="' + html(html(en)) + '" data-de="' + html(html(de || en)) + '"';
  }
  // Characters that would end a CSS url('...') value are percent-encoded.
  function cssUrl(s) {
    return String(s || '').replace(/['"()\\\s]/g, function (c) { return '%' + ('0' + c.charCodeAt(0).toString(16)).slice(-2); });
  }
  function isPlaceholderAuthor(a) {
    return a.sample || /to be added|sample author|wird ergänzt/i.test(a.author || '');
  }
  var READ_MORE = 'data-en="Read more &amp;rarr;" data-de="Mehr lesen &amp;rarr;"';
  var AVATAR = '<span class="insight-avatar" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/></svg></span>';

  // ---- News page and Company Insights page grids
  var grid = document.getElementById('newsArticlesGrid');
  if (grid) {
    var section = document.querySelector('.insights-section') ? 'insights' : 'news';
    var cards = articles.filter(function (a) { return a.section === section; }).map(function (a) {
      var sample = a.sample ? '<span class="badge-tag badge-tag-gray badge-sample" data-en="Sample" data-de="Beispiel">Sample</span>' : '';
      var author = section === 'insights' && a.author
        ? '<div class="insight-author">' + AVATAR + '<span class="insight-author-name' + (isPlaceholderAuthor(a) ? ' is-placeholder' : '') + '" ' + bi(a.author, a.authorDe) + '>' + html(a.author) + '</span></div>'
        : '';
      return '<article class="news-article-card' + (a.sample ? ' is-sample' : '') + '">' +
        '<div class="card-img-holder"><img src="' + html(a.image) + '" alt="' + html(a.title) + '" class="card-cover-img" loading="lazy" /></div>' +
        '<div class="card-content-body">' +
          '<div class="card-meta-row">' +
            '<div class="card-badges-group">' + (a.label ? '<span class="badge-tag badge-tag-rose" ' + bi(a.label, a.labelDe) + '>' + html(a.label) + '</span>' : '') + sample + '</div>' +
            '<time class="card-pub-date" datetime="' + html(a.isoDate) + '"><span class="cal-icon" aria-hidden="true">📅</span><span ' + bi(a.date, a.dateDe) + '>' + html(a.date) + '</span></time>' +
          '</div>' +
          '<h3 class="card-title" ' + bi(a.title, a.titleDe) + '>' + html(a.title) + '</h3>' +
          (a.summary ? '<p class="card-description" ' + bi(a.summary, a.summaryDe) + '>' + html(a.summary) + '</p>' : '') +
          author +
          '<div class="card-footer-action"><button type="button" class="card-text-link modal-open-btn" data-article="' + html(a.id) + '" ' + READ_MORE + '>Read more &rarr;</button></div>' +
        '</div>' +
      '</article>';
    });
    if (cards.length) grid.innerHTML = cards.join('');
  }

  // ---- Homepage "Latest from ESC" marquee: newest first, news and insights together
  var track = document.querySelector('.news-marquee .news-track');
  if (track) {
    var latest = articles.slice().sort(function (a, b) { return (b.isoDate || '').localeCompare(a.isoDate || ''); });
    var items = latest.map(function (a) {
      var kind = a.section === 'insights' ? 'Insights' : 'News';
      var page = a.section === 'insights' ? 'insights.html' : 'news.html';
      return '<article class="news-card">' +
        '<div class="news-img" style="background-image:url(\'' + html(cssUrl(a.image)) + '\')"></div>' +
        '<div class="news-body">' +
          '<div class="news-meta"><span ' + bi(kind + ' · ' + a.label, kind + ' · ' + (a.labelDe || a.label)) + '>' + html(kind + ' · ' + a.label) + '</span>' +
          '<time datetime="' + html(a.isoDate) + '" ' + bi(a.date, a.dateDe) + '>' + html(a.date) + '</time></div>' +
          '<h3 ' + bi(a.title, a.titleDe) + '>' + html(a.title) + '</h3>' +
          '<p ' + bi(a.summary, a.summaryDe) + '>' + html(a.summary) + '</p>' +
          '<a class="news-card-cta" href="' + page + '?article=' + encodeURIComponent(a.id) + '" ' + READ_MORE + '>Read more &rarr;</a>' +
        '</div>' +
      '</article>';
    });
    if (items.length) track.innerHTML = items.join('');
  }
})();
