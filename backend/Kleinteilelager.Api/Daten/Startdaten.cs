namespace Kleinteilelager.Api.Daten;

/// <summary>
/// Füllt eine leere Datenbank mit Beispieldaten.
/// Es sind dieselben Daten wie im Mock-Server des Dashboards (dashboard/mock/daten.ts).
/// </summary>
public static class Startdaten
{
    // Regal mit 4 Reihen (A–D) und 6 Spalten = 24 Boxen
    private static readonly string[] Reihen = ["A", "B", "C", "D"];
    private const int Spalten = 6;

    public static void Einspielen(LagerDbContext db)
    {
        if (db.Lagerplaetze.Any())
            return; // schon befüllt

        var artikel = new List<Artikel>
        {
            new() { Id = 1, Bezeichnung = "Zylinderschraube M3x10", Norm = "DIN 912" },
            new() { Id = 2, Bezeichnung = "Zylinderschraube M4x20", Norm = "DIN 912" },
            new() { Id = 3, Bezeichnung = "Zylinderschraube M5x25", Norm = "DIN 912" },
            new() { Id = 4, Bezeichnung = "Sechskantmutter M3", Norm = "DIN 934" },
            new() { Id = 5, Bezeichnung = "Sechskantmutter M4", Norm = "DIN 934" },
            new() { Id = 6, Bezeichnung = "Sechskantmutter M5", Norm = "DIN 934" },
        };
        db.Artikel.AddRange(artikel);

        for (var r = 0; r < Reihen.Length; r++)
            for (var s = 0; s < Spalten; s++)
                db.Lagerplaetze.Add(new Lagerplatz
                {
                    Id = r * Spalten + s + 1,
                    Name = $"{Reihen[r]}{s + 1}",
                    Reihe = r + 1,
                    Spalte = s + 1,
                });

        // Belegung: Lagerplatz-Id -> (Artikel-Id, Menge, Mindestbestand)
        var belegung = new Dictionary<int, (int ArtikelId, int Menge, int Mindest)>
        {
            [1] = (1, 180, 50), [2] = (1, 35, 50), [3] = (2, 140, 50), [4] = (2, 160, 50),
            [5] = (3, 90, 40), [6] = (3, 12, 40), [7] = (4, 250, 80), [8] = (4, 210, 80),
            [9] = (5, 60, 80), [10] = (5, 300, 80), [11] = (6, 120, 60), [12] = (6, 0, 60),
            [13] = (1, 200, 50), [14] = (2, 75, 50), [15] = (4, 95, 80),
        };
        foreach (var (platzId, b) in belegung)
            db.Bestaende.Add(new Bestand
            {
                LagerplatzId = platzId,
                ArtikelId = b.ArtikelId,
                Menge = b.Menge,
                Mindestbestand = b.Mindest,
            });

        // Ein paar Buchungen aus der Vergangenheit, damit der Verlauf nicht leer ist
        var jetzt = DateTime.UtcNow;
        (int MinutenVorher, BuchungsTyp Typ, int ArtikelId, int PlatzId, int Menge)[] alt =
        [
            (300, BuchungsTyp.Einlagerung, 1, 1, 200),
            (240, BuchungsTyp.Einlagerung, 4, 7, 250),
            (180, BuchungsTyp.Ausgabe, 1, 1, -20),
            (90, BuchungsTyp.Ausgabe, 3, 6, -28),
            (30, BuchungsTyp.Korrektur, 6, 12, -4),
        ];
        foreach (var b in alt)
            db.Buchungen.Add(new Buchung
            {
                Zeitpunkt = jetzt.AddMinutes(-b.MinutenVorher),
                Typ = b.Typ,
                ArtikelId = b.ArtikelId,
                LagerplatzId = b.PlatzId,
                Menge = b.Menge,
            });

        db.SaveChanges();
    }
}
