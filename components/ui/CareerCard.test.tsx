// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TrendingUp } from "lucide-react";
import {
  CAREER_CARD_FOOT_LABEL,
  CareerCard,
  careerCardFootLabel,
  careerCardTags,
  type CareerCardProps,
  type CareerCardTag,
} from "./CareerCard";

afterEach(cleanup);

const base: CareerCardProps = {
  href: "/quiz/careers/registered-nurse",
  eyebrow: "Healthcare",
  title: "Registered nurse",
  summary: "Care for patients in hospitals and clinics across the county.",
  stats: [
    { value: "$124k", label: "Median pay" },
    { value: "2 to 4 yrs", label: "Training" },
  ],
  tags: [{ label: "In demand", variant: "success", icon: TrendingUp }],
};

const five: CareerCardTag[] = ["One", "Two", "Three", "Four", "Five"].map((label) => ({ label, variant: "muted" }));

function tagTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll(".vcc-card__tags .vcc-tag")).map((el) => el.textContent ?? "");
}

describe("CareerCard", () => {
  it("is one link to the career page with the vcc-card contract and no buttons", () => {
    const { container } = render(<CareerCard {...base} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/quiz/careers/registered-nurse");
    expect(links[0]).toHaveClass("vcc-card");
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector(".vcc-card__eyebrow")).toHaveTextContent("Healthcare");
    expect(container.querySelector(".vcc-card__summary")).toHaveTextContent(base.summary);
  });

  it("renders the title as an h3 by default and at the level given", () => {
    render(<CareerCard {...base} />);
    expect(screen.getByRole("heading", { level: 3, name: "Registered nurse" })).toHaveClass("vcc-card__title");
    cleanup();
    render(<CareerCard {...base} headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Registered nurse" })).toBeInTheDocument();
  });

  it("shows each stat value with its label", () => {
    const { container } = render(<CareerCard {...base} />);
    const stats = container.querySelectorAll(".vcc-card__stat");
    expect(stats).toHaveLength(2);
    expect(stats[0]).toHaveTextContent("$124kMedian pay");
    expect(stats[1]).toHaveTextContent("2 to 4 yrsTraining");
  });

  it("says Not published for a null stat instead of a number", () => {
    const { container } = render(
      <CareerCard {...base} stats={[{ value: null, label: "Median pay" }, { value: "4 yrs", label: "Training" }]} />,
    );
    const [pay] = Array.from(container.querySelectorAll(".vcc-card__stat"));
    expect(pay).toHaveTextContent("Not publishedMedian pay");
    expect(within(pay as HTMLElement).getByText("Not published")).toHaveClass("type-caption");
    expect(pay?.textContent).not.toMatch(/\d/);
  });

  it("adds the Top match highlight Tag with a star icon first", () => {
    const { container } = render(<CareerCard {...base} topMatch />);
    const first = container.querySelector(".vcc-card__tags .vcc-tag");
    expect(first).toHaveTextContent("Top match");
    expect(first).toHaveClass("vcc-tag--highlight");
    const icon = first?.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("adds a muted With more school Tag last", () => {
    const { container } = render(<CareerCard {...base} moreSchool />);
    const tags = container.querySelectorAll(".vcc-card__tags .vcc-tag");
    const last = tags[tags.length - 1];
    expect(last).toHaveTextContent("With more school");
    expect(last).toHaveClass("vcc-tag--muted");
  });

  it("never renders more than four Tags", () => {
    const { container } = render(<CareerCard {...base} tags={five} />);
    expect(tagTexts(container)).toEqual(["One", "Two", "Three", "Four"]);
    cleanup();
    const both = render(<CareerCard {...base} tags={five} topMatch moreSchool />);
    expect(tagTexts(both.container)).toEqual(["Top match", "One", "Two", "With more school"]);
  });

  it("maps Tag variants to vcc-tag classes and renders Tag icons hidden from assistive tech", () => {
    const { container } = render(
      <CareerCard
        {...base}
        tags={[
          { label: "Plain", variant: "default" },
          { label: "Paid training", variant: "accent" },
          { label: "In demand", variant: "success", icon: TrendingUp },
        ]}
      />,
    );
    const tags = Array.from(container.querySelectorAll(".vcc-card__tags .vcc-tag"));
    expect(tags[0]).toHaveClass("vcc-tag");
    expect(tags[0]?.className).not.toMatch(/vcc-tag--/);
    expect(tags[1]).toHaveClass("vcc-tag--accent");
    expect(tags[2]).toHaveClass("vcc-tag--success");
    expect(tags[2]?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("renders the Why this fits list only when reasons are given", () => {
    render(<CareerCard {...base} whyThisFits={["You like helping people", "You stay calm under pressure"]} />);
    expect(screen.getByText("Why this fits")).toBeInTheDocument();
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["You like helping people", "You stay calm under pressure"]);
    cleanup();
    render(<CareerCard {...base} whyThisFits={[]} />);
    expect(screen.queryByText("Why this fits")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("CareerCard layout (audit Q3)", () => {
  it("puts the Tags row, Top match first, above the eyebrow and title", () => {
    const { container } = render(<CareerCard {...base} topMatch whyThisFits={["You like helping people."]} />);
    const card = container.querySelector(".vcc-card")!;
    const children = Array.from(card.children);
    const tagsAt = children.findIndex((el) => el.classList.contains("vcc-card__tags"));
    const eyebrowAt = children.findIndex((el) => el.classList.contains("vcc-card__eyebrow"));
    const titleAt = children.findIndex((el) => el.classList.contains("vcc-card__title"));
    expect(tagsAt).toBe(0);
    expect(tagsAt).toBeLessThan(eyebrowAt);
    expect(eyebrowAt).toBeLessThan(titleAt);
    expect(card.querySelector(".vcc-card__tags .vcc-tag")).toHaveTextContent("Top match");
  });

  it("ends a career type card with the foot line and a decorative arrow, inside the one link", () => {
    const { container } = render(<CareerCard {...base} whyThisFits={["You like helping people."]} />);
    const card = container.querySelector(".vcc-card")!;
    const foot = card.lastElementChild!;
    expect(foot).toHaveClass("vcc-card__foot");
    expect(foot).toHaveTextContent(CAREER_CARD_FOOT_LABEL);
    expect(foot.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(CAREER_CARD_FOOT_LABEL).toBe("See how to get there");
  });

  it("shows the default foot only on links to a career type page", () => {
    expect(careerCardFootLabel("/quiz/careers/electrician")).toBe("See how to get there");
    expect(careerCardFootLabel("/directory/government/search?series=x")).toBeNull();
    expect(careerCardFootLabel("/directory/government/search?series=x", "See every job")).toBe("See every job");
    expect(careerCardFootLabel("/quiz/careers/electrician", null)).toBeNull();
    const { container } = render(<CareerCard {...base} href="/directory/government/search?series=x" />);
    expect(container.querySelector(".vcc-card__foot")).toBeNull();
  });
});

describe("careerCardTags", () => {
  it("keeps the consumer's Tags as given when there is room", () => {
    expect(careerCardTags([{ label: "A", variant: "brand" }]).map((t) => t.label)).toEqual(["A"]);
  });

  it("reserves room for the Tags the card adds itself", () => {
    expect(careerCardTags(five, { topMatch: true }).map((t) => t.label)).toEqual(["Top match", "One", "Two", "Three"]);
    expect(careerCardTags([], { moreSchool: true })).toEqual([{ label: "With more school", variant: "muted" }]);
  });

  it("keeps one highlight Tag per card", () => {
    const tags: CareerCardTag[] = [
      { label: "Highlight one", variant: "highlight" },
      { label: "In demand", variant: "success" },
      { label: "Highlight two", variant: "highlight" },
    ];
    expect(careerCardTags(tags, { topMatch: true }).map((t) => t.label)).toEqual(["Top match", "In demand"]);
    expect(careerCardTags(tags).map((t) => t.label)).toEqual(["Highlight one", "In demand"]);
  });
});
