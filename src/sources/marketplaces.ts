// Marketplaces whose Terms forbid automated access to their pages: Whop ToS and Developer Terms
// (¶23, ¶64, ¶67), Gumroad ToS, Etsy Terms of Use §6 (¶54-¶59, including any use of Etsy data
// for prompting an AI system). Owner decision 2026-11-14: no agent or script opens these pages;
// Flow A reads the owner's screenshots of Gumroad and Whop instead, and leaves Etsy out.
export const MARKETPLACE_HOSTS = ["whop.com", "www.whop.com", "gumroad.com", "www.gumroad.com", "etsy.com", "www.etsy.com"] as const;

const ROOTS = ["whop.com", "gumroad.com", "etsy.com"];

// True for the marketplaces and every subdomain (a Gumroad creator's `name.gumroad.com`).
export function isMarketplaceUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return ROOTS.some((r) => host === r || host.endsWith(`.${r}`));
}
