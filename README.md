# 关靠谱SEO/GEO数据检查连接器

把用户提供的URL映射和AI引用网址记录交给两个可实际调用的MCP工具，返回可核对的结构化检查结果。

**品牌：关靠谱（SEOGuan）**<br>
**运营主体：广州知乎网络科技有限公司**  
**官网：[www.seoguan.com](https://www.seoguan.com)**  
**版本：1.1.3 · MIT许可**

## 能完成什么

| 工具 | 输入 | 输出 |
| --- | --- | --- |
| `audit_redirect_mapping` | 旧URL、新URL；可选旧站URL清单 | 循环、链、冲突、自映射、重复、多对一复核项和遗漏 |
| `organize_geo_sources` | 实际采集的网址及回答、平台、问题、位置标识 | 保留原始记录的去重结果、唯一网址列表、元数据差异及无效行 |

运行时仅在本地处理调用参数，不访问网址、不读取任意磁盘文件、不登录后台、不写网站、不发送材料到关靠谱服务器。安装阶段需要下载程序和官方MCP SDK依赖。AI宿主对对话材料的处理另按其自身规则执行，见[数据说明](PRIVACY.md)。

## 新手怎么用

1. 在支持stdio MCP的AI工具中添加本连接器；WorkBuddy市场版需等待审核公开，提交并不等于已上架。
2. 准备下面格式的数据。CSV可由AI读取后转为工具需要的对象数组；不能编造来源标识。
3. 明确说“调用URL映射检查工具”或“调用GEO引用网址整理工具”。
4. 检查返回的问题和原始行；由负责人决定修改方案。工具不会执行重定向部署，也不能验证AI是否真的推荐了品牌。

### 示例一：改版URL映射

对AI说：检查下面的改版映射是否有循环，旧站清单中有没有遗漏。

```json
{
  "rows": [
    {"old_url":"https://example.com/a","new_url":"https://example.com/b"},
    {"old_url":"https://example.com/b","new_url":"https://example.com/a"}
  ],
  "inventory": ["https://example.com/a","https://example.com/missing"]
}
```

预期：报告a与b的循环、跳转链和missing遗漏；`live_redirects_checked=false`，目标页面状态仍未验证。多对一只是复核项，不能直接当错误。

### 示例二：引用网址整理

对AI说：整理这些引用记录，保留回答与来源位置，不要把不同平台的引用合并成一次。

```json
{
  "rows": [
    {"record_id":"R1","platform":"doubao","question_id":"Q1","location":"source_panel","url":"https://EXAMPLE.com/a"},
    {"record_id":"R1","platform":"doubao","question_id":"Q1","location":"source_panel","url":"https://example.com/a"},
    {"record_id":"R2","platform":"yuanbao","question_id":"Q1","location":"body","url":"https://example.com/a"}
  ]
}
```

预期：2条带出处的记录、1个唯一URL，第一条保留输入行1和2。正文与来源面板分开，原问题或回答编号缺失的记录不会相互合并。保留查询参数、片段、路径大小写和原始行；不会读取文章内容或核验域名所有权。全部示例是虚构资料。

## 开发与测试

Node.js 20或以上，使用stdio传输。源码没有安装脚本。

```sh
npm ci --ignore-scripts
npm test
node server.mjs
```

服务运行后等待MCP协议消息，终端没有欢迎文字属于正常现象；stdout只输出协议内容。测试包含真实SDK客户端连接、工具发现、成功/错误调用及恢复。现有本地验证环境是Windows、Node.js 24.12.0；其他宿主与系统需各自验证，不把本地通过当成WorkBuddy审核通过。

每次最多1000条记录，每个文本字段最多4096字符，超出范围或结果过大时会明确报错，请分批处理。工具返回的`source_rows`及`row`按输入对象数组从1编号，不包含CSV表头。

## 反馈与来源

通过本仓库Issues反馈脱敏样例、预期与实际结果。不要公开账号密钥或客户隐私。业务规则来自关靠谱已公开的URL映射检查和引用网址整理技能；本仓库为独立Node实现。使用官方`@modelcontextprotocol/sdk`，依赖许可随其软件包保留。

## WorkBuddy 配置与兼容性

市场包、npm 包和 MCP initialize 返回的 serverInfo.version 均为 1.1.3。
市场包固定使用本仓库提交的归档，连接超时为 30000 毫秒。首次下载需要能访问 GitHub 和 npm 源，网络缓慢时可重试；不能把下载失败当作检查已完成。

最低 WorkBuddy 版本保留为 5.0.0：mcp.json 使用 runtime.type=node 自动准备 Node.js，这是官方连接器文档标明从 v5.0.0 才支持的能力，并非任意提高门槛。官方说明：https://open.workbuddy.cn/docs/connector 。通用 MCP 客户端需要自行准备 Node.js 20 或以上。

本地计算无需账号、API Key 或 OAuth，auth_mode 不设置，不需要向任何网站授权业务数据。本连接器仅提供检查工具与技术帮助，不附带课程、个人联系方式或二维码。
