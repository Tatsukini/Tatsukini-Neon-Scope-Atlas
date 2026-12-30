using System.Text.Encodings.Web;
using System.Text.Json;

namespace NeonScopeAtlas;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        var dumpIndex = Array.IndexOf(args, "--dump");
        if (dumpIndex >= 0)
        {
            var outPath = dumpIndex + 1 < args.Length ? args[dumpIndex + 1] : "snapshot.json";
            var data = new AtlasService().GetOverviewAsync(true).GetAwaiter().GetResult();
            var json = JsonSerializer.Serialize(data, new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = false });
            var snapshot = System.Text.Json.Nodes.JsonNode.Parse(json)!;
            snapshot["source"] = "snapshot";
            snapshot["stale"] = true;
            snapshot["hasToken"] = false;
            snapshot["tokenSource"] = "none";
            snapshot.AsObject().Remove("cache");
            snapshot["app"]?.AsObject().Remove("dataDir");
            File.WriteAllText(outPath, snapshot.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping }), new System.Text.UTF8Encoding(false));
            return 0;
        }
        var refIndex = Array.IndexOf(args, "--ref");
        if (refIndex >= 0 && refIndex + 2 < args.Length)
        {
            var data = new AtlasService().GetManifestAtRefAsync(args[refIndex + 1], args[refIndex + 2]).GetAwaiter().GetResult();
            var json = JsonSerializer.Serialize(data, new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, WriteIndented = true });
            if (refIndex + 3 < args.Length) File.WriteAllText(args[refIndex + 3], json, new System.Text.UTF8Encoding(false));
            return 0;
        }
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new MainForm(args));
        return 0;
    }
}
