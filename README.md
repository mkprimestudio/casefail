# casefail

**Your Mac does not care about capital letters. Your Linux CI does.**

`casefail` reads your imports, resolves each one against the real names on disk, and prints the ones that only work on a case-insensitive filesystem. One command, no config, no dependencies.

```console
$ casefail
src/main.js:2  ./utils/helper  ->  on disk: ./Utils/helper
FAIL: 1 import(s) will break on a case-sensitive filesystem (Linux CI).
```

## Why this exists

You rename `Utils/` to `utils/`, the bundler on your Mac keeps resolving it (macOS is case-insensitive by default), the tests pass, you push, and the Linux runner fails on a file that "obviously exists". TypeScript will sometimes warn you, ESLint has a rule if you configure it, and `git mv` dance-around tricks exist — but none of them answer the plain question: **which of my imports have the wrong case right now?**

This tool answers that question for the whole repo in about a second, and it works on plain JavaScript, TypeScript, JSX, TSX, Vue and Svelte files without a parser dependency.

## Install

Node 18 or newer, nothing else.

```bash
npx casefail          # once
npm i -g casefail     # or install it
```

## Use

```bash
casefail                      # the current folder
casefail src packages         # specific folders
casefail --ignore fixtures,generated
casefail --json               # { files, problems: [{ file, line, spec, actual }] }
```

Exit codes: `0` every import matches the disk, `1` at least one will break on Linux, `2` bad arguments. A CI step is one line:

```yaml
- run: npx casefail src
```

## What it checks

- `import x from './Utils/helper'`, `import('./x')`, `require('./x')`, `export { x } from './x'`.
- Every folder segment of the path, not just the file name.
- Extensionless imports (`./util` → `util.ts`), and folder imports (`./Button` → `Button/index.tsx`).
- Package imports (`react`, `node:fs`) are left alone — they are not files in your repo.

## Limitations, honestly

- Relative imports only. Path aliases (`@/components/Button`) need a resolver this tool does not have.
- It reads specifiers with regular expressions, not a parser, so a string that looks like an import inside a template literal can be picked up. The worst case is a false positive you can see and dismiss.
- It does not check `package.json` `exports` maps, CSS `@import`, or files imported through a bundler plugin.
- Files that are not in the repo (generated at build time) show up as missing and are ignored, not reported.

## Tests

```bash
npm test
```

Ten tests: specifier extraction across the four syntaxes, a folder with the wrong case, a file with the wrong case, extensionless resolution, `index.*` folder resolution, missing files not counted as failures, a full scan reporting the right file and line, package imports ignored, `node_modules` skipped, and the three exit codes.

## License

MIT, see [`LICENSE`](LICENSE). Built by [Mohamed Kamal](https://github.com/mkprimestudio).

---

<div dir="rtl">

## بالعربي

**الماك مش بيفرق معاه حروف الكابيتال. الـCI بتاعك على لينكس بيفرق.**

`casefail` بيقرا الـimports عندك، ويطابقها مع الأسماء الحقيقية على الديسك، ويطلعلك اللي شغال بس على نظام مش بيفرّق بين الحروف — يعني اللي هيكسر أول ما ترفع على لينكس.

```bash
npx casefail
npx casefail src packages --ignore fixtures
npx casefail --json
```

- بيفهم `import` و`import()` و`require()` و`export ... from`.
- بيتأكد من كل فولدر في المسار، مش اسم الملف بس.
- بيفهم الاستيراد من غير امتداد (`./util` → `util.ts`) والاستيراد من فولدر (`./Button` → `Button/index.tsx`).
- بيخرج بكود 1 لو فيه مشكلة، فتحطه في الـCI كخطوة واحدة.

مفيش dependencies، ومحتاج Node 18 أو أحدث. الترخيص MIT.

</div>
