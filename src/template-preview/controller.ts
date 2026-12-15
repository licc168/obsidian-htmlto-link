import { PreviewSearch } from "./search";
import { MarkdownView, Notice, TFile } from "obsidian";
import type HtmltoLinkPlugin from "../main";
import { prepareMarkdown, publishNote } from "../publish";
import { resolveThemeClassForTemplate } from "../constants";
import { t } from "../i18n";
import { renderLocalTemplatePreview } from "./renderer";
import { TemplatePreviewToolbar } from "./toolbar";
import {
	MermaidFullscreenViewer,
	bindMermaidFullscreenButtons,
} from "./mermaid-fullscreen";
import {
	TableFullscreenViewer,
	bindTableFullscreenButtons,
} from "./table-fullscreen";
import {
	ImageFullscreenViewer,
	bindImageFullscreenButtons,
} from "./image-fullscreen";

interface ClipboardWriter {
	writeText(value: string): Promise<void>;
}

interface NavigatorWithClipboardWriter {
	clipboard?: ClipboardWriter;
}

export class TemplatePreviewController {
	private readonly host: HTMLElement;
	private readonly originalContent: HTMLElement;
	private readonly root: HTMLElement;
	private readonly overlay: HTMLElement;
	private readonly iframe: HTMLIFrameElement;
	private readonly search: PreviewSearch;
	private readonly toolbar: TemplatePreviewToolbar;
	private templateId = "";
	private themeClass = "";
	private currentFilePath: string | null;
	private renderToken = 0;
	private debounceTimer: number | null = null;
	private disposed = false;
	private editorSnapshot: { path: string; markdown: string } | null = null;
	private readonly mermaidFullscreen = new MermaidFullscreenViewer(document.body);
	private readonly tableFullscreen = new TableFullscreenViewer(document.body);
	private readonly imageFullscreen = new ImageFullscreenViewer(document.body);

	constructor(
		private readonly plugin: HtmltoLinkPlugin,
		private readonly view: MarkdownView,
	) {
		const viewContent = view.containerEl.querySelector<HTMLElement>(".view-content");
		if (!viewContent) throw new Error("Markdown view content is unavailable");
		this.host = viewContent;
		this.originalContent = viewContent;
		this.currentFilePath = view.file?.path ?? null;
		this.host.addClass("htmlto-link-template-preview-host");

		this.root = this.host.createDiv({ cls: "htmlto-link-template-preview-root" });
		this.toolbar = new TemplatePreviewToolbar(this.root, {
			onTemplateChange: (templateId) => this.selectTemplate(templateId),
			onThemeChange: (themeClass) => this.selectTheme(themeClass),
			onFind: () => this.search.open(),
			onPublish: () => {
				if (this.view.file) void publishNote(this.plugin, this.view.file);
			},
			onOpenSite: () => {
				window.open(this.siteHomeUrl(), "_blank", "noopener,noreferrer");
			},
			onCollapsedChange: (collapsed) => {
				this.plugin.setPreviewToolbarCollapsed(collapsed);
			},
		});
		this.toolbar.setSiteUrl(this.siteHomeUrl());
		this.toolbar.setCollapsed(this.plugin.settings.previewToolbarCollapsed);
		this.overlay = this.root.createDiv({ cls: "htmlto-link-template-preview-overlay" });
		this.iframe = this.overlay.createEl("iframe", {
			cls: "htmlto-link-template-preview-frame",
			attr: {
				title: t("previewFrameTitle"),
				loading: "eager",
				referrerpolicy: "no-referrer",
				sandbox: "allow-same-origin",
			},
		});
		this.search = new PreviewSearch(this.root, this.iframe, () =>
			Boolean(this.templateId) && this.plugin.app.workspace.getActiveViewOfType(MarkdownView) === this.view,
		);
		this.iframe.addEventListener("load", () => {
			if (this.disposed || !this.templateId) return;
			this.search.bindDocument();
			this.bindPreviewCopyButtons();
			this.bindPreviewToc();
			this.bindMermaidFullscreen();
			this.bindTableFullscreen();
			this.bindImageFullscreen();
		});
		this.setPreviewVisible(false);
	}

	destroy(): void {
		this.disposed = true;
		this.renderToken += 1;
		if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
		this.search.destroy();
		this.mermaidFullscreen.destroy();
		this.tableFullscreen.destroy();
		this.imageFullscreen.destroy();
		this.iframe.srcdoc = "";
		this.root.remove();
		this.host.removeClass("htmlto-link-template-preview-host");
	}

	handleEditorChange(info: MarkdownView): void {
		if (this.disposed || info !== this.view || !this.templateId) return;
		// A file-open event can precede the editor's document replacement.
		// Only accept editor content delivered by an actual editor change.
		this.handleViewFileChange();
		if (info.file) {
			this.editorSnapshot = { path: info.file.path, markdown: info.editor.getValue() };
		}
		this.scheduleRender();
	}

	handleViewFileChange(): void {
		if (this.disposed) return;
		const nextFilePath = this.view.file?.path ?? null;
		if (nextFilePath === this.currentFilePath) return;

		this.currentFilePath = nextFilePath;
		this.editorSnapshot = null;
		this.renderToken += 1;
		if (this.debounceTimer !== null) {
			window.clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
		this.iframe.srcdoc = "";
		this.toolbar.setBusy(false);
		if (this.templateId && nextFilePath) void this.renderNow();
	}

	handleFileChange(file: TFile): void {
		if (this.disposed || !this.templateId || this.view.file?.path !== file.path) return;
		this.scheduleRender();
	}

	focusTemplate(): void {
		if (this.toolbar.isCollapsed()) this.plugin.setPreviewToolbarCollapsed(false);
		this.toolbar.focusTemplate();
	}

	setToolbarCollapsed(collapsed: boolean): void {
		this.toolbar.setCollapsed(collapsed);
	}

	private siteHomeUrl(): string {
		const base = this.plugin.settings.apiBaseUrl.trim().replace(/\/+$/, "");
		return /^https?:\/\//i.test(base) ? base : "https://htmlto.link";
	}

	private selectTemplate(templateId: string): void {
		if (this.disposed) return;
		if (!templateId) {
			this.renderToken += 1;
			if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
			this.toolbar.setBusy(false);
			this.templateId = "";
			this.themeClass = "";
			this.setPreviewVisible(false);
			return;
		}
		this.templateId = templateId;
		this.themeClass = resolveThemeClassForTemplate(templateId, this.themeClass);
		this.toolbar.setValue(this.templateId, this.themeClass);
		this.setPreviewVisible(true);
		this.persistSelection();
		void this.renderNow();
	}

	private selectTheme(themeClass: string): void {
		if (this.disposed || !this.templateId) return;
		this.themeClass = resolveThemeClassForTemplate(this.templateId, themeClass);
		this.persistSelection();
		void this.renderNow();
	}

	private persistSelection(): void {
		this.plugin.settings.templateId = this.templateId;
		this.plugin.settings.themeClass = this.themeClass;
		void this.plugin.saveSettings();
	}

	private scheduleRender(): void {
		if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
		this.debounceTimer = window.setTimeout(() => {
			this.debounceTimer = null;
			void this.renderNow();
		}, 180);
	}

	private async renderNow(): Promise<void> {
		if (this.disposed || !this.templateId || !this.view.file) return;
		if (this.currentFilePath !== this.view.file.path) {
			this.handleViewFileChange();
			return;
		}
		const file = this.view.file;
		const filePath = file.path;
		const token = ++this.renderToken;
		this.toolbar.setBusy(true);
		try {
			// Do not look up an active editor here: its file identity can already
			// point at the new note while its buffer still contains the old one.
			const raw = this.editorSnapshot?.path === filePath
				? this.editorSnapshot.markdown
				: await this.plugin.app.vault.read(file);
			if (this.disposed || token !== this.renderToken || this.view.file?.path !== filePath) return;
			const markdown = prepareMarkdown(raw);
			const srcdoc = await renderLocalTemplatePreview({
				app: this.plugin.app,
				file,
				markdown,
				templateId: this.templateId,
				themeClass: this.themeClass,
			});
			if (
				this.disposed ||
				token !== this.renderToken ||
				this.view.file?.path !== filePath
			) return;
			this.mermaidFullscreen.close();
			this.tableFullscreen.close();
			this.imageFullscreen.close();
			this.iframe.srcdoc = srcdoc;
		} catch (error: unknown) {
			if (
				this.disposed ||
				token !== this.renderToken ||
				this.view.file?.path !== filePath
			) return;
			const message = error instanceof Error ? error.message : String(error);
			this.mermaidFullscreen.close();
			this.tableFullscreen.close();
			this.imageFullscreen.close();
			this.iframe.srcdoc = this.buildErrorDocument(message);
		} finally {
			if (!this.disposed && token === this.renderToken) this.toolbar.setBusy(false);
		}
	}

	private buildErrorDocument(message: string): string {
		const escaped = message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
		return `<!doctype html><html lang="zh-CN"><body style="font-family: sans-serif; padding: 24px; color: #b42318; background: #fff7f7;"><strong>${t("previewFailed")}</strong><p>${escaped}</p></body></html>`;
	}

	/**
	 * Obsidian's MarkdownRenderer can add a code-copy button, but its event
	 * listener is not preserved when the rendered HTML is moved into srcdoc.
	 * Re-bind only explicit copy controls in the sandboxed local preview.
	 */
	private bindPreviewCopyButtons(): void {
		const previewDocument = this.iframe.contentDocument;
		if (!previewDocument) return;

		for (const element of Array.from(
			previewDocument.querySelectorAll<HTMLElement>("button, [role='button']"),
		)) {
			if (!this.isCopyButton(element) || element.dataset.htmltoLinkCopyBound) continue;
			element.dataset.htmltoLinkCopyBound = "true";
			element.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				void this.copyPreviewButtonText(element);
			});
		}
	}

	private isCopyButton(element: HTMLElement): boolean {
		const marker = [
			element.className,
			element.getAttribute("aria-label") ?? "",
			element.getAttribute("title") ?? "",
		].join(" ").toLowerCase();
		return (
			marker.includes("copy") ||
			element.hasAttribute("data-copy") ||
			element.hasAttribute("data-copy-text") ||
			element.hasAttribute("data-clipboard-text")
		);
	}

	private async copyPreviewButtonText(element: HTMLElement): Promise<void> {
		const explicitText =
			element.getAttribute("data-copy") ??
			element.getAttribute("data-copy-text") ??
			element.getAttribute("data-clipboard-text");
		const codeText = element.closest("pre")?.querySelector("code")?.textContent;
		const textSource: string =
			typeof explicitText === "string"
				? explicitText
				: typeof codeText === "string"
					? codeText
					: "";
		const text = textSource.replace(/\s+$/, "");
		if (!text) {
			new Notice(t("previewCopyFailed"));
			return;
		}

		const navigatorWithClipboard = navigator as unknown as NavigatorWithClipboardWriter;
		const clipboard = navigatorWithClipboard.clipboard;
		if (!clipboard || typeof clipboard.writeText !== "function") {
			new Notice(t("previewCopyFailed"));
			return;
		}

		try {
			await clipboard.writeText(text);
			this.showCopyFeedback(element);
		} catch {
			new Notice(t("previewCopyFailed"));
		}
	}

	private showCopyFeedback(element: HTMLElement): void {
		const originalLabel = element.dataset.htmltoLinkCopyLabel ??
			element.getAttribute("aria-label") ??
			element.getAttribute("title") ??
			"";
		element.dataset.htmltoLinkCopyLabel = originalLabel;
		element.classList.add("htmlto-link-preview-copy-success");
		element.setAttribute("aria-label", t("previewCopied"));
		element.setAttribute("title", t("previewCopied"));
		new Notice(t("previewCopied"));

		window.setTimeout(() => {
			if (!element.isConnected) return;
			element.classList.remove("htmlto-link-preview-copy-success");
			if (originalLabel) {
				element.setAttribute("aria-label", originalLabel);
				element.setAttribute("title", originalLabel);
			} else {
				element.removeAttribute("aria-label");
				element.removeAttribute("title");
			}
		}, 1600);
	}

	private bindPreviewToc(): void {
		const previewDocument = this.iframe.contentDocument;
		if (!previewDocument) return;

		const toc = previewDocument.querySelector<HTMLElement>("[data-htmlto-link-toc]");
		const toggle = previewDocument.querySelector<HTMLButtonElement>(
			"[data-htmlto-link-toc-toggle]",
		);
		const nav = previewDocument.querySelector<HTMLElement>("[data-htmlto-link-toc-nav]");
		if (!toc || !toggle || !nav) return;

		toggle.addEventListener("click", () => {
			const collapsed = toc.classList.toggle("is-collapsed");
			toc.closest<HTMLElement>(".share-page-grid")?.classList.toggle(
				"share-toc-collapsed",
				collapsed,
			);
			toggle.setAttribute("aria-expanded", String(!collapsed));
			toggle.setText(collapsed ? t("previewTocExpand") : t("previewTocCollapse"));
			nav.hidden = collapsed;
		});

		for (const link of Array.from(
			nav.querySelectorAll<HTMLAnchorElement>("[data-htmlto-link-toc-link]"),
		)) {
			link.addEventListener("click", (event) => {
				event.preventDefault();
				for (const item of Array.from(nav.children)) {
					if (item.getAttribute("aria-current") === "true") {
						item.removeAttribute("aria-current");
					}
				}
				link.setAttribute("aria-current", "true");

				const targetId = link.getAttribute("href")?.slice(1);
				const target = targetId ? previewDocument.getElementById(targetId) : null;
				if (target) {
					target.scrollIntoView({
						behavior: "auto",
						block: "start",
						inline: "nearest",
					});
				}
			});
		}
	}

	private setPreviewVisible(visible: boolean): void {
		this.overlay.toggleClass("htmlto-link-template-preview-visible", visible);
		this.root.toggleClass("htmlto-link-template-preview-active", visible);
		this.originalContent.toggleClass("htmlto-link-template-preview-content-hidden", visible);
		if (!visible) {
			this.search.close();
			this.iframe.srcdoc = "";
			this.toolbar.setValue("", "");
			this.mermaidFullscreen.close();
			this.tableFullscreen.close();
			this.imageFullscreen.close();
		}
	}

	private bindMermaidFullscreen(): void {
		const previewDocument = this.iframe.contentDocument;
		if (!previewDocument) return;
		bindMermaidFullscreenButtons(previewDocument, (svg, opener) => {
			this.tableFullscreen.close();
			this.imageFullscreen.close();
			this.mermaidFullscreen.open(svg, opener);
		});
	}

	private bindTableFullscreen(): void {
		const previewDocument = this.iframe.contentDocument;
		if (!previewDocument) return;
		bindTableFullscreenButtons(previewDocument, (table, opener) => {
			this.mermaidFullscreen.close();
			this.imageFullscreen.close();
			this.tableFullscreen.open(table, opener);
		});
	}

	private bindImageFullscreen(): void {
		const previewDocument = this.iframe.contentDocument;
		if (!previewDocument) return;
		bindImageFullscreenButtons(previewDocument, (image, opener) => {
			this.mermaidFullscreen.close();
			this.tableFullscreen.close();
			this.imageFullscreen.open(image, opener);
		});
	}
}

export function canMountTemplatePreview(view: MarkdownView): boolean {
	return Boolean(view.file && view.containerEl.querySelector(".view-content"));
}
