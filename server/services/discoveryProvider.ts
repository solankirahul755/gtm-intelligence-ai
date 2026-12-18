import { normalizeDomain, validatePublicHttpUrl } from '../domain/security.ts';

export interface ProviderStatusReport {
  searchProviderConfigured: boolean;
  searchProviderName: string;
  geminiConfigured: boolean;
  availableDiscoveryModes: Array<{
    id: string;
    label: string;
    configured: boolean;
    note: string;
  }>;
}

export function getProviderStatuses(): ProviderStatusReport {
  const hasSearchKey = Boolean(process.env.SEARCH_API_KEY?.trim());
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY?.trim() !== 'MY_GEMINI_API_KEY',
  );

  return {
    searchProviderConfigured: hasSearchKey,
    searchProviderName: hasSearchKey ? 'Configured Search API' : 'Not Configured',
    geminiConfigured: hasGeminiKey,
    availableDiscoveryModes: [
      {
        id: 'public_website',
        label: 'Public Website Metadata Adapter',
        configured: true,
        note: 'Fetches public title and meta description from explicit HTTPS URLs (respects timeouts and blocks private IPs).',
      },
      {
        id: 'csv_import',
        label: 'CSV Import Adapter',
        configured: true,
        note: 'Imports company lists with automatic domain deduplication and validation.',
      },
      {
        id: 'manual_entry',
        label: 'Manual Research Entry',
        configured: true,
        note: 'Add verified accounts, tech stack, signals, and source URLs directly.',
      },
      {
        id: 'search_api',
        label: 'External Search API Adapter',
        configured: hasSearchKey,
        note: hasSearchKey
          ? 'External search provider active.'
          : 'No SEARCH_API_KEY configured — live web search disabled rather than simulated.',
      },
    ],
  };
}

export interface WebsiteMetadataResult {
  success: boolean;
  url: string;
  normalizedDomain: string;
  pageTitle: string;
  metaDescription: string;
  fetchStatus: 'fetched' | 'unavailable';
  message: string;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchPublicWebsiteMetadata(rawUrl: string): Promise<WebsiteMetadataResult> {
  const check = validatePublicHttpUrl(rawUrl);
  if (!check.valid || !check.normalizedUrl) {
    return {
      success: false,
      url: rawUrl,
      normalizedDomain: normalizeDomain(rawUrl),
      pageTitle: '',
      metaDescription: '',
      fetchStatus: 'unavailable',
      message: check.error || 'Invalid public URL',
    };
  }

  const targetUrl = check.normalizedUrl;
  const domain = normalizeDomain(targetUrl);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'GTM-Intelligence-AI-Metadata-Reader/1.0 (+public-meta-only)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        success: false,
        url: targetUrl,
        normalizedDomain: domain,
        pageTitle: '',
        metaDescription: '',
        fetchStatus: 'unavailable',
        message: `Website returned HTTP ${res.status}; metadata unavailable.`,
      };
    }

    const html = (await res.text()).slice(0, 100_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const metaDescMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i) ??
      html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i);

    const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
    const metaDescription = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]) : '';

    return {
      success: Boolean(pageTitle || metaDescription),
      url: targetUrl,
      normalizedDomain: domain,
      pageTitle,
      metaDescription,
      fetchStatus: pageTitle || metaDescription ? 'fetched' : 'unavailable',
      message:
        pageTitle || metaDescription
          ? 'Public HTML metadata extracted.'
          : 'Page reachable but no title or meta description tags found.',
    };
  } catch {
    return {
      success: false,
      url: targetUrl,
      normalizedDomain: domain,
      pageTitle: '',
      metaDescription: '',
      fetchStatus: 'unavailable',
      message: 'Public website could not be reached or blocked automated metadata fetch.',
    };
  }
}
