import { useEffect, useMemo, useRef, useState } from "react";
import { RiImageLine } from "@remixicon/react";
import type { AttachmentItem } from "../lib/api";

function isSameOrigin(url: string): boolean {
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

function blockRemoteImages(html: string): { html: string; blocked: number } {
  let blocked = 0;
  const out = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch = /src\s*=\s*["']([^"']*)["']/i.exec(tag);
    const src = srcMatch?.[1] ?? "";
    if (/^https?:/i.test(src) && !isSameOrigin(src)) {
      blocked++;
      return '<span style="display:inline-block;padding:6px 10px;background:#f1f5f9;color:#64748b;border-radius:6px;font-size:12px;font-family:system-ui">Image blocked</span>';
    }
    return tag;
  });
  return { html: out, blocked };
}

function normalizeCid(value: string): string {
  return value.trim().replace(/^cid:/i, "").replace(/^<|>$/g, "").toLowerCase();
}

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function resolveCidImages(html: string, urls: Record<string, string>): string {
  return html.replace(
    /(\bsrc\s*=\s*["'])cid:([^"']+)(["'])/gi,
    (_match, prefix: string, id: string, suffix: string) => {
      const url = urls[normalizeCid(id)];
      return `${prefix}${url || TRANSPARENT_PIXEL}${suffix}`;
    }
  );
}

function sanitizeForMeasure(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html || "<p></p>"}</body>`, "text/html");
  doc
    .querySelectorAll(
      "script, style, iframe, frame, object, embed, form, input, button, textarea, select, base, meta, link, noscript, template, svg, math"
    )
    .forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim();
      if (name.startsWith("on") || name === "srcdoc") {
        el.removeAttribute(attr.name);
      } else if (
        (name === "href" || name === "src" || name === "xlink:href") &&
        /^javascript:/i.test(value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

const MEASURE_STYLES = `
  :host { display: block; }
  .email-measure-root {
    padding: 20px 24px;
    font-family: "DM Sans Variable", "DM Sans", system-ui, -apple-system, sans-serif;
    font-size: 16px;
    line-height: 1.5;
    color: #0f172a;
    background: #ffffff;
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  .email-measure-root a { color: #2563eb; }
  .email-measure-root img { max-width: 100%; height: auto; }
  .email-measure-root blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #64748b; }
  .email-measure-root pre { white-space: pre-wrap; }
  .email-measure-root table { max-width: 100%; }
`;

const FRAME_STYLES = `
  <style>
    html, body { margin: 0; padding: 0; }
    body { padding: 20px 24px; font-family: "DM Sans Variable", "DM Sans", system-ui, -apple-system, sans-serif; font-size: 16px; line-height: 1.5; color: #0f172a; background: #ffffff; word-wrap: break-word; overflow-wrap: anywhere; }
    a { color: #2563eb; }
    img { max-width: 100%; height: auto; }
    blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #64748b; }
    pre { white-space: pre-wrap; }
    table { max-width: 100%; }
  </style>
`;

export function EmailViewer({
  html,
  text,
  messageId,
  attachments = [],
}: {
  html?: string;
  text?: string;
  messageId?: string;
  attachments?: AttachmentItem[];
}) {
  const [showImages, setShowImages] = useState(false);
  const [view, setView] = useState<"html" | "text">(html ? "html" : "text");
  const [frameWidth, setFrameWidth] = useState(640);
  const [contentHeight, setContentHeight] = useState(48);
  const [cidUrls, setCidUrls] = useState<Record<string, string>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setView(html ? "html" : "text");
    setShowImages(false);
    setCidUrls({});
  }, [html, messageId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setFrameWidth(w);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const inlineKey = useMemo(
    () =>
      attachments
        .filter((a) => a.contentId)
        .map((a) => `${a.id}:${a.contentId}`)
        .join("|"),
    [attachments]
  );
  useEffect(() => {
    if (!messageId || !inlineKey) return;
    let cancelled = false;
    const inline = attachments.filter((a) => a.contentId);
    const blobToDataUrl = (blob: Blob) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    Promise.all(
      inline.map(async (a) => {
        try {
          const res = await fetch(
            `/api/attachments/${encodeURIComponent(messageId)}/${encodeURIComponent(a.id)}`,
            { credentials: "include" }
          );
          if (!res.ok) return null;
          const blob = await res.blob();
          const dataUrl = await blobToDataUrl(blob);
          return [normalizeCid(a.contentId!), dataUrl] as const;
        } catch {
          return null;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) map[entry[0]] = entry[1];
      }
      setCidUrls(map);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId, inlineKey]);

  const prepared = useMemo(() => {
    if (!html) return { html: "", blocked: 0 };
    const withCid = resolveCidImages(html, cidUrls);
    if (showImages) return { html: withCid, blocked: 0 };
    return blockRemoteImages(withCid);
  }, [html, showImages, cidUrls]);

  const srcDoc = useMemo(() => {
    const body = prepared.html || "<p></p>";
    return `<!doctype html><html><head><meta charset="utf-8">${FRAME_STYLES}</head><body>${body}</body></html>`;
  }, [prepared.html]);

  useEffect(() => {
    const host = measureRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = MEASURE_STYLES;
    const wrapper = document.createElement("div");
    wrapper.className = "email-measure-root";
    wrapper.innerHTML = sanitizeForMeasure(prepared.html || "<p></p>");
    wrapper.querySelectorAll("img").forEach((img) => {
      img.loading = "eager";
      img.decoding = "sync";
    });
    root.replaceChildren(style, wrapper);

    let lastHeight = 0;
    const measure = () => {
      const rect = wrapper.getBoundingClientRect();
      const raw = Math.max(wrapper.scrollHeight, rect.height);
      if (raw < 4) return;
      const next = Math.max(44, Math.ceil(raw) + 4);
      if (Math.abs(next - lastHeight) >= 1) {
        lastHeight = next;
        setContentHeight(next);
      }
    };
    measure();
    const raf = window.requestAnimationFrame(() => {
      measure();
      window.requestAnimationFrame(measure);
    });
    const settleTimer = window.setTimeout(measure, 150);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(wrapper);
    }
    const images = Array.from(wrapper.querySelectorAll("img"));
    const onImage = () => measure();
    images.forEach((img) => {
      img.addEventListener("load", onImage);
      img.addEventListener("error", onImage);
    });
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(measure).catch(() => {});
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      observer?.disconnect();
    };
  }, [prepared.html, frameWidth]);

  if (!html && !text) {
    return <p className="text-body-2-regular text-text-tertiary">(empty message)</p>;
  }

  return (
    <div ref={containerRef} className="flex min-w-0 flex-col gap-2">
      {prepared.blocked > 0 && !showImages && (
        <button
          type="button"
          onClick={() => setShowImages(true)}
          className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-background-secondary-default px-3 text-body-2-medium text-text-secondary hover:bg-background-secondary-hover"
        >
          <RiImageLine className="size-4" aria-hidden />
          Show {prepared.blocked} blocked image{prepared.blocked > 1 ? "s" : ""}
        </button>
      )}

      {view === "html" && html ? (
        <iframe
          title="Email content"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          scrolling="no"
          className="email-frame w-full rounded-xl border border-separator-border bg-white"
          style={{ height: `${contentHeight}px` }}
          srcDoc={srcDoc}
        />
      ) : (
        <pre className="whitespace-pre-wrap break-words rounded-xl border border-separator-border bg-background-primary-default p-3 text-body-regular text-text-primary">
          {text ?? ""}
        </pre>
      )}

      {html && text && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView(view === "html" ? "text" : "html")}
            className="h-9 text-body-2-medium text-text-tertiary underline hover:text-text-primary"
          >
            {view === "html" ? "View plain text" : "View HTML"}
          </button>
        </div>
      )}

      
      <div
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-[-10000px] top-0 -z-10 overflow-hidden opacity-0"
        style={{ width: `${frameWidth}px`, transform: "translateZ(0)" }}
      />
    </div>
  );
}
