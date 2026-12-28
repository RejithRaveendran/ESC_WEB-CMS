/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** ESC Content Studio address, e.g. https://admin.esc-ind.com. Inquiries go to its inbox when set. */
  readonly VITE_CMS_URL?: string;
  /** Where the CMS publishes this site's content files. Default: /content */
  readonly VITE_CONTENT_URL?: string;
  /** 'false' hides the client portal (static hosting without the Node.js backend). */
  readonly VITE_PORTAL_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
