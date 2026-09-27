import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TipTapRenderer, { type TipTapNode } from "@/components/story-page/TipTapRenderer";

/**
 * The renderer ships the SAME markup to the studio phone preview and the public
 * story page, so anything it invents is read by shoppers. It used to substitute
 * developer filler ("Paragraph content goes here...", "Untitled Heading") for
 * empty blocks — and an empty trailing paragraph is exactly what TipTap leaves
 * behind after the last Enter, so real published pages shipped that string as
 * copy. These tests pin the rule: never render text the maker did not write.
 *
 * renderToStaticMarkup (react-dom/server) is used instead of a DOM test runner:
 * TipTapRenderer is a pure component, and string output is the exact thing the
 * browser paints.
 */

function text(t: string): TipTapNode {
  return { type: "text", text: t } as TipTapNode;
}

function render(content: TipTapNode | TipTapNode[]) {
  return renderToStaticMarkup(<TipTapRenderer content={content} />);
}

describe("TipTapRenderer — empty blocks never render filler text", () => {
  it("an empty paragraph renders a blank line, not placeholder copy", () => {
    const html = render({ type: "paragraph" });
    expect(html).not.toContain("Paragraph content");
    expect(html).not.toContain("content goes here");
    // The <p> survives so vertical rhythm is preserved…
    expect(html).toBe("<p><br/></p>");
  });

  it("an empty heading renders nothing at all", () => {
    const html = render({ type: "heading", attrs: { level: 2 } });
    expect(html).not.toContain("Untitled Heading");
    expect(html).toBe("");
  });

  it("a heading with only whitespace-y empty text nodes renders nothing", () => {
    const html = render({ type: "heading", attrs: { level: 3 }, content: [] });
    expect(html).not.toContain("Untitled Heading");
    expect(html).toBe("");
  });

  it("a real story with a trailing empty paragraph (the shape in the wild)", () => {
    // This is the actual stored bodyContent that produced the leak: the last
    // node is an empty paragraph left behind by pressing Enter.
    const doc: TipTapNode = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [text("hi")] },
        { type: "paragraph", content: [text("test")] },
        { type: "heading", attrs: { level: 4 }, content: [text("otra")] },
        { type: "paragraph" },
      ],
    };
    const html = render(doc);
    expect(html).toContain("<h2>hi</h2>");
    expect(html).toContain("<p>test</p>");
    expect(html).toContain("<h4>otra</h4>");
    expect(html).not.toContain("Paragraph content");
    expect(html).not.toContain("Untitled Heading");
    expect(html.endsWith("<p><br/></p>")).toBe(true);
  });

  it("non-empty blocks still render their real content", () => {
    const html = render([
      { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
      { type: "paragraph", content: [text("Body copy.")] },
    ]);
    expect(html).toBe("<h2>Title</h2><p>Body copy.</p>");
  });
});
