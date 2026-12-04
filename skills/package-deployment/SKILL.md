---
name: package-deployment
description: Prepare CPD release packages and reviewed deployment steps for the active upper and lower machine profile.
---

# 出包与部署

1. 读取项目真实的构建、版本和打包约定。检查目标 SLES 版本、架构及现场可用的依赖来源。
2. 使用仓库提供的构建入口，记录产物名称、版本、目标节点角色和 SHA-256 校验。确认现场依赖是否已包含在离线介质。
3. 按用户选择的环境整理节点顺序、部署前的备份、安装后的健康验证和回滚步骤。具体执行步骤以业务仓库及用户提供的资料为准。
4. 等待用户确认目标和变更窗口。远程命令通过工作台提供的交互式 SSH 会话由用户执行。
