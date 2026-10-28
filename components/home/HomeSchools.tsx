import { GraduationCap } from "lucide-react";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";

/**
 * Home band 6 (brand patterns.md "Home" 5): the standardization pitch in a brand Callout with a
 * secondary Button to /about/schools. It says only what is built today: the quiz is free, has no
 * student accounts and stores no names, each campus gets its own link (/s/<code>), and results
 * print and share for a counselor or parent.
 *
 * [CONFIRM: name the County of Ventura and the Ventura County Office of Education on the home page
 * (SPEC 12, 15 item 9)? Until Luke says who to name publicly, this band says "the County" only in
 * its eyebrow.]
 * [CONFIRM: SPEC 9.5 asks for attorney review before the County pitch goes live; this band links
 * to /about/schools, which carries the pitch.]
 */
export function HomeSchools({ tone }: { tone: BandTone }) {
  return (
    <Band tone={tone} id="schools" aria-labelledby="schools-title">
      <SectionHeader
        id="schools-title"
        eyebrow="For schools and the County"
        title="One career quiz for every school in the county"
        intro="We want every campus in Ventura County to use the same free quiz, so every student sees the same local careers and the employers who hire for them."
      />
      <Callout
        variant="brand"
        icon={GraduationCap}
        title="Free for students and schools"
        body="No student accounts and no names. Each campus gets its own quiz link, and students can print or share their results with a counselor."
        actions={
          <Button href="/about/schools" variant="secondary">
            Read the plan for schools
          </Button>
        }
      />
    </Band>
  );
}
