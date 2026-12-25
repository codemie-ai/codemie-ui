status: DONE
task_id: task-1
commit: 2dd4a160f
files: src/utils/internalPath.ts, src/types/entity/customerConfiguration.ts, src/pages/settings/administration/components/SettingCard.tsx, src/pages/settings/administration/components/__tests__/SettingCard.test.tsx, src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx
tests: src/pages/settings/administration/components/__tests__/SettingCard.test.tsx, src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx
test_command: npx vitest run --project jsdom src/pages/settings/administration/components/__tests__/SettingCard.test.tsx src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx src/pages/settings/administration/marketplaceManagement/__tests__/MarketplaceSettingsTab.test.tsx
summary: Added isSafeInternalPath (CWE-601 guard), optional link field on SettingDeclaration, and safe plain-text react-router Link rendering in SettingCard. Verified RED then GREEN (39/39 tests passing), biome check clean, and pre-commit hooks (prettier, biome, license-headers, typecheck, gitleaks) passed.
