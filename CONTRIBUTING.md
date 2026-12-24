# Contributing

## Development

```sh
pnpm install
pnpm test        # watches; pnpm test --run for a single pass
pnpm build
pnpm test:pack   # packs the tarball and imports it through both entry points
```

Use `pnpm version patch/minor/major` to release. It runs lint, format, types,
tests, build and `test:pack`, regenerates CHANGELOG.md with git-cliff, then
pushes the version tag, which triggers the publish workflow.

## Publishing

Releases publish automatically via GitHub Actions using npm trusted publishing
(OIDC, no stored token). The publish job needs `id-token: write`; trusted
publishing attaches provenance without a `--provenance` flag.

genbank-js already has trusted publishing set up. To set up a new package:
`npm trust github <pkg> --file publish.yml --repo GMOD/<repo> --allow-publish`
(requires npm >=11.15.0 and 2FA).

Once npm publish succeeds, the `release` job creates the GitHub release for the
tag. `scripts/release-notes.sh` copies the release notes from that version's
CHANGELOG.md section; run it with a version to preview what a release will say.
