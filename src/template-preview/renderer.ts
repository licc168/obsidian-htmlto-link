import { App, Component, MarkdownRenderer, TFile } from "obsidian";
import { COMMON_TEMPLATE_STYLES, TEMPLATE_STYLES } from "./generated/template-styles";
import {
	getPreviewTemplateMeta,
	getPreviewThemeClass,
} from "./registry";
import { renderMermaidInHtml } from "./mermaid";
import { wrapPreviewImages } from "./image-fullscreen";
import { wrapTablesForFullscreen } from "./table-fullscreen";
import { highlightCodeBlocks } from "./code-highlight";
import { t } from "../i18n";

const FRAME_STYLES = `
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
body.share-page {
  min-height: 100vh;
  padding: 0;
  background: #f1f5f9;
  color: #1e293b;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.share-layout { min-height: 100vh; padding: 24px 16px 48px; }
.share-page-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(180px, 220px); gap: 24px; align-items: start; width: min(100%, 70rem); margin: 0 auto; }
.share-export-target { display: flex; justify-content: center; min-height: calc(100vh - 72px); min-width: 0; }
.share-stage { display: flex; justify-content: center; width: 100%; }
.share-card-shell { width: min(100%, 48rem); max-width: 48rem; min-width: 0; }
.share-card-shell .card { width: 100%; max-width: 100%; margin: 0 auto; }
.share-card-shell .card:not(.card-plain) {
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.14);
}
.share-card-shell .card.card-plain { border-radius: 0; box-shadow: none; }
.card-content-inner img { max-width: 100%; height: auto; }
.share-card-shell .card-content-inner .mermaid { width: 100%; max-width: 100%; margin: 1.2em 0; overflow-x: auto; overflow-y: hidden; text-align: center; }
.share-card-shell .card-content-inner .mermaid svg { display: inline-block; max-width: none; height: auto; vertical-align: middle; }
.share-card-shell .card-content-inner .mermaid svg.htmlto-link-mermaid-intrinsic { max-width: none; }
.share-card-shell .htmlto-link-mermaid-wrapper { position: relative; display: block; width: 100%; margin: 1.2em 0; }
.share-card-shell .htmlto-link-mermaid-wrapper > .mermaid { margin: 0; }
.share-card-shell .htmlto-link-mermaid-zoom-btn,
.share-card-shell .htmlto-link-table-zoom-btn { position: absolute; top: 8px; right: 8px; z-index: 5; display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 32px; min-height: 32px; padding: 0 10px; border: 1px solid rgba(15, 23, 42, 0.14); border-radius: 8px; background: rgba(255,255,255,0.96); box-shadow: 0 1px 4px rgba(15,23,42,0.14); color: #334155; font-size: 12px; font-weight: 600; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1; letter-spacing: 0; text-transform: none; white-space: nowrap; cursor: pointer; appearance: none; -webkit-appearance: none; user-select: none; }
.share-card-shell .htmlto-link-mermaid-zoom-btn:hover,
.share-card-shell .htmlto-link-table-zoom-btn:hover { background: #fff; color: #0f172a; }
.share-card-shell .htmlto-link-mermaid-zoom-btn:focus-visible,
.share-card-shell .htmlto-link-table-zoom-btn:focus-visible { outline: 2px solid #6366f1; outline-offset: 2px; }
.share-card-shell .htmlto-link-table-zoom-btn svg { width: 14px; height: 14px; display: block; flex-shrink: 0; }
@media (max-width: 640px) {
  .share-card-shell .htmlto-link-table-zoom-btn span { display: none; }
  .share-card-shell .htmlto-link-table-zoom-btn { width: 32px; padding: 0; }
}

.share-card-shell .card-content-inner .mermaid-error { padding: 12px 14px; border: 1px solid rgba(220, 38, 38, 0.28); border-radius: 8px; background: rgba(254, 226, 226, 0.72); color: #b91c1c; text-align: left; white-space: normal; overflow-wrap: anywhere; }
.markdown-table-wrapper { position: relative; width: 100%; max-width: 100%; overflow-x: auto; padding-bottom: 4px; }
.markdown-table-wrapper:has(> .htmlto-link-table-zoom-btn) { padding-top: 44px; }
.markdown-table-wrapper > table { min-width: 100%; }
.preview-empty { padding: 48px 24px; color: #64748b; text-align: center; }
.share-toc { position: fixed; top: 24px; right: max(16px, calc((100vw - 70rem) / 2)); z-index: 20; width: 220px; max-height: calc(100vh - 48px); overflow: auto; padding: 12px; border: 1px solid rgba(100, 116, 139, 0.24); border-radius: 14px; background: rgba(255, 255, 255, 0.92); color: #334155; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08); }
.share-toc-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.share-toc-title { font-size: 13px; font-weight: 700; }
.share-toc-toggle { min-height: 30px; padding: 4px 8px; border: 1px solid rgba(100, 116, 139, 0.25); border-radius: 7px; background: rgba(248, 250, 252, 0.9); color: #475569; cursor: pointer; font-size: 11px; }
.share-toc-toggle:focus-visible, .share-toc-link:focus-visible { outline: 2px solid #6366f1; outline-offset: 2px; }
.share-toc-nav { display: grid; gap: 3px; margin-top: 10px; }
.share-toc-link { display: block; padding: 6px 7px; padding-left: calc(7px + (var(--toc-level) - 1) * 12px); border-radius: 7px; color: #64748b; font-size: 12px; line-height: 1.45; text-decoration: none; overflow-wrap: anywhere; }
.share-toc-link:hover, .share-toc-link[aria-current="true"] { background: rgba(99, 102, 241, 0.1); color: #4338ca; }
.share-page-grid.share-toc-collapsed { grid-template-columns: minmax(0, 1fr) 44px; }
.share-toc.is-collapsed { width: 44px; padding: 8px; }
.share-toc.is-collapsed .share-toc-header { flex-direction: column; }
.share-toc.is-collapsed .share-toc-title { writing-mode: vertical-rl; }
.share-toc.is-collapsed .share-toc-toggle { padding: 4px 6px; }
.share-toc.is-collapsed .share-toc-nav { display: none; }
.share-toc-link.is-active { background: rgba(99, 102, 241, 0.1); color: #4338ca; }
.share-card-shell .card h1,
.share-card-shell .card h2,
.share-card-shell .card h3,
.share-card-shell .card h4,
.share-card-shell .card h5,
.share-card-shell .card h6 { scroll-margin-top: 16px; }
@media (max-width: 640px) {
  .share-layout { padding: 16px 12px 32px; }
}
@media (max-width: 800px) {
  .share-page-grid, .share-page-grid.share-toc-collapsed { display: block; }
  .share-toc { position: static; width: auto; max-height: none; margin-bottom: 16px; }
  .share-toc.is-collapsed { width: auto; }
  .share-toc.is-collapsed .share-toc-header { flex-direction: row; }
  .share-toc.is-collapsed .share-toc-title { writing-mode: horizontal-tb; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; } }
`;

// Template styles were authored for the published page and some of them use
// overflow:hidden. Keep the published output unchanged, but make the local
// preview viewport responsive and scrollable when a document is intrinsically
// wider than the available Obsidian pane.
const PREVIEW_LAYOUT_OVERRIDES = `
html,
body {
  width: 100%;
  max-width: none;
  overflow-x: auto;
  overflow-y: auto;
}
::highlight(preview-match) { background: #ffe884; color: #241800; }
::highlight(preview-current) { background: #ff982f; color: #211000; }
html { scroll-behavior: auto !important; }
.share-layout,
.share-export-target,
.share-stage,
.share-card-shell,
.share-card-shell .card,
.share-card-shell .card-content,
.share-card-shell .card-content-inner {
  min-width: 0;
}
.share-layout,
.share-page-grid,
.share-export-target,
.share-stage,
.share-card-shell {
  max-width: none;
}
.share-page-grid {
  width: min(100%, 70rem);
  max-width: 70rem;
}
.share-page-grid.share-page-grid-no-toc { grid-template-columns: minmax(0, 1fr); }
.share-card-shell .card {
  overflow: visible;
}
.share-card-shell .card-content,
.share-card-shell .card-content-inner {
  overflow: visible;
}
.share-card-shell .card-content-inner {
  overflow-wrap: anywhere;
  word-break: break-word;
}
.share-card-shell .card-content-inner img,
.share-card-shell .card-content-inner video,
.share-card-shell .card-content-inner svg,
.share-card-shell .card-content-inner canvas {
  max-width: 100%;
  height: auto;
}
.share-card-shell .card-content-inner pre,
.share-card-shell .card-content-inner .markdown-table-wrapper,
.share-card-shell .card-content-inner .table-wrapper {
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
}
/* Obsidian emits .table-wrapper; the web renderer emits
   .markdown-table-wrapper. Both must keep readable columns and scroll locally. */
.share-card-shell .card-content-inner .markdown-table-wrapper,
.share-card-shell .card-content-inner .table-wrapper {
  width: 100%;
  margin: 1em 0;
  padding-bottom: 4px;
}
.share-card-shell .card-content-inner .markdown-table-wrapper > table,
.share-card-shell .card-content-inner .table-wrapper > table {
  min-width: 100%;
  max-width: none;
  margin: 0;
  table-layout: auto;
}
.share-card-shell .card-content-inner .markdown-table-wrapper :is(th, td),
.share-card-shell .card-content-inner .table-wrapper :is(th, td) {
  min-width: 7.5rem;
  overflow-wrap: normal;
  word-break: normal;
  white-space: normal;
  vertical-align: top;
}
.share-card-shell .card-content-inner .markdown-table-wrapper :is(th, td) code,
.share-card-shell .card-content-inner .table-wrapper :is(th, td) code {
  white-space: normal;
  overflow-wrap: normal;
  word-break: normal;
}
.share-card-shell .card-content-inner pre code {
  overflow-wrap: normal;
  word-break: normal;
}
htmlto-link-preview-copy-success {
  outline: 2px solid #22c55e !important;
  outline-offset: 2px;
}
.share-card-shell .htmlto-link-image-frame {
  position: relative;
  display: block;
  width: max-content;
  max-width: 100%;
  margin: 0.4em 0;
  line-height: 0;
}
.share-card-shell .htmlto-link-image-frame > img {
  display: block;
  max-width: 100%;
  height: auto;
  cursor: zoom-in;
}
.share-card-shell .htmlto-link-image-zoom-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: #111;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  color: #fff;
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  user-select: none;
}
.share-card-shell .htmlto-link-image-zoom-btn svg {
  width: 16px;
  height: 16px;
  display: block;
}
.share-card-shell .htmlto-link-image-zoom-btn:hover {
  background: #000;
}
.share-card-shell .htmlto-link-image-zoom-btn:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}
`;

const BLOCKED_TAGS = new Set([
	"SCRIPT",
	"IFRAME",
	"OBJECT",
	"EMBED",
	"FORM",
	"BASE",
	"META",
	"LINK",
]);

function isSafeUrl(value: string, allowData: boolean): boolean {
	const normalized = value.trim().toLowerCase();
	if (!normalized) return true;
	if (normalized.startsWith("#") || normalized.startsWith("/")) return true;
	if (normalized.startsWith("http://") || normalized.startsWith("https://")) return true;
	if (normalized.startsWith("app://") || normalized.startsWith("file://") || normalized.startsWith("blob:")) return true;
	return allowData && normalized.startsWith("data:image/");
}

function sanitizeRenderedHtml(html: string): string {
	const parsed = new DOMParser().parseFromString(html, "text/html");
	for (const element of Array.from(parsed.body.querySelectorAll("*"))) {
		if (BLOCKED_TAGS.has(element.tagName)) {
			element.remove();
			continue;
		}
		for (const attribute of Array.from(element.attributes)) {
			const name = attribute.name.toLowerCase();
			if (name.startsWith("on") || name === "srcset") {
				element.removeAttribute(attribute.name);
				continue;
			}
			if (name === "href" && !isSafeUrl(attribute.value, false)) {
				element.removeAttribute(attribute.name);
			}
			if (name === "src" && !isSafeUrl(attribute.value, true)) {
				element.removeAttribute(attribute.name);
			}
		}
	}
	return parsed.body.innerHTML;
}

/**
 * Obsidian's MarkdownRenderer does not guarantee a table scroll wrapper.
 * Normalize every rendered table so preview sizing never depends on the
 * current Obsidian DOM shape.
 */
function normalizeTableWrappers(html: string): string {
	const parsed = new DOMParser().parseFromString(
		`<div data-table-root="true">${html}</div>`,
		"text/html",
	);
	const root = parsed.body.firstElementChild as HTMLElement | null;
	if (!root) return html;

	for (const table of Array.from(root.querySelectorAll<HTMLTableElement>("table"))) {
		const existingWrapper = table.parentElement?.closest<HTMLElement>(
			".markdown-table-wrapper, .table-wrapper",
		);
		if (existingWrapper && root.contains(existingWrapper)) {
			existingWrapper.classList.add("markdown-table-wrapper");
			continue;
		}

		const wrapper = root.createDiv({ cls: "markdown-table-wrapper" });
		table.replaceWith(wrapper);
		wrapper.appendChild(table);
	}

	wrapTablesForFullscreen(root);
	return root.innerHTML;
}

function addOrderedListIndices(html: string): string {
	const parsed = new DOMParser().parseFromString(
		`<div data-ordered-list-root="true">${html}</div>`,
		"text/html",
	);
	const root = parsed.body.firstElementChild as HTMLElement | null;
	if (!root) return html;

	for (const orderedList of Array.from(root.querySelectorAll("ol"))) {
		const startAttribute = Number.parseInt(orderedList.getAttribute("start") ?? "1", 10);
		const startIndex = Number.isFinite(startAttribute) ? startAttribute : 1;
		let itemIndex = startIndex;

		for (const child of Array.from(orderedList.children)) {
			if (child.tagName !== "LI") continue;
			child.setAttribute("data-index", String(itemIndex));
			itemIndex += 1;
		}
	}

	return root.innerHTML;
}

interface PreviewContentWithToc {
	contentHtml: string;
	tocHtml: string;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function slugifyHeading(value: string, index: number): string {
	const slug = value
		.trim()
		.toLowerCase()
		.replace(/\s+/g, "-")
		.replace(/[^\w\u3400-\u9fff-]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug || `section-${index + 1}`;
}

function addHeadingAnchorsAndBuildToc(html: string): PreviewContentWithToc {
	const parsed = new DOMParser().parseFromString(
		`<div data-preview-content-root="true">${html}</div>`,
		"text/html",
	);
	const root = parsed.body.firstElementChild as HTMLElement | null;
	if (!root) return { contentHtml: html, tocHtml: "" };

	const usedIds = new Map<string, number>();
	const items: Array<{ id: string; label: string; level: number }> = [];
	for (const [index, heading] of Array.from(
		root.querySelectorAll<HTMLHeadingElement>("h1, h2, h3, h4, h5, h6"),
	).entries()) {
		const label = heading.textContent?.trim();
		if (!label) continue;
		const baseId = slugifyHeading(label, index);
		const count = (usedIds.get(baseId) ?? 0) + 1;
		usedIds.set(baseId, count);
		const id = count === 1 ? baseId : `${baseId}-${count}`;
		heading.id = id;
		items.push({
			id,
			label,
			level: Number(heading.tagName.slice(1)),
		});
	}

	const tocHtml = items
		.map(
			(item) =>
				`<a class="share-toc-link" data-htmlto-link-toc-link href="#${escapeHtml(item.id)}" style="--toc-level:${item.level}">${escapeHtml(item.label)}</a>`,
		)
		.join("");
	return { contentHtml: root.innerHTML, tocHtml };
}

export interface LocalPreviewInput {
	app: App;
	file: TFile;
	markdown: string;
	templateId: string;
	themeClass: string;
}

export async function renderLocalTemplatePreview(
	input: LocalPreviewInput,
): Promise<string> {
	const staging = document.body.createDiv({ cls: "htmlto-link-template-preview-staging" });
	const component = new Component();
	component.load();
	try {
		await MarkdownRenderer.render(
			input.app,
			input.markdown,
			staging,
			input.file.path,
			component,
		);
		const renderedHtml = await renderMermaidInHtml(
			sanitizeRenderedHtml(staging.innerHTML),
		);
		const highlightedHtml = highlightCodeBlocks(renderedHtml);
		const normalizedHtml = normalizeTableWrappers(
			sanitizeRenderedHtml(highlightedHtml),
		);
		const content = addHeadingAnchorsAndBuildToc(
			wrapPreviewImages(addOrderedListIndices(normalizedHtml)),
		);
		const meta = getPreviewTemplateMeta(input.templateId);
		const themeClass = getPreviewThemeClass(input.templateId, input.themeClass);
		const classes = ["card", meta.cardClass, themeClass, ...(meta.extraClasses ?? [])]
			.filter(Boolean)
			.join(" ");
		const css = `${FRAME_STYLES}\n${COMMON_TEMPLATE_STYLES}\n${TEMPLATE_STYLES[input.templateId] ?? TEMPLATE_STYLES.plain}\n${PREVIEW_LAYOUT_OVERRIDES}`;

		const toc = content.tocHtml
			? `<aside class="share-toc" data-htmlto-link-toc aria-label="${escapeHtml(t("previewTocAriaLabel"))}">
<div class="share-toc-header">
<span class="share-toc-title">${escapeHtml(t("previewTocTitle"))}</span>
<button type="button" class="share-toc-toggle" data-htmlto-link-toc-toggle aria-expanded="true" aria-controls="share-preview-toc-nav">${escapeHtml(t("previewTocCollapse"))}</button>
</div>
<nav id="share-preview-toc-nav" class="share-toc-nav" data-htmlto-link-toc-nav aria-label="${escapeHtml(t("previewTocAriaLabel"))}">${content.tocHtml}</nav>
</aside>`
			: "";

		return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: app: file: blob: http: https:; style-src 'unsafe-inline'; font-src data: app: file: blob: http: https:; connect-src 'none'; frame-src 'none';">
<style>${css}</style>
</head>
<body class="share-page">
<main class="share-layout">
<div class="share-page-grid${content.tocHtml ? "" : " share-page-grid-no-toc"}">
<div class="share-export-target">
<div class="share-stage">
<div class="share-card-shell">
<section class="${classes}" style="width:100%;max-width:100%;">
<section class="card-content"><div class="card-content-inner">${content.contentHtml || '<p class="preview-empty">暂无内容</p>'}</div></section>
</section>
</div>
</div>
</div>
${toc}
</div>
</main>
</body>
</html>`;
	} finally {
		component.unload();
		staging.remove();
	}
}
