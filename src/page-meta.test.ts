// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pageMeta } from "../browser-extension/src/page.js";

// As the extension runs it: serialized on its own, so it must not reach outside its body.
const runInPage = new Function(`return (${pageMeta.toString()})();`) as typeof pageMeta;

describe("pageMeta", () => {
  it("reads the head's title, description, canonical, lang and og:/twitter: tags", () => {
    document.documentElement.setAttribute("lang", "en-GB");
    document.head.innerHTML = `
      <title>  Socks
        for sale </title>
      <meta name="Description" content="Warm socks.">
      <link rel="canonical" href="/p/socks?colour=red&access_token=abc&sig=1#reviews">
      <meta property="og:title" content="Socks">
      <meta property="og:image" content="https://cdn.example.com/s.jpg?api_key=k&w=600">
      <meta name="twitter:card" content="summary">
      <meta name="viewport" content="width=device-width">
      <meta property="og:empty" content="">`;
    expect(runInPage()).toEqual({
      title: "Socks for sale",
      description: "Warm socks.",
      canonical: "http://localhost:3000/p/socks?colour=red",
      lang: "en-GB",
      tags: [
        ["og:title", "Socks"],
        ["og:image", "https://cdn.example.com/s.jpg?w=600"],
        ["twitter:card", "summary"],
      ],
    });
  });

  it("cleans pre-signed, relative and user:pass URLs but keeps harmless parameters", () => {
    document.head.innerHTML = `
      <link rel="canonical" href="https://user:pass@example.com/a?keyword=socks&author=me&sessionid=1">
      <meta property="og:image" content="https://bucket.s3.amazonaws.com/s.jpg?X-Amz-Credential=c&X-Amz-Signature=s&Key-Pair-Id=k&w=1">
      <meta property="og:image:secure_url" content="//cdn.example.com/s.jpg?token=t#f">
      <meta property="og:url" content="/p/socks?auth=a">`;
    expect(runInPage()).toMatchObject({
      canonical: "https://example.com/a?keyword=socks&author=me",
      tags: [
        ["og:image", "https://bucket.s3.amazonaws.com/s.jpg?w=1"],
        ["og:image:secure_url", "http://cdn.example.com/s.jpg"],
        ["og:url", "http://localhost:3000/p/socks"],
      ],
    });
  });

  it("leaves out what the page lacks, and caps tags and values", () => {
    document.documentElement.removeAttribute("lang");
    document.head.innerHTML = Array.from({ length: 30 }, (_, index) => `<meta property="og:n${index}" content="${"x".repeat(900)}">`).join("");
    const meta = runInPage();
    expect(Object.keys(meta)).toEqual(["tags"]);
    expect(meta.tags).toHaveLength(20);
    expect(meta.tags?.[0]?.[1]).toHaveLength(500);
    document.head.innerHTML = "";
    expect(runInPage()).toEqual({});
  });
});
