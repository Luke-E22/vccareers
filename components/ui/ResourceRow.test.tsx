// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BookOpen, Briefcase, GraduationCap } from "lucide-react";
import { ResourceRow } from "./ResourceRow";

afterEach(cleanup);

describe("ResourceRow", () => {
  it("is one external link with the icon tile, title, meta and action", () => {
    const { container } = render(
      <ResourceRow
        href="https://example.org/promise"
        icon={GraduationCap}
        title="Ventura College Promise: two years tuition-free"
        meta="Ventura County Community College District · Financial aid"
        action="Apply"
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    const link = links[0]!;
    expect(link).toHaveClass("vcc-resource");
    expect(link).toHaveAttribute("href", "https://example.org/promise");
    expect(link).not.toHaveAttribute("target");
    expect(link).toHaveAccessibleName(
      "Ventura College Promise: two years tuition-free Ventura County Community College District · Financial aid Apply",
    );
    expect(container.querySelector(".vcc-resource__icon")).not.toHaveClass("vcc-resource__icon--accent");
    expect(screen.getByRole("heading", { level: 4 })).toHaveClass("vcc-resource__title");
    expect(container.querySelector(".vcc-resource__action svg")).toHaveClass("lucide-arrow-up-right");
    container.querySelectorAll("svg").forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
  });

  it("uses the tile variant", () => {
    const { container } = render(
      <ResourceRow href="/resources/ajcc-oxnard" icon={Briefcase} variant="accent" title="Job center" meta="WDB · In person, Oxnard" action="Visit" />,
    );
    expect(container.querySelector(".vcc-resource__icon")).toHaveClass("vcc-resource__icon--accent");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/resources/ajcc-oxnard");
    expect(container.querySelector(".vcc-resource__action svg")).toHaveClass("lucide-arrow-right");
  });

  it("shows the download icon for files and downloads same-site files", () => {
    const { container } = render(
      <ResourceRow
        href="/downloads/resume-template.docx"
        icon={BookOpen}
        variant="highlight"
        kind="file"
        title="Resume template"
        meta="VC Careers · Download, DOCX"
        action="Download"
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("download");
    expect(link).not.toHaveAttribute("target");
    expect(container.querySelector(".vcc-resource__icon")).toHaveClass("vcc-resource__icon--highlight");
    expect(container.querySelector(".vcc-resource__action svg")).toHaveClass("lucide-download");
  });

  it("opens PDFs in a new tab and says so", () => {
    render(
      <ResourceRow href="/files/guide.pdf" icon={BookOpen} kind="file" title="Guide" meta="VC Careers · Download, PDF" action="Download" />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).not.toHaveAttribute("download");
    expect(link).toHaveAccessibleName(/opens in a new tab/);
  });
});
