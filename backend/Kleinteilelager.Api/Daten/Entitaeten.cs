namespace Kleinteilelager.Api.Daten;

// Die Klassen entsprechen den Tabellen der Datenbank.
// Spaltennamen und Tabellennamen werden in LagerDbContext festgelegt.

/// <summary>Tabelle "artikel": eine Sorte Kleinteil, z. B. Zylinderschraube M4x20.</summary>
public class Artikel
{
    public int Id { get; set; }
    public string Bezeichnung { get; set; } = "";
    public string Norm { get; set; } = "";
}

/// <summary>Tabelle "lagerplatz": eine Box im Regal.</summary>
public class Lagerplatz
{
    public int Id { get; set; }
    public string Name { get; set; } = ""; // z. B. "A3" = Reihe A, Spalte 3
    public int Reihe { get; set; }          // 1 = oben
    public int Spalte { get; set; }         // 1 = links

    /// <summary>Inhalt der Box, null wenn die Box frei ist.</summary>
    public Bestand? Bestand { get; set; }
}

/// <summary>
/// Tabelle "bestand": was in einer Box liegt. Pro Box höchstens eine Zeile
/// (eine Box enthält immer nur eine Artikelsorte). Keine Zeile = Box ist frei.
/// </summary>
public class Bestand
{
    public int LagerplatzId { get; set; }
    public Lagerplatz Lagerplatz { get; set; } = null!;
    public int ArtikelId { get; set; }
    public Artikel Artikel { get; set; } = null!;
    public int Menge { get; set; }
    public int Mindestbestand { get; set; }
}

public enum BuchungsTyp
{
    Einlagerung,
    Ausgabe,
    Korrektur,
}

/// <summary>Tabelle "buchung": jede Bewegung im Lager, wird nie geändert oder gelöscht.</summary>
public class Buchung
{
    public int Id { get; set; }
    public DateTime Zeitpunkt { get; set; } // immer UTC
    public BuchungsTyp Typ { get; set; }
    public int ArtikelId { get; set; }
    public Artikel Artikel { get; set; } = null!;
    public int LagerplatzId { get; set; }
    public Lagerplatz Lagerplatz { get; set; } = null!;
    public int Menge { get; set; } // positiv = hinein, negativ = heraus
}
