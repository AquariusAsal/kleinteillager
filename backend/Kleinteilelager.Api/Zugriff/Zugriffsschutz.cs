using System.Collections.Concurrent;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Kleinteilelager.Api.Dtos;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;

namespace Kleinteilelager.Api.Zugriff;

/// <summary>
/// Zugriffsschutz für den Online-Betrieb (Abschnitt "Zugriff" in appsettings.json bzw. Umgebungsvariablen):
///
///   Zugriff:Benutzer          Benutzername für die Anmeldung (Standard "lager")
///   Zugriff:Passwort          gesetzt -> Dashboard zeigt einen Anmelde-Bildschirm, die API verlangt eine Sitzung
///   Zugriff:NurLesen          true -> Ausgabe und Einlagern sind gesperrt, das Dashboard zeigt nur an
///   Zugriff:SchluesselOrdner  optional: Ordner für die Schlüssel der Sitzungs-Cookies,
///                             damit Anmeldungen einen Neustart überstehen (z. B. /data/schluessel)
///
/// Ohne Passwort (lokale Entwicklung) ist keine Anmeldung nötig.
///
/// Schnittstelle:
///   GET  /api/sitzung   -> { anmeldungNoetig, angemeldet, benutzer, nurLesen }
///   POST /api/anmelden  -> Body { benutzer, passwort }, setzt ein httpOnly-Cookie
///   POST /api/abmelden  -> löscht das Cookie
/// </summary>
public sealed class ZugriffOptionen
{
    public string Benutzer { get; set; } = "lager";
    public string? Passwort { get; set; }
    public bool NurLesen { get; set; }
    public string? SchluesselOrdner { get; set; }

    public bool AnmeldungNoetig => !string.IsNullOrEmpty(Passwort);
}

public record AnmeldeAnfrage(string? Benutzer, string? Passwort);

public record SitzungDto(bool AnmeldungNoetig, bool Angemeldet, string? Benutzer, bool NurLesen);

/// <summary>
/// Merkt sich fehlgeschlagene Anmeldungen pro Adresse. Nach zu vielen Fehlversuchen
/// wird die Adresse für eine Weile gesperrt (Schutz gegen Passwort-Raten).
/// </summary>
public sealed class AnmeldeBremse
{
    public const int MaxFehlversuche = 5;
    public static readonly TimeSpan Zeitfenster = TimeSpan.FromMinutes(15);

    private readonly ConcurrentDictionary<string, (int Anzahl, DateTime Erster)> fehlversuche = new();

    /// <summary>Restliche Sperrzeit oder null, wenn die Adresse es versuchen darf.</summary>
    public TimeSpan? Gesperrt(string adresse)
    {
        if (!fehlversuche.TryGetValue(adresse, out var e)) return null;
        var ende = e.Erster + Zeitfenster;
        if (DateTime.UtcNow >= ende)
        {
            fehlversuche.TryRemove(adresse, out _);
            return null;
        }
        return e.Anzahl >= MaxFehlversuche ? ende - DateTime.UtcNow : null;
    }

    public void Fehlversuch(string adresse)
    {
        // Alte Einträge gelegentlich aufräumen, damit die Liste nicht wächst
        if (fehlversuche.Count > 10_000)
            foreach (var (k, v) in fehlversuche)
                if (DateTime.UtcNow - v.Erster > Zeitfenster) fehlversuche.TryRemove(k, out _);

        fehlversuche.AddOrUpdate(adresse,
            _ => (1, DateTime.UtcNow),
            (_, e) => DateTime.UtcNow - e.Erster > Zeitfenster ? (1, DateTime.UtcNow) : (e.Anzahl + 1, e.Erster));
    }

    public void Erfolg(string adresse) => fehlversuche.TryRemove(adresse, out _);
}

public static class Zugriffsschutz
{
    private const string Schema = CookieAuthenticationDefaults.AuthenticationScheme;

    public static ZugriffOptionen AddZugriffsschutz(this WebApplicationBuilder builder)
    {
        var optionen = builder.Configuration.GetSection("Zugriff").Get<ZugriffOptionen>() ?? new ZugriffOptionen();
        builder.Services.AddSingleton(optionen);
        builder.Services.AddSingleton<AnmeldeBremse>();

        if (!string.IsNullOrWhiteSpace(optionen.SchluesselOrdner))
        {
            Directory.CreateDirectory(optionen.SchluesselOrdner);
            builder.Services.AddDataProtection()
                .SetApplicationName("Kleinteilelager")
                .PersistKeysToFileSystem(new DirectoryInfo(optionen.SchluesselOrdner));
        }

        builder.Services.AddAuthentication(Schema).AddCookie(Schema, o =>
        {
            o.Cookie.Name = "kleinteilelager.sitzung";
            o.Cookie.HttpOnly = true;                              // für JavaScript unsichtbar
            o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest; // über HTTPS nur verschlüsselt
            o.Cookie.SameSite = SameSiteMode.Strict;                // schützt gegen fremde Seiten (CSRF)
            o.ExpireTimeSpan = TimeSpan.FromHours(12);
            o.SlidingExpiration = true;
            // Die API soll 401 liefern statt auf eine Login-Seite umzuleiten
            o.Events.OnRedirectToLogin = k => { k.Response.StatusCode = 401; return Task.CompletedTask; };
            o.Events.OnRedirectToAccessDenied = k => { k.Response.StatusCode = 403; return Task.CompletedTask; };
        });
        builder.Services.AddAuthorization();
        return optionen;
    }

    public static void UseZugriffsschutz(this WebApplication app)
    {
        var optionen = app.Services.GetRequiredService<ZugriffOptionen>();

        // Hinter dem Proxy des Hosters (Railway, Render, ...) ist die Anfrage über HTTPS gekommen,
        // auch wenn sie intern als HTTP ankommt. Wichtig, damit das Cookie als "Secure" gesetzt wird.
        app.Use((k, weiter) =>
        {
            if (k.Request.Headers["X-Forwarded-Proto"].ToString().Split(',')[0].Trim() == "https")
                k.Request.Scheme = "https";
            return weiter(k);
        });

        app.UseAuthentication();

        app.Use(async (k, weiter) =>
        {
            var pfad = k.Request.Path;
            var istApi = pfad.StartsWithSegments("/api");
            var istOffen = pfad.StartsWithSegments("/api/sitzung") || pfad.StartsWithSegments("/api/anmelden")
                           || pfad.StartsWithSegments("/api/abmelden");

            if (istApi && !istOffen && optionen.AnmeldungNoetig && k.User.Identity?.IsAuthenticated != true)
            {
                k.Response.StatusCode = 401;
                await k.Response.WriteAsJsonAsync(new BuchungsAntwort(false, "Anmeldung erforderlich."));
                return;
            }

            if (istApi && !istOffen && optionen.NurLesen && !HttpMethods.IsGet(k.Request.Method))
            {
                k.Response.StatusCode = 403;
                await k.Response.WriteAsJsonAsync(new BuchungsAntwort(false,
                    "Nur-Lesen-Modus: Ausgabe und Einlagern sind in dieser Online-Version gesperrt."));
                return;
            }

            await weiter(k);
        });

        app.MapGet("/api/sitzung", (HttpContext k) => Sitzung(k, optionen));

        app.MapPost("/api/anmelden", async (HttpContext k, AnmeldeAnfrage? anfrage, AnmeldeBremse bremse) =>
        {
            if (!optionen.AnmeldungNoetig) return Results.Json(Sitzung(k, optionen));

            var adresse = ClientAdresse(k);
            if (bremse.Gesperrt(adresse) is { } rest)
            {
                var minuten = (int)Math.Ceiling(rest.TotalMinutes);
                return Results.Json(new BuchungsAntwort(false,
                    $"Zu viele Fehlversuche. Bitte in {minuten} Minute{(minuten == 1 ? "" : "n")} erneut versuchen."),
                    statusCode: 429);
            }

            if (!Gleich(anfrage?.Benutzer?.Trim(), optionen.Benutzer) | !Gleich(anfrage?.Passwort, optionen.Passwort))
            {
                bremse.Fehlversuch(adresse);
                await Task.Delay(TimeSpan.FromSeconds(1)); // bremst automatisches Durchprobieren
                app.Logger.LogWarning("Fehlgeschlagene Anmeldung von {Adresse}", adresse);
                return Results.Json(new BuchungsAntwort(false, "Benutzername oder Passwort ist falsch."), statusCode: 401);
            }

            bremse.Erfolg(adresse);
            var identitaet = new ClaimsIdentity([new Claim(ClaimTypes.Name, optionen.Benutzer)], Schema);
            await k.SignInAsync(Schema, new ClaimsPrincipal(identitaet));
            return Results.Json(new SitzungDto(true, true, optionen.Benutzer, optionen.NurLesen));
        });

        app.MapPost("/api/abmelden", async (HttpContext k) =>
        {
            await k.SignOutAsync(Schema);
            return Results.Json(new SitzungDto(optionen.AnmeldungNoetig, !optionen.AnmeldungNoetig, null, optionen.NurLesen));
        });

        app.Logger.LogInformation("Zugriffsschutz: Anmeldung {Anmeldung}, Nur-Lesen {NurLesen}",
            optionen.AnmeldungNoetig ? "an" : "aus", optionen.NurLesen ? "an" : "aus");
    }

    private static SitzungDto Sitzung(HttpContext k, ZugriffOptionen o)
    {
        if (!o.AnmeldungNoetig) return new SitzungDto(false, true, null, o.NurLesen);
        var angemeldet = k.User.Identity?.IsAuthenticated == true;
        return new SitzungDto(true, angemeldet, angemeldet ? k.User.Identity!.Name : null, o.NurLesen);
    }

    /// <summary>Vergleich in konstanter Zeit, damit die Antwortzeit nichts über das Passwort verrät.</summary>
    private static bool Gleich(string? gesendet, string? erwartet) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(gesendet ?? "")),
            SHA256.HashData(Encoding.UTF8.GetBytes(erwartet ?? "")));

    /// <summary>
    /// Adresse des Browsers. Hinter einem Proxy hängt dieser die echte Adresse hinten an X-Forwarded-For an;
    /// der letzte Eintrag stammt also vom Proxy selbst und kann nicht vom Browser gefälscht werden.
    /// </summary>
    private static string ClientAdresse(HttpContext k)
    {
        var weitergeleitet = k.Request.Headers["X-Forwarded-For"].ToString();
        if (!string.IsNullOrWhiteSpace(weitergeleitet))
        {
            var letzte = weitergeleitet.Split(',')[^1].Trim();
            if (IPAddress.TryParse(letzte, out _)) return letzte;
        }
        return k.Connection.RemoteIpAddress?.ToString() ?? "unbekannt";
    }
}
