# AGENT.md - Permanent instructions for Ralph / Claude Code

## Project conventions
- Always use strict TypeScript (noImplicitAny: true)
- Prefer functional components + hooks (no classes)
- Input validation: Zod everywhere for APIs and forms
- Testing: Vitest + Testing Library, coverage >80%
- Commits: Conventional Commits (feat:, fix:, refactor:, test:)
- Branches: feature/xxx or bugfix/xxx

## Gotchas & known pitfalls
- Don't forget to run `npm run lint -- --fix` after Tailwind edits
- When changing Prisma schema → `npx prisma generate && npx prisma db push`
- Avoid circular dependencies in src/api/

## Build & test commands (auto-maintained)
- Build: npm run build
- Tests: npm run test:ci
- Lint: npm run lint
- Dev server: npm run dev

## Stop signals
- Write <promise>COMPLETE</promise> only when prd.json has 100% passes: true

Translated with DeepL.com (free version)