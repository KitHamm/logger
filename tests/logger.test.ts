import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The logger reads LOG_LEVEL / NODE_ENV once at import time, so each test sets
// its environment first and then imports a fresh copy of the module.
async function load(env: Record<string, string | undefined> = {}) {
	vi.resetModules();
	for (const key of ["LOG_LEVEL", "NODE_ENV", "KMT_LOG_ENDPOINT", "KMT_LOG_SOURCE_ID", "KMT_LOG_API_KEY"]) {
		vi.stubEnv(key, env[key] as string);
		if (env[key] === undefined) delete process.env[key];
	}
	return import("../index");
}

const remoteEnv = {
	KMT_LOG_ENDPOINT: "https://logs.example.com/",
	KMT_LOG_SOURCE_ID: "source-1",
	KMT_LOG_API_KEY: "key-1",
};

let logSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
	warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
	errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
	fetchMock = vi.fn().mockResolvedValue({ ok: true });
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("log levels", () => {
	it("defaults to debug outside production", async () => {
		const { logger } = await load();
		logger.debug("d");
		expect(logSpy).toHaveBeenCalledTimes(1);
	});

	it("defaults to info in production, dropping debug", async () => {
		const { logger } = await load({ NODE_ENV: "production" });
		logger.debug("d");
		logger.info("i");
		expect(logSpy).toHaveBeenCalledTimes(1);
		expect(JSON.parse(logSpy.mock.calls[0][0]).level).toBe("info");
	});

	it("honours LOG_LEVEL", async () => {
		const { logger } = await load({ LOG_LEVEL: "warn" });
		logger.debug("d");
		logger.info("i");
		logger.warn("w");
		logger.error("e");
		expect(logSpy).not.toHaveBeenCalled();
		expect(warnSpy).toHaveBeenCalledTimes(1);
		expect(errorSpy).toHaveBeenCalledTimes(1);
	});

	it("warns about an invalid LOG_LEVEL and falls back to the default", async () => {
		const { logger } = await load({ LOG_LEVEL: "loud" });
		expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid LOG_LEVEL="loud"'));
		logger.debug("d");
		expect(logSpy).toHaveBeenCalledTimes(1);
	});
});

describe("production JSON output", () => {
	it("emits a single parseable JSON line with the full entry shape", async () => {
		const { logger } = await load({ NODE_ENV: "production" });
		logger.info("hello", { userId: "123" });

		const entry = JSON.parse(logSpy.mock.calls[0][0]);
		expect(entry).toMatchObject({ level: "info", message: "hello", context: { userId: "123" } });
		expect(new Date(entry.timestamp).toISOString()).toBe(entry.timestamp);
	});

	it("serialises Error objects with message, stack and code", async () => {
		const { logger } = await load({ NODE_ENV: "production" });
		const boom = Object.assign(new Error("boom"), { code: "E_BOOM" });
		logger.error("failed", {}, boom);

		const entry = JSON.parse(errorSpy.mock.calls[0][0]);
		expect(entry.error).toMatchObject({ message: "boom", code: "E_BOOM" });
		expect(entry.error.stack).toContain("boom");
	});

	it("stringifies non-Error values passed as the error", async () => {
		const { logger } = await load({ NODE_ENV: "production" });
		logger.error("failed", {}, "just a string");
		expect(JSON.parse(errorSpy.mock.calls[0][0]).error).toEqual({ message: "just a string" });
	});

	it("routes error to console.error and the rest to console.log", async () => {
		const { logger } = await load({ NODE_ENV: "production" });
		logger.warn("w");
		logger.error("e");
		expect(logSpy).toHaveBeenCalledTimes(1);
		expect(errorSpy).toHaveBeenCalledTimes(1);
	});
});

describe("development output", () => {
	it("prints a readable line rather than JSON", async () => {
		const { logger } = await load({ NODE_ENV: "development" });
		logger.info("hello", { a: 1 });

		const out: string = logSpy.mock.calls[0][0];
		expect(out).toContain("[INFO]");
		expect(out).toContain("hello");
		expect(out).toContain('"a": 1');
		expect(() => JSON.parse(out)).toThrow();
	});

	it("prints the error message without an 'undefined' colour code", async () => {
		const { logger } = await load({ NODE_ENV: "development" });
		logger.error("failed", {}, new Error("boom"));

		const out: string = errorSpy.mock.calls[0][0];
		expect(out).toContain("boom");
		expect(out).not.toContain("undefined");
	});
});

describe("createLogger", () => {
	it("adds the module name to the context, letting callers override it", async () => {
		const { createLogger } = await load({ NODE_ENV: "production" });
		const log = createLogger("syncBasket");

		log.info("start", { userId: "1" });
		log.info("override", { module: "other" });

		expect(JSON.parse(logSpy.mock.calls[0][0]).context).toEqual({ module: "syncBasket", userId: "1" });
		expect(JSON.parse(logSpy.mock.calls[1][0]).context.module).toBe("other");
	});
});

describe("remote shipping", () => {
	it("does nothing unless all three env vars are set", async () => {
		const { logger } = await load({ KMT_LOG_ENDPOINT: "https://logs.example.com", KMT_LOG_SOURCE_ID: "s" });
		logger.error("e");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("POSTs warn and error entries with bearer auth, trimming the trailing slash", async () => {
		const { logger } = await load(remoteEnv);
		logger.warn("careful", { a: 1 });

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("https://logs.example.com/api/logs/source-1");
		expect(init.method).toBe("POST");
		expect(init.headers.Authorization).toBe("Bearer key-1");
		expect(JSON.parse(init.body)).toMatchObject({ level: "warn", message: "careful", context: { a: 1 } });
	});

	it("never ships debug or info", async () => {
		const { logger } = await load(remoteEnv);
		logger.debug("d");
		logger.info("i");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("does not throw when the request rejects, and reports locally instead", async () => {
		fetchMock.mockRejectedValue(new Error("network down"));
		const { logger } = await load(remoteEnv);

		expect(() => logger.error("e")).not.toThrow();
		await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("network down")));
	});

	it("does not throw when the request times out", async () => {
		fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
		const { logger } = await load(remoteEnv);
		expect(() => logger.warn("w")).not.toThrow();
		await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("Failed to ship")));
	});
});
