import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://registry.npmjs.org",
  search: "keywords:typescript",
  limit: 20,
};

const searchObject = {
  package: {
    name: "type-fest",
    version: "5.6.0",
    description: "A collection of essential TypeScript types",
    keywords: ["typescript", "types"],
    date: "2026-04-17T08:32:51.697Z",
    links: {
      npm: "https://www.npmjs.com/package/type-fest",
      homepage: "https://github.com/sindresorhus/type-fest#readme",
      repository: "git+https://github.com/sindresorhus/type-fest.git",
      bugs: "https://github.com/sindresorhus/type-fest/issues",
    },
    publisher: { username: "sindresorhus" },
    author: { name: "Sindre Sorhus" },
    maintainers: [{ username: "sindresorhus" }],
  },
  score: {
    final: 92.5,
    detail: {
      quality: 0.98,
      popularity: 0.9,
      maintenance: 0.95,
    },
  },
  searchScore: 100000,
};

const record = recordFromSearchObject(searchObject)!;

describe("npm package helpers", () => {
  it("builds ids", () => {
    expect(packageSubjectId("type-fest")).toBe("npm.package:type-fest");
    expect(packageSubjectId("@scope/pkg")).toBe("npm.package:%40scope%2Fpkg");
    expect(parsePackageSubjectId("npm.package:type-fest")).toBe("type-fest");
    expect(parsePackageSubjectId("npm.package:%40scope%2Fpkg")).toBe("@scope/pkg");
    expect(() => parsePackageSubjectId("npm.package:")).toThrow(/expected id/);
  });

  it("maps search records to subjects", () => {
    const subject = subjectFromRecord(config, record, "2026-05-31T04:45:00Z");
    expect(subject.id).toBe("npm.package:type-fest");
    expect(subject.kind).toBe("npm.package");
    expect(subject.title).toBe("type-fest");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("published");
    expect(subject.assignee).toBe("sindresorhus");
    expect(subject.url).toBe("https://www.npmjs.com/package/type-fest");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.name).toBe("type-fest");
    expect(subject.custom?.version).toBe("5.6.0");
  });

  it("maps fields and labels", () => {
    expect(personName({ username: "sindresorhus", name: "Sindre Sorhus" })).toBe("sindresorhus");
    expect(nativeStatus(record)).toBe("published");
    expect(statusFromRecord(record)).toBe("done");
    expect(descriptionFromRecord(record)).toContain("latest:5.6.0");
    expect(labelsFromRecord(config, record)).toEqual([
      "npm",
      "package",
      "published",
      "search:keywords-typescript",
      "version:5.6.0",
      "keyword:typescript",
      "keyword:types",
      "publisher:sindresorhus",
      "author:sindre-sorhus",
    ]);
  });

  it("maps priority and status flags", () => {
    expect(priorityFromRecord(record)).toBe(1);
    expect(priorityFromRecord({ ...record, score: { final: 50 } })).toBe(2);
    expect(priorityFromRecord({ ...record, score: { final: 5 } })).toBe(3);
    expect(priorityFromRecord({ ...record, flags: { insecure: true } })).toBe(1);
    expect(statusFromRecord({ ...record, flags: { deprecated: true } })).toBe("cancelled");
    expect(nativeStatus({ ...record, flags: { deprecated: true } })).toBe("deprecated");
  });

  it("filters records", () => {
    expect(matchesConfiguredFilters(config, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "essential" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, record)).toBe(false);
    expect(matchesFilters(config, record, { status: ["done"] })).toBe(true);
    expect(matchesFilters(config, record, { labels_all: ["npm", "keyword:typescript"] })).toBe(true);
    expect(matchesFilters(config, record, { labels_any: ["author:sindre-sorhus"] })).toBe(true);
  });

  it("maps packuments", () => {
    const packument = {
      name: "type-fest",
      description: "root description",
      "dist-tags": { latest: "5.6.0" },
      time: { "5.6.0": "2026-04-17T08:32:51.697Z" },
      versions: {
        "5.6.0": {
          name: "type-fest",
          version: "5.6.0",
          description: "latest description",
          license: "MIT",
          keywords: ["typescript"],
          homepage: "https://github.com/sindresorhus/type-fest#readme",
          repository: { type: "git", url: "git+https://github.com/sindresorhus/type-fest.git" },
          bugs: { url: "https://github.com/sindresorhus/type-fest/issues" },
          author: "Sindre Sorhus",
          maintainers: ["sindresorhus"],
          dependencies: { "tagged-tag": "^1.0.0" },
          peerDependencies: { typescript: ">=5.9.0" },
          dist: { tarball: "https://registry.npmjs.org/type-fest/-/type-fest-5.6.0.tgz" },
        },
      },
    };
    const mapped = recordFromPackument(packument);
    expect(mapped.version).toBe("5.6.0");
    expect(mapped.license).toBe("MIT");
    expect(mapped.links?.repository).toBe("git+https://github.com/sindresorhus/type-fest.git");
    expect(mapped.links?.bugs).toBe("https://github.com/sindresorhus/type-fest/issues");
    expect(mapped.dependencies).toEqual({ "tagged-tag": "^1.0.0" });
  });

  it("normalizes URLs and timestamps", () => {
    expect(repositoryUrl({ url: "git+https://github.com/npm/cli.git" })).toBe("git+https://github.com/npm/cli.git");
    expect(repositoryUrl("git://example.test/repo.git")).toBe("git://example.test/repo.git");
    expect(bugsUrl({ url: "https://example.test/issues" })).toBe("https://example.test/issues");
    expect(bugsUrl("mailto:bugs@example.test")).toBe("mailto:bugs@example.test");
    expect(toIso("2026-04-17T08:32:51.697Z")).toBe("2026-04-17T08:32:51.697Z");
    expect(toIso(undefined)).toBeUndefined();
  });
});
