/**
 * Portable logging utility for development and production
 *
 * Development: Readable, colorized output
 * Production: JSON format for PM2/log aggregation
 *
 * Zero runtime dependencies (only native `fetch`/`AbortSignal`), so this file
 * works equally well as an installed npm dependency or copy-pasted directly
 * into another project.
 *
 * Optional remote shipping: when KMT_LOG_ENDPOINT, KMT_LOG_SOURCE_ID, and
 * KMT_LOG_API_KEY are all set, warn/error calls are additionally POSTed
 * (fire-and-forget) to a kmt_eco-compatible log receiver
 * (`${KMT_LOG_ENDPOINT}/api/logs/${KMT_LOG_SOURCE_ID}`). Unset by default —
 * every existing call site keeps working with console-only output.
 */

type LogLevel = "debug" | "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

interface LogEntry {
	level: LogLevel;
	message: string;
	timestamp: string;
	context?: LogContext;
	error?: {
		message: string;
		stack?: string;
		code?: string;
	};
}

const LOG_LEVELS: Record<LogLevel, number> = {
	debug: 0,
	info: 1,
	warn: 2,
	error: 3,
};

// Set minimum log level based on environment
// In production, skip debug logs unless explicitly enabled
function getMinLogLevel(): LogLevel {
	const envLevel = process.env.LOG_LEVEL;
	if (envLevel && !["debug", "info", "warn", "error"].includes(envLevel)) {
		console.warn(`Invalid LOG_LEVEL="${envLevel}". Valid values: debug, info, warn, error. Falling back to default.`);
		return process.env.NODE_ENV === "production" ? "info" : "debug";
	}
	return (envLevel as LogLevel) || (process.env.NODE_ENV === "production" ? "info" : "debug");
}

const MIN_LEVEL: LogLevel = getMinLogLevel();

const IS_PRODUCTION = process.env.NODE_ENV === "production";

// ANSI colors for development output
const COLORS = {
	debug: "\x1b[36m", // cyan
	info: "\x1b[32m", // green
	warn: "\x1b[33m", // yellow
	error: "\x1b[31m", // red
	reset: "\x1b[0m",
	dim: "\x1b[2m",
};

function shouldLog(level: LogLevel): boolean {
	return LOG_LEVELS[level] >= LOG_LEVELS[MIN_LEVEL];
}

function formatError(error: unknown): LogEntry["error"] | undefined {
	if (!error) return undefined;

	if (error instanceof Error) {
		return {
			message: error.message,
			stack: error.stack,
			code: (error as Error & { code?: string }).code,
		};
	}

	return { message: String(error) };
}

function formatDevOutput(entry: LogEntry): string {
	const color = COLORS[entry.level];
	const levelTag = `${color}[${entry.level.toUpperCase()}]${COLORS.reset}`;
	const time = `${COLORS.dim}${entry.timestamp}${COLORS.reset}`;

	let output = `${time} ${levelTag} ${entry.message}`;

	if (entry.context && Object.keys(entry.context).length > 0) {
		output += `\n  ${COLORS.dim}Context:${COLORS.reset} ${JSON.stringify(entry.context, null, 2).replace(/\n/g, "\n  ")}`;
	}

	if (entry.error) {
		output += `\n  ${COLORS.error}Error:${COLORS.reset} ${entry.error.message}`;
		if (entry.error.stack) {
			output += `\n  ${COLORS.dim}${entry.error.stack}${COLORS.reset}`;
		}
	}

	return output;
}

interface RemoteConfig {
	endpoint: string;
	sourceId: string;
	apiKey: string;
}

function getRemoteConfig(): RemoteConfig | undefined {
	const endpoint = process.env.KMT_LOG_ENDPOINT;
	const sourceId = process.env.KMT_LOG_SOURCE_ID;
	const apiKey = process.env.KMT_LOG_API_KEY;
	if (!endpoint || !sourceId || !apiKey) return undefined;
	return { endpoint: endpoint.replace(/\/$/, ""), sourceId, apiKey };
}

// Fire-and-forget: must never throw, block the caller, or recurse back into
// logging on failure (a failed shipment only ever reaches the local console).
function sendRemote(entry: LogEntry): void {
	const config = getRemoteConfig();
	if (!config) return;

	fetch(`${config.endpoint}/api/logs/${config.sourceId}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${config.apiKey}`,
		},
		body: JSON.stringify(entry),
		signal: AbortSignal.timeout(5000),
	}).catch((error) => {
		console.error(`${COLORS.dim}Failed to ship log entry to ${config.endpoint}: ${error instanceof Error ? error.message : String(error)}${COLORS.reset}`);
	});
}

function log(level: LogLevel, message: string, context?: LogContext, error?: unknown): void {
	if (!shouldLog(level)) return;

	const entry: LogEntry = {
		level,
		message,
		timestamp: new Date().toISOString(),
		context,
		error: formatError(error),
	};

	if (IS_PRODUCTION) {
		// JSON output for production - easy to parse with PM2/log tools
		const output = level === "error" ? console.error : console.log;
		output(JSON.stringify(entry));
	} else {
		// Pretty output for development
		const output = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
		output(formatDevOutput(entry));
	}

	if (level === "warn" || level === "error") {
		sendRemote(entry);
	}
}

// Main logger export
export const logger = {
	debug: (message: string, context?: LogContext) => log("debug", message, context),
	info: (message: string, context?: LogContext) => log("info", message, context),
	warn: (message: string, context?: LogContext, error?: unknown) => log("warn", message, context, error),
	error: (message: string, context?: LogContext, error?: unknown) => log("error", message, context, error),
};

/**
 * Create a logger scoped to a specific module/action
 * Automatically adds the module name to all log context
 *
 * @example
 * const log = createLogger("syncBasket");
 * log.info("Starting sync", { userId: "123" });
 * // Output includes: { module: "syncBasket", userId: "123" }
 */
export function createLogger(module: string) {
	const addModule = (context?: LogContext): LogContext => ({
		module,
		...context,
	});

	return {
		debug: (message: string, context?: LogContext) => log("debug", message, addModule(context)),
		info: (message: string, context?: LogContext) => log("info", message, addModule(context)),
		warn: (message: string, context?: LogContext, error?: unknown) => log("warn", message, addModule(context), error),
		error: (message: string, context?: LogContext, error?: unknown) => log("error", message, addModule(context), error),
	};
}

export type Logger = ReturnType<typeof createLogger>;
