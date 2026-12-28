# ESC Utility Services – Corporate Website

The public website of ESC Utility Services Pvt. Ltd., in English and German. It is a static site (HTML, CSS and plain JavaScript) with no build step, hosted on BigRock (Apache).

Content that changes often (news and insights, R&D projects, case studies and job openings) is managed in **ESC Content Studio** (`../ESC_CMS`). The site reads that content from static data files that the CMS writes on every publish.

## Project layout

```
ESC_Complete_Website/          ← upload the contents of this folder to public_html
  *.html                       pages (URLs stay at the root)
  .htaccess                    HTTPS, security headers, caching (BigRock / Apache)
  css/styles.css               all styles
  js/
    config.js                  site settings: CMS address, fallback e-mail
    nav.js, lang.js            mega menu; EN/DE language switch (remembers the choice)
    ai-badge.js                "AI-Generated" labels on generated images
    home.js                    homepage: language switch, counters, news marquee
    pages.js                   About, Contact, Locations, Management, Team pages
    contact-form.js            contact form → Content Studio inbox
    cms-render.js              builds News, Insights and homepage cards from CMS data
    news-blogs.js              News and Insights pages: article pop-ups
    careers.js                 careers page and job details
    innovation.js, tl-grid.js, tech-lab.js, case-study.js   Technology & Innovation
    services.js, life.js, locations.js, data-protection.js  page-specific behaviour
    data/                      fallback content, used only if cms-data/ is missing
      news-samples.js, tech-lab-data.js
  cms-data/                    WRITTEN BY THE CMS ON THE SERVER, never edit, commit or upload
    articles.js, tech-lab-data.js, careers-jobs.js
  assets/                      images and video
```

### How content gets onto a page

| Page | Content source | Fallback when `cms-data/` is missing |
|---|---|---|
| News, Company Insights, homepage "Latest from ESC" | `cms-data/articles.js`, rendered by `js/cms-render.js` | Cards written in the HTML |
| Article pop-ups | `cms-data/articles.js` | `js/data/news-samples.js` and the list in `js/news-blogs.js` |
| Technology & Innovation, case studies | `cms-data/tech-lab-data.js` | `js/data/tech-lab-data.js` |
| Careers | `cms-data/careers-jobs.js` | Job list in `js/careers.js` |
| Contact form | Sent to the Content Studio inbox (`js/contact-form.js`) | Visitors are shown the support e-mail address |

All other text is written in the HTML, with English and German in `data-en` / `data-de` attributes.

## Working on the site

Open any page through a local web server (the CMS data and forms need HTTP, not `file://`):

```bash
cd ESC_Complete_Website
php -S localhost:8081          # or: npx serve -l 8081
```

To see CMS content and send test messages locally, run Content Studio on port 8080 (see `../ESC_CMS/README.md`). `js/config.js` switches to `http://localhost:8080` automatically on localhost.

**After changing a CSS or JS file**, raise its `?v=` value in the `<script>` / `<link>` tags. Browsers cache these files for a month.

## Deployment (BigRock)

Upload the **contents** of `ESC_Complete_Website/` to `public_html`, **except `cms-data/`**. That folder is maintained on the server by Content Studio; uploading a local copy would overwrite live content. It is git-ignored for this reason.

## Before publishing: content to confirm

- Placeholder articles are marked "Sample" and can be replaced or removed in Content Studio.
- Leadership names, portraits and contact e-mails were transcribed from screenshots. Confirm them.
- Office addresses and phone numbers (Contact and Locations pages). Confirm them.
- ISO/IEC 27001 wording: verify scope and certificate details.
- `about-us.html` is not linked from any page (`about.html` is the live About page). Remove it, or link it.
- These images in `assets/` are not used by this site: `blog-ai-utilities@2x.jpg`, `blog-sap-ai@2x.jpg`, `esc-reception.jpg`, `hero-technopark.jpg`, `innovation.jpg`, `loc-technopark-hero.jpg`, `loc-technopark-phase3.png`, `office.jpg`, `tech-hero-robot.jpg`, `technopark.jpg`. Check whether the DVGW site needs any of them before removing.
- Some service photos load from Unsplash, and the office maps from OpenStreetMap (internet required).
