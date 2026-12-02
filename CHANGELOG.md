# Changelog

## [5.5.22] - 2026-12-03

- 自动维护的一轮可以同时修改多个文件：每轮最多 5 个文件、60 条阻塞问题，按检查报告的先后顺序交给 Review Agent，当前回合只能写这一轮的文件。
- 同一轮不再因为两次没有进展而暂停。每轮最多连续尝试 6 次，仍未通过验收时放回最近一次验证通过的版本，先修其余文件；有可验证的进展就重新计数。
- 运行结束时仍有没修好的文件（多次尝试未通过，或文件不在计划允许修改的范围内）时，已验证的修复照常保留候选或直接提交，运行记为未通过，并在列表和详情里列出这些文件和原因。没有可交付的修复时保持可续跑，续跑会重新尝试这些文件。
- 去掉 Workbench 编辑过的文件的 256 KiB 大小上限。修改范围校验会报出被拦下的文件和原因。
- Agent 计划只由 Workbench 的 Claude Code 会话执行，旧的模型直连执行方式已经移除；没有配置 Workbench 时以 `agent-executor-unavailable` 结束。固定 Workflow `0.4.17`。

## [5.5.21] - 2026-12-02

- 自动维护可以只登记检查命令。Review Agent 修复通过复检后，可按计划保留候选或直接提交。
- 工具登记默认收起「验收设置（可选）」。固定 Workflow `0.4.16`。

## [5.5.20] - 2026-12-02

- 自动维护按批次修复 ESLint 问题。每批允许修改一个文件，选中首项及其前后 72 行内最多合计 16 项。Workflow 每批复检并执行登记的行为测试，通过后才保存检查点。
- 复检或测试失败时，Workflow 把诊断和当前补丁交回同一个 Workbench Claude Code 会话再修一次。重复失败会暂停并保留补丁和原因，继续时仍能看到失败反馈。
- 运行详情显示当前批次和已拒绝的尝试次数。固定 Workflow `0.4.15` 和 Workbench `0.13.21`。

## [5.5.19] - 2026-12-02

- 「开始工作」左侧新增搜索框：粘贴会话 ID 后回车即打开，列表里没有的会话也能找到；只粘贴自动维护的运行 ID 时，会打开对应的会话。找不到时给出提示，当前看的内容不被切走；打开过的 ID 会记住，刷新页面后按回车即可回到同一个会话。
- 自动维护的会话在工作台里只读：输入框和发送、停止按钮不可用，并注明“此会话由自动维护控制，只能查看”。要暂停它，仍用自动维护页里的“暂停会话”。
- 去掉「开始工作」页顶部的“模型供应商管理”按钮。它和工作台对话框模型菜单里的“管理模型”打开的是同一个页面；模型供应商管理改为只从模型菜单和系统抽屉进入，工作台页面因此占满高度。
- 固定 Workbench `0.13.20`。

## [5.5.18] - 2026-12-02

- 自动维护的 Agent 改在 Workbench 的 Claude Code 会话里工作。计划绑定负责的成员，同一个模型可以由不同成员使用，例如 Review Agent 和文档整理 Agent。运行详情显示执行器、会话、模型和推理档位，推理档位取自 Workbench 的设置。
- 修改范围由 Workflow 计算，成员的职责说明不构成限制。代码修复保护登记命令涉及的文件、常见的测试与工具配置，以及工具的「验收保护路径」；计划填写 `documentPaths` 后只修改所列范围内已被 Git 跟踪的文档（Markdown、reStructuredText、AsciiDoc）。纯文档计划可以只登记文档检查。
- 行为回归会被拦下：允许修复代码的计划必须登记测试命令。Workflow 先在原基线上运行测试，每批修改后再运行登记的检查和同样的测试，两者都通过才保存检查点。检查通过但测试失败的修改保留为待验收补丁并记下失败的测试收据，运行以 `maintenance-tests-failed` 暂停，不交付。连续两轮没有可验证的进展时停止。
- 长会话可以断线续跑。一次运行始终使用同一个 Claude Code 会话，输入按序号去重，丢失的回复按同一条输入重发，不会多跑一轮。暂停等会话停止写入后生效；继续时先确认旧会话已停止，再从最近一次验证过的检查点恢复并复检。「运行一次」会优先继续同一计划的暂停运行，保留运行 ID 和已有收据。
- 旧的 Review 补丁、收据和对应的 Git 引用保持可查。带着旧检查点的排队运行会标记为 `legacy-agent-checkpoint`，从目标分支发起新运行即可。
- 固定 Workflow `0.4.14` 和 Workbench `0.13.19`。

## [5.5.17] - 2026-12-01

- 自动维护的评审可以中断后继续。每确认一次进展，就把当前补丁和完整问题清单存进目标仓库的本地 Git 引用，并把两项内容的哈希写进收据；续跑时以原基线重建最近一次保存的补丁，再用登记工具复检。同一文件里位置相近的问题会一起交给 Agent 修复。
- 新增暂停和继续：`POST /maintenance/runs/:id/pause`、`POST /maintenance/runs/:id/resume`。暂停在当前批次复检后生效，同一次运行的收据都保留；暂停期间在维护 worktree 里修好的测试回归，可以在续跑时带上。
- 交付前多一道测试。工具可选登记 `test` 命令：检查通过后在维护 worktree 里执行，测试通过才进入交付；测试失败会回退补丁并保留测试收据。没有登记时行为与之前相同。
- 进展判定更细：ESLint 复杂度或嵌套深度按实测超限值判断；批次在同一文件引入新问题时，Agent 可以先补修一次再复检；被回退的修复保留复检清单和回退原因。
- 模型服务返回 HTTP `529` 时按 10 秒、20 秒、40 秒重试三次。
- Review Agent 的调用按操作区分输出额度（编辑操作最大 16384 token），回复上限 512 KiB、超时 180 秒，并返回结束原因和 token 用量。运行详情新增完整问题清单、最近的模型调用和已保存的复检进度。
- 修复任务详情「验收依据」页签始终显示「暂无已核实通过」的问题。
- 界面资源读取失败时返回 503 并提示稍后重试，不再与文件不存在混淆。
- 固定 Workflow `0.4.13` 和 Workbench `0.13.18`。

## [5.5.16] - 2026-11-30

- 自动维护向 Review Agent 说明精确替换的字节上限。超限时提示缩小片段，并在运行详情显示实际大小。
- 将单次精确替换上限调整为 8 KiB。有效操作会重置连续无效回复计数，固定 Workflow `0.4.12`。

## [5.5.15] - 2026-11-29

- 修复自动维护中 Review Agent 在失败后反复检查同一份代码的问题。每轮提供当前阶段、可用操作、最近的检查结果和读取内容。
- 修改后请求结束时，运行器先复检，再依据真实工具结果处理后续工作。详情会单独说明重复检查导致的停滞。
- 增加全仓修复的执行额度。固定 Workflow `0.4.10`。

## [5.5.14] - 2026-11-29

- 自动维护新增「直接提交到目标分支」，新计划默认使用。复检通过后，修复成为本地目标分支上的一个提交，不推送，不再需要手动合入候选提交。
- 直接提交的计划不会被同时进行的工作挡住：仓库里有其他 Agent 的开发任务、工作目录正在执行 Git 操作、要修的文件带着未提交的改动，都照常检查和修复。
- 要修的文件有未提交的改动时由 Agent 合入。程序先原样备份这些文件（每个仓库保留最近 10 份），在工作目录里跑一次检查工具，逐文件三方合并；改动相邻或落在同一行时交给 Agent 判断，合入后再检查一次。Agent 默认不能删掉或改写你未提交的行，需要时必须声明，调整内容列在运行详情里。合不了时全部还原并保留候选提交。
- 运行详情新增「合入」一节：合入方式、工作目录里的检查结果、Agent 的操作和说明、调整了哪些行、原文件备份的位置。
- 固定 Workflow `0.4.9`。

## [5.5.13] - 2026-11-29

- 修复「全部项目」加「整个智脑」无法进行快速检索的问题。
- 智能检索等已发出的子查询结束后再归纳。问到明确的字段时单独检索字段名，并在所选范围内查找原文。回答有缺项时，可用新关键词补查并保留已有引用。
- 短暂的模型故障会延迟重试。模型暂时无法作答时显示服务商状态和已核对的资料。提交新搜索会取消上一条请求。
- 页面优先显示回答和引用，检索过程可以展开查看。固定 Knowledge Engine `0.4.9`。

## [5.5.12] - 2026-11-29

- 智能检索的答案更稳。模型引用了只在目录里出现、还没读过的文档时，归纳前先把它读出来；引用了不存在的编号时直接略去，不再提示「部分候选证据已变化或不可读」，只有读过、随后确实发生变化的证据才这样提示。
- 规划器收尾时还想再查一轮，或结论里带缺口时，各轮搜到却没读的文档以命中处的摘录一并交给归纳，至多三篇，精确命中优先；答案引用到的才列入来源。读够了、也没报缺口时，行为不变。
- 固定 Knowledge Engine `0.4.8`。

## [5.5.11] - 2026-11-28

- 智能检索能读懂形状略有出入的模型结论。先思考再回答的模型会把工具调用和结论放进同一个对象，或在结论里多给几项、写入自造的缺口代码、多出一个字段；原先只要有一处不合要求，整份回复就按「格式不合规」作废。现在取其中合规的部分，被略去的数量记在检索预算里；证据编号和记忆策略在使用时仍逐项核对。没有任何结论字段、或一个调用都没有的回复仍然无效。
- 归纳出的要点比要求的更长、带了多余字段、或引用了不存在的来源时，保留要点并截短、去掉无效引用，不再整条丢弃。
- 「深度检索时限」最大可设 120 秒，默认仍是 60 秒。先思考再回答的模型在文档多的问题上每次调用约 10 秒，60 秒内读不完。
- 固定 Knowledge Engine `0.4.7`。

## [5.5.10] - 2026-11-28

- Review Agent 的运行更稳。模型回复前后带说明文字、代码围栏、思考内容，或字符串里写了真实换行时都能识别；一次给出多个动作时执行第一个并告知其余被忽略。完全不可用的回复先纠正一次，运行详情保留回复的形状（字节数、是否是 JSON、动作名），不保留内容。
- 模型服务调用偶发失败时自动重发同一个请求，最多 3 次。带思考模式的模型会把输出额度用在思考上，正文为空，原来这会让整次维护直接失败；运行详情里能看到重发次数。
- 运行记录对失败原因的说明更准确：模型服务调用失败会提示多为临时故障、可以重试；旧版本留下的失败记录按当时的情况说明。
- 固定 Workflow `0.4.8`。

## [5.5.9] - 2026-11-28

- 智能检索可以使用先思考再回答的模型（如 MiniMax-M3.1-Flash）。这类模型的思考计入同一次回复的输出上限，原先的上限放不下思考和答案，每次检索都以「模型请求失败」结束。Workbench 现在为这类结构化调用要求最浅的思考，并把上限提高到放得下两者；服务商不认思考深度字段时自动去掉该字段重发。
- 回复被输出上限截断时，页面显示原因并建议换模型，不再算作请求失败或格式不合规。截断前已完成的要点仍然保留；收尾的规划回复被截断时，直接用已收集的证据作答。
- 固定 Knowledge Engine `0.4.6` 和 Workbench `0.13.17`。
- 同时固定 Workflow `0.4.6`。它已发布到 next 并已在日用实例上运行，这样升级到本版不会把它退回 `0.4.5`。

## [5.5.8] - 2026-11-28

- Review Agent 检查到问题后不再只报告不修复。修复范围由程序决定并写进给模型的说明，成员的职责提示词不构成限制，按旧约定写的「只审本次提交」不影响修复。计划允许修复而 Agent 没有尝试任何修改就想结束时，会提醒它一次，运行详情里能看到提醒次数。
- 固定 Workflow `0.4.5`。

## [5.5.7] - 2026-11-28

- 智能检索归纳答案时把长文档读全：命中的小节整段保留，并自动带上文档里与问题最相关的至多三段。分散在多个小节的参数和默认值不再因为只读到开头而遗漏。
- 收尾回复不合用时会重问一次；轮次用完后仍想继续查时，按「证据不完整」用已有证据作答，不再显示为「已降级」。收尾引用了不存在的证据编号时，同样用已找到的文档作答。
- 固定 Knowledge Engine `0.4.5`。

## [5.5.6] - 2026-11-28

- 自动维护的新建计划只需确认目标仓库、检查工具、模型和什么时候运行，四项都已填好默认值，默认在目标分支提交后运行。模型直接在计划里选，保存时复用模型相同的成员，没有就自动创建。负责 Agent、执行提示词和暂不启用收在「高级」里，执行提示词可以留空。
- 旧版本留下的直接工具计划显示「待转为 Agent」，点「转为 Agent 计划」保存一次即可运行。缺少模型的计划给出「选择模型」入口。成员的模型不再标为可选，新成员默认选第一个可用模型；角色、职责提示词、记忆组合和启用成员收在「高级」里。
- Review Agent 可以修复检查报告的问题，范围是仓库里受 Git 跟踪的文本文件，不再限于本次提交改动的文件。原工作区有未提交改动的文件保持不动，其余文件照常修复。运行记录写明检查未通过的原因，详情列出想修改但没有修改的文件。没交付的修改在下一次运行开始时丢弃。
- 固定 Workflow `0.4.4`。

## [5.5.5] - 2026-11-28

- 智能检索的知识问答先由模型把问题拆成 2–4 个关键词，与原问题并行搜索，再按覆盖情况用新发现的名字续查或读取原文，最后从核对过的证据归纳带引用的要点。回答上方显示每轮的关键词、读取数和新增文档数，状态行标出「向量+词法」「仅词法」或「文件检索」。
- 同一文档在来源中只出现一次。点击引用时文档版本已变化会提示重新检索。模型不可用或请求降级时显示原因，并保留可打开的来源。
- 固定 Knowledge Engine `0.4.4`。

## [5.5.4] - 2026-11-28

- 修复旧版 Git 返回相对路径时触发的维护 worktree 校验失败。运行详情会记录缺失路径。
- 自动维护使用负责 Agent 的计划提示词。Agent 调用登记的本机工具检查实际提交，可以按权限修复和复检。旧的直接工具计划可编辑为 Agent 计划。
- 固定 Workflow `0.4.3`。

## [5.5.3] - 2026-11-28

- 知识检索页可在快速检索与智能检索间切换。智能检索使用独立的 Workbench 模型，显示带引用的项目事实和适用的长期记忆。
- 在系统状态的「智能上下文」中启用功能并选择模型。自适应上下文仅投递任务所需的新内容及失效提示，支持补查和显式恢复。新开关默认关闭。
- 固定 Knowledge Engine `0.4.3` 和 Workbench `0.13.16`。

## [5.5.2] - 2026-11-27

- 维护 worktree 目录丢失且 Git 已释放目标路径时，下次运行会重新检出并继续质检。
- 路径被文件、失效链接或现有 Git 登记占用时暂停维护，保留原工作区，运行详情显示实际路径和原因。
- 固定 Workflow `0.4.2`。

## [5.5.1] - 2026-11-27

- 恢复侧栏的「开始工作」和模型供应商管理入口，可从这里配置模型及 API Key。成员模型留空时，走工具直接运行的计划可照常运行，需要模型的 Review Agent 计划会提示配置成员模型。
- Git 提交触发 Review Agent 时，以提交所在分支和提交 SHA 为基线。手动运行时，每个仓库可跟随当前分支，也可固定目标分支。
- 已配置模型和工具的 Review Agent 可以处理检查失败，在隔离 worktree 内修复并重新检查，形成供审查的候选提交。没有明确写权限时只做检查。配置了知识目录时，维护 worktree 放在其 `.ai-team/worktrees` 下。
- 更新 Workflow、Workbench、Event Bridge Console、Vector Hub 和 Knowledge Engine 的锁定版本。

## [5.5.0] - 2026-11-27

- AI 团队的自动维护支持多个仓库：一个知识库最多登记 20 个仓库（一次可以选多个项目），工具所有仓库共用，一份维护计划绑定一个或多个仓库。到了条件，计划在每个目标仓库各运行一次。
- 提交触发只运行提交所在的那个仓库；每天触发按「计划 × 仓库」各记一次；同一个仓库里的任务排队，不同仓库同时运行（最多 3 个）；开发占用、中断保护和「运行一次」都针对一个仓库。
- 「自动维护」页：仓库列表（每个仓库有自己的状态、占用、设置和删除）；新建计划时用复选框选目标仓库，团队挂载了但还没登记的项目可以直接勾选，保存时自动登记；运行记录按仓库列出。
- 删除保护：仍有计划使用的仓库，或者还有排队和运行中任务的仓库，删不掉，提示里列出计划名。删除后它的运行记录归档，不再显示，但不会丢。
- 工具参数的占位符：参数单独一项写成 `{repo}`、`{workspace}` 或 `{branch}`，运行时换成当前仓库的目录、维护工作目录和目标分支。工具的输入新增 `repoPath` 和 `branch`。
- 升级：工作流模块 `0.3.x` 的单仓库登记（或更早的 `maintenance.json`）在首次启动时迁移一次，已有的计划、运行记录和去重记录都保留。
- 工作流模块升级至 `0.4.0`（能力开关新增 `multiRepoMaintenance`）。回归测试新增：全新实例在页面上登记两个仓库并把一份计划绑定到两个；在真实的 Git 钩子和事件桥接下，第二个仓库的提交只触发它自己，第一个仓库被占用时它照常运行。
- 《AI 团队成员工具开发指南》补充「一个团队管多个仓库」、参数里的占位符和新的常见问题。
- 交互预览：`docs/ui-final-preview/ai-team-multi-repo-maintenance-20261126.html`。
- 固定 Workflow `0.4.0`。

## [5.4.1] - 2026-11-26

- 新增《AI 团队成员工具开发指南》（`docs/ai-team-member-tools-guide.md`，随包发布）：自动维护是什么、为什么它是固定的、成员和工具的关系、模块给工具的输入、两种工具与退出码、必须遵守的规则、两个例子、登记与试运行、常见问题。
- AI 团队页「登记工具」旁边新增「怎么写工具？」，在页面内直接打开指南的精简版；工具列表为空时也有入口。
- 成员对话框里关于「模型」的说明更正：模型只是引用，没有功能会按它启动模型；项目指定了 Reviewer 成员时，它须与受信的审查配置一致，否则模型审查显示阻塞。
- 成员的「模型」下拉列出每一个模型（按档案分组），不再是一个档案只显示它的默认模型。保存时知识库核对所选模型确实属于这个档案，不在列表里的会被拒绝并说明原因。
- 固定 Workflow `0.3.2`。

## [5.4.0] - 2026-11-26

- AI 团队的维护仓库和工具改为在页面上登记（「自动维护」页：登记仓库 → 登记工具 → 新建维护计划），不再手工编辑 `maintenance.json`，也不需要重启。登记仓库时只选项目，仓库路径由知识库解析后随受信转发交给工作流模块。从 `0.2.3` 升级时，旧登记文件在首次启动时导入一次，已有的维护计划和运行记录继续有效。
- 页签改名：「任务」→「团队任务」，「仓库维护」→「自动维护」，里面的条目叫「维护计划」。工具可以编辑和删除；仓库的分支、远端和推送授权可以修改，立即生效。
- 成员的「模型」改为下拉，选项是知识库里已启用且凭据已配置的档案。保存时知识库核对档案，再把模型名交给工作流模块；模块只采信受信来源的模型引用。目前只保存引用，没有功能会按它启动模型。
- 安全：`/api/workflow/*` 的写请求要求回环 Host，浏览器请求的 `Sec-Fetch-Site` 须为同源；放行的 Origin 转发给工作流模块核对。
- 修复：模块代理的异步报错（例如受信转发拒绝了一个请求）没有被请求处理器接住，会成为未处理的拒绝并终止进程；现在统一返回错误响应。
- 测试：新增全新实例在页面上登记并运行的浏览器全流程；测试用的服务不再指向工作流模块的默认端口。运行清单列出工作流模块的全部文件。
- 固定 Workflow `0.3.0`。

## [5.3.2] - 2026-11-26

- 仓库目录按约定重构，产品行为与 5.3.1 相同：产品源码归入 `src/` 并按领域分目录，网页资源归入 `resources/ui/`，回归测试归入 `tests/` 且不再打进发布包。npm 包内的路径随之变化（`_site/` → `src/`，`ui/` → `resources/ui/`）。已登记仓库的受管提交钩子会在启动时自动重新绑定到新的脚本路径。
- 模块版本不变：Workflow `0.2.3`、知识引擎 `0.4.1`、Event Bridge `0.7.5-rc.1`、vector-hub `1.0.8-rc.9`。
- 文档：新增 AI 团队页登记真实维护仓库与工具的方案和执行记录；五页签设计稿的补齐计划暂缓，保留调研结论。

## [5.3.1] - 2026-11-25

- AI 团队新增单仓库维护页。成员可调用本机登记的工具，按目标分支提交、每日北京时间或手动触发检查、格式整理和文档更新。
- 同仓任务排队复用独立 Git worktree。开发占用、工作区有改动或运行中断时保留现场。页面记录检查、修复、复查和候选提交，支持经授权的普通快进推送。
- 固定 Workflow `0.2.3`，嵌入页面跟随知识库的主题和窄屏布局。

## [5.2.1] - 2026-11-22

- 工作流模块升级至 `0.2.1`。AI 团队页按新交互设计重构：任务工作台（列表搜索、团队计划的依赖工作项与真实成员、最新意见在前代码审查、验收依据含工具版本/命令摘要/退出码/快照与收据时效）、团队设置（真实配置编辑带版本冲突保护）与只读接入诊断；全部数据来自服务端，无示例内容。程序收据新增脱敏命令摘要；能力声明如实标记审查编排可用。

## [5.2.0] - 2026-11-21

- 工作流模块升级至 `0.2.0`。任务创建在事务内绑定受信 Git 根（同名仓与目录不符直接拒绝，未绑定任务在检查启动前失败）；CLI 修复二次监听崩溃。
- 审查作业化：提交审查立即返回 reviewJobId，程序检查在事务外执行，作业完成前复核占有权、验收版本与快照；模型审查阶段如实投影（等待/缺配置/身份已核实/阻塞），晚到的历史结果只留档不覆盖新一轮整改；独立 Codex 审查者拿到有界 diff 与交付树内容，只有运行身份通过受信模型校验才可能形成通过收据。
- 团队执行（最小自治）：项目配置 Leader、预算、可派发成员与审查成员并显式开启 autoDispatch 后，一句话即可激活团队任务——真实 GLM Leader 产出至多 3 项依赖有序的工作项计划（原子预算预留），工作项由发起会话认领、实现、报告交付，整任务经独立审查裁决；普通任务零 Leader 调用。浏览器伪造 executionMode 一律降级为普通任务。

## [5.1.7] - 2026-11-20

- 知识引擎升级至 `0.3.4`。维护任务先读 Git 提交树与对象元数据，再对筛选后的路径生成补丁。数据集和超大对象按路径、大小和新旧对象 ID 归档。只有数据变更的提交也能生成可索引的记录。
- 活动详情显示实际采集到的补丁范围和提前归档的对象数量。文本补丁超限时保留有界的文件补丁，旧失败任务可在原记录上重试。

## [5.1.6] - 2026-11-20

- 知识引擎升级至 `0.3.3`。提交取证合并文件变更统计、限制重命名搜索，并流式生成可校验的补丁证据。60 秒内未生成补丁时，用 180 秒再尝试一次。活动详情显示 Git 失败原因、限时和已读取的字节数。
- 外部 Agent 面板复用缓存状态和已有卡片。缓存过期时只在后台检查基础采集；展开详情才检测该客户端的知识接入与 MCP，手动重新检测也只选择相应客户端。

## [5.1.5] - 2026-11-20

- 外部 Agent 接入页并行检查 Claude Code、OpenCode、Codex 和 ZCode，逐项显示采集和开发前知识状态。Claude Code 的插件状态直接读取本地安装记录，避免反复启动原生 CLI。单个客户端的检查失败可单独刷新，自动修复只处理已确认损坏的采集配置。
- 维护任务从当前数据目录定位提交证据和检索快照，兼容旧格式任务及知识晋升恢复记录。移动数据目录后自动校正托管 Git Hook。活动记录区分证据缺失与完整性错误，并显示实际调度的重试状态。
- Workbench 重新定位旧会话的托管知识目录，Event Bridge 按当前托管目录解析默认事件账本，vector-hub 在知识目录迁移后更新项目的索引来源并拒绝冲突地址。
- 项目页可以创建、挂载和解除 AI 团队。建队向导支持选择成员、自定义职责和引用记忆组合，建队后可继续添加成员；解除挂载保留该项目的团队设置。
- 模块版本统一更新为 Workbench `0.13.14`、Event Bridge `0.7.5-rc.1`、vector-hub `1.0.8-rc.9`、knowledge-engine `0.3.2` 和 ai-coding-workflow `0.1.2`。

## [5.1.4] - 2026-11-19

- 默认数据目录改为 `~/.project-knowledge`，仍可显式选择数据目录。重新接入 ZCode、Claude Code 或 Codex 时会清理指向旧默认目录 `~/.project-knowledge-v5` 的采集入口，避免旧脚本路径报错或重复采集。
- `project-knowledge --version` 现同时显示主程序和五个模块的版本。

## [5.0.35] - 2026-11-13

- 模块监督器退避计数在稳定运行后重置：连续健康运行 ≥60 秒的模块服务，其下一次退出按新事故计（计数归 1），只有持续快速崩溃才累计到放弃上限，快速崩溃循环的原有保护与退避节奏不变。消除「偶发退出的模块被监督器永久放弃、外壳持续向死端口反代、界面长时间 MODULE_UNREACHABLE 直到重启外壳」的故障模式（系统日志中 10-22→23、10-26→27 两波 24/20 小时级故障即此成因）。新增 `module-supervisor-backoff-reset-test.js` 回归（崩溃循环仍放弃 + 稳定退出必拉起且计数归 1）。
- 首页直达处理移植到五页外壳：「需要处理」的 overview 运行行提供「去处理」入口（绑定具体 runId），openRunDetail 落到活动记录中该次运行的展开行，pendingOpenRun 在快照/SSE/分页并发重渲染下保持展开不被吞掉；「待确认记忆」沿用五页共享的候选审核对话框，确认在原位完成。浏览器回归 `parallel-nav-home-issues-test.js` 与 `parallel-memory-home-review-test.js` 迁移到五页选择器（#projectSelect 登记面、review-candidate 入口、appDialog 审核流）。

## [5.0.34] - 2026-11-12

- 界面简化为五页（首页、长期记忆、项目、知识检索、活动记录），移除「开始工作」导航；Workbench 服务保留为隐藏挂载，模型供应商管理与默认维护模型仍从系统状态打开。首页集中展示全局人工待办（上限预览 + 总数）、自动恢复横幅、待确认记忆预览与最多 4 个记忆组合入口。
- 长期记忆升级为「组合 + 独立小记忆」模型：每条记忆有稳定 ID、标题与多行正文（不按换行拆分，上限 8000 字符）；组合与记忆、项目与组合均为多对多引用，正文只存一份；记忆库/未归组合/候选箱支持服务端搜索与分页。删除组合保留小记忆；删除小记忆才从所有组合移除；从项目移除组合仅解除该项目关联。
- 统一「项目生效记忆」解析：旧 global/domain/project 作用域语义不变，叠加项目绑定组合中的已确认记忆并按 memoryId 去重、保留全部来源；上下文注入、检索、MCP get、文件降级与生效清单走同一可见性判定，解绑/删除/未确认不会经任何旁路泄漏；组合绑定变化进入会话记忆增量（新增全文重注入、移除一行提示）。
- 引擎升级至 `@sanqianx/ai-coding-knowledge-engine@0.2.9`（数据 schema v4：新增组合投影与记忆标题，v3 数据在备份后自动迁移，旧引擎对 v4 明确拒绝）；新增分页组合/记忆/生效记忆/全局 overview API，项目列表支持服务端搜索、领域过滤与分页（`/api/projects/page`）。
- 有界自动恢复：维护/索引失败按结构化错误分类（临时/限流/配置阻塞/数据失败/未知），临时类自动重试至多 3 次（10s/30s/120s 带抖动，尊重更长 Retry-After，总预算 30 分钟），认证/额度/配置类不空转、由真实配置同步唤醒；同因故障共享退避防风暴；重启后按持久化的 nextRetryAt 恢复且不重复派发；手动重试重置预算。活动记录新增全部/自动恢复/需处理/已完成/操作记录筛选，展示尝试次数与下次重试时间。
- 发布验收：`refresh-runtime-manifest.js` 哈希同步工具、`memory-groups-ui-test.js` 全链路浏览器回归、`home-overview-test.js` 全局待办回归（含被 110 条成功记录掩埋的旧异常仍可见）；发布浏览器冒烟更新为五页导航与隐藏供应商管理契约。

## [5.0.33] - 2026-11-11

- 知识注入改为会话一次索引（对齐 ZCode memory 的"索引+懒加载"模式）：会话首条用户消息注入一次紧凑索引（适用已确认记忆全文 + 知识条目标题清单 + 仲裁声明），正文摘录不再进入注入层；后续消息默认静默，新增/变更的记忆全文重注入一次，删除的记忆发一行移除提示，相关问题对强命中条目（实词/身份/已校准向量命中，仅 bigram 撞词不触发）给一行面包屑并在 10 轮内冷却，超过 30 轮重发仅标题索引对冲上下文压缩。30 轮会话累计注入从旧设计的 ~90KB+ 降至 ≤10KB。
- 引擎升级至 `@sanqianx/ai-coding-knowledge-engine@0.2.8`（ranking-v3：词锚/字节对锚分离、listTitles、注入预算进 retrieval-policy）；`context-hook` 空结果完全静默、降级提示只走 systemMessage，receipt 日志新增 `injectionKind`/`sessionIndexedCount`；响应契约向后兼容（status 枚举与必选字段不变）。
- 检索质量金标准新增 breadcrumb-gating 用例（正例强匹配出面包屑并冷却、负例零注入）与隔离运行器 `run-retrieval-gold-isolated.js`（自起真实 vector-hub 与引擎、语料只读副本、独立 VECTOR_HUB_CONFIG 防止继承用户全局 watcher）；新增 `context-session-index-test.js` 端到端回归（跨项目诱饵零面包屑、30 轮累计注入量化断言）。

## [5.0.32] - 2026-11-10

- 将 knowledge-engine 改为固定版本的公开 npm 依赖 `@sanqianx/ai-coding-knowledge-engine@0.2.7-rc.12`，从主仓库移除内置引擎源码和旧 vendoring 脚本；保留历史提交及现有 npm 版本。
- 四个模块统一进行安装版本与运行文件哈希验证，更新包边界、候选安装和回归工具；安装和运行无需访问模块的私有 GitHub 仓库。

## [5.0.31] - 2026-11-09

- 新增外观与皮肤：预设主题与浅色/深色两套自定义颜色（`#RRGGBB` 白名单校验），改动即时预览、保存后对本机所有入口生效；支持 `kb-skin/v1` 皮肤文件的导出与导入，服务未就绪时保持默认皮肤不阻塞启动。
- 移除已证明无引用的死代码 `desktop/test/slow-startup-r12-red.cjs`（全表面审计：零静态引用、不被 CI 收集、其覆盖的启动耐心上限已由持续收集的 slow-startup 测试承担）；发布包内容不变。
- 产品 130 例验收台账闭合（126 例接受 + 4 例退役 N/A）；本版本的全量发布验收按既有 stable 通道执行。

## [5.0.30] - 2026-11-06

- 纳入 Workbench 0.13.13：修复大体积持久日志重启后首窗口可能 502/超时的问题——只读首窗读取器复用上一写入者已验证的持久主索引，内存重放快照不完整时立即提供 `incomplete:true` 的可见窗口，完整恢复转入后台；新增恢复超出 HTTP 预算的确定性回归。
- 官方验收：R124 真实浏览器 930,419 行 / 283.94MiB（冷开 186ms、重启 79ms、切回 87ms、二次重启 79ms）；37 例官方浏览器验收、128/128 Workbench 载荷字节身份全部通过。

## [5.0.29] - 2026-11-05

- 纳入 Workbench 0.13.12（配套 5.0.28 引擎历史与记忆模块的发布收尾）。
- 线上安装受控升级与保留性验证完成（项目、知识、凭据、记忆、信任、上下文、会话）。

## [5.0.28] - 2026-11-04

- 引擎历史与记忆模块经独立审查后纳入：记忆删除控制、已审查的引擎运行时；Workbench 锁定 0.13.10。
- 发布浏览器验收扩展配额固定与冒烟输入守卫。

## [5.0.25] - 2026-10-24

- 纳入 Workbench 0.13.8：大体积历史切换采用严格单趟扫描与恢复索引旁路，损坏历史如实上报 HISTORY_CORRUPT；会话打开失败区分服务端判定、超时与网络错误并保留选中。
- 模型管理新增当前 Key 的余额、订阅窗口与刷新时间展示；提供同源只读接口。
- 商标悬停或键盘聚焦时显示运行中的知识库版本。
- 合入引擎重试与晚到提交顺序保护、Hook 拒绝的故障隔离、Windows 事件采集路径修复。
- 补齐桌面依赖、模块来源及发布验证；本次桌面沿用 npm 轻量壳，安装替换以正式制品验收和备份为前提。

## [5.0.24] - 2026-10-20

- 纳入 Workbench 0.13.6：Claude Code／GLM 连续对话保留每轮输入与回答的关联，上一轮迟到的结果和完整回答不再重复出现在新问题后面，也不会把新一轮误标为空闲；主、子对话同时修复。
- 历史重新加载按事件顺序合并，已合并的流式正文替换原片段；主对话与子代理、不同原生会话的正文不会合并到同一历史行。
- 修复较早任务列表响应覆盖新任务状态、将已完成子代理误判为失效的问题；经过服务端验证的任务历史可恢复显示，读取失败提供只读重试，不重新派发任务。
- 保留 5.0.23 的明确选择提交及 5.0.22 的后台启动修复。

## [5.0.23] - 2026-10-20

- 接入 Workbench 0.13.5：Claude Code（含 GLM 等自定义模型）的用户提问显示单选、多选及自定义答案，明确提交后才继续；绕过普通工具授权时也不能代选或空答案放行。Codex 原生用户提问同步接入选择界面。
- 主对话与子代理分别收集并回传答案，普通答案草稿刷新可恢复；关闭标签、收起面板和刷新不会提交答案，秘密输入不写入浏览器持久存储。
- 子代理选择卡片并入对话滚动区域，发送长消息后输入框恢复高度，确保选项、提交和停止按钮可以使用。保留并排工作区、按需知识引用及 5.0.22 的后台启动修复。

## [5.0.22] - 2026-10-20

- 将启动时的 Agent 接入检查和自动修复放入独立进程，避免慢客户端命令阻塞后台就绪通知、网页和实例控制；超时会记录可重试状态，停止服务同时清理自有检查进程。
- 仅检查用户已连接的客户端；未能核实的状态不再当成未安装并触发自动修复。保留并排工作区、已有接入选择及知识数据。
- 补充真实后台 CLI 在原生命令阻塞时的就绪、HTTP、状态查询和停止回归，以及超时、崩溃、手动修复结果优先级验证。

## [5.0.21] - 2026-10-20

- 开始工作采用并排工作区：从加号新建子代理或按需添加知识引用，使用统一的对话、工具步骤、文件修改和输入框；移除面向客户的任务标识、派发阶段及诊断信息。
- 子代理首次发送时继承当前项目、Agent、模型及主对话的冻结上下文，之后独立交流；原生任务可从主对话打开，并基于结果继续创建子对话。
- 知识引用仅保留会话内单一标签，检索不自动展开、不抢焦点；修复刷新时内容提前投递的问题，并跟随产品深浅主题。
- 主子草稿、标签和阅读位置可恢复；关闭标签不停止任务，窄窗口自动使用抽屉。精确锁定 Workbench 0.13.3。

- 默认维护模型明确报告额度不足时，保留并展示可重试的失败原因；请求限流、认证失败分别展示。同项目后续提交等待前一条恢复，失败及排队记录跨重启保留。
- 事件消费在分析任务建单前受阻时，活动页与系统状态展示故障，不再只显示空记录；故障及恢复通过现有实时连接更新，稳定状态不触发额外数据轮询。

## [5.0.19] - 2026-10-16

- 工作台展示来自真实 SDK 事件的后台任务、工具活动及完成结果；主回复结束后可继续输入，后台任务继续归属原会话，切换和刷新可恢复。
- 移除外壳列表定时轮询，复用实时连接推送摘要变化并增量更新侧栏；草稿按服务入口、项目和会话隔离，保护发送失败、迟到创建和附件读取的原始归属。
- 修复新会话创建时的旧会话误用、追加消息 409、汇总回复重复展示，以及重启读取项目列表失败导致的重复登记与接线缓存问题。
- 候选内容清单按 npm 实际安装行为规范 CLI shebang 的换行符，避免 Windows 工作树打包后产生错误的内容哈希告警；普通文件与脚本正文继续逐字节校验。
- 自动长期记忆仅接受具有冻结人类原句与来源证据的跨项目长期规范；代理派单、单次修复和项目版本事实保留为项目知识。旧候选不自动改写。
- 纳入 Workbench 0.13.2-rc.21 和经过真实向量回归的引擎修复；固定 30 条检索查询全部通过，109 处引用一致，真实修复提交完成分析、晋升、索引并由下一轮 GLM 实际采用。验收范围见 5.0.19 记录。

## [5.0.17] - 2026-10-15

- 修复网页首屏被慢模块拖住、开始工作 Agent 探测同步阻塞与返回页面状态不刷新的问题；独立读取、明确失败状态和缓存保留，iframe 不重建。
- 同源实时连接合并为每标签一条 WebSocket，保留独立模块 SSE，恢复时先读取快照并按游标续接；项目接线失败不再阻塞其他项目。
- 工作台输出时向上滚轮立即暂停跟随，完整历史独立持久化并向前分页；旧 Claude 历史只读恢复，不再把有限事件缓存冒充全会话。
- 精确锁定 Workbench 0.13.2-rc.17 与引擎 0.2.7-rc.10；补齐诊断和任务启动的异步发现旁路，保留 ZCode 注册表安装路径，并阻止已中止或被替换的初始化迟到启动任务。最终候选已通过独立下载安装、真实 MiniMax 与向量闭环，正式包先发 next 验收后再晋升 latest，详见 5.0.17 验收记录。

## [5.0.16] - 2026-10-15

- 收敛 rc.8 已通过的 30 项核心门禁：修复真实主题证据遗漏、短向量子片段重复占位与小型明确提交上下文不完整，保留当前文件校验、记忆优先级及上下文预算。
- 精确锁定 Workbench 0.13.2-rc.13、vector-hub 1.0.8-rc.8、event-bridge 0.7.2 和 vendored engine 0.2.7-rc.9；保留原生流式会话、项目双目录和 D 盘索引。
- Codex 本地市场与 MCP 接线使用真实原生命令验证；四客户端实际接入，Claude/Codex/ZCode 首次开发请求的事实与产品记忆送达均实测通过，OpenCode 保留真实工具检索兼容，不冒称自动注入。
- 正式包先发布 next 并重新下载安装验收，完成后才更新 latest；候选通过不等于正式包已验收。首次失败、升级保护与完整证据见版本验收记录。

## [5.0.16-rc.8] - 2026-10-15

- 纳入引擎 0.2.7-rc.9：经验证的短向量子范围与包含它的 Markdown 段落不再重复占用片段名额；保留较大独立向量范围与原有校验，不扩散向量分数。
- 用户明确引用已识别提交时，在原有上下文预算内完整送达当前项目的小型条目，先复验文档哈希与归属，避免摘要和交叉引用挤掉真实证据。大条目、普通主题和跨项目参考不展开；确认记忆优先级不变。
- 保留 rc.7 真实网页失败及源码红测试。rc.7 双 Node 外壳 139 项、安装版八项、真实记忆与并发十项通过，不抵消真实任务正文遗漏；rc.8 必须重新验 npm 安装版，未完成前不更新 latest。

## [5.0.16-rc.7] - 2026-10-15

- 纳入引擎 0.2.7-rc.8：修复 commit 标识与主题混合查询只返回概述、漏掉已有正文证据的问题。已识别 SHA 只限定来源，不重复参与主题打分；提交内按主题 BM25 选择片段，普通语义查询保留 RRF，并补中英单写者与引擎词汇。
- 保持每文档两段、正文／向量区间校验、授权范围与上下文预算；同分排序稳定，不以标题中的 SHA 冒充任务事实已送达。
- 新增真实原文遗漏的红／绿用例及 topic-context 发布门禁；真实工作台网页测试验证具体事实和实际回答，其他模块版本不变。候选未完成安装版与原生验收前不更新 latest。

## [5.0.16-rc.6] - 2026-10-15

- 修复 Codex 0.137 将 scoped npm 目录中的 `@` 误作 Git ref：本地目录含 `@` 时从该目录执行 `marketplace add .`，更换和回退分别使用自己的工作目录，不复制目录、不访问 GitHub。
- CLI 子操作日志关联原操作 ID，允许继续处理的失败仍记录安全诊断；本地路径误判保留 `CODEX_LOCAL_SOURCE_REF`，不写入原始 CLI 输出。
- 保留 rc.5 的已验证四模块版本、索引与知识功能。rc.5 本机保真升级已通过：7 项目、43 历史文件、565 索引文件保留；真实记忆闭环与双 Node 浏览器门禁通过，热查询 P95 为 693ms（1000 文档合成语料）。
- 本机 Codex 已通过原生本地市场操作恢复，MCP 声明入口 initialize/六工具/resolve/search/get 验证通过；Hook 尚待用户审核，不计自动上下文通过。候选不更新 latest。

## [5.0.16-rc.5] - 2026-10-15

- 精确锁定 Workbench 0.13.2-rc.13：模型目录加载失败不再伪装成空目录；保留上次有效结果，提供明确错误与重试，打开菜单可恢复请求，关闭菜单后的迟到响应不会重开菜单。保存或删除供应商后不复用保存前的旧快照，普通菜单打开仍共享请求。
- 保留 rc.4 的引擎与向量检索修复；模型菜单错误不显示原始异常或凭据。补充连续保存的竞态回归及测试服务器模块隔离，安装版故障恢复仍须单独验收。
- Leader 负责关键开发和发布收尾，GLM 并行独立做故障测试与审查。候选发布到 next，不改变 latest。

## [5.0.16-rc.4] - 2026-10-14

- 引擎 0.2.7-rc.7 复用同一次检索刚读取的知识正文，保留晚到响应后的文件与范围校验；vector-hub 1.0.8-rc.8 将有界查询缓存延长到 10 分钟，并防止旧请求失败删除新缓存。源码真实向量热查询 P95 为 1069ms，不代表安装版验收通过。
- 锁定 vector-hub 1.0.8-rc.8（ebf6f586a534c4b851c919c53a5536671cc8bd12），保留 Workbench 0.13.2-rc.11 与 bridge 0.7.2；四个模块集与官方 npm tarball 双向逐字节核对（vendored 引擎 40、Workbench 96、vector-hub 59、bridge 38）。
- 候选不改变 latest；完整安装版和原生客户端验收通过后才允许晋升。

## [5.0.15] - 2026-10-13

- 冻结 rc.5 已验收的中文 BM25 与可校验向量片段融合、本项目进度与跨范围上下文、无可靠匹配诊断及离线 Claude 插件接入。
- 包含 UI 属性/源码示例被知识晋升误判的修复，以及 Codex 本地市场重载修复；保留真实 Git 失败和原生 Hook 信任审核。
- 正式包先下载和测试，再更新 latest；本机与另一台设备的结果分别报告。

## [5.0.15-rc.5] - 2026-10-13

- 修复 Codex 本地插件市场被强制执行 Git 刷新而无法更新的问题；识别原生明确的非 Git 市场反馈后重新加载本地插件，真实 Git/认证失败仍终止，保留可用旧插件。
- 不写入 Hook 信任、不跳过原生审核；保留 rc.4 的知识晋升误判修复与检索改进。
- 候选包先下载验收，不提升 latest。

## [5.0.15-rc.4] - 2026-10-13

- 修复知识晋升校验把 UI 的 `placeholder=` 属性及有正文解释的源码示例误判为未完成内容的问题；真实未完成标记、空正文、越界及哈希校验继续拦截。
- 保留失败记录及项目 FIFO，不升级后自动重做失败提交；用户可通过运行详情显式重试。
- 保留 rc.3 的检索与离线接线修复；重新进行 npm 安装版验收，暂不提升 latest。

## [5.0.15-rc.3] - 2026-10-13

- 当前项目没有维护历史但已有其他知识时，最近进度检索明确显示“本次无可靠匹配”，不误报整个项目知识为空。
- 增加用户原句“我想知道我当前向量库存储的位置在哪”的回归与现有知识文件只读验收；存储规则引用与当前设备实际路径分别核验。
- 保留 rc.2 的片段校验、中文排序、跨项目范围隔离和离线插件接入；候选版不更新 latest。

## [5.0.15-rc.2] - 2026-10-13

- Windows 路径边界校验改用原生规范化，保留中文/空格、缺失末级目录和目录联接越界检查。
- 保留 rc.1 的全部检索及离线接线修复；性能验收明确区分真实向量召回与最终选择词法结果，不把词法结果标为向量命中。
- 候选版仍不提升 latest，源码、npm 安装版、真实客户端及另一台设备的反馈分别记录。

## [5.0.15-rc.1] - 2026-10-13

- 候选版检索采用当前 Markdown 分块上的中文 BM25 与可验证向量片段融合；每篇最多两个互补片段，不将文档向量分数扩散到全部章节。
- 最近进度优先本项目提交依据；开发上下文本项目事实保留预算、领域参考限量，记忆仍独立准备。无可靠匹配不再表示知识库为空。
- Claude 插件默认从 npm 包内本地市场安装，无需 GitHub；接入状态探测放入有界后台进程，超时与未安装分开显示并记录日志。
- 保留 v5 数据、第三方 Hook 与客户端配置。候选发布不更新正式 latest；真实模型、客户端及安装版验收分别记录。

## [5.0.14] - 2026-10-13

- 长期记忆页增加“添加记忆”：填写内容并选择全局、领域或项目，用户确认后直接保存为已确认记忆。
- 手动来源独立标明，不伪造 Agent 分析、项目来源或 commit；复用引擎受控写入、持久化、共享索引和开发前上下文。
- 校验无效目标、重复内容和越界路径；取消不保存，保存与编辑自动刷新，写入失败保留记录并报告待恢复。
- 保留 5.0.13 的重复采集修复：已有旧 Hook 仍需在 Agent 接入中执行“接入/修复”，升级启动不等于已清理旧接线。

## [5.0.13] - 2026-10-13

- 修复独立 bridge 与产品 bridge 同时接入导致同一项目生成两个知识目录：接入/修复只替换明确的旧自有入口，并去除当前入口的重复项。
- Claude Code、ZCode 重复采集不再显示为正常；保留混合分组中的第三方 Hook、知识读取、模型配置和历史日志。
- Codex 通知链识别默认旧 bridge，包括已知通知分支中嵌套的旧入口；保留第三方通知，不恢复退役的重复采集。

## [5.0.12] - 2026-10-12

- 冻结 rc.3 已验收的三客户端开发前知识读取：Claude Code、Codex、ZCode 获取统一事实及适用的已确认长期记忆。
- 当前编辑记忆优先于历史实现；指定已知源文件不会被重复历史向量结果挤出，保留引用与范围校验。
- ZCode 入口跨 npm 安装目录更新并去重，Codex 遵循原生 Hook 信任审核，保留用户模型、第三方 Hook 和既有采集。
- 正式包先下载验收，再更新 latest；OpenCode 保持 MCP/采集兼容，不宣称未经验证的自动注入。

## [5.0.12-rc.3] - 2026-10-12

- 修复点名源文件的需求被相似历史向量结果挤出的情况；已有文件标识先匹配知识依据，新文件名仍可检索相似背景。
- 修复 ZCode 安装目录变化时残留旧上下文入口；只替换明确属于本产品的脚本，去除重复入口，保留第三方 Hook、采集及模型。
- 保留真实模型首轮失败和再次验证记录，未完成 Codex 原生信任审核前不提升 latest。

## [5.0.12-rc.2] - 2026-10-12

- 修正自动上下文的当前记忆与历史事实边界，保留编辑时间及项目、领域、全局的适用优先级。
- 新增保留旧代码及历史知识的真实编辑记忆验收；候选版仍需真实模型验证，不以注入成功代替实际采用。
- 保持用户当前需求及安全限制优先，不因记忆增加授权；不改动用户知识文件、路径和第三方设置。

## [5.0.12-rc.1] - 2026-10-12

- 候选版新增 Codex、ZCode 原生需求提交前的知识读取，复用引擎同一份事实、记忆与引用。
- 修复 Codex 旧插件存在时跳过升级；区分安装、定义完整、启用和原生信任状态，未信任不显示已就绪。
- ZCode 使用用户配置的 process Hook，保留第三方 Hook、模型及既有采集；被禁用的 Hook 不静默重启。
- 工作台提供上下文和原始会话采集时，仅抑制自身原生重复入口；候选实测未通过前不替换 latest。

## [5.0.11] - 2026-10-12

- Claude Code 的普通开发需求通过原生前置 Hook 自动取得项目/领域知识和适用的已确认长期记忆；MCP 保留用于深入读取。
- 引擎统一准备有界上下文，工作台复用同一接口并避免重复注入；知识读取失败明确提示后继续，向量故障不冒充成功。
- 修复旧知识插件存在即跳过更新及 Windows Git CRLF/npm LF 接线误判；插件版本、启用、文件与采集能力分别验证。
- 保留 v5 数据、模型、第三方 Hook 和向量位置；原生模型请求与开发提交闭环分开验收。首批只承诺 Claude Code 自动读取，Codex/ZCode 后续交付。

## [5.0.10] - 2026-10-12

- Freeze the accepted rc.2 scoped-memory runtime: review and edit candidates,
  choose global/domain/project applicability, and confirm in one transaction.
- Preserve v5 knowledge, source evidence, histories and directory bindings;
  only applicable, confirmed and synchronized memories enter task retrieval.
- Include real MiniMax candidate extraction, 1536-dimensional embeddings,
  project/domain/global isolation, CLI/MCP agreement and restart regression.
- Publish first to next; formal npm installation and existing-user upgrade
  acceptance precede stable latest promotion. Other module versions stay pinned.

## [5.0.10-rc.2] - 2026-10-12

- Require candidate entry IDs to name an actually promoted Markdown document;
  record rejected candidate counts and safe reason codes instead of silently
  losing model suggestions or inventing source citations.
- Keep valid knowledge updates independent of optional candidate failures;
  roll back an unpersisted candidate batch and expose diagnostics in activity.
- Distinguish changed-memory index jobs from unchanged health probes so ready
  memories do not remain falsely marked as indexing.

## [5.0.10-rc.1] - 2026-10-12

- Add global/domain/project memory applicability and a single review form for
  editing content, selecting any existing target and confirming atomically.
- Retain original evidence, scope-aware duplicate suppression, existing v5
  global memories and all fixed code/knowledge directory bindings.
- Filter exclusive memories before retrieval ranking and file reads; clear old
  projections after scope changes and report/retry pending file synchronization.
- Keep the accepted Workbench, vector-hub and event-bridge versions unchanged;
  candidate package acceptance precedes stable latest promotion.

## [5.0.9] - 2026-10-12

- Freeze the accepted rc.19 web runtime and exact module versions; no new
  product features, old-version migration or existing v5 data reset.
- Include index failure diagnostics, index-only recovery, knowledge-root
  index storage, safe client discovery/notify chaining, maintenance isolation
  and the embedded Workbench startup/streaming fixes from the candidate series.
- Publish initially to next. Official npm installation, Node 22/24 regression,
  real MiniMax knowledge/embedding loops and existing-user upgrade acceptance
  must pass before stable latest promotion.

## [5.0.9-rc.19] - 2026-10-12

- Pin Workbench 0.13.2-rc.7. Startup shows a loading state and keeps controls
  inert until projects and event handlers are ready; the existing streaming
  and session recovery paths are unchanged.
- Preserve the real rc.18 premature-click failure and require its actual
  usable-page ready receipt in browser acceptance. Add a deterministic
  startup gate regression and Node 22/24 retests.
- Include Windows test-server cleanup hardening and corrected storage-root
  assertions. Retain existing v5 data, third-party configuration and the
  official-package acceptance gate before stable latest promotion.

## [5.0.9-rc.18] - 2026-10-12

- Project resolution for MCP and CLI now reports the vector-hub storage root
  selected in settings, not the retired shell database path. A running tool
  rereads root changes; resolution does not move files or rebuild indexes.
- Preserve the reproduced rc.17 diagnostic mismatch and add Node 22/24
  coverage for configured, changed and unset roots and MCP output.
- Retain existing v5 data and all accepted module pins. Publish to next;
  stable latest remains behind official-package and actual-user acceptance.

## [5.0.9-rc.17] - 2026-10-11

- Pin Workbench 0.13.2-rc.6. Repeated embedded notifications for the current
  project no longer abandon a newly created session; real project changes and
  late project lookups still preserve isolation and per-project drafts.
- Keep a healthy progress stream labelled as connected on redundant online
  events. Verify actual offline cleanup, snapshot recovery and exactly one
  restored SSE connection with a real browser and HTTP proxy.
- Preserve the rc.16 real Workbench failure and require official-package
  streaming/citation acceptance before upgrading the actual user instance.
- No data reset or third-party configuration overwrite. Stable latest remains
  behind the full candidate and installed-product acceptance gates.

## [5.0.9-rc.16] - 2026-10-11

- Pin Workbench 0.13.2-rc.5. Bound OpenCode's health request at both
  response headers and JSON body so a stalled local server cannot exceed
  the startup handshake budget before the existing CLI fallback.
- Reproduce the old behavior using two live HTTP connections, retain the
  failed rc.15 client acceptance and require a new official-package retest.
- No project, knowledge, history, provider or third-party hook reset.
  Candidate is published to next; stable latest still requires acceptance.

## [5.0.9-rc.15] - 2026-10-11

- Serialize registration, module removal and registry deletion for each project.
  Recheck membership inside the wiring lease so delayed supervisor registration
  cannot resurrect a project after keep-data unbind. Unrelated projects remain
  independent; failed deletion can still be repaired and retried.
- Reproduce the race with a delayed real HTTP registration and preserve the
  downloaded rc.14 Node 22 UI failure. Include the regression in the package.
- Use non-binding CLI readiness probes in tests; the old bind probe could take
  the exact port while its own foreground child was starting.
- Real MiniMax acceptance covers overlapping analyses, another commit and a
  dirty developer draft during analysis, streaming, secondary development,
  four installed clients and evidenced preference candidates. New downloaded
  candidate acceptance and actual-user cutover still precede stable latest.

## [5.0.9-rc.14] - 2026-10-11

- Vendor engine 0.2.3-rc.7: isolated maintenance consumes frozen evidence even
  while the user edits or commits in the source repository. Do not mistake live
  development for analyzer writes; retain live-source protection for custom
  analyzers without the isolation capability.
- Add a paused child-worker regression covering another commit, uncommitted
  drafts, frozen attribution, same-project FIFO and unchanged path/tool guards.
- Existing-user npm acceptance verified real MiniMax streaming, retained v5
  history/configuration, D-root indexes and index-only e9f6560 recovery. Preserve
  the actual rc.13 PROJECT_BUSY failure and require a real mid-analysis commit
  retest from downloaded rc.14 before stable promotion.

## [5.0.9-rc.13] - 2026-10-11

- Give native Agent session creation and input setup a bounded 90-second proxy
  budget. Ordinary API reads/abort/permissions retain 10 seconds; SSE streaming
  and folder-picker contracts are unchanged.
- Record safe proxy failure categories and deadlines without raw errors or URL
  queries. Preserve MODULE_UNREACHABLE compatibility and add optional details.
- Reproduce the installed OpenCode cold-start failure with a real delayed HTTP
  server; verify the targeted budget, unrelated routes and credential redaction.
- Retain rc.12 real acceptance and failed OpenCode results separately; require
  a newly downloaded candidate and cold-client retest before user upgrade.

## [5.0.9-rc.12] - 2026-10-11

- Vendor engine 0.2.3-rc.6 to address the Windows transient state-file rename
  failure exposed by installed rc.11 fault acceptance. Use exclusive random
  temporary files and bounded sharing retries, retain durable state on failure,
  and never unlink live state to force replacement.
- Add deterministic sharing-violation, permanent-lock, foreign-temp and
  disk-full regressions; all 39 engine tests pass on Node 22 and Node 24.
- Preserve the rc.11 failure and require new installed acceptance before any
  existing-user upgrade or stable latest promotion.

## [5.0.9-rc.11] - 2026-10-11

- Pin vector-hub 1.0.8-rc.3 and vendor engine 0.2.3-rc.5. Raw commit
  conversations and internal backups are analysis evidence, not knowledge.
  Exclude them from managed indexes, search and get; retain source evidence.
- Prune stale derived records during sync and rebuild once on source-policy
  upgrade, without repeating paid whole-index work on ordinary restarts.
- Keep standalone vector-hub general document support unchanged.
- Record both original failing regressions and successful Node 22/24 reruns;
  installed, real model and existing-v5 gates still precede latest promotion.

## [5.0.9-rc.10] - 2026-10-11

- Preserve acknowledged brain/domain knowledge-directory bindings when changing
  the knowledge root. Only derived indexes and future imports/shared scopes use
  the new root; existing knowledge and confirmed memories stay in place.
- Persist bindings in shell metadata, reject implicit rebinding, and report
  shared-scope connection failures in UI and safe structured logs.
- Add real-engine regression for confirmed memory, domain retrieval, restart,
  new domain registration, offline retry and protected bindings on Node 22/24.
- Candidate acceptance still precedes the existing-v5 upgrade and stable latest.

## [5.0.9-rc.9] - 2026-10-11

- Vendor engine 0.2.3-rc.4. Freeze existing target paths and hashes before
  analysis so missing retrieval snippets cannot be mistaken for absent files.
  Preserve full old documents when only partial context is available; illegal
  create operations still fail safely instead of silently overwriting data.
- Keep the failed rc.8 secondary-development maintenance evidence and verify
  that exact commit after downloading this candidate, not patched source bytes.
- Render long index-directory paths as a full-width block in System Status.
- latest remains unchanged until the real closed-loop and existing-v5 gates pass.

## [5.0.9-rc.8] - 2026-10-11

- Pin Workbench 0.13.2-rc.4: atomically replace all native Agent histories,
  retaining the previous complete record on disk-full or locked-file errors.
  CLI fallback no longer deletes durable history before a failed rename.
- Keep the original disk-full loss and separate successful background recovery
  records. Candidate acceptance includes faults against downloaded module bytes.
- Pin vector-hub 1.0.8-rc.2. Managed indexes now follow the knowledge root
  under `.indexes`; show the acknowledged actual directory in System Status.
  Rebuild on a root/model change while retaining the old index directory;
  serialize queued writes and avoid a full paid rebuild on normal restart.
- Do not promote latest until installed and existing-v5 acceptance pass.

## [5.0.9-rc.7] - 2026-10-11

- Vendor engine 0.2.3-rc.3: recognize promoted commit identifiers inside
  natural-language tasks, including short and multiple SHAs. Raw conversation
  mentions cannot replace the current promoted knowledge references.
- Preserve failed installed Workbench/context checks from rc.6; latest remains
  unchanged until fresh registry runtime and existing-v5 acceptance pass.

## [5.0.9-rc.6] - 2026-10-11

- Vendor engine 0.2.3-rc.2. Unassigned projects no longer share an implicit
  domain in retrieval or Workbench task context. Explicit domains and whole
  brain queries retain their inclusive scopes.
- Keep the failed rc.5 real Workbench acceptance as a separate record. This
  candidate must pass fresh downloaded-runtime checks before promotion.

## [5.0.9-rc.5] - 2026-10-11

- Pin Workbench 0.13.2-rc.3: retain OpenCode final answers across tool rounds,
  isolate CLI history by product data directory and recover only owned v5
  session records without moving or deleting originals.
- Support current ZCode model-selection and failure events. Shared provider
  credentials stay in memory behind a temporary loopback transport; client
  shutdown cleans up the transport and settles rejected sends correctly.
- Candidate publication does not promote latest or imply complete acceptance.
  Real client execution, installed UI regression and existing-data upgrade
  remain separately recorded gates.

## [5.0.9-rc.4] - 2026-10-11

- Pin Workbench 0.13.2-rc.2: resolve the installed ZCode provider resource
  layout without rewriting desktop or personal configuration, and label
  runtime failures with the correct agent.
- Disable the project selector until the first registry snapshot. This fixes
  the startup interaction race exposed by the Node 22 packaged UI regression.
- Latest is unchanged; real installed acceptance and client authentication are
  independent gates, not implied by a successful version probe.

## [5.0.9-rc.3] - 2026-10-11

- Route engine-wired CLI and MCP reads through the same authoritative engine
  as the web UI, preserving commit references and project/domain/brain scopes.
  Verify the selected runtime identity and reject unavailable, mismatched or
  malformed services instead of silently querying a different local index.
- Preserve the MCP `space` alias and expose explicit scope selection. Bound
  responses and never forward profile or credential objects to read routes.
- Drain isolated regression servers before Windows fixture cleanup. Candidate
  publication still does not promote latest or claim complete acceptance.

## [5.0.9-rc.2] - 2026-10-11

- Pin the verified Workbench 0.13.2-rc.1 and vector-hub 1.0.8-rc.1 candidates.
  Normalize known official MiniMax embedding route aliases at runtime without
  changing existing v5 configuration bytes or private gateway paths.
- Queue same-project index writes across embedding-model rebuilds. Failed writes
  do not poison retries, and unrelated projects remain independent.
- Restore safe relative Markdown document navigation and verify the standalone
  retrieval UI at 1920x1080. Tests never kill unrelated port owners.
- Isolate regression-suite ports and tolerate Windows fixture file release.
  Candidate publication is not full product acceptance; latest remains unchanged.

## [5.0.9-rc.1] - 2026-10-11

- Retain classified, bounded and redacted index errors in run details, activity
  and local log/v2 exports. Index-only retries preserve promoted files and do not
  invoke the analysis model again.
- Accept ZCode conversation evidence, isolate per-project journal failures and
  report the exact blocked sequence without dropping evidence or flooding logs.
- Synchronize production asset hashes, including the shared favicon. Permit
  exact rc module pins but reject tags, ranges, links and source overrides.
- Prepare a web-only candidate; latest is not promoted by this release. Existing
  v5 data and third-party integrations are preserved; system acceptance remains
  a separate gate from publication.

## [5.0.8] - 2026-10-10

- Repair managed Codex notify chains after scoped npm package or Bridge-home
  changes. Preserve live desktop wrappers and valid third-party notifications;
  unwrap only missing, known Codex runtime wrappers. Unknown notifiers remain
  conflicts, never overwritten. Repeat setup is idempotent; removal unwraps
  capture without deleting existing notifications or evidence.
- Accept Codex's documented JSON argument as well as legacy stdin notifications.
  Preserve the third-party payload and transport, adapt only the Bridge wake-up
  aliases, and isolate child-process errors between notification branches.
- Place new notify entries at the TOML root. Back up only the modified setting,
  and refuse stale writes when another program changes the config after preflight.
- Add real Git/Bridge/journal capture regression with isolated rollout fixtures,
  duplicate-notify and missing-session checks; no model calls or user-data reset.

## [5.0.7] - 2026-10-10

- Normalize CLI command case and reject unknown commands, extra arguments and
  invalid ports before any service or data is created.
- Replace the shared temporary PID and blind orphan scan with per-data-directory
  local control channels. Stop waits for the backend and owned module shutdown;
  stale or unrelated PIDs are never signaled.
- Add verified local instance inventory (`status --all`), explicit targeted stop
  (`stop --port`) and data-directory selection (`--data`). Display the actual
  port, version and data directory; refuse unverifiable or mismatched targets.

## [5.0.6] - 2026-10-10

- Do not mistake unregistered, abandoned legacy chat records for a knowledge
  database on first launch. Preserve their bytes without restoring sessions or
  importing projects; continue rejecting actual old registries and maintenance.
- Wait for the background server's real HTTP readiness before reporting success
  or opening the browser. Surface startup failures in the invoking terminal with
  a nonzero exit code, and name the exact conflicting data entries.
- Isolate regression data from the user's default data directory. Add a detached
  npm CLI startup regression from an unrelated working directory.

## [5.0.5] - 2026-10-10

- Invalidate in-flight registry snapshots after domain creation, project import,
  ownership changes and wiring repair. A read begun before the write cannot
  hide the newly registered data until the next polling cycle.
- Includes all knowledge-maintenance, Claude discovery and local diagnostic
  fixes from 5.0.3, plus exact commit retrieval from 5.0.4. No schema migration
  or automatic replay of failed model tasks.

## [5.0.4] - 2026-10-10

- Vendor engine 0.2.2: treat a known full/prefix commit SHA as a provenance
  identifier. Unrelated high-scoring vector chunks cannot crowd out the matching
  current knowledge. Preserve ordinary semantic ranking and current-file truth;
  overwritten documents are not attributed to their earlier commit.
- Includes the empty-knowledge and Claude discovery/diagnostic fixes from 5.0.3.

## [5.0.3] - 2026-10-10

- Pin Workbench 0.13.1: reject stale Claude executable overrides without hiding
  a valid installation; discover native/PATH/package entries and probe JS/CJS/MJS
  through Node. Discovery, doctor and runtime failures record their actual cause.
- Vendor engine 0.2.1: an empty knowledge tree is a valid first-use state. Require
  evidence-backed nonempty Markdown; normalize only missing titles in validated
  staging output and reseal hashes before promotion. Empty/invalid output still
  fails safely with a concrete reason, without overwriting existing knowledge.
- Route module diagnostics through the supervisor to local product logs and the
  diagnostic page; redact runtime credentials before IPC. Preserve failed runs
  for explicit retry rather than silently replaying model tasks on upgrade.

## [5.0.2] - 2026-10-10

- Add ZCode capture to the unified CLI and web System Status connector setup,
  including repair, status and safe removal. Keep unverified ZCode knowledge
  plugin support explicitly separate from working capture hooks.
- Correct command/config discovery labels and stop treating consumer
  registration or disabled hooks as proof of capture. Report partial failures
  with their operation ID and persist connector errors from both web and CLI.
- Pin event-bridge 0.7.2: external hooks resolve their own Bridge home without
  inherited environment variables; ZCode events preserve their source. Repair
  older entries in place and retain third-party hooks within mixed groups.

## [5.0.1] - 2026-10-10

- Fix project import on Git versions before 2.31: query hooks and common Git
  directories without `--path-format`, then resolve relative paths against the
  Git command's working directory. Reject empty, multi-line or echoed-option
  responses before writing hooks or repository identities.
- Apply the same correction to commit capture and pin event-bridge console
  0.7.1 so importing a project and capturing its next commit use consistent
  workspace metadata. No previous data is migrated.
- Keep import failure feedback visible with its error code and operation ID.
  Persist the actual failed transaction stage; system diagnostics default to
  all projects so failures of not-yet-registered imports are visible/exportable.

## [5.0.0] - 2026-10-10

- Fresh-data-only web product. Default state moves to `~/.project-knowledge-v5`;
  no previous knowledge, project registry, unfinished claims or model profiles
  are imported. Explicitly selected old data directories are rejected unchanged.
- Remove shell migration/cutover and engine `/api/migrate`. Engine 0.2.0 uses
  schema version 3; validate its data generation and runtime authentication
  before registering projects or enabling consumption. System status reports
  safe connection stage/error codes instead of silently waiting for takeover.
- Isolate Workbench, bridge journals and vector configuration under the new
  product directory. No automatic embedding-credential migration.
- Queued, unstarted tasks are cancelled on unbind; active knowledge/index write
  leases still block removal. The visible confirmation dialog updates project
  selection immediately and rejects stale registry responses without reloading.
- Reimport can explicitly replace a leftover knowledge-managed Git Hook. Failed
  imports restore the prior Hook; third-party hooks and existing knowledge files
  are never overwritten. Import tracks HEAD without analyzing historical commits.


## [4.8.0] - 2026-10-10

- Unified brain web product: six real pages for work, retrieval, memories,
  domains/projects and activity. Existing module UIs retain their streaming
  and recovery behavior with one embedded theme and project context.
- Project import wires all four modules and preserves code/knowledge paths;
  domains and confirmed memories add shared scopes without moving knowledge.
- The vendored knowledge-engine owns journal consumption, isolated analysis,
  staging promotion and retrieval. Per-project FIFO and two concurrent projects
  persist across recovery; promotion and indexing have separate failure states.
- Pin the validated module releases: Workbench 0.13.0, vector-hub 1.0.7,
  event-bridge console 0.7.0 and vendored knowledge-engine 0.1.0.
  Runtime file hashes are verified before release, not resolved from `latest`.
- Web-only release. No new Windows installer or desktop auto-update delivery.
  Regression uses controlled model/embedding doubles; real-model and real-index
  smoke tests are reported separately. Remaining fault combinations are not
  represented as a completed stability certification.

## [4.7.0] - 2026-09-21

- All four embedded module dependencies (`claude-ai-workbench`,
  `@sanqianx/vector-hub`, `@sanqianx/ai-coding-event-bridge-console`, plus the
  `@sanqianx/ai-coding-event-bridge` consumer inside the shell) are now pinned
  to `latest`, so a fresh `npm install` pulls whatever the upstream modules
  ship instead of lagging behind the project's npm releases. The legacy
  `@sanqianx/ai-coding-event-bridge` package — which used to be the engine
  library — is deprecated on npm and removed from this project's dependencies;
  its capture engine now ships inside `@sanqianx/ai-coding-event-bridge-console`
  at `src/bridge`, and the four production call sites (hook capture, requirement
  recorder, integration installer, bridge adapter) plus six tests were rewritten
  to import from there. The legacy package's every version carries a deprecation
  message pointing to the new entry.
- The package is published as `@sanqianx/project-knowledge` (moved from the
  unscoped `project-knowledge`); the unscoped name still resolves to the old
  versions for users who haven't migrated, but new installs land on the
  scoped package.

## [4.6.0] - 2026-09-21

- The three embedded module runtimes now ship as real npm dependencies instead
  of the `_modules/` committed snapshot: `claude-ai-workbench@0.4.1`,
  `@sanqianx/vector-hub@1.0.1` and
  `@sanqianx/ai-coding-event-bridge-console@0.4.0` (bringing
  `@sanqianx/ai-coding-event-bridge@0.4.0` transitively). The `_modules/`
  directory, its vendor script and the tarball entry are removed.
- Why it matters: the snapshot lagged the source repo — npm consumers missed
  the codex resident-bridge Windows fix (per-turn process respawns made every
  turn 5-20s), claude failure-reason surfacing, `/system/doctor` diagnostics
  and the folder-picker foreground/centering fixes. Module upgrades are now a
  one-line version bump verified by `npm ci`, with no manual snapshot step.
- `module-bridge` resolves each runtime entry through `require.resolve` from
  the installed packages (same supervised spawn, reuse and env-override
  contract as before); the `NODE_PATH` stitching is gone. `release:verify` no
  longer gates on the vendored snapshot.

## [4.5.0] - 2026-09-21

- The embedded Agent Terminal's settings view gains a 会话捕获 (capture) tab.
  Terminal conversations remain exempt from Development Conversation capture by
  default — the terminal is internal AI runtime, not the developer's CLI
  record. Flipping the toggle persists the scope, applies it to the runner
  immediately, and marks only NEW terminal sessions with
  `AI_CODING_EVENT_BRIDGE_CAPTURE=1`, so they reach the Bridge journal and the
  会话浏览 explorer like any CLI tool conversation. Existing sessions are
  unaffected, and nothing changes for standalone terminals that never touch
  the toggle. Ships the updated vendored Agent Terminal runtime.

## [4.4.0] - 2026-09-21

- The ai-coding-event-bridge conversation console joins the Agent Terminal and
  vector-hub as the third embedded Control Center module. The vendored runtime
  (console 0.4.0 + its core) ships inside the npm package and starts with the
  shell on 127.0.0.1:8790; the console's dependency on
  `@sanqianx/ai-coding-event-bridge` resolves from a node_modules directory
  vendored inside the console package, so the host package's own older npm
  dependency can never shadow it. The global `node_modules/` gitignore rule
  carries a negation for that directory, and `vendor:modules --check` now
  verifies the runtime is present and git-tracked — the 4.3.0 "runtime missing
  from the tarball" incident class cannot recur for this module either.
- Module integration follows the established contract: same-origin reverse
  proxy under `/api/eventbridge/`, supervised spawn with reuse of an already
  listening standalone console (`KB_EVENTBRIDGE_COMMAND` override,
  `AI_CODING_EVENT_BRIDGE_HOME` passthrough so the explorer shows the same
  journal the in-process BridgeAdapter writes), idempotent import-time
  registration keyed by Git work tree path using the recommended
  `<knowledge>/dev-conversations` store, removal that keeps journals and sealed
  commit documents, aggregated sidebar projection and module health.
- The shell UI gains the 会话浏览 view (connect probe, 独立打开 link, per-project
  桥 badge, import/remove copy) — and the conversation explorer itself learned
  the `kb:sidebar` embed protocol (`?embed=1`, `kb:ready` announcement,
  loopback-only origins), so its project sidebar folds via the ▤ control exactly
  like the terminal and vector-hub embeds. Standalone console opens are
  unaffected.

## [4.3.1] - 2026-09-20

- The 4.3.0 npm package could never start the vector-hub module: the global
  `dist/` gitignore rule kept the vendored runtime
  (`_modules/vectorhub/dist/`, 25 files) out of git, so the CI-packed tarball
  shipped without `bin.js` and every fresh install logged "Vendored vector-hub
  runtime not present". The runtime is committed now, and `release:verify`
  gained a vendored-modules gate that fails when a required runtime file is
  missing from disk or not tracked by git — the check that was previously
  wired into nothing.
- The Control Center's embedded Agent Terminal linked to no project on first
  load. The shell sends `kb:select-project` 150ms after `kb:ready`, but the
  terminal loads its project list only after health + agent discovery, so the
  one-shot selection landed on an empty list: the linkage chip stuck on
  "未登记" and the embed had no project selected, making it impossible to open
  a terminal from the shell. The terminal now re-announces `kb:ready` once its
  projects are loaded, and the shell retries a failed linkage with backoff.
- Module status probing no longer reports a false "未检测到 … 界面将显示为
  空白" forever: cold-starting module services are re-probed with backoff
  (up to 10 attempts) before the status is marked down, and the top bar
  终端/检索 indicator updates when a late probe succeeds.

## [4.3.0] - 2026-09-20

- The Agent Terminal and vector-hub module services now ship inside the npm
  package and start with the shell. `npm install -g project-knowledge` is
  self-contained: the Control Center, the embedded terminal (:5760) and the
  vector-hub console (:8787) all come up together on a fresh machine — no
  sibling checkouts required. KB_MODULES_AUTOSTART=0 disables spawning;
  a service already listening on its URL is never double-spawned, so dev
  machines running standalone module instances are unaffected. vector-hub
  needs Node >= 22 — on older runtimes the shell skips spawning it and logs
  a warning. Also fixed a latent spawn bug: quoted paths in module commands
  reached node with the quotes embedded, which crash-looped the (previously
  default-off) autostart path.

## [4.2.20] - 2026-09-20

- Startup no longer relocates legacy v4.1.x package-root runtime data. This is
  a fresh knowledge-base system by decision: old data under the npm package
  dir is ignored, not migrated. Previously a conflict between stale
  package-root files and the user data dir aborted startup with "Legacy
  runtime relocation failed", bricking machines whose install carried
  v4.1.x-era files.

## [4.2.19] - 2026-09-20

- Background launch is diagnosable and no longer lies about the URL. The
  detached child's stdout/stderr now append to `<data-dir>/launcher.log`, so
  port fallbacks ("Port 5757 was busy, using 5758 instead") and startup
  failures are visible after the fact instead of being silently discarded
  (`stdio: 'ignore'`). The parent no longer prints a guessed URL or races a
  browser open 1.2s after spawn — the child opens the browser itself once it
  is actually listening, with the real port. The free-port probe timeout went
  1s → 3s to survive slow listen() under antivirus/cold-cache load (a false
  "busy" previously cascaded into "No free port found").

## [4.2.18] - 2026-09-20

- Module-embed shell (T0-T4 of docs/ui-integration-repair-plan.md): the Control
  Center UI now embeds the Agent Terminal (:5760) and vector-hub console
  (:8787) as original UIs behind a same-origin proxy (`/api/terminal/*`,
  `/api/vectorhub/*`). Project import registers both modules (wiring table in
  project state); the sidebar aggregates module registrations with per-project
  session history (kb:list-sessions / kb:open-session) — session lifecycle
  (archive/restore) belongs to the terminal module only, the shell keeps a
  read-only projection; per-module sidebar fold toggles on the nav buttons
  (kb:sidebar); project selection drives both modules (kb:select-project)
  with live linkage chips.
  Settings drawer is now 开发对话/日志 only (model settings live in the
  terminal UI). Module removal keeps local knowledge and terminal session
  records (upstream `removeProject?keepSessions=1`). Optional module service
  supervision behind `KB_MODULES_AUTOSTART=1`. Old workbench chat panel and
  its UI tests retired; full suite 115/115 green.

## [4.2.17] - 2026-08-25

- Recognized a healthy Project Knowledge fan-out nested inside Codex Desktop's
  computer-use `--previous-notify` wrapper. Integration status and one-click
  repair no longer report a false third-party conflict or attempt to wrap the
  notifier again.

## [4.2.16] - 2026-08-25

- Upgraded AI Coding Event Bridge to 0.1.2 so one Codex task can be captured
  across every continuation rollout. Existing single-file cursors migrate in
  place without replaying consumed history, and real nested turn identities
  keep commentary and final responses attached to the correct user prompt.
- Added a joint Codex / Claude Code / OpenCode restart-and-recovery gate that
  verifies durable capture, control-message exclusion, exact workspace
  attribution, turn grouping, and duplicate-notification idempotency.
- Kept Windows CDP failure tests fast and reliable by restricting detached
  profile cleanup to actual Chrome/Edge launchers.

## [4.2.15] - 2026-08-25

- Repaired Codex Development Conversation turns without rewriting durable
  history: generated control/context records are excluded, orphan assistant
  responses are projected onto the correct user turn within the same session,
  and stale open-turn facts no longer duplicate commit associations.
- Removed synthetic empty-user and pending-assistant UI messages, with focused
  projection, binding, API, and real-history regression coverage.

## [4.2.14] - 2026-08-25

- Recovered commit analysis safely after a server restart by making leftover
  claims terminal without running startup analysis or replaying historical or
  offline commits; the next explicit Git Hook event processes only its own SHA.
- Restored v4.1.21 Claude Workbench history through the migrated project's
  legacy slug while preserving the original session files and preferring the
  canonical runtime record on duplicate session IDs.
- Restored historical session selection and live Commit automation visibility
  in the Claude Code UI, including prompts, thinking, tools, permissions,
  retries, results, stop controls, and real browser regression coverage.

## [4.2.13] - 2026-08-25

- Restored the globally installed web UI by including `ui/i18n.js` in the
  npm package; a missing or incomplete localization runtime can no longer
  abort project, AI profile, Knowledge Root, and conversation loading.
- Added package-asset closure validation plus a real
  `npm pack -> npm install -> server -> Chrome` release smoke test, so CI
  rejects tarballs whose UI differs from the tested source tree.

## [4.2.9] - 2026-08-24

- Made persisted UI-language selection fully reliable across page reloads and
  slower browser runners: translated labels now re-render, and the document
  language is initialized from the saved preference.

## [4.2.8] - 2026-08-24

- Fixed release metadata drift by deriving plugin manifests, marketplace
  metadata, MCP package pins, and both lockfiles from the root package
  version during the standard npm version lifecycle.
- Added release and tag-version guards to CI and the npm publishing workflow,
  so a mismatched release is rejected before packaging or publishing.
- Stabilized Windows browser E2E tests by handling Chrome launcher detachment
  and cleaning every test-specific Chrome process by its isolated profile.

## [4.2.7] - 2026-08-24

- Made runtime data migration fail closed: existing legacy data is now
  discovered and relocated safely, migration failures prevent startup,
  and settings-only legacy data is preserved instead of being treated as
  a fresh install.
- Restricted Knowledge Analysis to explicit post-commit hook events.
  Startup, bridge synchronization, historical catch-up, and offline
  commits no longer trigger implicit analysis.
- Preserved conversation and commit-boundary facts across offline periods
  without allowing those facts to contaminate a later online commit.

## [4.2.6] - 2026-08-20

- Hotfix for the v4.2.5 commit-reconciler regression: the post-batch
  re-scan was unconditionally writing `analysis.status='idle'` even
  after a successful batch of commits, clobbering the
  `'state.advanced'` value that `advanceState()` had just set. The CI
  suite surfaced this on a fast runner where the test's state read
  raced ahead of the trailing re-scan; on slower machines the bug
  passed silently. runSweep() now only marks `'idle'` when this call
  never processed any commits, leaving a freshly-promoted batch's
  `state.advanced` visible to the UI.
- Bumped `plugins/project-knowledge/.mcp.json` from
  `project-knowledge@4.2.4` to `project-knowledge@4.2.6` so the
  integration-adapters MCP-pin assertion matches the package version.
  (The v4.2.5 release had bumped everything except this MCP pin.)

105 root + 2 desktop tests pass.

## [4.2.5] - 2026-08-20

- Restored the v4.1.22 → v4.2.x product contract that the recent
  refactor had broken. The shared ` `resolveEffectiveAiProfile` resolver
  is the single source of truth for "which AI profile does this project
  use right now" (project → default → first-usable → AI_PROFILE_REQUIRED),
  and the Workbench / analyzer / CommitReconciler paths no longer
  carry their own drift-prone fallback logic.
- Hook runtime: post-commit hooks now prefix `ELECTRON_RUN_AS_NODE=1`
  in the shell body so a packaged Desktop install no longer tries to
  launch the Electron GUI from a Git hook invocation. Node ignores the
  env var so CLI installs are unaffected.
- Hook migration state machine: a missing legacy hook is no longer
  silently marked migrationVersion=2. The new state machine only
  advances migrationVersion when install + readback verify succeed,
  persists third-party conflicts in state.hook.lastConflict for UI
  consumption, and reports status=verified|conflict|pending|failed per
  project.
- Hook health API: GET /api/projects/:id/hook-status and POST
  /api/projects/:id/hook-repair expose every required field
  (installed / managed / managedVersion / runtimeTarget / lastVerifiedAt
  / conflict / reason / repairAvailable) and refuse to overwrite
  third-party hooks.
- Import UX: a new preflight endpoint and UI flow (Desktop folder
  picker, knowledge language selector, AI profile selector, optional
  Team Knowledge binding, per-problem action hints, auto preflight on
  every input change, Import button stays disabled until ready=true)
  replace the path-only dialog.
- Knowledge language control: import + per-project PATCH both accept
  knowledgeLanguage; changing it affects only future generated
  knowledge, never historical files.
- Project Goal editor: GET/PUT /api/projects/:id/goal atomically reads
  and writes the project's GOAL.md, scoped to its own knowledgePath.
- UI language toggle (zh-CN / en-US) persists in localStorage and
  re-renders the most-visible labels without a reload.
- P0 E2E gate proves the four primary contract scenarios (fresh /
  legacy / offline / no-conversation) against the live server.
  105 root + 2 desktop tests pass; the G00–G08 acceptance gates are
  green.

## [4.2.4] - 2026-08-20

- Fixed the Bridge consumer never receiving connector wake-ups on a fresh
  install: `BridgeConsumerService.start(notifyUrl)` ignored its argument, so
  the `project-knowledge` consumer registered with empty metadata. Captured
  conversations piled up in the journal until the next server restart instead
  of appearing in Development Conversation immediately. The wake-up URL now
  lands in the consumer registration and drains fire per event.
- Projects imported before v4.2.3 (no canonical `repo-identity/v1`) are
  upgraded automatically: on the first consumer drain after updating, each
  legacy project with an existing repository path gets its workspace identity
  resolved and persisted, its conversation baseline established, and its
  external conversations start projecting — no manual migration step. A
  workspace already claimed by another project is never written twice.
- The Bridge dependency now resolves to `@sanqianx/ai-coding-event-bridge`
  0.1.1, which accepts Claude Code's real `hook_event_name` payload field
  (previously such payloads were misrouted to the Codex connector and lost as
  capture gaps).

## [4.2.3] - 2026-08-20

- Development Conversation now captures real external Claude Code / Codex /
  OpenCode sessions through `ai-coding-event-bridge` (repo-identity/v1 with
  workspaceId as the primary key, durable Bridge-owned turn identity, and
  exact-workspace project matching — unimported workspaces are skipped and
  ACKed, never written into another project).
- The internal Workbench capture path was removed: sending a Workbench chat
  message no longer records requirements or conversation events (explicit
  `record_requirement` still works), every internal SDK session runs with
  `AI_CODING_EVENT_BRIDGE_CAPTURE=0`, and legacy embedded Workbench pairs are
  excluded from presentation and new commit binding via
  `conversation-exclusions/v1` without rewriting history.
- Commit conversation snapshots are frozen strictly after
  append-boundary -> drainThrough: no event beyond `boundaryEndCursor`
  (assistant replies included) can enter a snapshot, and imports establish a
  conversation baseline so pre-import history is never backfilled.
- One Integration Setup action installs Knowledge Integration and Development
  Capture for Claude Code / Codex / OpenCode with separate status reporting,
  third-party config preservation, Codex notify conflict detection, and a
  host-level Bridge consumer that survives per-connector uninstalls; new
  `/api/bridge/*` and `/api/integrations/*` endpoints expose capture health.
- Windows CI browser tests now fail fast: CDP launch failures clean up the
  spawned browser tree and profile directory, report exit/stderr diagnostics,
  use a dynamically discovered DevTools port with per-request timeouts, and
  the test runner reports `TIMEOUT` explicitly under a configurable budget
  (`PK_TEST_TIMEOUT_MS`, default 90s) instead of hanging for 300 seconds.

## [4.2.2] - 2026-08-19

- Rebuilt the web Control Center visual layer to faithfully match the v13
  reference design (`project-knowledge-base-faithful-repair-ui-v10.html`):
  sidebar brand block with the knowledge root path, multi-line project cards
  (name, id, repository path, status dot) with right-click removal, the
  in-main-area header, full-height Workbench panel with chat bubbles, tool
  cards, circular send button and composer toolbar, the reference design
  tokens including the complete dark theme, and responsive breakpoints.
- Restored the reference Settings drawer structure with separate AI model
  editing (add/save profiles via the API), project model assignment,
  knowledge relations, mature development-conversation turn cards with
  commit labels, and the V7 run-records list geometry.
- Import view now shows the reference split layout with a post-import
  placement preview; UI contract tests were updated to the reference DOM.

## [4.2.1] - 2026-08-19

- Fixed the legacy layout migration failing with `Legacy migration source
  JSON is corrupt` (and the server refusing to start) when any legacy source
  file carries a UTF-8 BOM, which PowerShell and several editors commonly
  write. BOM-prefixed sources are now parsed normally.

## [4.2.0] - 2026-08-19

- Completed the v13 refactor: conversation capture contracts, atomic Bridge
  commit boundaries with capture-gap persistence, and frozen
  `CommitConversationSnapshot` binding so post-commit prompts never bind to
  old commits and claims freeze their analyzer evidence.
- Replaced `patch:null` handling for large diffs with an exact, hash-verified
  patch chunk evidence bundle; commit analysis now carries frozen evidence,
  retrieval, and conversation manifests end to end.
- Unified user search and commit context selection into one
  `KnowledgeRetrievalService` (hybrid recall, deterministic rerank, chunk
  budgets) with an index source manifest and a Markdown delta overlay so
  fresh knowledge is visible while the derived index is dirty.
- Logging is now permanent per-day JSONL under `logs/system` and
  `logs/projects/<id>` with reverse-chunk cursors, SSE streaming without
  gaps, and immutable capture policy (no retention/capacity settings).
- Background work registers per operation with one root `operationId`
  propagated across HTTP, Hook, startup, and reconciler logs, and shutdown
  drains every registered task.
- Project delete is transactional with a journal, tombstone, and per-stage
  recovery; migration no longer converts legacy logging knobs into settings.
- Restored the full Control Center web shell (Workbench, Import, Settings)
  with a mature run-records log view and a read-only development-conversation
  page driven by frozen commit snapshots; logs left the standalone console.
- Added non-release CI (Linux Node 18/24, Windows Node 24) for every push;
  desktop packaging validation is paused for this web-only cycle.

## [4.1.23] - 2026-08-17

- Replaced legacy whole-registry project state with schema-v2 settings, a
  minimal project registry, stable per-project config/state, and locked
  requirement JSONL records under one canonical `StorageLayout`.
- Reduced knowledge analysis to the managed post-commit Hook and startup
  recovery, both routed through one per-project reconciler and one Commit
  prompt. Import now establishes a baseline without AI or placeholder files.
- Added manifest-validated AI staging, journaled Markdown promotion, crash
  recovery, dirty-index semantics, and a single serialized `IndexService` for
  incremental writes and atomic full rebuilds.
- Rebuilt logging around six-level `log/v2` JSONL records, recursive secret
  redaction, daily/size rotation, retention/capacity cleanup, cursor queries,
  exports, health state, and orphaned-operation detection.
- Replaced the duplicate dashboard implementations with one responsive
  light/dark logging console, including operation flows, structured error
  details, pause/refresh, filtering, cursor pagination, and export.
- Unified server, CLI, MCP, Hook, index, and project path resolution. Read-only
  knowledge search falls back to scoped Markdown when the derived index is
  dirty or unavailable.
- Added staged `layout-v2` migration with centralized recovery backups,
  source/hash validation, last-step completion, fault recovery, and preservation
  of legacy paths, secrets, Commit pointers, indexes, and logs.
- Hardened the API by removing wildcard CORS, raw-file access, generic project
  replacement, manual Hook/analysis routes, and stack responses; non-loopback
  binding now requires authentication and Origin validation.
- Removed CLAUDE.md management, the second automation queue, configurable log
  and index locations, legacy direct database writers, and unused Vue/Tailwind
  browser runtimes.
- Added Windows end-to-end coverage for online Hook processing, offline Commit
  catch-up, requirement binding, promotion/index completion, structured log
  chains, paths with spaces/non-ASCII text, and immediate recovery of locks
  owned by a crashed process.
- Hardened release packaging by explicitly mirroring core runtime dependencies
  into the Electron app and allowlisting shipped documentation, preventing
  local review artifacts from leaking into npm or desktop packages.

## [4.1.22] - 2026-07-27

- Added a read-only `project-knowledge-mcp` server for OpenCode, Codex, and
  other MCP-compatible coding agents. It resolves the current Git project,
  exposes scoped search/ask/get/history tools, and includes the search-first
  workflow without depending on `CLAUDE.md`.
- Added a safe keyword-search fallback for legacy Markdown knowledge bases and
  kept routine knowledge writes exclusively in post-commit automation.
- Added a shared Claude Code/Codex plugin with MCP configuration and a
  search-first `project-knowledge` Skill, plus a native Claude marketplace and
  Codex marketplace manifest.
- Added an OpenCode adapter and a universal, idempotent integration manager for
  installation, updates, removal, dry-runs, and status checks across Claude
  Code, OpenCode, and Codex.

## [4.1.21] - 2026-07-27

- Fixed Windows desktop Claude sessions failing with “executable exists but
  failed to launch” when a global Claude Code installation exposes `cli.js`
  but `node` is unavailable in the desktop process PATH. JavaScript Claude
  entry points now use the application's own Node/Electron runtime.
- Added slow-backend and packaged-client regressions covering desktop startup
  readiness and Claude script launch through the installed Windows executable.

## [4.1.20] - 2026-07-27

- Rebuilt the daily workspace around Claude Code while keeping GitHub/Gitea
  sign-in, project import, AI setup, project knowledge relations, knowledge
  storage, embedding model setup, logs, and desktop updates available from one
  settings drawer.
- Moved project removal to a right-click project-list action with confirmation.
  Projects with a running Claude session or queued automation task now cannot
  be removed.

## [4.1.19] - 2026-07-24

- Stabilized release tests: expected EventSource cancellation during a page
  reload is no longer treated as a failed request, and the Windows CLAUDE.md
  refresh test no longer removes a just-used temporary server directory.

## [4.1.18] - 2026-07-23

- Simplified the daily workspace into a full-width Claude Code interface.
- Removed the project-supervision summary, pending-commit and issue panels,
  dashboard status/goal cards, and manual automation preview/simulation UI.

## [4.1.17] - 2026-07-23

- Rebuilt commit-triggered knowledge automation around persistent per-commit
  state, ordered recovery, and exactly one AI task per Git commit.
- Removed manual draft review, auto-apply controls, and scheduled-task paths;
  generated knowledge is now written directly through the automated pipeline.

## [4.1.16] - 2026-07-22

- Fixed the desktop client timing out / hanging on the loading screen for large
  knowledge bases (many projects, multi-GB DB) while the web dashboard opened
  fine. Root cause was several compounding issues:
  - Desktop startup probe was too impatient: raised the per-request `/api/state`
    timeout (1.5 s → 30 s) and the overall backend-ready budgets (owned backend
    45 s → 180 s, existing backend 20 s → 60 s) so it waits like a browser does.
  - Server startup no longer blocks the event loop: the CLAUDE.md audit and
    orphaned-run cleanup now run in `setImmediate`, so `/api/state` can answer
    immediately after `listen()`.
  - `getScheduleInfo()` (which spawns `schtasks`) is now cached for 5 s so
    repeated `/api/state` hits don't each pay process-spawn latency.
  - `isProcessAlive` now treats `EPERM` as alive, so a running backend's
    runtime-endpoint file is no longer deleted (and a duplicate cold-started)
    when the desktop and CLI run at different privilege levels on Windows.
  - The dashboard now retries the initial connection every 3 s until it first
    succeeds, instead of waiting up to 60 s, so a slow-starting backend no
    longer leaves the page spinning.
- Stopped the knowledge-storage relocation from logging
  `target ... is not empty` on every startup: relocation is now skipped (with a
  single warning) when the configured storage directory already holds unrelated
  content, and the existing storage location keeps being used.

## [4.1.15] - 2026-07-21

- Replaced the dashboard's fixed-interval polling with a server-sent-events
  (SSE) push model. The backend now emits a `state/changed` event over a new
  `/api/state-stream` channel whenever project state is written or a job
  starts/finishes, and the frontend refreshes only in response (300 ms
  debounced). A slow 60 s poll remains as a fallback. Result: changes such as
  the sidebar pending count and summary cards update within ~1-2 s of the
  per-commit analysis cycle, while an idle dashboard makes almost no requests
  instead of hitting the server every 5 s.

## [4.1.14] - 2026-07-21

- Fixed `runCommitAnalysis` to mutate the projects map entry directly
  (`projects[slug].lastAnalyzedCommit`) instead of a copy. The v4.1.11
  one-by-one refactor accepted `project = { slug, ...projects[slug],
  kbPath }`, so `project.lastAnalyzedCommit = ...` mutated a throwaway
  copy and the `writeProjects` callback persisted the unchanged value.
  Symptom: the "待分析" count never decreases after analysis; the
  pending count appears stuck or oscillates between runs because the
  scan counter and the manual analysis counter diverge.

## [4.1.13] - 2026-07-21

- Bumped the GitHub OAuth HTTP timeout from 20s to 30s in
  `requestJson` and `requestFormJson` (github-team-store.js) and made
  the timeout error message actionable: it now names the host that
  failed and suggests using a Personal Access Token as a workaround
  when GitHub is unreachable from the host network.

## [4.1.12] - 2026-07-21

- Hid the "Runs / Drafts" sidebar nav entry. All registered projects
  use `knowledgeMode: autoApply` so manual review is not part of the
  workflow; the runs view itself is preserved for programmatic access
  (uncomment the one line in `navItems` to restore the button).

## [4.1.11] - 2026-07-21

- Refactored `runCommitAnalysis` from batch to one-by-one: each pending
  commit now gets its own run record and its own draft, analyzed in
  chronological order (FIFO). After every successful single-commit
  run, `project.lastAnalyzedCommit` advances to that commit's hash so
  the "待分析" count drops by one per analysis, matching the UI label.
  Previously a 10-commit batch produced 1 run + 10 drafts and the
  pending count did not decrease until the user clicked Apply (which
  could also advance the checkpoint past commits the user had not
  actually applied drafts for).

## [4.1.10] - 2026-07-21

- Made startup-recovery's staging copy (`prepareKnowledgeWorkspace`) and
  Claude-executable lookup (`findClaudeExecutableForSdk`) asynchronous
  so the server's HTTP handlers (notably `/api/state`) stay responsive
  while pending-commit workers are being dispatched. Previously the
  desktop client would time out with `backend request timed out` when
  several projects had pending commits on startup, because the sync
  `fs.cpSync` and `spawnSync` calls were freezing the event loop for
  several seconds during `/api/state` polling.

## [4.1.9] - 2026-07-21

- Refused to import or upsert a project whose `kbPath` resolves to the
  same directory as `gitPath` / `localPath`. Writing the knowledge base
  inside the source tree pollutes the repo (and trips Windows symlink
  errors in the staging workspace), so both entry points now return 400.

## [4.1.8] - 2026-07-21

- Stopped the post-commit automation worker from being auto-paused when a
  user aborts the Claude session in the terminal. Pending commits queued
  before the abort are now picked up again on the next desktop launch.

## [4.1.7] - 2026-07-19

- Restored GitHub and Gitea login in the Windows desktop client through an
  acknowledged Electron bridge that opens OAuth pages in the system browser.
  Browser launch failures are now reported immediately instead of appearing
  later as an authorization timeout.
- Added support for HTTP authorization URLs used by private, intranet Gitea
  installations while continuing to reject local-file and script URLs at the
  desktop security boundary.
- Forwarded Electron's Windows system-proxy resolution to the backend and made
  GitHub OAuth plus remote repository discovery proxy-aware, while preserving
  loopback and `NO_PROXY` bypasses for private Gitea installations.
- Verified the full team-knowledge path after desktop migration: GitHub device
  authorization, Gitea callback/token persistence, remote repository scanning,
  manifest discovery, cached store loading, and team knowledge-base binding.
- Added desktop bridge/security regressions and an end-to-end Gitea OAuth plus
  remote team-store discovery test.

## [4.1.6] - 2026-07-19

- Replaced overlapping post-commit batches with a single per-project worker
  that treats Git history as the durable queue. Live hooks and desktop startup
  recovery now use the same path and process exactly one commit at a time,
  strictly from oldest to newest.
- Preserved the original knowledge contract: every analyzed commit must create
  an independent `changes/` Markdown record containing its full hash, including
  test-only, documentation, and infrastructure commits.
- Added transactional knowledge workspaces. Claude edits a temporary KB copy;
  validated Markdown is applied to the live KB only after the session succeeds,
  and LanceDB must finish before `lastAnalyzedCommit` advances.
- Added resumable vector finalization and automatic startup recovery. Index
  failures retry without rerunning Claude or duplicating Markdown, while an
  interrupted desktop session resumes from the oldest unfinished commit.
- Made Stop pause the project's automatic commit worker, discard uncommitted
  staged knowledge, and prevent queued work from immediately restarting. The
  Claude Code UI now provides a dedicated Resume automatic analysis action.
- Added end-to-end regressions for duplicate Hook delivery, strict commit order,
  per-commit changes records, staged Markdown, abort behavior, and vector-index
  recovery. The complete core suite now contains 53 passing test files.

## [4.1.5] - 2026-07-19

- Added a desktop-client card in Settings that always shows the installed
  application version and provides Check for updates / Restart and install
  actions without opening a browser.
- Integrated Electron's Squirrel updater with a stable GitHub Latest Release
  feed. Release automation now uploads `RELEASES` and the full `.nupkg` beside
  the installer so future desktop versions download and install in-app.
- Hardened the PowerShell folder-picker fallback: scripts are unpacked from the
  desktop ASAR, stdout uses UTF-8, and only an existing absolute directory can
  be returned. PowerShell banners and error text can never populate a path
  field.
- Added updater lifecycle and folder-output regressions, bringing the complete
  core suite to 52 passing test files while retaining the native Electron
  folder dialog introduced in 4.1.4.

## [4.1.4] - 2026-07-19

- Fixed Windows Claude Code discovery so extensionless npm shell shims and
  command wrappers are never passed to the Agent SDK. The resolver now prefers
  the installed package's native `bin/claude.exe` and retains `cli.js` only as
  a legacy fallback.
- Changed the post-commit Hook endpoint to acknowledge valid events with HTTP
  202 before commit inspection and Claude startup. Dispatch continues in the
  background, while the Hook accepts every successful 2xx response instead of
  recording a false timeout/error after a run was already created.
- Restored both desktop directory-selection flows with a narrow Electron IPC
  bridge and native directory dialog. Project import and Team Knowledge folder
  selection no longer execute a PowerShell script from inside the packaged
  ASAR or mistake PowerShell banner text for a selected path.

## [4.1.3] - 2026-07-19

- Removed the bundled 218 MiB Claude Code executable from the Windows desktop
  application. The small Agent SDK control layer now discovers the user's
  installed Claude Code through `CLAUDE_CODE_EXECPATH`, `PATH`, or the npm
  global installation and reports a clear error without disabling knowledge
  management when Claude Code is unavailable.
- Removed LanceDB's unused optional embedding-provider stack and its duplicate
  Transformers.js 3.0.2 / ONNX Runtime 1.19.2 dependency tree while retaining
  the application's supported Transformers.js 3.8.1 embedding service.
- Pruned non-Windows and non-x64 ONNX binaries, browser-only ONNX Web runtimes,
  Transformers browser builds, source maps, and unused platform packages from
  the Windows x64 bundle.
- Added packaged runtime probes for LanceDB, Transformers.js, ONNX Runtime, and
  the real 512-dimensional `bge-small-zh-v1.5` embedding model, plus release
  size auditing that rejects bundled Claude binaries, duplicate runtimes, and
  oversized artifacts.
- Reduced the measured Windows installer from 476.0 MiB to 221.1 MiB and the
  installed application bundle from 1,491.1 MiB to 617.5 MiB without changing
  existing model caches, Markdown sources, LanceDB data, or storage paths.

## [4.1.2] - 2026-07-16

- Made the desktop dependency lock reproducible under the newer npm version on
  GitHub's Windows runner by explicitly locking the encoding compatibility
  dependency used by the packaging tree.
- Made the desktop release workflow fail immediately when a native npm command
  fails instead of allowing PowerShell to continue into a misleading later
  step.

## [4.1.1] - 2026-07-16

- Fixed Windows GitHub Actions browser discovery for the `windows-2025`
  runner by detecting system-level Chrome and Microsoft Edge installations.
- Restored the release gate for all three real-browser UI suites so the
  Windows desktop installer can be built, smoke-tested, and uploaded only
  after the complete 50-file core regression suite passes.

## [4.1.0] - 2026-07-16

- Added a Windows x64 Electron desktop application and Squirrel installer that
  reuse the existing configuration, configured knowledge root, model cache,
  Markdown sources, Team Knowledge Mode, and LanceDB without copying or
  re-vectorizing user data.
- Added single-instance and system-tray lifecycle behavior: closing the window
  keeps Git hooks available, while an explicit tray Quit stops only a backend
  owned by the desktop application.
- Added an atomic, local-only runtime endpoint record so CLI, desktop, and
  existing Git hooks discover the active fallback port dynamically and never
  open competing LanceDB writers.
- Made the desktop application safely attach to an already-running npm CLI and
  leave that external backend alive when the desktop window exits.
- Added hardened Electron navigation, context isolation, sandboxing, denied
  permission requests, bounded desktop backend logs, Squirrel lifecycle event
  handling, and explicit native-module ASAR unpacking.
- Added Windows release automation that runs all 50 core regression files,
  desktop unit tests, a packaged EXE/API smoke test, and packaged LanceDB native
  read/write tests before uploading the installer and SHA-256 to GitHub
  Releases. The existing npm provenance publish workflow remains unchanged.

## [4.0.4] - 2026-07-16

- Added a Settings-based Markdown knowledge health audit for every registered
  personal and team knowledge base, with per-project file size, deterministic
  fixes, structural errors, and semantic-review findings.
- Added safe batch or per-project optimization with retained backups under the
  configured knowledge root, atomic writes, formatting repair, compact index
  regeneration, and automatic LanceDB refresh for migrated projects.
- Reduced generated change indexes to the latest 40 entries with bounded cells
  and generated-file markers; a real 125 KiB legacy index now rebuilds to about
  9 KiB without deleting its source change documents.
- Prevented background AI automation from writing `00-index.md`, injected
  mandatory in-place-update hygiene rules even for custom prompts, and rebuilt
  compatibility indexes after every successful automatic update.
- Preserved Team Knowledge Mode by de-duplicating shared physical KB paths
  during maintenance while refreshing every aliased vector space.
- Expanded the complete regression suite to 48 passing test files.

## [4.0.3] - 2026-07-15

- Added an embedding-model setup panel with one-click download and real
  inference verification, configurable Hugging Face endpoint/mirror, local
  model directory, offline mode, and copyable PowerShell environment-variable
  examples.
- Stop a migration batch before changing any project when the shared embedding
  model cannot load, instead of reporting the same model failure once for every
  project.
- Surface migration failures through a prominent settings panel, a one-time
  browser alert, detailed per-project errors, and direct retry actions.
- Persist model settings and verified download state while rejecting partial
  cache files or verification results from a different model configuration.
- Expanded the complete regression suite to 46 passing test files.

## [4.0.2] - 2026-07-15

- Store LanceDB, its maintenance metadata, and retained database backups under
  `<configured knowledge root>/.project-knowledge/` instead of a fixed app-data
  location.
- Automatically relocate v4.0.0/v4.0.1 databases on startup to the knowledge
  root already selected in Settings.
- Safely relocate and verify the database before saving a changed knowledge
  root, including cross-volume copies, target-conflict protection, and retained
  backup path rebasing.
- Display the effective vector database path directly below the Knowledge Store
  root setting.
- Expanded the complete regression suite to 45 passing test files, including
  real LanceDB startup and live root-change relocation tests.

## [4.0.1] - 2026-07-15

- Excluded generated `00-index.md` files from embedding and removed stale
  derived-index rows while retaining the Markdown files for legacy and Team
  Knowledge Mode compatibility.
- Replaced unbounded Tags and change lists in generated Markdown indexes with
  compact, capped navigation metadata; all module links remain available.
- Stopped running LanceDB compaction after every commit. Maintenance now runs
  only after bounded mutation thresholds and never rewrites the oversized
  v4.0.0 full-text index in place.
- Added a compact full-text schema that indexes `chunk_text` once with Chinese
  bigrams instead of storing and indexing a second full document copy.
- Added one-click, atomic database rebuilding with disk statistics, vector and
  keyword verification, optional retained backup, and manual rollback.
- Added upgrade and regression coverage for old v4.0.0 databases; the complete
  suite now contains 43 passing test files.

## [4.0.0] - 2026-07-15

- Added a local LanceDB knowledge store containing original text, metadata,
  and 512-dimensional `Xenova/bge-small-zh-v1.5` embeddings.
- Added incremental Markdown indexing with heading-aware chunks, content-hash
  skips, stale-chunk deletion, Chinese n-gram/BM25 search, and hybrid RRF.
- Added scoped `search`, `get`, `ask`, and `history` HTTP/CLI tools that return
  readable source text without exposing raw vectors.
- Added explicit, bidirectional, non-transitive related-project search scopes;
  writes remain restricted to each project's primary space.
- Preserved Team Knowledge Mode: Git remains the portable Markdown transport,
  stable team `kbId` values map to local spaces, and vectors stay local.
- Added resumable one-click migration for all legacy KBs with backups,
  verification probes, per-project atomic cutover, retry, and rollback.
- Centralized Claude Code instructions in one user-relative file and added a
  safe bulk refresh for all managed `CLAUDE.md` blocks independent of Hooks.
- Enforced development-time read-only KB access; post-commit automation owns
  routine updates and re-indexes migrated projects after successful runs.
- Added configurable mirrored/offline embedding model locations through
  `KB_EMBEDDING_REMOTE_HOST` and `KB_EMBEDDING_LOCAL_PATH`.
- Expanded the regression suite to 41 test files.

## [2.4.7] - 2026-07-01

- Initial public Apache-2.0 release of the local-first `project-knowledge`
  core.
- Includes the CLI, local dashboard, Git scanner, project registry,
  knowledge-base workflow, AI profile support, prompt registry, templates,
  and regression tests.
- Keeps runtime data, local project knowledge bases, API keys, generated AI
  drafts, logs, and local maintenance notes outside the public repository.
