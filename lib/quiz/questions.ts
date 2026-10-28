/**
 * The quiz, version 1: 40 questions in three blocks (SPEC 8.2). Copy lives here in code, not the
 * database, so it is versioned with the scoring and can be translated later.
 *
 * Effects are data, not functions, so a stored session can always be re-scored from its answers.
 */
export const QUIZ_VERSION = 1 as const;

export type Dimension = "r" | "i" | "a" | "s" | "e" | "c";
export const DIMENSIONS: readonly Dimension[] = ["r", "i", "a", "s", "e", "c"];

export type Setting = "field" | "workshop_lab" | "clinic_classroom" | "office" | "mixed";
export type EducationLevel = "high_school" | "certificate" | "associate" | "bachelor" | "graduate";
export type Schedule = "regular" | "shifts" | "seasonal";
export type Region = "west" | "east" | "santa_clara_valley";
export type CurrentStatus = "high_school" | "college" | "working" | "between";
export type StartHorizon = "now" | "within_year" | "two_to_four_years" | "not_sure";
export type BlockId = "interests" | "work_style" | "practical";
export type OptionKey = "A" | "B" | "C" | "D" | "E";

export const BLOCKS: readonly { id: BlockId; name: string; interstitial: string | null }[] = [
  { id: "interests", name: "Interests", interstitial: null },
  { id: "work_style", name: "Work style", interstitial: "Nice. Now, how you like to work." },
  { id: "practical", name: "Practical", interstitial: "Last part. A few practical questions." },
];

/** The five scale labels never change (SPEC 8.2 copy rules; brand LikertScale preview). */
export const LIKERT_LABELS = ["Not for me", "Probably not", "Maybe", "Sounds good", "Sounds great"] as const;

/**
 * What an answer does to the score. Dimension loads use the SPEC 8.2 values before the 0.5 scale in
 * scoring.ts. On Likert questions every effect is applied once per point above 3 (a 5 counts twice).
 */
export interface Effect {
  dims?: Partial<Record<Dimension, number>>;
  /** Pushes the routine signal toward +1 (likes routine) or -1 (likes variety). */
  routine?: number;
  /** Adds weight to a preferred work setting; the highest-weighted setting becomes setting_pref. */
  settings?: Partial<Record<Setting, number>>;
  paidTrainingPref?: true;
  excludeSetting?: Setting;
  eduMax?: 0 | 1 | 2 | 3 | 4;
  region?: Region | null;
  currentStatus?: CurrentStatus;
  startHorizon?: StartHorizon;
}

export interface LikertQuestion {
  id: number;
  kind: "likert";
  block: BlockId;
  statement: string;
  /** Block A: the RIASEC dimension this statement measures. */
  dimension?: Dimension;
  /** Block B: secondary loads, applied per point above 3. */
  effect?: Effect;
  /** Block B, Q29: applies only at this answer or higher instead of per point. */
  threshold?: { min: number; effect: Effect };
}

export interface ChoiceOption {
  key: OptionKey;
  label: string;
  hint?: string;
  effect: Effect;
}

export interface ChoiceQuestion {
  id: number;
  kind: "choice";
  block: BlockId;
  prompt: string;
  options: readonly ChoiceOption[];
}

export type Question = LikertQuestion | ChoiceQuestion;

const interests: LikertQuestion[] = (
  [
    [1, "r", "Fix a bike, car or engine"],
    [2, "r", "Build something out of wood or metal"],
    [3, "r", "Work outdoors on a farm, a job site or a boat"],
    [4, "r", "Operate heavy equipment or big machines"],
    [5, "i", "Run a lab experiment to test an idea"],
    [6, "i", "Learn how the body fights a disease"],
    [7, "i", "Write code to solve a puzzle"],
    [8, "i", "Dig through data to find a pattern nobody noticed"],
    [9, "a", "Design a poster, logo or app screen"],
    [10, "a", "Shoot and edit a video"],
    [11, "a", "Write a story, script or song"],
    [12, "a", "Plan the look of a room, a stage or an event"],
    [13, "s", "Help a patient feel calm before a procedure"],
    [14, "s", "Teach a kid to read"],
    [15, "s", "Coach a team"],
    [16, "s", "Talk someone through a hard day"],
    [17, "e", "Pitch an idea to a room full of people"],
    [18, "e", "Run a small business"],
    [19, "e", "Negotiate a deal"],
    [20, "e", "Lead a crew to finish a job on time"],
    [21, "c", "Keep a budget balanced to the dollar"],
    [22, "c", "Organize files, schedules or inventory so nothing is missed"],
    [23, "c", "Check paperwork for errors"],
    [24, "c", "Follow a precise procedure the same way every time"],
  ] as const
).map(([id, dimension, statement]) => ({ id, kind: "likert", block: "interests", statement, dimension }));

const workStyle: LikertQuestion[] = [
  {
    id: 25,
    kind: "likert",
    block: "work_style",
    statement: "I like a routine where I know what each day looks like",
    effect: { routine: 1, dims: { c: 0.5 } },
  },
  {
    id: 26,
    kind: "likert",
    block: "work_style",
    statement: "I'd rather be moving around than sitting at a desk",
    effect: { settings: { field: 0.5, mixed: 0.5 }, dims: { r: 0.5 } },
  },
  {
    id: 27,
    kind: "likert",
    block: "work_style",
    statement: "I'm happiest working with a team all day",
    effect: { dims: { s: 0.5, e: 0.5 } },
  },
  {
    id: 28,
    kind: "likert",
    block: "work_style",
    statement: "I want to be the one in charge someday",
    effect: { dims: { e: 1 } },
  },
  {
    id: 29,
    kind: "likert",
    block: "work_style",
    statement: "I'd take a lower starting wage for a job that trains me and pays more later",
    threshold: { min: 4, effect: { paidTrainingPref: true } },
  },
  {
    id: 30,
    kind: "likert",
    block: "work_style",
    statement: "I'd rather be outside in the sun than in an air-conditioned office",
    effect: { settings: { field: 1 } },
  },
  {
    id: 31,
    kind: "likert",
    block: "work_style",
    statement: "I like helping people even when it's messy or stressful",
    // "clinic tolerance": a lean toward clinics and classrooms.
    effect: { dims: { s: 1 }, settings: { clinic_classroom: 0.5 } },
  },
  {
    id: 32,
    kind: "likert",
    block: "work_style",
    statement: "I want work I could do from anywhere with a laptop",
    effect: { settings: { office: 1 }, dims: { i: 0.5, c: 0.5 } },
  },
];

/** Q36 is the explicit setting question, so its answer outweighs the Block B leans. */
const SETTING_CHOICE_WEIGHT = 2;

const practical: ChoiceQuestion[] = [
  {
    id: 33,
    kind: "choice",
    block: "practical",
    prompt: "Right now you are",
    options: [
      { key: "A", label: "In high school", effect: { currentStatus: "high_school" } },
      { key: "B", label: "In college or trade school", effect: { currentStatus: "college" } },
      { key: "C", label: "Working", effect: { currentStatus: "working" } },
      { key: "D", label: "Between things", effect: { currentStatus: "between" } },
    ],
  },
  {
    id: 34,
    kind: "choice",
    block: "practical",
    prompt: "School after high school you're up for",
    options: [
      { key: "A", label: "None, I want to start working", effect: { eduMax: 0, dims: { r: 1 } } },
      { key: "B", label: "A short certificate, under a year", effect: { eduMax: 1 } },
      { key: "C", label: "A two-year degree", effect: { eduMax: 2 } },
      { key: "D", label: "A four-year degree", effect: { eduMax: 3, dims: { i: 1 } } },
      { key: "E", label: "As much as it takes", effect: { eduMax: 4, dims: { i: 1 } } },
    ],
  },
  {
    id: 35,
    kind: "choice",
    block: "practical",
    prompt: "What matters most about your first job's pay",
    options: [
      { key: "A", label: "Getting paid while I train", effect: { paidTrainingPref: true } },
      { key: "B", label: "A clear ladder", effect: { dims: { c: 1, e: 1 } } },
      { key: "C", label: "The highest ceiling even if it takes longer", effect: { dims: { i: 1, e: 1 } } },
      { key: "D", label: "A steady schedule", effect: { dims: { c: 2 }, routine: 1 } },
    ],
  },
  {
    id: 36,
    kind: "choice",
    block: "practical",
    prompt: "Where do you want to spend most of the day",
    options: [
      {
        key: "A",
        label: "Outside or on a job site",
        hint: "Trades, construction, farms, driving",
        effect: { settings: { field: SETTING_CHOICE_WEIGHT }, dims: { r: 2 } },
      },
      {
        key: "B",
        label: "A lab, clinic or hospital",
        hint: "Healthcare, biotech, science",
        effect: { settings: { clinic_classroom: SETTING_CHOICE_WEIGHT }, dims: { i: 1, s: 1 } },
      },
      {
        key: "C",
        label: "At a desk with good headphones",
        hint: "Tech, finance, design, data",
        effect: { settings: { office: SETTING_CHOICE_WEIGHT }, dims: { i: 1, c: 1 } },
      },
      {
        key: "D",
        label: "Moving around a building talking to people",
        hint: "Sales, teaching, customer service",
        effect: { settings: { mixed: SETTING_CHOICE_WEIGHT }, dims: { s: 1, e: 1 } },
      },
      {
        key: "E",
        label: "A shop, studio or kitchen",
        hint: "Manufacturing, machining, food, media",
        effect: { settings: { workshop_lab: SETTING_CHOICE_WEIGHT }, dims: { r: 1, a: 1 } },
      },
    ],
  },
  {
    id: 37,
    kind: "choice",
    block: "practical",
    prompt: "Where could you get to for work",
    options: [
      {
        key: "A",
        label: "West County",
        hint: "Ventura, Oxnard, Port Hueneme, Camarillo",
        effect: { region: "west" },
      },
      { key: "B", label: "East County", hint: "Thousand Oaks, Simi Valley, Moorpark", effect: { region: "east" } },
      {
        key: "C",
        label: "The valley",
        hint: "Santa Paula, Fillmore, Ojai",
        effect: { region: "santa_clara_valley" },
      },
      { key: "D", label: "Anywhere in the county", effect: { region: null } },
    ],
  },
  {
    id: 38,
    kind: "choice",
    block: "practical",
    prompt: "When do you want to start working",
    options: [
      { key: "A", label: "Now", effect: { startHorizon: "now" } },
      { key: "B", label: "Within a year", effect: { startHorizon: "within_year" } },
      { key: "C", label: "In 2 to 4 years", effect: { startHorizon: "two_to_four_years" } },
      { key: "D", label: "Not sure", effect: { startHorizon: "not_sure" } },
    ],
  },
  {
    id: 39,
    kind: "choice",
    block: "practical",
    prompt: "Blood, heights and dirt",
    options: [
      { key: "A", label: "All fine, that's the job", effect: { dims: { r: 1, s: 1 } } },
      {
        key: "B",
        label: "Dirt and heights fine, no blood",
        effect: { dims: { r: 2 }, excludeSetting: "clinic_classroom" },
      },
      { key: "C", label: "Blood fine, keep me indoors", effect: { dims: { s: 1, i: 1 } } },
      {
        key: "D",
        label: "I'd rather a clean, quiet place",
        effect: { dims: { c: 1, i: 1 }, settings: { office: 1 } },
      },
    ],
  },
  {
    id: 40,
    kind: "choice",
    block: "practical",
    prompt: "Would you rather have",
    options: [
      { key: "A", label: "The same solid routine every day", effect: { dims: { c: 2 }, routine: 1 } },
      { key: "B", label: "A different problem every day", effect: { dims: { i: 2 }, routine: -1 } },
      { key: "C", label: "New people every day", effect: { dims: { s: 1, e: 1 }, routine: -1 } },
      { key: "D", label: "A project you can show off at the end", effect: { dims: { a: 2 } } },
    ],
  },
];

export const QUESTIONS: readonly Question[] = [...interests, ...workStyle, ...practical];
export const QUESTION_COUNT = QUESTIONS.length;

export function getQuestion(id: number): Question {
  const q = QUESTIONS.find((x) => x.id === id);
  if (!q) throw new Error(`No question ${id}`);
  return q;
}

export function blockOf(id: number): (typeof BLOCKS)[number] {
  const block = BLOCKS.find((b) => b.id === getQuestion(id).block);
  if (!block) throw new Error(`No block for question ${id}`);
  return block;
}
