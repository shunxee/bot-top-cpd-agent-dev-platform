# CPD Agent 离线安装包

适用于 SLES 15 SP7 x86_64。对应源码提交 `1817d9c`，随包提供 Python 3.11.18、Pillow 11.3.0、PyYAML 6.0.3、Pandoc 3.14 和 OpenCode 1.19.6。

下载 `.part-aa`、`.part-ab` 和 `.sha256` 三个文件，放到同一目录。

```bash
archive=bot_and_top_cpd_agent_develop_platform-sles15sp7-x86_64.tar.gz
cat "$archive.part-aa" "$archive.part-ab" > "$archive" &&
  sha256sum -c "$archive.sha256" &&
  tar -xzf "$archive" &&
  cd bot_and_top_cpd_agent_develop_platform &&
  ./install.sh
```

安装程序会从包内 wheel 离线安装 Python 依赖。完整指南见压缩包内的 `INSTALLATION.md`。
