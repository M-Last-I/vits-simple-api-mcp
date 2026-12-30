# VITS Simple API Plugin

用于连接本地 [vits-simple-api](https://github.com/Artrajz/vits-simple-api) 服务的 Antigravity 插件，通过零依赖 Node.js stdio MCP 服务直接调用本地 VITS / W2V2-VITS / Bert-VITS2 / GPT-SoVITS 语音合成、SSML 多角色编排、小说阅读接口与音色转换，并支持**回复消息自动语音朗读开关**。

## 前置要求

1. 本地已启动 `vits-simple-api` 服务（默认地址 `http://127.0.0.1:23456`）。
2. 系统环境中可用 `node`（Node.js 18+）。

## 回复消息语音朗读开关

插件内置了 `Stop` 生命周期 Hook（`hooks.json` -> `scripts/stop-read-hook.mjs`），默认处于**关闭**状态（`auto-read.json` 中 `"enabled": false`）。开启后，每次对话回复结束时会自动提取回复正文（自动过滤代码块和 URL 链接），调用本地 `vits-simple-api` 合成并通过本机扬声器播放。

可以通过任意一种方式切换开关：

1. **在对话中直接让助手切换**（调用 `vits_auto_read_config` 工具）：
   - 「开启回复语音朗读」 / 「关闭语音朗读」 / 「切换语音朗读开关」
   - 「用说话人 ID 2（Bert-VITS2）来朗读回复」
   - 「停止当前语音播放」
2. **命令行快捷切换**：
   ```powershell
   node scripts/toggle-auto-read.mjs on      # 开启
   node scripts/toggle-auto-read.mjs off     # 关闭并停止当前播放
   node scripts/toggle-auto-read.mjs toggle  # 切换开关
   node scripts/toggle-auto-read.mjs status  # 查看当前配置
   ```
3. **直接编辑配置文件** `auto-read.json`（支持设置 `enabled`、`model_type`、`id`、`speaker`、`format`、`lang`、`preset`、`length`、`speed`、`max_chars`、`skip_code_blocks` 等）。

## 连接配置说明

编辑本插件目录下的 `mcp_config.json` 中的 `env` 字段即可自定义配置（`Stop` Hook 也会自动读取这里的 `VITS_API_URL` 与 `VITS_API_KEY`）：

```json
{
  "mcpServers": {
    "vits-simple-api": {
      "command": "node",
      "args": ["${PLUGIN_ROOT}/scripts/vits-mcp-server.mjs"],
      "env": {
        "VITS_API_URL": "http://127.0.0.1:23456",
        "VITS_API_KEY": "",
        "VITS_OUTPUT_DIR": ""
      }
    }
  }
}
```

- `VITS_API_URL`：本地或局域网 `vits-simple-api` 地址，默认 `http://127.0.0.1:23456`。
- `VITS_API_KEY`：如果 `config.yaml` 中开启了 `api_key_enabled: true`，在此填写对应的 API Key（会以 `X-API-KEY` 请求头发送）。
- `VITS_OUTPUT_DIR`：未指定 `output_path` 时的默认音频保存目录；留空则保存到系统临时目录下的 `vits-simple-api-output/`。

## 提供的 MCP 工具

- `vits_auto_read_config`：查看、开启、关闭、切换或更新回复自动朗读开关配置，以及停止当前播放
- `vits_play_audio`：播放本地音频文件或停止当前播放
- `vits_get_speakers`：获取 `/voice/speakers` 已加载模型与说话人列表（支持按模型类型与关键词过滤）
- `vits_get_default_params`：获取 `/voice/default_parameter` 默认参数及 GPT-SoVITS 预设
- `vits_check_speaker`：校验指定 `model_type` 与说话人 `id` 是否可用（`/voice/check`）
- `vits_synthesize`：调用 `/voice/vits`、`/voice/w2v2-vits`、`/voice/bert-vits2`、`/voice/gpt-sovits` 合成语音并保存文件（可选 `play: true` 立即播放）
- `vits_synthesize_ssml`：调用 `/voice/ssml` 解析 `<speak>` / `<voice>` / `<break>` 标签生成多角色语音
- `vits_reading`：调用 `/voice/reading` 区分引号内对话与旁白朗读文本
- `vits_voice_conversion`：调用 `/voice/conversion` 或 `/voice/hubert-vits` 进行音频音色转换
