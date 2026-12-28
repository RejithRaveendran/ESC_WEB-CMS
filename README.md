# ESC web projects

Three projects that together run ESC's web presence on BigRock (Multi Domain Linux Hosting, Business: PHP + MySQL).

| Folder | What it is | Address (planned) | Technology |
|---|---|---|---|
| [ESC_Website](ESC_Website/README.md) | Corporate website, EN/DE | www.esc-ind.com | Static HTML, CSS, JavaScript |
| [ESC_DVGW](ESC_DVGW/README.md) | DVGW Certification & German Market Access website (+ client portal) | dvgw.esc-ind.com | React + Vite (public site); Node.js + PostgreSQL (portal, not on BigRock yet) |
| [ESC_CMS](ESC_CMS/README.md) | **ESC Content Studio**: one CMS for both websites | admin.esc-ind.com | PHP + MySQL API, React admin UI |

```
            editors
               │
     admin.esc-ind.com  (ESC Content Studio)
        │            │                 ▲
 publish writes   publish writes       │ form messages (contact, inquiry)
        ▼            ▼                 │
 www.esc-ind.com/   dvgw.esc-ind.com/  │
   cms-data/*.js      content/*.json   │
        │            │                 │
        └── visitors ┴─────────────────┘
```

- **Content**: editors publish in Content Studio, which writes data files into each website's folder on the same server. The websites only read static files, so they stay online even if the CMS is down.
- **Forms**: the ESC contact form and the DVGW inquiry form post to the Content Studio inbox.
- **Never upload** `ESC_Website/ESC_Complete_Website/cms-data/` or the DVGW `content/` folder from a PC; the CMS maintains them on the server.

Start with [ESC_CMS/README.md](ESC_CMS/README.md) for local setup, tests and deployment.
