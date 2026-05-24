export type InterstitialPage = 'blocked' | 'confirm';

const TARGET_PARAM = 'url';

export function buildInterstitialUrl(
  page: InterstitialPage,
  targetUrl: string,
): string {
  const params = new URLSearchParams({ [TARGET_PARAM]: targetUrl });

  return chrome.runtime.getURL(`${page}.html?${params.toString()}`);
}

export function readTargetUrl(search: string): string | null {
  const params = new URLSearchParams(search);
  const value = params.get(TARGET_PARAM);

  return value && value.length > 0 ? value : null;
}

export function formatTargetUrl(targetUrl: string): string {
  try {
    const url = new URL(targetUrl);
    return `${url.hostname}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return targetUrl;
  }
}
