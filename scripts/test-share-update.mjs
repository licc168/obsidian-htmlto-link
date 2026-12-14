import assert from "node:assert/strict";
import { build } from "esbuild";

// Exercise the real publishing paths with an in-memory vault and no network.
const { outputFiles } = await build({
	stdin: {
		contents: `
			export { createSharePage, updateSharePage } from "./src/api";
			export { publishNote } from "./src/publish";
			export { AutoUpdateController } from "./src/auto-update";
			export { handleVaultRename } from "./src/share-index";
			export { DEFAULT_SETTINGS } from "./src/constants";
		`,
		resolveDir: process.cwd(),
	},
	external: ["obsidian"],
	format: "cjs",
	bundle: true,
	write: false,
});
const calls = [];
const replies = [];
class TFile {}
const obsidian = {
	TFile,
	Modal: class { open() {} },
	Notice: class { hide() {} },
	MarkdownView: class {},
	requestUrl: async ({ url, method, body }) => {
		calls.push({ url, method, ...JSON.parse(body) });
		const [status, data] = replies.shift();
		return { status, text: typeof data === "string" ? data : JSON.stringify(data) };
	},
};
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(
	module, module.exports, (id) => {
		assert.equal(id, "obsidian");
		return obsidian;
	},
);
const {
	createSharePage, updateSharePage, publishNote, AutoUpdateController,
	handleVaultRename, DEFAULT_SETTINGS,
} = module.exports;
const settings = {
	...DEFAULT_SETTINGS, apiBaseUrl: "https://htmlto.cn", apiToken: "test",
	publishRegion: "cn", askPublishRegion: false,
	copyLinkOnSuccess: false, showOptionsOnPublish: false, autoUpdateOnSave: true,
};
const file = Object.assign(new TFile(), { path: "a.md", basename: "a", extension: "md" });
let markdown = "first";
const properties = {};
const plugin = {
	settings,
	saveSettings: async () => {},
	app: {
		workspace: { getActiveViewOfType: () => null, getLeavesOfType: () => [] },
		vault: { read: async () => markdown, getAbstractFileByPath: () => file },
		fileManager: { processFrontMatter: async (_, edit) => edit(properties) },
	},
};
const controller = new AutoUpdateController(plugin);
plugin.autoUpdate = controller;
const original = {
	success: true, slug: "abc12345", updateToken: "local-token",
	url: "https://htmlto.cn/abc12345", revision: 1,
};
const updateUrl = settings.apiBaseUrl + "/api/shares/" + original.slug;
const record = () => settings.noteShares[file.path];
const ok = (revision) => [200, { success: true, revision }];
const required = (currentRevision) => [409, { code: "REVISION_REQUIRED", currentRevision }];
const conflict = (currentRevision) => [409, { code: "REVISION_CONFLICT", currentRevision }];

replies.push([200, { ...original, url: "https://htmlto.link/abc12345" }], ok(2));
await publishNote(plugin, file);
assert.equal(record().revision, 1);
assert.equal(record().url, original.url);
file.path = "moved/a.md";
await handleVaultRename(plugin, file, "a.md");
markdown = "second";
await publishNote(plugin, file);
assert.equal(record().revision, 2);
assert.equal(properties.share_link, original.url);
assert.deepEqual(calls.map((r) => [r.method, r.baseRevision]), [["POST", undefined], ["PUT", 1]]);

// Reproduce an old plugin record without a revision and an unedited online page.
delete record().revision;
replies.push(required(1), ok(2));
await publishNote(plugin, file);
assert.equal(record().revision, 2);
assert.equal(record().url, original.url);
assert.deepEqual(calls.slice(-2).map((r) => r.baseRevision), [undefined, 1]);

let flush;
globalThis.window = { setTimeout(fn) { flush = fn; return 1; }, clearTimeout() {} };
async function save(text, reply) {
	markdown = text;
	replies.push(reply);
	flush = undefined;
	controller.onFileModify(file);
	assert.ok(flush);
	flush();
	await controller.mutex.run(file.path, async () => {});
}
await save("third", ok(3));
assert.equal(calls.at(-1).baseRevision, 2);
assert.equal(record().revision, 3);
await save("fourth", conflict(4));
assert.equal(record().revision, 3);
assert.equal(record().autoUpdatePaused, true);
assert.equal(record().url, original.url);
assert.equal(calls.length, 6);

const payload = { slug: original.slug, updateToken: original.updateToken, content: "local", templateId: "plain" };
const known = { ...payload, baseRevision: 3 };
for (const reply of [required(5), conflict(4), [403, {}], [404, {}], [405, {}], [429, {}], [500, {}], [502, "html"]]) {
	const before = calls.length;
	replies.push(reply);
	await assert.rejects(createSharePage(settings, payload), (e) => e.status === reply[0]);
	assert.equal(calls.length, before + 1);
}
replies.push(conflict(4));
await assert.rejects(createSharePage(settings, known, async () => false), { status: 409 });
replies.push(conflict(4), ok(5));
const result = await createSharePage(settings, known, async (revision) => revision === 4);
assert.equal(result.revision, 5);
assert.equal(result.url, original.url);
assert.equal(result.updateToken, original.updateToken);
assert.deepEqual(calls.slice(-2).map((r) => r.baseRevision), [3, 4]);
replies.push(conflict(4), conflict(5));
await assert.rejects(createSharePage(settings, known, async () => true), { status: 409 });
replies.push(required(1), conflict(2));
await assert.rejects(updateSharePage(settings, payload), { status: 409 });
await assert.rejects(createSharePage(settings, { ...payload, updateToken: undefined }));
assert.equal(replies.length, 0);
for (const call of calls.slice(1)) {
	assert.equal(call.method, "PUT");
	assert.equal(call.url, updateUrl);
	assert.equal(call.updateToken, original.updateToken);
}
console.log("PASS: first share, rename, republish, legacy migration, auto-save, conflict and failure handling");
