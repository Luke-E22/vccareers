/**
 * Registered pay schedule parsers, one per agency (see ingest/gov/parser.ts for the interface).
 *
 * To add one: write ingest/gov/parsers/<agency-slug>.ts exporting a GovParser, then add one import
 * line and one array entry below, keeping both in alphabetical order by agency slug. Do not edit
 * other parsers' lines.
 */
import type { GovParser } from "../parser";
import { fillmoreParser } from "./city-of-fillmore";
import { moorparkParser } from "./city-of-moorpark";
import { ojaiParser } from "./city-of-ojai";
import { portHuenemeParser } from "./city-of-port-hueneme";
import { santaPaulaParser } from "./city-of-santa-paula";
import { countyOfVenturaParser } from "./county-of-ventura";

export const PARSERS: readonly GovParser[] = [
  // One entry per agency, alphabetical by slug.
  fillmoreParser,
  moorparkParser,
  ojaiParser,
  portHuenemeParser,
  santaPaulaParser,
  countyOfVenturaParser,
];
