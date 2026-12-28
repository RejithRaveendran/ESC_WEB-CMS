// Client for ESC Content Studio, the shared CMS of the ESC websites.
//
// VITE_CMS_URL (see frontend/.env.production) is the CMS address, e.g. https://admin.esc-ind.com.
// When it is not set (local development without the CMS), callers fall back to this site's own API.

import { ApiError } from './api';

export const CMS_URL: string | undefined = import.meta.env.VITE_CMS_URL?.replace(/\/$/, '') || undefined;

/** Sends a website form to the CMS inbox. Returns the reference number shown to the visitor. */
export async function submitCmsForm(form: string, values: Record<string, string>): Promise<{ reference: string }> {
  let res: Response;
  try {
    res = await fetch(`${CMS_URL}/api/public/forms/dvgw/${form}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(values),
    });
  } catch {
    throw new ApiError(0, 'The server could not be reached. Please check your connection and try again.');
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    // The CMS returns one message per field; the form expects a list per field.
    const fields = data?.fields ? Object.fromEntries(Object.entries(data.fields as Record<string, string>).map(([k, v]) => [k, [v]])) : undefined;
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, fields);
  }
  return data as { reference: string };
}
