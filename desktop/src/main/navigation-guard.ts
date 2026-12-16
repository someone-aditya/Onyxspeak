export function isTrustedNavigationUrl(targetUrl: string, devRendererUrl?: string): boolean {
  if (!targetUrl) return false;
  if (targetUrl.startsWith("data:text/html;")) return true;
  if (devRendererUrl) {
    try {
      const targetParsed = new URL(targetUrl);
      const devParsed = new URL(devRendererUrl);
      return targetParsed.origin === devParsed.origin;
    } catch {
      return false;
    }
  }
  return targetUrl.startsWith("file://");
}
