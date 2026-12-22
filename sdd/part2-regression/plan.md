# 实施计划

1. 对当前工作树的隔离副本先构建再跑原测试，补编译被生产 tsconfig 排除的测试，记录真实基线。对照文档、生产类型和 fixtures 逐项分类。
2. 独立测试输出目录。只更新有明确证据的过期断言，保留访问控制、落盘、Windows 用例和旧报告的版本拒绝检查。用本地 Git 和真实快照验证演进来源，沿用统一的 Git 进程入口。
3. 用脚本化 Runner 调用真实技能，对接 Context 配置、9 个阶段与知识模型。先跑失败用例，再修复服务状态、取消清理和重复翻译等边界。保留成功结果。
4. npm run build 和 npm test 后，在框架仓库用 npm run compat -- --project elpis-context --project elpis-repomap 验证。记录跳过项和环境限制。
