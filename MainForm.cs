using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace NeonScopeAtlas;

public sealed class MainForm : Form
{
    private static readonly JsonSerializerOptions JsonOut = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly AtlasService _service = new();
    private WebView2? _webView;
    private readonly string _webDir;
    private readonly string? _shotPath;

    public MainForm(string[]? args = null)
    {
        var shotIndex = args == null ? -1 : Array.IndexOf(args, "--shot");
        _shotPath = shotIndex >= 0 && shotIndex + 1 < args!.Length ? args[shotIndex + 1] : null;
        Text = "NEON//SCOPE ATLAS — 频道维护台";
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1540, 990);
        MinimumSize = new Size(1160, 760);
        BackColor = Color.FromArgb(244, 248, 255);
        AutoScaleMode = AutoScaleMode.Dpi;
        KeyPreview = true;
        try { Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!); } catch { }
        _webDir = Path.Combine(_service.DataDir, "web");
        Shown += async (_, _) => await InitWebViewAsync();
        FormClosed += (_, _) => { try { _webView?.Dispose(); } catch { } };
    }

    private string ExtractWebAssets()
    {
        Directory.CreateDirectory(_webDir);
        var asm = Assembly.GetExecutingAssembly();
        var names = asm.GetManifestResourceNames().Where(n => n.StartsWith("web/") || n.StartsWith("web\\") || n.Contains("web.")).ToList();
        foreach (var name in names)
        {
            var rel = name.Replace('\\', '/');
            if (rel.StartsWith("web/")) rel = rel[4..];
            else
            {
                var idx = rel.IndexOf("web.", StringComparison.Ordinal);
                if (idx >= 0) rel = rel[(idx + 4)..];
            }
            if (string.IsNullOrWhiteSpace(rel) || rel.Contains("..")) continue;
            var dest = Path.Combine(_webDir, rel.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            using var stream = asm.GetManifestResourceStream(name);
            if (stream == null) continue;
            using var fs = File.Create(dest);
            stream.CopyTo(fs);
        }
        return _webDir;
    }

    private async Task InitWebViewAsync()
    {
        try
        {
            ExtractWebAssets();
            var userData = Path.Combine(_service.DataDir, "webview");
            Directory.CreateDirectory(userData);
            var env = await CoreWebView2Environment.CreateAsync(null, userData);
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(246, 249, 255),
            };
            Controls.Add(_webView);
            await _webView.EnsureCoreWebView2Async(env);
            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.NewWindowRequested += (_, args) => args.Handled = true;
            core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            core.WebMessageReceived += OnWebMessage;
            core.SetVirtualHostNameToFolderMapping("atlas.local", _webDir, CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate("https://atlas.local/index.html");
            if (!string.IsNullOrWhiteSpace(_shotPath)) _ = CaptureForTestAsync(_shotPath!);
        }
        catch (Exception ex)
        {
            try { File.AppendAllText(Path.Combine(_service.DataDir, "atlas.log"), $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] init failed: {ex}\n"); } catch { }
            MessageBox.Show(this,
                "无法初始化 ATLAS 界面（WebView2）：\r\n" + ex.Message +
                "\r\n\r\n请确认已安装 Microsoft Edge WebView2 Runtime（Windows 10/11 通常自带）。",
                "NEON//SCOPE ATLAS", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private async Task CaptureForTestAsync(string path)
    {
        try
        {
            var deadline = DateTime.UtcNow.AddSeconds(40);
            var ready = false;
            while (DateTime.UtcNow < deadline)
            {
                await Task.Delay(500);
                try
                {
                    var r = await _webView!.CoreWebView2.ExecuteScriptAsync("window.__ATLAS_READY === true");
                    if (r == "true") { ready = true; break; }
                }
                catch { }
            }
            await Task.Delay(1400);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
            await Task.Delay(300);
            await CaptureAsync(path);
            try
            {
                await _webView!.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0, 760)");
                await Task.Delay(700);
                await CaptureAsync(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(path))!, Path.GetFileNameWithoutExtension(path) + "_2.png"));
                await _webView!.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0, 1520)");
                await Task.Delay(700);
                await CaptureAsync(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(path))!, Path.GetFileNameWithoutExtension(path) + "_3.png"));
            }
            catch { }
            try
            {
                var dir = Path.GetDirectoryName(Path.GetFullPath(path))!;
                var stem = Path.GetFileNameWithoutExtension(path);
                await _webView!.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0, 0)");
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=\"channel\"][data-value=\"stable\"]')?.click()");
                await Task.Delay(900);
                await CaptureAsync(Path.Combine(dir, stem + "_stable.png"));
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=\"repo-detail\"][data-key=\"managerC\"]')?.click()");
                await Task.Delay(700);
                await CaptureAsync(Path.Combine(dir, stem + "_detail.png"));
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('.modal-close')?.click()");
                await Task.Delay(300);
                var manifestTest = await _webView!.CoreWebView2.ExecuteScriptAsync("(async () => { try { const r = await window.__atlasDebug.call('manifest', { repo: 'Tatsukini/Tatsukini_N-S_Addon_Manager-C', ref: 'v0.1.2' }); return JSON.stringify({ ok: true, version: r && r.plugin && r.plugin.version }); } catch (e) { return JSON.stringify({ ok: false, err: String(e) }); } })()");
                await _webView!.CoreWebView2.ExecuteScriptAsync("(() => { const s = document.querySelector('select[data-tag-repo=\"Tatsukini/Tatsukini_N-S_Addon_Manager-C\"]'); if (!s) return 'no-select'; s.value = 'v0.1.2'; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()");
                await Task.Delay(1600);
                await CaptureAsync(Path.Combine(dir, stem + "_tag.png"));
                var tagText = await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('.modal')?.innerText?.slice(0, 260) || ''");
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('.modal-close')?.click()");
                await Task.Delay(250);
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=\"channel\"][data-value=\"canary\"]')?.click()");
                await Task.Delay(500);
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=\"manager\"][data-value=\"R\"]')?.click()");
                await Task.Delay(450);
                await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=\"api\"][data-value=\"R\"]')?.click()");
                await Task.Delay(450);
                await _webView!.CoreWebView2.ExecuteScriptAsync("window.scrollTo(0, 380)");
                await Task.Delay(500);
                await CaptureAsync(Path.Combine(dir, stem + "_cross.png"));
                var crossText = await _webView!.CoreWebView2.ExecuteScriptAsync("document.querySelector('.health-list')?.innerText?.slice(0, 620) || ''");
                // Leave the WebView2 profile at its normal first-run defaults for the real app.
                await _webView!.CoreWebView2.ExecuteScriptAsync("(() => { try { localStorage.removeItem('atlas.channel'); localStorage.removeItem('atlas.manager'); localStorage.removeItem('atlas.api'); localStorage.removeItem('atlas.filter'); } catch (e) { } return true; })()");
                try { File.AppendAllText(Path.Combine(_service.DataDir, "atlas.log"), $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] manifestTest={manifestTest} tag='{tagText.Replace("\\n", " ").Replace("\"", "'")}' cross='{crossText.Replace("\\n", " ").Replace("\"", "'")}'\n"); } catch { }
            }
            catch (Exception ex2)
            {
                try { File.AppendAllText(Path.Combine(_service.DataDir, "atlas.log"), $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] probe failed: {ex2}\n"); } catch { }
            }
            try { File.AppendAllText(Path.Combine(_service.DataDir, "atlas.log"), $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] shot done ready={ready}\n"); } catch { }
        }
        catch (Exception ex)
        {
            try { File.AppendAllText(Path.Combine(_service.DataDir, "atlas.log"), $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] shot failed: {ex}\n"); } catch { }
        }
        try { BeginInvoke(new Action(Close)); } catch { }
    }

    private async Task CaptureAsync(string path)
    {
        await using var fs = File.Create(path);
        await _webView!.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs);
    }

    private async void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        JsonElement? id = null;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("id", out var idEl)) id = idEl.Clone();
            var action = root.TryGetProperty("action", out var act) ? act.GetString() ?? "" : "";
            JsonElement payload = default;
            if (root.TryGetProperty("payload", out var p) && p.ValueKind == JsonValueKind.Object) payload = p.Clone();

            string? Str(string key) => payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            object? data = null;

            switch (action)
            {
                case "overview":
                {
                    var force = payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty("force", out var f) && f.ValueKind == JsonValueKind.True;
                    data = await _service.GetOverviewAsync(force);
                    break;
                }
                case "manifest":
                {
                    var repo = Str("repo") ?? throw new Exception("缺少 repo");
                    var gitRef = Str("ref") ?? throw new Exception("缺少 ref");
                    data = await _service.GetManifestAtRefAsync(repo, gitRef);
                    break;
                }
                case "open":
                {
                    var url = Str("url") ?? "";
                    if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "https" && uri.Scheme != "http"))
                        throw new Exception("只允许打开 http(s) 链接");
                    Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
                    data = true;
                    break;
                }
                case "copy":
                {
                    Clipboard.SetText(Str("text") ?? "");
                    data = true;
                    break;
                }
                case "openData":
                {
                    Directory.CreateDirectory(_service.DataDir);
                    Process.Start(new ProcessStartInfo("explorer.exe", _service.DataDir) { UseShellExecute = true });
                    data = true;
                    break;
                }
                case "ping":
                    data = new Dictionary<string, object?> { ["pong"] = true, ["version"] = AtlasService.AppVersion };
                    break;
                default:
                    throw new Exception($"未知操作：{action}");
            }

            var res = new Dictionary<string, object?> { ["id"] = id, ["ok"] = true, ["data"] = data };
            _webView?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(res, JsonOut));
        }
        catch (Exception ex)
        {
            var res = new Dictionary<string, object?> { ["id"] = id, ["ok"] = false, ["error"] = ex.Message };
            try { _webView?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(res, JsonOut)); } catch { }
        }
    }
}
