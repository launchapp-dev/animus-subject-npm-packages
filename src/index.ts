import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-npm-packages";
const VERSION = "0.1.0";
const SUBJECT_KIND = "npm.package";
const DEFAULT_API_URL = "https://registry.npmjs.org";
const DEFAULT_SEARCH = "keywords:typescript";

interface Config {
  apiUrl: string;
  search: string;
  quality?: string;
  popularity?: string;
  maintenance?: string;
  localQuery?: string;
  limit: number;
}

interface NpmPerson {
  name?: string;
  email?: string;
  username?: string;
  url?: string;
}

interface NpmLinks {
  npm?: string;
  homepage?: string;
  repository?: string;
  bugs?: string;
}

interface NpmPackageSearchDocument {
  name?: string;
  scope?: string;
  version?: string;
  description?: string;
  keywords?: string[];
  date?: string;
  links?: NpmLinks;
  author?: NpmPerson;
  publisher?: NpmPerson;
  maintainers?: NpmPerson[];
}

interface NpmSearchScore {
  final?: number;
  detail?: {
    quality?: number;
    popularity?: number;
    maintenance?: number;
  };
}

interface NpmSearchObject {
  package?: NpmPackageSearchDocument;
  score?: NpmSearchScore;
  searchScore?: number;
  flags?: Record<string, unknown>;
}

interface NpmSearchResponse {
  objects?: NpmSearchObject[];
  total?: number;
  time?: string;
}

interface NpmVersionDocument {
  name?: string;
  version?: string;
  description?: string;
  license?: string;
  keywords?: string[];
  homepage?: string;
  repository?: string | { type?: string; url?: string; directory?: string };
  bugs?: string | { url?: string; email?: string };
  author?: NpmPerson | string;
  maintainers?: Array<NpmPerson | string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  dist?: { tarball?: string; shasum?: string; integrity?: string; unpackedSize?: number; fileCount?: number };
}

interface NpmPackument {
  name?: string;
  description?: string;
  keywords?: string[];
  "dist-tags"?: Record<string, string>;
  versions?: Record<string, NpmVersionDocument>;
  time?: Record<string, string>;
  license?: string;
  homepage?: string;
  repository?: string | { type?: string; url?: string; directory?: string };
  bugs?: string | { url?: string; email?: string };
  author?: NpmPerson | string;
  maintainers?: Array<NpmPerson | string>;
}

interface NpmPackageRecord {
  name: string;
  version?: string;
  description?: string;
  keywords?: string[];
  date?: string;
  links?: NpmLinks;
  author?: NpmPerson | string;
  publisher?: NpmPerson;
  maintainers?: Array<NpmPerson | string>;
  score?: NpmSearchScore;
  searchScore?: number;
  flags?: Record<string, unknown>;
  license?: string;
  distTags?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  dist?: NpmVersionDocument["dist"];
  raw: NpmSearchObject | NpmPackument;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("NPM_REGISTRY_API_URL"), DEFAULT_API_URL),
    search: optionalEnv("NPM_SEARCH") ?? DEFAULT_SEARCH,
    quality: optionalEnv("NPM_QUALITY_WEIGHT"),
    popularity: optionalEnv("NPM_POPULARITY_WEIGHT"),
    maintenance: optionalEnv("NPM_MAINTENANCE_WEIGHT"),
    localQuery: optionalEnv("NPM_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("NPM_LIMIT"), 20, 250),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function packageSubjectId(name: string): string {
  return `${SUBJECT_KIND}:${encodePart(name)}`;
}

function parsePackageSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  if (!raw) throw new Error(`expected id '${SUBJECT_KIND}:<package-name>', got '${id}'`);
  return decodePart(raw);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9@.-]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function personName(person: NpmPerson | string | undefined): string | undefined {
  if (!person) return undefined;
  return typeof person === "string" ? person : person.username ?? person.name ?? person.email;
}

function repositoryUrl(repository: NpmVersionDocument["repository"]): string | undefined {
  if (!repository) return undefined;
  return typeof repository === "string" ? repository : repository.url;
}

function bugsUrl(bugs: NpmVersionDocument["bugs"]): string | undefined {
  if (!bugs) return undefined;
  return typeof bugs === "string" ? bugs : bugs.url;
}

function linksFromVersion(version: NpmVersionDocument, name: string): NpmLinks {
  return {
    npm: `https://www.npmjs.com/package/${encodeURIComponent(name)}`,
    homepage: version.homepage,
    repository: repositoryUrl(version.repository),
    bugs: bugsUrl(version.bugs),
  };
}

function recordFromSearchObject(object: NpmSearchObject): NpmPackageRecord | undefined {
  const pkg = object.package;
  if (!pkg?.name) return undefined;
  return {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    keywords: pkg.keywords,
    date: pkg.date,
    links: pkg.links,
    author: pkg.author,
    publisher: pkg.publisher,
    maintainers: pkg.maintainers,
    score: object.score,
    searchScore: object.searchScore,
    flags: object.flags,
    raw: object,
  };
}

function recordFromPackument(packument: NpmPackument): NpmPackageRecord {
  const name = packument.name;
  if (!name) throw new Error("npm packument missing package name");
  const latestVersion = packument["dist-tags"]?.latest;
  const latest = latestVersion ? packument.versions?.[latestVersion] : undefined;
  return {
    name,
    version: latestVersion,
    description: latest?.description ?? packument.description,
    keywords: latest?.keywords ?? packument.keywords,
    date: latestVersion ? packument.time?.[latestVersion] : undefined,
    links: latest ? linksFromVersion(latest, name) : { npm: `https://www.npmjs.com/package/${encodeURIComponent(name)}` },
    author: latest?.author ?? packument.author,
    maintainers: latest?.maintainers ?? packument.maintainers,
    license: latest?.license ?? packument.license,
    distTags: packument["dist-tags"],
    dependencies: latest?.dependencies,
    devDependencies: latest?.devDependencies,
    peerDependencies: latest?.peerDependencies,
    dist: latest?.dist,
    raw: packument,
  };
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function nativeStatus(record: NpmPackageRecord): string {
  if (record.flags?.insecure) return "insecure";
  if (record.flags?.unstable) return "unstable";
  if (record.flags?.deprecated) return "deprecated";
  if (record.version) return "published";
  return "package";
}

function statusFromRecord(record: NpmPackageRecord): SubjectStatus {
  return nativeStatus(record) === "deprecated" ? "cancelled" : "done";
}

function priorityFromRecord(record: NpmPackageRecord): number {
  if (record.flags?.insecure) return 1;
  if (record.flags?.deprecated) return 2;
  const final = record.score?.final ?? record.searchScore ?? 0;
  if (final >= 80) return 1;
  if (final >= 40) return 2;
  return 3;
}

function labelsFromRecord(config: Config, record: NpmPackageRecord): string[] {
  const labels = new Set<string>(["npm", "package", nativeStatus(record), `search:${normalizeLabelValue(config.search)}`]);
  if (record.version) labels.add(`version:${normalizeLabelValue(record.version)}`);
  if (record.license) labels.add(`license:${normalizeLabelValue(record.license)}`);
  for (const keyword of record.keywords ?? []) labels.add(`keyword:${normalizeLabelValue(keyword)}`);
  const publisher = personName(record.publisher);
  if (publisher) labels.add(`publisher:${normalizeLabelValue(publisher)}`);
  const author = personName(record.author);
  if (author) labels.add(`author:${normalizeLabelValue(author)}`);
  return [...labels];
}

function descriptionFromRecord(record: NpmPackageRecord): string {
  return [
    record.description,
    record.version ? `latest:${record.version}` : undefined,
    record.score?.final !== undefined ? `score:${record.score.final}` : undefined,
    record.score?.detail?.quality !== undefined ? `quality:${record.score.detail.quality}` : undefined,
    record.score?.detail?.popularity !== undefined ? `popularity:${record.score.detail.popularity}` : undefined,
    record.score?.detail?.maintenance !== undefined ? `maintenance:${record.score.detail.maintenance}` : undefined,
  ].filter(Boolean).join(" | ");
}

function subjectFromRecord(config: Config, record: NpmPackageRecord, fetchedAt = new Date().toISOString()): Subject {
  const createdAt = toIso(record.date) ?? fetchedAt;
  return {
    id: packageSubjectId(record.name),
    kind: SUBJECT_KIND,
    title: record.name,
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: createdAt,
    updated_at: createdAt,
    labels: labelsFromRecord(config, record),
    assignee: personName(record.publisher) ?? personName(record.author),
    url: record.links?.npm ?? `https://www.npmjs.com/package/${encodeURIComponent(record.name)}`,
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      name: record.name,
      version: record.version,
      description: record.description,
      keywords: record.keywords,
      date: record.date,
      links: record.links,
      author: record.author,
      publisher: record.publisher,
      maintainers: record.maintainers,
      score: record.score,
      search_score: record.searchScore,
      flags: record.flags,
      license: record.license,
      dist_tags: record.distTags,
      dependencies: record.dependencies,
      dev_dependencies: record.devDependencies,
      peer_dependencies: record.peerDependencies,
      dist: record.dist,
      raw: record.raw,
    },
  };
}

function matchesConfiguredFilters(config: Config, record: NpmPackageRecord): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    config.search,
    record.name,
    record.version,
    record.description,
    record.license,
    personName(record.publisher),
    personName(record.author),
    ...(record.keywords ?? []),
    ...Object.keys(record.dependencies ?? {}),
    ...Object.keys(record.peerDependencies ?? {}),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: NpmPackageRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class NpmPackagesClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`npm registry API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(limit = this.config.limit): Promise<NpmPackageRecord[]> {
    const payload = await this.requestJson<NpmSearchResponse>("/-/v1/search", {
      text: this.config.search,
      size: Math.min(Math.max(Math.trunc(limit), 1), this.config.limit),
      quality: this.config.quality,
      popularity: this.config.popularity,
      maintenance: this.config.maintenance,
    });
    return (payload.objects ?? []).map(recordFromSearchObject).filter((record): record is NpmPackageRecord => Boolean(record));
  }

  async get(name: string): Promise<NpmPackageRecord> {
    return recordFromPackument(await this.requestJson<NpmPackument>(`/${encodeURIComponent(name)}`));
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: NpmPackagesClient; config: Config } | null = null;
  const runtime = (): { client: NpmPackagesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new NpmPackagesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const limit = params.limit && Number.isFinite(params.limit) && params.limit > 0 ? Math.min(Math.trunc(params.limit), config.limit) : config.limit;
      const records = await client.list(limit);
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromRecord(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parsePackageSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["package", "published", "deprecated", "insecure", "unstable"],
        status_dispatch_hints: [
          { native_status: "published", status: "done" },
          { native_status: "deprecated", status: "cancelled" },
          { native_status: "insecure", status: "done" },
        ],
        custom_fields: ["name", "version", "description", "keywords", "date", "links", "author", "publisher", "maintainers", "score", "search_score", "flags", "license", "dist_tags", "dependencies", "dev_dependencies", "peer_dependencies", "dist", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list(1);
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  NpmPackagesClient,
  bugsUrl,
  descriptionFromRecord,
  labelsFromRecord,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  packageSubjectId,
  parsePackageSubjectId,
  personName,
  priorityFromRecord,
  recordFromPackument,
  recordFromSearchObject,
  repositoryUrl,
  statusFromRecord,
  subjectFromRecord,
  toIso,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "npm package search subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "NPM_SEARCH", description: `Optional npm registry search query. Defaults to '${DEFAULT_SEARCH}'.`, required: false },
    { name: "NPM_QUALITY_WEIGHT", description: "Optional npm search quality weight.", required: false },
    { name: "NPM_POPULARITY_WEIGHT", description: "Optional npm search popularity weight.", required: false },
    { name: "NPM_MAINTENANCE_WEIGHT", description: "Optional npm search maintenance weight.", required: false },
    { name: "NPM_REGISTRY_API_URL", description: `Optional npm registry API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "NPM_LOCAL_QUERY", description: "Optional local text query applied to returned packages.", required: false },
    { name: "NPM_LIMIT", description: "Optional maximum package count from 1 to 250. Defaults to 20.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
