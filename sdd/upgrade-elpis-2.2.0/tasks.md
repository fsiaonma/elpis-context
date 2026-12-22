# 升级任务

依据 [规格](spec.md) 和 [计划](plan.md) 实施。

- [x] T01 核对 2.1.0 构建与业务基线。
- [x] T02 固定 2.2.0 并核对安装结果。
- [x] T03 复验构建、业务回归和 T07，记录差异与限制。

## 验收记录 · 2026-12-22

- 原声明 `^2.1.0`，原锁定 `2.1.0`。清单精确固定为 2.2.0，已核验 npm 官方地址、SHA-512、工作区实际安装路径和 432 个框架文件。
- v22.22.0，npm 10.9.4。升级前后均在隔离副本按锁文件执行 `npm ci --offline --ignore-scripts`。`npm run build` 通过。核对 1 个生产模板。test 229 通过、0 失败、2 跳过。
- 使用框架 T07 的 verify 与正式归档隔离复验，入口、最小 Job、构建及可用测试通过。报告在 Elpis 本地 `outputs/compat/2026-12-22T09-12-07-385Z-hiHIDA/report.md`。未连接真实外部模型。
- 保留工作区中未提交的独立测试构建与分析改动。2 条 Windows 专用测试在 macOS 跳过。

### 仅升级依赖的提交复验

上述 229 项通过来自含本地业务改动的工作区。以 `9336fc18ee` 为基线，仅替换依赖与锁文件后，`npm ci` 和 `npm run build` 通过。原有 `npm test` 在新旧版本均只执行 1 项，未运行 TypeScript 用例。单独借用工作区的 `tsconfig.test.json` 编译基线测试，两版均产生 132 条完全相同的 TypeScript 诊断。测试修复与业务改动另行处理，不属于本次依赖提交。

### 后续回归修复 · 2026-12-22

以 `cd97299` 为基线，排除 PDF 和画廊改动。独立编译测试到 `dist-test`，按 Context 的报告与分析流程更新旧用例。首次在没有 `dist` 的副本执行 `npm test` 时，`context-fixture.test.js` 仍依赖生产产物，改为读取本轮测试产物后，226 项通过、0 失败、2 项 Windows 专用测试跳过。随后 `npm run build:web` 和 `npm run build:modules` 均通过。
