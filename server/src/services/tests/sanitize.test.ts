import {
  sanitizeEmailHtml,
  sanitizeSignatureHtml,
  signaturePlainText,
} from "../sanitize";
import { describe, it, expect } from "vitest";

describe("HTML sanitizing", () => {
  it("removes <script> tags", () => {
    const dirty = "<p>Hello</p><script>alert('xss')</script>";
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("alert");
  });

  it("removes on* event attributes", () => {
    const dirty = '<img src="x.png" onerror="alert(1)">';
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("onerror");
  });

  it("removes iframe, embed, object, form, base, meta", () => {
    const dirty =
      "<iframe src='evil'></iframe><embed src='evil'><object></object><form></form><base><meta>";
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toContain("iframe");
    expect(clean).not.toContain("embed");
    expect(clean).not.toContain("object");
    expect(clean).not.toContain("form");
    expect(clean).not.toContain("<base");
    expect(clean).not.toContain("<meta");
  });

  it("keeps layout tags and inline styles", () => {
    const dirty =
      '<p style="color:red">Hello</p><table width="100%"><tr><td>cell</td></tr></table>';
    const clean = sanitizeEmailHtml(dirty);
    expect(clean).toContain("color:red");
    expect(clean).toContain("<table");
    expect(clean).toContain("<td>");
  });

  it("opens links safely in a new tab", () => {
    const clean = sanitizeEmailHtml(
      '<a href="https://example.com">Example</a>',
    );
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it("keeps cid images for inline attachments", () => {
    const clean = sanitizeEmailHtml(
      '<img src="cid:logo@example.com" alt="Logo">',
    );
    expect(clean).toContain('src="cid:logo@example.com"');
  });

  it("strips scripts from signature HTML but keeps table layouts", () => {
    const clean = sanitizeSignatureHtml(
      '<table><tr><td><img src="https://mail.example.com/p/abc" alt="Logo" width="80" height="40" onerror="x"></td></tr></table><script>evil()</script>',
    );
    expect(clean).toContain("<table>");
    expect(clean).toContain("/p/abc");
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onerror");
  });

  it("keeps rich editor tables, colors and highlights", () => {
    const html =
      '<h2 style="text-align: center">Title</h2>' +
      '<p><span style="color: red">Red</span> <mark data-color="yellow" style="background-color: yellow; color: inherit">Hi</mark></p>' +
      '<table style="width: 100%"><colgroup><col style="min-width: 25px"></colgroup><tbody><tr>' +
      '<th colspan="2" style="text-align: center"><p>Header</p></th></tr>' +
      '<tr><td rowspan="2"><p>Cell</p></td><td><p>Other</p></td></tr></tbody></table>';
    const clean = sanitizeSignatureHtml(html);
    expect(clean).toContain("<h2");
    expect(clean).toContain("text-align:center");
    expect(clean).toContain("color:red");
    expect(clean).toContain('data-color="yellow"');
    expect(clean).toContain("background-color:yellow");
    expect(clean).toContain('colspan="2"');
    expect(clean).toContain('rowspan="2"');
    expect(clean).toContain("<colgroup>");
    expect(clean).not.toContain("script");
  });

  it("keeps task lists while forcing checkboxes off and read-only", () => {
    const html =
      '<ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>Done</p></div></li>' +
      '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Todo</p></div></li>' +
      '<li data-type="taskItem"><label><input type="text" value="x"><span></span></label><div><p>Other</p></div></li>' +
      "</ul>";
    const clean = sanitizeSignatureHtml(html);
    expect(clean).toContain('data-type="taskList"');
    expect(clean).toContain('data-type="taskItem"');
    expect(clean).toContain('data-checked="true"');
    expect(clean).toContain('data-checked="false"');
    expect(clean).toContain('type="checkbox"');
    expect(clean).toContain("checked");
    expect(clean).toContain("disabled");
    expect(clean).not.toContain('type="text"');
    expect(clean).not.toContain("value=");
    expect(clean).toContain("Done");
    expect(clean).toContain("Todo");
  });

  it("keeps inline table style presets and signature blocks in drafts and sent mail", () => {
    const html =
      '<div data-signature-block="true" style="margin-top: 16px"><p>Jane</p></div>' +
      '<table data-table-style="layout" style="width: 100%; border-collapse: collapse; border: 0">' +
      '<tbody><tr><th style="padding: 4px 12px 4px 0; border: 0; background-color: transparent">Cell</th></tr></tbody></table>';
    const clean = sanitizeEmailHtml(html);
    expect(clean).toContain('data-signature-block="true"');
    expect(clean).toContain("margin-top:16px");
    expect(clean).toContain('data-table-style="layout"');
    expect(clean).toContain("border-collapse:collapse");
    expect(clean).toContain("padding:4px 12px 4px 0");
    expect(clean).toContain("background-color:transparent");
  });

  it("formats a plain-text signature starting with -- ", () => {
    const text = signaturePlainText(
      "<p><strong>Jane Doe</strong><br>Acme Inc.</p>",
    );
    expect(text.startsWith("-- \n")).toBe(true);
    expect(text).toContain("Jane Doe\n");
    expect(text).toContain("Acme Inc.");
    expect(text).not.toContain("Jane DoeAcme");
  });
});
