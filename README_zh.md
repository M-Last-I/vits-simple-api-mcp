# VITS Simple API Plugin

鐢ㄤ簬杩炴帴鏈湴 [vits-simple-api](https://github.com/Artrajz/vits-simple-api) 鏈嶅姟鐨?Antigravity 鎻掍欢锛岄€氳繃闆朵緷璧?Node.js stdio MCP 鏈嶅姟鐩存帴璋冪敤鏈湴 VITS / W2V2-VITS / Bert-VITS2 / GPT-SoVITS 璇煶鍚堟垚銆丼SML 澶氳鑹茬紪鎺掋€佸皬璇撮槄璇绘帴鍙ｄ笌闊宠壊杞崲锛屽苟鏀寔**鍥炲娑堟伅鑷姩璇煶鏈楄寮€鍏?*銆?
## 鍓嶇疆瑕佹眰

1. 鏈湴宸插惎鍔?`vits-simple-api` 鏈嶅姟锛堥粯璁ゅ湴鍧€ `http://127.0.0.1:23456`锛夈€?2. 绯荤粺鐜涓彲鐢?`node`锛圢ode.js 18+锛夈€?
## 鍥炲娑堟伅璇煶鏈楄寮€鍏?
鎻掍欢鍐呯疆浜?`Stop` 鐢熷懡鍛ㄦ湡 Hook锛坄hooks.json` -> `scripts/stop-read-hook.mjs`锛夛紝榛樿澶勪簬**鍏抽棴**鐘舵€侊紙`auto-read.json` 涓?`"enabled": false`锛夈€傚紑鍚悗锛屾瘡娆″璇濆洖澶嶇粨鏉熸椂浼氳嚜鍔ㄦ彁鍙栧洖澶嶆鏂囷紙鑷姩杩囨护浠ｇ爜鍧楀拰 URL 閾炬帴锛夛紝璋冪敤鏈湴 `vits-simple-api` 鍚堟垚骞堕€氳繃鏈満鎵０鍣ㄦ挱鏀俱€?
鍙互閫氳繃浠绘剰涓€绉嶆柟寮忓垏鎹㈠紑鍏筹細

1. **鍦ㄥ璇濅腑鐩存帴璁╁姪鎵嬪垏鎹?*锛堣皟鐢?`vits_auto_read_config` 宸ュ叿锛夛細
   - 銆屽紑鍚洖澶嶈闊虫湕璇汇€?/ 銆屽叧闂闊虫湕璇汇€?/ 銆屽垏鎹㈣闊虫湕璇诲紑鍏炽€?   - 銆岀敤璇磋瘽浜?ID 2锛圔ert-VITS2锛夋潵鏈楄鍥炲銆?   - 銆屽仠姝㈠綋鍓嶈闊虫挱鏀俱€?2. **鍛戒护琛屽揩鎹峰垏鎹?*锛?   ```powershell
   node scripts/toggle-auto-read.mjs on      # 寮€鍚?   node scripts/toggle-auto-read.mjs off     # 鍏抽棴骞跺仠姝㈠綋鍓嶆挱鏀?   node scripts/toggle-auto-read.mjs toggle  # 鍒囨崲寮€鍏?   node scripts/toggle-auto-read.mjs status  # 鏌ョ湅褰撳墠閰嶇疆
   ```
3. **鐩存帴缂栬緫閰嶇疆鏂囦欢** `auto-read.json`锛堟敮鎸佽缃?`enabled`銆乣model_type`銆乣id`銆乣speaker`銆乣format`銆乣lang`銆乣preset`銆乣length`銆乣speed`銆乣max_chars`銆乣skip_code_blocks` 绛夛級銆?
## 杩炴帴閰嶇疆璇存槑

缂栬緫鏈彃浠剁洰褰曚笅鐨?`mcp_config.json` 涓殑 `env` 瀛楁鍗冲彲鑷畾涔夐厤缃紙`Stop` Hook 涔熶細鑷姩璇诲彇杩欓噷鐨?`VITS_API_URL` 涓?`VITS_API_KEY`锛夛細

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

- `VITS_API_URL`锛氭湰鍦版垨灞€鍩熺綉 `vits-simple-api` 鍦板潃锛岄粯璁?`http://127.0.0.1:23456`銆?- `VITS_API_KEY`锛氬鏋?`config.yaml` 涓紑鍚簡 `api_key_enabled: true`锛屽湪姝ゅ～鍐欏搴旂殑 API Key锛堜細浠?`X-API-KEY` 璇锋眰澶村彂閫侊級銆?- `VITS_OUTPUT_DIR`锛氭湭鎸囧畾 `output_path` 鏃剁殑榛樿闊抽淇濆瓨鐩綍锛涚暀绌哄垯淇濆瓨鍒扮郴缁熶复鏃剁洰褰曚笅鐨?`vits-simple-api-output/`銆?
## 鎻愪緵鐨?MCP 宸ュ叿

- `vits_auto_read_config`锛氭煡鐪嬨€佸紑鍚€佸叧闂€佸垏鎹㈡垨鏇存柊鍥炲鑷姩鏈楄寮€鍏抽厤缃紝浠ュ強鍋滄褰撳墠鎾斁
- `vits_play_audio`锛氭挱鏀炬湰鍦伴煶棰戞枃浠舵垨鍋滄褰撳墠鎾斁
- `vits_get_speakers`锛氳幏鍙?`/voice/speakers` 宸插姞杞芥ā鍨嬩笌璇磋瘽浜哄垪琛紙鏀寔鎸夋ā鍨嬬被鍨嬩笌鍏抽敭璇嶈繃婊わ級
- `vits_get_default_params`锛氳幏鍙?`/voice/default_parameter` 榛樿鍙傛暟鍙?GPT-SoVITS 棰勮
- `vits_check_speaker`锛氭牎楠屾寚瀹?`model_type` 涓庤璇濅汉 `id` 鏄惁鍙敤锛坄/voice/check`锛?- `vits_synthesize`锛氳皟鐢?`/voice/vits`銆乣/voice/w2v2-vits`銆乣/voice/bert-vits2`銆乣/voice/gpt-sovits` 鍚堟垚璇煶骞朵繚瀛樻枃浠讹紙鍙€?`play: true` 绔嬪嵆鎾斁锛?- `vits_synthesize_ssml`锛氳皟鐢?`/voice/ssml` 瑙ｆ瀽 `<speak>` / `<voice>` / `<break>` 鏍囩鐢熸垚澶氳鑹茶闊?- `vits_reading`锛氳皟鐢?`/voice/reading` 鍖哄垎寮曞彿鍐呭璇濅笌鏃佺櫧鏈楄鏂囨湰
- `vits_voice_conversion`锛氳皟鐢?`/voice/conversion` 鎴?`/voice/hubert-vits` 杩涜闊抽闊宠壊杞崲
