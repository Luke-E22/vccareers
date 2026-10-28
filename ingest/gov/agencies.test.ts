import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { AGENCIES, agencyRecord, autoFetchDocuments, classSpecUrl, findAgency, getAgency, getDocument, openingsUrl, renderInboxReadme } from "./agencies";
import { AgencySchema, HttpUrl, Slug } from "./contract";
import { blockedReason } from "./fetch";

const repo = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

describe("registry", () => {
  it("has the eleven launch agencies with valid, unique slugs and aliases", () => {
    expect(AGENCIES.map((a) => a.slug)).toEqual([
      "county-of-ventura",
      "city-of-ventura",
      "city-of-oxnard",
      "city-of-port-hueneme",
      "city-of-camarillo",
      "city-of-thousand-oaks",
      "city-of-simi-valley",
      "city-of-moorpark",
      "city-of-santa-paula",
      "city-of-fillmore",
      "city-of-ojai",
    ]);
    const names = AGENCIES.flatMap((a) => [a.slug, ...a.aliases]);
    expect(new Set(names).size).toBe(names.length);
    for (const a of AGENCIES) expect(AgencySchema.safeParse(a).error?.issues, a.slug).toBeUndefined();
  });

  it("strips registry-only fields from the classes.json agency record", () => {
    const rec = agencyRecord(getAgency("county"));
    expect(Object.keys(rec).sort()).toEqual(Object.keys(AgencySchema.shape).sort());
  });

  it("resolves aliases", () => {
    expect(findAgency("County")?.slug).toBe("county-of-ventura");
    expect(findAgency("ventura")?.slug).toBe("city-of-ventura");
    expect(findAgency("toaks")?.slug).toBe("city-of-thousand-oaks");
    expect(findAgency("nowhere")).toBeUndefined();
    expect(() => getAgency("nowhere")).toThrow(/Known: county-of-ventura/);
  });

  it("links employers only where data/employers-sweep.csv has the agency", () => {
    const rows = parse(readFileSync(repo("data/employers-sweep.csv"), "utf8"), { columns: true }) as { slug: string; name: string }[];
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    const byName = new Map(rows.map((r) => [r.name.toLowerCase(), r]));
    for (const a of AGENCIES) {
      if (a.employer_slug) {
        expect(bySlug.get(a.employer_slug)?.name, a.slug).toBe(a.name);
      } else {
        expect(byName.has(a.name.toLowerCase()), `${a.name} is in the CSV; set employer_slug`).toBe(false);
      }
    }
  });

  it("keeps platform fields consistent", () => {
    for (const a of AGENCIES) {
      if (a.platform === "neogov") {
        expect(a.neogov_slug, a.slug).toBeTruthy();
        expect(a.jobs_url).toBe(`https://www.governmentjobs.com/careers/${a.neogov_slug}`);
      } else {
        expect(a.neogov_slug, a.slug).toBeNull();
        expect(a.links.openings).toBe("board_home");
      }
      if (a.links.class_spec === "spec_list") expect(a.class_specs_url, a.slug).not.toBeNull();
    }
  });

  it("documents match each agency's access method and the hosts' rules", () => {
    for (const a of AGENCIES) {
      const ids = a.documents.map((d) => d.id);
      expect(new Set(ids).size, a.slug).toBe(ids.length);
      expect(a.documents.length, a.slug).toBeGreaterThan(0);
      for (const d of a.documents) {
        expect(Slug.safeParse(d.id).success, d.id).toBe(true);
        if (d.url !== null) expect(HttpUrl.safeParse(d.url).success, d.url).toBe(true);
        const expected = a.access === "auto" ? ["auto"] : a.access === "manual_download" ? ["manual_upload"] : ["records_request"];
        expect(expected, `${a.slug}/${d.id}`).toContain(d.access_method);
        if (d.access_method === "auto") expect(blockedReason(d.url ?? ""), d.url ?? "").toBeNull();
        if (d.access_method === "manual_upload") expect(blockedReason(d.url ?? ""), `${d.url} is manual: its host should be on BLOCKED_SOURCES`).not.toBeNull();
        if (d.access_method === "records_request") expect(d.url).toBeNull();
      }
    }
    expect(getDocument(getAgency("oxnard"), "resolution-16067").kind).toBe("resolution");
    expect(() => getDocument(getAgency("oxnard"), "nope")).toThrow(/Known/);
  });

  it("auto-fetches exactly the documents Phase A allows", () => {
    expect(autoFetchDocuments().map((d) => d.document.url).sort()).toEqual(
      [
        "http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf",
        "https://www.ci.port-hueneme.ca.us/DocumentCenter/View/10402",
        "https://www.moorparkca.gov/DocumentCenter/View/20897/2026-4422-Salary-Plan-July-2026",
        "https://www.moorparkca.gov/DocumentCenter/View/20657/Salary-Plan-Hourly-Employees",
        "https://www.spcity.org/DocumentCenter/View/6174",
        "https://www.spcity.org/DocumentCenter/View/6175",
        "https://www.fillmoreca.gov/DocumentCenter/View/807/Public-Pay-Schedule---PDF",
        "https://ojai.ca.gov/DocumentCenter/View/3042/Salary-Schedule",
      ].sort(),
    );
  });
});

describe("links", () => {
  it("builds NEOGOV keyword searches without the confidential marker", () => {
    const county = getAgency("county-of-ventura");
    expect(classSpecUrl(county, "Accounting Assistant I")).toBe("https://www.governmentjobs.com/careers/ventura/classspecs?keywords=Accounting%20Assistant%20I");
    expect(openingsUrl(county, "Parks & Recreation Director")).toBe("https://www.governmentjobs.com/careers/ventura?keywords=Parks%20%26%20Recreation%20Director");
    expect(classSpecUrl(getAgency("oxnard"), "Admin Services Analyst (C)")).toBe("https://www.governmentjobs.com/careers/cityofoxnard/classspecs?keywords=Admin%20Services%20Analyst");
  });

  it("uses the agency's own spec list or board home elsewhere", () => {
    expect(classSpecUrl(getAgency("thousand-oaks"), "Accountant")).toBe("https://toaks.gov/jobdescriptions");
    expect(openingsUrl(getAgency("thousand-oaks"), "Accountant")).toBe("https://www.governmentjobs.com/careers/toaks?keywords=Accountant");
    expect(classSpecUrl(getAgency("ventura"), "Accountant I")).toBe("https://www.cityofventura.ca.gov/941/Job-Descriptions-Salary-Schedule");
    expect(openingsUrl(getAgency("ventura"), "Accountant I")).toBe("https://cityofventura.wd5.myworkdayjobs.com/CityofVentura");
    expect(classSpecUrl(getAgency("fillmore"), "Firefighter")).toBeNull();
    expect(openingsUrl(getAgency("fillmore"), "Firefighter")).toBe("https://www.fillmoreca.gov/Jobs.aspx");
    expect(openingsUrl(getAgency("ojai"), "Lifeguard")).toBe("https://ojaicity.applicantpro.com/jobs/");
    expect(openingsUrl(getAgency("simi"), "Police Officer")).toBe("https://www.calopps.org/city-of-simi-valley");
  });
});

describe("inbox README", () => {
  it("is generated from the registry and lists every manual agency", () => {
    const readme = readFileSync(repo("data/public/inbox/README.md"), "utf8");
    expect(readme).toBe(renderInboxReadme());
    for (const a of AGENCIES.filter((x) => x.access !== "auto")) {
      expect(readme).toContain(`data/public/inbox/${a.slug}/`);
      for (const d of a.documents) if (d.url) expect(readme).toContain(d.url);
    }
    expect(readme).not.toContain("data/public/inbox/county-of-ventura/");
  });
});
