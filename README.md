# animus-subject-npm-packages

npm package search subject backend plugin for Animus.

This plugin exposes npm registry package search results as `npm.package` subjects and resolves package metadata from the npm packument endpoint.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-npm-packages
```

## Usage

```bash
animus subject list --kind npm.package --limit 5 --json
```

```bash
animus subject get --kind npm.package --id 'npm.package:type-fest' --json
```

Scoped package IDs are URL-encoded:

```bash
animus subject get --kind npm.package --id 'npm.package:%40types%2Fnode' --json
```

## Configuration

All configuration is optional.

| Variable | Default | Description |
| --- | --- | --- |
| `NPM_REGISTRY_API_URL` | `https://registry.npmjs.org` | npm registry API base URL. |
| `NPM_SEARCH` | `keywords:typescript` | npm registry search query. |
| `NPM_QUALITY_WEIGHT` | unset | Search quality weight. |
| `NPM_POPULARITY_WEIGHT` | unset | Search popularity weight. |
| `NPM_MAINTENANCE_WEIGHT` | unset | Search maintenance weight. |
| `NPM_LOCAL_QUERY` | unset | Local text filter over returned packages. |
| `NPM_LIMIT` | `20` | Maximum packages from 1 to 250. |

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run manifest
```

## Source

- npm registry package metadata docs: https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md
- npm registry API docs: https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md
