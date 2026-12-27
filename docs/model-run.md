# 宿主模型运行记录

2026 年 12 月 27 日，使用 Codex 宿主提供的 OpenAI GPT-6，执行仓库中的 wishpcb-agent 技能。宿主可辨识的模型版本为 GPT-6，未获得更细的部署版本号。代码基线为 2c100c6d5663e36791f2011addc2b6fbb9d7c557。运行环境为 Windows、Node.js 24.24.0、Python 3.13.0、EasyEDA Pro 4.1.140 离线版。

测试语句由开发者围绕该工程编写，存于 [请求清单](agent/requests.txt)。模型在开发会话内知道技能和示例，将三条请求分别写成 [新建](agent/01.json)、[扩列](agent/02.json) 和 [故障](agent/03.json) 的结构化输入，随后实际调用 CLI。此记录用于复现一次有示例的宿主工具调用，未做盲测。网页中文字模板的重复运行不计作额外模型测试。

## 复现实验

1. 在仓库根目录打开 Agent，指定使用 skills/wishpcb-agent/SKILL.md。按 requests.txt 的顺序每次发一条，把输出写到独立目录的同名 JSON，和本次模型输出比较字段和值。优先明确矛盾约束，不凭空推断元件或电源。
2. 回放本次已有模型文件使用下列命令。第三条通过测试的条件是实际返回 2。改用新模型时，将输入 JSON 换成它的输出，验收条件不变。

    node wishpcb/cli.js docs/agent/01.json out/agent01
    node wishpcb/cli.js docs/agent/02.json out/agent02 out/agent01
    node wishpcb/cli.js docs/agent/03.json out/agent03 out/agent02

3. 按根目录说明配置 EDA_CLI，在两套通过版本上分别执行。

    python wishpcb/native.py out/agent01 out/fromSkill01
    python wishpcb/native.py out/agent02 out/fromSkill02

## 结果

| 用例 | 预期 | 结果 |
|---|---|---|
| 01 | 4 键独立信号加地，2.54 mm 针排 | 返回 0，5 件、21 脚。原生 ERC 与 DRC 为空 |
| 02 | 原有 4 键、针排基准、26 段线不移动 | 返回 0，新增 SW5 与 SW6。保留 26 段，受影响网络 K5、K6、GND，原生 31 脚一致 |
| 03 | 阻断错误副本，保留 02 | 返回 2，SW3.1 原理图 K3，PCB GND。检测到异网重叠和地网分裂。只有错误报告 |

[原生网表、文件摘要及差异](validation.json) 对应这次实测。工程 UUID 和导出时间可能变化，跨运行对照以电气结果、旧位号与几何条件为准。没有调用其他模型厂商的 API。
