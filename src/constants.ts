/** 已上传本地图的缓存记录，文件未变化时可直接复用公开 URL */
export interface UploadedAssetRecord {
	url: string;
	mtime: number;
	size: number;
	uploadedAt: string;
	temporary: boolean;
	expiresAt?: string;
}

/** 单篇笔记对应的分享记录（同一笔记复用同一 URL） */
export interface NoteShareRecord {
	slug: string;
	updateToken: string;
	/** 上一次发布成功的服务端版本号，旧版插件的记录可能没有。 */
	revision?: number;
	url: string;
	updatedAt: string;
	/** 最近一次服务端返回的归属状态；旧配置缺失时保持兼容 */
	temporary?: boolean;
	expiresAt?: string;
	/** 上次成功发布该笔记时用的模板；自动更新沿用，避免被全局默认模板带跑 */
	templateId?: string;
	themeClass?: string;
	/** prepareMarkdown 后的指纹，内容没变就跳过 */
	contentHash?: string;
	/** 自动更新连续失败时暂停，直到用户再次手动分享 */
	autoUpdatePaused?: boolean;
}

/** 插件界面语言：auto 跟随 Obsidian，en/zh 手动指定 */
export type PluginLanguage = "auto" | "en" | "zh";

export interface HtmltoLinkSettings {
	/** 服务端根地址，默认 https://htmlto.link */
	apiBaseUrl: string;
	/** 模板 id，对应网站 imageTextTemplates（接口只认 id，与显示名无关） */
	templateId: string;
	/** 主题 class，可为空（接口只认 value，与显示名无关） */
	themeClass: string;
	/** API Token（留空则走游客接口，链接仅保留 24 小时） */
	apiToken: string;
	/** 插件界面语言 */
	language: PluginLanguage;
	/** 成功后复制链接 */
	copyLinkOnSuccess: boolean;
	/** 成功后打开浏览器 */
	openInBrowser: boolean;
	/** 成功后将分享链接和更新时间写入笔记 frontmatter */
	writeShareToNote: boolean;
	/** 发布时是否弹出模板/主题选择框 */
	showOptionsOnPublish: boolean;
	/** 发布站点：国内 htmlto.cn，国外 htmlto.link */
	publishRegion: "cn" | "intl";
	/** 为 false 时不再弹出站点选择，直接用 publishRegion */
	askPublishRegion: boolean;
	/** 已分享笔记保存后，自动 PUT 更新同一链接（默认关闭） */
	autoUpdateOnSave: boolean;
	/** 笔记右上角模板条是否收起，避免下拉挡住正文 */
	previewToolbarCollapsed: boolean;
	/**
	 * 按 vault 文件路径缓存已上传图片，文件未变化时直接复用公开 URL
	 * key = TFile.path
	 */
	uploadedAssets: Record<string, UploadedAssetRecord>;
	/**
	 * 按笔记路径记录已发布的 slug / updateToken
	 * key = TFile.path
	 */
	noteShares: Record<string, NoteShareRecord>;
}

export const DEFAULT_SETTINGS: HtmltoLinkSettings = {
	apiBaseUrl: "https://htmlto.link",
	apiToken: "",
	templateId: "plain",
	themeClass: "",
	language: "auto",
	copyLinkOnSuccess: true,
	openInBrowser: false,
	writeShareToNote: true,
	showOptionsOnPublish: true,
	publishRegion: "intl",
	askPublishRegion: true,
	autoUpdateOnSave: false,
	previewToolbarCollapsed: false,
	uploadedAssets: {},
	noteShares: {},
};

/**
 * 与网站 imageTextTemplates 对齐。
 * id 会原样传给 API；nameKey 仅用于 UI 多语言显示。
 */
export const TEMPLATE_OPTIONS: Array<{ id: string; nameKey: string }> = [
	{ id: "memo", nameKey: "tplMemo" },
	{ id: "popart", nameKey: "tplPopart" },
	{ id: "traditionalchinese", nameKey: "tplTraditionalChinese" },
	{ id: "coilnotebook", nameKey: "tplCoilNotebook" },
	{ id: "purpleticket", nameKey: "tplPurpleTicket" },
	{ id: "bytedance", nameKey: "tplBytedance" },
	{ id: "warm", nameKey: "tplWarm" },
	{ id: "alibaba", nameKey: "tplAlibaba" },
	{ id: "notebook", nameKey: "tplNotebook" },
	{ id: "darktech", nameKey: "tplDarktech" },
	{ id: "fairytale", nameKey: "tplFairytale" },
	{ id: "boardgamestyle", nameKey: "tplBoardgame" },
	{ id: "vintagenewspaper", nameKey: "tplVintageNewspaper" },
	{ id: "handwrittennote", nameKey: "tplHandwritten" },
	{ id: "vintagemap", nameKey: "tplVintageMap" },
	{ id: "blueprint", nameKey: "tplBlueprint" },
	{ id: "botanical", nameKey: "tplBotanical" },
	{ id: "sketch", nameKey: "tplSketch" },
	{ id: "retro", nameKey: "tplRetro" },
	{ id: "ayulight", nameKey: "tplAyulight" },
	{ id: "bauhaus", nameKey: "tplBauhaus" },
	{ id: "greensimple", nameKey: "tplGreensimple" },
	{ id: "maximalism", nameKey: "tplMaximalism" },
	{ id: "neobrutalism", nameKey: "tplNeobrutalism" },
	{ id: "newsprint", nameKey: "tplNewsprint" },
	{ id: "organic", nameKey: "tplOrganic" },
	{ id: "playfulgeometric", nameKey: "tplPlayfulGeometric" },
	{ id: "professional", nameKey: "tplProfessional" },
	{ id: "plain", nameKey: "tplPlain" },
];

const SELECTABLE_TEMPLATE_IDS = new Set(TEMPLATE_OPTIONS.map((item) => item.id));

/** 选择器里没有的旧模板 id 回到简洁。已发布页面在下次更新前仍保持原样。 */
export function resolveSelectableTemplateId(templateId: string | null | undefined): string {
	const id = (templateId ?? "").trim();
	return SELECTABLE_TEMPLATE_IDS.has(id) ? id : "plain";
}

/**
 * 与网站 templateThemes 对齐。
 * value 会原样传给 API；labelKey 仅用于 UI 多语言显示。
 */
export const TEMPLATE_THEMES: Record<
	string,
	Array<{ value: string; labelKey: string }>
> = {
	memo: [
		{ value: "bright-mode", labelKey: "themeBright" },
		{ value: "dark-mode", labelKey: "themeDark" },
	],
	popart: [
		{ value: "candy-mode", labelKey: "themeCandy" },
		{ value: "mint-mode", labelKey: "themeMint" },
		{ value: "purple-mode", labelKey: "themePurple" },
		{ value: "yellow-mode", labelKey: "themeYellow" },
		{ value: "hot-red-mode", labelKey: "themeHotRed" },
		{ value: "forest-green-mode", labelKey: "themeForestGreen" },
		{ value: "ocean-blue-mode", labelKey: "themeOceanBlue" },
		{ value: "pink-blue-mode", labelKey: "themePinkBlue" },
		{ value: "neon-pink-mode", labelKey: "themeNeonPink" },
		{ value: "retro-orange-mode", labelKey: "themeRetroOrange" },
	],
	coilnotebook: [
		{ value: "blue-mode", labelKey: "themeBlue" },
		{ value: "pink-mode", labelKey: "themePink" },
		{ value: "mint-mode", labelKey: "themeMint" },
		{ value: "yellow-mode", labelKey: "themeWarmYellow" },
	],
};

/** 与网站 defaultThemes 对齐 */
export const DEFAULT_THEMES: Record<string, string> = {
	memo: "bright-mode",
	popart: "candy-mode",
	coilnotebook: "blue-mode",
};

export function getTemplateThemes(
	templateId: string,
): Array<{ value: string; labelKey: string }> {
	return TEMPLATE_THEMES[templateId] ?? [];
}

export function hasMultiThemes(templateId: string): boolean {
	return getTemplateThemes(templateId).length > 0;
}

/** 取模板默认主题；无多主题时返回空字符串 */
export function getDefaultThemeClass(templateId: string): string {
	const themes = getTemplateThemes(templateId);
	if (themes.length === 0) return "";
	const preferred = DEFAULT_THEMES[templateId];
	if (preferred && themes.some((t) => t.value === preferred)) {
		return preferred;
	}
	return themes[0].value;
}

/**
 * 切换模板时校正 themeClass：
 * - 无多主题 → 清空
 * - 有多主题但当前值不在列表 → 用该模板默认
 */
export function resolveThemeClassForTemplate(
	templateId: string,
	currentThemeClass?: string,
): string {
	const themes = getTemplateThemes(templateId);
	if (themes.length === 0) return "";
	const current = (currentThemeClass ?? "").trim();
	if (current && themes.some((t) => t.value === current)) {
		return current;
	}
	return getDefaultThemeClass(templateId);
}


