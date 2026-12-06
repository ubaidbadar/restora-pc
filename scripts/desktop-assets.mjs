// Ignore raw JS/CSS bodies when examining HTML markup, but keep opening tags.
export function assertEmbedded(html) {
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, (element) => element.slice(0, element.indexOf('>') + 1));
  if (/<(?:script|link)\b[^>]*(?:src|href)="\/assets\/[^"]+\.(?:js|css)"/i.test(markup)) {
    throw new Error('Desktop build still references separate JS/CSS assets');
  }
  if (!/<script\b[^>]*\btype="module"[^>]*>/i.test(markup)) throw new Error('Desktop module missing');
}
