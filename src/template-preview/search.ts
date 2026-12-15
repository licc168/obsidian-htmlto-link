import { t } from "../i18n";

// Keep inline formatting and syntax highlighting intact. Never match across paragraphs.
export function findRanges(root: HTMLElement, query: string): Range[] {
	const ranges: Range[] = [];
	if (!query) return ranges;
	const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
	const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let block: Element | null = null;
	let text = "";
	let nodes: Text[] = [];
	function flush() {
		let index = 0;
		let offset = 0;
		function locate(pos: number) {
			while (index + 1 < nodes.length && offset + nodes[index].length <= pos) {
				offset += nodes[index++].length;
			}
			return nodes[index];
		}
		let match;
		while ((match = pattern.exec(text))) {
			const range = root.ownerDocument.createRange();
			const start = locate(match.index);
			range.setStart(start, match.index - offset);
			const end = locate(pattern.lastIndex - 1);
			range.setEnd(end, pattern.lastIndex - offset);
			ranges.push(range);
		}
		nodes = [];
		text = "";
	}
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement;
		if (!el || el.closest("button,script,style,[hidden], [aria-hidden=true]")) continue;
		const parent = el.closest("p,div,li,td,th,pre,h1,h2,h3,h4,h5,h6,blockquote");
		if (parent !== block) {
			flush();
			block = parent;
		}
		nodes.push(node as Text);
		text += node.textContent;
	}
	flush();
	return ranges;
}

export class PreviewSearch {
	private readonly bar: HTMLElement;
	private readonly input: HTMLInputElement;
	private readonly count: HTMLElement;
	private matches: Range[] = [];
	private index = 0;

	constructor(root: HTMLElement, private readonly frame: HTMLIFrameElement, private readonly active: () => boolean) {
		this.bar = root.createDiv({ cls: "htmlto-link-preview-search", attr: { role: "search" } });
		this.bar.hidden = true;
		this.input = this.bar.createEl("input", { attr: { type: "search", placeholder: t("previewFind"), "aria-label": t("previewFind") } });
		this.count = this.bar.createSpan({ attr: { "aria-live": "polite" } });
		this.input.addEventListener("input", () => this.refresh());
		this.input.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.isComposing) return;
			event.preventDefault();
			event.stopPropagation();
			this.move(event.shiftKey ? -1 : 1);
		});
		const button = (text: string, label: string, action: () => void) => {
			this.bar.createEl("button", { text, attr: { type: "button", title: label, "aria-label": label } })
				.addEventListener("click", action);
		};
		button("↑", t("previewPrevious"), () => this.move(-1));
		button("↓", t("previewNext"), () => this.move(1));
		button("×", t("previewCloseFind"), () => this.close(true));
		root.ownerDocument.defaultView?.addEventListener("keydown", this.keydown, true);
	}

	private readonly keydown = (event: KeyboardEvent) => {
		if (event.isComposing || event.altKey || event.shiftKey) return;
		const find = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f";
		if (!find && (this.bar.hidden || event.key !== "Escape")) return;
		if (event.currentTarget !== this.frame.contentDocument && !this.active()) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (find) this.open();
		else this.close(true);
	};

	open(): void {
		this.bar.hidden = false;
		this.input.focus();
		this.input.select();
		this.refresh();
	}

	bindDocument(): void {
		this.frame.contentDocument?.addEventListener("keydown", this.keydown, true);
		this.refresh();
	}

	private refresh(): void {
		const doc = this.frame.contentDocument;
		const root = doc?.querySelector<HTMLElement>(".card-content-inner");
		const query = this.input.value;
		this.matches = root && query && !this.bar.hidden ? findRanges(root, query) : [];
		const registry = doc?.defaultView?.CSS.highlights;
		registry?.delete("preview-match");
		registry?.delete("preview-current");
		this.count.textContent = query ? "0/0" : "";
		if (!this.matches.length) return;
		const highlights = new Highlight();
		for (const range of this.matches) highlights.add(range);
		registry?.set("preview-match", highlights);
		this.index = 0;
		this.move(0);
	}

	private move(delta: number): void {
		const total = this.matches.length;
		const win = this.frame.contentDocument?.defaultView;
		if (!total || !win) return;
		this.index = (this.index + delta + total) % total;
		this.count.textContent = `${this.index + 1}/${total}`;
		const range = this.matches[this.index];
		const current = new Highlight(range);
		current.priority = 1;
		win.CSS.highlights.set("preview-current", current);
		const rect = range.getBoundingClientRect();
		win.scrollBy(0, rect.top + rect.height / 2 - win.innerHeight / 2);
	}

	close(focus = false): void {
		this.bar.hidden = true;
		this.refresh();
		if (focus) this.frame.focus();
	}

	destroy(): void {
		this.bar.ownerDocument.defaultView?.removeEventListener("keydown", this.keydown, true);
		this.frame.contentDocument?.removeEventListener("keydown", this.keydown, true);
	}
}
