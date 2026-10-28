// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Field } from "./Field";

afterEach(cleanup);

describe("Field", () => {
  it("labels the input and forwards native props", () => {
    render(
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        defaultValue="you@school.edu"
        placeholder="you@school.edu"
      />,
    );
    const input = screen.getByLabelText("Email");
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveAttribute("type", "email");
    expect(input).toHaveAttribute("name", "email");
    expect(input).toHaveAttribute("autocomplete", "email");
    expect(input).toHaveAttribute("inputmode", "email");
    expect(input).toHaveValue("you@school.edu");
    expect(input).toHaveClass("vcc-field__input");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("defaults to a text input and uses a given id", () => {
    render(<Field label="City" name="city" id="city-field" />);
    const input = screen.getByLabelText("City");
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("id", "city-field");
  });

  it("links help and error with aria-describedby and sets aria-invalid", () => {
    const { container } = render(
      <Field label="ZIP code" name="zip" inputMode="numeric" help="Five digits." error="Enter a 5-digit ZIP code" defaultValue="9300" />,
    );
    const input = screen.getByRole("textbox", { name: "ZIP code" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Five digits. Enter a 5-digit ZIP code");
    expect(container.querySelector(".vcc-field")).toHaveClass("vcc-field--invalid");
    const error = screen.getByText("Enter a 5-digit ZIP code").closest(".vcc-field__error");
    expect(error).not.toBeNull();
    expect(error?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps a consumer aria-describedby", () => {
    render(
      <>
        <p id="extra">Extra context</p>
        <Field label="Title" name="title" help="Under 80 characters." aria-describedby="extra" />
      </>,
    );
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveAccessibleDescription(
      "Extra context Under 80 characters.",
    );
  });

  it("marks required fields in words, not color alone", () => {
    render(<Field label="Email" name="email" type="email" required />);
    const input = screen.getByRole("textbox", { name: "Email" });
    expect(input).toBeRequired();
    expect(screen.getByText("(required)")).toBeInTheDocument();
  });

  it("renders a textarea", () => {
    render(<Field as="textarea" label="Body" name="body" rows={6} help="Plain text." />);
    const textarea = screen.getByRole("textbox", { name: "Body" });
    expect(textarea.tagName).toBe("TEXTAREA");
    expect(textarea).toHaveAttribute("rows", "6");
    expect(textarea).toHaveAccessibleDescription("Plain text.");
  });

  it("renders a select with options and a placeholder", () => {
    render(
      <Field
        as="select"
        label="Post type"
        name="type"
        placeholder="Choose one"
        required
        options={[
          { value: "opening", label: "Opening" },
          { value: "update", label: "Update" },
          { value: "event", label: "Event" },
        ]}
        error="Choose a post type"
      />,
    );
    const select = screen.getByRole("combobox", { name: "Post type" });
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveAttribute("name", "type");
    expect(select).toHaveValue("");
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose one", "Opening", "Update", "Event"]);
  });

  it("selects the defaultValue in a select", () => {
    render(
      <Field
        as="select"
        label="Size"
        name="size"
        placeholder="Choose one"
        defaultValue="small"
        options={[
          { value: "small", label: "1 to 49" },
          { value: "large", label: "50 or more" },
        ]}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Size" })).toHaveValue("small");
  });

  it("supports date and datetime-local inputs", () => {
    render(
      <>
        <Field label="Start date" name="start" type="date" />
        <Field label="Event time" name="when" type="datetime-local" />
      </>,
    );
    expect(screen.getByLabelText("Start date")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("Event time")).toHaveAttribute("type", "datetime-local");
  });
});
