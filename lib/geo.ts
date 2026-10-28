/**
 * Ventura County geography for the quiz region question (SPEC 8.2 Q37) and employer regions (SPEC 7).
 * west: Ventura, Oxnard, Port Hueneme, Camarillo. east: Thousand Oaks, Simi Valley, Moorpark.
 * santa_clara_valley: Santa Paula, Fillmore, Ojai. Unincorporated communities map to the nearest group.
 */
export type Region = "west" | "east" | "santa_clara_valley";

export const REGIONS: { value: Region; label: string; cities: string }[] = [
  { value: "west", label: "West County", cities: "Ventura, Oxnard, Port Hueneme, Camarillo" },
  { value: "east", label: "East County", cities: "Thousand Oaks, Simi Valley, Moorpark" },
  { value: "santa_clara_valley", label: "The valley", cities: "Santa Paula, Fillmore, Ojai" },
];

/** The ten incorporated cities, canonical spelling. */
export const COUNTY_CITIES = [
  "Camarillo",
  "Fillmore",
  "Moorpark",
  "Ojai",
  "Oxnard",
  "Port Hueneme",
  "Santa Paula",
  "Simi Valley",
  "Thousand Oaks",
  "Ventura",
] as const;

const CITY_REGION: Record<string, Region> = {
  ventura: "west",
  "san buenaventura": "west",
  oxnard: "west",
  "port hueneme": "west",
  camarillo: "west",
  saticoy: "west",
  "el rio": "west",
  somis: "west",
  "point mugu": "west",
  "channel islands beach": "west",
  "thousand oaks": "east",
  "newbury park": "east",
  "westlake village": "east",
  "oak park": "east",
  "simi valley": "east",
  moorpark: "east",
  "santa rosa valley": "east",
  "bell canyon": "east",
  "santa paula": "santa_clara_valley",
  fillmore: "santa_clara_valley",
  piru: "santa_clara_valley",
  ojai: "santa_clara_valley",
  "oak view": "santa_clara_valley",
  "meiners oaks": "santa_clara_valley",
};

export function regionForCity(city: string): Region | null {
  return CITY_REGION[city.trim().toLowerCase()] ?? null;
}

/** Distinct regions for a list of cities, in a stable order. Unknown cities are ignored. */
export function regionsForCities(cities: readonly string[]): Region[] {
  const found = new Set(cities.map(regionForCity).filter((r): r is Region => r !== null));
  return REGIONS.map((r) => r.value).filter((r) => found.has(r));
}
