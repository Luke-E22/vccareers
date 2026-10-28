// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuizOptionGroup, type QuizOptionItem, type QuizOptionKey, type SelectSource } from "./QuizOption";

afterEach(cleanup);

const options: QuizOptionItem[] = [
  { key: "A", label: "Building or fixing something with my hands", hint: "Trades, manufacturing, field work" },
  { key: "B", label: "Helping people one on one", hint: "Healthcare, education, public service" },
  { key: "C", label: "Solving problems on a screen" },
];

function Harness({
  initial = null,
  autoKeyboard = false,
  onChange,
}: {
  initial?: QuizOptionKey | null;
  autoKeyboard?: boolean;
  onChange?: (key: QuizOptionKey, source: SelectSource) => void;
}) {
  const [value, setValue] = useState<QuizOptionKey | null>(initial);
  return (
    <div>
      <h2 id="q">On a good day at work, you are mostly</h2>
      <QuizOptionGroup
        options={options}
        value={value}
        labelledBy="q"
        autoKeyboard={autoKeyboard}
        onChange={(key, source) => {
          setValue(key);
          onChange?.(key, source);
        }}
      />
      <button type="button">Back</button>
      <input aria-label="Notes" />
    </div>
  );
}

const radios = () => screen.getAllByRole("radio");

describe("QuizOptionGroup", () => {
  it("is a radiogroup labelled by the question, with named radio tiles and hints as descriptions", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "On a good day at work, you are mostly" });
    expect(group).toBeInTheDocument();
    expect(radios()).toHaveLength(3);
    const first = screen.getByRole("radio", { name: "A Building or fixing something with my hands" });
    expect(first).toHaveAccessibleDescription("Trades, manufacturing, field work");
    expect(first).toHaveAttribute("aria-keyshortcuts", "A");
    expect(first).toHaveAttribute("type", "button");
    expect(first).toHaveClass("vcc-quiz-option");
    expect(screen.getByRole("radio", { name: "C Solving problems on a screen" })).not.toHaveAttribute("aria-describedby");
  });

  it("marks the selected tile with aria-checked and makes only it tabbable", () => {
    render(<Harness initial="B" />);
    const [a, b, c] = radios();
    expect(a).toHaveAttribute("aria-checked", "false");
    expect(b).toHaveAttribute("aria-checked", "true");
    expect(c).toHaveAttribute("aria-checked", "false");
    expect(a).toHaveAttribute("tabindex", "-1");
    expect(b).toHaveAttribute("tabindex", "0");
    expect(c).toHaveAttribute("tabindex", "-1");
  });

  it("makes the first tile the tab stop when nothing is selected", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const [a, b, c] = radios();
    expect(a).toHaveAttribute("tabindex", "0");
    expect(b).toHaveAttribute("tabindex", "-1");
    expect(c).toHaveAttribute("tabindex", "-1");
    await user.tab();
    expect(a).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Back" })).toHaveFocus();
  });

  it("tabs into the group on the checked tile", async () => {
    const user = userEvent.setup();
    render(<Harness initial="C" />);
    await user.tab();
    expect(radios()[2]).toHaveFocus();
  });

  it("selects on click", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(radios()[1]!);
    expect(onChange).toHaveBeenCalledWith("B", "activate");
    expect(radios()[1]).toHaveAttribute("aria-checked", "true");
  });

  it("moves focus and selection with arrow keys, wrapping at the ends", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const [a, b, c] = radios();
    await user.tab();
    expect(a).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(b).toHaveFocus();
    expect(b).toHaveAttribute("aria-checked", "true");
    expect(b).toHaveAttribute("tabindex", "0");
    expect(a).toHaveAttribute("tabindex", "-1");
    expect(onChange).toHaveBeenLastCalledWith("B", "arrow");

    await user.keyboard("{ArrowRight}");
    expect(c).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith("C", "arrow");

    await user.keyboard("{ArrowDown}");
    expect(a).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith("A", "arrow");

    await user.keyboard("{ArrowUp}");
    expect(c).toHaveFocus();
    expect(c).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowLeft}");
    expect(b).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith("B", "arrow");
  });

  it("selects with letter keys while focus is inside the group, in either case", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.tab();

    await user.keyboard("c");
    expect(onChange).toHaveBeenLastCalledWith("C", "shortcut");
    expect(radios()[2]).toHaveFocus();
    expect(radios()[2]).toHaveAttribute("aria-checked", "true");

    await user.keyboard("A");
    expect(onChange).toHaveBeenLastCalledWith("A", "shortcut");
    expect(radios()[0]).toHaveFocus();
  });

  it("ignores letters for options that do not exist and keys with modifiers", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.tab();
    await user.keyboard("d");
    await user.keyboard("e");
    await user.keyboard("{Control>}b{/Control}");
    await user.keyboard("{Meta>}b{/Meta}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("selects the focused tile with Space and Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="B" onChange={onChange} />);
    await user.tab();
    expect(radios()[1]).toHaveFocus();
    await user.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith("B", "activate");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("does not take letter keys from outside the group unless autoKeyboard is set", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    screen.getByRole("button", { name: "Back" }).focus();
    await user.keyboard("b");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("binds letter keys on the document with autoKeyboard, without moving focus or calling twice", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness autoKeyboard onChange={onChange} />);
    const back = screen.getByRole("button", { name: "Back" });
    back.focus();
    await user.keyboard("b");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("B", "shortcut");
    expect(radios()[1]).toHaveAttribute("aria-checked", "true");
    expect(back).toHaveFocus();

    // Inside the group the group handler runs once and the document listener stays out of it.
    radios()[1]!.focus();
    await user.keyboard("c");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(radios()[2]).toHaveFocus();
  });

  it("leaves typing in text fields alone with autoKeyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness autoKeyboard onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Notes" });
    await user.click(input);
    await user.keyboard("abc");
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("abc");
  });

  it("removes the document listener on unmount", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { unmount } = render(<Harness autoKeyboard onChange={onChange} />);
    unmount();
    await user.keyboard("a");
    expect(onChange).not.toHaveBeenCalled();
  });
});
