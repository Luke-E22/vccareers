// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LIKERT_LABELS, LikertScale, type LikertValue } from "./LikertScale";
import type { SelectSource } from "./QuizOption";

afterEach(cleanup);

const statement = "Figure out why a machine stopped working";

function Harness({
  initial = null,
  autoKeyboard = false,
  headingLevel,
  onChange,
}: {
  initial?: LikertValue | null;
  autoKeyboard?: boolean;
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  onChange?: (value: LikertValue, source: SelectSource) => void;
}) {
  const [value, setValue] = useState<LikertValue | null>(initial);
  return (
    <div>
      <LikertScale
        statement={statement}
        statementId="q14"
        value={value}
        headingLevel={headingLevel}
        autoKeyboard={autoKeyboard}
        onChange={(v, source) => {
          setValue(v);
          onChange?.(v, source);
        }}
      />
      <button type="button">Back</button>
    </div>
  );
}

const radios = () => screen.getAllByRole("radio");

describe("LikertScale", () => {
  it("uses the five labels from the preview, in order", () => {
    expect(Object.values(LIKERT_LABELS)).toEqual(["Not for me", "Probably not", "Maybe", "Sounds good", "Sounds great"]);
    render(<Harness />);
    expect(radios().map((r) => r.getAttribute("aria-label"))).toEqual([
      "1, Not for me",
      "2, Probably not",
      "3, Maybe",
      "4, Sounds good",
      "5, Sounds great",
    ]);
    expect(radios()[3]).toHaveTextContent("4Sounds good");
    expect(radios()[0]).toHaveClass("vcc-likert__opt");
  });

  it("renders the statement as a heading that labels the radiogroup", () => {
    render(<Harness />);
    const heading = screen.getByRole("heading", { level: 2, name: statement });
    expect(heading).toHaveAttribute("id", "q14");
    expect(heading).toHaveClass("vcc-likert__statement");
    expect(screen.getByRole("radiogroup", { name: statement })).toHaveAttribute("aria-labelledby", "q14");
  });

  it("honors headingLevel and generates an id when statementId is omitted", () => {
    render(<LikertScale statement={statement} value={null} onChange={() => {}} headingLevel={3} />);
    const heading = screen.getByRole("heading", { level: 3, name: statement });
    expect(heading.id).not.toBe("");
    expect(screen.getByRole("radiogroup", { name: statement })).toBeInTheDocument();
  });

  it("hides the end labels from assistive tech, since each point carries its own name", () => {
    const { container } = render(<Harness />);
    const ends = container.querySelector(".vcc-likert__ends");
    expect(ends).toHaveAttribute("aria-hidden", "true");
    expect(ends).toHaveTextContent("Not for meSounds great");
  });

  it("reflects the value in aria-checked and the roving tabindex", () => {
    render(<Harness initial={4} />);
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false", "false", "true", "false"]);
    expect(radios().map((r) => r.getAttribute("tabindex"))).toEqual(["-1", "-1", "-1", "0", "-1"]);
  });

  it("makes the first point the tab stop when unanswered", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(radios().map((r) => r.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1", "-1"]);
    await user.tab();
    expect(radios()[0]).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Back" })).toHaveFocus();
  });

  it("selects with number keys 1 to 5 while focus is inside the scale", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.tab();
    for (const n of [5, 1, 3] as const) {
      await user.keyboard(String(n));
      expect(onChange).toHaveBeenLastCalledWith(n, "shortcut");
      expect(radios()[n - 1]).toHaveFocus();
      expect(radios()[n - 1]).toHaveAttribute("aria-checked", "true");
      expect(radios()[n - 1]).toHaveAttribute("tabindex", "0");
    }
    await user.keyboard("6");
    await user.keyboard("0");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("moves and selects with arrow keys, wrapping at the ends", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={4} onChange={onChange} />);
    await user.tab();
    expect(radios()[3]).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(radios()[4]).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith(5, "arrow");
    await user.keyboard("{ArrowDown}");
    expect(radios()[0]).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith(1, "arrow");
    await user.keyboard("{ArrowLeft}");
    expect(radios()[4]).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(radios()[3]).toHaveFocus();
    expect(radios()[3]).toHaveAttribute("aria-checked", "true");
    expect(onChange).toHaveBeenLastCalledWith(4, "arrow");
  });

  it("selects on click, Space and Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole("radio", { name: "2, Probably not" }));
    expect(onChange).toHaveBeenLastCalledWith(2, "activate");
    expect(radios()[1]).toHaveFocus();
    await user.keyboard(" ");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenLastCalledWith(2, "activate");
  });

  it("takes number keys from the document only with autoKeyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { unmount } = render(<Harness onChange={onChange} />);
    screen.getByRole("button", { name: "Back" }).focus();
    await user.keyboard("2");
    expect(onChange).not.toHaveBeenCalled();
    unmount();

    render(<Harness autoKeyboard onChange={onChange} />);
    const back = screen.getByRole("button", { name: "Back" });
    back.focus();
    await user.keyboard("2");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(2, "shortcut");
    expect(back).toHaveFocus();
  });
});
