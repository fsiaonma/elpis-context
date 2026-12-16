# Elpis Context

**读懂每个项目背后的知识。** 给它一个 GitHub 仓库或本地目录，得到一份工程知识档案：这个项目是什么、怎么划分、守着哪些规则、为什么这样设计。每一条都标明所依据的文件和行号。

[English](./README.md) | 简体中文

![一份档案：一分钟读懂这个项目、知识星图，以及下面的各个章节](./docs/assets/dossier.jpg)

**不安装也能看成品：**[官网](https://fsiaonma.github.io/elpis-context/)和[画廊](https://fsiaonma.github.io/elpis-context/gallery/)里有开源仓库的档案，都是工具原样写出来的。

## 为什么做这个

代码只告诉你“怎么做”，很少告诉你这个项目是做什么的、守着哪些规则、为什么这样设计。把仓库变成总结的工具，给你的是模型对代码的一番说法，你只能选择相信。Elpis Context 只承诺三件事：

1. **每一条都有证据。** 模型必须引用它依据的代码原文，再由程序检查：文件存在、行号存在、原文确实在那几行里。没通过检查的不会进档案。
2. **它会说自己有多确定。** 每一条都带来源（`documented`、`static`、`inferred`）和状态（`verified`、`inferred`、`needs_review`、`stale`、`contradicted`）。模型推断出来的结论永远不会被标成已验证。
3. **只读，不执行。** 不运行被分析仓库里的任何东西。它在本机启动的外部程序只有 `git`。

## 档案里有什么

| | 章节 | 它回答的问题 |
|---|---|---|
| 1 | 项目概览 | 这是什么、给谁用、刻意不做什么？ |
| 2 | 领域地图 | 它分成哪些功能领域，彼此怎么配合？ |
| 3 | 模块知识 | 哪些模块重要，各自负责什么？ |
| 4 | 业务规则 | 哪些行为和约束必须成立，在哪里被强制执行？ |
| 5 | 业务场景 | 从触发到结果，一步一步发生了什么？ |
| 6 | 数据与接口 | 核心数据结构是什么，对外提供哪些接口？ |
| 7 | 架构决策 | 选了什么、放弃了什么、为什么？ |
| 8 | 工程约定 | 贡献者要遵守哪些约定？ |
| 9 | 项目演进 | 从提交历史看，它是怎么变过来的？ |
| 10 | 上手指南 | 从哪里读起、怎么跑起来、新人容易踩哪些坑？ |
| 11 | 缺口与风险 | 哪些地方看不明白，需要人来确认？ |

一份档案就是一个页面，从上往下读。开头是“一分钟读懂这个项目”，然后一个章节一个章节往下看。页面上可以筛选条目，点开任意一条的证据并跳到 GitHub 上那一次提交，回放得出它的那次模型运行，把挑中的条目打成 **Context Pack** 交给 AI 助手，也可以把整份档案下载为 Markdown 或 JSON。每份档案都可以用中文或英文阅读。

再次分析同一个仓库时，会从上一份档案出发：所引用的文件已经不存在的条目会被标成 `stale`。

## 快速开始

需要 Node.js 22.12 或更高版本，以及 `git`。不需要数据库，不需要 Docker。

```bash
git clone https://github.com/fsiaonma/elpis-context.git
cd elpis-context && npm install
cp config/config.local.example.js config/config.local.js   # 把模型 key 填进去
npm start
```

打开 <http://127.0.0.1:8080>，点 **New analysis**，填一个 GitHub 地址或本机路径。

默认配置指向[阿里云百炼](https://bailian.console.aliyun.com/)。任何兼容 OpenAI 接口的服务都可以用：在 `config/config.local.js` 里给模型条目设置 `baseURL`、`model`、`apiKey`。这个文件不进 git。

不配置模型 key 也能跑，但只会写出程序自己能读到的部分（工程约定、提交历史）；档案会写明缺了什么、为什么缺。

**用哪个模型。** 模型要连续几十步读代码，并且逐字引用，需要一个足够强的模型。如果某个章节写着模型什么都没提交，先换一个更强的模型。

## 哪些内容会离开你的机器

- **模型要求读取的代码片段**会发往你配置的那个服务，不发往别处。为了生成第二种语言，模型写下的那些句子（不是仓库里的文件）会再发给同一个服务一次。
- **敏感文件不会被读取：** `.env`、私钥、凭据文件不进快照，所以既到不了模型，也进不了档案。`node_modules`、`dist`、`build`、`vendor` 同样跳过。
- **服务只监听 `127.0.0.1`。** 要给其他机器访问，设置环境变量 `IP`；这时本地路径会被拒绝，除非它在 `context.localRoots` 列出的目录里。
- **私有仓库：** 把 token 写在 `config/config.local.js`（`context.github.token`）。它只交给 `git`，不写进档案和日志。

## 分享档案

```bash
npm run export -- <分析 id>     # 单独一份档案，自包含：./export/<owner>-<repo>/
npm run gallery                 # 把所有已完成的 GitHub 仓库分析写进 docs/gallery/
```

两条命令写出的都是静态文件（页面、`report.json`、模型运行的记录），可以放到任何静态托管上。`report.json` 按字节拷贝。导出内容里一旦出现配置中的 key 或 token，导出会中止并删除已写出的内容。

本仓库自己的网站就是 `docs/`：首页，加上 `docs/gallery/` 里的画廊，由 [`pages.yml`](./.github/workflows/pages.yml) 部署到 GitHub Pages。

## 限制

- **校验能证明什么：** 被引用的行存在，并且包含所引的原文。它不能证明模型对这几行的理解是对的，所以代码行就放在一次点击之外。
- **推断的部分会变：** 同一次提交跑两遍，得到的条目可能不同。
- **大小：** 超过 20,000 个文件或 100 MB 的仓库会被拒绝并说明原因（两个上限都在 `config/config.default.js` 里）。
- **第二种语言是译文**，程序只检查其中引用的每一段代码仍然原样保留。

## 怎么搭的

Elpis Context 跑在 [Elpis](https://github.com/fsiaonma/elpis) 上：Agent、Skill、Trace 和 dashboard 页面用的都是框架自带的能力。分析是一条流水线：在某一次提交上给仓库做快照，读出静态事实，让四个 Agent（`project-analyzer`、`domain-analyzer`、`rule-analyzer`、`decision-analyzer`）通过出不了快照的 Skill 读代码，检查它们提交的每一条，最后拼成 `report.json`。

## 开发

```bash
npm run dev        # 服务，改动后自动重启
npm run dev:web    # 页面热更新，和上一条一起开
npm test
```

## 许可证

[MIT](./LICENSE)
