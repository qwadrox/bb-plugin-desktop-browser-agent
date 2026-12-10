// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://example.org/" }
import { afterEach, describe, expect, it } from "vitest";
import { extractPage } from "./browser-extension/src/page.js";

function fixture(head: string, body: string): void {
  document.head.innerHTML = head;
  document.body.innerHTML = body;
  Object.defineProperty(document, "readyState", { value: "complete", configurable: true });
  window.history.replaceState(null, "", "/article");
}
afterEach(() => { document.head.innerHTML = ""; document.body.innerHTML = ""; });

describe("fixed public DOM extraction", () => {
  it("collects SEO, social, ordered headings and ordinary article text without changing DOM", () => {
    fixture(`<title>Public guide</title><meta name="description" content="A public guide"><meta name="keywords" content="guide, travel"><meta name="robots" content="index,follow"><link rel="canonical" href="/guide"><link rel="alternate" hreflang="es" href="/es/guide"><meta property="og:title" content="Guide"><meta name="twitter:image" content="/cover.png">`, `<nav>Navigation</nav><article><h1>Guide</h1><p>A useful public paragraph with facts.</p><h2>Details</h2><p>More facts here.</p><img src="/cover.png" alt="The coast"><form><input value="private-field"></form></article>`);
    document.documentElement.lang = "en";
    const before = document.documentElement.outerHTML;
    const page = extractPage({ tab_id: 7, requested_url: "https://example.org/start" });
    expect(page.features).toMatchObject({ title: "Public guide", description: "A public guide", keywords: "guide, travel", lang: "en", headings: [{ level: 1, text: "Guide" }, { level: 2, text: "Details" }] });
    expect(page.features.visible_text).toContain("A useful public paragraph with facts.");
    expect(page.features.visible_text).not.toContain("Navigation");
    expect(page.social).toContainEqual({ name: "og:title", content: "Guide" });
    expect(page.images[0]).toMatchObject({ alt: "The coast", source: "img" });
    expect(page.scope.body).toBe("article");
    expect(page.provenance).toMatchObject({ tab_id: 7, requested_url_source: "caller", requested_url: "https://example.org/start", final_url_source: "document.location" });
    expect(page.coverage.description).toEqual({ status: "present", complete: true, reasons: [] });
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it("removes private values and repeated URL secrets from every emitted field", () => {
    fixture(`<title>Guide FORM_SENTINEL URL_SENTINEL META_SENTINEL ACCOUNT_SENTINEL</title><meta name="csrf-token" content="META_SENTINEL"><meta property="og:image" content="https://reader:PASS_SENTINEL@example.org/cover?token=URL_SENTINEL#secret=HASH_SENTINEL"><meta name="arbitrary" content="ARBITRARY_SENTINEL"><script>const secret = 'SCRIPT_SENTINEL';</script>`, `<article><h1>Public guide</h1><p>FORM_SENTINEL URL_SENTINEL META_SENTINEL ACCOUNT_SENTINEL PASS_SENTINEL HASH_SENTINEL</p><img src="/image?access_token=IMAGE_SENTINEL" alt="FORM_SENTINEL IMAGE_SENTINEL"><form><input data-private value="FORM_SENTINEL"></form><div class="account"><p>ACCOUNT_SENTINEL</p></div><div contenteditable>EDITABLE_SENTINEL</div><p hidden>HIDDEN_SENTINEL</p></article>`);
    const page = extractPage({ tab_id: 1, requested_url: "https://example.org/start?auth=REQUEST_SENTINEL#token=REQUEST_HASH" });
    const json = JSON.stringify(page);
    for (const secret of ["FORM_SENTINEL", "URL_SENTINEL", "META_SENTINEL", "ACCOUNT_SENTINEL", "PASS_SENTINEL", "HASH_SENTINEL", "IMAGE_SENTINEL", "EDITABLE_SENTINEL", "HIDDEN_SENTINEL", "ARBITRARY_SENTINEL", "SCRIPT_SENTINEL", "REQUEST_SENTINEL", "REQUEST_HASH"]) expect(json).not.toContain(secret);
    expect(page.redactions.count).toBeGreaterThan(0);
    expect(page.provenance.requested_url).toBe("https://example.org/start");
    expect(page.social).toContainEqual({ name: "og:image", content: "https://example.org/cover" });
    expect(page.coverage.title.complete).toBe(false);
    expect(page.status).toBe("partial");
  });

  it("preserves public URLs and International text with ordinary checkbox and radio defaults", () => {
    fixture("<title>International information</title>", `<article><h1>International information</h1><p>International public travel facts.</p><form><label>CONTROL_LABEL_SENTINEL<input type="checkbox" name="boarding"></label><input type="radio" name="seat"></form></article>`);
    window.history.replaceState(null, "", "/information");
    const page = extractPage({ tab_id: 1, requested_url: "https://example.org/information" });
    expect(page.provenance).toMatchObject({ requested_url: "https://example.org/information", document_url: "https://example.org/information", final_url: "https://example.org/information" });
    expect(page.features.title).toBe("International information");
    expect(page.features.visible_text).toBe("International information\nInternational public travel facts.");
    expect(JSON.stringify(page)).not.toContain("CONTROL_LABEL_SENTINEL");
    expect(page.redactions.count).toBe(0);
  });

  it("preserves a public country URL without learning public select values or option text", () => {
    for (const [value, label] of [["PublicCountry", "COUNTRY_OPTION_SENTINEL"], ["SELECT_VALUE_SENTINEL", "PublicCountry"]]) {
      fixture("<title>International country guide</title>", `<article><p>International public facts.</p><form><label>FILTER_LABEL_SENTINEL<select name="country-code"><option value="${value}" selected>${label}</option><option value="OtherCountry">OTHER_OPTION_SENTINEL</option></select></label></form></article>`);
      window.history.replaceState(null, "", "/country/PublicCountry");
      const page = extractPage({ tab_id: 1, requested_url: "https://example.org/country/PublicCountry" });
      expect(page.provenance).toMatchObject({ requested_url: "https://example.org/country/PublicCountry", document_url: "https://example.org/country/PublicCountry", final_url: "https://example.org/country/PublicCountry" });
      expect(page.features.title).toBe("International country guide");
      expect(page.features.visible_text).toBe("International public facts.");
      for (const marker of ["FILTER_LABEL_SENTINEL", "COUNTRY_OPTION_SENTINEL", "OTHER_OPTION_SENTINEL", "SELECT_VALUE_SENTINEL"]) expect(JSON.stringify(page)).not.toContain(marker);
      expect(page.redactions.count).toBe(0);
    }
  });

  it("preserves public search and hidden filter values in URLs and prose", () => {
    for (const [type, name] of [["search", "q"], ["hidden", "country"]]) {
      fixture("<title>International information about PublicCountry</title>", `<article><p>International information about PublicCountry.</p><form><label>FILTER_LABEL_SENTINEL<input type="${type}" name="${name}" value="PublicCountry"></label><input type="${type}" name="filter" value="CONTROL_VALUE_SENTINEL"></form></article>`);
      window.history.replaceState(null, "", "/country/PublicCountry");
      const page = extractPage({ tab_id: 1, requested_url: "https://example.org/country/PublicCountry" });
      expect(page.provenance).toMatchObject({ requested_url: "https://example.org/country/PublicCountry", document_url: "https://example.org/country/PublicCountry", final_url: "https://example.org/country/PublicCountry" });
      expect(page.features.title).toBe("International information about PublicCountry");
      expect(page.features.visible_text).toBe("International information about PublicCountry.");
      expect(JSON.stringify(page)).not.toContain("FILTER_LABEL_SENTINEL");
      expect(JSON.stringify(page)).not.toContain("CONTROL_VALUE_SENTINEL");
      expect(page.redactions.count).toBe(0);
    }
  });

  it("still learns explicit auth, password and token controls including private selects", () => {
    const sentinels = ["PASSWORD_CONTROL_SENTINEL", "CSRF_CONTROL_SENTINEL", "AUTH_CONTROL_SENTINEL", "TOKEN_SELECT_SENTINEL", "TOKEN_OPTION_SENTINEL", "PRIVATE_SELECT_SENTINEL", "PRIVATE_OPTION_SENTINEL", "ACCOUNT_SELECT_SENTINEL", "ACCOUNT_OPTION_SENTINEL", "PRIVATE_SEARCH_SENTINEL", "PRIVATE_HIDDEN_SENTINEL"];
    fixture(`<title>${sentinels.join(" ")}</title>`, `<article><p>Public facts ${sentinels.join(" ")}.</p><form><input type="search" data-private value="PRIVATE_SEARCH_SENTINEL"><input type="hidden" name="token" value="PRIVATE_HIDDEN_SENTINEL"><input type="password" value="PASSWORD_CONTROL_SENTINEL"><input name="csrf-token" value="CSRF_CONTROL_SENTINEL"><input type="checkbox" name="auth" value="AUTH_CONTROL_SENTINEL"><select name="token"><option value="TOKEN_SELECT_SENTINEL">TOKEN_OPTION_SENTINEL</option></select><select data-private><option value="PRIVATE_SELECT_SENTINEL">PRIVATE_OPTION_SENTINEL</option></select><div class="account"><select name="countries"><option value="ACCOUNT_SELECT_SENTINEL">ACCOUNT_OPTION_SENTINEL</option></select></div></form></article>`);
    const page = extractPage({ tab_id: 1, requested_url: "https://example.org/private/TOKEN_SELECT_SENTINEL" });
    expect(page.provenance.requested_url).toBeNull();
    expect(page.coverage.requested_url.reasons).toContain("excluded_sensitive_url");
    for (const sentinel of sentinels) expect(JSON.stringify(page)).not.toContain(sentinel);
    expect(page.features.visible_text).toContain("Public facts");
    expect(page.redactions.count).toBeGreaterThan(0);
    expect(page.coverage.title.reasons).toContain("redacted");
  });

  it("redacts repeated secrets discovered in prose and collected text metadata", () => {
    fixture(`<title>Metadata META_TEXT_SENTINEL and body TEXT_ONLY_SENTINEL</title><meta name="description" content="Public reference https://example.org/image?token=META_TEXT_SENTINEL">`, `<article><p>Public link https://example.org/image?token=TEXT_ONLY_SENTINEL and repeated value TEXT_ONLY_SENTINEL.</p></article>`);
    const page = extractPage({ tab_id: 1 });
    const json = JSON.stringify(page);
    expect(json).not.toContain("TEXT_ONLY_SENTINEL");
    expect(json).not.toContain("META_TEXT_SENTINEL");
    expect(page.features.visible_text).toContain("Public link https://example.org/image");
    expect(page.redactions.count).toBeGreaterThan(0);
    expect(page.redactions.reasons).toContain("sensitive_value");
    expect(page.coverage.title.complete).toBe(false);
  });

  it("fails closed when text exceeds the privacy scan bound before a secret URL", () => {
    fixture("<title>BEYOND_TEXT_BOUND_SENTINEL</title>", `<article><p>${"a".repeat(40_001)} https://example.org/image?token=BEYOND_TEXT_BOUND_SENTINEL</p></article>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.status).toBe("failed");
    expect(JSON.stringify(page)).not.toContain("BEYOND_TEXT_BOUND_SENTINEL");
    expect(page.errors).toContain("privacy_scan_limit");
    expect(Object.values(page.coverage).every((entry) => entry.status === "unknown")).toBe(true);
  });

  it("excludes lowercase SVG and inline scripts across namespaces", () => {
    fixture("<title>Public article</title>", `<article><p>Public facts.</p><svg><script style="display:block">const privateKey = "INLINE_SVG_SENTINEL";</script><foreignObject><article>SVG_ARTICLE_SENTINEL</article></foreignObject></svg></article>`);
    const page = extractPage({ tab_id: 1 });
    const json = JSON.stringify(page);
    expect(json).not.toContain("INLINE_SVG_SENTINEL");
    expect(json).not.toContain("SVG_ARTICLE_SENTINEL");
    expect(page.features.visible_text).toBe("Public facts.");
    expect(page.coverage.visible_text).toEqual({ status: "present", complete: true, reasons: [] });
  });

  it("keeps public navigation words and chooses an eligible article", () => {
    fixture("<title>Travel</title>", `<nav>Travel</nav><form><article><h1>Private form</h1></article></form><div hidden><article>Hidden article</article></div><article><h1>Travel</h1><p>Public travel facts.</p></article>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.features.title).toBe("Travel");
    expect(page.features.visible_text).toContain("Public travel facts.");
    expect(page.features.visible_text).not.toContain("Private form");
    expect(page.features.visible_text).not.toContain("Hidden article");
  });

  it("redacts secrets from selected image references before emitting repeated prose", () => {
    fixture("<title>SELECTED_SENTINEL SRCSET_SENTINEL</title>", `<article><p>SELECTED_SENTINEL SRCSET_SENTINEL public image facts.</p><img id=selected src="/cover.png" srcset="/large.png?token=SRCSET_SENTINEL 2x"></article>`);
    Object.defineProperty(document.getElementById("selected"), "currentSrc", { value: "https://example.org/selected.png?auth=SELECTED_SENTINEL" });
    const page = extractPage({ tab_id: 1 });
    expect(JSON.stringify(page)).not.toContain("SELECTED_SENTINEL");
    expect(JSON.stringify(page)).not.toContain("SRCSET_SENTINEL");
    expect(page.images[0]!.url).toBe("https://example.org/selected.png");
  });

  it("reports explicit application loading state after the document finishes", () => {
    fixture("<title>Article</title>", `<main aria-busy="true"><h1>Article</h1><div role="progressbar">Loading...</div></main>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.status).toBe("partial");
    expect(page.coverage.visible_text.reasons).toContain("loading_indicator");
    expect(page.coverage.images.status).toBe("unknown");
  });

  it("does not fabricate missing image URLs and still redacts URLs with malformed credentials", () => {
    fixture(`<title>ENCODED_SENTINEL</title><meta property="og:image" content="">`, `<article><p>Public facts ENCODED_SENTINEL.</p><img><img src="https://bad%ZZ:password@example.org/image?token=ENCODED_SENTINEL"></article>`);
    const page = extractPage({ tab_id: 1 });
    expect(JSON.stringify(page)).not.toContain("ENCODED_SENTINEL");
    expect(page.images).toHaveLength(1);
    expect(page.images[0]!.url).toBe("https://example.org/image");
    expect(page.social).toEqual([]);
    expect(page.coverage.social.status).toBe("unknown");
    expect(page.coverage.images.complete).toBe(false);
  });

  it("does not claim absent fields when private regions were excluded", () => {
    fixture("<title>Public article</title>", `<article><p>Public facts.</p><form><h1>Private heading</h1><img src="/private.png"></form></article>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.features.headings).toEqual([]);
    expect(page.coverage.headings).toEqual({ status: "unknown", complete: false, reasons: ["private_regions_excluded"] });
    expect(page.coverage.images.status).toBe("unknown");
    expect(page.coverage.visible_text.complete).toBe(false);
    expect(page.status).toBe("partial");
  });

  it("distinguishes complete absent metadata from loading and empty body", () => {
    fixture("<title>Article</title>", "<main><p>Ordinary article facts.</p></main>");
    const complete = extractPage({ tab_id: 1 });
    expect(complete.coverage.description).toEqual({ status: "not_present", complete: true, reasons: [] });
    expect(complete.coverage.requested_url.status).toBe("unknown");
    expect(complete.status).toBe("complete");
    Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
    const loading = extractPage({ tab_id: 1 });
    expect(loading.coverage.description.status).toBe("unknown");
    expect(loading.coverage.visible_text.complete).toBe(false);
    fixture("", "<p>Loading...</p>");
    expect(extractPage({ tab_id: 1 }).status).toBe("partial");
    fixture("", "");
    const empty = extractPage({ tab_id: 1 });
    expect(empty.coverage.visible_text.status).toBe("unknown");
    expect(empty.coverage.visible_text.reasons).toContain("empty_or_loading_body");
  });

  it("bounds article text and payload while keeping valid structured output", () => {
    fixture("<title>Long guide</title>", `<article><h1>Guide</h1>${Array.from({ length: 80 }, (_, index) => `<p>Paragraph ${index}: ${"public text ".repeat(100)}</p>`).join("")}${Array.from({ length: 120 }, (_, index) => `<img src="/image-${index}.png" alt="${"coast ".repeat(300)}">`).join("")}</article>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.truncated).toBe(true);
    expect(page.features.visible_text.length).toBeLessThanOrEqual(40_000);
    expect(JSON.stringify(page).length).toBeLessThanOrEqual(60_000);
    expect(page.images.length).toBeLessThanOrEqual(100);
    expect(page.coverage.visible_text.complete).toBe(false);
    expect(page.coverage.images.complete).toBe(false);
  });

  it("fails closed when the privacy scan cannot finish", () => {
    fixture("<title>Do not emit an uninspected secret</title>", `<article>${"<i>text</i>".repeat(10_100)}<input value="LATE_SENTINEL"></article>`);
    const page = extractPage({ tab_id: 1 });
    expect(page.status).toBe("failed");
    expect(page.features.title).toBeNull();
    expect(page.features.visible_text).toBe("");
    expect(page.errors).toContain("privacy_scan_limit");
    expect(Object.values(page.coverage).every((entry) => entry.status === "unknown")).toBe(true);
  });

  it("reports excluded frames and shadow roots, and excludes private page scope", () => {
    fixture("", "<main><p>Public facts.</p><iframe></iframe><div id=shadow></div></main>");
    document.getElementById("shadow")!.attachShadow({ mode: "open" }).innerHTML = "<p>Shadow facts</p>";
    const page = extractPage({ tab_id: 1 });
    expect(page.coverage.visible_text.reasons).toContain("frames_excluded");
    expect(page.coverage.visible_text.reasons).toContain("shadow_roots_excluded");
    window.history.replaceState(null, "", "/account");
    expect(extractPage({ tab_id: 1 }).errors).toContain("private_page_excluded");
  });
});
