import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  EditorContent,
  Node as TiptapNode,
  useEditor,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Highlight from "@tiptap/extension-highlight";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  RiAlignCenter,
  RiAlignJustify,
  RiAlignLeft,
  RiAlignRight,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiBold,
  RiCheckLine,
  RiCheckboxLine,
  RiCloseLine,
  RiCodeLine,
  RiCodeSSlashLine,
  RiDeleteBinLine,
  RiDeleteColumn,
  RiDeleteRow,
  RiDoubleQuotesL,
  RiEyeLine,
  RiFontColor,
  RiFormatClear,
  RiH1,
  RiH2,
  RiH3,
  RiImageLine,
  RiInsertColumnLeft,
  RiInsertColumnRight,
  RiInsertRowBottom,
  RiInsertRowTop,
  RiItalic,
  RiLayoutRowLine,
  RiLink,
  RiLinkUnlink,
  RiListOrdered,
  RiListUnordered,
  RiMarkPenLine,
  RiMergeCellsHorizontal,
  RiPaletteLine,
  RiSeparator,
  RiSplitCellsHorizontal,
  RiStrikethrough,
  RiSubscript,
  RiSuperscript,
  RiTable2,
  RiTableLine,
  RiUnderline,
} from "@remixicon/react";
import { ApiError, uploadFile } from "../lib/api";
import { resizeImageFile } from "../lib/signature";
import { Button, Field, Input } from "./ui";
import { cx } from "@/utils/cx";

const TEXT_COLORS: Array<{ label: string; value: string }> = [
  { label: "Black", value: "black" },
  { label: "Dark gray", value: "darkslategray" },
  { label: "Gray", value: "gray" },
  { label: "Red", value: "red" },
  { label: "Dark red", value: "darkred" },
  { label: "Orange", value: "darkorange" },
  { label: "Gold", value: "goldenrod" },
  { label: "Olive", value: "olive" },
  { label: "Green", value: "green" },
  { label: "Dark green", value: "darkgreen" },
  { label: "Teal", value: "teal" },
  { label: "Blue", value: "blue" },
  { label: "Navy", value: "navy" },
  { label: "Indigo", value: "indigo" },
  { label: "Purple", value: "purple" },
  { label: "Magenta", value: "magenta" },
  { label: "Brown", value: "saddlebrown" },
];

const HIGHLIGHT_COLORS: Array<{ label: string; value: string }> = [
  { label: "Yellow", value: "yellow" },
  { label: "Gold", value: "gold" },
  { label: "Orange", value: "orange" },
  { label: "Lime", value: "lime" },
  { label: "Aqua", value: "aqua" },
  { label: "Light blue", value: "lightskyblue" },
  { label: "Pink", value: "pink" },
  { label: "Hot pink", value: "hotpink" },
  { label: "Lavender", value: "plum" },
  { label: "Light gray", value: "lightgray" },
  { label: "Silver", value: "silver" },
];

type TableInlineStyle = Record<string, string>;

interface TableStylePreset {
  id: string;
  label: string;
  description: string;
  table: TableInlineStyle;
  header: TableInlineStyle;
  cell: (rowIndex: number) => TableInlineStyle;
}

const TABLE_STYLES: TableStylePreset[] = [
  {
    id: "classic",
    label: "Classic grid",
    description: "Clean bordered cells with a shaded header row",
    table: { width: "100%", "border-collapse": "collapse" },
    header: {
      border: "1px solid #d4d4d8",
      padding: "8px 10px",
      "background-color": "#f4f4f5",
      color: "#18181b",
      "font-weight": "600",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: () => ({
      border: "1px solid #d4d4d8",
      padding: "8px 10px",
      "background-color": "#ffffff",
      color: "#18181b",
      "vertical-align": "top",
    }),
  },
  {
    id: "striped",
    label: "Striped rows",
    description: "Soft alternating row backgrounds for readable tables",
    table: { width: "100%", "border-collapse": "collapse" },
    header: {
      border: "1px solid #d4d4d8",
      padding: "8px 10px",
      "background-color": "#f4f4f5",
      color: "#18181b",
      "font-weight": "600",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: (rowIndex) => ({
      border: "1px solid #e4e4e7",
      padding: "8px 10px",
      color: "#18181b",
      "vertical-align": "top",
      "background-color": rowIndex % 2 === 0 ? "#fafafa" : "#ffffff",
    }),
  },
  {
    id: "minimal",
    label: "Minimal lines",
    description: "Horizontal rules only; a light editorial table",
    table: { width: "100%", "border-collapse": "collapse" },
    header: {
      padding: "8px 6px",
      "border-bottom": "2px solid #18181b",
      "background-color": "#ffffff",
      color: "#18181b",
      "font-weight": "600",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: () => ({
      padding: "8px 6px",
      "border-bottom": "1px solid #e4e4e7",
      "background-color": "#ffffff",
      color: "#18181b",
      "vertical-align": "top",
    }),
  },
  {
    id: "accent",
    label: "Dark header",
    description: "High-contrast header band with crisp light borders",
    table: { width: "100%", "border-collapse": "collapse" },
    header: {
      border: "1px solid #18181b",
      padding: "9px 10px",
      "background-color": "#18181b",
      color: "#ffffff",
      "font-weight": "600",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: () => ({
      border: "1px solid #e4e4e7",
      padding: "9px 10px",
      "background-color": "#ffffff",
      color: "#18181b",
      "vertical-align": "top",
    }),
  },
  {
    id: "soft",
    label: "Soft card",
    description: "Borderless cells on a soft neutral background",
    table: {
      width: "100%",
      "border-collapse": "collapse",
      "background-color": "#f4f4f5",
    },
    header: {
      padding: "10px",
      "background-color": "#e4e4e7",
      color: "#18181b",
      "font-weight": "600",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: () => ({
      padding: "10px",
      "background-color": "#f4f4f5",
      color: "#18181b",
      "vertical-align": "top",
    }),
  },
  {
    id: "layout",
    label: "Layout",
    description: "Borderless spacing for positioning columns of content",
    table: {
      width: "100%",
      "border-collapse": "collapse",
      border: "0",
      "background-color": "transparent",
    },
    header: {
      padding: "4px 12px 4px 0",
      border: "0",
      "background-color": "transparent",
      "font-weight": "inherit",
      "text-align": "left",
      "vertical-align": "top",
    },
    cell: () => ({
      padding: "4px 12px 4px 0",
      border: "0",
      "background-color": "transparent",
      "vertical-align": "top",
    }),
  },
];

function cssText(styles: TableInlineStyle): string {
  return Object.entries(styles)
    .map(([property, value]) => `${property}: ${value}`)
    .join("; ");
}

function inlineStyleAttribute() {
  return {
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute("style") || null,
    renderHTML: (attributes: Record<string, unknown>) =>
      attributes.inlineStyle ? { style: attributes.inlineStyle as string } : {},
  };
}

const StyledTable = Table.extend({
  addAttributes() {
    return {
      ...(this.parent?.() ?? {}),
      inlineStyle: inlineStyleAttribute(),
      tableStyle: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-table-style") || null,
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.tableStyle
            ? { "data-table-style": attributes.tableStyle as string }
            : {},
      },
    };
  },
});

const StyledTableRow = TableRow.extend({
  addAttributes() {
    return {
      ...(this.parent?.() ?? {}),
      inlineStyle: inlineStyleAttribute(),
    };
  },
});

const StyledTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...(this.parent?.() ?? {}),
      inlineStyle: inlineStyleAttribute(),
    };
  },
});

const StyledTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...(this.parent?.() ?? {}),
      inlineStyle: inlineStyleAttribute(),
    };
  },
});

const SignatureBlock = TiptapNode.create({
  name: "signatureBlock",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML() {
    return [{ tag: "div[data-signature-block]" }];
  },
  renderHTML() {
    return [
      "div",
      {
        "data-signature-block": "true",
        style: "margin-top: 16px",
      },
      0,
    ];
  },
});

function findActiveTablePos(editor: Editor): number | null {
  const selection = editor.state.selection;
  const selectedNode = (
    selection as unknown as {
      node?: { type?: { name?: string } };
    }
  ).node;
  if (selectedNode?.type?.name === "table") return selection.from;
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "table") {
      return $from.before(depth);
    }
  }
  return null;
}

function applyTableStyle(editor: Editor, styleId: string) {
  const preset = TABLE_STYLES.find((item) => item.id === styleId);
  if (!preset) return;
  const tablePos = findActiveTablePos(editor);
  if (tablePos === null) return;
  const tableNode = editor.state.doc.nodeAt(tablePos);
  if (!tableNode || tableNode.type.name !== "table") return;

  const tr = editor.state.tr;
  tr.setNodeMarkup(tablePos, undefined, {
    ...tableNode.attrs,
    inlineStyle: cssText(preset.table),
    tableStyle: preset.id,
  });

  let rowIndex = 0;
  tableNode.forEach((row, rowOffset) => {
    const rowPos = tablePos + 1 + rowOffset;
    let cellOffset = 0;
    row.forEach((cell) => {
      const cellPos = rowPos + 1 + cellOffset;
      const isHeader = cell.type.name === "tableHeader";
      const baseStyles = isHeader ? preset.header : preset.cell(rowIndex);
      const align = cell.attrs.align as string | null | undefined;
      const styles = align
        ? { ...baseStyles, "text-align": align }
        : baseStyles;
      tr.setNodeMarkup(cellPos, undefined, {
        ...cell.attrs,
        inlineStyle: cssText(styles),
      });
      cellOffset += cell.nodeSize;
    });
    rowIndex += 1;
  });

  editor.view.dispatch(tr);
}

function toReactStyle(styles: TableInlineStyle): CSSProperties {
  const next: Record<string, string> = {};
  for (const [property, value] of Object.entries(styles)) {
    const key = property.startsWith("--")
      ? property
      : property.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
    next[key] = value;
  }
  return next as CSSProperties;
}

function TableStylePreview({ preset }: { preset: TableStylePreset }) {
  const headerStyle = toReactStyle({
    ...preset.header,
    padding: "4px 5px",
    "font-size": "8px",
    "line-height": "1.25",
  });
  const cellStyle = (rowIndex: number) =>
    toReactStyle({
      ...preset.cell(rowIndex),
      padding: "4px 5px",
      "font-size": "8px",
      "line-height": "1.25",
    });

  return (
    <div className="pointer-events-none w-full overflow-hidden rounded-md border border-separator-border bg-background-primary-default p-1.5 text-text-secondary">
      <table
        aria-hidden="true"
        style={toReactStyle({ ...preset.table, "table-layout": "fixed" })}
      >
        <thead>
          <tr>
            {[0, 1, 2].map((cell) => (
              <th key={cell} style={headerStyle}>
                {cell === 0 ? "Item" : cell === 1 ? "Qty" : "Price"}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 1].map((row) => (
            <tr key={row}>
              {[0, 1, 2].map((cell) => (
                <td key={cell} style={cellStyle(row)}>
                  {row === 0 && cell === 0
                    ? "Design"
                    : row === 0 && cell === 1
                      ? "2"
                      : "$40"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableStylePicker({
  value,
  onChange,
  className,
  ariaLabel = "Table style",
}: {
  value: string | null;
  onChange: (styleId: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx("grid grid-cols-2 gap-2", className)}
    >
      {TABLE_STYLES.map((preset) => {
        const selected = value === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${preset.label}: ${preset.description}`}
            title={preset.description}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange(preset.id)}
            className={cx(
              "flex min-w-0 flex-col gap-1.5 rounded-lg border p-1.5 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring",
              selected
                ? "border-border-focus-ring bg-background-secondary-default ring-2 ring-border-focus-ring/25"
                : "border-border-button-default hover:bg-background-secondary-hover",
            )}
          >
            <TableStylePreview preset={preset} />
            <span className="flex w-full items-center gap-1.5 px-0.5">
              <span
                className={cx(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border",
                  selected
                    ? "border-text-primary bg-text-primary text-background-primary-default"
                    : "border-border-button-default",
                )}
              >
                {selected && <RiCheckLine className="size-3" aria-hidden />}
              </span>
              <span className="min-w-0 truncate text-caption-1-medium text-text-primary">
                {preset.label}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function normalizeLinkUrl(value: string): string {
  const v = value.trim();
  if (!v) return "";
  if (/^(https?:|mailto:)/i.test(v)) return v;
  return `https://${v.replace(/^\/+/, "")}`;
}

function ToolbarButton({
  label,
  active,
  disabled,
  expanded,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      aria-expanded={expanded}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        "flex size-9 shrink-0 items-center justify-center rounded-md text-foreground-icon-secondary transition-colors outline-none hover:bg-background-secondary-hover hover:text-foreground-icon-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:pointer-events-none disabled:opacity-40 sm:size-8",
        active &&
          "bg-background-secondary-default text-text-primary ring-1 ring-separator-border",
      )}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return (
    <span
      className="mx-0.5 h-5 w-px shrink-0 bg-separator-border"
      aria-hidden
    />
  );
}

function ModeButton({
  active,
  label,
  icon: Icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        "flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-caption-1-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        active
          ? "bg-background-primary-default text-text-primary ring-1 ring-separator-border"
          : "text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );
}

function TableMenuAction({
  label,
  icon: Icon,
  disabled,
  destructive,
  onClick,
}: {
  label: string;
  icon: ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-body-2-medium transition-colors outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:pointer-events-none disabled:opacity-40",
        destructive
          ? "text-text-destructive hover:text-text-destructive"
          : "text-text-secondary hover:text-text-primary",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </button>
  );
}

function buildEditorExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      },
      underline: {},
    }),
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Subscript,
    Superscript,
    TaskList,
    TaskItem.configure({ nested: true }),
    StyledTable.configure({ resizable: false, allowTableNodeSelection: true }),
    StyledTableRow,
    StyledTableHeader,
    StyledTableCell,
    SignatureBlock,
    Image.configure({ inline: false, allowBase64: false }),
    Placeholder.configure({ placeholder }),
  ];
}

export function RichTextEditor({
  html,
  onChange,
  placeholder = "Type message here",
  onError,
  onUploadingChange,
  uploadPurpose = "composer",
  contentMinHeightClass = "min-h-[180px] sm:min-h-[220px]",
  ariaLabel = "Message body",
}: {
  html: string;
  onChange: (html: string, text: string) => void;
  placeholder?: string;
  onError?: (message: string | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
  uploadPurpose?: "composer" | "signature";
  contentMinHeightClass?: string;
  ariaLabel?: string;
}) {
  const [uploadingImage, setUploadingImage] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [linkEditing, setLinkEditing] = useState(false);
  const [colorMenu, setColorMenu] = useState<"text" | "highlight" | null>(null);
  const [tableMenu, setTableMenu] = useState(false);
  const [tableMenuPos, setTableMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [tableStyleMenu, setTableStyleMenu] = useState(false);
  const [tableStyleMenuPos, setTableStyleMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [tableStyleId, setTableStyleId] = useState("classic");
  const [viewMode, setViewMode] = useState<"edit" | "source">("edit");
  const [htmlDraft, setHtmlDraft] = useState(html || "");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tableButtonRef = useRef<HTMLDivElement>(null);
  const tableStyleButtonRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const panelOpen =
    linkOpen || colorMenu !== null || tableMenu || tableStyleMenu;

  function closePanels() {
    setLinkOpen(false);
    setColorMenu(null);
    setTableMenu(false);
    setTableStyleMenu(false);
  }

  useEffect(() => {
    if (!panelOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) closePanels();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (linkOpen) {
        closeLinkModal();
      } else {
        closePanels();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [panelOpen]);

  useEffect(() => {
    if (!tableMenu && !tableStyleMenu) return;
    function onResize() {
      setTableMenu(false);
      setTableStyleMenu(false);
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [tableMenu, tableStyleMenu]);

  useEffect(() => {
    if (!tableModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setTableModalOpen(false);
      editorRef.current?.commands.focus();
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [tableModalOpen]);

  const insertImages = useCallback(
    async (files: File[]) => {
      const images = files.filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return;
      onError?.(null);
      setUploadingImage(true);
      onUploadingChange?.(true);
      try {
        for (const file of images) {
          const resized = await resizeImageFile(file, 1200);
          const uploaded = await uploadFile(resized, uploadPurpose);
          const ed = editorRef.current;
          if (ed) {
            ed.chain()
              .focus()
              .setImage({ src: uploaded.url, alt: file.name })
              .run();
          }
        }
      } catch (err) {
        onError?.(
          err instanceof ApiError ? err.message : "Could not upload image",
        );
      } finally {
        setUploadingImage(false);
        onUploadingChange?.(false);
      }
    },
    [onError, onUploadingChange, uploadPurpose],
  );

  const insertImagesRef = useRef(insertImages);
  useEffect(() => {
    insertImagesRef.current = insertImages;
  }, [insertImages]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: buildEditorExtensions(placeholder),
    content: html || "",
    editorProps: {
      attributes: {
        class: cx(
          "rte-content px-3 py-2.5 text-body-regular text-text-primary outline-none",
          contentMinHeightClass,
        ),
        "aria-label": ariaLabel,
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length > 0) {
          event.preventDefault();
          void insertImagesRef.current(files);
          return true;
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length > 0) {
          event.preventDefault();
          void insertImagesRef.current(files);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current(ed.getHTML(), ed.getText({ blockSeparator: "\n" }));
    },
  });

  useEffect(() => {
    editorRef.current = editor ?? null;
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    const next = html || "";
    const bothEmpty =
      (current === "<p></p>" || current === "") &&
      (next === "<p></p>" || next === "");
    if (!bothEmpty && current !== next) {
      editor.commands.setContent(next, { emitUpdate: false });
      onChangeRef.current(
        editor.getHTML(),
        editor.getText({ blockSeparator: "\n" }),
      );
    }
    if (viewMode !== "source") setHtmlDraft(next);
  }, [editor, html, viewMode]);

  function syncDraftToEditor(draft: string): string {
    const ed = editorRef.current;
    if (!ed) return draft;
    ed.commands.setContent(draft || "", { emitUpdate: false });
    const nextHtml = ed.getHTML();
    onChangeRef.current(nextHtml, ed.getText({ blockSeparator: "\n" }));
    return nextHtml;
  }

  function handleHtmlChange(value: string) {
    setHtmlDraft(value);
    syncDraftToEditor(value);
  }

  function switchView(next: "edit" | "source") {
    if (next === viewMode) return;
    closePanels();
    if (next === "source") {
      setHtmlDraft(editorRef.current?.getHTML() ?? html ?? "");
    } else {
      const normalized = syncDraftToEditor(htmlDraft);
      setHtmlDraft(normalized);
    }
    setViewMode(next);
  }

  function closeLinkModal() {
    setLinkOpen(false);
    editorRef.current?.commands.focus();
  }

  function openLinkModal() {
    if (!editor) return;
    const previous =
      (editor.getAttributes("link").href as string | undefined) ?? "";
    setLinkValue(previous);
    setLinkEditing(editor.isActive("link"));
    setColorMenu(null);
    setTableMenu(false);
    setTableStyleMenu(false);
    setLinkOpen(true);
  }

  function applyLink() {
    if (!editor) return;
    const url = normalizeLinkUrl(linkValue);
    if (!url) {
      if (editor.isActive("link")) {
        editor.chain().focus().extendMarkRange("link").unsetLink().run();
      }
      setLinkOpen(false);
      return;
    }
    if (editor.isActive("link")) {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: url })
        .run();
    } else if (editor.state.selection.empty) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "text",
          text: url,
          marks: [{ type: "link", attrs: { href: url } }],
        })
        .run();
    } else {
      editor.chain().focus().setLink({ href: url }).run();
    }
    setLinkOpen(false);
  }

  function removeLink() {
    if (!editor) return;
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  }

  function toggleColorMenu(menu: "text" | "highlight") {
    setLinkOpen(false);
    setTableMenu(false);
    setTableStyleMenu(false);
    setColorMenu((current) => (current === menu ? null : menu));
  }

  function openTableDropdown() {
    const rect = tableButtonRef.current?.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 16);
    const left = rect
      ? Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
      : 8;
    const top = rect
      ? Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 196))
      : 8;
    const maxHeight = Math.max(
      180,
      Math.min(560, window.innerHeight - top - 8),
    );
    setTableMenuPos({ top, left, width, maxHeight });
    setTableMenu(true);
  }

  function openTableStyleDropdown() {
    const rect = tableStyleButtonRef.current?.getBoundingClientRect();
    const width = Math.min(400, window.innerWidth - 16);
    const left = rect
      ? Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
      : 8;
    const top = rect
      ? Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 320))
      : 8;
    const maxHeight = Math.max(
      220,
      Math.min(560, window.innerHeight - top - 8),
    );
    setTableStyleMenuPos({ top, left, width, maxHeight });
    setTableStyleMenu(true);
  }

  function handleTableButtonClick() {
    if (!editor) return;
    setLinkOpen(false);
    setColorMenu(null);
    setTableStyleMenu(false);
    if (editor.isActive("table")) {
      if (tableMenu) setTableMenu(false);
      else openTableDropdown();
      return;
    }
    setTableMenu(false);
    setTableModalOpen(true);
  }

  function handleTableStyleButtonClick() {
    if (!editor || !editor.isActive("table")) return;
    setLinkOpen(false);
    setColorMenu(null);
    setTableMenu(false);
    if (tableStyleMenu) {
      setTableStyleMenu(false);
    } else {
      openTableStyleDropdown();
    }
  }

  function openInsertTableModal() {
    setTableMenu(false);
    setTableStyleMenu(false);
    setLinkOpen(false);
    setColorMenu(null);
    setTableModalOpen(true);
  }

  function insertTableFromModal() {
    const ed = editorRef.current ?? editor;
    if (!ed) return;
    ed.chain()
      .focus()
      .insertTable({
        rows: tableRows,
        cols: tableCols,
        withHeaderRow: true,
      })
      .run();
    applyTableStyle(ed, tableStyleId);
    setTableModalOpen(false);
  }

  function runTableCommand(
    command: (ed: Editor) => void,
    closeMenu = false,
    restyle = true,
  ) {
    if (!editor) return;
    const styleId = editor.getAttributes("table").tableStyle as
      | string
      | undefined;
    command(editor);
    if (restyle && styleId && editor.isActive("table")) {
      applyTableStyle(editor, styleId);
    }
    if (closeMenu) setTableMenu(false);
  }

  const activeColor = editor?.getAttributes("textStyle").color as
    | string
    | undefined;
  const activeHighlight = editor?.getAttributes("highlight").color as
    | string
    | undefined;
  const activeTableStyle =
    (editor?.getAttributes("table").tableStyle as string | undefined) ?? null;

  return (
    <div
      ref={rootRef}
      className="relative rounded-lg border border-border-button-default bg-background-primary-default shadow-xs transition-colors focus-within:border-border-focus-ring focus-within:ring-2 focus-within:ring-border-focus-ring/25"
    >
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-separator-border bg-background-secondary-default/60 px-1.5 py-1"
      >
        {viewMode === "edit" ? (
          <>
            <ToolbarButton
              label="Undo"
              disabled={!editor?.can().chain().focus().undo().run()}
              onClick={() => editor?.chain().focus().undo().run()}
            >
              <RiArrowGoBackLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Redo"
              disabled={!editor?.can().chain().focus().redo().run()}
              onClick={() => editor?.chain().focus().redo().run()}
            >
              <RiArrowGoForwardLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarDivider />

            <ToolbarButton
              label="Heading 1"
              active={editor?.isActive("heading", { level: 1 })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 1 }).run()
              }
            >
              <RiH1 className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Heading 2"
              active={editor?.isActive("heading", { level: 2 })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              <RiH2 className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Heading 3"
              active={editor?.isActive("heading", { level: 3 })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 3 }).run()
              }
            >
              <RiH3 className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Blockquote"
              active={editor?.isActive("blockquote")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <RiDoubleQuotesL className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarDivider />

            <ToolbarButton
              label="Bold"
              active={editor?.isActive("bold")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <RiBold className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              active={editor?.isActive("italic")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <RiItalic className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Underline"
              active={editor?.isActive("underline")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <RiUnderline className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Strikethrough"
              active={editor?.isActive("strike")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
            >
              <RiStrikethrough className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Inline code"
              active={editor?.isActive("code")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleCode().run()}
            >
              <RiCodeLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Code block"
              active={editor?.isActive("codeBlock")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
            >
              <RiCodeSSlashLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Subscript"
              active={editor?.isActive("subscript")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleSubscript().run()}
            >
              <RiSubscript className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Superscript"
              active={editor?.isActive("superscript")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleSuperscript().run()}
            >
              <RiSuperscript className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Text color"
              active={colorMenu === "text"}
              expanded={colorMenu === "text"}
              disabled={!editor}
              onClick={() => toggleColorMenu("text")}
            >
              <RiFontColor className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Highlight color"
              active={colorMenu === "highlight"}
              expanded={colorMenu === "highlight"}
              disabled={!editor}
              onClick={() => toggleColorMenu("highlight")}
            >
              <RiMarkPenLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Clear formatting"
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().unsetAllMarks().clearNodes().run()
              }
            >
              <RiFormatClear className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarDivider />

            <ToolbarButton
              label="Bullet list"
              active={editor?.isActive("bulletList")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <RiListUnordered className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Numbered list"
              active={editor?.isActive("orderedList")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <RiListOrdered className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Task list"
              active={editor?.isActive("taskList")}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
            >
              <RiCheckboxLine className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Align left"
              active={editor?.isActive({ textAlign: "left" })}
              disabled={!editor}
              onClick={() => editor?.chain().focus().setTextAlign("left").run()}
            >
              <RiAlignLeft className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Align center"
              active={editor?.isActive({ textAlign: "center" })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().setTextAlign("center").run()
              }
            >
              <RiAlignCenter className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Align right"
              active={editor?.isActive({ textAlign: "right" })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().setTextAlign("right").run()
              }
            >
              <RiAlignRight className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label="Justify"
              active={editor?.isActive({ textAlign: "justify" })}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().setTextAlign("justify").run()
              }
            >
              <RiAlignJustify className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarDivider />

            <ToolbarButton
              label={editor?.isActive("link") ? "Edit link" : "Add link"}
              active={editor?.isActive("link")}
              expanded={linkOpen}
              disabled={!editor}
              onClick={() => (linkOpen ? closePanels() : openLinkModal())}
            >
              <RiLink className="size-4" aria-hidden />
            </ToolbarButton>
            {editor?.isActive("link") && (
              <ToolbarButton
                label="Remove link"
                disabled={!editor}
                onClick={removeLink}
              >
                <RiLinkUnlink className="size-4" aria-hidden />
              </ToolbarButton>
            )}
            <ToolbarButton
              label="Horizontal rule"
              disabled={!editor}
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
            >
              <RiSeparator className="size-4" aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label={uploadingImage ? "Uploading image…" : "Insert image"}
              disabled={!editor || uploadingImage}
              onClick={() => fileInputRef.current?.click()}
            >
              <RiImageLine
                className={cx("size-4", uploadingImage && "animate-pulse")}
                aria-hidden
              />
            </ToolbarButton>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.currentTarget.value = "";
                void insertImages(files);
              }}
              aria-label="Insert image"
            />
            <div ref={tableButtonRef} className="shrink-0">
              <ToolbarButton
                label={
                  editor?.isActive("table") ? "Table options" : "Insert table"
                }
                active={editor?.isActive("table") || tableMenu}
                expanded={tableMenu}
                disabled={!editor}
                onClick={handleTableButtonClick}
              >
                <RiTable2 className="size-4" aria-hidden />
              </ToolbarButton>
            </div>
            {editor?.isActive("table") && (
              <div ref={tableStyleButtonRef} className="shrink-0">
                <ToolbarButton
                  label="Edit table style"
                  active={tableStyleMenu}
                  expanded={tableStyleMenu}
                  disabled={!editor}
                  onClick={handleTableStyleButtonClick}
                >
                  <RiPaletteLine className="size-4" aria-hidden />
                </ToolbarButton>
              </div>
            )}
            {uploadingImage && (
              <span className="ms-auto pe-1 text-caption-1-medium text-text-tertiary">
                Uploading image…
              </span>
            )}
          </>
        ) : (
          <span className="px-1.5 text-caption-1-medium uppercase tracking-[0.08em] text-text-tertiary">
            HTML source
          </span>
        )}
        <div className="ms-auto flex items-center gap-1 ps-1">
          <ToolbarDivider />
          <ModeButton
            active={viewMode === "source"}
            label={viewMode === "edit" ? "Source" : "Preview"}
            icon={viewMode === "edit" ? RiCodeSSlashLine : RiEyeLine}
            onClick={() => switchView(viewMode === "edit" ? "source" : "edit")}
          />
        </div>
      </div>

      {colorMenu && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-separator-border bg-background-secondary-default/60 px-2 py-2">
          {(colorMenu === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS).map(
            (color) => {
              const active =
                colorMenu === "text"
                  ? activeColor?.toLowerCase() === color.value
                  : activeHighlight?.toLowerCase() === color.value;
              return (
                <button
                  key={color.value}
                  type="button"
                  title={color.label}
                  aria-label={color.label}
                  aria-pressed={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (!editor) return;
                    if (colorMenu === "text") {
                      editor.chain().focus().setColor(color.value).run();
                    } else {
                      editor
                        .chain()
                        .focus()
                        .setHighlight({ color: color.value })
                        .run();
                    }
                    setColorMenu(null);
                  }}
                  className={cx(
                    "size-6 rounded-full border border-separator-border outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-border-focus-ring",
                    active &&
                      "ring-2 ring-border-focus-ring ring-offset-1 ring-offset-background-primary-default",
                  )}
                  style={{ backgroundColor: color.value }}
                />
              );
            },
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!editor) return;
              if (colorMenu === "text") {
                editor.chain().focus().unsetColor().run();
              } else {
                editor.chain().focus().unsetHighlight().run();
              }
              setColorMenu(null);
            }}
            className="ms-1 flex h-7 items-center rounded-md px-3 text-body-2-medium text-xs! text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary"
          >
            {colorMenu === "text" ? "Default" : "Remove highlight"}
          </button>
        </div>
      )}

      {tableStyleMenu && tableStyleMenuPos && editor?.isActive("table") && (
        <div
          role="dialog"
          aria-label="Edit table style"
          style={{
            top: tableStyleMenuPos.top,
            left: tableStyleMenuPos.left,
            width: tableStyleMenuPos.width,
            maxHeight: tableStyleMenuPos.maxHeight,
          }}
          className="fixed z-[200] overflow-y-auto rounded-xl border border-border-button-default bg-background-primary-default p-2 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
            <p className="text-caption-1-medium text-text-tertiary">
              Format table
            </p>
            <button
              type="button"
              aria-label="Close table styles"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTableStyleMenu(false)}
              className="rounded-md p-1 text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
            >
              <RiCloseLine className="size-4" aria-hidden />
            </button>
          </div>
          <TableStylePicker
            value={activeTableStyle}
            onChange={(styleId) => {
              if (!editor) return;
              applyTableStyle(editor, styleId);
              setTableStyleMenu(false);
              editor.commands.focus();
            }}
            className="grid-cols-2"
            ariaLabel="Table styles"
          />
        </div>
      )}

      {tableMenu && tableMenuPos && editor?.isActive("table") && (
        <div
          role="menu"
          aria-label="Table options"
          style={{
            top: tableMenuPos.top,
            left: tableMenuPos.left,
            width: tableMenuPos.width,
            maxHeight: tableMenuPos.maxHeight,
          }}
          className="fixed z-[200] overflow-y-auto rounded-xl border border-border-button-default bg-background-primary-default p-1.5 shadow-xl"
        >
          <p className="px-2 pb-1 pt-1.5 text-caption-1-medium text-text-tertiary">
            Rows &amp; columns
          </p>
          <TableMenuAction
            label="Insert table"
            icon={RiTableLine}
            onClick={openInsertTableModal}
          />
          <div className="my-1.5 w-full h-px bg-text-tertiary/20" />
          <TableMenuAction
            label="Row above"
            icon={RiInsertRowTop}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().addRowBefore().run())
            }
          />
          <TableMenuAction
            label="Row below"
            icon={RiInsertRowBottom}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().addRowAfter().run())
            }
          />
          <TableMenuAction
            label="Column left"
            icon={RiInsertColumnLeft}
            onClick={() =>
              runTableCommand((ed) =>
                ed.chain().focus().addColumnBefore().run(),
              )
            }
          />
          <TableMenuAction
            label="Column right"
            icon={RiInsertColumnRight}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().addColumnAfter().run())
            }
          />
          <TableMenuAction
            label="Toggle header row"
            icon={RiLayoutRowLine}
            onClick={() =>
              runTableCommand((ed) =>
                ed.chain().focus().toggleHeaderRow().run(),
              )
            }
          />
          <TableMenuAction
            label="Merge cells"
            icon={RiMergeCellsHorizontal}
            disabled={!editor?.can().mergeCells()}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().mergeCells().run())
            }
          />
          <TableMenuAction
            label="Split cell"
            icon={RiSplitCellsHorizontal}
            disabled={!editor?.can().splitCell()}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().splitCell().run())
            }
          />
          <div className="my-1.5 w-full h-px bg-text-tertiary/20" />
          <TableMenuAction
            label="Delete row"
            icon={RiDeleteRow}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().deleteRow().run())
            }
          />
          <TableMenuAction
            label="Delete column"
            icon={RiDeleteColumn}
            onClick={() =>
              runTableCommand((ed) => ed.chain().focus().deleteColumn().run())
            }
          />
          <div className="my-1.5 w-full h-px bg-text-tertiary/20" />
          <TableMenuAction
            label="Delete table"
            icon={RiDeleteBinLine}
            destructive
            onClick={() =>
              runTableCommand(
                (ed) => ed.chain().focus().deleteTable().run(),
                true,
                false,
              )
            }
          />
        </div>
      )}

      <div className={viewMode === "edit" ? "" : "hidden"}>
        <EditorContent editor={editor} />
      </div>
      {viewMode === "source" && (
        <textarea
          aria-label="HTML source"
          value={htmlDraft}
          onChange={(e) => handleHtmlChange(e.target.value)}
          spellCheck={false}
          className={cx(
            "w-full resize-y rounded-b-lg border-0 bg-background-primary-default px-3 py-2.5 font-mono text-body-2-regular text-text-primary outline-none",
            contentMinHeightClass,
          )}
        />
      )}
      {linkOpen && (
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLinkModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={linkEditing ? "Edit link" : "Add link"}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-separator-border px-5 py-3.5">
              <h2 className="text-title-3-semibold text-text-primary">
                {linkEditing ? "Edit link" : "Add link"}
              </h2>

              <button
                type="button"
                onClick={closeLinkModal}
                aria-label="Close"
                className="-me-1 rounded-lg p-1.5 text-foreground-icon-secondary hover:bg-background-secondary-hover"
              >
                <RiCloseLine className="size-5" aria-hidden />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                applyLink();
              }}
            >
              <div className="px-5 py-4">
                <Field label="URL">
                  <Input
                    value={linkValue}
                    onChange={(e) => setLinkValue(e.target.value)}
                    aria-label="Link URL"
                    autoFocus
                  />
                </Field>
              </div>
              <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-separator-border px-5 py-3">
                {linkEditing && (
                  <Button
                    type="button"
                    variant="secondary"
                    leadingIcon={RiLinkUnlink}
                    onClick={removeLink}
                    className="me-auto"
                  >
                    Remove
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeLinkModal}
                >
                  Cancel
                </Button>
                <Button type="submit">{linkEditing ? "Update" : "Add"}</Button>
              </footer>
            </form>
          </div>
        </div>
      )}
      {tableModalOpen && (
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTableModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Insert table"
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl"
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-separator-border px-5 py-3.5">
              <div>
                <h2 className="text-title-3-semibold text-text-primary">
                  Insert table
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTableModalOpen(false)}
                aria-label="Close"
                className="-me-1 rounded-lg p-1.5 text-foreground-icon-secondary hover:bg-background-secondary-hover"
              >
                <RiCloseLine className="size-5" aria-hidden />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Rows">
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={tableRows}
                    autoFocus
                    onChange={(e) =>
                      setTableRows(
                        Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        insertTableFromModal();
                      }
                    }}
                    aria-label="Table rows"
                  />
                </Field>
                <Field label="Columns">
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={tableCols}
                    onChange={(e) =>
                      setTableCols(
                        Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        insertTableFromModal();
                      }
                    }}
                    aria-label="Table columns"
                  />
                </Field>
              </div>
              <div className="mt-4">
                <div className="mb-2">
                  <span className="text-body-medium text-text-primary">
                    Table style
                  </span>
                </div>
                <TableStylePicker
                  value={tableStyleId}
                  onChange={setTableStyleId}
                  className="grid-cols-2 sm:grid-cols-3"
                  ariaLabel="Table styles"
                />
              </div>
            </div>
            <footer className="flex shrink-0 justify-end gap-2 border-t border-separator-border px-5 py-3">
              <Button
                variant="secondary"
                onClick={() => setTableModalOpen(false)}
              >
                Cancel
              </Button>
              <Button onClick={insertTableFromModal}>Insert table</Button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
