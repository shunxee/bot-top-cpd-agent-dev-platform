---
name: cpd-development
description: Develop and verify CPD features using the configured CPD source and test projects.
---

# CPD 项目开发

1. 从工作区指令定位 CPD 项目、测试项目及 docs。查看项目现有约定和工作区状态，保留用户正在进行的修改。
2. 结合用户任务和设计文档，定位相近的业务代码及对应测试。在仓库规范下完成范围匹配的改动。
3. 使用业务项目已有的构建和测试入口。若联调依赖现场主机或缺失的依赖，将相关检查交给用户确认，并报告实际验证结果。
4. 使用工作台中用户所选的 profile 识别联调拓扑。SSH 连接在平台界面中由用户显式发起。
