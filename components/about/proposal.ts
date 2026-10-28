import "server-only";

import { statSync } from "node:fs";
import path from "node:path";

/**
 * The County proposal PDF (SPEC 5 repo layout: public/county-proposal.pdf; SPEC 12).
 * [CONFIRM: Luke writes the proposal from the SPEC 12 outline (SPEC 15 item 9)]
 * /about/schools shows `Read the County proposal` only when the file is there; otherwise it says
 * the proposal is being written. The page is static, so the check runs when the page is built
 * (and again on each render in `next dev`).
 */
export const COUNTY_PROPOSAL_PATH = "/county-proposal.pdf";

/** True when public/county-proposal.pdf exists as a non-empty file. */
export function hasCountyProposal(publicDir: string = path.join(process.cwd(), "public")): boolean {
  try {
    const stat = statSync(path.join(publicDir, COUNTY_PROPOSAL_PATH.slice(1)));
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}
