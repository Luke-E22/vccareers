import type { Metadata } from "next";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { AdminTable, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { EmptyState } from "@/components/admin/ops/EmptyState";
import { formatInt, formatShortDay } from "@/components/admin/ops/format";
import { SegmentedLinks } from "@/components/admin/ops/SegmentedLinks";
import { Notice } from "@/components/dashboard/Notice";
import { requireAdmin } from "@/lib/auth/session";
import { formatMonth, formatRate, getQuizStats, parseStatsRange, STATS_RANGES, type CareerTypeGroup } from "@/lib/data/admin-ops";
import { getCareerTypes } from "@/lib/data/careers";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: quiz stats",
  description: "Quiz sessions per day, completion rate, top career types, school code use, campus and district totals, and featured appearances, as totals only.",
  path: "/admin/quiz",
  noindex: true,
});

const NUM = "text-right tabular-nums";

/** A county day ("2026-10-28") as "Oct 28, 2026" (a calendar date: no time zone shift). */
function day(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** One campus's or district's top career types, as a short list. */
function GroupCareerTypes({ group }: { group: CareerTypeGroup }) {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-1 pl-5">
      {group.careerTypes.map((c) => (
        <li key={c.slug}>
          {c.title ?? c.slug}: {formatInt(c.inTopThree)} in top three, {formatInt(c.topMatch)} top {c.topMatch === 1 ? "match" : "matches"}
        </li>
      ))}
    </ol>
  );
}

/**
 * Quiz stats (SPEC 10.5; SPEC 1 success metrics): sessions per day for the last 30 or 90 days,
 * completion rate (completed sessions / starts counted by /api/quiz/start), top career types from
 * result_slugs, sessions per school code per month and featured appearances per employer.
 * Aggregates only: nothing here is about one student. Seed mode saves no sessions, so every
 * section shows its empty state and no number is made up.
 */
export default async function AdminQuizPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const range = parseStatsRange(params.range);
  const careerTypes = await getCareerTypes();
  const db = opsServiceDb(admin);
  const stats = await getQuizStats(db, { range, careerTitles: new Map(careerTypes.map((c) => [c.slug, c.title])) });
  const hasSessions = stats.summary.sessions > 0 || stats.summary.starts > 0;
  const rate = formatRate(stats.summary.completionRate);
  const days = [...stats.daily].reverse();

  const tiles = [
    { label: "Quizzes completed", value: formatInt(stats.summary.sessions) },
    { label: "Quizzes started", value: formatInt(stats.summary.starts) },
    {
      label: "Completion rate",
      value: rate ?? "None yet",
      words: !rate,
      note: stats.summary.startsCountedFrom ? `Since ${day(stats.summary.startsCountedFrom)}, when starts were first counted.` : "Shows once starts are counted.",
    },
  ];

  return (
    <AdminPage
      title="Quiz stats"
      id="admin-quiz-title"
      intro="Totals only. A session is a finished quiz; a start is a press of Start. Nothing here is about one student, and a school code names a school, not a person."
    >
      <p className="type-body-sm m-0 max-w-measure text-ink-muted">
        These counts are self-reported. Anyone with a campus link or the ?school= address can add starts and sessions to a school, so check a number before you share it with a school or the County.
        {/* [CONFIRM: a minimum count before per-school numbers are shared with a school, a district, the County or VCOE] */}
      </p>
      <div className="flex flex-col gap-3">
        <SegmentedLinks
          label="Date range"
          items={STATS_RANGES.map((r) => ({ href: r === 30 ? "/admin/quiz" : `/admin/quiz?range=${r}`, label: `Last ${r} days`, current: r === range }))}
        />
        <p className="type-body-sm m-0 text-ink-muted">
          {day(stats.from)} to {day(stats.to)}, in Ventura County time.
        </p>
      </div>
      {!stats.available ? (
        <Notice tone="info" live={false}>
          No database is connected, so no quiz sessions are saved. These sections fill in once Supabase is set up.
        </Notice>
      ) : null}

      <AdminSection title="Totals" id="quiz-totals">
        {!stats.available ? (
          <EmptyState title="No totals yet">No sessions or starts are saved without a database, so there is nothing to count.</EmptyState>
        ) : (
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3 md:gap-4">
            {tiles.map((t) => (
              <div key={t.label} className="flex min-w-0 flex-col-reverse justify-end gap-1 rounded-xl border-thin border-line bg-surface-raised p-4 md:p-5">
                <dt className="type-caption text-ink-muted">
                  {t.label}
                  {t.note ? <span className="block">{t.note}</span> : null}
                </dt>
                <dd className={`${t.words ? "type-h4" : "type-stat"} m-0 break-words text-ink`}>{t.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="type-body-sm m-0 max-w-measure text-ink-muted">
          Some starts may not be counted, for example when a browser blocks the request or a network sends many at once, so the rate can read high. Our goal for the first six months is 70% or more.
        </p>
      </AdminSection>

      <AdminSection title="Sessions per day" id="quiz-days" intro="Newest day first.">
        {!hasSessions ? (
          <EmptyState title="No sessions yet">Finished quizzes show here by day once they are saved.</EmptyState>
        ) : (
          <AdminTable id="quiz-days-table" caption={`Quizzes started and completed per day, last ${range} days`} captionHidden>
            <thead>
              <tr>
                <Th>Day</Th>
                <Th className="text-right">Started</Th>
                <Th className="text-right">Completed</Th>
                <Th className="text-right">Completion</Th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <RowHeader className="whitespace-nowrap">{formatShortDay(d.date)}</RowHeader>
                  <Td className={NUM}>{formatInt(d.starts)}</Td>
                  <Td className={NUM}>{formatInt(d.sessions)}</Td>
                  <Td className={NUM}>{formatRate(d.starts > 0 ? d.sessions / d.starts : null) ?? "None"}</Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection title="Top career types" id="quiz-careers" intro="How often each career type came out first, and how often it was in the top three.">
        {stats.careerTypes.length === 0 ? (
          <EmptyState title="No results yet">The career types students get show here once sessions are saved.</EmptyState>
        ) : (
          <AdminTable id="quiz-careers-table" caption={`Top career types, last ${range} days`} captionHidden>
            <thead>
              <tr>
                <Th>Career type</Th>
                <Th className="text-right">Top match</Th>
                <Th className="text-right">In top three</Th>
              </tr>
            </thead>
            <tbody>
              {stats.careerTypes.map((c) => (
                <tr key={c.slug}>
                  <RowHeader>
                    {c.title ?? c.slug}
                    {c.title ? null : <span className="block text-ink-muted">No longer a published career type</span>}
                  </RowHeader>
                  <Td className={NUM}>{formatInt(c.topMatch)}</Td>
                  <Td className={NUM}>{formatInt(c.inTopThree)}</Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection
        title="Sessions per school code"
        id="quiz-schools"
        intro={`Per month since ${day(stats.schoolMonthsFrom)}. Quizzes taken without a school code are not listed here.`}
      >
        {stats.schoolMonths.length === 0 ? (
          <EmptyState title="No school sessions yet">Quizzes started from a campus link (/s/ and a code) show here by school and month.</EmptyState>
        ) : (
          <AdminTable id="quiz-schools-table" caption="Quizzes started and completed per school code per month" captionHidden>
            <thead>
              <tr>
                <Th>School</Th>
                <Th>Month</Th>
                <Th className="text-right">Started</Th>
                <Th className="text-right">Completed</Th>
                <Th className="text-right">Completion</Th>
              </tr>
            </thead>
            <tbody>
              {stats.schoolMonths.map((m) => (
                <tr key={`${m.code}-${m.month}`}>
                  <RowHeader>
                    {m.schoolName ?? m.code}
                    <span className="block text-ink-muted">{m.schoolName ? m.code : "This code is no longer on file"}</span>
                  </RowHeader>
                  <Td className="whitespace-nowrap">{formatMonth(m.month)}</Td>
                  <Td className={NUM}>{formatInt(m.starts)}</Td>
                  <Td className={NUM}>{formatInt(m.sessions)}</Td>
                  <Td className={NUM}>{formatRate(m.completionRate) ?? "None"}</Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection
        title="Top career types per campus"
        id="quiz-school-careers"
        intro={`The career types that came up most in completed quizzes with each school code, last ${range} days. These are the campus totals a school can be given.`}
      >
        {stats.schoolCareerTypes.length === 0 ? (
          <EmptyState title="No campus results yet">The top career types for each campus show here once quizzes with its code are saved.</EmptyState>
        ) : (
          <AdminTable id="quiz-school-careers-table" caption={`Top career types per school code, last ${range} days`} captionHidden>
            <thead>
              <tr>
                <Th>School</Th>
                <Th className="text-right">Completed</Th>
                <Th>Top career types</Th>
              </tr>
            </thead>
            <tbody>
              {stats.schoolCareerTypes.map((g) => (
                <tr key={g.key ?? "none"}>
                  <RowHeader>
                    {g.name ?? g.key}
                    <span className="block text-ink-muted">{g.name ? g.key : "This code is no longer on file"}</span>
                  </RowHeader>
                  <Td className={NUM}>{formatInt(g.sessions)}</Td>
                  <Td>
                    <GroupCareerTypes group={g} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection
        title="Top career types per district"
        id="quiz-district-careers"
        intro={`The same totals added up by each code's district, last ${range} days. A code with no district set counts under "No district set".`}
      >
        {stats.districtCareerTypes.length === 0 ? (
          <EmptyState title="No district results yet">District totals show here once quizzes with a school code are saved.</EmptyState>
        ) : (
          <AdminTable id="quiz-district-careers-table" caption={`Top career types per district, last ${range} days`} captionHidden>
            <thead>
              <tr>
                <Th>District</Th>
                <Th className="text-right">Completed</Th>
                <Th>Top career types</Th>
              </tr>
            </thead>
            <tbody>
              {stats.districtCareerTypes.map((g) => (
                <tr key={g.key ?? "none"}>
                  <RowHeader>{g.name ?? "No district set"}</RowHeader>
                  <Td className={NUM}>{formatInt(g.sessions)}</Td>
                  <Td>
                    <GroupCareerTypes group={g} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection
        title="Featured appearances"
        id="quiz-featured"
        intro="How many completed quizzes showed each featured employer, from the record each saved session keeps. Featured employers appear only when they hire for a student's top career types."
      >
        {stats.featured.length === 0 ? (
          <EmptyState title="No featured appearances yet">Each saved session records the one featured employer it showed, if any.</EmptyState>
        ) : (
          <AdminTable id="quiz-featured-table" caption={`Featured appearances per employer, last ${range} days`} captionHidden>
            <thead>
              <tr>
                <Th>Employer</Th>
                <Th className="text-right">Appearances</Th>
                <Th className="text-right">Share of completed quizzes</Th>
              </tr>
            </thead>
            <tbody>
              {stats.featured.map((f) => (
                <tr key={f.slug}>
                  <RowHeader>{f.name}</RowHeader>
                  <Td className={NUM}>{formatInt(f.appearances)}</Td>
                  <Td className={NUM}>{formatRate(f.share) ?? "None"}</Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>
    </AdminPage>
  );
}
