import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/**
 * Minimal in-app i18n: English source strings are the keys; Chinese
 * translations live in ZH below. `t(text)` returns the translation for the
 * active language (falling back to the English text) and fills `{name}`
 * placeholders. Language persists under localStorage "cloak.lang"; the first
 * visit follows navigator.language.
 */

export type Lang = "en" | "zh";

export const LANG_KEY = "cloak.lang";

export function detectLang(): Lang {
  try {
    const stored = window.localStorage.getItem(LANG_KEY);
    if (stored === "zh" || stored === "en") return stored;
  } catch {
    // storage unavailable: fall through to the browser language
  }
  const nav = typeof navigator !== "undefined" ? navigator.language || "" : "";
  return /^zh/i.test(nav) ? "zh" : "en";
}

export function saveLang(lang: Lang) {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // private mode: applies for this session only
  }
}

export type Translate = (text: string, vars?: Record<string, string | number>) => string;

export function translate(lang: Lang, text: string, vars?: Record<string, string | number>): string {
  let out = lang === "zh" ? (ZH[text] ?? text) : text;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.split(`{${k}}`).join(String(v));
    }
  }
  return out;
}

export const ZH: Record<string, string> = {
  // ── common ────────────────────────────────────────────────────────────────
  "Loading...": "加载中...",
  "Retry": "重试",
  "Cancel": "取消",
  "Save": "保存",
  "Saved": "已保存",
  "Saving...": "保存中...",
  "Create": "创建",
  "Delete": "删除",
  "Deleting...": "删除中...",
  "Reset": "重置",
  "Resetting...": "重置中...",
  "Reset done": "已重置",
  "Duplicate": "复制",
  "Duplicating...": "复制中...",
  "Close": "关闭",
  "Add": "添加",
  "Refresh": "刷新",
  "Dismiss": "关闭",
  "Settings": "设置",
  "Language": "语言",
  "English": "English",
  "简体中文": "简体中文",
  "Appearance": "外观",
  "Theme": "主题",
  "Light": "浅色",
  "Dark": "深色",
  "System": "跟随系统",
  "Poster": "海报",
  "Text": "文字",
  "Compact": "紧凑",
  "Standard": "标准",
  "Comfortable": "舒适",
  "Accent": "强调色",
  "Reset colours": "恢复默认颜色",
  "Use a HEX value like #2546F3": "请输入类似 #2546F3 的 HEX 色值",
  "Light theme — open appearance": "浅色主题 — 打开外观设置",
  "Dark theme — open appearance": "深色主题 — 打开外观设置",
  "System theme — open appearance": "跟随系统 — 打开外观设置",
  "Poster theme — open appearance": "海报主题 — 打开外观设置",

  // ── App / top bar ─────────────────────────────────────────────────────────
  "Unable to reach the server": "无法连接到服务器",
  "CloakBrowser Manager has stopped": "CloakBrowser Manager 已停止",
  "The server is no longer running. You can close this tab.": "服务已停止运行，可以关闭此页面。",
  "Relaunch the app to start it again.": "重新启动应用即可再次使用。",
  "Quit CloakBrowser Manager? This stops the server and closes all running profiles.":
    "退出 CloakBrowser Manager？这会停止服务并关闭所有正在运行的环境。",
  "Hide sidebar": "收起侧栏",
  "Show sidebar": "展开侧栏",
  "Quit Manager (stops the server)": "退出管理器（停止服务）",
  "Log out": "退出登录",
  "No license key set": "尚未设置许可证密钥",
  "Profiles need a key to launch. A free key takes one email and runs the latest build.":
    "启动环境需要许可证密钥。免费密钥只需一个邮箱，即可运行最新版本。",
  "Enter a key in Settings": "在设置中填写密钥",
  "Get a free key": "获取免费密钥",
  "See Pro plans →": "查看 Pro 套餐 →",
  "Select a profile or create a new one": "选择一个环境，或新建一个",

  // ── Login ─────────────────────────────────────────────────────────────────
  "Enter your access token": "请输入访问令牌",
  "Access token": "访问令牌",
  "Authenticating...": "验证中...",
  "Unlock": "解锁",

  // ── Profile list ──────────────────────────────────────────────────────────
  "Search profiles...": "搜索环境...",
  "All": "全部",
  "Ungrouped": "未分组",
  "New Profile": "新建环境",
  "No profiles yet": "还没有环境",
  "No matches": "没有匹配的环境",
  "{n} running": "{n} 个运行中",
  "Profile sidebar": "环境侧栏",
  "Profile tag filters": "环境标签筛选",

  // ── Statuses ──────────────────────────────────────────────────────────────
  "running": "运行中",
  "starting": "启动中",
  "stopping": "停止中",
  "stopped": "已停止",
  "error — see the launch message": "出错 — 请查看启动提示",
  "Launch": "启动",
  "Starting...": "启动中...",
  "Launching...": "正在启动...",
  "Stop": "停止",
  "Stopping...": "停止中...",

  // ── System badge / banners ────────────────────────────────────────────────
  "Free key": "免费密钥",
  "No key": "未设置密钥",
  "Fonts incomplete": "字体不全",
  "No license key set. Open Settings to add one (a free key works) before launching a profile.":
    "尚未设置许可证密钥。启动环境前，请到设置中添加（免费密钥即可）。",
  "{tier} license — running {version}": "{tier} 许可证 — 正在运行 {version}",
  "Windows persona fonts incomplete: {present}/{required} found":
    "Windows 指纹字体不完整：已找到 {present}/{required}",
  "CloakBrowser Manager {version} is available.": "CloakBrowser Manager {version} 已发布。",
  "Download": "下载",
  "Dismiss update notification": "关闭更新提示",
  "Upgrade your plan": "升级套餐",
  "Dismiss launch error": "关闭启动错误提示",

  // ── Profile form ──────────────────────────────────────────────────────────
  "Edit Profile": "编辑环境",
  "Duplicate settings and fingerprint only": "仅复制设置和指纹",
  "Duplicate options": "复制选项",
  "Settings and fingerprint only": "仅设置和指纹",
  "Starts with empty browser state": "从空的浏览器状态开始",
  "With browser state": "包含浏览器状态",
  "Cookies, logged-in sessions and history": "Cookie、登录状态和历史记录",
  "Stop the profile first": "请先停止该环境",
  "Delete this profile? Browser data will be permanently removed.":
    "删除这个环境？浏览器数据将被永久删除。",
  "Reset this profile? Cookies, history and site data will be wiped and a fresh browser state will start next launch.":
    "重置这个环境？Cookie、历史记录和站点数据将被清空，下次启动会使用全新的浏览器状态。",
  "Duplicate this profile with its browser state? A new profile with the same settings and fingerprint will be created, and the current cookies, sessions and history will be copied to it.":
    "连同浏览器状态一起复制这个环境？将创建一个设置和指纹相同的新环境，并复制当前的 Cookie、登录状态和历史记录。",
  "Duplicate this profile? A new profile with the same settings and fingerprint will be created, starting with an empty browser state.":
    "复制这个环境？将创建一个设置和指纹相同的新环境，浏览器状态从空开始。",
  "Last preview": "上次预览",
  "Last browser preview": "上次浏览器预览",
  "Basic": "基本信息",
  "Profile Name": "环境名称",
  "e.g. Amazon Seller #1": "例如：亚马逊店铺 #1",
  "Fingerprint Seed": "指纹种子",
  "Auto (random)": "自动（随机）",
  "Randomize seed": "随机生成种子",
  "Network": "网络",
  "Proxy": "代理",
  "Test": "测试",
  "Testing...": "测试中...",
  "Proxy test failed": "代理测试失败",
  "Timezone": "时区",
  "Locale": "语言区域",
  "Auto-detect timezone/locale from the proxy exit, or host public IP without a proxy (GeoIP)":
    "根据代理出口自动识别时区和语言区域；未使用代理时按本机公网 IP（GeoIP）识别",
  "Hardware": "硬件",
  "Screen Resolution": "屏幕分辨率",
  "VNC Stream": "VNC 画面流",
  "Tune encoding for this profile. Frame rate and dynamic quality take effect the next time the browser starts.": "调整此配置的编码参数。帧率和动态画质在下次启动浏览器时生效。",
  "Responsive": "快速响应",
  "Balanced": "均衡",
  "High quality": "高画质",
  "Frame rate (FPS)": "帧率 (FPS)",
  "Dynamic quality minimum": "动态画质下限",
  "Dynamic quality maximum": "动态画质上限",
  "Stream quality": "画面设置",
  "Applies immediately to this viewer and is remembered on this device.": "立即应用到当前画面，并保存在本设备上。",
  "Server frame rate and dynamic quality can be changed in profile settings; restart the browser to apply.": "服务端帧率和动态画质可在配置编辑页调整，重启浏览器后生效。",
  "Response": "响应优先",
  "Picture": "画质优先",
  "Picture quality": "画面质量",
  "Compression effort": "压缩强度",
  "Lower compression is faster but uses more bandwidth.": "压缩越低越快，但占用带宽更大。",
  "Custom": "自定义",
  "Width": "宽度",
  "Height": "高度",
  "GPU Family": "GPU 系列",
  "Apple Silicon (automatic)": "Apple Silicon（自动）",
  "Automatic (detecting runtime…)": "自动（正在检测运行环境…）",
  "Auto (from seed)": "自动（由种子决定）",
  "The seed selects a coherent Apple Silicon model and matching hardware profile.":
    "种子会选出一款自洽的 Apple Silicon 机型和匹配的硬件配置。",
  "The seed selects a coherent GPU model, CPU, memory, and screen profile within the family.":
    "种子会在该系列内选出一套自洽的 GPU 型号、CPU、内存和屏幕配置。",
  "Behavior": "行为",
  "Human Preset": "拟人预设",
  "Default (normal speed)": "默认（正常速度）",
  "Careful (slower, deliberate)": "谨慎（更慢、更稳）",
  "Human-like mouse, keyboard, and scroll behavior": "拟人化的鼠标、键盘和滚动行为",
  "Enable clipboard sync by default in VNC viewer": "在 VNC 查看器中默认开启剪贴板同步",
  "Launch automatically when Manager starts": "Manager 启动时自动启动该环境",
  "Save a preview screenshot of the browser": "保存浏览器预览截图",
  "Captures the page periodically while running, shown here after the profile stops.":
    "运行期间会定时截取页面，环境停止后显示在这里。",
  "Restore previous tabs on launch": "启动时恢复上次的标签页",
  "Compatibility": "兼容性",
  "Default search engine": "默认搜索引擎",
  "None": "无",
  "Tags": "标签",
  "Add tag...": "添加标签...",
  "Extensions": "扩展程序",
  "Add one unpacked Chrome extension directory per path.": "每行填写一个已解压的 Chrome 扩展目录路径。",
  "Launch arguments": "启动参数",
  "Extra command-line flags passed to the browser on every launch.":
    "每次启动时传递给浏览器的额外命令行参数。",
  "Notes": "备注",
  "Optional notes about this profile...": "关于这个环境的可选备注...",

  // ── VNC viewer ────────────────────────────────────────────────────────────
  "Connecting...": "连接中...",
  "Connected": "已连接",
  "Reconnecting...": "重新连接中...",
  "Connection lost — reconnecting...": "连接已断开 — 正在重连...",
  "The browser is still running. The view resumes on its own.":
    "浏览器仍在运行，画面会自动恢复。",
  "Connection failed": "连接失败",
  "Failed to connect": "连接失败",
  "Disable clipboard sync": "关闭剪贴板同步",
  "Enable clipboard sync": "开启剪贴板同步",
  "Exit fullscreen": "退出全屏",
  "Fullscreen": "全屏",
  "Drop to upload to this profile": "松开即可上传到该环境",
  "Uploading...": "上传中...",
  "Upload failed": "上传失败",
  "Files for this profile": "该环境的文件",
  "Uploads — {name} in the sidebar.": "上传的文件 — 侧栏中的 {name}。",
  "Downloading...": "下载中...",
  "Download failed": "下载失败",
  "Downloaded by the browser": "浏览器下载的文件",
  "Uploaded": "已上传",
  "Close files": "关闭文件面板",
  "Files": "文件",
  "No files yet": "暂无文件",
  "Remove": "移除",
  "Try again": "重试",
  "Refresh files": "刷新文件列表",
  "Upload files": "上传文件",

  // ── Native window ─────────────────────────────────────────────────────────
  "Opened in a native window": "已在原生窗口打开",
  "{name} is running directly on this computer. Use its CloakBrowser window to browse.":
    "{name} 正在本机直接运行，请在它的 CloakBrowser 窗口中浏览。",
  "Automation remains available through Manager CDP": "仍可通过 Manager CDP 进行自动化控制",
  "Copy CDP endpoint URL": "复制 CDP 接口地址",
  "Copied!": "已复制！",
  "Live browser preview": "浏览器实时预览",

  // ── Settings panel ────────────────────────────────────────────────────────
  "CloakBrowser license key": "CloakBrowser 许可证密钥",
  "Current: {masked} — type to replace": "当前：{masked} — 输入新密钥即可替换",
  "cb_… (a free key works)": "cb_…（免费密钥即可）",
  "One key per Manager instance — every profile shares its seat pool.":
    "每个 Manager 实例只需一个密钥 — 所有环境共享席位。",
  "Release channel": "更新通道",
  "Stable": "稳定版",
  "Preview (early access)": "预览版（抢先体验）",
  "Remove key": "移除密钥",
  "Applying…": "应用中…",
  "Failed to load settings": "加载设置失败",
  "Failed to save settings": "保存设置失败",
  "Failed to clear key": "移除密钥失败",
  "Failed to launch profile": "启动环境失败",
  "Pro": "Pro",
  "Advanced launch arguments": "高级启动参数",
  "Allow third-party cookies for login, SSO, and challenge flows": "允许第三方 Cookie（用于登录、SSO 及验证流程）",
  "Delete failed": "删除失败",
  "Duplicate this profile with its browser state? A new profile with the same settings, fingerprint, cookies and logged-in sessions is created.":
    "连同浏览器状态一起复制这个环境？将创建一个设置、指纹、Cookie 和登录状态都相同的新环境。",
  "Duplicate this profile? A new profile with the same settings and fingerprint is created. Browser state (cookies, history) is not copied.":
    "复制这个环境？将创建一个设置和指纹相同的新环境，不复制浏览器状态（Cookie、历史记录）。",
  "Failed to list files": "加载文件列表失败",
  "In profile files — pick it from Uploads — {name} in the page's file dialog":
    "已放入环境文件 — 请在页面的文件对话框中选择 Uploads — {name}",
  "In the page's file dialog, pick": "在页面的文件对话框中，选择侧栏里的",
  "Lets this profile move to another machine with its logins. Only cookies saved while this is on are portable, so turn it on before logging in.":
    "让该环境连同登录状态迁移到其他机器。只有开启后保存的 Cookie 才可迁移，请在登录前开启。",
  "Login failed": "登录失败",
  "No files yet. Upload one, drop it onto the screen, or download one in the browser.":
    "暂无文件。可以上传一个、拖到画面上，或在浏览器中下载文件。",
  "Portable cookies": "可迁移 Cookie",
  "Profile files": "环境文件",
  "Reopens the tabs that were open when this profile was last stopped.":
    "重新打开该环境上次停止时仍打开的标签页。",
  "Reset this profile? Cookies, history and site data will be wiped and a new fingerprint generated. Bookmarks, settings and default search are kept.":
    "重置这个环境？Cookie、历史记录和站点数据将被清空并生成新指纹，书签、设置和默认搜索引擎会保留。",
  "Stronger proxy connection mode. Requires an http:// proxy with a username and password.":
    "更强的代理连接模式。需要带用户名和密码的 http:// 代理。",
  "Text color": "文字颜色",
  "The browser's default. An engine you pick in the browser's own settings takes priority.":
    "浏览器的默认搜索引擎。在浏览器自身设置里选择的引擎优先。",
  "Then pick it from Uploads — {name} in the page's file dialog":
    "然后在页面的文件对话框中选择 Uploads — {name}",
  "Transparent proxy connection": "透明代理连接",
  "Unrestricted Chromium flags. Advanced arguments can override Manager-controlled behavior.":
    "不受限制的 Chromium 参数。高级参数可能覆盖由 Manager 控制的行为。",
  "Upload file": "上传文件",
  "Uploading to this profile...": "正在上传到该环境...",
  "Profile files, 1 file": "环境文件，1 个文件",
  "Profile files, {n} files": "环境文件，{n} 个文件",
  "Files available to this profile": "该环境可用的文件",
  "Download to this computer": "下载到本机",
  "Remove from the profile": "从环境中移除",
  "Built-in keyboard": "内置键盘",
  "Chinese input": "中文输入",
  "Hide keyboard": "收起键盘",
  "Caps": "大写",
  "Shift": "上档",
  "Close sidebar": "关闭侧栏",
  "Esc": "Esc",
  "Tab": "Tab",
  "Backspace": "退格",
  "Enter": "回车",
  "Ctrl": "Ctrl",
  "Alt": "Alt",
  "Ctrl+C": "复制",
  "Ctrl+V": "粘贴",
  "Ctrl+A": "全选",
  "Modifier ready — tap a key": "修饰键已按下，再点一个按键",
  "Text input": "中文输入",
  "Open text input": "中文输入（输入法文字发送到页面）",
  "Type here with your input method, then press Enter or Send — the text goes into the focused field in the remote page.": "在这里用输入法打字，按回车或“发送”，文字会输入到远程页面当前焦点处。",
  "Send to page": "发送",
  "Text inserted": "已输入",
  "Could not insert text": "文字发送失败",
  "Click the text field in the browser view first, then send again.": "请先在浏览器画面里点击输入框，再按发送。",
  "Collapse controls": "收起悬浮窗",
  "Show controls": "展开悬浮窗",
  "Drag to move": "拖动移动",
  "Legacy kernel": "旧版内核",
  "Browser unavailable": "内核不可用",
  "Legacy browser kernel — no license key needed": "旧版浏览器内核，无需许可证密钥",
  "No browser kernel found. Add a license key in Settings, or place a legacy browser build in the cache folder.": "未找到可用的浏览器内核：在设置中填写密钥，或把旧版内核放入缓存目录。",
  "No browser kernel available": "浏览器内核不可用",
  "No usable browser kernel was found. Add a license key in Settings for the current build, or keep using a legacy keyless kernel.": "未找到可用的浏览器内核。可以在设置中填写密钥使用新版内核，或继续使用免密钥的旧版内核。",
  "Windows fonts: {present}/{required} detected — affects fingerprint realism only, not launching.": "Windows 字体检测：{present}/{required} — 只影响指纹逼真度，不影响启动。",
};

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Translate;
}

const I18nContext = createContext<I18nValue>({
  lang: "en",
  setLang: () => {},
  t: (text, vars) => translate("en", text, vars),
});

/**
 * Holds the UI language. Tests render components without the provider and get
 * plain English; switching language in Settings updates every consumer at once
 * and mirrors the choice to <html lang> for screen readers and font fallback.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectLang());

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    saveLang(next);
  }, []);

  const t = useCallback<Translate>((text, vars) => translate(lang, text, vars), [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
