using Kleinteilelager.Api.Daten;
using Kleinteilelager.Api.Dtos;
using Kleinteilelager.Api.Portal;
using Microsoft.EntityFrameworkCore;

namespace Kleinteilelager.Api.Dienste;

/// <summary>Ergebnis einer Ausgabe oder Einlagerung: HTTP-Status und Antwort an das Dashboard.</summary>
public record LagerErgebnis(int Status, BuchungsAntwort Antwort)
{
    public static LagerErgebnis Fehler(int status, string meldung) => new(status, new BuchungsAntwort(false, meldung));
}

/// <summary>Einstellungen aus dem Abschnitt "Lager" in appsettings.json.</summary>
public class LagerOptionen
{
    /// <summary>Höchstens so viele Stück passen in eine Box (gilt für alle Boxen gleich).</summary>
    public int BoxKapazitaet { get; set; } = 500;
}

/// <summary>
/// Es gibt nur ein Portal. Diese Sperre sorgt dafür, dass immer nur ein Auftrag
/// (Ausgabe oder Einlagerung) gleichzeitig läuft. Weitere Aufträge warten.
/// </summary>
public class PortalSperre
{
    public SemaphoreSlim Sperre { get; } = new(1, 1);

    /// <summary>
    /// Schritt des laufenden Auftrags für die Fortschrittsanzeige im Dashboard
    /// ("Holen", "Buchen", "Zurueckstellen"), null wenn kein Auftrag läuft.
    /// </summary>
    public string? Schritt { get; set; }
}

/// <summary>Die eigentliche Lagerlogik: Box auswählen, Portal fahren, Buchung schreiben.</summary>
public class LagerService(
    LagerDbContext db, IPortalSteuerung portal, PortalSperre sperre, LagerOptionen optionen, ILogger<LagerService> log)
{
    public async Task<List<BestandEintragDto>> BestandAsync(CancellationToken ct)
    {
        var plaetze = await db.Lagerplaetze
            .AsNoTracking()
            .Include(l => l.Bestand).ThenInclude(b => b!.Artikel)
            .OrderBy(l => l.Reihe).ThenBy(l => l.Spalte)
            .ToListAsync(ct);

        return plaetze.Select(l => new BestandEintragDto(
            LagerplatzDto.Von(l),
            l.Bestand is null ? null : ArtikelDto.Von(l.Bestand.Artikel),
            l.Bestand?.Menge ?? 0,
            l.Bestand?.Mindestbestand ?? 0,
            optionen.BoxKapazitaet)).ToList();
    }

    public async Task<List<BuchungDto>> BuchungenAsync(int limit, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 500);
        var liste = await db.Buchungen
            .AsNoTracking()
            .Include(b => b.Artikel)
            .Include(b => b.Lagerplatz)
            .OrderByDescending(b => b.Id) // Ids werden fortlaufend vergeben -> neueste zuerst
            .Take(limit)
            .ToListAsync(ct);
        return liste.Select(BuchungDto.Von).ToList();
    }

    /// <summary>
    /// Gibt Teile aus. Genommen wird die Box mit dem kleinsten Bestand, die genug enthält,
    /// damit angebrochene Boxen zuerst leer werden (wie im Mock des Dashboards).
    /// </summary>
    public async Task<LagerErgebnis> AusgabeAsync(AusgabeAnfrage anfrage, CancellationToken ct)
    {
        if (anfrage.Menge <= 0)
            return LagerErgebnis.Fehler(400, "Die Menge muss größer als 0 sein.");

        await sperre.Sperre.WaitAsync(ct);
        try
        {
            var artikel = await db.Artikel.FindAsync([anfrage.ArtikelId], ct);
            if (artikel is null)
                return LagerErgebnis.Fehler(404, $"Artikel {anfrage.ArtikelId} gibt es nicht.");

            var boxen = await db.Bestaende
                .Include(b => b.Lagerplatz)
                .Where(b => b.ArtikelId == anfrage.ArtikelId && b.Menge > 0)
                .OrderBy(b => b.Menge).ThenBy(b => b.LagerplatzId)
                .ToListAsync(ct);

            if (boxen.Count == 0)
                return LagerErgebnis.Fehler(409, "Artikel nicht auf Lager.");

            // Vereinfachung: eine Ausgabe kommt immer aus genau einer Box
            var box = boxen.FirstOrDefault(b => b.Menge >= anfrage.Menge);
            if (box is null)
                return LagerErgebnis.Fehler(409,
                    $"Keine Box hat {anfrage.Menge} Stück (gesamt {boxen.Sum(b => b.Menge)}, größte Box {boxen[^1].Menge}).");

            // 1. Box holen. Klappt das nicht, wird nichts gebucht.
            sperre.Schritt = "Holen";
            try
            {
                await portal.BoxBereitstellenAsync(box.Lagerplatz, ct);
            }
            catch (PortalFehler f)
            {
                log.LogWarning("Portal-Fehler beim Bereitstellen von {Box}: {Meldung}", box.Lagerplatz.Name, f.Message);
                return LagerErgebnis.Fehler(503, $"Portal-Störung: {f.Message}");
            }

            // 2. Buchen (Bestand und Buchung in einer Transaktion)
            sperre.Schritt = "Buchen";
            box.Menge -= anfrage.Menge;
            var buchung = new Buchung
            {
                Zeitpunkt = DateTime.UtcNow,
                Typ = BuchungsTyp.Ausgabe,
                Artikel = artikel,
                Lagerplatz = box.Lagerplatz,
                Menge = -anfrage.Menge,
            };
            db.Buchungen.Add(buchung);
            await db.SaveChangesAsync(ct);

            var meldung = $"{anfrage.Menge} Stück aus Box {box.Lagerplatz.Name} ausgegeben.";

            // 3. Box zurückstellen. Ein Fehler hier macht die Buchung nicht rückgängig.
            meldung += await ZurueckstellenAsync(box.Lagerplatz, ct);

            return new LagerErgebnis(200, new BuchungsAntwort(true, meldung, BuchungDto.Von(buchung)));
        }
        finally
        {
            sperre.Schritt = null;
            sperre.Sperre.Release();
        }
    }

    /// <summary>
    /// Legt einen neuen Artikel an. Gibt es schon einen mit gleicher Bezeichnung und Norm
    /// (Groß-/Kleinschreibung egal), wird nichts angelegt.
    /// </summary>
    public async Task<(int Status, ArtikelDto? Artikel, string Meldung)> ArtikelAnlegenAsync(
        ArtikelAnlegenAnfrage anfrage, CancellationToken ct)
    {
        var bezeichnung = (anfrage.Bezeichnung ?? "").Trim();
        var norm = (anfrage.Norm ?? "").Trim();
        if (bezeichnung.Length == 0)
            return (400, null, "Bitte eine Bezeichnung eingeben.");
        if (bezeichnung.Length > 100)
            return (400, null, "Die Bezeichnung darf höchstens 100 Zeichen lang sein.");
        if (norm.Length > 30)
            return (400, null, "Die Norm darf höchstens 30 Zeichen lang sein.");

        // Wenige Artikel -> im Speicher vergleichen, damit es mit SQLite und MariaDB gleich funktioniert
        var vorhanden = (await db.Artikel.AsNoTracking().ToListAsync(ct)).FirstOrDefault(a =>
            string.Equals(a.Bezeichnung, bezeichnung, StringComparison.OrdinalIgnoreCase)
            && string.Equals(a.Norm, norm, StringComparison.OrdinalIgnoreCase));
        if (vorhanden is not null)
            return (409, null, $"„{vorhanden.Bezeichnung}“ gibt es schon (Artikel {vorhanden.Id}).");

        var artikel = new Artikel { Bezeichnung = bezeichnung, Norm = norm };
        db.Artikel.Add(artikel);
        await db.SaveChangesAsync(ct);
        log.LogInformation("Neuer Artikel {Id}: {Bezeichnung} {Norm}", artikel.Id, bezeichnung, norm);
        return (201, ArtikelDto.Von(artikel), "");
    }

    /// <summary>
    /// Lagert Teile ein. Ohne vorgegebenen Lagerplatz wird zuerst eine Box mit demselben Artikel
    /// genommen, in die die Menge noch passt (die mit dem kleinsten Bestand), sonst die erste freie Box.
    /// Eine Box gilt als frei, wenn sie keinen Inhalt hat oder ihr Bestand 0 ist.
    /// </summary>
    public async Task<LagerErgebnis> EinlagernAsync(EinlagernAnfrage anfrage, CancellationToken ct)
    {
        var kapazitaet = optionen.BoxKapazitaet;
        if (anfrage.Menge <= 0)
            return LagerErgebnis.Fehler(400, "Die Menge muss größer als 0 sein.");
        if (anfrage.Menge > kapazitaet)
            return LagerErgebnis.Fehler(400, $"Höchstens {kapazitaet} Stück passen in eine Box.");
        if (anfrage.Mindestbestand is < 0)
            return LagerErgebnis.Fehler(400, "Der Mindestbestand darf nicht negativ sein.");

        await sperre.Sperre.WaitAsync(ct);
        try
        {
            var artikel = await db.Artikel.FindAsync([anfrage.ArtikelId], ct);
            if (artikel is null)
                return LagerErgebnis.Fehler(404, $"Artikel {anfrage.ArtikelId} gibt es nicht.");

            Lagerplatz? platz;
            if (anfrage.LagerplatzId is int gewuenscht)
            {
                platz = await db.Lagerplaetze.Include(l => l.Bestand).ThenInclude(b => b!.Artikel)
                    .FirstOrDefaultAsync(l => l.Id == gewuenscht, ct);
                if (platz is null)
                    return LagerErgebnis.Fehler(404, $"Lagerplatz {gewuenscht} gibt es nicht.");
                if (platz.Bestand is { Menge: > 0 } belegt && belegt.ArtikelId != artikel.Id)
                    return LagerErgebnis.Fehler(409,
                        $"Box {platz.Name} ist mit „{belegt.Artikel.Bezeichnung}“ belegt. Bitte eine freie Box oder eine Box mit demselben Artikel wählen.");
                var drin = platz.Bestand?.Menge ?? 0;
                if (drin + anfrage.Menge > kapazitaet)
                    return LagerErgebnis.Fehler(409, drin >= kapazitaet
                        ? $"Box {platz.Name} ist voll ({drin} von {kapazitaet} Stück)."
                        : $"Box {platz.Name} ist zu voll: Es passen nur noch {kapazitaet - drin} Stück hinein.");
            }
            else
            {
                var platzFuer = anfrage.Menge;
                platz = (await db.Lagerplaetze.Include(l => l.Bestand)
                            .Where(l => l.Bestand != null && l.Bestand.ArtikelId == artikel.Id && l.Bestand.Menge > 0)
                            .ToListAsync(ct))
                        .Where(l => l.Bestand!.Menge + platzFuer <= kapazitaet)
                        .OrderBy(l => l.Bestand!.Menge).ThenBy(l => l.Id)
                        .FirstOrDefault()
                        ?? await db.Lagerplaetze.Include(l => l.Bestand)
                            .Where(l => l.Bestand == null || l.Bestand.Menge == 0)
                            .OrderBy(l => l.Reihe).ThenBy(l => l.Spalte)
                            .FirstOrDefaultAsync(ct);
                if (platz is null)
                    return LagerErgebnis.Fehler(409, "Keine passende Box frei: Alle Boxen mit diesem Artikel sind zu voll und es gibt keine leere Box.");
            }

            sperre.Schritt = "Holen";
            try
            {
                await portal.BoxBereitstellenAsync(platz, ct);
            }
            catch (PortalFehler f)
            {
                log.LogWarning("Portal-Fehler beim Bereitstellen von {Box}: {Meldung}", platz.Name, f.Message);
                return LagerErgebnis.Fehler(503, $"Portal-Störung: {f.Message}");
            }

            sperre.Schritt = "Buchen";
            if (platz.Bestand is null)
            {
                db.Bestaende.Add(new Bestand
                {
                    LagerplatzId = platz.Id,
                    ArtikelId = artikel.Id,
                    Menge = anfrage.Menge,
                    Mindestbestand = anfrage.Mindestbestand ?? 0,
                });
            }
            else
            {
                if (platz.Bestand.ArtikelId != artikel.Id)
                {
                    // Eine leere Box bekommt einen neuen Artikel: alter Mindestbestand gilt nicht mehr
                    platz.Bestand.ArtikelId = artikel.Id;
                    platz.Bestand.Mindestbestand = 0;
                }
                platz.Bestand.Menge += anfrage.Menge;
                if (anfrage.Mindestbestand is int mindest)
                    platz.Bestand.Mindestbestand = mindest;
            }

            var buchung = new Buchung
            {
                Zeitpunkt = DateTime.UtcNow,
                Typ = BuchungsTyp.Einlagerung,
                Artikel = artikel,
                Lagerplatz = platz,
                Menge = anfrage.Menge,
            };
            db.Buchungen.Add(buchung);
            await db.SaveChangesAsync(ct);

            var meldung = $"{anfrage.Menge} Stück in Box {platz.Name} eingelagert.";
            meldung += await ZurueckstellenAsync(platz, ct);

            return new LagerErgebnis(200, new BuchungsAntwort(true, meldung, BuchungDto.Von(buchung)));
        }
        finally
        {
            sperre.Schritt = null;
            sperre.Sperre.Release();
        }
    }

    private async Task<string> ZurueckstellenAsync(Lagerplatz platz, CancellationToken ct)
    {
        sperre.Schritt = "Zurueckstellen";
        try
        {
            await portal.BoxZurueckstellenAsync(platz, ct);
            return "";
        }
        catch (PortalFehler f)
        {
            log.LogError("Portal-Fehler beim Zurückstellen von {Box}: {Meldung}", platz.Name, f.Message);
            return $" Achtung: Box konnte nicht zurückgestellt werden ({f.Message}).";
        }
    }
}
