using System.Text.Json.Serialization;
using Kleinteilelager.Api.Daten;
using Kleinteilelager.Api.Dienste;
using Kleinteilelager.Api.Dtos;
using Kleinteilelager.Api.Portal;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);

// Hosting-Dienste wie Render geben den Port über die Umgebungsvariable PORT vor.
var hostingPort = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(hostingPort))
    builder.Configuration["Urls"] = $"http://0.0.0.0:{hostingPort}";

// ---------- Datenbank: SQLite (Entwicklung) oder MariaDB (Betrieb), siehe appsettings.json ----------
var dbAnbieter = builder.Configuration["Datenbank:Anbieter"] ?? "Sqlite";
var dbVerbindung = builder.Configuration["Datenbank:Verbindung"]
    ?? throw new InvalidOperationException("Datenbank:Verbindung fehlt in appsettings.json");

builder.Services.AddDbContext<LagerDbContext>(o =>
{
    switch (dbAnbieter.ToLowerInvariant())
    {
        case "sqlite":
            o.UseSqlite(dbVerbindung);
            break;
        case "mariadb":
            var version = builder.Configuration["Datenbank:ServerVersion"] ?? "11.4.0-mariadb";
            o.UseMySql(dbVerbindung, ServerVersion.Parse(version));
            break;
        default:
            throw new InvalidOperationException($"Unbekannter Datenbank-Anbieter '{dbAnbieter}' (Sqlite oder MariaDb).");
    }
});

// ---------- Portal: hier wird später die echte Steuerung eingetragen ----------
var portalOptionen = builder.Configuration.GetSection("Portal").Get<PortalOptionen>() ?? new PortalOptionen();
builder.Services.AddSingleton(portalOptionen);
builder.Services.AddSingleton<IPortalSteuerung>(sp => portalOptionen.Art.ToLowerInvariant() switch
{
    "simuliert" => ActivatorUtilities.CreateInstance<SimuliertesPortal>(sp),
    // "s7-1200" => ActivatorUtilities.CreateInstance<S7Portal>(sp),
    // "esp32"   => ActivatorUtilities.CreateInstance<Esp32Portal>(sp),
    _ => throw new InvalidOperationException($"Unbekannte Portal-Art '{portalOptionen.Art}'."),
});
builder.Services.AddSingleton<PortalSperre>();
builder.Services.AddScoped<LagerService>();

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
    .ConfigureApiBehaviorOptions(o =>
    {
        // Ungültige Anfragen (z. B. kein JSON, "menge": "abc") im selben Format wie alle Fehler beantworten,
        // damit das Dashboard die Meldung anzeigen kann.
        o.InvalidModelStateResponseFactory = _ =>
            new BadRequestObjectResult(new BuchungsAntwort(false, "Ungültige Anfrage."));
    });

var app = builder.Build();

// "dotnet run -- --schema" gibt nur das CREATE-Skript für die eingestellte Datenbank aus
// (so entsteht datenbank/schema_mariadb.sql) und beendet sich dann.
if (args.Contains("--schema"))
{
    using var scope = app.Services.CreateScope();
    Console.WriteLine(scope.ServiceProvider.GetRequiredService<LagerDbContext>().Database.GenerateCreateScript());
    return;
}

// Datenbank anlegen (falls nötig) und beim ersten Start mit Beispieldaten füllen
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<LagerDbContext>();
    db.Database.EnsureCreated();
    Startdaten.Einspielen(db);
    app.Logger.LogInformation("Datenbank: {Anbieter}, Portal: {Portal}", dbAnbieter, portalOptionen.Art);
}

// ---------- Zugriffsschutz für den Online-Betrieb (siehe "Zugriff" in appsettings.json) ----------
// Zugriff:Passwort  -> gesetzt: Browser fragt nach Benutzername/Passwort (Basic-Auth, nur über HTTPS sinnvoll)
// Zugriff:NurLesen  -> true: Ausgabe und Einlagern sind gesperrt, das Dashboard zeigt nur an
var zugriffBenutzer = app.Configuration["Zugriff:Benutzer"] ?? "lager";
var zugriffPasswort = app.Configuration["Zugriff:Passwort"];
var nurLesen = app.Configuration.GetValue("Zugriff:NurLesen", false);
if (!string.IsNullOrEmpty(zugriffPasswort) || nurLesen)
{
    var erwartet = string.IsNullOrEmpty(zugriffPasswort)
        ? null
        : System.Text.Encoding.UTF8.GetBytes($"{zugriffBenutzer}:{zugriffPasswort}");

    app.Use(async (kontext, weiter) =>
    {
        if (erwartet is not null)
        {
            var kopf = kontext.Request.Headers.Authorization.ToString();
            byte[] gesendet = [];
            if (kopf.StartsWith("Basic ", StringComparison.OrdinalIgnoreCase))
            {
                try { gesendet = Convert.FromBase64String(kopf[6..].Trim()); } catch (FormatException) { }
            }
            if (!System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(gesendet, erwartet))
            {
                kontext.Response.StatusCode = 401;
                kontext.Response.Headers.WWWAuthenticate = "Basic realm=\"Kleinteilelager\", charset=\"UTF-8\"";
                await kontext.Response.WriteAsJsonAsync(new BuchungsAntwort(false, "Anmeldung erforderlich."));
                return;
            }
        }

        if (nurLesen && kontext.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(kontext.Request.Method))
        {
            kontext.Response.StatusCode = 403;
            await kontext.Response.WriteAsJsonAsync(new BuchungsAntwort(false, "Nur-Lesen-Modus: Ausgabe und Einlagern sind in dieser Online-Version gesperrt."));
            return;
        }

        await weiter();
    });
    app.Logger.LogInformation("Zugriffsschutz: Passwort {Passwort}, Nur-Lesen {NurLesen}",
        erwartet is null ? "aus" : "an", nurLesen ? "an" : "aus");
}

// Fertig gebautes Dashboard (dashboard/dist) mit ausliefern, wenn vorhanden.
// Dann reicht im Betrieb ein einziges Programm auf dem Rechner am Lager.
var dashboardOrdner = Path.GetFullPath(
    Path.Combine(builder.Environment.ContentRootPath, builder.Configuration["Dashboard:Ordner"] ?? "../../dashboard/dist"));
if (Directory.Exists(dashboardOrdner))
{
    var dateien = new PhysicalFileProvider(dashboardOrdner);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = dateien });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = dateien });
    app.Logger.LogInformation("Dashboard wird ausgeliefert aus {Ordner}", dashboardOrdner);
}

app.MapControllers();

// Unbekannte /api/...-Pfade im gleichen Fehlerformat beantworten
app.Map("/api/{**rest}", () => Results.Json(new BuchungsAntwort(false, "Unbekannter Endpunkt."), statusCode: 404));

var adresse = app.Configuration["Urls"] ?? "http://localhost:5000";
try
{
    app.Run();
}
catch (IOException f) when (f.InnerException is Microsoft.AspNetCore.Connections.AddressInUseException
                            || f.Message.Contains("address already in use", StringComparison.OrdinalIgnoreCase))
{
    // Typischer Fall: ein anderes Programm benutzt den Port schon.
    Console.Error.WriteLine();
    Console.Error.WriteLine($"FEHLER: Die Adresse {adresse} ist schon belegt – ein anderes Programm benutzt diesen Port.");
    Console.Error.WriteLine("Entweder das andere Programm beenden oder in appsettings.json bei \"Urls\" einen anderen Port");
    Console.Error.WriteLine("eintragen (dann auch BACKEND_URL in dashboard/vite.config.ts anpassen).");
    Console.Error.WriteLine("Welches Programm den Port belegt, zeigt in PowerShell:");
    Console.Error.WriteLine($"  Get-NetTCPConnection -LocalPort {new Uri(adresse.Split(';')[0]).Port} -State Listen | ForEach-Object {{ Get-Process -Id $_.OwningProcess }}");
    Environment.ExitCode = 1;
}
