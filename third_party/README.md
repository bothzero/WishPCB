# 依赖说明

工程写入只使用 EasyEDA 公开的 [easyeda-eprj3-skill](https://github.com/easyeda/easyeda-eprj3-skill) 1.7.3 的 scripts/lib 下三个 JavaScript 模块，按 MIT 许可原样随附 eprj3/LICENSE。该模块含示例空白图框及通用 PCB 初始化记录。为方便离线测试，运行期间无需 npm install。

需求解析、布局与走线路径、封装和符号定义、增量约束、故障注入和验收由本项目实现。按键资料见 [Omron B3F 产品图纸，第 4 页](https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf)，采用顶视图 1、2 同侧及 3、4 同侧。排针是 2.54 mm 单排通用模型，实装还需核对所选排针的引脚宽度。
