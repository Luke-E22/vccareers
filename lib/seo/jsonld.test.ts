import { describe, expect, it } from "vitest";
import { breadcrumbs, occupation, serializeJsonLd } from "./jsonld";

describe("json-ld", () => {
  const base = { slug: "electrician", title: "Electrician", summary: "Wire homes.", onetCodes: ["47-2111.00"], educationLevel: "high_school", entryPayAnnual: null, payAsOf: null };
  it("omits estimatedSalary without pay data", () => {
    expect(occupation({ ...base, medianPayAnnual: null })).not.toHaveProperty("estimatedSalary");
    expect(occupation({ ...base, medianPayAnnual: 50000 })).toHaveProperty("estimatedSalary");
  });
  it("numbers breadcrumb positions from 1", () => {
    const b = breadcrumbs([{ name: "Quiz", path: "/quiz" }, { name: "Careers", path: "/quiz/careers" }]);
    expect((b.itemListElement as { position: number }[]).map((i) => i.position)).toEqual([1, 2]);
  });
  it("escapes < in serialized output", () => {
    expect(serializeJsonLd({ name: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});
