import { requestUrl, type RequestUrlResponse } from "obsidian";
import type { HtmltoLinkSettings } from "./constants";
import { isManagedPublishBase, shareUrlForRegion } from "./publish-region";
import { t } from "./i18n";
import {
	optionalBoolean,
	optionalString,
	parseJsonObject,
} from "./json";

/** 区分网络错误与业务错误，供自动更新判断是否暂停。 */
export class ApiError extends Error {
	isNetwork: boolean;
	status?: number;
	constructor(message: string, isNetwork = false, status?: number) {
		super(message);
		this.isNetwork = isNetwork;
		this.status = status;
	}
}

export interface CreateShareRequest {
	/** Markdown 正文（服务端字段名是 content） */
	content: string;
	templateId: string;
	title?: string;
	themeClass?: string;
	customCss?: string;
	/** 已有分享的 slug，传入则尝试更新同一 URL */
	slug?: string;
	/** 创建时返回的更新令牌 */
	updateToken?: string;
	baseRevision?: number;
}

export interface CreateShareResponse {
	success?: boolean;
	ok?: boolean;
	slug?: string;
	url?: string;
	updateToken?: string;
	updated?: boolean;
	/** 是否为游客发布（链接仅保留 24 小时） */
	temporary?: boolean;
	/** 链接过期时间（ISO 字符串） */
	expiresAt?: string;
	error?: string;
	code?: string;
	revision?: number;
	currentRevision?: number;
}

export interface CreateShareResult extends CreateShareResponse {
	url: string;
}

function validRevision(value: unknown): number | undefined {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
		? value
		: undefined;
}

function parseCreateShareResponse(text: string): CreateShareResponse {
	const object = parseJsonObject(text);
	return {
		success: optionalBoolean(object, "success"),
		ok: optionalBoolean(object, "ok"),
		slug: optionalString(object, "slug"),
		url: optionalString(object, "url"),
		updateToken: optionalString(object, "updateToken"),
		updated: optionalBoolean(object, "updated"),
		temporary: optionalBoolean(object, "temporary"),
		expiresAt: optionalString(object, "expiresAt"),
		error: optionalString(object, "error"),
		code: optionalString(object, "code"),
		revision: validRevision(object.revision),
		currentRevision: validRevision(object.currentRevision),
	};
}

function buildBody(
	settings: HtmltoLinkSettings,
	payload: CreateShareRequest,
	includeToken = false,
): Record<string, unknown> {
	const body: Record<string, unknown> = {
		content: payload.content,
		templateId: payload.templateId,
		title: payload.title || "Shared note",
		channel: "obsidian",
	};

	if (payload.themeClass || settings.themeClass) {
		body.themeClass = payload.themeClass || settings.themeClass;
	}
	if (payload.customCss) {
		body.customCss = payload.customCss;
	}
	if (includeToken && payload.updateToken) {
		body.updateToken = payload.updateToken;
		body.baseRevision = validRevision(payload.baseRevision);
	}

	return body;
}

async function requestJson(
	url: string,
	method: "POST" | "PUT",
	body: Record<string, unknown>,
	apiToken?: string,
): Promise<{ status: number; data: CreateShareResponse }> {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Accept: "application/json",
	};
	if (apiToken) {
		headers["Authorization"] = `Bearer ${apiToken}`;
	}

	let res: RequestUrlResponse;
	try {
		res = await requestUrl({
			url,
			method,
			headers,
			body: JSON.stringify(body),
			throw: false,
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err);
		throw new ApiError(t("networkFailed") + message, true);
	}

	let data: CreateShareResponse;
	try {
		data = parseCreateShareResponse(res.text);
	} catch {
		throw new ApiError(t("invalidJson") + res.status + ")", false, res.status);
	}

	return { status: res.status, data };
}

function finalizeResponse(
	settings: HtmltoLinkSettings,
	base: string,
	status: number,
	data: CreateShareResponse,
): CreateShareResult {
	const ok = Boolean(data.success || data.ok);
	if (status >= 400 || !ok) {
		throw new ApiError(data.error || t("httpFailed") + status + ")", false, status);
	}

	const rawUrl = data.url ?? (data.slug ? `${base}/${data.slug}` : undefined);
	const url =
		rawUrl && isManagedPublishBase(settings.apiBaseUrl)
			? shareUrlForRegion(rawUrl, settings.publishRegion)
			: rawUrl;
	if (!url) {
		throw new ApiError(t("noUrl"), false);
	}

	return { ...data, url };
}

/**
 * 删除分享页
 * DELETE /api/shares/:slug  body: { updateToken }
 */
export async function deleteSharePage(
	settings: HtmltoLinkSettings,
	slug: string,
	updateToken: string,
): Promise<void> {
	const base = settings.apiBaseUrl.replace(/\/+$/, "");
	const apiToken = settings.apiToken.trim();
	const url = `${base}/api/shares/${encodeURIComponent(slug)}`;

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Accept: "application/json",
	};
	if (apiToken) {
		headers["Authorization"] = `Bearer ${apiToken}`;
	}

	let res: RequestUrlResponse;
	try {
		res = await requestUrl({
			url,
			method: "DELETE",
			headers,
			body: JSON.stringify({ updateToken }),
			throw: false,
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err);
		throw new ApiError(t("networkFailed") + message, true);
	}

	if (res.status >= 400) {
		let errMsg = t("httpFailed") + res.status + ")";
		try {
			const data = parseJsonObject(res.text);
			const serverMessage = optionalString(data, "error");
			if (serverMessage) errMsg = serverMessage;
		} catch {
			// ignore parse error
		}
		throw new ApiError(errMsg, false);
	}
}

/**
 * 只更新已有分享，失败时不新建 URL。
 * 保存时自动更新必须走这条路径，避免过期后悄悄换成新链接。
 */
export async function updateSharePage(
	settings: HtmltoLinkSettings,
	payload: CreateShareRequest,
	confirmOverwrite?: (revision: number) => Promise<boolean>,
): Promise<CreateShareResult> {
	const slug = payload.slug;
	const updateToken = payload.updateToken;
	if (!slug || !updateToken) {
		throw new ApiError(t("incompleteShareRecord"));
	}

	const base = settings.apiBaseUrl.replace(/\/+$/, "");
	const apiToken = settings.apiToken.trim();
	const updateUrl = `${base}/api/shares/${encodeURIComponent(slug)}`;
	const put = (baseRevision?: number) => requestJson(
		updateUrl,
		"PUT",
		buildBody(settings, { ...payload, baseRevision }, true),
		apiToken,
	);

	let { status, data } = await put(payload.baseRevision);
	const current = data.currentRevision;
	if (
		status === 409 && current !== undefined &&
		(data.code === "REVISION_REQUIRED" || data.code === "REVISION_CONFLICT")
	) {
		// 旧版不存版本号。只有首版确定没被他人编辑过，才允许自动补版本重试。
		const initialShare = payload.baseRevision === undefined &&
			data.code === "REVISION_REQUIRED" && current === 1;
		if (initialShare || (confirmOverwrite && current !== payload.baseRevision && await confirmOverwrite(current))) {
			// 只重试一次；确认期间若又有更新，交给服务器再次拦截。
			({ status, data } = await put(current));
		}
	}
	if (status === 409) throw new ApiError(t("shareConflict"), false, status);
	if (status === 404) throw new ApiError(t("shareMissing"), false, status);
	if (data.slug && data.slug !== slug) throw new ApiError(t("unexpectedShare"));

	return finalizeResponse(settings, base, status, {
		...data,
		updateToken: data.updateToken || updateToken,
		slug: data.slug || slug,
		updated: true,
	});
}

/** 仅首次分享允许新建；已有记录时任何更新错误都保留原链接。 */
export async function createSharePage(
	settings: HtmltoLinkSettings,
	payload: CreateShareRequest,
	confirmOverwrite?: (revision: number) => Promise<boolean>,
): Promise<CreateShareResult> {
	if (payload.slug !== undefined || payload.updateToken !== undefined || payload.baseRevision !== undefined) {
		return updateSharePage(settings, payload, confirmOverwrite);
	}
	const base = settings.apiBaseUrl.replace(/\/+$/, "");
	const apiToken = settings.apiToken.trim();
	const createUrl = `${base}/api/shares`;
	const { status, data } = await requestJson(
		createUrl,
		"POST",
		buildBody(settings, payload, false),
		apiToken,
	);

	return finalizeResponse(settings, base, status, data);
}
