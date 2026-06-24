// Stopgap blocklist: silently denies known abusers at signup by email (they
// farmed free credits via Gmail +aliases). Tuning notes:
//   - substrings must be DISTINCTIVE ("robg" is safe, "ines" hits martines/vinesh)
//   - for non-distinctive addresses use an exact canonical entry instead

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

// Collapse aliases to one inbox: lowercase, strip "+tag", and for Google drop
// dots + treat googlemail.com as gmail.com.
export function canonicalizeEmail(email: string | null | undefined): string {
  const trimmed = (email ?? "").trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return trimmed;

  let local = trimmed.slice(0, at);
  let domain = trimmed.slice(at + 1);

  const plus = local.indexOf("+");
  if (plus !== -1) local = local.slice(0, plus);

  if (GMAIL_DOMAINS.has(domain)) {
    local = local.split(".").join("");
    domain = "gmail.com";
  }

  return `${local}@${domain}`;
}

const BLOCKED_EMAIL_SUBSTRINGS: readonly string[] = ["robg"]; // distinctive tokens only
const BLOCKED_EMAIL_CANONICALS = new Set<string>([
  canonicalizeEmail("ines.translate@gmail.com"), // exact: "ines" too broad as a substring
]);

function localPartOf(canonical: string): string {
  const at = canonical.indexOf("@");
  return at === -1 ? canonical : canonical.slice(0, at);
}

export function isEmailBlocked(email: string | null | undefined): boolean {
  if (!email) return false;
  const canonical = canonicalizeEmail(email);
  if (BLOCKED_EMAIL_CANONICALS.has(canonical)) return true;
  const local = localPartOf(canonical);
  return BLOCKED_EMAIL_SUBSTRINGS.some((s) => local.includes(s));
}
