// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SearchInput } from "./SearchInput";

afterEach(cleanup);

describe("SearchInput", () => {
  it("is a GET search form with a labelled search input", () => {
    render(
      <SearchInput
        label="Search careers"
        placeholder="Search 120 careers, like nurse, welder, or UX designer"
        action="/quiz/careers"
        defaultValue="nurse"
      />,
    );
    const form = screen.getByRole("search", { name: "Search careers" });
    expect(form.tagName).toBe("FORM");
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/quiz/careers");

    const input = screen.getByRole("searchbox", { name: "Search careers" });
    expect(input).toHaveAttribute("type", "search");
    expect(input).toHaveAttribute("name", "q");
    expect(input).toHaveValue("nurse");
    expect(input).toHaveAttribute("placeholder", "Search 120 careers, like nurse, welder, or UX designer");
    expect(input.closest(".vcc-search")).not.toBeNull();

    const button = screen.getByRole("button", { name: "Search" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveClass("vcc-btn", "vcc-btn--primary");
  });

  it("hides the label visually by default and can show it", () => {
    const { rerender } = render(<SearchInput label="Search employers" placeholder="Search 400 employers by name, city or role" />);
    expect(screen.getByText("Search employers")).toHaveClass("sr-only");
    rerender(<SearchInput label="Search employers" labelVisible placeholder="Search 400 employers by name, city or role" />);
    expect(screen.getByText("Search employers")).not.toHaveClass("sr-only");
  });

  it("uses a custom name and keeps active filters as hidden params", () => {
    const { container } = render(
      <SearchInput
        label="Search employers"
        placeholder="Search by name"
        name="query"
        hiddenParams={{ industry: "healthcare", city: ["Oxnard", "Camarillo"], size: undefined }}
      />,
    );
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "query");
    const hidden = [...container.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((i) => `${i.name}=${i.value}`);
    expect(hidden).toEqual(["industry=healthcare", "city=Oxnard", "city=Camarillo"]);
  });

  it("calls onChange for search as you type", async () => {
    const onChange = vi.fn();
    render(<SearchInput label="Search careers" placeholder="Search careers" onChange={onChange} />);
    await userEvent.type(screen.getByRole("searchbox"), "rn");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("searchbox")).toHaveValue("rn");
  });

  it("calls onSubmit when given", async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(<SearchInput label="Search careers" placeholder="Search careers" onSubmit={onSubmit} submitLabel="Find" />);
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("disables the input and button", () => {
    render(<SearchInput label="Search careers" placeholder="Search careers" disabled />);
    expect(screen.getByRole("searchbox")).toBeDisabled();
    const button = screen.getByRole("button", { name: "Search" });
    expect(button).toBeDisabled();
    // The bar is already at 45%; the button does not stack its own 45% on top.
    expect(button).toHaveClass("disabled:opacity-100");
  });

  it("names each search landmark by its label", () => {
    render(
      <>
        <SearchInput label="Search careers" placeholder="Search careers" />
        <SearchInput label="Search employers" placeholder="Search employers" />
      </>,
    );
    expect(screen.getByRole("search", { name: "Search careers" })).toBeInTheDocument();
    expect(screen.getByRole("search", { name: "Search employers" })).toBeInTheDocument();
  });

  it("renders the results count in a polite status region only when given", () => {
    const { rerender } = render(<SearchInput label="Search careers" placeholder="Search careers" />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<SearchInput label="Search careers" placeholder="Search careers" resultsStatus="24 careers" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("24 careers");
  });
});
