# wish JLC · 从一句话画板到可验证的工程改版

用一句话做一块按键板。下一句加两颗键时，你能检查上一版的键位和走线是否真的留在原处。

#嘉立创EDA AI生态热身赛

方向为 AI Agent 赛道的许愿式硬件开发。面向学生、创客和需要反复改小板的工程师。第一版把范围收在独立接地按键板，以便把每一处变更说清楚。主控另接并提供上拉。无电池、电源模块和键盘扫描固件。

[立项目标和验收样例](docs/proposal.md) · [原生网表与改版证据](docs/validation.json) · [模型测试记录](docs/model-run.md)

项目沿用 WishPCB 仓库名和 wishpcb-agent 技能名，早期版本称为“愿板”。本项目由参赛者独立开发。

## 三分钟复现

本项目实测 Node.js 24.24.0。下载仓库并在仓库根目录打开终端。写入库随附，基础演示无需联网、安装 npm 包或配置模型密钥。请先运行测试。

    node tests/run.js
    node wishpcb/studio.js

在浏览器中打开终端显示的本机地址。按页面提示新建、加列、注入故障。每一步都实际运行生成器或检查器。输出在 out 下独立的 session 目录。重置演示会保留旧文件。回到终端按 Ctrl+C 停止。网页使用限定句式，板图是基于布局和读回数据的简图。编辑器里的原生文件可单独复查。

## 用模型提出需求

把 [wishpcb-agent](skills/wishpcb-agent/SKILL.md) 交给支持 Skill 的 Agent 宿主。在该仓库根目录让模型按技能约束读 [三条请求](docs/agent/requests.txt)，逐条生成意图 JSON，执行生成器并核对报告。宿主提供模型，仓库不存储 API 密钥。没有模型时，可直接回放 [此次宿主输出](docs/agent/01.json)。见 [模型与命令记录](docs/model-run.md)。

## 目标和验收

| 输入 | 应达到的结果 | 此次实测 |
|---|---|---|
| 两行两列独立按键，按下接地，排针 2.54 mm | 生成可编辑的两层小板、图页、BOM 与逐脚表 | 24 × 31.5 mm，5 件、21 脚、26 段线 |
| 右侧加一列，保留旧按键、网络和排针基准 | 保留 4 键、J1 第 1 脚位置及旧焊盘网络，新列接 K5 和 K6 | 36 × 31.5 mm，7 件、31 脚、39 段线，原 26 段全部保留 |
| 只在副本把 SW3 第 1 脚误接到 GND | 指明应接的 K3，阻止输出错误工程 | 返回码 2，只有 blocked.json。旧六键工程的文件散列未变化 |

    node wishpcb/cli.js examples/01-new.json out/start
    node wishpcb/cli.js examples/02-add.json out/next out/start
    node wishpcb/cli.js examples/03-fault.json out/negative out/next

第三条应报告 pin-net、clearance、open。一般输入或文件错误返回 1。目标目录必须是未使用的新名字。前两条会写出 WishKeys/WishKeys.eprj3、同目录下的图板、BOM.csv、pins.csv 和 review.json。打开工程时复制整个 WishKeys 文件夹。生成器会检测基线文件变化，拒绝把人工编辑静默覆盖。

## 用原生编辑器再验一次

另需 Python 3.10+ 与支持 CLI 的专业版。以下为 PowerShell 示例。将第一行改成实际路径。原生导出实测使用 EasyEDA Pro 4.1.140 离线模式，国内嘉立创 EDA 专业版 4.1.140 用于文件格式检查。不同版本的 CLI 和账号状态可能影响可用命令。

    $env:EDA_CLI = 'C:/EDA/easyeda-pro.exe'
    python wishpcb/native.py out/start out/export4
    python wishpcb/native.py out/next out/export6

程序先校验工程散列，在临时副本中打开 PCB 与原理图，等文档就绪后检查 DRC、ERC 及网表。输出 WishKeys.epro2、WishKeys.pdf、WishKeys_Gerber.zip 和 editor.json。只会关闭自身创建的工程会话。两个样例在实测编辑器中均为零 ERC、零 DRC。检查结果详见 [验证记录](docs/validation.json) 和 [开发手记](docs/iterations.md)。

## 能力范围

- 模型负责把需求写成严格意图并解释冲突。程序只接受两行两列、两行三列、由四键扩一列和一次指定故障。两种布局均采用 12 mm 键距、2.54 mm 单排插针、通孔焊盘及独立低有效接线。
- 扩列按可验证的基线重建，保留旧位号、唯一标识、位置、方向、锁定状态、引脚和线段。排针从五针扩成七针。输入是本工具上一版验收通过的目录，不支持任意第三方工程合并。
- 检查器按铜线宽度、圆形焊盘与通孔连接求连通分量，另查网表和锁定差异。两版异网几何间隙最小约 0.398 mm。未做实物制造、成本自动优化、任意多层自动布线或跨厂商模型兼容性验证。
- 生成的工程用于实验复核。请确认排针、按键实物方向、孔径以及工厂加工要求。格式写入库的来源和 MIT 许可见 [第三方依赖](third_party/README.md)。
