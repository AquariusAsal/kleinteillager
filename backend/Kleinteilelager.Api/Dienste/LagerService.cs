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

/// <summary>
/// Es gibt nur ein Portal. Diese Sperre sorgt dafür, dass immer nur ein Auftrag
/// (Ausgabe oder Einlagerung) gleichzeitig läuft. Weitere Aufträge warten.
/// </summary>
public class PortalSperre
{
    public SemaphoreSlim Sperre { get; } = new(1, 1);
}

/// <summary>Die eigentliche Lagerlogik: Box auswählen, Portal fahren, Buchung schreiben.</summary>
public class LagerService(LagerDbContext db, IPortalSteuerung portal, PortalSperre sperre, ILogger<LagerService> log)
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
            l.Bestand?.Mindestbestand ?? 0)).ToList();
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
            sperre.Sperre.Release();
        }
    }

    /// <summary>
    /// Lagert Teile ein. Ohne vorgegebenen Lagerplatz wird zuerst eine Box mit demselben Artikel
    /// genommen (die mit dem kleinsten Bestand), sonst die erste freie Box.
    /// </summary>
    public async Task<LagerErgebnis> EinlagernAsync(EinlagernAnfrage anfrage, CancellationToken ct)
    {
        if (anfrage.Menge <= 0)
            return LagerErgebnis.Fehler(400, "Die Menge muss größer als 0 sein.");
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
                platz = await db.Lagerplaetze.Include(l => l.Bestand).FirstOrDefaultAsync(l => l.Id == gewuenscht, ct);
                if (platz is null)
                    return LagerErgebnis.Fehler(404, $"Lagerplatz {gewuenscht} gibt es nicht.");
                if (platz.Bestand is not null && platz.Bestand.ArtikelId != artikel.Id && platz.Bestand.Menge > 0)
                    return LagerErgebnis.Fehler(409, $"Box {platz.Name} enthält schon einen anderen Artikel.");
            }
            else
            {
                platz = await db.Lagerplaetze.Include(l => l.Bestand)
                            .Where(l => l.Bestand != null && l.Bestand.ArtikelId == artikel.Id)
                            .OrderBy(l => l.Bestand!.Menge).ThenBy(l => l.Id)
                            .FirstOrDefaultAsync(ct)
                        ?? await db.Lagerplaetze.Include(l => l.Bestand)
                            .Where(l => l.Bestand == null)
                            .OrderBy(l => l.Reihe).ThenBy(l => l.Spalte)
                            .FirstOrDefaultAsync(ct);
                if (platz is null)
                    return LagerErgebnis.Fehler(409, "Keine passende Box frei.");
            }

            try
            {
                await portal.BoxBereitstellenAsync(platz, ct);
            }
            catch (PortalFehler f)
            {
                log.LogWarning("Portal-Fehler beim Bereitstellen von {Box}: {Meldung}", platz.Name, f.Message);
                return LagerErgebnis.Fehler(503, $"Portal-Störung: {f.Message}");
            }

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
                // Eine leere Box darf einen neuen Artikel bekommen
                platz.Bestand.ArtikelId = artikel.Id;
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
            sperre.Sperre.Release();
        }
    }

    private async Task<string> ZurueckstellenAsync(Lagerplatz platz, CancellationToken ct)
    {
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
