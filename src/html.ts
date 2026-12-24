const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape text before it goes into an HTML template. */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

/** Only allow http(s) links in href attributes. */
export function safeHref(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url, 'https://example.invalid');
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    // fall through
  }
  return '';
}
