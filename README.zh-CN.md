# promptcliff

**Claude Code 或 Codex 从哪一次请求开始没用上缓存？** promptcliff 读取本机已有的会话日志，把缓存命中率、输入长度和附近的工具调用画在同一条时间线上。

[English](README.md) · [计算方法](docs/METHODOLOGY.md) · [MIT](LICENSE)

装好 Node.js 22+ 和 npm，在仓库根目录运行

```sh
npm ci --ignore-scripts && node bin/promptcliff.js --html
```

打开 **promptcliff.html**，在 **Cache events** 里点一次跌落，再用方向键对照前后两次请求。扫描和看报告都可以离线完成。

![第 13 次请求的缓存命中率从 99.5% 跌到 0.6%，输入同时缩短了 52%](docs/preview-dashboard.png)

## 这 20 秒里发生了什么？

第 12 次请求从缓存读了 **349,675 个 token**，第 13 次只读了 **1,041 个**。附近有一次读文件操作，但更值得先查的是输入为什么突然短了 **52%**。当时有没有回退对话、压缩上下文，或者切换分支？

页面为什么写着**最多 0.80 美元**？因为这次请求里最多只有 166,179 个输入 token 可以拿来比较。按 API 标价算，全部命中和当前情况最多差这么多。订阅套餐的账单要另看。

图上会单独标出模型切换、已记录的上下文压缩和长时间停顿。想找反复读取的文件或过长的工具输出，展开 **Output hotspots**。想知道哪些日志没读到，展开 **Scan details**。

## 换一组数据试试

```sh
node bin/promptcliff.js --path test/data --html sample.html
node bin/promptcliff.js --full --json --redact
node bin/promptcliff.js --fix
```

- **本机没有日志**时，第一条命令可以跑仓库里的 [88 条脱敏记录](test/data/ORIGIN.md)。上图来自另一次规模更大的扫描。
- **想查更早的会话**时，用 `--full` 扫完整历史，或用 `--path` 指定文件或目录。默认最多读 40 个文件，每个取最后 8 MiB，总计最多 64 MiB。再次导出时请换个文件名。
- **构建日志太长**时，`--fix` 会打印两份可选的 Claude Code 配置。一份限制读取 `dist` 和 `coverage`，另一份截短过长的 Bash 输出。预览后按需复制。使用后者时，请把 `promptcliff` 放进 PATH，或在配置里填写完整命令路径。

## 怎么把结果发给别人？

完整报告可能显示文件名和会话短标签。点 **Share card** 可以只导出汇总图，支持 PNG 和 SVG。也可以运行 `node bin/promptcliff.js --redact --html card.html` 单独生成分享页。

![分享卡展示最大一次跌落和八次异常跌落的合计估算](docs/preview-share-card.png)

运行 `npm test` 可检查日志解析、估算和导出过滤。
