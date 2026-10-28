import { describe, expect, it } from "vitest";
import { COUNTY_CITIES, regionForCity, regionsForCities } from "./geo";

describe("geo", () => {
  it("maps every incorporated city to a region", () => {
    for (const city of COUNTY_CITIES) expect(regionForCity(city)).not.toBeNull();
  });
  it("follows the quiz grouping", () => {
    expect(regionForCity("Oxnard")).toBe("west");
    expect(regionForCity("simi valley")).toBe("east");
    expect(regionForCity("Ojai")).toBe("santa_clara_valley");
    expect(regionForCity("Los Angeles")).toBeNull();
  });
  it("dedupes and orders regions", () => {
    expect(regionsForCities(["Moorpark", "Oxnard", "Ventura", "Nowhere"])).toEqual(["west", "east"]);
  });
});
