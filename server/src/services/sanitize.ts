import { htmlToText } from "html-to-text";
import sanitizeHtml from "sanitize-html";

const EMAIL_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "a",
    "abbr",
    "address",
    "article",
    "b",
    "bdi",
    "bdo",
    "blockquote",
    "br",
    "caption",
    "center",
    "cite",
    "code",
    "col",
    "colgroup",
    "dd",
    "del",
    "div",
    "dl",
    "dt",
    "em",
    "figcaption",
    "figure",
    "font",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "img",
    "input",
    "ins",
    "kbd",
    "label",
    "li",
    "mark",
    "ol",
    "p",
    "pre",
    "q",
    "s",
    "small",
    "span",
    "strike",
    "strong",
    "sub",
    "sup",
    "table",
    "tbody",
    "td",
    "tfoot",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
    "wbr",
  ],
  allowedAttributes: {
    a: ["href", "name", "target", "rel", "title", "style"],
    img: ["src", "alt", "width", "height", "title", "style"],
    input: ["type", "checked", "disabled"],
    table: [
      "width",
      "border",
      "cellpadding",
      "cellspacing",
      "align",
      "bgcolor",
      "style",
      "data-table-style",
    ],
    td: [
      "width",
      "height",
      "align",
      "valign",
      "colspan",
      "rowspan",
      "bgcolor",
      "style",
    ],
    th: [
      "width",
      "height",
      "align",
      "valign",
      "colspan",
      "rowspan",
      "bgcolor",
      "style",
    ],
    tr: ["height", "align", "valign", "bgcolor", "style"],
    tbody: ["align", "valign", "style"],
    thead: ["align", "valign", "style"],
    tfoot: ["align", "valign", "style"],
    col: ["width", "span", "style"],
    colgroup: ["width", "span", "style"],
    font: ["color", "face", "size"],
    p: ["align", "style"],
    div: ["align", "style", "data-signature-block"],
    span: ["style"],
    hr: ["width", "size", "align", "style"],
    "*": ["style", "data-type", "data-checked", "data-color"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel", "cid"],
  allowedSchemesByTag: {
    img: ["http", "https", "cid"],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href;
      if (!href) return { tagName, attribs };
      return {
        tagName,
        attribs: {
          ...attribs,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      };
    },
    input: (tagName, attribs) => {
      if ((attribs.type || "").toLowerCase() !== "checkbox") {
        return { tagName: "span", attribs: {} };
      }
      return {
        tagName,
        attribs: {
          type: "checkbox",
          ...(attribs.checked !== undefined ? { checked: "checked" } : {}),
          disabled: "disabled",
        },
      };
    },
  },
};

export function sanitizeEmailHtml(html: string): string {
  if (!html) return "";
  return sanitizeHtml(html, EMAIL_OPTIONS);
}

export function sanitizeSignatureHtml(html: string): string {
  return sanitizeEmailHtml(html);
}

export function signaturePlainText(html: string): string {
  const text = htmlToText(html || "", {
    wordwrap: false,
    selectors: [
      { selector: "td", format: "block" },
      { selector: "th", format: "block" },
      { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
      { selector: "img", format: "skip" },
    ],
  })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();

  return text ? `-- \n${text}` : "-- ";
}
