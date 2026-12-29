import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddonsStep } from "../components/AddonsStep";
import { ADDONS, TIERS } from "./catalog";
import { calculate } from "./calculate";
import { DEFAULT_CONTACT, DEFAULT_INPUT } from "./defaults";
import { buildMailto, buildSummaryText } from "./present";
import { parseEstimateQuery } from "./query";
import { withTier } from "./selection";
import type { TierId } from "./types";

const TIERS_TO_CHECK: TierId[] = ["seed", "essentials", "optimum", "growth", "custom"];
const REVISIONS = "Revisions until you’re happy, within the agreed pages.";
const OLD_WORDING = /(?:review|extra|additional) rounds?|\$250|extraReviewRounds|reviewsIncluded|extraReviewCents/i;
const noop = () => {};

function decode(html: string): string {
  return html.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

describe("revisions until the client is happy", () => {
  it.each(TIERS_TO_CHECK)("renders an included revisions row for %s", (tier) => {
    const input = withTier({ ...DEFAULT_INPUT }, tier);
    const estimate = calculate(input);
    const html = decode(renderToStaticMarkup(createElement(AddonsStep, {
      input,
      estimate,
      notices: estimate.notices,
      detailsOpen: true,
      onPatch: noop,
      onPages: noop,
      onTier: noop,
      onDetails: noop,
    })));
    expect(html).not.toMatch(OLD_WORDING);
    expect(html).not.toContain('id="reviews-l"');
    const row = html.match(/<div class="row included-row">[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(row).toContain('<span class="name">Revisions</span>');
    expect(row).toContain('<span class="desc">Until you’re happy, within the agreed pages.</span>');
    expect(row).toContain('<span class="price num">Included</span>');
    expect(row).not.toMatch(/<(input|button|select|textarea|svg|label)\b/);
  });

  it.each(TIERS_TO_CHECK)("states the revision policy in %s quotes and ignores retired link options", (tier) => {
    const base = withTier({ ...DEFAULT_INPUT }, tier);
    const linked = parseEstimateQuery("?tier=" + tier + "&reviews=2");
    expect(linked).toEqual(base);
    expect(parseEstimateQuery("?reviews=2")).toBeNull();
    const estimate = calculate(base);
    const summary = buildSummaryText(estimate, DEFAULT_CONTACT);
    const email = new URL(buildMailto(estimate, DEFAULT_CONTACT));
    for (const output of [JSON.stringify(estimate), summary]) {
      expect(output).not.toMatch(/review rounds?|extra rounds?|extraReviewRounds|reviewsIncluded/i);
    }
    const body = email.searchParams.get("body") ?? "";
    expect(summary).toContain("- " + REVISIONS);
    expect(body).toContain("- " + REVISIONS);
    expect(summary).not.toContain("you're happy");
    expect(body).not.toContain("you're happy");
    expect(email.pathname).toBe("leeph@leephstudio.com");
    expect(estimate.lines.some((line) => line.id === "reviews")).toBe(false);
    expect(ADDONS).not.toHaveProperty("extraReviewCents");
    if (tier !== "custom") {
      expect(estimate.included).toContain(REVISIONS);
    }
  });

  it("uses the curly apostrophe in Seed timing and Growth guidance", () => {
    const seed = calculate(withTier({ ...DEFAULT_INPUT }, "seed"));
    expect(seed.turnaround).toContain("Launch about 5 business days after that content arrives. " + REVISIONS);
    const estimate = calculate({ ...withTier({ ...DEFAULT_INPUT }, "essentials"), multipleForms: true });
    const notice = estimate.notices.find((item) => item.id === "multiple-forms");
    expect(notice?.body).toBe(
      "Growth ($4,000) is the package with more than one form. It also includes Careers, Framer CMS, and richer motion. " + REVISIONS,
    );
  });

  it("keeps every package price", () => {
    const expected: Record<TierId, number | null> = {
      seed: 50_000,
      essentials: 120_000,
      optimum: 200_000,
      growth: 400_000,
      custom: null,
    };
    for (const tier of TIERS_TO_CHECK) {
      expect(TIERS[tier].priceCents).toBe(expected[tier]);
      expect(calculate(withTier({ ...DEFAULT_INPUT }, tier)).oneTimeCents).toBe(expected[tier]);
    }
  });
});
