# Changelog

## v1.0.0 — 2026-12-30

- First release: walk a repo, resolve every relative import the way the bundler does, and report where the name on disk differs in case from the name in the import.
- Understands `import`, `import()`, `require()` and `export ... from`, extensionless imports, and folder imports that resolve to `index.*`.
- Skips `node_modules`, build output and non-source files. `--json` for scripts.
