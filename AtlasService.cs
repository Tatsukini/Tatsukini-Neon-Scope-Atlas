using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace NeonScopeAtlas;

public sealed class RepoDef
{
    public required string Key { get; init; }
    public required string FullName { get; init; }
    public required string Role { get; init; }      // scope | manager | api | plugin
    public required string Channel { get; init; }   // canary | stable | shared
    public required string Label { get; init; }
    public required string InstallId { get; init; }
}

public sealed class AtlasService
{
    public static string AppVersion => typeof(AtlasService).Assembly
        .GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
        .OfType<System.Reflection.AssemblyInformationalVersionAttribute>().FirstOrDefault()?.InformationalVersion.Split('+')[0] ?? "dev";

    public static readonly RepoDef[] Repos =
    {
        new() { Key = "scopeCanary", FullName = "Tatsukini/Tatsukini-NEON-SCOPE-Audio-Visualization-Canary", Role = "scope", Channel = "canary", Label = "NEON//SCOPE Canary", InstallId = "Tatsukini/Tatsukini-NEON-SCOPE-Audio-Visualization-Canary" },
        new() { Key = "scopeStable", FullName = "Tatsukini/Tatsukini-NEON-SCOPE-Audio-Visualization", Role = "scope", Channel = "stable", Label = "NEON//SCOPE Stable", InstallId = "Tatsukini/Tatsukini-NEON-SCOPE-Audio-Visualization" },
        new() { Key = "managerC", FullName = "Tatsukini/Tatsukini_N-S_Addon_Manager-C", Role = "manager", Channel = "canary", Label = "插件管理器 C", InstallId = "Tatsukini/Tatsukini_N-S_Addon_Manager-C" },
        new() { Key = "managerR", FullName = "Tatsukini/Tatsukini_N-S_Addon_Manager-R", Role = "manager", Channel = "stable", Label = "插件管理器 R", InstallId = "Tatsukini/Tatsukini_N-S_Addon_Manager-R" },
        new() { Key = "apiC", FullName = "Tatsukini/Tatsukini-Neon-Addon-API", Role = "api", Channel = "canary", Label = "Addon-API C", InstallId = "Tatsukini/Tatsukini-Neon-Addon-API" },
        new() { Key = "apiR", FullName = "Tatsukini/Tatsukini-Neon-Addon-API-R", Role = "api", Channel = "stable", Label = "Addon-API R", InstallId = "Tatsukini/Tatsukini-Neon-Addon-API-R" },
        new() { Key = "beatGrid", FullName = "Tatsukini/Tatsukini-Neon-Beat-Grid", Role = "plugin", Channel = "shared", Label = "节拍网格 Beat Grid", InstallId = "Tatsukini/Tatsukini-Neon-Beat-Grid" },
        new() { Key = "dropTrigger", FullName = "Tatsukini/Tatsukini-Neon-Drop-Trigger", Role = "plugin", Channel = "shared", Label = "Drop 自动触发", InstallId = "Tatsukini/Tatsukini-Neon-Drop-Trigger" },
        new() { Key = "sectionMarkers", FullName = "Tatsukini/Tatsukini-Neon-Section-Markers", Role = "plugin", Channel = "shared", Label = "段落标记 Section Markers", InstallId = "Tatsukini/Tatsukini-Neon-Section-Markers" },
    };

    private static readonly JsonSerializerOptions JsonOut = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private RepoDef[] _inventory = Repos;
    private readonly HttpClient _api = new() { Timeout = TimeSpan.FromSeconds(25) };
    private readonly HttpClient _raw = new() { Timeout = TimeSpan.FromSeconds(20) };
    private readonly string _cachePath;
    private readonly string _dataDir;
    private string? _token;
    private bool _tokenChecked;
    private Dictionary<string, object?>? _lastOverview;
    private DateTime _lastAt = DateTime.MinValue;

    public AtlasService()
    {
        _dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NeonScopeAtlas");
        Directory.CreateDirectory(_dataDir);
        _cachePath = Path.Combine(_dataDir, "cache.json");
    }

    public string DataDir => _dataDir;

    public bool HasToken
    {
        get { EnsureToken(); return !string.IsNullOrEmpty(_token); }
    }

    private void EnsureToken()
    {
        if (_tokenChecked) return;
        _tokenChecked = true;
        try
        {
            var env = Environment.GetEnvironmentVariable("GITHUB_TOKEN") ?? Environment.GetEnvironmentVariable("GH_TOKEN");
            if (!string.IsNullOrWhiteSpace(env)) { _token = env.Trim(); return; }
            var psi = new ProcessStartInfo("gh", "auth token")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            using var proc = Process.Start(psi);
            if (proc == null) return;
            var text = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(4000);
            if (proc.ExitCode == 0 && !string.IsNullOrWhiteSpace(text)) _token = text.Trim();
        }
        catch { /* unauthenticated fallback */ }
    }

    private async Task<(JsonElement? root, int status, string? error)> GetJsonAsync(string url, string? token)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.UserAgent.ParseAdd("NEON-SCOPE-ATLAS/1.0");
            req.Headers.Accept.ParseAdd("application/vnd.github+json");
            if (!string.IsNullOrEmpty(token)) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            using var res = await _api.SendAsync(req);
            var text = await res.Content.ReadAsStringAsync();
            if (!res.IsSuccessStatusCode)
            {
                var msg = text.Length > 240 ? text[..240] : text;
                return (null, (int)res.StatusCode, $"HTTP {(int)res.StatusCode} {msg}");
            }
            using var doc = JsonDocument.Parse(text);
            return (doc.RootElement.Clone(), (int)res.StatusCode, null);
        }
        catch (Exception ex)
        {
            return (null, 0, ex.Message);
        }
    }

    private async Task<string?> GetRawAsync(string fullName, string gitRef, string path)
    {
        try
        {
            var url = $"https://raw.githubusercontent.com/{fullName}/{Uri.EscapeDataString(gitRef)}/{path}";
            using var res = await _raw.GetAsync(url);
            if (!res.IsSuccessStatusCode) return null;
            return await res.Content.ReadAsStringAsync();
        }
        catch { return null; }
    }

    private static string? Field(string text, string name)
    {
        var m = Regex.Match(text, $@"APP_{name}\s*=\s*'([^']*)'");
        return m.Success ? m.Groups[1].Value : null;
    }

    public static string ClassifyLicense(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "unknown";
        // Look at the title / opening block only. GPLv3 §13 mentions "GNU Affero
        // General Public License" later in the body, which must not make a GPL
        // LICENSE look like AGPL.
        var head = text.Length > 1800 ? text[..1800] : text;
        if (Regex.IsMatch(head, @"GNU\s+AFFERO\s+GENERAL\s+PUBLIC\s+LICENSE", RegexOptions.IgnoreCase)) return "AGPL-3.0-or-later";
        if (Regex.IsMatch(head, @"GNU\s+GENERAL\s+PUBLIC\s+LICENSE", RegexOptions.IgnoreCase)) return "GPL-3.0-or-later";
        if (Regex.IsMatch(text, @"MIT License", RegexOptions.IgnoreCase)) return "MIT";
        return "unknown";
    }

    public static Dictionary<string, object?> ParseCoreConstants(string? text)
    {
        var o = new Dictionary<string, object?>();
        if (string.IsNullOrEmpty(text)) return o;
        var version = Field(text, "VERSION");
        var channel = Field(text, "CHANNEL");
        var build = Field(text, "BUILD");
        var kind = Field(text, "CHANNEL_KIND");
        var repo = Field(text, "RELEASE_REPO");
        // Current hosts derive both fields from APP_CHANNEL. Keep literal support for old tags.
        if (kind == null && Regex.IsMatch(text, @"APP_CHANNEL_KIND\s*=\s*APP_CHANNEL\s*===\s*'Stable'\s*\?\s*'stable'\s*:\s*'canary'"))
            kind = channel switch { "Stable" => "stable", "Alpha_Canary" or "Canary" => "canary", _ => null };
        if (repo == null && kind is "canary" or "stable" &&
            Regex.IsMatch(text, @"APP_RELEASE_REPO\s*=\s*RELEASE_REPOS\[APP_CHANNEL_KIND\]"))
        {
            var map = Regex.Match(text, @"RELEASE_REPOS\s*=\s*Object\.freeze\(\s*\{([^}]+)\}");
            var value = Regex.Match(map.Groups[1].Value, $@"\b{kind}\s*:\s*'([^']+)'");
            if (value.Success) repo = value.Groups[1].Value;
        }
        var bundled = Regex.Match(text, @"APP_ADDON_MANAGER_BUNDLED\s*=\s*(true|false)");
        var tm = Regex.Match(text, @"APP_VERSION_TAG\s*=\s*`([^`]*)`");
        var template = tm.Success ? tm.Groups[1].Value : null;
        var actual = template;
        if (actual != null)
        {
            actual = actual.Replace("${APP_VERSION}", version ?? "").Replace("${APP_CHANNEL}", channel ?? "").Replace("${APP_BUILD}", build ?? "");
        }
        var api = Regex.Match(text, @"HOST_PLUGIN_API\s*=\s*(\d+)");
        if (api.Success) o["hostApi"] = int.Parse(api.Groups[1].Value);
        o["version"] = version;
        o["channel"] = channel;
        o["build"] = build;
        o["channelKind"] = kind;
        o["releaseRepo"] = repo;
        o["managerBundled"] = bundled.Success ? bundled.Groups[1].Value == "true" : null;
        o["versionTagTemplate"] = template;
        o["versionTag"] = actual;
        return o;
    }

    private static string FirstNonEmptyLine(string? text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        return text.Split('\n').Select(x => x.Trim()).FirstOrDefault(x => x.Length > 0) ?? "";
    }

    private static List<string> Lines(string? text, int count) =>
        string.IsNullOrEmpty(text) ? new() : text.Replace("\r", "").Split('\n').Take(count).ToList();

    private async Task<(string key, Dictionary<string, object?>? snap, string? error)> FetchRepoAsync(RepoDef def, string? token, Dictionary<string, JsonElement> listed)
    {
        try
        {
            (JsonElement? root, int status, string? error) infoRes = listed.TryGetValue(def.FullName, out var known)
                ? (known, 200, null)
                : await GetJsonAsync($"https://api.github.com/repos/{def.FullName}", token);
            if (infoRes.root is not { } info || info.ValueKind != JsonValueKind.Object)
                return (def.Key, null, infoRes.error ?? "无法读取仓库信息");
            var branch = info.TryGetProperty("default_branch", out var db) ? db.GetString() ?? "main" : "main";
            var description = info.TryGetProperty("description", out var de) && de.ValueKind == JsonValueKind.String ? de.GetString() ?? "" : "";
            var pushedAt = info.TryGetProperty("pushed_at", out var pa) ? pa.GetString() : null;
            var stars = info.TryGetProperty("stargazers_count", out var st) ? st.GetInt32() : 0;
            var issues = info.TryGetProperty("open_issues_count", out var oi) ? oi.GetInt32() : 0;
            var htmlUrl = info.TryGetProperty("html_url", out var hu) ? hu.GetString() : $"https://github.com/{def.FullName}";

            var commitsRes = await GetJsonAsync($"https://api.github.com/repos/{def.FullName}/commits?per_page=6", token);
            var commits = new List<Dictionary<string, object?>>();
            if (commitsRes.root is { } cs && cs.ValueKind == JsonValueKind.Array)
            {
                foreach (var c in cs.EnumerateArray())
                {
                    var sha = c.TryGetProperty("sha", out var sh) ? sh.GetString() ?? "" : "";
                    var msg = "";
                    var date = "";
                    var author = "";
                    if (c.TryGetProperty("commit", out var cm) && cm.ValueKind == JsonValueKind.Object)
                    {
                        if (cm.TryGetProperty("message", out var mm) && mm.ValueKind == JsonValueKind.String) msg = (mm.GetString() ?? "").Split('\n')[0];
                        if (cm.TryGetProperty("author", out var au) && au.ValueKind == JsonValueKind.Object && au.TryGetProperty("date", out var dd)) date = dd.GetString() ?? "";
                        if (cm.TryGetProperty("author", out var au2) && au2.ValueKind == JsonValueKind.Object && au2.TryGetProperty("name", out var an)) author = an.GetString() ?? "";
                    }
                    commits.Add(new() { ["sha"] = sha, ["short"] = sha.Length > 7 ? sha[..7] : sha, ["message"] = msg, ["date"] = date, ["author"] = author });
                }
            }

            var relRes = await GetJsonAsync($"https://api.github.com/repos/{def.FullName}/releases/latest", token);
            Dictionary<string, object?>? release = null;
            if (relRes.status == 200 && relRes.root is { } rel && rel.ValueKind == JsonValueKind.Object)
            {
                release = new()
                {
                    ["tag"] = rel.TryGetProperty("tag_name", out var rt) ? rt.GetString() : null,
                    ["name"] = rel.TryGetProperty("name", out var rn) ? rn.GetString() : null,
                    ["publishedAt"] = rel.TryGetProperty("published_at", out var rp) ? rp.GetString() : null,
                    ["url"] = rel.TryGetProperty("html_url", out var rh) ? rh.GetString() : null,
                    ["targetCommitish"] = rel.TryGetProperty("target_commitish", out var rc) ? rc.GetString() : null,
                    ["assets"] = rel.TryGetProperty("assets", out var ra) && ra.ValueKind == JsonValueKind.Array
                        ? ra.EnumerateArray().Select(a => new Dictionary<string, object?>
                        {
                            ["name"] = a.TryGetProperty("name", out var an) ? an.GetString() : "",
                            ["size"] = a.TryGetProperty("size", out var asz) ? asz.GetInt64() : 0,
                        }).ToList()
                        : new List<Dictionary<string, object?>>(),
                };
            }

            var tagsRes = await GetJsonAsync($"https://api.github.com/repos/{def.FullName}/tags?per_page=24", token);
            var tags = new List<Dictionary<string, object?>>();
            if (tagsRes.root is { } ts && ts.ValueKind == JsonValueKind.Array)
            {
                foreach (var t in ts.EnumerateArray())
                {
                    var name = t.TryGetProperty("name", out var tn) ? tn.GetString() ?? "" : "";
                    var sha = "";
                    if (t.TryGetProperty("commit", out var tc) && tc.ValueKind == JsonValueKind.Object && tc.TryGetProperty("sha", out var tsh)) sha = tsh.GetString() ?? "";
                    tags.Add(new() { ["name"] = name, ["sha"] = sha, ["short"] = sha.Length > 7 ? sha[..7] : sha });
                }
            }

            var files = new Dictionary<string, object?>();
            var snapshotRef = commits.FirstOrDefault()?["sha"] as string;
            if (string.IsNullOrEmpty(snapshotRef)) snapshotRef = branch;
            async Task<string?> Raw(string path) => await GetRawAsync(def.FullName, snapshotRef, path);
            var readmeTask = Raw("README.md");
            var licenseTask = Raw("LICENSE");
            if (def.Role == "scope")
            {
                var specTask = Raw("PLUGIN_SPEC.md");
                var coreTask = Raw("js/core.js");
                var exeTask = Raw("EXE使用说明.txt");
                var csprojTask = Raw("native/NeonScope.csproj");
                await Task.WhenAll(coreTask, exeTask, csprojTask, readmeTask, licenseTask, specTask);
                var coreText = coreTask.Result;
                var constants = ParseCoreConstants(coreText);
                files["core"] = constants;
                if (constants.TryGetValue("hostApi", out var host) && host is int level && level >= 3)
                {
                    var source = await Raw("js/plugin-compat.js") ?? "";
                    var capMatch = Regex.Match(source, @"capabilities\s*=\s*\[([^\]]*)\]");
                    if (capMatch.Success) constants["capabilities"] = Regex.Matches(capMatch.Groups[1].Value, @"'([^']+)'")
                        .Select(m => m.Groups[1].Value).ToArray();
                }
                var readme = readmeTask.Result ?? "";
                var badges = new Dictionary<string, object?>();
                foreach (Match m in Regex.Matches(readme, @"badge/(canary|stable)-([A-Za-z0-9_.]+?)-[0-9a-fA-F]{6}"))
                    badges[m.Groups[1].Value] = m.Groups[2].Value;
                files["badges"] = badges;
                files["readmeHeading"] = FirstNonEmptyLine(readme);
                files["exeFirst"] = FirstNonEmptyLine(exeTask.Result);
                var csproj = csprojTask.Result ?? "";
                files["csprojVersion"] = Regex.Match(csproj, @"<Version>([^<]+)</Version>").Groups[1].Value;
                files["licenseKind"] = ClassifyLicense(licenseTask.Result);
                var spec = specTask.Result ?? "";
                files["specVersion"] = Regex.Match(spec, @"版本：\s*`?(\d+)`?").Groups[1].Value;
                files["hasStableReadme"] = (await Raw("README.stable.md")) != null;
            }
            else
            {
                var pluginTask = Raw("plugin.json");
                await Task.WhenAll(pluginTask, readmeTask, licenseTask);
                JsonElement? plugin = null;
                try
                {
                    var ptext = pluginTask.Result;
                    if (!string.IsNullOrWhiteSpace(ptext))
                    {
                        using var pdoc = JsonDocument.Parse(ptext.TrimStart('\uFEFF'));
                        plugin = pdoc.RootElement.Clone();
                    }
                }
                catch { /* invalid manifest flagged by health */ }
                files["plugin"] = plugin;
                files["pluginText"] = pluginTask.Result;
                files["readmeHead"] = string.Join("\n", Lines(readmeTask.Result, 80));
                files["licenseKind"] = ClassifyLicense(licenseTask.Result);
                if (def.Role is "manager" or "api")
                {
                    var header = (await Raw("index.js") ?? "").TrimStart('\uFEFF');
                    var spdx = Regex.Match(header, @"(?m)^//\s*SPDX-License-Identifier:\s*([\w.\-+]+)");
                    if (spdx.Success) files["entryLicense"] = spdx.Groups[1].Value;
                }
                if (def.Role is "manager")
                {
                    var spec = (await Raw("docs/PLUGIN_SPEC.md")) ?? "";
                    files["specVersion"] = Regex.Match(spec, @"版本：\s*`?(\d+)`?").Groups[1].Value;
                }
            }

            var snap = new Dictionary<string, object?>
            {
                ["key"] = def.Key,
                ["fullName"] = def.FullName,
                ["role"] = def.Role,
                ["channel"] = def.Channel,
                ["label"] = def.Label,
                ["installId"] = def.InstallId,
                ["description"] = description,
                ["defaultBranch"] = branch,
                ["pushedAt"] = pushedAt,
                ["stars"] = stars,
                ["openIssues"] = issues,
                ["htmlUrl"] = htmlUrl,
                ["mainSha"] = commits.Count > 0 ? commits[0]["sha"] : null,
                ["mainShort"] = commits.Count > 0 ? commits[0]["short"] : null,
                ["mainMessage"] = commits.Count > 0 ? commits[0]["message"] : null,
                ["mainDate"] = commits.Count > 0 ? commits[0]["date"] : null,
                ["commits"] = commits,
                ["release"] = release,
                ["tags"] = tags,
                ["files"] = files,
                ["fetchedAt"] = DateTime.UtcNow.ToString("o"),
            };
            return (def.Key, snap, null);
        }
        catch (Exception ex)
        {
            return (def.Key, null, ex.Message);
        }
    }

    public async Task<Dictionary<string, object?>> GetOverviewAsync(bool force = false)
    {
        if (!force && _lastOverview != null && (DateTime.UtcNow - _lastAt).TotalSeconds < (HasToken ? 55 : 3600))
            return _lastOverview;

        EnsureToken();
        var token = _token;
        JsonElement? previousRepos = null;
        string? cachedAt = null;
        try
        {
            if (File.Exists(_cachePath))
            {
                using var pdoc = JsonDocument.Parse(await File.ReadAllTextAsync(_cachePath));
                if (pdoc.RootElement.TryGetProperty("repos", out var pr) && pr.ValueKind == JsonValueKind.Object) previousRepos = pr.Clone();
                if (pdoc.RootElement.TryGetProperty("generatedAt", out var ga)) cachedAt = ga.GetString();
            }
        }
        catch { /* corrupt cache ignored */ }

        var sem = new SemaphoreSlim(7);
        var listed = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
        var inventory = Repos.ToList();
        string? discoveryError = null;
        for (var page = 1; page <= 10; page++)
        {
            var result = await GetJsonAsync($"https://api.github.com/users/Tatsukini/repos?per_page=100&page={page}", token);
            if (result.root is not JsonElement list || list.ValueKind != JsonValueKind.Array)
            {
                discoveryError = result.error ?? "插件目录读取失败";
                foreach (var cached in _inventory.Where(p => inventory.All(r => r.Key != p.Key))) inventory.Add(cached);
                break;
            }
            foreach (var entry in list.EnumerateArray())
            {
                var name = entry.GetProperty("name").GetString() ?? "";
                var fullName = "Tatsukini/" + name;
                listed[fullName] = entry;
                if (!name.StartsWith("Tatsukini-Neon-", StringComparison.OrdinalIgnoreCase)
                    || name.Contains("Neon-Scope-",StringComparison.OrdinalIgnoreCase)
                    || entry.GetProperty("archived").GetBoolean() || entry.GetProperty("fork").GetBoolean()
                    || inventory.Any(r => r.FullName.Equals(fullName,StringComparison.OrdinalIgnoreCase))) continue;
                inventory.Add(new RepoDef {Key=name.ToLowerInvariant(),FullName=fullName,Role="plugin",
                    Channel="shared", Label=name["Tatsukini-Neon-".Length..], InstallId=fullName});
            }
            if (list.GetArrayLength() < 100) break;
        }
        _inventory = inventory.ToArray();
        var tasks = inventory.Select(async def =>
        {
            await sem.WaitAsync();
            try { return await FetchRepoAsync(def, token, listed); }
            finally { sem.Release(); }
        }).ToList();
        var results = await Task.WhenAll(tasks);

        var repos = new Dictionary<string, object?>();
        var errors = new List<string>();
        if (discoveryError != null) errors.Add(discoveryError);
        var usedCache = false;
        foreach (var (key, snap, error) in results)
        {
            if (snap != null) { repos[key] = snap; continue; }
            errors.Add($"{key}: {error}");
            if (previousRepos is { } pr && pr.TryGetProperty(key, out var old) && old.ValueKind == JsonValueKind.Object)
            {
                repos[key] = old.Clone();
                usedCache = true;
            }
        }

        if (repos.Count == 0 && previousRepos is { } allPrev)
        {
            foreach (var prop in allPrev.EnumerateObject()) repos[prop.Name] = prop.Value.Clone();
            usedCache = true;
        }

        var overview = new Dictionary<string, object?>
        {
            ["generatedAt"] = DateTime.UtcNow.ToString("o"),
            ["source"] = usedCache ? "cache" : "github",
            ["stale"] = usedCache,
            ["errors"] = errors,
            ["hasToken"] = !string.IsNullOrEmpty(token),
            ["tokenSource"] = !string.IsNullOrEmpty(token) ? (Environment.GetEnvironmentVariable("GITHUB_TOKEN") != null || Environment.GetEnvironmentVariable("GH_TOKEN") != null ? "env" : "gh-cli") : "none",
            ["repos"] = repos,
            ["cache"] = new Dictionary<string, object?> { ["path"] = _cachePath, ["savedAt"] = cachedAt },
            ["app"] = new Dictionary<string, object?>
            {
                ["version"] = AppVersion,
                ["dataDir"] = _dataDir,
                ["webView"] = "WebView2",
            },
        };
        if (repos.Count > 0)
        {
            try { await File.WriteAllTextAsync(_cachePath, JsonSerializer.Serialize(overview, JsonOut), new UTF8Encoding(false)); } catch { }
        }
        _lastOverview = overview;
        _lastAt = DateTime.UtcNow;
        return overview;
    }

    public async Task<Dictionary<string, object?>> GetManifestAtRefAsync(string repoFullName, string gitRef)
    {
        if (!Regex.IsMatch(repoFullName, @"^Tatsukini/[A-Za-z0-9_.\-]+$")) throw new Exception("仓库名不合法");
        if (!Regex.IsMatch(gitRef, @"^[A-Za-z0-9_.\-]+$")) throw new Exception("ref 不合法");
        var def = _inventory.FirstOrDefault(r => r.FullName == repoFullName);
        if (def == null) throw new Exception("只支持 ATLAS 已登记的仓库");
        var result = new Dictionary<string, object?> { ["repo"] = repoFullName, ["ref"] = gitRef, ["role"] = def.Role };
        if (def.Role == "scope")
        {
            var core = await GetRawAsync(repoFullName, gitRef, "js/core.js");
            if (core == null) throw new Exception("该 ref 下没有 js/core.js");
            result["core"] = ParseCoreConstants(core);
            result["exeFirst"] = FirstNonEmptyLine(await GetRawAsync(repoFullName, gitRef, "EXE使用说明.txt"));
            result["readmeHeading"] = FirstNonEmptyLine(await GetRawAsync(repoFullName, gitRef, "README.md"));
        }
        else
        {
            var ptext = await GetRawAsync(repoFullName, gitRef, "plugin.json");
            if (string.IsNullOrWhiteSpace(ptext)) throw new Exception("该 ref 下没有 plugin.json");
            try
            {
                using var doc = JsonDocument.Parse(ptext.TrimStart('\uFEFF'));
                result["plugin"] = doc.RootElement.Clone();
            }
            catch { throw new Exception("plugin.json 不是合法 JSON"); }
            result["pluginText"] = ptext;
            result["licenseKind"] = ClassifyLicense(await GetRawAsync(repoFullName, gitRef, "LICENSE"));
            result["readmeHead"] = string.Join("\n", Lines(await GetRawAsync(repoFullName, gitRef, "README.md"), 50));
            if (def.Role == "manager")
                result["specVersion"] = Regex.Match((await GetRawAsync(repoFullName, gitRef, "docs/PLUGIN_SPEC.md")) ?? "", @"版本：\s*`?(\d+)`?").Groups[1].Value;
        }
        return result;
    }
}
